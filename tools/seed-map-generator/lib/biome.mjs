// World biome: per-block object candidates, lakes, rivers, forests, deserts and sand,
// `biomeTerrain`, and the memoised `planWorld`.

import { gidFor, GRASS_CENTER_GID, LayerName, Material, Tile } from './tiles.mjs';
import { Footing, ObjectRole } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { randFloat, randInt, rng } from './rng.mjs';
import { groundNoise, noise } from './noise.mjs';
import { findConnections, pointSegmentDistance, scatterRoomPositions } from './world-layout.mjs';
import {
  gridBand, gridBandAt, MAX_OBJECT_H, MAX_OBJECT_W, OBJECT_GRIDS, OBJECTS_BY_ROLE, weightedKey,
} from './biome-objects.mjs';
import { createLayer, idx, inBounds } from './grid.mjs';
import { borderReach } from './perimeter.mjs';
import { areaProfile } from './area-profile.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// World biome — lakes, rivers and forests that span chunks (`CONFIG.biome`)
//
// `planBiome` is the only part that draws from `rng()`: it fixes where each feature is. Everything
// after it is a pure function of a world tile — `biomeCellAt` — built from noise and `cellHash`, so
// the answer for a tile never depends on who asks or in what order. That is what lets a chunk take
// exactly the slice of a lake that the world map draws around it, with no seam to reconcile.
// ─────────────────────────────────────────────────────────────────────────────


/** The region whose chunk centre is nearest world tile (x, y) — whose `flora` grows there. */
function regionAt(biome, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const seed of biome.regionSeeds) {
    const d = (seed.x - x - 0.5) ** 2 + (seed.y - y - 0.5) ** 2;
    if (d < bestD) { bestD = d; best = seed.region; }
  }
  return best;
}

function inAnyForest(biome, x, y) {
  return biome.forests.some((f) => isForest(f, x, y));
}

/**
 * The candidate object of block `bx` in band `band` of `role`'s grid, or null: `{ role, object,
 * x, y }` with (x, y) the foot's world tile. Pure in the block and `footingAt(x, y)` — the caller's
 * ground, since only it knows what its tiles hold — so the same block gives the same answer to
 * every caller that sees the same ground. Footing is checked here (it narrows which objects can
 * stand at the spot); everything about OTHER objects is the caller's.
 *
 * The variation index is `(bx + 2·(band & 1)) mod n`: it steps by one along a band, and by two
 * between neighbouring bands — which, with every other band staggered a tile, differs from both
 * blocks a staggered band overlaps. So for n ≥ 3 no block repeats its four neighbours' variation.
 *
 * `chanceAt(role, x, y)`, when given, overrides the region's chance for a block whose first spot is
 * (x, y) — a chunk's area type inside its ring (`objects.inside`); undefined keeps the region's. Each
 * world tile is inside at most one ring, so the candidate is still a pure function of the tile.
 */
function blockCandidate(biome, role, bx, band, footingAt, chanceAt) {
  const grid = OBJECT_GRIDS[role];
  const { top, h } = gridBand(grid, band);
  const left = bx * grid.w + (grid.stagger && (band & 1) ? 1 : 0);
  const salt = biome.treeSalt + grid.salt;
  // The chance roll, region and forest are the block's, read at its first hashed spot; if the
  // ground there holds nothing of this role, the block's other spots are tried in a fixed order.
  const spots = grid.spot.cols * grid.spot.rows;
  const first = Math.floor(cellHash(bx, band, salt + 1) * spots);
  const spotAt = (k) => {
    const s = (first + k) % spots;
    return { x: left + (s % grid.spot.cols), y: top + h - 1 - Math.floor(s / grid.spot.cols) };
  };
  const spec = CONFIG.biome.objects.flora[regionAt(biome, spotAt(0).x, spotAt(0).y)]?.[role];
  if (!spec) return null;
  const forest = inAnyForest(biome, spotAt(0).x, spotAt(0).y);
  const chance = chanceAt?.(role, spotAt(0).x, spotAt(0).y) ?? (forest ? spec.forest : spec.open);
  if (cellHash(bx, band, salt) >= chance) return null;

  let x = 0;
  let y = 0;
  let pool = [];
  for (let k = 0; k < spots && pool.length === 0; k++) {
    ({ x, y } = spotAt(k));
    pool = OBJECTS_BY_ROLE[role].filter((o) => (spec.families[o.family] ?? 0) > 0
      && (!grid.exactHeight || o.h === h)
      && x + o.minDx >= left && x + o.maxDx <= left + grid.w - 1 - grid.gutter
      && y + o.minDy >= top + grid.gutter && y + o.maxDy <= top + h - 1
      && o.cells.every((c) => !c.foot || o.footings.includes(footingAt(x + c.dx, y + c.dy)))
      && (o.role !== ObjectRole.SHORE || o.cells.some((c) => c.foot && besideWater(x + c.dx, y + c.dy, footingAt)))
      && (!o.onWater || o.cells.every((c) => inOpenWater(x + c.dx, y + c.dy, footingAt))));
  }
  if (pool.length === 0) return null;

  const family = weightedKey(spec.families, [...new Set(pool.map((o) => o.family))], cellHash(bx, band, salt + 3));
  const ofFamily = pool.filter((o) => o.family === family);
  const sizes = [...new Set(ofFamily.map((o) => o.size))];
  const size = spec.sizes
    ? weightedKey(spec.sizes, sizes, cellHash(bx, band, salt + 4))
    : sizes[Math.floor(cellHash(bx, band, salt + 4) * sizes.length)];
  if (size === null) return null;
  const variants = ofFamily.filter((o) => o.size === size);
  const n = variants.length;
  const object = variants[(((bx + 2 * (band & 1)) % n) + n) % n];

  if (grid.forestInset > 0) {
    const fp = object.cells.filter((c) => c.blocks);
    const d = grid.forestInset;
    for (let ty = y + Math.min(object.minDy, ...fp.map((c) => c.dy)) - d; ty <= y + object.maxDy + d; ty++) {
      for (let tx = x + Math.min(...fp.map((c) => c.dx)) - d; tx <= x + Math.max(...fp.map((c) => c.dx)) + d; tx++) {
        if (!inAnyForest(biome, tx, ty)) return null;
      }
    }
  }
  return { role, object, x, y };
}

