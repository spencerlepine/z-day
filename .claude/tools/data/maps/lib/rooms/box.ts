// The `box` builder: v1's box room (.dev/seed-map-generator/lib/interiors.mjs generateInteriorRoom), ported as a
// `ring` plan. The size roll, the north wall depth, the one-tile ring, then 1-2 vertical piers broken by a gap
// with an optional side room (paintRoomInterior / paintSideRoom), and free-standing columns (paintColumns).
//
// Doors first: the north-wall slots are fixed before any wall goes in, so the piers, the side room and the
// columns are drawn around them. The way back takes the slot nearest the top centre (3 columns of plain north
// wall, walkable floor 2 rows below); the other wall links spread out from it SLOT_SPACING apart, as lib/indoor.ts
// placed them before. Floor links go on floor cells that keep the floor connected (until phase 8 places links).
//
// Also the stand-in for every kind without a builder yet: a `size: null` root is sized from its kind's size
// target (STAND_IN), a multi-zone map from the sum of its zones' floor targets (DIVISION_STAND_IN).
//
// A box in a building (lib/rooms/storeys.ts) takes its footprint's size and north wall depth, pre-reserves its
// lined-up way back (and the stair core) before the layout, and picks the lined-up stair spots of the maps
// above and below it once the layout is done. An attic is a plain box.
import type { Random } from '../random.ts';
import type { RoomEntry, RoomMap } from './load.ts';
import type { BuildContext, LinkNeeds, Plan, PlanZone, Slot } from './plan.ts';
import type { Footprint } from './storeys.ts';
import { BOX, BOX_LIMITS, DIVISION_STAND_IN, STAND_IN } from '../config/rooms.ts';
import { FLOOR, WALL, wallsOf } from './plan.ts';
import { floodFloor } from './verify.ts';
import { doorColumns, footprintOf, placeStairs, planFootprint, presetEntry } from './storeys.ts';

type Range = [number, number];

