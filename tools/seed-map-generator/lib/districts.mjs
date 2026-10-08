// Districts (`CONFIG.districts`): a planned block inside an existing chunk — a farmstead, a churchyard, a
// trailer park, a walled base, a main street. Each reserves its rectangle before the chunk's own compounds and
// buildings, which then fill in round it; a room no district names draws nothing here.

import { CONFIG } from './config.mjs';
import { Material } from './tiles.mjs';
import { randInt, rng } from './rng.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { planStructureGround } from './ground-plan.mjs';
import { buildingSheet, placeFenceEnclosure, placeSheetBuilding, stampWallCompound } from './structures.mjs';
import { PROP_CATALOGUE, weightedKey } from './biome-objects.mjs';
import { FencePiece } from './vocabulary.mjs';

/** The `CONFIG.districts` entries hosted by `room` (`districts[*].rooms`), as `[name, spec]`, in config order. */
export function districtsFor(room) {
  return Object.entries(CONFIG.districts).filter(([, spec]) => spec.rooms.includes(room.name));
}

/**
 * Lays the room's districts (`districtsFor`), in config order, and returns what they placed — `{ compounds,
 * buildings, sheets, doors, pens, placedPerSheet, openYards, maxInteriors }`, for `generateRoom` to merge into its own
 * records — or null, drawing nothing, for a room with none.
 *
 * Each district takes a `size` rectangle (shrunk 2 at a time, height first, to its minimum where none fits) whose cells and a
 * `MARGIN` ring round them are all free, walkable interior in the region the chunk's ways in reach: so the
 * ring is a walkway round the block, and laying it can cut nothing off. `place: 'edge'` takes one nearest the
 * playable edge, `place: 'far'` one farthest from the chunk's ways in. A `walls` district is a wall compound on that
 * rectangle (`stampWallCompound`) with its gates where the lanes run out (`gates`), skinned in its own material; `yard: 'grass'` keeps its courtyard grass
 * rather than the compound's rolled floor. Its `lane` (`{ material, width }`) is laid on the ground plan and
 * reserved, and its buildings (`CONFIG.buildings.sheets` sheets, `placeSheetBuilding`) go where its `layout`
 * says. A `fence` district is the same on a chain-link ring (`placeFenceRing`) instead of a wall. Afterwards
 * the rectangle is occupied — but for the strip inside its wall, which the containers line — so nothing of the
 * chunk's own lands in it; a fenced yard's free cells are listed in `openYards`, for `generateRoom` to free again
 * once the chunk's structures are down, so the props and containers fill it.
 */
export function placeDistricts(ctx) {
  const specs = districtsFor(ctx.room);
  if (!specs.length) return null;
  const out = {
    compounds: [], buildings: [], sheets: new Set(), propSheets: new Set(), doors: [], pens: [], placedPerSheet: {}, openYards: [],
    // Each block's rectangle and its lanes' lines (`{ axis, at, width }`), for a city's street grid (lib/streets.mjs).
    rects: [], streets: [],
    maxInteriors: ctx.room.maxInteriors ?? CONFIG.interiors.maxPerMap,
  };
  const reach = reachedRegion(ctx);
  const edge = edgeDistance(ctx);
  for (const [name, spec] of specs) {
    const placed = placeDistrict(ctx, name, spec, out, reach, edge);
    if (!placed) {
      console.log(`  ${ctx.mapId}: district ${name} — no ${spec.size.w.min}x${spec.size.h.min} rectangle free, not placed`);
      continue;
    }
    out.maxInteriors += spec.interiors ?? 0;
    console.log(`  ${ctx.mapId}: district ${name} — ${placed.rect.w}x${placed.rect.h} at (${placed.rect.x}, ${placed.rect.y}), `
      + `${placed.count} buildings (${Object.entries(placed.bySheet).map(([s, k]) => `${k} ${s.replace(/^buildings-/, '')}`).join(', ')}), `
      + `${placed.doors} doors${placed.pens ? `, ${placed.pens} pens` : ''}${placed.gates ? `, ${placed.gates} gate(s)` : ''}`);
  }
  return out;
}