/** Whether one of world tile (x, y)'s eight neighbours is open water on the caller's ground — `ObjectRole.SHORE`'s anchor. */
function besideWater(x, y, footingAt) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && footingAt(x + dx, y + dy) === Footing.WATER) return true;
    }
  }
  return false;
}

/** Whether world tile (x, y) and all eight of its neighbours are water — `ObjectRole.FLOATING`'s anchor, so a pad never sits on a shore edge piece. */
function inOpenWater(x, y, footingAt) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (footingAt(x + dx, y + dy) !== Footing.WATER) return false;
    }
  }
  return true;
}

/**
 * Every biome candidate that could put a cell in the world-tile rectangle [minX, maxX]×[minY, maxY],
 * role by role in `ObjectRole` order and row-major within a role — the order callers must keep them
 * in, so that where two candidates contest a cell the same one wins everywhere. `chanceAt`: see
 * `blockCandidate`.
 */
export function* biomeObjectCandidates(biome, minX, minY, maxX, maxY, footingAt, chanceAt = null) {
  for (const role of Object.values(ObjectRole)) {
    const grid = OBJECT_GRIDS[role];
    const lastBand = gridBandAt(grid, maxY + MAX_OBJECT_H - 1);
    for (let band = gridBandAt(grid, minY); band <= lastBand; band++) {
      const lastBx = Math.floor(maxX / grid.w);
      for (let bx = Math.floor((minX - MAX_OBJECT_W) / grid.w) - 1; bx <= lastBx; bx++) {
        const candidate = blockCandidate(biome, role, bx, band, footingAt, chanceAt);
        if (candidate) yield candidate;
      }
    }
  }
}

/**
 * Whether no cell within `clearance` tiles of `candidate`'s rectangle (its own cells excepted) is
 * `taken` — the role's `clearance`, which keeps a standalone object standalone.
 */
export function clearOfOthers(candidate, taken) {
  const d = OBJECT_GRIDS[candidate.role].clearance;
  if (d <= 0) return true;
  const { object: o, x, y } = candidate;
  for (let ty = y + o.minDy - d; ty <= y + o.maxDy + d; ty++) {
    for (let tx = x + o.minDx - d; tx <= x + o.maxDx + d; tx++) {
      const own = tx >= x + o.minDx && tx <= x + o.maxDx && ty >= y + o.minDy && ty <= y + o.maxDy;
      if (!own && taken(tx, ty)) return false;
    }
  }
  return true;
}

/** A fixed pseudo-random value in [0, 1) for an integer tile and salt — `rng()` with no state. */
export function cellHash(x, y, salt) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Fixes every biome feature in world tiles, from the laid-out chunks. Returns the plan that
 * `biomeCellAt` reads: the world `bounds` the terrain covers, and each lake, river and forest.
 * Must run after `findConnections` and before any chunk is generated, in that order in every
 * process that calls it — `gen-minimap.mjs` replays it through `planWorld` and gets the same plan
 * only because the `rng()` stream is in the same state.
 */