// What a box is built from: the floor ranges inside the ring (cells), its north wall depth, the links it holds,
// the map's zones (the root owns every floor cell until phase 3), and whether to skip the layout.
interface BoxInput {
  width: Range;
  height: Range;
  northDepth: 0 | 1;
  needs: LinkNeeds;
  zones: string[]; // zone ids, root first
  plain: boolean;
  map: RoomMap;
  fp: Footprint | null; // the building footprint, for a box in a building of 2+ maps
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mid = (r: Range) => (r[0] + r[1]) / 2;

// The floor ranges for `ctx`: the root's `size` for a sized single-zone root, the sum of the zones' floor targets
// for a multi-zone map, else the stand-in size of the kind it builds for.
function boxInput(ctx: BuildContext): BoxInput {
  const { map, kind, needs, last } = ctx;
  const root: RoomEntry = map.root;
  const fp = footprintOf(map);
  const northDepth = fp?.northDepth ?? (wallsOf(root).northDepth > 0 ? 1 : 0);
  let width: Range;
  let height: Range;
  if (fp?.size) {
    // A storey of a building: its footprint, exactly.
    width = [fp.size.w - 2, fp.size.w - 2];
    height = [fp.size.h - 2 - northDepth, fp.size.h - 2 - northDepth];
    return { width, height, northDepth, needs, zones: map.zones.map((z) => z.id), plain: fp.attic || (last && BOX.plainOnLastAttempt), map, fp };
  }
  if (root.size && map.zones.length < 2) {
    width = [...root.size.width];
    height = [...root.size.height];
  } else if (root.size || kind === 'division') {
    const area = map.zones.reduce((sum, z) => sum + (z.size ? mid(z.size.width) * mid(z.size.height) : 0), 0) * DIVISION_STAND_IN.areaFactor;
    const w = Math.round(Math.sqrt(area * DIVISION_STAND_IN.aspect));
    const h = Math.round(area / Math.max(1, w));
    width = [w, w];
    height = [h, h];
  } else {
    const row = STAND_IN.find((r) => r.kind === kind && (!r.id || r.id.test(root.id))) ?? STAND_IN[STAND_IN.length - 1];
    width = [row.width - 2, row.width - 2];
    height = [row.height - 2 - northDepth, row.height - 2 - northDepth];
  }
  // Clamped so the map (ring and north face included) stays inside BOX_LIMITS.
  const fw = (v: number) => clamp(v, BOX_LIMITS.width.min - 2, BOX_LIMITS.width.max - 2);
  const fh = (v: number) => clamp(v, Math.max(2, BOX_LIMITS.height.min - 2 - northDepth), BOX_LIMITS.height.max - 2 - northDepth);
  return {
    width: [fw(width[0]), fw(width[1])],
    height: [fh(height[0]), fh(height[1])],
    northDepth,
    needs,
    zones: map.zones.map((z) => z.id),
    plain: last && BOX.plainOnLastAttempt,
    map,
    fp,
  };
}

// The north-wall slot columns for a `w`-wide box, nearest the top centre first: the middle, then SLOT_SPACING
// either side, alternating, never within `cornerGap` of a corner.
function wallSlotColumns(w: number): number[] {
  const lo = BOX.cornerGap;
  const hi = w - 1 - BOX.cornerGap;
  const cx = Math.floor(w / 2);
  const out: number[] = [];
  for (let k = 0; k < w * 2; k++) {
    const x = cx + (k % 2 ? -1 : 1) * BOX.slotSpacing * Math.ceil(k / 2);
    if (x >= lo && x <= hi) out.push(x);
  }
  return out;
}

// Builds one box. The plain (last) attempt widens and deepens the floor until every link has a slot.
function buildBox(input: BoxInput, rng: Random): Plan {
  let fw = rng.int(input.width[0], input.width[1]);
  let fh = rng.int(input.height[0], input.height[1]);
  const maxFw = BOX_LIMITS.width.max - 2;
  const maxFh = BOX_LIMITS.height.max - 2 - input.northDepth;
  // Enough north wall for the wall links.
  while (wallSlotColumns(fw + 2).length < input.needs.wall && fw < maxFw) fw++;
  for (;;) {
    const plan = layBox(input, fw, fh, rng);
    const floorSlots = plan.slots.filter((s) => s.kind === 'floor').length;
    if (!input.plain || input.fp?.size || floorSlots >= input.needs.floor || (fw >= maxFw && fh >= maxFh)) return plan;
    if (fh < maxFh) fh++;
    else fw++;
  }
}

function layBox(input: BoxInput, fw: number, fh: number, rng: Random): Plan {
  const nd = input.northDepth;
  const w = fw + 2;
  const h = fh + 2 + nd;
  const cell = new Uint8Array(w * h);
  const set = (x: number, y: number, c: number) => {
    cell[y * w + x] = c;
  };
  const at = (x: number, y: number) => cell[y * w + x];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ring = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      set(x, y, ring || y <= nd ? WALL : FLOOR);
    }
  }

  // Doors first: the wall slots, the way back nearest the top centre. A slot is a gap through the north wall
  // and its face rows; its approach (the rows below, down to the arrival two cells in) stays clear.
  const reserved = new Set<number>();
  const fp = input.fp;
  // A building storey's lined-up way back and stair core: no wall goes on them.
  for (const p of fp?.reserved ?? []) reserved.add(p.y * w + p.x);
  const columns = doorColumns(nd, fp?.reserved ?? [], wallSlotColumns(w)).slice(0, input.needs.wall);
  const slots: Slot[] = [];
  for (const x of columns) {
    for (let y = 0; y <= nd; y++) set(x, y, FLOOR);
    for (let y = 0; y <= nd + 2 && y < h - 1; y++) reserved.add(y * w + x);
    slots.push({ x, y: 0, kind: 'wall', zone: 0 });
  }

  const doorways: { x: number; y: number }[][] = [];
  if (!input.plain) {
    // A pier never runs beside a reserved cell (a stair spot and its approach, the stair core).
    const pierBlock = new Set([...columns, ...(fp?.reserved ?? []).map((p) => p.x)]);
    const pierCols = paintPiers(input, w, h, pierBlock, rng, set, doorways);
    if (pierCols.length) paintSideRoom(input, w, h, pierCols[0], rng, set, doorways, reserved);
    for (const way of doorways) for (const p of way) reserved.add(p.y * w + p.x);
    paintColumns(w, h, rng, at, set, reserved);
  }

  const zone = new Int16Array(w * h).fill(-1);
  for (let i = 0; i < cell.length; i++) if (cell[i] === FLOOR) zone[i] = 0;
  const rect = { x: 1, y: 1 + nd, width: fw, height: fh };
  const zones: PlanZone[] = input.zones.map((id, i) => ({ id, role: i ? 'zone' : 'root', rect: i ? { x: 0, y: 0, width: 0, height: 0 } : rect }));
  const plan: Plan = {
    w,
    h,
    cell,
    zone,
    zones,
    walls: 'ring',
    northDepth: nd,
    slots,
    doorways,
    stats: { floorCells: 0, attempts: 0, kind: 'box', inferred: 'box', built: 'box', fallback: false, zones: zones.length, band: [0, 0], warnings: [] },
  };
  if (fp) {
    presetEntry(plan, fp);
    const keep = new Set(reserved);
    for (const way of doorways) for (const p of way) keep.add(p.y * w + p.x);
    const { core, warnings } = placeStairs(plan, input.map, fp, keep, rng);
    plan.stats.warnings.push(...warnings);
    plan.footprint = planFootprint(fp, core);
    for (const s of plan.slots) if (s.link) for (let dy = -1; dy <= 3; dy++) for (let dx = -2; dx <= 2; dx++) reserved.add((s.y + dy) * w + s.x + dx);
  }
  placeFloorSlots(plan, input.needs, reserved);
  // The way back first (plan.slots[0]).
  if (input.needs.entry === 'floor' && !fp?.entry) {
    const first = plan.slots.findIndex((s) => s.kind === 'floor' && !s.link);
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }
  plan.stats.floorCells = cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
  // The box band: floor within the root's size ranges (less what the layout takes, plus the door slots).
  const lo = Math.floor(BOX.minFloorShare * input.width[0] * input.height[0]);
  const hi = Math.max(input.width[1], fw) * Math.max(input.height[1], fh) + columns.length * (1 + nd);
  plan.stats.band = [lo, hi];
  return plan;
}

