// The forest border: tree clusters packed around a forest chunk and the leak test that proves it shut.

import { gidFor, isWaterGid, Material, Tile } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import { Footing, ObjectRole } from './vocabulary.mjs';
import {
  BORDER_LATTICE, CELL_PX, gridBand, gridBandAt, OBJECT_CATALOGUE, OBJECT_TILE_COLLIDERS, OBJECTS_BY_ROLE, PROP_CATALOGUE, weightedKey,
} from './biome-objects.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { areaProfile, borderRegionOf } from './area-profile.mjs';
import { ringBaseRadius } from './perimeter.mjs';
import { deepFillCandidates, sizeAtDepth } from './forest-depth.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// The forest border (`BorderKind.FOREST`)
//
// The ring stays the playable area's edge (`computeInterior`), but nothing is drawn on it: the band
// outside it — `border.forest.depth` tiles — is packed with tree clusters on a SEALING LATTICE, and
// the ground and the margin's own trees carry on past it.
//
// Why a lattice of its own, not the biome's cluster grid. A cluster's collider is only its bottom
// 2×2 cells, and its crown rows above are walkable, so the biome grid's bands of clusters leave a
// corridor under every band's crowns, running the band's whole length: dense to look at, open to walk
// along, and a border built from it leaks sideways. The lattice is the biome grid TRANSPOSED: columns
// one cluster wide, each a stack of clusters crown-over-foot, every odd column shifted down a row or
// two. Then a crown gap in one column always has a neighbour's box beside it, so the boxes chain
// shut both across the band and along it, and every walkable pocket in it is closed. Only bands 3 and
// 4 tall work — a 5-tall cluster's three crown rows leave a gap no neighbour reaches across. Columns
// are world-aligned and every choice is `cellHash` of the block, so the border is a pure function of
// the world tile like the rest of the biome; only which blocks fit is the chunk's. The lattice fills
// only the band's first `sizeByDepth.seal` tiles; past them a deep fill of bigger trees, larger the
// deeper (`lib/forest-depth.mjs`), stands where nothing has to seal.
//
// Whether it is shut is not argued but CHECKED: `borderLeakTest` floods the chunk with the game's own
// player box against the real collider boxes, and wherever it gets into the band past `pocketSlack` (or
// deep under the crowns), `capBorderLeaks` swaps the first tree on its route for deadfall that shuts it.
//
// A link is an OPENING: a straight corridor cut through the band on the side facing the neighbour,
// a trail down it, and an invisible `area_exit` across it a few tiles out — see "Openings" below.
// Cutting the lattice is what can open it, so the cut is checked by the same flood, with the triggers
// standing in for the way out.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Chebyshev distance of every cell from the playable edge, both ways: `distOut` is 0 inside the
 * interior and counts tiles out from it (1 = the ring's own cells), `distIn` is 0 outside it and
 * counts tiles in.
 */
export function borderZones(interior, width, height) {
  const count = width * height;
  const bfs = (isSource) => {
    const dist = new Int32Array(count).fill(-1);
    const queue = [];
    for (let i = 0; i < count; i++) if (isSource(i)) { dist[i] = 0; queue.push(i); }
    for (let qi = 0; qi < queue.length; qi++) {
      const i = queue[qi];
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (dist[ni] >= 0) continue;
          dist[ni] = dist[i] + 1;
          queue.push(ni);
        }
      }
    }
    return dist;
  };
  return { distOut: bfs((i) => interior.mask[i] === 1), distIn: bfs((i) => interior.mask[i] !== 1) };
}

/**
 * The lattice's cluster for block `bx` (a column, `columnWidth` tiles wide from world x
 * `bx · columnWidth`) in band `band` of that column: `{ object, x, y }`, the foot's world tile. Pure in
 * the block. The family is hashed; the variation steps by one per band down a column, so no cluster
 * repeats the one above it.
 */