function planBiome(placedRooms) {
  const { margin, lakes: lakeCfg, rivers: riverCfg, forests: forestCfg } = CONFIG.biome;
  const boundsOf = (rooms) => ({
    minX: Math.min(...rooms.map((r) => r.globalX)) - margin,
    minY: Math.min(...rooms.map((r) => r.globalY)) - margin,
    maxX: Math.max(...rooms.map((r) => r.globalX + r.width)) + margin,
    maxY: Math.max(...rooms.map((r) => r.globalY + r.height)) + margin,
  });
  // The terrain covers every chunk; the lakes, rivers and forests are drawn over the layout's own (`rooms[].place`d chunks
  // appended to it left out), so appending one moves none of them.
  const terrain = boundsOf(placedRooms);
  const bounds = boundsOf(placedRooms.filter((r) => !r.place));
  const ringRadius = (r) => borderReach(r);
  const anywhere = () => ({ x: randFloat(bounds.minX, bounds.maxX), y: randFloat(bounds.minY, bounds.maxY) });

  const lakes = [];
  for (let n = 0; n < lakeCfg.count; n++) {
    const radius = randFloat(lakeCfg.radius.min, lakeCfg.radius.max);
    for (let attempt = 0; attempt < lakeCfg.attempts; attempt++) {
      const c = anywhere();
      // The lake's farthest possible shore, not its centre, keeps `ringClearance` off every wall ring.
      const reach = radius * (1 + lakeCfg.shapeNoise);
      const clearOfRings = placedRooms.every((r) => Math.hypot(c.x - r.centerX, c.y - r.centerY) >= ringRadius(r) + reach + lakeCfg.ringClearance);
      const clearOfLakes = lakes.every((l) => Math.hypot(c.x - l.x, c.y - l.y) >= l.radius + radius + 4);
      if (!clearOfRings || !clearOfLakes) continue;
      lakes.push({ x: c.x, y: c.y, radius, noiseOffset: randFloat(0, 1000) });
      break;
    }
  }
  if (lakes.length < lakeCfg.count) console.warn(`  biome: only ${lakes.length}/${lakeCfg.count} lakes found room`);
  if (riverCfg.count > 0 && lakes.length === 0) throw new Error('biome: rivers need a lake to run into, and none was placed');

  // A river starts on the world's rim and runs into its lake, routed around every wall ring.
  const rings = placedRooms.map((r) => ({ x: r.centerX, y: r.centerY, radius: ringRadius(r) }));
  const rivers = [];
  for (let n = 0; n < riverCfg.count; n++) {
    const lake = lakes[n % lakes.length];
    const t = rng();
    const side = randInt(0, 3);
    const start = [
      { x: bounds.minX + t * (bounds.maxX - bounds.minX), y: bounds.minY },
      { x: bounds.maxX, y: bounds.minY + t * (bounds.maxY - bounds.minY) },
      { x: bounds.minX + t * (bounds.maxX - bounds.minX), y: bounds.maxY },
      { x: bounds.minX, y: bounds.minY + t * (bounds.maxY - bounds.minY) },
    ][side];
    const noiseOffset = randFloat(0, 1000);
    const width = randInt(riverCfg.width.min, riverCfg.width.max);
    const points = routeRiver(bounds, rings, start, lake, width, noiseOffset);
    if (!points) {
      console.warn(`  biome: river ${n} found no course to its lake that keeps clear of every wall ring — dropped`);
      continue;
    }
    rivers.push({ points, width, lake, box: polylineBox(points, width / 2) });
  }

  const forests = [];
  const addForest = (centre) => forests.push({
    x: centre.x,
    y: centre.y,
    radius: randFloat(forestCfg.radius.min, forestCfg.radius.max),
    noiseOffset: randFloat(0, 1000),
  });
  for (const region of forestCfg.anchors) {
    const { center } = CONFIG.world.regions[region];
    addForest({ x: center.x + randFloat(-20, 20), y: center.y + randFloat(-20, 20) });
  }
  for (let n = 0; n < forestCfg.extra; n++) addForest(anywhere());
  const treeSalt = Math.floor(rng() * 0x7fffffff);

  // Drawn after everything above, so adding deserts moved no lake, river, forest or tree.
  const desertCfg = CONFIG.biome.deserts;
  const deserts = [];
  const addDesert = (centre) => deserts.push({
    x: centre.x,
    y: centre.y,
    radius: randFloat(desertCfg.radius.min, desertCfg.radius.max),
    noiseOffset: randFloat(0, 1000),
  });
  // One on every chunk whose area type lays a desert, in room order.
  for (const room of placedRooms) if (areaProfile(room).ground.desert) addDesert({ x: room.centerX, y: room.centerY });
  for (let n = 0; n < desertCfg.extra; n++) addDesert(anywhere());

  // Not drawn from `rng()`: which region's flora grows on a tile is its nearest chunk's (`regionAt`).
  const regionSeeds = placedRooms.map((r) => ({ x: r.centerX, y: r.centerY, region: r.region }));

  return { bounds: terrain, lakes, rivers, forests, deserts, treeSalt, regionSeeds };
}

function isLakeWater(lake, x, y) {
  const dx = x + 0.5 - lake.x;
  const dy = y + 0.5 - lake.y;
  const reach = lake.radius * (1 + CONFIG.biome.lakes.shapeNoise);
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return false;
  const angle = Math.atan2(dy, dx);
  const wobble = noise(Math.cos(angle) * 2 + lake.noiseOffset, Math.sin(angle) * 2 + lake.noiseOffset) - 0.5;
  return Math.hypot(dx, dy) < lake.radius * (1 + wobble * 2 * CONFIG.biome.lakes.shapeNoise);
}

