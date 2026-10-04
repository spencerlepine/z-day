// Area-type content inside a chunk's ring: a forest path's trail and clearing (`trail`), and the dense
// uncrossable groves of a forest (`objects.groves`).

import { gidFor, isWaterGid, Material, Tile } from './tiles.mjs';
import { ContainerType, Footing, Side } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { areaProfile, borderRegionOf } from './area-profile.mjs';
import { BORDER_LATTICE, CELL_PX, gridBandAt, weightedKey } from './biome-objects.mjs';
import { cellHash } from './biome.mjs';
import { groundNoise } from './noise.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { borderBlockCandidate, borderLeakTest, createCapper } from './forest-border.mjs';
import { deepFillCandidates, sizeAtDepth } from './forest-depth.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Groves — dense forest INSIDE the playable area
//
// The biome's own objects come out as groves with alleys inside a ring (`placeBiomeObjects` keeps a
// walkable ring round every footprint, which is what makes them safe anywhere). A forest needs the
// opposite: stands of trees the player has to walk ROUND. A grove is the border's sealing lattice
// (`BORDER_LATTICE`, the chunk's border species) packed into a blob of the playable area, so it is
// as shut as the border is, with single trees dressing its ragged edge. As in the border, the lattice
// stands only in a grove's first `sizeByDepth.groveSeal` tiles (counted in from the walkable ground round
// it); deeper in, the deep fill's bigger trees (`lib/forest-depth.mjs`).
//
// Two halves, because the ground has to know before the objects can be placed:
//
//  1. `planGroves`, with the plan: the blobs — `groves.noise` blobs of world noise, or with no noise
//     the whole playable area but a forest path's trail and clearing — kept `clearance` tiles off the
//     openings and off water, desert and every planned floor. Their cells are occupied (so no
//     structure, container, sign, spawn or boss lands in one), floored in forest floor and kept free
//     of dirt, gravel and water, so every cluster there stands on a full tile.
//  2. `placeGroves`, with the biome's objects, once every door, container, spawn and boss is fixed:
//     each blob's lattice clusters, deep fill and edge trees, then a tile flood from the spawn. A grove that would
//     cut off the spawn, the boss, an arrival, a gun or the walkable side of any interactable, leave a
//     cell reachable only past a container, or strand more than `maxStranded` cells, is taken out again
//     and its ground handed back to the biome. The flood is the playable mask's (every object cell is
//     closed, a crown too — `MapSystem.getPlayableMask`), the most conservative there is, so the pixel
//     floods in `verify-maps.mjs` only ever reach more.
// ─────────────────────────────────────────────────────────────────────────────

