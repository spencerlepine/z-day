// World layout: chunk sizes and shapes, scatter and compaction, barriers, and the door links
// between chunks (`findConnections`).

import { BorderKind, SIDE_AXES } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { randInt, rng } from './rng.mjs';
import { createLayer, idx } from './grid.mjs';
import {
  borderKindOf, chunkMapSize, computeInterior, generateBaseAndPerimeter, ringBaseRadius,
} from './perimeter.mjs';
import { doorwayRingCells } from './structures.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// World layout — chunk sizes, positions and links (`CONFIG.world`)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * What the layout needs to know about a `w`×`h` chunk, which its size alone decides: the wall ring
 * and the grass shell are built from map-local noise and nothing else, so this builds them exactly
 * as `generateRoom` will and reads off
 *
 * - `doorCapacity` — how many links it can hold. WALL: how many doors its north arc can always
 *   hold. A placed door rules out its own cell and every cell within `minDoorGap - 1` of it on that
 *   row, so per row at least `ceil(n / (2·gap - 1))` doors fit however `placeConnectionDoor` chooses
 *   them: a guarantee, not an estimate. FOREST: openings take any side, so per side as many corridors
 *   as fit `width + spacing` apart along the ring's radius — the straight middle of the side; past it
 *   `planOpenings` turns the corner onto the next side.
 * - `rows` / `rowAt` — the footprint, i.e. the non-empty `ground-base` cells: per row, the span
 *   `{ y, l, r }` from its first filled cell to its last (`rowAt` is the same, indexed by local y).
 *   A span is a superset of its row, so keeping spans apart keeps the real grass apart too.
 */
const chunkShapeCache = new Map();
function chunkShape(w, h, border) {
  const key = `${w}x${h}:${border}`;
  if (chunkShapeCache.has(key)) return chunkShapeCache.get(key);
  const baseLayer = createLayer(w, h, 0);
  const structureLayer = createLayer(w, h, 0);
  generateBaseAndPerimeter(baseLayer, structureLayer, w, h, border);

  let doorCapacity = 0;
  if (border === BorderKind.WALL) {
    const cells = doorwayRingCells(structureLayer, computeInterior(structureLayer, w, h), w, h);
    const perRow = new Map();
    for (const { y } of cells) perRow.set(y, (perRow.get(y) || 0) + 1);
    const blockedPerDoor = 2 * CONFIG.connections.minDoorGap - 1;
    for (const n of perRow.values()) doorCapacity += Math.ceil(n / blockedPerDoor);
  } else {
    const { width, spacing } = CONFIG.border.forest.opening;
    doorCapacity = Object.keys(SIDE_AXES).length * Math.max(1, Math.floor(ringBaseRadius(w, h) / (width + spacing)));
  }

  const rows = [];
  const rowAt = new Array(h).fill(null);
  for (let y = 0; y < h; y++) {
    let l = -1;
    let r = -1;
    for (let x = 0; x < w; x++) {
      if (baseLayer[idx(x, y, w)] === 0) continue;
      if (l < 0) l = x;
      r = x;
    }
    if (l < 0) continue;
    rowAt[y] = { y, l, r };
    rows.push(rowAt[y]);
  }

  const shape = { doorCapacity, rows, rowAt };
  chunkShapeCache.set(key, shape);
  return shape;
}

/** Rolls tried for a size before a region's `chunkSize` range is declared unusable. */
const SIZE_ROLL_LIMIT = 200;

/** A map size for a chunk rolled in `range` (grown by `chunkMapSize`) that holds at least `CONFIG.world.minDoorCapacity` links (`chunkShape`). */
function rollRoomSize(range, regionName, border) {
  for (let roll = 0; roll < SIZE_ROLL_LIMIT; roll++) {
    const rolled = { w: randInt(range.min, range.max), h: randInt(range.min, range.max) };
    const { w, h } = chunkMapSize(rolled.w, rolled.h);
    if (chunkShape(w, h, border).doorCapacity >= CONFIG.world.minDoorCapacity) return { w, h };
  }
  throw new Error(`region ${regionName}: no chunkSize in ${range.min}..${range.max} fits `
    + `${CONFIG.world.minDoorCapacity} links — widen or raise the range`);
}