/** Bounding box of a polyline, grown by `pad` on every side. */
function polylineBox(points, pad) {
  return {
    minX: Math.min(...points.map((p) => p.x)) - pad,
    minY: Math.min(...points.map((p) => p.y)) - pad,
    maxX: Math.max(...points.map((p) => p.x)) + pad,
    maxY: Math.max(...points.map((p) => p.y)) + pad,
  };
}

/** Whether no point of the polyline comes within `keepOut(ring)` of a ring's centre. */
function polylineClearOfRings(points, rings, keepOut) {
  for (let i = 1; i < points.length; i++) {
    for (const ring of rings) {
      if (pointSegmentDistance(ring, points[i - 1], points[i]) < keepOut(ring)) return false;
    }
  }
  return true;
}

/** One round of Chaikin corner-cutting, ends pinned. */
function chaikin(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  out.push(points[points.length - 1]);
  return out;
}

const ROUTE_STEPS = [
  { dx: 1, dy: 0, cost: 1 }, { dx: -1, dy: 0, cost: 1 }, { dx: 0, dy: 1, cost: 1 }, { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: Math.SQRT2 }, { dx: 1, dy: -1, cost: Math.SQRT2 },
  { dx: -1, dy: 1, cost: Math.SQRT2 }, { dx: -1, dy: -1, cost: Math.SQRT2 },
];

/**
 * A river's course from `start` on the world's rim into `lake`, as a smooth polyline in world tiles,
 * that keeps the whole band — `width` wide — at least `ringClearance` tiles outside every wall ring.
 * Null if the lake cannot be reached that way.
 *
 * A* over world tiles, 8-connected, with every tile inside a ring's keep-out disc impassable — so the
 * river goes around a town rather than through its wall, and squeezes between two only where the gap
 * really holds it. Each step costs its length times `1 + meander · noise`, so the cheapest course
 * wanders instead of hugging the straight line. The goal is any lake tile outside every keep-out
 * disc: the river joins the lake where it meets it, which may not be the side facing the rim.
 *
 * The tile path is thinned to every `controlSpacing`-th tile and rounded with Chaikin's corner-cutting.
 * Smoothing only ever pulls a curve inside its control polygon, so it can cut a corner into a disc it
 * was skirting; the smoothed curve is therefore re-checked, and if it fails, the raw tile path — clear
 * by construction — is used instead. That backbone is then snaked (`snakeRiver`).
 */
function routeRiver(bounds, rings, start, lake, width, noiseOffset) {
  const { ringClearance, meander, meanderFrequency, controlSpacing } = CONFIG.biome.rivers;
  const keepOut = (ring) => ring.radius + width / 2 + ringClearance;
  const ox = Math.floor(bounds.minX);
  const oy = Math.floor(bounds.minY);
  const w = Math.ceil(bounds.maxX) - ox;
  const h = Math.ceil(bounds.maxY) - oy;
  const count = w * h;
  const centre = (i) => ({ x: ox + (i % w) + 0.5, y: oy + Math.floor(i / w) + 0.5 });

  const blocked = new Uint8Array(count);
  for (const ring of rings) {
    const r = keepOut(ring);
    for (let y = Math.max(0, Math.floor(ring.y - r - oy)); y <= Math.min(h - 1, Math.ceil(ring.y + r - oy)); y++) {
      for (let x = Math.max(0, Math.floor(ring.x - r - ox)); x <= Math.min(w - 1, Math.ceil(ring.x + r - ox)); x++) {
        if (Math.hypot(ox + x + 0.5 - ring.x, oy + y + 0.5 - ring.y) < r) blocked[y * w + x] = 1;
      }
    }
  }

  const clampX = (v) => Math.max(0, Math.min(w - 1, Math.floor(v - ox)));
  const clampY = (v) => Math.max(0, Math.min(h - 1, Math.floor(v - oy)));
  const startIdx = clampY(start.y) * w + clampX(start.x);
  if (blocked[startIdx]) return null;

  // Keep off the world's own edge, bar a mouth around the start: the open strip along the border
  // is otherwise the cheapest road anywhere, and a river drawn along it is half cut off.
  const edge = Math.ceil(width / 2 + CONFIG.biome.rivers.snake.amplitude);
  const mouth = edge * 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= edge && y >= edge && x < w - edge && y < h - edge) continue;
      const c = centre(y * w + x);
      if (Math.hypot(c.x - start.x, c.y - start.y) > mouth) blocked[y * w + x] = 1;
    }
  }
  const isGoal = (i) => isLakeWater(lake, ox + (i % w), oy + Math.floor(i / w));

  // A* — the heuristic is the straight-line distance to the lake's edge, admissible since no step
  // costs less than its length.
  const heuristic = (i) => {
    const c = centre(i);
    return Math.max(0, Math.hypot(c.x - lake.x, c.y - lake.y) - lake.radius * (1 + CONFIG.biome.lakes.shapeNoise));
  };
  const cost = new Float64Array(count).fill(Infinity);
  const from = new Int32Array(count).fill(-1);
  const closed = new Uint8Array(count);
  const heap = [];
  const push = (i, f) => {
    heap.push({ i, f });
    let k = heap.length - 1;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (heap[parent].f <= heap[k].f) break;
      [heap[parent], heap[k]] = [heap[k], heap[parent]];
      k = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };

  cost[startIdx] = 0;
  push(startIdx, heuristic(startIdx));
  let goal = -1;
  while (heap.length > 0) {
    const { i } = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (isGoal(i)) { goal = i; break; }
    const x = i % w;
    const y = (i - x) / w;
    for (const step of ROUTE_STEPS) {
      const nx = x + step.dx;
      const ny = y + step.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (blocked[ni] || closed[ni]) continue;
      const wander = 1 + meander * groundNoise(ox + nx, oy + ny, meanderFrequency, noiseOffset);
      const next = cost[i] + step.cost * wander;
      if (next < cost[ni]) {
        cost[ni] = next;
        from[ni] = i;
        push(ni, next + heuristic(ni));
      }
    }
  }
  if (goal < 0) return null;

  const tiles = [];
  for (let i = goal; i >= 0; i = from[i]) tiles.push(centre(i));
  tiles.reverse();
  // The rim point itself, so the river runs off the edge of the world rather than stopping short.
  const raw = [start, ...tiles];

  const control = raw.filter((_, k) => k % controlSpacing === 0 || k === raw.length - 1);
  const smooth = chaikin(chaikin(chaikin(control)));
  const spine = polylineClearOfRings(smooth, rings, keepOut) ? smooth : raw;
  return snakeRiver(spine, rings, keepOut, noiseOffset);
}