/** The room's `art` with every sheet its districts filled to its `perChunk` taken out (unchanged with no districts). */
export function remainingArt(districts, art) {
  if (!districts || !art) return art;
  const full = (sheet) => (districts.placedPerSheet[sheet] ?? 0) >= (CONFIG.buildings.sheets[sheet]?.perChunk ?? Infinity);
  return Object.fromEntries(Object.entries(art).filter(([sheet]) => !full(sheet)));
}

/** Free tiles kept round a district's rectangle: the walkway round the block, its lanes' run-out, its gates' approach. */
const MARGIN = 1;
/** A `place: 'far'` block's least distance, in tiles, from the playable edge (`findRect`). */
const FAR_EDGE_CLEARANCE = 5;
/** A styled fence ring's corner pieces (`placeFenceRing`), by its rectangle corner (`t`/`b` + `l`/`r`): named for their two arms. */
const FENCE_CORNERS = {
  tl: FencePiece.CORNER_EAST_SOUTH, tr: FencePiece.CORNER_WEST_SOUTH, bl: FencePiece.CORNER_EAST_NORTH, br: FencePiece.CORNER_WEST_NORTH,
};

function placeDistrict(ctx, name, spec, out, reach, edge) {
  const { width, height, structureLayer, occupancy, plan } = ctx;
  // Free tiles round each building (`buildings.spacing` unless the district packs them closer).
  const spacing = spec.spacing ?? CONFIG.buildings.spacing;
  // 1. The rectangle: rolled, then shrunk (its height first) until one fits. None leaves the stream as it was, so
  // the chunk comes out as it would with no district.
  const start = rng.state();
  const w = randInt(spec.size.w.min, spec.size.w.max);
  const h = randInt(spec.size.h.min, spec.size.h.max);
  let rect = null;
  for (let tw = w; !rect && tw >= spec.size.w.min; tw -= 2) {
    for (let th = h; !rect && th >= spec.size.h.min; th -= 2) rect = findRect(ctx, tw, th, spec.place, reach, edge);
  }
  if (!rect) {
    rng.restore(start);
    return null;
  }
  // A `fence` district is walled for its geometry like a `walls` one: its ring is the rectangle's edge.
  const walled = Boolean(spec.walls || spec.fence);
  const x1 = rect.x + rect.w - 1;
  let y1 = rect.y + rect.h - 1;
  // Where a building's sprite may stand: inside the wall and its ring, or (open) the rectangle itself, its ring
  // spilling into the margin.
  const zone = walled
    ? { minX: rect.x + 1 + spacing, minY: rect.y + 1 + spacing, maxX: x1 - 1 - spacing, maxY: y1 - 1 - spacing }
    : { minX: rect.x, minY: rect.y, maxX: x1, maxY: y1 };
  const laneWidth = spec.lane?.width ?? 0;
  const gateWidth = spec.gateWidth ?? (laneWidth || 3);
  const { cornerClearance } = CONFIG.wallCompounds;
  const sheetsOf = (back) => spec.buildings.filter((b) => !b.gate && !b.anchor && Boolean(b.back) === back).map((b) => b.sheet);
  const backHeight = spriteHeight(sheetsOf(true), 'n');
  const rows = spec.layout === 'rows'
    ? planRows(rect, zone, walled, spacing, laneWidth, spriteHeight(sheetsOf(false), 's'), backHeight, spec.rows?.max ?? Infinity)
    : [];
  // A block of lanes ends below its last one (or the facades across it): the rows that did not fit leave no yard.
  if (rows.length && laneWidth) {
    const last = rows[rows.length - 1];
    const laneFoot = last.laneTop + laneWidth - 1 + (walled ? cornerClearance : 0);
    const backFoot = last.backTop === null ? 0 : last.backTop + backHeight - 1 + (walled ? spacing + 1 : 0);
    y1 = Math.min(y1, Math.max(laneFoot, backFoot));
    rect.h = y1 - rect.y + 1;
    zone.maxY = walled ? y1 - 1 - spacing : y1;
  }

  // 2. The wall and its gates: the lanes' ends on the sides they run out of (W / E), a gate at a random spot
  // along any other side named.
  const gates = [];
  const sideGates = [];
  if (walled) {
    for (const side of spec.gates ?? ['S']) {
      if ((side === 'W' || side === 'E') && rows.length && laneWidth) {
        const x = side === 'W' ? rect.x : x1;
        for (const row of rows) for (let y = row.laneTop; y < row.laneTop + laneWidth; y++) gates.push(idx(x, y, width));
        continue;
      }
      const along = side === 'N' || side === 'S';
      const lo = (along ? rect.x : rect.y) + cornerClearance;
      const hi = (along ? x1 : y1) - cornerClearance - gateWidth + 1;
      if (hi < lo) continue;
      const at = randInt(lo, hi);
      const cells = [];
      for (let k = 0; k < gateWidth; k++) {
        const gx = along ? at + k : side === 'W' ? rect.x : x1;
        const gy = along ? (side === 'N' ? rect.y : y1) : at + k;
        cells.push({ x: gx, y: gy });
      }
      gates.push(...cells.map((c) => idx(c.x, c.y, width)));
      sideGates.push({ side, cells });
    }
    const shape = spec.fence
      ? placeFenceRing(ctx, rect, gates, spec.fence, sideGates, out)
      : stampWallCompound(structureLayer, width, height, occupancy, plan, rect.x, rect.y, rect.w, rect.h, gates);
    out.compounds.push({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, ...shape, walls: spec.walls, district: name, containerTypes: spec.containerTypes });
    if (spec.yard === 'grass') {
      for (let y = rect.y; y <= y1; y++) {
        for (let x = rect.x; x <= x1; x++) {
          const i = idx(x, y, width);
          if (plan.floor[i] === null) continue;
          plan.floor[i] = null;
          plan.wearable[i] = 0;
          plan.blocked[i] = 1;
        }
      }
    }
  }
  const yard = new Set(walled ? out.compounds[out.compounds.length - 1].yard : []);
  // The sub-interior the buildings are placed against: the courtyard, or the rectangle and its margin.
  const mask = new Uint8Array(width * height);
  for (let y = rect.y - MARGIN; y <= y1 + MARGIN; y++) {
    for (let x = rect.x - MARGIN; x <= x1 + MARGIN; x++) {
      const i = idx(x, y, width);
      mask[i] = walled ? (yard.has(i) ? 1 : 0) : 1;
    }
  }
  const area = { spacing, mask, minX: rect.x - MARGIN, minY: rect.y - MARGIN, maxX: x1 + MARGIN, maxY: y1 + MARGIN };

  // 3. The lanes, reserved before any building so none stands on one: each row's lane right across the block
  // (out through its gates and the margin), and each side gate's approach, inside and out.
  const lane = new Set();
  for (const row of rows) {
    if (!laneWidth) continue;
    const west = !walled || (spec.gates ?? []).includes('W') ? rect.x - MARGIN : rect.x + 1;
    const east = !walled || (spec.gates ?? []).includes('E') ? x1 + MARGIN : x1 - 1;
    for (let y = row.laneTop; y < row.laneTop + laneWidth; y++) for (let x = west; x <= east; x++) lane.add(idx(x, y, width));
  }
  const approach = new Set();
  for (const { side, cells } of sideGates) {
    const [dx, dy] = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[side];
    for (const c of cells) for (let k = -3; k <= MARGIN; k++) if (k) approach.add(idx(c.x + dx * k, c.y + dy * k, width));
  }
  for (const i of approach) occupancy[i] = true;
  for (const i of lane) occupancy[i] = true;

  // 4. The buildings.
  const queue = [];
  for (const entry of spec.buildings) {
    const n = randInt(entry.count.min, entry.count.max);
    for (let k = 0; k < n; k++) queue.push(entry);
  }
  const before = out.buildings.length;
  const bySheet = {};
  let doors = 0;
  const capped = (sheet) => (out.placedPerSheet[sheet] ?? 0) >= (CONFIG.buildings.sheets[sheet]?.perChunk ?? Infinity);
  // `walk`: the street-lot walk (`planDoorWalk`) from a door down to its lane, for a building fronting one.
  const place = (entry, at, roads = null, walk = null) => {
    const extra = [];
    // An entry's `models`: its own model weights over the sheet's (the botanical garden's palm house, its bandstand).
    const door = placeSheetBuilding(structureLayer, width, height, occupancy, area, plan, entry.sheet, out.buildings, out.sheets,
      null, at, null, extra, roads, null, entry.models ?? null);
    if (door === undefined) return false;
    out.sheets.add(entry.sheet);
    out.placedPerSheet[entry.sheet] = (out.placedPerSheet[entry.sheet] ?? 0) + 1;
    bySheet[entry.sheet] = (bySheet[entry.sheet] ?? 0) + 1;
    if (door && walk) door.walk = walk(door);
    if (door && entry.interiorKind) door.interiorKind = entry.interiorKind;
    for (const d of [door, ...extra]) {
      if (!d) continue;
      out.doors.push(d);
      doors++;
    }
    return true;
  };
  // A gate building (a guard shack) first, beside the gate's inside approach (its `anchor: 'opening'`).
  for (const entry of queue.filter((e) => e.gate)) {
    if (capped(entry.sheet)) continue;
    const roads = [...approach].filter((i) => mask[i]).map((i) => ({ x: i % width, y: Math.floor(i / width) }));
    place(entry, null, roads);
  }
  let anchorDoor = null;
  for (const entry of queue.filter((e) => e.anchor)) {
    if (capped(entry.sheet)) continue;
    // Across the back of the yard, facing south down the lane laid to it.
    for (let tries = 0; tries < 12; tries++) {
      let spot = null;
      const at = (sw, sh, object, variant) => {
        if (facingOf(variant) !== 's' || zone.maxX - sw + 1 < zone.minX) return null;
        spot = { x: randInt(zone.minX, zone.maxX - sw + 1), y: zone.minY, w: sw, h: sh, door: object.door?.cell ?? null };
        return spot;
      };
      if (!place(entry, at)) continue;
      anchorDoor = spot.door ? { x: spot.x + spot.door[0], y: spot.y + spot.door[1] } : { x: spot.x + Math.floor(spot.w / 2), y: spot.y + spot.h - 1 };
      break;
    }
  }
  // A cluster's lane: from its first side gate up to the anchor's door, then across to it.
  if (spec.layout === 'cluster' && laneWidth && anchorDoor && sideGates.length) {
    const gate = sideGates[0].cells;
    const gx = gate[0].x;
    for (let y = anchorDoor.y + 1; y <= gate[0].y + MARGIN; y++) for (let x = gx; x < gx + laneWidth; x++) lane.add(idx(x, y, width));
    for (let y = anchorDoor.y + 1; y < anchorDoor.y + 1 + laneWidth; y++) {
      for (let x = Math.min(gx, anchorDoor.x); x <= Math.max(gx + laneWidth - 1, anchorDoor.x); x++) lane.add(idx(x, y, width));
    }
    for (const i of lane) occupancy[i] = true;
    out.streets.push({ axis: 'v', at: gx, width: laneWidth });
  }
  for (const row of laneWidth ? rows : []) out.streets.push({ axis: 'h', at: row.laneTop, width: laneWidth });
  for (const entry of queue.filter((e) => !e.gate && !e.anchor)) {
    if (capped(entry.sheet)) continue;
    if (spec.layout === 'rows') {
      placeInRow(entry, rows, zone, spacing, spec.lane?.material ?? null, place);
      continue;
    }
    for (let tries = 0; tries < 40 && !place(entry, null); tries++);
  }
  let pens = 0;
  if (spec.pens) {
    const n = randInt(spec.pens.min, spec.pens.max);
    for (let k = 0; k < n; k++) {
      const pen = placeFenceEnclosure(ctx.interactables, width, height, occupancy, structureLayer, ctx.mapId, ctx.idCounter, area, plan);
      if (!pen) continue;
      out.pens.push(pen);
      pens++;
    }
  }

  // 5. The lanes' ground: floored in the lane's material, a band of grass kept round it, and marked as a path
  // (`plan.path`), so the props that stand beside paths line it.
  if (spec.lane) {
    for (const i of lane) {
      plan.floor[i] = spec.lane.material;
      plan.blocked[i] = 0;
      plan.wearable[i] = 0;
      plan.path[i] = 1;
    }
    for (const i of lane) {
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
  }

  // 6. Nothing of the chunk's own in the block — but the strip inside its wall stays as it is, for the crates.
  const strip = (i) => yard.has(i) && CARDINAL_OFFSETS.some(({ dx, dy }) => {
    const x = (i % width) + dx;
    const y = Math.floor(i / width) + dy;
    return inBounds(x, y, width, height) && !yard.has(idx(x, y, width)) && structureLayer[idx(x, y, width)] !== 0;
  });
  // Nor any of its paint: the chunk's patches and painted paths (its street lots' roads) stop at the block.
  // A fenced yard's free ground is handed back once the chunk's structures are down (`openYards`), for its props.
  for (let y = rect.y; y <= y1; y++) {
    for (let x = rect.x; x <= x1; x++) {
      const i = idx(x, y, width);
      if (spec.fence && yard.has(i) && !occupancy[i]) out.openYards.push(i);
      if (!strip(i)) occupancy[i] = true;
      if (plan.floor[i] === null) plan.blocked[i] = 1;
    }
  }

  out.rects.push({ ...rect });
  return { rect, count: out.buildings.length - before, bySheet, doors, pens, gates: sideGates.length + (walled && rows.length && laneWidth ? (spec.gates ?? []).filter((s) => s === 'W' || s === 'E').length : 0) };
}

/**
 * A `fence` district's chain-link ring: the `metal_fence_*` nine-slice (as a pen's, `placeFenceEnclosure`) round
 * the rectangle's edge, open at its `gates`, the whole footprint floored in `fence.floor`. Returns the compound's
 * shape, `{ yard, wall, gaps }`, as `stampWallCompound` does: the fence cells stand in for its wall.
 *
 * `fence.style` (a `fences` sheet style, `iron-fence`) rings it in that style's 1x1 `FencePiece`s on `objects`
 * instead (the botanical garden's wrought iron), and `fence.gate` (object weights) stands an arch prop over each S
 * gate: its foot one cell west of the gate on the fence row, its posts on the fence row either side of the gate, its
 * crown over the yard behind. Their sheets join `out.propSheets`, for the chunk's `tilesets`.
 */
function placeFenceRing(ctx, rect, gates, fence, sideGates = [], out = null) {
  const { width, height, occupancy, plan, interactables, mapId, idCounter, objectLayer } = ctx;
  const x1 = rect.x + rect.w - 1;
  const y1 = rect.y + rect.h - 1;
  const gaps = new Set(gates);
  const yard = [];
  const wall = [];
  const propOf = (name) => {
    const object = PROP_CATALOGUE.find((o) => o.name === name);
    if (!object) throw new Error(`district fence: no prop "${name}" in CONFIG.props.sheets`);
    return object;
  };
  const stamp = (object, fx, fy) => {
    for (const c of object.cells) {
      objectLayer[idx(fx + c.dx, fy + c.dy, width)] = c.gid;
      occupancy[idx(fx + c.dx, fy + c.dy, width)] = true;
    }
    out?.propSheets.add(object.sheet);
  };
  // The arches first: their posts take the fence cells beside each S gate.
  const arched = new Set();
  for (const { side, cells } of fence.gate ? sideGates : []) {
    if (side !== 'S') continue;
    const name = weightedKey(fence.gate, Object.keys(fence.gate), rng());
    const arch = propOf(name);
    const fx = cells[0].x - 1;
    if (arch.w !== cells.length + 2) throw new Error(`district fence: "${name}" is ${arch.w} wide, not its ${cells.length}-cell gate + 2 posts`);
    stamp(arch, fx, y1);
    for (const c of arch.cells) if (c.dy === 0) arched.add(idx(fx + c.dx, y1, width));
  }
  for (let y = rect.y; y <= y1; y++) {
    for (let x = rect.x; x <= x1; x++) {
      const i = idx(x, y, width);
      const v = y === rect.y ? 't' : y === y1 ? 'b' : '';
      const h = x === rect.x ? 'l' : x === x1 ? 'r' : '';
      if (!v && !h) {
        yard.push(i);
        continue;
      }
      if (gaps.has(i)) continue;
      occupancy[i] = true;
      wall.push(i);
      if (arched.has(i)) continue;
      if (fence.style) {
        const piece = v && h ? FENCE_CORNERS[v + h] : v ? FencePiece.HORIZONTAL : FencePiece.VERTICAL;
        stamp(propOf(`${fence.style}-${piece}`), x, y);
        continue;
      }
      interactables.push({ id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`, type: `metal_fence_${v}${h}`, x, y });
    }
  }
  const bounds = { minX: rect.x, minY: rect.y, maxX: x1, maxY: y1 };
  planStructureGround(plan, width, height, bounds, CONFIG.structureGround.apron, () => true, fence.floor, true);
  // `fence.walk` ({ material, width }): a walk round the outside of the fence, `width` tiles, on every free interior
  // cell not yet floored — never worn, a path (`plan.path`, so the props that stand beside paths line it), occupied.
  if (fence.walk) {
    const { interior, structureLayer } = ctx;
    const w = fence.walk.width;
    for (let y = rect.y - w; y <= y1 + w; y++) {
      for (let x = rect.x - w; x <= x1 + w; x++) {
        if ((x >= rect.x && x <= x1 && y >= rect.y && y <= y1) || !inBounds(x, y, width, height)) continue;
        const i = idx(x, y, width);
        if (!interior.mask[i] || structureLayer[i] !== 0 || occupancy[i] || plan.floor[i] !== null) continue;
        plan.floor[i] = fence.walk.material;
        plan.blocked[i] = 0;
        plan.wearable[i] = 0;
        plan.path[i] = 1;
        occupancy[i] = true;
      }
    }
  }
  // The gate mouths never wear to grass (as a wall compound's).
  for (const i of gates) {
    const gx = i % width;
    const gy = (i - gx) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (inBounds(gx + dx, gy + dy, width, height)) plan.wearable[idx(gx + dx, gy + dy, width)] = 0;
    }
  }
  return { yard, wall, gaps: [...gates] };
}

/**
 * The rows of a `rows` district, top to bottom: each a row of buildings fronting a lane `laneWidth` tiles
 * wide below them (their spacing ring between), and with `back` set, a row of facades across the lane facing
 * it (north) — `{ top, laneTop, backTop }`, plus the x each row is filled to so far. A building's sprite
 * bottom is `spacing` + 1 rows above its lane, so its ring stops at the lane (which is reserved first), and
 * the next row's ring starts below it. With no lane (a floored yard) only the first row is planned, `{ top, tall }`:
 * `placeInRow` opens each next one below the tallest building of the last, as it fills.
 */
function planRows(rect, zone, walled, spacing, laneWidth, northHeight, backHeight, maxRows) {
  const { cornerClearance } = CONFIG.wallCompounds;
  const y1 = rect.y + rect.h - 1;
  // The lowest a lane row may run: clear of the wall's corners (its gates are cut there), or the rectangle's foot.
  const laneLimit = walled ? y1 - cornerClearance : y1;
  // A yard's rows (no lane) are opened as they fill (`placeInRow`), each below the tallest of the one before.
  if (!laneWidth) return [{ top: zone.minY, tall: 0, cursor: zone.minX, maxRows }];
  const rows = [];
  for (let top = zone.minY; rows.length < maxRows;) {
    const laneTop = top + northHeight + spacing;
    if (laneTop + laneWidth - 1 > laneLimit) break;
    const backTop = backHeight ? laneTop + laneWidth + spacing : null;
    const back = backTop !== null && backTop + backHeight - 1 <= zone.maxY ? backTop : null;
    rows.push({ top, laneTop, backTop: back, cursor: zone.minX, backCursor: zone.minX });
    top = back !== null ? back + backHeight + 2 * spacing : laneTop + laneWidth + spacing;
  }
  return rows;
}

/**
 * Stands one `rows` building in the first row with room left (its facing S, or N for a `back` facade across the
 * lane), bottom-aligned on that row's lane, and moves the row on past it and two spacing rings. A rolled variant
 * of the wrong facing, or one too wide for every row, is rolled again; a spot something else took moves the
 * row on 2 tiles and tries again.
 */
function placeInRow(entry, rows, zone, spacing, laneMaterial, place) {
  const facing = entry.back ? 'n' : 's';
  for (let tries = 0; tries < (entry.back ? 40 : 16); tries++) {
    let chosen = null;
    const at = (w, h, _object, variant) => {
      if (facingOf(variant) !== facing) return null;
      for (const row of rows) {
        if (entry.back && row.backTop === null) continue;
        const x = entry.back ? row.backCursor : row.cursor;
        if (x + w - 1 > zone.maxX || (row.tall !== undefined && row.top + h - 1 > zone.maxY)) continue;
        chosen = { row, x, w, h };
        return { x, y: entry.back ? row.backTop : row.tall !== undefined ? row.top : row.laneTop - spacing - h };
      }
      // A yard's next row, below the tallest building of the last.
      const last = rows[rows.length - 1];
      if (!last?.tall || rows.length >= last.maxRows) return null;
      const top = last.top + last.tall + 2 * spacing;
      if (top + h - 1 > zone.maxY || zone.minX + w - 1 > zone.maxX) return null;
      const row = { top, tall: 0, cursor: zone.minX, maxRows: last.maxRows };
      rows.push(row);
      chosen = { row, x: row.cursor, w, h };
      return { x: row.cursor, y: top };
    };
    const walk = laneMaterial && !entry.back
      ? (door) => ({ minX: door.x - 1, maxX: door.x + 1, minY: door.y + 1, maxY: chosen.row.laneTop - 1, material: laneMaterial }) : null;
    const placed = place(entry, at, null, walk);
    if (!chosen) continue;
    const key = entry.back ? 'backCursor' : 'cursor';
    chosen.row[key] = placed ? chosen.x + chosen.w + 2 * spacing : chosen.x + 2;
    if (placed && chosen.row.tall !== undefined) chosen.row.tall = Math.max(chosen.row.tall, chosen.h);
    if (placed) return true;
  }
  return false;
}

/** The facing (`s`, `e`, `w`, `n`) of a building sheet variant's name (`<model>-<facing>-h<height>-<condition>`). */
function facingOf(variant) {
  return /-([sewn])-h\d+-/.exec(variant)?.[1] ?? null;
}

/** The tallest sprite, in tiles, of any of `sheets`' variants in `facing` its config can roll (0 for none). */
function spriteHeight(sheets, facing) {
  let tallest = 0;
  for (const sheet of sheets) {
    const { models, heights } = CONFIG.buildings.sheets[sheet];
    for (const [variant, object] of Object.entries(buildingSheet(sheet).objects)) {
      const m = /^(.*)-([sewn])-h(\d+)-/.exec(variant);
      if (!m || m[2] !== facing || !models[m[1]] || !heights[m[3]]) continue;
      tallest = Math.max(tallest, object.size.y);
    }
  }
  return tallest;
}

/**
 * The free w x h rectangle a district takes: it and its `MARGIN` ring all interior, unoccupied, clear of
 * structures and in `reach` — `place: 'edge'` one of those nearest the playable edge (`edge`), else any.
 */
function findRect(ctx, w, h, place, reach, edge) {
  const { width, height, interior, occupancy, structureLayer } = ctx;
  const ways = [...(ctx.openings ?? []).map((o) => o.arrival), ...(ctx.placedDoors ?? []).map((d) => ({ x: d.x, y: d.y + 2 }))];
  if (place === 'far' && !ways.length) ways.push({ x: width / 2, y: height / 2 });
  const W = width + 1;
  const sat = new Int32Array(W * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const bad = !interior.mask[i] || occupancy[i] || structureLayer[i] !== 0 || !reach[i] ? 1 : 0;
      sat[(y + 1) * W + x + 1] = bad + sat[y * W + x + 1] + sat[(y + 1) * W + x] - sat[y * W + x];
    }
  }
  const badIn = (x0, y0, x1, y1) => sat[(y1 + 1) * W + x1 + 1] - sat[y0 * W + x1 + 1] - sat[(y1 + 1) * W + x0] + sat[y0 * W + x0];
  const fits = [];
  for (let y = MARGIN; y + h + MARGIN <= height; y++) {
    for (let x = MARGIN; x + w + MARGIN <= width; x++) {
      if (badIn(x - MARGIN, y - MARGIN, x + w - 1 + MARGIN, y + h - 1 + MARGIN)) continue;
      let score = 0;
      if (place === 'edge') {
        score = Infinity;
        for (let k = 0; k < w; k++) score = Math.min(score, edge[idx(x + k, y, width)], edge[idx(x + k, y + h - 1, width)]);
        for (let k = 0; k < h; k++) score = Math.min(score, edge[idx(x, y + k, width)], edge[idx(x + w - 1, y + k, width)]);
      }
      // 'far': as far from every way in as the block can stand (WKZD's station, at the top of its road), `FAR_EDGE_CLEARANCE`
      // tiles off the playable edge, so its floor's apron never runs under the border's trees and boulders.
      if (place === 'far') {
        let near = Infinity;
        for (let k = 0; k < w; k++) near = Math.min(near, edge[idx(x + k, y, width)], edge[idx(x + k, y + h - 1, width)]);
        for (let k = 0; k < h; k++) near = Math.min(near, edge[idx(x, y + k, width)], edge[idx(x + w - 1, y + k, width)]);
        if (near < FAR_EDGE_CLEARANCE) continue;
        score = -Math.round(Math.min(...ways.map((c) => Math.hypot(c.x - (x + w / 2), c.y - (y + h / 2)))));
      }
      fits.push({ x, y, score });
    }
  }
  if (!fits.length) return null;
  const best = Math.min(...fits.map((f) => f.score));
  const pool = fits.filter((f) => f.score <= best + 1);
  const { x, y } = pool[randInt(0, pool.length - 1)];
  return { x, y, w, h };
}

/**
 * The cells the player can walk to from the chunk's ways in (each opening's and wall door's arrival), at this
 * point of the generation: interior ground off structures, objects (a plateau's ledges) and planned water,
 * unoccupied but for the trails and floors already laid (which are walked on).
 */
function reachedRegion(ctx) {
  const { width, height, interior, occupancy, structureLayer, objectLayer, plan, openings, placedDoors } = ctx;
  const n = width * height;
  const walk = (i) => interior.mask[i] === 1 && structureLayer[i] === 0 && objectLayer[i] === 0
    && plan.floor[i] !== Material.WATER && (!occupancy[i] || plan.floor[i] !== null);
  const starts = [...openings.map((o) => o.arrival), ...placedDoors.map((d) => ({ x: d.x, y: d.y + 2 }))]
    .map((c) => idx(c.x, c.y, width));
  if (!starts.length) starts.push(idx(Math.floor(width / 2), Math.floor(height / 2), width));
  const seen = new Uint8Array(n);
  const queue = [];
  for (const s of starts) {
    if (seen[s]) continue;
    seen[s] = 1;
    queue.push(s);
  }
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % width;
    const y = (queue[q] - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      if (!inBounds(x + dx, y + dy, width, height)) continue;
      const i = idx(x + dx, y + dy, width);
      if (seen[i] || !walk(i)) continue;
      seen[i] = 1;
      queue.push(i);
    }
  }
  return seen;
}

/** Each cell's 4-step distance to the nearest cell off the interior (the playable edge). */
function edgeDistance(ctx) {
  const { width, height, interior } = ctx;
  const dist = new Int32Array(width * height).fill(-1);
  const queue = [];
  for (let i = 0; i < width * height; i++) {
    if (interior.mask[i]) continue;
    dist[i] = 0;
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % width;
    const y = (queue[q] - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      if (!inBounds(x + dx, y + dy, width, height)) continue;
      const i = idx(x + dx, y + dy, width);
      if (dist[i] >= 0) continue;
      dist[i] = dist[queue[q]] + 1;
      queue.push(i);
    }
  }
  return dist;
}