/**
 * Whether two placed chunks' footprints keep at least `gap` empty tiles between them. Measured as
 * Chebyshev distance, so diagonal contact counts as touching. Only rows within `gap` of each other
 * can be too close, which keeps this cheap enough to run per placement candidate.
 */
function footprintsApart(a, b, gap) {
  // The bounding boxes alone already far enough apart: the common case, and free.
  const boxDx = Math.max(b.gx - (a.gx + a.w - 1), a.gx - (b.gx + b.w - 1));
  const boxDy = Math.max(b.gy - (a.gy + a.h - 1), a.gy - (b.gy + b.h - 1));
  if (Math.max(boxDx, boxDy) - 1 >= gap) return true;

  for (const ra of a.shape.rows) {
    const ya = a.gy + ra.y;
    for (let yb = ya - gap; yb <= ya + gap; yb++) {
      const rb = b.shape.rowAt[yb - b.gy];
      if (!rb) continue;
      const dx = Math.max(0, b.gx + rb.l - (a.gx + ra.r), a.gx + ra.l - (b.gx + rb.r));
      if (dx <= gap) return false;
    }
  }
  return true;
}

/** Empty tiles between two placed chunks' footprints, by the same measure; negative is overlap. */
function footprintGap(a, b) {
  let best = Infinity;
  for (const ra of a.shape.rows) {
    const ya = a.gy + ra.y;
    for (const rb of b.shape.rows) {
      const dy = Math.abs(b.gy + rb.y - ya);
      if (dy >= best) continue;
      const dx = Math.max(0, b.gx + rb.l - (a.gx + ra.r), a.gx + ra.l - (b.gx + rb.r));
      best = Math.min(best, Math.max(dx, dy));
    }
  }
  return best - 1;
}

export function pointSegmentDistance(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSq));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/** Shortest distance between segments p1–p2 and q1–q2: zero when they cross. */
function segmentDistance(p1, p2, q1, q2) {
  const side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const crosses = side(p1, p2, q1) * side(p1, p2, q2) < 0 && side(q1, q2, p1) * side(q1, q2, p2) < 0;
  if (crosses) return 0;
  return Math.min(
    pointSegmentDistance(p1, q1, q2), pointSegmentDistance(p2, q1, q2),
    pointSegmentDistance(q1, p1, p2), pointSegmentDistance(q2, p1, p2));
}

/** Closest approach of segment p1–p2 to a barrier's centreline. */
function distanceToBarrier(p1, p2, barrier) {
  let distance = Infinity;
  for (let i = 1; i < barrier.points.length; i++) {
    distance = Math.min(distance, segmentDistance(p1, p2, barrier.points[i - 1], barrier.points[i]));
  }
  return distance;
}

/**
 * Whether a straight link between two world points passes through any barrier's band. A link is
 * judged as the line between the two chunks' centres — the line the world map implies — so a link
 * may round a barrier's end but never cut through it. Exported for `verify-maps.mjs`, which holds
 * the generated door graph to the same rule.
 */
export function linkCrossesBarrier(a, b, barriers = CONFIG.world.barriers) {
  return barriers.some((barrier) => distanceToBarrier(a, b, barrier) < barrier.width / 2);
}

/**
 * Whether any of a placed chunk's footprint reaches into a barrier's band. Spans are tested by
 * their cell centres with a tile of clearance, so no cell's square — even its corner — reaches in.
 */
function footprintInBarrier(chunk, barriers) {
  return barriers.some((barrier) => chunk.shape.rows.some(({ y, l, r }) => {
    const cy = chunk.gy + y + 0.5;
    const span = distanceToBarrier({ x: chunk.gx + l + 0.5, y: cy }, { x: chunk.gx + r + 0.5, y: cy }, barrier);
    return span < barrier.width / 2 + 1;
  }));
}