/** Tiles between the points a river's backbone is resampled to before it is snaked. */
const SNAKE_STEP = 2;

/**
 * Winds a river's backbone — clear of every ring, but long and nearly straight — into a snaking
 * course, by pushing each point sideways along the backbone's normal by a sine whose wavelength and
 * height both drift with noise (`CONFIG.biome.rivers.snake`), eased to nothing at both ends.
 *
 * Clearance is kept, not hoped for. Each point takes the largest share of its swing (1, ¾, ½, ¼, 0)
 * that keeps it `keepOut + 1` off every ring; that share is spread to its neighbours (a running
 * minimum) and then averaged, so a bend flattens smoothly as the river passes a town instead of
 * kinking — and since every neighbour's minimum already counts this point, the average can never
 * exceed what this point allows. The finished curve is re-checked segment by segment; if a corner
 * still clips a disc the whole swing is halved and retried, and the backbone is the last resort.
 */
function snakeRiver(spine, rings, keepOut, noiseOffset) {
  const { amplitude, wavelength, wavelengthNoise, taper } = CONFIG.biome.rivers.snake;

  // Resample by arc length, so the wave is measured in tiles rather than in control points.
  const pts = [spine[0]];
  let carry = 0;
  for (let i = 1; i < spine.length; i++) {
    const a = spine[i - 1];
    const b = spine[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let t = SNAKE_STEP - carry;
    while (t <= len) {
      pts.push({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len });
      t += SNAKE_STEP;
    }
    carry = len - (t - SNAKE_STEP);
  }
  pts.push(spine[spine.length - 1]);
  const n = pts.length;
  const total = (n - 1) * SNAKE_STEP;

  // The wave: phase advances by a wavelength that drifts with noise, and the height drifts too.
  const offset = new Float64Array(n);
  let phase = noise(noiseOffset, noiseOffset * 0.5) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const s = i * SNAKE_STEP;
    const drift = 1 + (noise(s * 0.015 + noiseOffset, noiseOffset + 31) - 0.5) * 2 * wavelengthNoise;
    phase += (Math.PI * 2 * SNAKE_STEP) / (wavelength * drift);
    const height = 0.55 + 0.45 * noise(s * 0.02 + noiseOffset + 77, noiseOffset + 53);
    const ease = Math.min(1, s / taper, (total - s) / taper);
    offset[i] = amplitude * height * Math.max(0, ease) * Math.sin(phase);
  }

  const normalAt = (i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  };
  const normals = pts.map((_, i) => normalAt(i));
  const pointClear = (p) => rings.every((ring) => Math.hypot(p.x - ring.x, p.y - ring.y) >= keepOut(ring) + 1);

  // Each point's allowed share of its swing, then spread and softened over `window` points.
  const window = Math.ceil(taper / SNAKE_STEP);
  const shares = [1, 0.75, 0.5, 0.25, 0];
  const allowed = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // No share at all where the backbone itself is inside the +1 margin — it is already clear of
    // the keep-out disc proper, so it stays where it is.
    allowed[i] = shares.find((f) => pointClear({
      x: pts[i].x + normals[i].x * offset[i] * f,
      y: pts[i].y + normals[i].y * offset[i] * f,
    })) ?? 0;
  }
  const spread = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 1;
    for (let j = Math.max(0, i - window); j <= Math.min(n - 1, i + window); j++) m = Math.min(m, allowed[j]);
    spread[i] = m;
  }
  const scale = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - window); j <= Math.min(n - 1, i + window); j++) { sum += spread[j]; count++; }
    scale[i] = sum / count;
  }

  for (let factor = 1; factor >= 0.25; factor /= 2) {
    const course = pts.map((p, i) => ({
      x: p.x + normals[i].x * offset[i] * scale[i] * factor,
      y: p.y + normals[i].y * offset[i] * scale[i] * factor,
    }));
    if (polylineClearOfRings(course, rings, keepOut)) return course;
  }
  return spine;
}