export function borderBlockCandidate(lattice, salt, bx, band) {
  const odd = bx & 1;
  const { top, h } = gridBand(lattice, band);
  const pool = lattice.pools[odd][h];
  const family = weightedKey(lattice.families, [...new Set(pool.map((o) => o.family))], cellHash(bx, band, salt));
  const variants = pool.filter((o) => o.family === family);
  const n = variants.length;
  const object = variants[(((band + (bx >> 1)) % n) + n) % n];
  return { object, x: bx * CONFIG.border.forest.columnWidth, y: top + (odd ? lattice.shift : 0) + h - 1 };
}

/** Each `border.runs` kind's pieces: the catalogue objects and props its `pieces` matches (none for a `wall`). */
const RUN_PIECES = Object.fromEntries(Object.entries(CONFIG.border.runs).map(([kind, spec]) => {
  // On the band's forest floor, a full tile (`Footing.FULL_GRASS`), so only what may stand there.
  const pieces = spec.pieces ? [...OBJECT_CATALOGUE, ...PROP_CATALOGUE]
    .filter((o) => !o.walkThrough && o.footings.includes(Footing.FULL_GRASS) && spec.pieces.test(o.name)) : [];
  if (!spec.wall && pieces.length === 0) throw new Error(`border.runs.${kind}: no object or prop matches ${spec.pieces}`);
  return [kind, pieces];
}));

/**
 * The run of a chunk's border each cell falls in, by its bearing from the chunk's middle
 * (`areaTypes[*].border.runs`): `runAt(x, y)` is `{ kind, depth, spec }`, or null where the run is the
 * trees alone. The ring is cut into spans of `length` tiles (each hashed from the chunk's world origin and
 * its index), each a `weights` roll, and a pieces run's `depth` rolled once for the span. Pure in the chunk.
 */
export function borderRuns(roomConfig) {
  const runs = areaProfile(roomConfig).border.runs;
  if (!runs) return () => null;
  const { width, height, globalX, globalY } = roomConfig;
  const radius = Math.max(1, ringBaseRadius(width, height));
  const total = 2 * Math.PI * radius;
  const kinds = Object.keys(runs.weights);
  const spans = [];
  for (let at = 0, k = 0; at < total; k++) {
    const roll = (salt) => cellHash(globalX + k, globalY, 613 + salt);
    const length = runs.length.min + Math.floor(roll(0) * (runs.length.max - runs.length.min + 1));
    const kind = weightedKey(runs.weights, kinds, roll(1));
    const spec = CONFIG.border.runs[kind];
    if (kind !== 'trees' && !spec) throw new Error(`${roomConfig.name}: border run "${kind}" is not a CONFIG.border.runs kind`);
    const depth = spec?.depth ? spec.depth.min + Math.floor(roll(2) * (spec.depth.max - spec.depth.min + 1)) : 1;
    spans.push({ to: at + length, run: kind === 'trees' ? null : { kind, depth, spec } });
    at += length;
  }
  return (x, y) => {
    const angle = Math.atan2(y + 0.5 - height / 2, x + 0.5 - width / 2) + Math.PI;
    const at = angle * radius;
    return (spans.find((s) => at < s.to) ?? spans[spans.length - 1]).run;
  };
}

/**
 * Packs the forest border onto `objectLayer` and returns `{ placed, sheets }` — each `{ object, x, y }`
 * (chunk-local foot) and the sheets they came from, with `seal` and `deep` counting the first two. Three passes:
 *
 * 1. The SEAL: every block of the `BORDER_LATTICE` of the chunk's border species (`borderRegionOf`)
 *    whose footprint is within the band's first `sizeByDepth.seal` tiles.
 * 2. The DEEP FILL, past them (`lib/forest-depth.mjs`): on every free foot cell, bottom row first,
 *    the first of `deepFillCandidates` for its depth that fits — clusters, trios, pairs and
 *    singles of the lattice's families, larger the deeper. Nothing there has to seal.
 * 3. The EDGE: in band cells still free, at `edgeChance` per cell, a single tree, a pair or a bush of
 *    the region's `edge` families with its foot there, sized by depth (`sizeAtDepth`) — bottom row
 *    first, so a tall tree takes a cell before a bush above it can. Dressing only; the lattice alone is shut.
 *
 * Either way an object is kept whole or not at all, when every cell is on the ground fill, free,
 * outside `keepOut` (the openings' trail lanes) and 2+ tiles off world water, and every FOOTPRINT cell lies
 * in the band (`1 ≤ distOut ≤ depth`, the lattice's `≤ seal`) with ground all round it, so the forest floor laid under it
 * (`planBorderGround`) is a full tile there. Crowns may hang anywhere on the ground, over the playable
 * edge included — the player walks under them. Every choice is `cellHash` of the world block or tile.
 */