// v1 pierColumns + paintRoomInterior: one pier near the middle, or two a corridor apart in a wide room, never on
// or beside a door column. Each runs the full height in two segments, the upper hanging off the north wall (down
// through its face rows), the lower rising from the south wall, with a gap between them: the doorway.
function paintPiers(input: BoxInput, w: number, h: number, doorSet: Set<number>, rng: Random, set: (x: number, y: number, c: number) => void, doorways: { x: number; y: number }[][]): number[] {
  const { layout } = BOX;
  const nd = input.northDepth;
  const lo = layout.minSideRoomWidth;
  const hi = w - 1 - layout.minSideRoomWidth;
  const usable = (x: number) => x >= lo && x <= hi && !doorSet.has(x) && !doorSet.has(x - 1) && !doorSet.has(x + 1);
  let columns: number[] = [];
  if (w >= layout.minWidthForHallway) {
    const corridor = rng.int(layout.corridorWidth.min, layout.corridorWidth.max);
    const starts: number[] = [];
    for (let x = lo; x <= hi; x++) if (usable(x) && usable(x + corridor + 1)) starts.push(x);
    if (starts.length) {
      const left = starts[rng.int(0, starts.length - 1)];
      columns = [left, left + corridor + 1];
    }
  }
  if (!columns.length) {
    const singles: number[] = [];
    for (let x = lo; x <= hi; x++) if (usable(x)) singles.push(x);
    if (singles.length) columns = [singles[Math.floor(singles.length / 2)]];
  }
  const drawn: number[] = [];
  for (const x of columns) {
    // The upper needs 2 rows below the face rows (its side face), the lower 1 above the south wall (its cap).
    const gap = rng.int(layout.gapSize.min, layout.gapSize.max);
    const slack = h - 3 - gap - 2 - nd;
    if (slack < 0) continue;
    const upperEnd = 2 + nd + rng.int(0, slack);
    const lowerStart = upperEnd + gap + 1;
    for (let y = 1; y <= upperEnd; y++) set(x, y, WALL);
    for (let y = lowerStart; y < h - 1; y++) set(x, y, WALL);
    const way: { x: number; y: number }[] = [];
    for (let y = upperEnd + 1; y < lowerStart; y++) way.push({ x, y });
    doorways.push(way);
    drawn.push(x);
  }
  return drawn;
}

// v1 paintSideRoom: a horizontal wall east from the west wall, in the top few rows west of the first pier,
// stopping short of the pier; the shortfall is the side room's doorway. As tall as the north wall. Skipped
// where it would cross a door's approach.
function paintSideRoom(input: BoxInput, w: number, h: number, pierX: number, rng: Random, set: (x: number, y: number, c: number) => void, doorways: { x: number; y: number }[][], reserved: Set<number>) {
  const { layout } = BOX;
  const nd = input.northDepth;
  const doorway = rng.int(layout.gapSize.min, layout.gapSize.max);
  const endX = pierX - doorway - 1;
  if (endX < 2) return;
  const tall = layout.tallPartitions && nd > 0 ? 1 : 0;
  const minRow = 2 + nd;
  const maxRow = Math.min(h - 4 - tall, minRow + layout.sideRoomDepth.max - 1);
  if (maxRow < minRow) return;
  const row = rng.int(minRow, maxRow);
  // Never across a door's approach.
  for (let x = 1; x <= endX; x++) for (let y = row; y <= row + tall; y++) if (reserved.has(y * w + x)) return;
  for (let x = 1; x <= endX; x++) for (let y = row; y <= row + tall; y++) set(x, y, WALL);
  const way: { x: number; y: number }[] = [];
  for (let y = row; y <= row + tall; y++) for (let x = endX + 1; x < pierX; x++) way.push({ x, y });
  doorways.push(way);
}