/**
 * Whether world tile (x, y)'s centre lies within half the river's width of its course. Answered from
 * a tile mask of the river's `box`, rasterised on first use — a snaked river has hundreds of
 * segments, and this is asked several times for every tile of the world.
 */
export function isRiverWater(river, x, y) {
  const { box } = river;
  if (x + 0.5 < box.minX || x + 0.5 > box.maxX || y + 0.5 < box.minY || y + 0.5 > box.maxY) return false;
  if (!river.mask) river.mask = rasteriseRiver(river);
  const { mask, ox, oy, w } = river.mask;
  return mask[(y - oy) * w + (x - ox)] === 1;
}

function rasteriseRiver(river) {
  const { box, points, width } = river;
  const ox = Math.floor(box.minX);
  const oy = Math.floor(box.minY);
  const w = Math.ceil(box.maxX) - ox + 1;
  const h = Math.ceil(box.maxY) - oy + 1;
  const mask = new Uint8Array(w * h);
  const half = width / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    for (let ty = Math.floor(Math.min(a.y, b.y) - half); ty <= Math.ceil(Math.max(a.y, b.y) + half); ty++) {
      for (let tx = Math.floor(Math.min(a.x, b.x) - half); tx <= Math.ceil(Math.max(a.x, b.x) + half); tx++) {
        if (tx < ox || ty < oy || tx >= ox + w || ty >= oy + h) continue;
        if (pointSegmentDistance({ x: tx + 0.5, y: ty + 0.5 }, a, b) < half) mask[(ty - oy) * w + (tx - ox)] = 1;
      }
    }
  }
  return { mask, ox, oy, w };
}

function isForest(forest, x, y) {
  const { edgeNoise, noiseFrequency } = CONFIG.biome.forests;
  return inNoisyBlob(forest, x, y, edgeNoise, noiseFrequency);
}

/** A blob of `radius`, its edge pushed in and out by `edgeNoise` of it — the forest/desert shape. */
function inNoisyBlob(blob, x, y, edgeNoise, noiseFrequency) {
  const d = Math.hypot(x + 0.5 - blob.x, y + 0.5 - blob.y) / blob.radius;
  if (d > 1 + edgeNoise) return false;
  const edge = (noise(x * noiseFrequency + blob.noiseOffset, y * noiseFrequency + blob.noiseOffset) - 0.5) * 2 * edgeNoise;
  return d < 1 + edge;
}

export function isDesert(biome, x, y) {
  const { edgeNoise, noiseFrequency } = CONFIG.biome.deserts;
  return biome.deserts.some((d) => inNoisyBlob(d, x, y, edgeNoise, noiseFrequency));
}

/**
 * How deep a beach is at world tile (x, y), or 0 where this stretch of shore has none. Noise of the
 * place, so the same shore gets the same beach whichever chunk — or the world map — asks.
 */
export function beachWidthAt(x, y) {
  const { frequency, threshold, noiseOffset, width, widthFrequency, widthOffset } = CONFIG.biome.sand.beaches;
  if (groundNoise(x, y, frequency, noiseOffset) >= threshold) return 0;
  const span = width.max - width.min + 1;
  return width.min + Math.min(span - 1, Math.floor(groundNoise(x, y, widthFrequency, widthOffset) * span));
}

/** Farthest `underlayWanted` ever looks for water — past it, `waterDist` may as well be infinite. */
export const SAND_WATER_REACH = Math.max(CONFIG.biome.sand.beaches.width.max, CONFIG.biome.sand.patchWaterClearance);

/** Whether a forest's floor covers world tile (x, y) — any forest blob, outside every desert. */
export function isForestFloor(biome, x, y) {
  return CONFIG.biome.forests.floor !== null && !isDesert(biome, x, y) && biome.forests.some((f) => isForest(f, x, y));
}

/** Whether a forest's floor covers (x, y) or any of its eight neighbours — sand keeps off those. */
function nearForestFloor(biome, x, y) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (isForestFloor(biome, x + dx, y + dy)) return true;
  }
  return false;
}

