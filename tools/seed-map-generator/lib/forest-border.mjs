// The forest border: tree clusters packed around a forest chunk and the leak test that proves it shut.

import { Material } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import {
  BORDER_LATTICE, CELL_PX, gridBand, gridBandAt, OBJECT_TILE_COLLIDERS, weightedKey,
} from './biome-objects.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { borderRegionOf } from './area-profile.mjs';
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
// Whether it is shut is not argued but CHECKED: `borderLeakTest` floods the chunk with a
// player-sized box against the real collider boxes and throws if it gets past the band.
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
  const { baseLayer, objectLayer } = layers;
  const { depth, columnWidth, edgeChance } = CONFIG.border.forest;
  const sealDepth = CONFIG.border.forest.sizeByDepth.seal;
  const region = borderRegionOf(roomConfig);
  const lattice = BORDER_LATTICE[region];
  if (!lattice) throw new Error(`border.forest.regions has no lattice for region "${region}"`);
  const salt = biome.treeSalt + lattice.salt;
  const onBase = (x, y) => inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
  const nearWater = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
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
  const placed = [];
  const sheets = new Set();
  /** Places `object` with its foot at chunk cell (fx, fy) if it fits, its footprint within `reach` of the edge; whether it did. */
  const tryPlace = (object, fx, fy, reach = depth) => {
    const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
    const fits = cells.every((c) => {
      if (!onBase(c.x, c.y)) return false;
      const i = idx(c.x, c.y, width);
      if (objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i) || nearWater(c.x, c.y)) return false;
      return !c.blocks || (zones.distOut[i] >= 1 && zones.distOut[i] <= reach && groundAround(c.x, c.y));
    });
    if (!fits) return false;
    for (const c of cells) {
      objectLayer[idx(c.x, c.y, width)] = c.gid;
      occupancy[idx(c.x, c.y, width)] = true;
    }
    placed.push({ object, x: fx, y: fy });
    sheets.add(object.sheet);
    return true;
  };

  for (let bx = Math.floor(globalX / columnWidth); bx <= Math.floor((globalX + width - 1) / columnWidth); bx++) {
    const shift = bx & 1 ? lattice.shift : 0;
    const lastBand = gridBandAt(lattice, globalY + height - 1 - shift);
    for (let band = gridBandAt(lattice, globalY - shift); band <= lastBand; band++) {
      const { object, x, y } = borderBlockCandidate(lattice, salt, bx, band);
      tryPlace(object, x - globalX, y - globalY, sealDepth);
    }
  }
  const seal = placed.length;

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
  const deep = placed.length - seal;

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
  return { placed, seal, deep, sheets };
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
 * band (`distOut > depth`), off the ground fill, or within 2 tiles of the map edge; `leak` returns
 * that cell, or null when the border is shut. `verify-maps.mjs` runs the same flood on the output.
 */
export function borderLeakTest(width, height, layers, zones, biomeGround) {
  const { depth, player } = CONFIG.border.forest;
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
    || layers.baseLayer[idx(cx, cy, width)] === 0 || zones.distOut[idx(cx, cy, width)] > depth;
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
    const seen = new Uint8Array(cols * Math.ceil(pxH / STEP));
    const queue = [];
    const visit = (x, y) => {
      const k = (y / STEP) * cols + x / STEP;
      if (seen[k] || !clear(x, y)) return;
      seen[k] = 1;
      queue.push(x, y);
    };
    for (let i = 0; i < width * height; i++) {
      if (zones.distOut[i] !== 0) continue;
      const x = i % width;
      visit(x * CELL_PX + 2, ((i - x) / width) * CELL_PX + 2);
    }
    for (let qi = 0; qi < queue.length; qi += 2) {
      const x = queue[qi];
      const y = queue[qi + 1];
      const cx = Math.floor((x + player.w / 2) / CELL_PX);
      const cy = Math.floor((y + player.h / 2) / CELL_PX);
      if (escaped(cx, cy)) return { x: cx, y: cy };
      visit(x + STEP, y);
      visit(x - STEP, y);
      visit(x, y + STEP);
      visit(x, y - STEP);
    }
    return null;
  };
}