export function placeForestBorder(biome, roomConfig, layers, occupancy, zones, keepOut, biomeGround) {
  const { width, height, globalX, globalY } = roomConfig;
  const { objectLayer } = layers;
  const { depth, columnWidth, edgeChance } = CONFIG.border.forest;
  const sealDepth = CONFIG.border.forest.sizeByDepth.seal;
  const region = borderRegionOf(roomConfig);
  const lattice = BORDER_LATTICE[region];
  if (!lattice) throw new Error(`border.forest.regions has no lattice for region "${region}"`);
  const salt = biome.treeSalt + lattice.salt;
  const fits = bandFits(roomConfig, layers, occupancy, zones, keepOut, biomeGround);
  const placed = [];
  const sheets = new Set();
  /** Places `object` with its foot at chunk cell (fx, fy) if it fits, its footprint within `reach` of the edge; whether it did. */
  const tryPlace = (object, fx, fy, reach = depth) => {
    if (!fits(object, fx, fy, reach)) return false;
    for (const c of object.cells) {
      objectLayer[idx(fx + c.dx, fy + c.dy, width)] = c.gid;
      occupancy[idx(fx + c.dx, fy + c.dy, width)] = true;
    }
    placed.push({ object, x: fx, y: fy });
    sheets.add(object.sheet);
    return true;
  };

  // The runs of pieces first (`borderRuns`): each packs its band's first `depth` tiles, bottom row first,
  // with the first of its pieces (from a hashed one on) that fits; the lattice fills in round them.
  // Not within the openings' dressing reach: trees flank a corridor.
  const { reach: dressing } = CONFIG.border.forest.opening.dressing;
  const nearCut = new Uint8Array(width * height);
  for (const i of keepOut) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -dressing; dy <= dressing; dy++) {
      for (let dx = -dressing; dx <= dressing; dx++) if (inBounds(x + dx, y + dy, width, height)) nearCut[idx(x + dx, y + dy, width)] = 1;
    }
  }
  const runAt = borderRuns(roomConfig);
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const run = zones.distOut[i] >= 1 ? runAt(x, y) : null;
      if (!run || run.spec.wall || zones.distOut[i] > run.depth || nearCut[i] || objectLayer[i] !== 0 || occupancy[i]) continue;
      const pool = RUN_PIECES[run.kind];
      const first = Math.floor(cellHash(globalX + x, globalY + y, salt + 30) * pool.length);
      for (let k = 0; k < pool.length; k++) if (tryPlace(pool[(first + k) % pool.length], x, y, run.depth)) break;
    }
  }
  const runs = placed.length;

  for (let bx = Math.floor(globalX / columnWidth); bx <= Math.floor((globalX + width - 1) / columnWidth); bx++) {
    const shift = bx & 1 ? lattice.shift : 0;
    const lastBand = gridBandAt(lattice, globalY + height - 1 - shift);
    for (let band = gridBandAt(lattice, globalY - shift); band <= lastBand; band++) {
      const { object, x, y } = borderBlockCandidate(lattice, salt, bx, band);
      tryPlace(object, x - globalX, y - globalY, sealDepth);
    }
  }
  const seal = placed.length - runs;

  const deepFeet = [];
  for (let i = 0; i < width * height; i++) if (zones.distOut[i] > sealDepth && zones.distOut[i] <= depth) deepFeet.push(i);
  // Bottom row first, left to right, so every crown grows into cells not yet tried (a 2-wide object's
  // foot is its left cell); each foot's size is its own depth's.
  const row = (i) => Math.floor(i / width);
  deepFeet.sort((a, b) => row(b) - row(a) || a - b);
  for (const i of deepFeet) {
    if (objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i)) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (const object of deepFillCandidates(lattice.families, zones.distOut[i], globalX + x, globalY + y, salt + 8)) {
      if (tryPlace(object, x, y)) break;
    }
  }
  const deep = placed.length - runs - seal;

  const edgeFamilies = [...new Set(lattice.edgePool.map((o) => o.family))];
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (zones.distOut[i] < 1 || zones.distOut[i] > depth || objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i)) continue;
      const wx = globalX + x;
      const wy = globalY + y;
      if (cellHash(wx, wy, salt + 1) >= edgeChance) continue;
      const family = weightedKey(lattice.edge, edgeFamilies, cellHash(wx, wy, salt + 2));
      const ofFamily = lattice.edgePool.filter((o) => o.family === family);
      const sizes = [...new Set(ofFamily.map((o) => o.size))];
      const size = sizeAtDepth(zones.distOut[i], sizes, cellHash(wx, wy, salt + 3));
      const variants = ofFamily.filter((o) => o.size === size);
      tryPlace(variants[Math.floor(cellHash(wx, wy, salt + 4) * variants.length)], x, y);
    }
  }
  return { placed, runs, seal, deep, sheets };
}