/**
 * The underlay material world tile (x, y) wants, or null for grass, from what the caller knows of the
 * ground around it: `desert` and `forest` (the biome fills), `nearForest` (forest floor in the 3×3),
 * `wet` (water here), `nearGravel` (gravel within `gravelGap`) and `waterDist` (Chebyshev tiles to
 * the nearest water, Infinity past `SAND_WATER_REACH`). The one rule both a chunk and the world-map
 * gaps apply — each answers the questions from its own ground.
 *
 * A biome fill is wanted everywhere it covers, water included. Outside one, sand under water is
 * wanted only on a beach, which is what lets the water's ragged edge show sand there; everywhere
 * else water keeps the grass beneath it, and its border.
 */
export function underlayWanted(x, y, { desert, forest, nearForest, wet, nearGravel, waterDist }) {
  if (desert) return Material.SAND;
  if (forest) return CONFIG.biome.forests.floor;
  if (nearGravel || nearForest) return null;
  const beach = beachWidthAt(x, y);
  if (wet) return beach > 0 ? Material.SAND : null;
  if (beach > 0 && waterDist <= beach) return Material.SAND;
  const { patches, patchWaterClearance } = CONFIG.biome.sand;
  return waterDist > patchWaterClearance && groundNoise(x, y, patches.frequency, patches.noiseOffset) < patches.threshold
    ? Material.SAND : null;
}

/** The biome's water rasterised over its `bounds`, memoised on the plan — the gaps' beaches read it. */
function biomeWaterGrid(biome) {
  if (biome.waterGrid) return biome.waterGrid;
  const { minX, minY, maxX, maxY } = biome.bounds;
  const width = Math.ceil(maxX - minX);
  const height = Math.ceil(maxY - minY);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[idx(x, y, width)] = isBiomeWater(biome, minX + x, minY + y) ? 1 : 0;
  }
  biome.waterGrid = { minX, minY, width, height, data };
  return biome.waterGrid;
}

/** The underlay material of the world-map gaps at world tile (x, y), or null for grass. */
function gapUnderlayAt(biome, x, y) {
  const grid = biomeWaterGrid(biome);
  const wetAt = (wx, wy) => {
    const gx = wx - grid.minX;
    const gy = wy - grid.minY;
    if (!inBounds(gx, gy, grid.width, grid.height)) return isBiomeWater(biome, wx, wy);
    return grid.data[idx(gx, gy, grid.width)] === 1;
  };
  const { gravelGap } = CONFIG.biome.sand;
  let nearGravel = false;
  for (let dy = -gravelGap; dy <= gravelGap && !nearGravel; dy++) {
    for (let dx = -gravelGap; dx <= gravelGap && !nearGravel; dx++) {
      nearGravel = !wetAt(x + dx, y + dy) && gapPatchAt(biome, x + dx, y + dy) === Material.GRAVEL;
    }
  }
  let waterDist = Infinity;
  for (let r = 0; r <= SAND_WATER_REACH && waterDist === Infinity; r++) {
    for (let dy = -r; dy <= r && waterDist === Infinity; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && wetAt(x + dx, y + dy)) { waterDist = r; break; }
      }
    }
  }
  return underlayWanted(x, y, {
    desert: isDesert(biome, x, y),
    forest: isForestFloor(biome, x, y),
    nearForest: nearForestFloor(biome, x, y),
    wet: waterDist === 0,
    nearGravel,
    waterDist,
  });
}

/** The ground of the world-map gaps at (x, y), as `biomeCellAt` paints it. */
function gapFooting(biome, x, y) {
  const groundAt = (gx, gy) => gapGroundAt(biome, gx, gy);
  const here = groundAt(x, y);
  if (here === null) return gapUnderlayAt(biome, x, y) === Material.SAND ? Footing.NONE : Footing.FULL_GRASS;
  if (here === Material.WATER) return Footing.WATER;
  if (here !== Material.DIRT) return Footing.NONE;
  // Full only with dirt on all eight sides — anything less would be an edge piece in a chunk.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (groundAt(x + dx, y + dy) !== Material.DIRT) return Footing.NONE;
    }
  }
  return Footing.FULL_DIRT;
}

/**
 * The outside ground's overlay at world tile (x, y): water, a dirt or gravel patch, or null for
 * grass. A patch keeps one tile off the water — `separateMaterials` would otherwise open that gap by
 * eroding the WATER side (water yields to dirt and gravel), narrowing a river below its width where
 * it passes a chunk's margin.
 */
function gapGroundAt(biome, x, y) {
  if (isBiomeWater(biome, x, y)) return Material.WATER;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (isBiomeWater(biome, x + dx, y + dy)) return null;
    }
  }
  return gapPatchAt(biome, x, y);
}

/**
 * The outside ground's dirt or gravel patch at (x, y), or null for grass. A desert keeps only its
 * gravel — sand + gravel is the whole of a desert's layering.
 */
function gapPatchAt(biome, x, y) {
  for (const p of CONFIG.biome.gapPatches) {
    if (groundNoise(x, y, p.frequency, p.noiseOffset) >= p.threshold) continue;
    if (p.material !== Material.GRAVEL && isDesert(biome, x, y)) continue;
    return p.material;
  }
  return null;
}