/** Chebyshev distance of every cell from the nearest `sources` cell (indices), capped at `cap + 1`. */
function distanceFrom(sources, width, height, cap) {
  const dist = new Int32Array(width * height).fill(cap + 1);
  const queue = [];
  for (const i of sources) { dist[i] = 0; queue.push(i); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (dist[i] >= cap) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (dist[n] <= dist[i] + 1) continue;
        dist[n] = dist[i] + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

/**
 * A forest path's trail (`areaTypes[area].trail`), on the plan: from each opening's own trail, where it
 * starts inside the ring, a curve to a clearing `hub` tiles round the free cell nearest the chunk's
 * middle — on along the opening's own axis first, then turning onto the other (a quadratic with its
 * control point at that corner), because the grove's lattice packs tight against a straight edge and
 * leaves holes along a diagonal one. `width` tiles round the line (and the opening's inner trail) are
 * the CORRIDOR, kept clear of the groves; a `path`-wide trail of `material` runs down its middle as a
 * structure floor, the ground round it blocked, as `planTrail` lays an opening's. With `lot` (a sprite's
 * `{ w, h }` tiles) a building lot beside the clearing joins the corridor: the sprite plus the buildings'
 * `spacing` ring, west or east of the hub with its south ring level with it, off the trail. Returns
 * `{ corridor, cells, hub, lot }` (cell index sets, the hub's cell, the lot's sprite corner or null), or
 * null when the area type has no trail.
 */
export function planAreaTrail(roomConfig, openings, plan, occupancy, interior, biomeGround) {
  const spec = areaProfile(roomConfig).trail;
  if (!spec) return null;
  const { width, height } = roomConfig;

  let hub = null;
  let best = Infinity;
  for (let i = 0; i < width * height; i++) {
    if (!interior.mask[i] || occupancy[i] || biomeGround[i] === Material.WATER) continue;
    const x = i % width;
    const d = (x - width / 2) ** 2 + ((i - x) / width - height / 2) ** 2;
    if (d < best) { best = d; hub = { x, y: (i - x) / width }; }
  }
  if (!hub) throw new Error(`${roomConfig.name}: no free ground for the trail's clearing`);

  const corridor = new Set();
  const cells = new Set();
  const inside = (x, y) => inBounds(x, y, width, height) && interior.mask[idx(x, y, width)] === 1;
  const around = (x, y, r, into) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inside(x + dx, y + dy)) into.add(idx(x + dx, y + dy, width));
  };
  const lo = -Math.floor((spec.path - 1) / 2);
  const reach = Math.floor((spec.width - 1) / 2);
  for (const o of openings) {
    const lanes = o.trail.map((run) => run.filter((c) => o.uOf(c) <= o.edgeOf(c)));
    for (const run of lanes) for (const c of run) around(c.x, c.y, reach, corridor);
    // From the middle of the opening trail's innermost row.
    const start = { x: lanes.reduce((s, run) => s + run[0].x, 0) / lanes.length, y: lanes.reduce((s, run) => s + run[0].y, 0) / lanes.length };
    const len = Math.hypot(hub.x - start.x, hub.y - start.y);
    const northSouth = o.side === Side.NORTH || o.side === Side.SOUTH;
    const ctrl = northSouth ? { x: start.x, y: hub.y } : { x: hub.x, y: start.y };
    const steps = Math.ceil(len * 4);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      const px = Math.round(u * u * start.x + 2 * u * t * ctrl.x + t * t * hub.x);
      const py = Math.round(u * u * start.y + 2 * u * t * ctrl.y + t * t * hub.y);
      around(px, py, reach, corridor);
      for (let dy = lo; dy < lo + spec.path; dy++) for (let dx = lo; dx < lo + spec.path; dx++) if (inside(px + dx, py + dy)) cells.add(idx(px + dx, py + dy, width));
    }
  }
  for (let dy = -spec.hub; dy <= spec.hub; dy++) {
    for (let dx = -spec.hub; dx <= spec.hub; dx++) if (dx * dx + dy * dy <= spec.hub * spec.hub && inside(hub.x + dx, hub.y + dy)) corridor.add(idx(hub.x + dx, hub.y + dy, width));
  }
  let lot = null;
  if (spec.lot) {
    const { spacing } = CONFIG.buildings;
    const { w, h } = spec.lot;
    const fits = (x0, y0) => {
      for (let y = y0 - spacing; y < y0 + h + spacing; y++) {
        for (let x = x0 - spacing; x < x0 + w + spacing; x++) {
          if (!inside(x, y)) return false;
          const i = idx(x, y, width);
          if (occupancy[i] || biomeGround[i] === Material.WATER) return false;
          if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h && corridor.has(i) && !lotOk(i)) return false;
        }
      }
      return true;
    };
    // The sprite may not stand on the trail or the clearing; its ring may.
    const lotOk = (i) => false;
    const sides = (hub.x + hub.y) % 2 ? [-1, 1] : [1, -1];
    for (const dy of [0, -1, 1, -2, 2]) {
      for (const side of sides) {
        const x = side < 0 ? hub.x - spec.hub - w : hub.x + spec.hub + 1;
        const y = hub.y + dy - h;
        if (!lot && fits(x, y)) lot = { x, y };
      }
    }
    if (lot) {
      for (let y = lot.y - spacing; y < lot.y + h + spacing; y++) for (let x = lot.x - spacing; x < lot.x + w + spacing; x++) corridor.add(idx(x, y, width));
    }
  }

  for (const i of cells) {
    if (biomeGround[i] === Material.WATER) continue;
    plan.floor[i] = spec.material;
    plan.blocked[i] = 0;
  }
  for (const i of cells) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (plan.floor[n] === null) plan.blocked[n] = 1;
      }
    }
  }
  return { corridor, cells, hub, lot };
}