/**
 * The pieces a cap stacks (`border.forest.cap`): 1-wide `SCATTER` objects of its `families` whose boxes
 * reach within `maxInset` px of the top of their top cell and the bottom of their foot cell.
 */
const CAP_PIECES = (() => {
  const { families, maxInset } = CONFIG.border.forest.cap;
  const pieces = OBJECTS_BY_ROLE[ObjectRole.SCATTER].filter((o) => {
    if (o.w !== 1 || o.walkThrough || !(families[o.family] > 0)) return false;
    const top = Math.min(...o.boxes.map((b) => b.y)) - o.minDy * CELL_PX;
    const bottom = CELL_PX - Math.max(...o.boxes.map((b) => b.y + b.height));
    return top <= maxInset.top && bottom <= maxInset.bottom;
  });
  if (pieces.length === 0) throw new Error('border.forest.cap: no 1-wide piece of those families is tall enough to stack');
  return pieces;
})();

/** Whether a cap may stand in place of `object`: a tree, a dead one or a bush, never the deadfall it is made of. */
const cappable = (object) => object.role === ObjectRole.CLUSTER || object.role === ObjectRole.TREE || object.role === ObjectRole.DEAD
  || (object.role === ObjectRole.SCATTER && !(CONFIG.border.forest.cap.families[object.family] > 0));

/** Gid → `{ object, cell }` for every catalogue object's cells, so an object on a layer is found from any of its cells. */
const OBJECT_OF_GID = new Map(OBJECT_CATALOGUE.flatMap((object) => object.cells.map((cell) => [cell.gid, { object, cell }])));

/**
 * The cap tool for one chunk's band: `capObject(x, y)` swaps the cluster, pair, tree or bush standing on chunk
 * cell (x, y), if any, for a cap — `border.forest.cap`'s deadfall: a stack of pieces down one of its
 * columns, crown row to foot, one at the foot of the other and a single tree above that, each where the band's objects may stand
 * (`bandFits`) and a pure function of the world tile — and `plugAt(x, y)` stands one piece with its foot
 * on a free cell, `waterMargin` tiles or more off world water (the tree above the foot only with `dress`)
 * and, given `footing(i)`, every footprint on a `Footing` its kind allows — once the ground is laid. Each returns the pieces placed as `{ object, x, y }` (empty when nothing fits, and
 * then nothing changed); `sheets` collects their sheets.
 */