function isBiomeWater(biome, x, y) {
  return biome.lakes.some((l) => isLakeWater(l, x, y)) || biome.rivers.some((r) => isRiverWater(r, x, y));
}

/**
 * Everything the biome puts on one world tile of the gaps' ground. `water` is a feature every chunk
 * takes wherever it falls; `patch` is the outside ground's dirt or gravel, which a chunk takes only
 * in its grass margin — inside the ring it paints its own. Objects are not per tile — an object is a
 * rectangle that must be free as a whole — so they come from `biomeObjectCandidates`: here via
 * `gapObjects`, in a chunk via `placeBiomeObjects`.
 */
export function biomeCellAt(biome, x, y) {
  const ground = gapGroundAt(biome, x, y);
  const water = ground === Material.WATER;
  return { water, patch: water ? null : ground };
}

/**
 * The biome's objects over the world-tile rectangle `width`×`height` at (`minX`, `minY`), judged on
 * the gaps' own ground (`gapFooting`) — what the world map shows between the chunks. A candidate is
 * kept when its whole rectangle is inside, free, dry (all wet, for `onWater` floating flora), and
 * clear of others by its role's `clearance`.
 * Returns the `objects` and `decor` gid layers (walk-through ground cover goes on the latter).
 */
function gapObjects(biome, minX, minY, width, height) {
  const objects = createLayer(width, height, 0);
  const decor = createLayer(width, height, 0);
  const taken = (x, y) => inBounds(x - minX, y - minY, width, height) && objects[idx(x - minX, y - minY, width)] !== 0;
  const footing = (x, y) => gapFooting(biome, x, y);
  for (const candidate of biomeObjectCandidates(biome, minX, minY, minX + width - 1, minY + height - 1, footing)) {
    const layer = candidate.object.walkThrough ? decor : objects;
    const cells = candidate.object.cells.map((c) => ({ x: candidate.x + c.dx, y: candidate.y + c.dy, gid: c.gid }));
    if (!cells.every((c) => inBounds(c.x - minX, c.y - minY, width, height) && !taken(c.x, c.y)
      && layer[idx(c.x - minX, c.y - minY, width)] === 0 && isBiomeWater(biome, c.x, c.y) === candidate.object.onWater)) continue;
    if (!clearOfOthers(candidate, taken)) continue;
    for (const c of cells) layer[idx(c.x - minX, c.y - minY, width)] = c.gid;
  }
  return { objects, decor };
}

/**
 * The biome over its whole `bounds` as a map-shaped object — `width`, `height` and gid `layers` in
 * world tiles, origin `bounds.minX/minY` — so `gen-minimap.mjs` colours it with the same per-tile
 * pipeline it runs on every chunk. Overlay cells are each material's CENTER tile: at one pixel per
 * tile an edge piece and a centre average to nearly the same colour, so the gaps skip edge-picking.
 */
export function biomeTerrain(biome) {
  const { minX, minY, maxX, maxY } = biome.bounds;
  const width = Math.ceil(maxX - minX);
  const height = Math.ceil(maxY - minY);
  const base = createLayer(width, height, GRASS_CENTER_GID);
  const underlay = createLayer(width, height, 0);
  const overlay = createLayer(width, height, 0);
  const { objects, decor } = gapObjects(biome, minX, minY, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = biomeCellAt(biome, minX + x, minY + y);
      const i = idx(x, y, width);
      const under = gapUnderlayAt(biome, minX + x, minY + y);
      if (under) underlay[i] = gidFor(under, Tile.CENTER);
      if (cell.water) overlay[i] = gidFor(CONFIG.regionGround[regionAt(biome, minX + x, minY + y)]?.water ?? Material.WATER, Tile.CENTER);
      else if (cell.patch) overlay[i] = gidFor(cell.patch, Tile.CENTER);
    }
  }
  return {
    x: minX,
    y: minY,
    width,
    height,
    layers: [
      { name: LayerName.GROUND_BASE, data: base },
      { name: LayerName.GROUND_UNDERLAY, data: underlay },
      { name: LayerName.GROUND_OVERLAY, data: overlay },
      { name: LayerName.GROUND_DECOR, data: decor },
      { name: LayerName.OBJECTS, data: objects },
    ],
  };
}

/**
 * The whole world plan — chunk layout, links, biome — memoised so one process plans it once.
 * `main` builds every map from it; `gen-minimap.mjs` and `verify-maps.mjs` import it to draw and
 * check the same world. Deterministic only while it is the FIRST thing to draw from `rng()`.
 */
let worldPlan = null;
export function planWorld() {
  if (worldPlan) return worldPlan;
  const placedRooms = scatterRoomPositions(CONFIG.rooms);
  const connections = findConnections(placedRooms);
  const biome = planBiome(placedRooms);
  worldPlan = { placedRooms, connections, biome };
  return worldPlan;
}