/**
 * The groves' blobs on the plan — see the section docblock, step 1. `keepFrom` is the openings' cells
 * (corridors, trails, arrivals) the blobs keep `clearance` off; `trail` is `planAreaTrail`'s. Returns
 * `{ mask, groves, keepOpen }` — `groves` each blob's cell indices, in map order; `keepOpen` the trail's
 * corridor, which no grove cell may cover, crowns included — or null when the area type has none.
 */
export function planGroves(roomConfig, plan, occupancy, interior, biomeGround, keepFrom, trail) {
  const spec = areaProfile(roomConfig).objects.groves;
  if (!spec) return null;
  const { width, height, globalX, globalY } = roomConfig;
  const n = width * height;
  const nearOpening = distanceFrom(keepFrom, width, height, spec.clearance);
  const want = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!interior.mask[i] || occupancy[i] || nearOpening[i] < spec.clearance || biomeGround[i] === Material.WATER) continue;
    if (plan.desert[i] || plan.floor[i] !== null || plan.keepDry[i]) continue;
    if (trail && trail.corridor.has(i)) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (spec.noise && groundNoise(globalX + x, globalY + y, spec.noise.frequency, spec.noise.noiseOffset) >= spec.noise.threshold) continue;
    want[i] = 1;
  }

  const mask = new Uint8Array(n);
  const groves = [];
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (!want[s] || seen[s]) continue;
    const blob = [s];
    seen[s] = 1;
    for (let q = 0; q < blob.length; q++) {
      const x = blob[q] % width;
      const y = (blob[q] - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const j = idx(x + dx, y + dy, width);
          if (want[j] && !seen[j]) { seen[j] = 1; blob.push(j); }
        }
      }
    }
    // Cut into world-aligned `split`-tile squares, so a grove that would cut something off costs only
    // its piece of the blob, not the whole stand.
    const pieces = new Map();
    for (const i of blob.sort((a, b) => a - b)) {
      const key = spec.split ? `${Math.floor((globalX + (i % width)) / spec.split)},${Math.floor((globalY + Math.floor(i / width)) / spec.split)}` : '';
      if (!pieces.has(key)) pieces.set(key, []);
      pieces.get(key).push(i);
    }
    for (const piece of pieces.values()) {
      if (piece.length < spec.minCells) continue;
      groves.push(piece);
      for (const i of piece) mask[i] = 1;
    }
  }

  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    occupancy[i] = true;
    plan.blocked[i] = 1;
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (inBounds(x + dx, y + dy, width, height)) plan.borderFloor[idx(x + dx, y + dy, width)] = 1;
    }
  }
  return { mask, groves, keepOpen: trail ? trail.corridor : new Set() };
}

/**
 * The groves' trees — see the section docblock, step 2. `keepClear` is `placeBiomeObjects`' (spawn,
 * boss, interactables, door approaches, guns); `important` the cells that must stay reachable.
 * Returns `{ placed, kept, dropped, stranded, sheets }`: objects per family, groves kept and taken
 * out, cells cut off by the kept ones, and the sheets used.
 */