export function createCapper(roomConfig, layers, occupancy, zones, keepOut, biomeGround, { waterMargin = 2, dress = true, footing = null } = {}) {
  const { width, height, globalX, globalY } = roomConfig;
  const { objectLayer } = layers;
  const { cap, depth } = CONFIG.border.forest;
  const inBand = bandFits(roomConfig, layers, occupancy, zones, keepOut, biomeGround, waterMargin);
  const fits = (o, x, y, reach) => inBand(o, x, y, reach)
    && (!footing || o.cells.every((c) => !c.blocks || o.footings.includes(footing(idx(x + c.dx, y + c.dy, width)))));
  const salt = BORDER_LATTICE[borderRegionOf(roomConfig)].salt + 40;
  const families = [...new Set(CAP_PIECES.map((o) => o.family))];
  const singles = BORDER_LATTICE[borderRegionOf(roomConfig)].edgePool.filter((o) => o.role === ObjectRole.TREE && o.w === 1);
  const sheets = new Set();
  const put = (pieces) => {
    for (const { object, x, y } of pieces) {
      for (const c of object.cells) {
        objectLayer[idx(x + c.dx, y + c.dy, width)] = c.gid;
        occupancy[idx(x + c.dx, y + c.dy, width)] = true;
      }
      sheets.add(object.sheet);
    }
    return pieces;
  };
  /** A piece for foot (x, y) at most `rows` tall, or null: a family by weight, then a hashed variant. */
  const pieceAt = (x, y, rows, roll) => {
    const pool = CAP_PIECES.filter((o) => o.h <= rows && fits(o, x, y, depth));
    const family = weightedKey(cap.families, families.filter((f) => pool.some((o) => o.family === f)), cellHash(globalX + x, globalY + y, salt + roll));
    const ofFamily = pool.filter((o) => o.family === family);
    return ofFamily.length ? ofFamily[Math.floor(cellHash(globalX + x, globalY + y, salt + roll + 1) * ofFamily.length)] : null;
  };
  const capObject = (x, y) => {
    if (!inBounds(x, y, width, height)) return [];
    const found = OBJECT_OF_GID.get(objectLayer[idx(x, y, width)]);
    if (!found || !cappable(found.object)) return [];
    const { object } = found;
    const fx = x - found.cell.dx;
    const fy = y - found.cell.dy;
    const cells = object.cells.map((c) => ({ i: idx(fx + c.dx, fy + c.dy, width), gid: c.gid }));
    for (const { i } of cells) { objectLayer[i] = 0; occupancy[i] = false; }
    const [x0, x1, y0, y1] = [fx + object.minDx, fx + object.maxDx, fy + object.minDy, fy + object.maxDy];
    const stackX = cellHash(globalX + x0, globalY + y1, salt + 2) < 0.5 ? x0 : x1;
    const pieces = [];
    // Bottom up, so a 2-tall piece's top cell is never one another piece took.
    for (let py = y1; py >= y0;) {
      const piece = pieceAt(stackX, py, py - y0 + 1, 3);
      if (piece) pieces.push({ object: piece, x: stackX, y: py });
      py -= piece ? piece.h : 1;
    }
    const other = stackX === x0 ? x1 : x0;
    const foot = other !== stackX ? pieceAt(other, y1, 1, 5) : null;
    if (foot) pieces.push({ object: foot, x: other, y: y1 });
    // Above that foot, a single tree of the border's own, so a cap reads as deadfall in the wood, not a cairn.
    const trees = dress && other !== stackX ? singles.filter((o) => o.h <= y1 - y0 && fits(o, other, y1 - 1, depth)) : [];
    if (trees.length) pieces.push({ object: trees[Math.floor(cellHash(globalX + other, globalY + y1, salt + 9) * trees.length)], x: other, y: y1 - 1 });
    if (pieces.length === 0) {
      for (const { i, gid } of cells) { objectLayer[i] = gid; occupancy[i] = true; }
      return [];
    }
    return put(pieces);
  };
  const plugAt = (x, y) => {
    if (!inBounds(x, y, width, height) || objectLayer[idx(x, y, width)] !== 0) return [];
    const piece = pieceAt(x, y, 2, 7);
    return piece ? put([{ object: piece, x, y }]) : [];
  };
  return { capObject, plugAt, sheets };
}