// v1 paintColumns: free-standing two-cell columns (head over base) on open floor, `clearance` clear all round
// (never touching a wall or each other), off the door approaches and the doorways.
function paintColumns(w: number, h: number, rng: Random, at: (x: number, y: number) => number, set: (x: number, y: number, c: number) => void, reserved: Set<number>) {
  const { clearance, count } = BOX.columns;
  const occupied = new Set<number>();
  const free = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && at(x, y) === FLOOR && !reserved.has(y * w + x);
  const usable = (x: number, y: number) => {
    for (let dy = -clearance; dy <= clearance + 1; dy++) {
      for (let dx = -clearance; dx <= clearance; dx++) if (!free(x + dx, y + dy) || occupied.has((y + dy) * w + x + dx)) return false;
    }
    return true;
  };
  const spots: { x: number; y: number }[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (usable(x, y)) spots.push({ x, y });
  const wanted = rng.int(count.min, count.max);
  let placed = 0;
  while (placed < wanted && spots.length) {
    const pick = spots.splice(rng.int(0, spots.length - 1), 1)[0];
    if (!usable(pick.x, pick.y)) continue;
    set(pick.x, pick.y, WALL);
    set(pick.x, pick.y + 1, WALL);
    for (let dy = -clearance; dy <= clearance + 1; dy++) for (let dx = -clearance; dx <= clearance; dx++) occupied.add((pick.y + dy) * w + pick.x + dx);
    placed++;
  }
}

// The floor-link slots (stairs, ladders, hatches; lib/indoor.ts placed them on the floor): each on a floor cell
// with floor on all four sides, BOX.floorSlotGap from every other slot and door approach, that leaves the rest of
// the floor connected when blocked (v1's commit, flood-fill, undo). The way back aims for the top centre, the
// rest for the bottom centre, nearest first.
function placeFloorSlots(plan: Plan, needs: LinkNeeds, reserved: Set<number>) {
  const { w, h, cell } = plan;
  const nd = plan.northDepth;
  // The floor slots already placed (a building's lined-up stairs) count, block, and keep the others away.
  const placed = plan.slots.filter((s) => s.kind === 'floor');
  const blocked = new Set<number>(placed.map((s) => s.y * w + s.x));
  const taken: { x: number; y: number }[] = plan.slots.map((s) => (s.kind === 'wall' ? { x: s.x, y: s.y + nd + 1 } : { x: s.x, y: s.y }));
  const cx = Math.floor(w / 2);
  const wallSlot = plan.slots.find((s) => s.kind === 'wall');
  const start = wallSlot ? { x: wallSlot.x, y: wallSlot.y + nd + 1 } : null;
  const floorAt = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && cell[y * w + x] === FLOOR;
  for (let n = placed.length; n < needs.floor; n++) {
    const target = n === 0 && needs.entry === 'floor' ? { x: cx, y: nd + 2 } : { x: cx, y: h - 3 };
    const candidates: { x: number; y: number; d: number }[] = [];
    for (let y = nd + 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!floorAt(x, y) || reserved.has(i) || blocked.has(i)) continue;
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => floorAt(x + dx, y + dy) && !blocked.has((y + dy) * w + x + dx))) continue;
        if (taken.some((t) => Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) < BOX.floorSlotGap)) continue;
        candidates.push({ x, y, d: (x - target.x) ** 2 + (y - target.y) ** 2 });
      }
    }
    candidates.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    const pick = candidates.find((c) => {
      blocked.add(c.y * w + c.x);
      const from = start ?? firstFloor(plan, blocked);
      const ok = !!from && floodFloor(plan, blocked, from).unreached === 0;
      blocked.delete(c.y * w + c.x);
      return ok;
    });
    if (!pick) return;
    blocked.add(pick.y * w + pick.x);
    taken.push(pick);
    plan.slots.push({ x: pick.x, y: pick.y, kind: 'floor', zone: Math.max(0, plan.zone[pick.y * w + pick.x]) });
  }
}

const firstFloor = (plan: Plan, blocked: Set<number>): { x: number; y: number } | null => {
  for (let i = 0; i < plan.cell.length; i++) if (plan.cell[i] === FLOOR && !blocked.has(i)) return { x: i % plan.w, y: Math.floor(i / plan.w) };
  return null;
};

export { boxInput, buildBox, placeFloorSlots, wallSlotColumns };
export type { BoxInput };