export function placeGroves(planned, biome, roomConfig, layers, occupancy, interior, keepClear, interactables, spawn, important) {
  const { width, height, globalX, globalY } = roomConfig;
  const { baseLayer, underlayLayer, overlayLayer, objectLayer, structureLayer } = layers;
  const spec = areaProfile(roomConfig).objects.groves;
  const lattice = BORDER_LATTICE[borderRegionOf(roomConfig)];
  const salt = biome.treeSalt + lattice.salt + 9;
  const { columnWidth } = CONFIG.border.forest;
  const { groveSeal: sealDepth, full } = CONFIG.border.forest.sizeByDepth;
  const n = width * height;
  const fullForestFloor = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
  // A grove cell's depth (`lib/forest-depth.mjs`): tiles in from the walkable ground round the groves.
  const groveDepth = distanceFrom([...Array(n).keys()].filter((i) => interior.mask[i] && !planned.mask[i]), width, height, sealDepth + full);
  const nearKept = (x, y) => keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= p.r);

  // Interactables that stand in the way (a trigger or a threshold is walked onto), and which are containers.
  const containerTypes = new Set(Object.values(ContainerType));
  const blocker = new Uint8Array(n);
  const container = new Uint8Array(n);
  const blockers = interactables.filter((it) => !it.width && !it.height && it.type !== CONFIG.interiors.doorwayType);
  for (const it of blockers) {
    blocker[idx(it.x, it.y, width)] = 1;
    if (containerTypes.has(it.type)) container[idx(it.x, it.y, width)] = 1;
  }
  // Any object cell, crown included, is closed, as the playable mask floods.
  const open = (i) => interior.mask[i] === 1 && baseLayer[i] !== 0 && structureLayer[i] === 0
    && !isWaterGid(overlayLayer[i]) && objectLayer[i] === 0;
  const flood = (passContainers) => {
    const reach = new Uint8Array(n);
    const start = idx(spawn.x, spawn.y, width);
    const walk = (i) => open(i) && (!blocker[i] || (passContainers && container[i]));
    if (!walk(start)) return reach;
    const queue = [start];
    reach[start] = 1;
    for (let q = 0; q < queue.length; q++) {
      const x = queue[q] % width;
      const y = (queue[q] - x) / width;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const j = idx(x + dx, y + dy, width);
        if (!reach[j] && walk(j)) { reach[j] = 1; queue.push(j); }
      }
    }
    return reach;
  };
  let reach = flood(false);
  // Every cell that must stay reachable: the given points, and the reachable side of every blocker.
  const must = new Set(important.map((p) => idx(p.x, p.y, width)).filter((i) => reach[i]));
  for (const it of blockers) {
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      if (!inBounds(it.x + dx, it.y + dy, width, height)) continue;
      const j = idx(it.x + dx, it.y + dy, width);
      if (reach[j]) must.add(j);
    }
  }

  const placed = {};
  const sheets = new Set();
  let kept = 0;
  let dropped = 0;
  let stranded = 0;
  for (const grove of planned.groves) {
    const inGrove = new Set(grove);
    const cellsPlaced = [];
    /** Places `object` with its foot at (fx, fy) if it fits, its footprint at most `reach` deep; whether it did. */
    const tryPlace = (object, fx, fy, reach = Infinity) => {
      const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
      const fits = cells.every((c) => {
        if (!inBounds(c.x, c.y, width, height)) return false;
        const i = idx(c.x, c.y, width);
        if (baseLayer[i] === 0 || structureLayer[i] !== 0 || isWaterGid(overlayLayer[i]) || objectLayer[i] !== 0) return false;
        if ((occupancy[i] && !inGrove.has(i)) || nearKept(c.x, c.y) || planned.keepOpen.has(i)) return false;
        return !c.blocks || (inGrove.has(i) && groveDepth[i] <= reach && overlayLayer[i] === 0 && (underlayLayer[i] === 0 || underlayLayer[i] === fullForestFloor));
      });
      if (!fits) return false;
      for (const c of cells) {
        const i = idx(c.x, c.y, width);
        objectLayer[i] = c.gid;
        cellsPlaced.push({ i, wasOccupied: occupancy[i] });
        occupancy[i] = true;
      }
      return true;
    };
    const objects = [];
    const xs = grove.map((i) => i % width);
    const ys = grove.map((i) => Math.floor(i / width));
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let bx = Math.floor((globalX + minX - 1) / columnWidth); bx <= Math.floor((globalX + maxX) / columnWidth); bx++) {
      const shift = bx & 1 ? lattice.shift : 0;
      for (let band = gridBandAt(lattice, globalY + minY - shift); band <= gridBandAt(lattice, globalY + maxY + 1 - shift); band++) {
        const { object, x, y } = borderBlockCandidate(lattice, salt, bx, band);
        if (tryPlace(object, x - globalX, y - globalY, sealDepth)) objects.push(object);
      }
    }
    // The deep fill: past the lattice's `groveSeal` tiles, bigger trees the deeper.
    // Bottom row first, left to right, so every crown grows into cells not yet tried (a 2-wide
    // object's foot is its left cell); each foot's size is its own depth's.
    const row = (i) => Math.floor(i / width);
    const deepFeet = grove.filter((i) => groveDepth[i] > sealDepth)
      .sort((a, b) => row(b) - row(a) || a - b);
    for (const i of deepFeet) {
      if (objectLayer[i] !== 0) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (const object of deepFillCandidates(lattice.families, groveDepth[i], globalX + x, globalY + y, salt + 8)) {
        if (tryPlace(object, x, y)) { objects.push(object); break; }
      }
    }
    // The edge: single trees and bushes of the border's `edge` families on the cells the lattice left.
    const edgeFamilies = [...new Set(lattice.edgePool.map((o) => o.family))];
    for (const i of [...grove].reverse()) {
      if (objectLayer[i] !== 0) continue;
      const x = i % width;
      const y = (i - x) / width;
      if (cellHash(globalX + x, globalY + y, salt + 1) >= spec.edgeChance) continue;
      const family = weightedKey(lattice.edge, edgeFamilies, cellHash(globalX + x, globalY + y, salt + 2));
      const ofFamily = lattice.edgePool.filter((o) => o.family === family);
      const sizes = [...new Set(ofFamily.map((o) => o.size))];
      const size = sizeAtDepth(groveDepth[i], sizes, cellHash(globalX + x, globalY + y, salt + 3));
      const variants = ofFamily.filter((o) => o.size === size);
      const object = variants[Math.floor(cellHash(globalX + x, globalY + y, salt + 4) * variants.length)];
      if (tryPlace(object, x, y)) objects.push(object);
    }

    // Cut off: what was reachable and is not now, outside the grove itself (its crowns' pockets are its own).
    const own = new Set(cellsPlaced.map((c) => c.i));
    const after = flood(false);
    const passing = flood(true);
    let lost = 0;
    let ok = [...must].every((i) => after[i]);
    for (let i = 0; ok && i < n; i++) {
      if (passing[i] && !after[i] && !container[i]) ok = false;
      if (reach[i] && !after[i] && open(i) && !inGrove.has(i) && !own.has(i)) lost++;
    }
    if (ok && spec.maxStranded !== null && lost > spec.maxStranded) ok = false;
    if (!ok) {
      for (const { i, wasOccupied } of cellsPlaced.reverse()) {
        objectLayer[i] = 0;
        occupancy[i] = wasOccupied;
      }
      for (const i of grove) occupancy[i] = false;
      dropped++;
      continue;
    }
    reach = after;
    kept++;
    stranded += lost;
    for (const object of objects) {
      const key = `${object.family} ${object.role}`;
      placed[key] = (placed[key] ?? 0) + 1;
      sheets.add(object.sheet);
    }
  }
  const capped = capGroves(planned, roomConfig, layers, occupancy, interior, nearKept, interactables);
  for (const sheet of capped.sheets) sheets.add(sheet);
  // The trail's corridor stays clear of the biome's own objects too.
  for (const i of planned.keepOpen) occupancy[i] = true;
  return { placed, kept, dropped, stranded, caps: capped.caps, sheets };
}