/**
 * Caps the forest border's leaks, in place: floods it (`borderLeakTest`, with `extra` boxes — the
 * triggers — plugged), and while the box gets further into the band than `pocketSlack` (as far as the map
 * is sized to show; the `allowed` cells — the openings' corridors up to their triggers — aside) or more
 * than `cap.canopy` tiles under the trees anywhere, caps the first tree its route crosses `cap.from` (a
 * hashed depth) or more tiles into the band (any tile in, failing that), or plugs the first free band cell of it (`createCapper`). Returns the escape still left — null when the
 * border is shut — and counts the caps on `border.caps`, their pieces on `border.capPieces`, adding
 * those to `border.placed`.
 */
export function capBorderLeaks(roomConfig, layers, occupancy, zones, keepOut, biomeGround, border, extra, allowed) {
  const { width, height } = roomConfig;
  const { cap, pocketSlack } = CONFIG.border.forest;
  const capper = createCapper(roomConfig, layers, occupancy, zones, keepOut, biomeGround);
  border.caps = 0;
  border.capPieces = 0;
  for (let round = 0; ; round++) {
    const escape = borderLeakTest(width, height, layers, zones, biomeGround, { reach: pocketSlack, allowed, canopy: cap.canopy })(extra);
    if (!escape || round >= cap.rounds) {
      for (const sheet of capper.sheets) border.sheets.add(sheet);
      return escape;
    }
    // `cap.from` tiles in first — a depth hashed from where the route enters the band, so the caps along a
    // side don't line up — and the trees along the edge stay trees; nearer only where nothing deeper takes one.
    const entry = escape.route.find((c) => zones.distOut[idx(c.x, c.y, width)] >= 1) ?? escape;
    const deep = cap.from.min + Math.floor(cellHash(roomConfig.globalX + entry.x, roomConfig.globalY + entry.y, 977) * (cap.from.max - cap.from.min + 1));
    let pieces = [];
    for (const from of [deep, 1]) {
      for (const c of escape.route) {
        if (zones.distOut[idx(c.x, c.y, width)] < from) continue;
        pieces = capper.capObject(c.x, c.y);
        if (pieces.length === 0) pieces = capper.plugAt(c.x, c.y);
        if (pieces.length > 0) break;
      }
      if (pieces.length > 0) break;
    }
    if (pieces.length === 0) return escape;
    border.placed.push(...pieces);
    border.caps++;
    border.capPieces += pieces.length;
  }
}

/**
 * The last word on the canopy, once every object stands: a flood of the player's box from the playable
 * area (`borderLeakTest`, the `triggers` — every door and opening — shut) that may go anywhere it can, but while it stands
 * `cap.canopy` tiles deep under the trees — every cell that near holding an object — the first tree of
 * its route caps it (`createCapper`, in that tree's own cells: nothing the tile floods reach changes).
 * Later passes (the openings' dressing, the biome's own trees) can close a pocket over the player after
 * the band and the groves were capped. Returns the number of caps and their sheets as `{ caps, sheets }`.
 */