/** The 8 one-tile steps a chunk can take while compacting. */
const COMPACTION_STEPS = [
  { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 },
  { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
  { dx: -1, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1, dy: 1 },
];

/**
 * Steps every chunk one tile at a time toward its region's centre, all of them in turn, until none
 * can get closer without breaking `isValid`. Each move strictly shrinks one distance, so it ends.
 */
function compactTowardRegions(placed, distanceToCentreSq, isValid) {
  for (let moved = true; moved;) {
    moved = false;
    for (const chunk of placed) {
      if (chunk.pinned) continue;
      const from = { gx: chunk.gx, gy: chunk.gy };
      let best = { ...from, distanceSq: distanceToCentreSq(chunk) };
      for (const { dx, dy } of COMPACTION_STEPS) {
        chunk.gx = from.gx + dx;
        chunk.gy = from.gy + dy;
        const d = distanceToCentreSq(chunk);
        if (d < best.distanceSq && isValid(chunk, placed)) best = { gx: chunk.gx, gy: chunk.gy, distanceSq: d };
      }
      chunk.gx = best.gx;
      chunk.gy = best.gy;
      if (best.gx !== from.gx || best.gy !== from.gy) moved = true;
    }
  }
}

/**
 * Lays the chunks out on the world map (`CONFIG.world`), in two stages per chunk.
 *
 * 1. **Sample.** In `CONFIG.rooms` order, each chunk rolls a size from its region's `chunkSize` and
 *    takes the first valid spot sampled from the region's disc whose straight line back to the
 *    region's centre crosses no barrier — so a chunk never starts on the wrong side of one.
 * 2. **Compact.** Then every chunk placed so far is pulled in toward its region's centre
 *    (`compactTowardRegions`), so the next one samples into open space rather than around
 *    scattered starting spots. Placing each chunk at the best spot as it came would put the first
 *    dead centre and ring the rest around it, a cluster three chunks wide; pulling them in
 *    together lets them meet in the middle instead. No `rng()` here, so it stays deterministic.
 *
 * Valid, at both stages, means the WHOLE footprint, grass margin included, keeps `intraRegionGap`
 * empty tiles from every chunk of its own region and `interRegionGap` from every other, and stays
 * out of every barrier's band. Those are hard rules: nothing is ever placed or moved unchecked, and
 * a chunk with no valid starting spot throws rather than landing somewhere arbitrary.
 */
export function scatterRoomPositions(rooms) {
  const { regions, barriers, intraRegionGap, interRegionGap, placementAttempts } = CONFIG.world;
  const placed = [];
  const distanceSq = (chunk, center) => (chunk.gx + chunk.w / 2 - center.x) ** 2 + (chunk.gy + chunk.h / 2 - center.y) ** 2;
  const isValid = (chunk, others) => others.every((p) => p === chunk || footprintsApart(chunk, p,
    p.region === chunk.region ? intraRegionGap : interRegionGap)) && !footprintInBarrier(chunk, barriers);

  for (const [i, room] of rooms.entries()) {
    const region = regions[room.region];
    if (!region) throw new Error(`rooms[${i}] (${room.name}): unknown region "${room.region}"`);
    const border = borderKindOf(room);
    // `place` ({ x, y }, world tiles): a chunk appended to a finished layout, pinned at that top-left corner — its
    // size rolled without moving the shared `rng()` stream, no spot sampled, left out of compaction — so every chunk
    // before it, and every roll after the layout, stays where it was. Such a chunk may roll its own `chunkSize`.
    const before = room.place ? rng.state() : null;
    const { w, h } = rollRoomSize((room.place && room.chunkSize) || region.chunkSize, region.name, border);
    if (room.place) rng.restore(before);
    const chunk = { region: room.region, gx: 0, gy: 0, w, h, shape: chunkShape(w, h, border) };

    if (room.place) {
      Object.assign(chunk, { gx: room.place.x, gy: room.place.y, pinned: true });
      if (!isValid(chunk, placed)) throw new Error(`rooms[${i}] (${room.name}): its \`place\` (${room.place.x}, ${room.place.y}) breaks a gap or a barrier`);
      placed.push(chunk);
      continue;
    }
    let found = false;
    for (let attempt = 0; attempt < placementAttempts && !found; attempt++) {
      // Uniform over the disc: the square root keeps samples from bunching at the centre.
      const angle = rng() * Math.PI * 2;
      const radius = region.radius * Math.sqrt(rng());
      const centre = { x: region.center.x + Math.cos(angle) * radius, y: region.center.y + Math.sin(angle) * radius };
      chunk.gx = Math.round(centre.x - w / 2);
      chunk.gy = Math.round(centre.y - h / 2);
      found = !linkCrossesBarrier(centre, region.center, barriers) && isValid(chunk, placed);
    }
    if (!found) {
      throw new Error(`rooms[${i}] (${room.name}): no spot in region ${region.name} keeps its gaps — `
        + 'raise the region\'s radius, shrink its chunkSize, or move it away from its neighbours');
    }
    placed.push(chunk);
    compactTowardRegions(placed, (c) => distanceSq(c, regions[c.region].center), isValid);
  }

  // A region's disc reaching deep into a neighbour's can start a chunk on the far side of it, where
  // compaction strands it among the wrong cluster. Cheap to detect, and only the config can fix it.
  for (const [i, chunk] of placed.entries()) {
    const own = distanceSq(chunk, regions[chunk.region].center);
    const nearer = Object.entries(regions).find(([id, r]) => id !== chunk.region && distanceSq(chunk, r.center) < own);
    if (nearer) {
      throw new Error(`rooms[${i}] (${rooms[i].name}) ended up nearer ${nearer[1].name} than its own region `
        + `${regions[chunk.region].name} — shrink ${regions[chunk.region].name}'s radius or move the two apart`);
    }
  }

  return placed.map((p, i) => ({
    ...rooms[i],
    width: p.w,
    height: p.h,
    globalX: p.gx,
    globalY: p.gy,
    centerX: p.gx + p.w / 2,
    centerY: p.gy + p.h / 2,
    footprint: p,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Find connections — connect nearby rooms with doors (spanning tree + extra loops)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Links the chunks with doors. First a spanning tree, grown from chunk 0 by always adding the
 * outside chunk with the smallest footprint gap to one already in — so every chunk is reachable,
 * links stay inside a region wherever they can, and the one link joining two regions is their
 * closest pair. Then a few loops, only between chunks at most `maxLoopGap` apart.
 *
 * No link is ever drawn through a barrier (`linkCrossesBarrier`), which is what makes its two sides
 * meet only by going around. And no chunk gets more links than its `doorCapacity`: a link one side
 * can't place would be a one-way door, or for a tree edge a chunk cut off entirely.
 */
export function findConnections(placedRooms) {
  const { maxLoopGap, loopGap } = CONFIG.connections;
  const count = placedRooms.length;
  const connections = [];
  const degree = new Array(count).fill(0);
  const hasRoom = (i) => degree[i] < placedRooms[i].footprint.shape.doorCapacity;
  const link = (a, b) => {
    connections.push([a, b]);
    degree[a]++;
    degree[b]++;
  };

  const centre = (i) => ({ x: placedRooms[i].centerX, y: placedRooms[i].centerY });
  const gap = placedRooms.map((a) => placedRooms.map((b) => (a === b ? 0 : footprintGap(a.footprint, b.footprint))));
  const open = placedRooms.map((_, a) => placedRooms.map((_, b) => !linkCrossesBarrier(centre(a), centre(b))));

  const connected = new Set([0]);
  const remaining = new Set(placedRooms.map((_, i) => i).slice(1));

  while (remaining.size > 0) {
    let bestGap = Infinity;
    let bestFrom = -1, bestTo = -1;

    for (const from of connected) {
      if (!hasRoom(from)) continue;
      for (const to of remaining) {
        if (open[from][to] && gap[from][to] < bestGap) {
          bestGap = gap[from][to];
          bestFrom = from;
          bestTo = to;
        }
      }
    }

    if (bestTo < 0) {
      const cutOff = [...remaining].map((i) => placedRooms[i].name).join(', ');
      throw new Error(`findConnections: ${cutOff} can't be reached — every route in is blocked by a `
        + 'barrier or a chunk with no free door; shorten a barrier or move a region');
    }
    link(bestFrom, bestTo);
    connected.add(bestTo);
    remaining.delete(bestTo);
  }

  // Add extra connections for loops
  const linked = (i, j) => connections.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (gap[i][j] <= maxLoopGap && rng() < 0.3 && open[i][j] && hasRoom(i) && hasRoom(j)) {
        if (!linked(i, j)) link(i, j);
      }
    }
  }

  // Then every remaining pair within `loopGap`, with no `rng()` call so the stream every later pass reads is unchanged.
  // A `place`d chunk is left out: it is appended to a finished layout with its one link.
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (placedRooms[i].place || placedRooms[j].place) continue;
      if (gap[i][j] <= loopGap && open[i][j] && hasRoom(i) && hasRoom(j) && !linked(i, j)) link(i, j);
    }
  }

  return connections;
}