/**
 * Shuts the groves to the player's real box: the tile checks above close every object cell, but a crown
 * is walked under, and between two rows of a grove's lattice runs a corridor under them. So a pixel flood
 * from all the walkable ground round the groves (`borderLeakTest`, their depths for its zones), and
 * wherever it gets more than `border.forest.cap.groveReach` tiles into one, the first of its trees the
 * route crosses is capped (`createCapper`) — in that tree's own cells, which the tile floods already
 * closed, so no route they found is lost. Returns `{ caps, sheets }`.
 */
function capGroves(planned, roomConfig, layers, occupancy, interior, nearKept, interactables) {
  const { width, height } = roomConfig;
  const { underlayLayer, overlayLayer, objectLayer } = layers;
  const { groveReach, rounds } = CONFIG.border.forest.cap;
  const n = width * height;
  // The groves' depths in the border's terms: a grove's tree cell, its tiles in from any cell that isn't one
  // — open ground, a clearing the grove left, the band's pockets a grove by the ring may open onto — the
  // ground inside the ring 0 (the flood's seeds), and the rest -1 (never a seed, never out).
  const wooded = (i) => planned.mask[i] && objectLayer[i] !== 0;
  const depth = distanceFrom([...Array(n).keys()].filter((i) => !wooded(i)), width, height, groveReach + 2);
  const distOut = new Int32Array(n);
  for (let i = 0; i < n; i++) distOut[i] = wooded(i) ? Math.max(1, depth[i]) : interior.mask[i] ? 0 : -1;
  const zones = { distOut };
  const keepOut = new Set(planned.keepOpen);
  // A grove cell is free to the capper where nothing stands on it; everything else stays as it is.
  const free = Uint8Array.from(occupancy, (o, i) => (planned.mask[i] && objectLayer[i] === 0 ? 0 : o ? 1 : 0));
  for (let i = 0; i < n; i++) if (planned.mask[i] && nearKept(i % width, Math.floor(i / width))) keepOut.add(i);
  const wet = Array.from(overlayLayer, (gid) => (isWaterGid(gid) ? Material.WATER : null));
  // The openings' triggers shut, as the border's flood has them: past one the player is handed on.
  const triggers = interactables.filter((it) => it.width || it.height).map((it) => ({
    x0: it.x * CELL_PX, y0: it.y * CELL_PX, x1: (it.x + (it.width ?? 1)) * CELL_PX, y1: (it.y + (it.height ?? 1)) * CELL_PX,
  }));
  const fullForestFloor = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
  const footing = (i) => (planned.mask[i] && overlayLayer[i] === 0 && (underlayLayer[i] === 0 || underlayLayer[i] === fullForestFloor)
    ? Footing.FULL_GRASS : Footing.NONE);
  const capper = createCapper(roomConfig, layers, free, zones, keepOut, wet, { waterMargin: 0, footing });
  let caps = 0;
  for (; caps < rounds; caps++) {
    const escape = borderLeakTest(width, height, layers, zones, wet, { reach: groveReach })(triggers);
    if (!escape) break;
    let pieces = [];
    for (const c of escape.route) {
      if (distOut[idx(c.x, c.y, width)] < 1) continue;
      pieces = capper.capObject(c.x, c.y);
      if (pieces.length > 0) break;
    }
    if (pieces.length === 0) throw new Error(`${roomConfig.name}: a grove is open ${groveReach}+ tiles deep at (${escape.x}, ${escape.y}) and no cap fits`);
    for (const p of pieces) for (const c of p.object.cells) occupancy[idx(p.x + c.dx, p.y + c.dy, width)] = true;
  }
  return { caps, sheets: capper.sheets };
}