export function capCanopy(roomConfig, layers, occupancy, interior, zones, triggers) {
  const { width, height } = roomConfig;
  const { overlayLayer, underlayLayer, objectLayer } = layers;
  const { canopy, rounds } = CONFIG.border.forest.cap;
  const n = width * height;
  // Zones of its own: an object cell anywhere 1 (where a cap may stand), the ground of the playable area
  // 0 (the seeds), the rest the band's own depth.
  const distOut = new Int32Array(n);
  for (let i = 0; i < n; i++) distOut[i] = objectLayer[i] !== 0 ? 1 : interior.mask[i] ? 0 : Math.max(1, zones?.distOut[i] ?? 1);
  const own = { distOut };
  const wet = Array.from(overlayLayer, (gid) => (isWaterGid(gid) ? Material.WATER : null));
  const fullDirt = gidFor(Material.DIRT, Tile.CENTER);
  const fullForestFloor = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
  const footing = (i) => {
    if (overlayLayer[i] !== 0) return overlayLayer[i] === fullDirt ? Footing.FULL_DIRT : Footing.NONE;
    return underlayLayer[i] === 0 || underlayLayer[i] === fullForestFloor ? Footing.FULL_GRASS : Footing.NONE;
  };
  const capper = createCapper(roomConfig, layers, occupancy.map(() => false), own, new Set(), wet, { waterMargin: 0, footing });
  let caps = 0;
  for (; caps < rounds; caps++) {
    const escape = borderLeakTest(width, height, layers, own, wet, { reach: Infinity, canopy })(triggers);
    if (!escape) break;
    let pieces = [];
    for (const c of [...escape.route].reverse()) {
      pieces = capper.capObject(c.x, c.y);
      if (pieces.length > 0) break;
    }
    if (pieces.length === 0) throw new Error(`${roomConfig.name}: the player stands ${canopy} tiles under the trees at (${escape.x}, ${escape.y}) and no cap fits`);
    for (const p of pieces) for (const c of p.object.cells) occupancy[idx(p.x + c.dx, p.y + c.dy, width)] = true;
  }
  return { caps, sheets: capper.sheets };
}

/**
 * Whether `object` fits with its foot at chunk cell (fx, fy) in a forest band: every cell on the ground
 * fill, free, outside `keepOut` and `waterMargin`+ tiles off world water, and every FOOTPRINT cell in the band within
 * `reach` of the edge (`1 ≤ distOut ≤ reach`) with ground all round it.
 */
function bandFits(roomConfig, layers, occupancy, zones, keepOut, biomeGround, waterMargin = 2) {
  const { width, height } = roomConfig;
  const { baseLayer, objectLayer } = layers;
  const onBase = (x, y) => inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
  const nearWater = (x, y) => {
    for (let dy = -waterMargin; dy <= waterMargin; dy++) {
      for (let dx = -waterMargin; dx <= waterMargin; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const groundAround = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (!onBase(x + dx, y + dy)) return false;
    }
    return true;
  };
  return (object, fx, fy, reach) => object.cells.every((c) => {
    const x = fx + c.dx;
    const y = fy + c.dy;
    if (!onBase(x, y)) return false;
    const i = idx(x, y, width);
    if (objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i) || nearWater(x, y)) return false;
    return !c.blocks || (zones.distOut[i] >= 1 && zones.distOut[i] <= reach && groundAround(x, y));
  });
}

/** Collider boxes of a gid at cell (x, y), in the chunk's pixels, as `{ x0, y0, x1, y1 }`. */
function cellBoxesPx(gid, x, y) {
  return (OBJECT_TILE_COLLIDERS.get(gid) ?? []).map((b) => ({
    x0: x * CELL_PX + b.x, y0: y * CELL_PX + b.y, x1: x * CELL_PX + b.x + b.width, y1: y * CELL_PX + b.y + b.height,
  }));
}

/** A whole cell's box, in the chunk's pixels. */
function wholeCellPx(x, y) {
  return { x0: x * CELL_PX, y0: y * CELL_PX, x1: (x + 1) * CELL_PX, y1: (y + 1) * CELL_PX };
}

/**
 * The forest border's closure test. Built once over what stands now — every `objects` and
 * `structures` gid's real collider boxes (`OBJECT_TILE_COLLIDERS`), world water as whole tiles — it
 * returns `leak(extra)`, which adds the `extra` boxes and floods the chunk from every interior cell
 * with a `player`-sized box over 2 px steps. Escaping is the box's centre reaching a cell past the
 * band (`distOut > reach`, `depth` by default — bar the `allowed` cells), off the ground fill, within 2
 * tiles of the map edge, or — given `canopy` — with objects on every cell within `canopy` of it, buried
 * under the trees; `leak` returns
 * that cell with the `route` of cells the box's centre crossed to it from the interior, or null when
 * the border is shut. `verify-maps.mjs` runs the same flood on the output.
 */
export function borderLeakTest(width, height, layers, zones, biomeGround, { reach = CONFIG.border.forest.depth, allowed = null, canopy = null } = {}) {
  const { player } = CONFIG.border.forest;
  const pxW = width * CELL_PX;
  const pxH = height * CELL_PX;
  const markInto = (blocked) => (b) => {
    for (let py = Math.max(0, b.y0); py < Math.min(pxH, b.y1); py++) {
      blocked.fill(1, py * pxW + Math.max(0, b.x0), py * pxW + Math.min(pxW, b.x1));
    }
  };
  const standing = new Uint8Array(pxW * pxH);
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    const y = (i - x) / width;
    for (const layer of [layers.objectLayer, layers.structureLayer]) cellBoxesPx(layer[i], x, y).forEach(markInto(standing));
    if (biomeGround[i] === Material.WATER) markInto(standing)(wholeCellPx(x, y));
  }
  const escaped = (cx, cy) => cx < 2 || cy < 2 || cx >= width - 2 || cy >= height - 2
    || layers.baseLayer[idx(cx, cy, width)] === 0
    || (zones.distOut[idx(cx, cy, width)] > reach && !allowed?.has(idx(cx, cy, width)))
    || (canopy !== null && buried(cx, cy));
  /** Whether every cell within `canopy` of (cx, cy) holds an object: the box is that deep under the trees. */
  const buried = (cx, cy) => {
    for (let dy = -canopy; dy <= canopy; dy++) {
      for (let dx = -canopy; dx <= canopy; dx++) {
        if (!inBounds(cx + dx, cy + dy, width, height) || layers.objectLayer[idx(cx + dx, cy + dy, width)] === 0) return false;
      }
    }
    return true;
  };
  const STEP = 2;
  const cols = Math.ceil(pxW / STEP);

  return (extra) => {
    const blocked = standing.slice();
    extra.forEach(markInto(blocked));
    const sumW = pxW + 1;
    const sum = new Int32Array(sumW * (pxH + 1));
    for (let y = 0; y < pxH; y++) {
      let rowSum = 0;
      for (let x = 0; x < pxW; x++) {
        rowSum += blocked[y * pxW + x];
        sum[(y + 1) * sumW + x + 1] = sum[y * sumW + x + 1] + rowSum;
      }
    }
    const clear = (x, y) => x >= 0 && y >= 0 && x + player.w <= pxW && y + player.h <= pxH
      && sum[(y + player.h) * sumW + x + player.w] - sum[y * sumW + x + player.w] - sum[(y + player.h) * sumW + x] + sum[y * sumW + x] === 0;
    const parent = new Int32Array(cols * Math.ceil(pxH / STEP)).fill(-2);
    const queue = [];
    const visit = (x, y, from) => {
      const k = (y / STEP) * cols + x / STEP;
      if (parent[k] !== -2 || !clear(x, y)) return;
      parent[k] = from;
      queue.push(x, y);
    };
    for (let i = 0; i < width * height; i++) {
      if (zones.distOut[i] !== 0) continue;
      const x = i % width;
      visit(x * CELL_PX + 2, ((i - x) / width) * CELL_PX + 2, -1);
    }
    const cellOf = (k) => ({
      x: Math.floor(((k % cols) * STEP + player.w / 2) / CELL_PX),
      y: Math.floor((Math.floor(k / cols) * STEP + player.h / 2) / CELL_PX),
    });
    for (let qi = 0; qi < queue.length; qi += 2) {
      const x = queue[qi];
      const y = queue[qi + 1];
      const k = (y / STEP) * cols + x / STEP;
      const at = cellOf(k);
      if (escaped(at.x, at.y)) {
        const route = [];
        for (let j = k; j >= 0; j = parent[j]) {
          const c = cellOf(j);
          if (!route.length || route[route.length - 1].x !== c.x || route[route.length - 1].y !== c.y) route.push(c);
        }
        return { ...at, route: route.reverse() };
      }
      visit(x + STEP, y, k);
      visit(x - STEP, y, k);
      visit(x, y + STEP, k);
      visit(x, y - STEP, k);
    }
    return null;
  };
}
