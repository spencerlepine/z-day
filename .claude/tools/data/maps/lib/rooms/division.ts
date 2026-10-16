// The `division` builder: multi-zone buildings with a `size` (houses, two-storey houses, clinics, barracks,
// offices, motels, mess halls, shops), as a `ring` plan. Phase 3 of the indoor v2 plan (.dev/indoor-v2).
//
// Recursive division, the maze method adapted to floorplans: split a rectangle with a wall, leave a gap in it,
// recurse into both halves, until every chamber is one YAML zone; the split positions follow the zones' floor
// targets (a slice-and-dice treemap). Doors first: the north-wall slots (the overworld entry nearest the top
// centre) and a building storey's lined-up stair are fixed before any wall, and no wall goes on or beside them.
//
//   4.1 Footprint  area = Σ zone floor targets × areaFactor, laid out `aspect` wide to high, clamped to the
//                  class's W × H (lib/config/rooms.ts DIVISION; a building storey takes its footprint,
//                  lib/rooms/storeys.ts).
//   4.2 Spine      a clinic-class building, or any plan with DIVISION.spineZones+ zones, gets a corridor across
//                  the middle (E–W; footprints are always laid out wide): the north and south sides are cut
//                  into strips, every one opening onto the corridor. A house with a `hall` zone gets a short
//                  N–S hall from the front door instead, its two sides divided as usual.
//   4.3 Division   zones ordered from the entry zone by a BFS over the adjacency preferences (ADJACENT, or a
//                  zone's YAML `near`), cut into two contiguous groups; vertical walls first at the top level.
//   4.4 Loops      a second doorway in a wall between two zones the tree does not join, with `loopChance`.
//
// The junction rule (lib/rooms/paint-ring.ts) holds by construction: a vertical wall hangs from the north band
// or from a horizontal wall (`pier_tee_from_band`) and lands on the south wall (`wall_run_south_tee`) or stops
// short of a horizontal wall; a horizontal wall runs from the west or east wall or stops short of a vertical
// one, and that shortfall is its doorway. Every gap is a plan doorway. Seeds: `${root.id}:division:${attempt}`
// (the builder's stream) and `${zone}:size` (the floor targets). The walls, gaps, recursion and loops live in
// lib/rooms/division-layout.ts; this file holds the spines, the footprint and the builder.
import type { Random } from '../random.ts';
import type { RoomEntry, RoomMap } from './load.ts';
import type { BuildContext, Plan, PlanZone, Slot } from './plan.ts';
import type { DivisionKnobs } from '../config/rooms.ts';
import type { Footprint } from './storeys.ts';
import type { Layout, Point, Wall, Zone } from './division-layout.ts';
import { ADJACENT, BOX, BOX_LIMITS, DIVISION, buildingClass, zoneRole } from '../config/rooms.ts';
import { FLOOR, WALL, wallsOf } from './plan.ts';
import { placeFloorSlots, wallSlotColumns } from './box.ts';
import { zoneProblems } from './verify.ts';
import { doorColumns, floorTarget, footprintOf, placeStairs, planFootprint, presetEntry } from './storeys.ts';
import { areaOf, clamp, commit, cutLoops, cutTreeGaps, divide, gapCells, groupMin, keepGap, paint, wallClear } from './division-layout.ts';

// The class's knobs, with the root's `planParams` laid over them.
function knobsOf(root: RoomEntry): DivisionKnobs {
  const base = DIVISION[buildingClass(root.id)];
  const params = (root.planParams ?? {}) as Partial<DivisionKnobs>;
  return { ...base, ...params };
}

// The map's zones in division order: the entry zone first, then a BFS over the adjacency preferences (a zone's
// YAML `near` replaces its own), then any zone the BFS never reached, in YAML order.
function orderZones(zones: Zone[]): Zone[] {
  const linked = (a: Zone, b: Zone) => {
    if (a.near.length || b.near.length) return a.near.includes(b.id) || b.near.includes(a.id);
    return ADJACENT.some(([p, q]) => (p === a.role && q === b.role) || (p === b.role && q === a.role));
  };
  const out: Zone[] = [];
  const seen = new Set<Zone>();
  for (const start of [zones.find((z) => z.entry) ?? zones[0], ...zones]) {
    if (seen.has(start)) continue;
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const z = queue.shift()!;
      out.push(z);
      for (const o of zones) if (!seen.has(o) && linked(z, o)) seen.add(o) && queue.push(o);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// 4.2 Spines.

// Strip widths along a span: each zone's share of `avail` cells (cumulative rounding), at least its minimum.
function stripWidths(zones: Zone[], avail: number): number[] | null {
  const total = areaOf(zones);
  const out: number[] = [];
  let acc = 0;
  let used = 0;
  for (const z of zones) {
    acc += z.target;
    const end = Math.round((avail * acc) / total);
    out.push(end - used);
    used = end;
  }
  // Lift any strip under its minimum, taking from the widest.
  for (let i = 0; i < out.length; i++) {
    while (out[i] < zones[i].min) {
      const j = out.reduce((m, v, k) => (k !== i && v - zones[k].min > out[m] - zones[m].min ? k : m), i === 0 ? 1 : 0);
      if (j === i || out[j] <= zones[j].min) return null;
      out[j]--;
      out[i]++;
    }
  }
  return out;
}

// Lays strips along columns 1..w-2 for rows y0..y1 (the vertical walls between them span wallY0..wallY1):
// walls placed at the strip widths, each nudged up to 2 cells off the kept cells. Returns each strip's columns.
function layStrips(L: Layout, zones: Zone[], wallY0: number, wallY1: number): [number, number][] | null {
  const fw = L.w - 2;
  const widths = stripWidths(zones, fw - (zones.length - 1));
  if (!widths) return null;
  const spans: [number, number][] = [];
  let x = 1;
  for (let i = 0; i < zones.length; i++) {
    let end = x + widths[i] - 1;
    if (i < zones.length - 1) {
      const clear = (c: number) => {
        for (let y = wallY0 - 1; y <= wallY1 + 1; y++) for (let dx = -1; dx <= 1; dx++) if (L.keep.has(y * L.w + c + dx)) return false;
        return true;
      };
      const options = [0, -1, 1, -2, 2].map((d) => end + 1 + d).filter((c) => c - x >= zones[i].min && c < L.w - 2 && clear(c));
      if (!options.length) return null;
      end = options[0] - 1;
    } else end = L.w - 2;
    if (end - x + 1 < zones[i].min) return null;
    spans.push([x, end]);
    x = end + 2;
  }
  return spans;
}

// A corridor spine across the middle: the north side's strips hang from the north wall down to the corridor,
// their walls running on through the corridor's north wall, whose runs stop short of them (those shortfalls
// are the doorways); the south side's strips hang from the corridor's south wall, cut once per strip.
function layCorridor(L: Layout, spine: Zone, north: Zone[], south: Zone[], doorX: number): boolean {
  const { w, h, nd } = L;
  const dw = L.knobs.doorway;
  const fh = h - 2 - nd;
  const sw = w >= DIVISION.spineWideAt ? DIVISION.spineWideWidth : L.knobs.spineWidth;
  const sideRows = fh - sw - 2 * (1 + nd);
  if (sideRows < 6) return false;
  const hN = clamp(Math.round((sideRows * areaOf(north)) / (areaOf(north) + areaOf(south))), 3, sideRows - 3);
  const sy = nd + 1 + hN; // the corridor's north wall
  const r0 = sy + nd + 1; // the corridor's first row
  const sy2 = r0 + sw; // its south wall
  const s0 = sy2 + nd + 1; // the south side's first row

  // North strips: the entry zone over the front door column.
  const others = north.filter((z) => !z.entry);
  const entry = north.find((z) => z.entry);
  let spans: [number, number][] | null = null;
  let order: Zone[] = north;
  const tries = entry ? [...Array(others.length + 1).keys()].map((i) => [...others.slice(0, i), entry, ...others.slice(i)]) : [north];
  tries.sort((a, b) => Math.abs((a.indexOf(entry!) + 0.5) / a.length - doorX / w) - Math.abs((b.indexOf(entry!) + 0.5) / b.length - doorX / w));
  for (const t of tries) {
    const s = layStrips(L, t, nd + 1, sy + nd);
    if (!s) continue;
    const i = entry ? t.indexOf(entry) : -1;
    if (i >= 0 && (doorX < s[i][0] || doorX > s[i][1])) continue;
    spans = s;
    order = t;
    break;
  }
  if (!spans) return false;
  // The corridor's north wall, run by run, and the north strips' walls through it.
  for (let i = 0; i < order.length; i++) {
    const [a, b] = spans[i];
    const width = b - a + 1;
    const westRing = a === 1;
    const eastRing = b === w - 2;
    const run: Wall = { axis: 'h', at: sy, from: a, to: b, start: westRing ? 'ring' : 'wall', end: eastRing ? 'ring' : 'wall', gaps: [], hangs: [] };
    if (westRing && eastRing) {
      const g = Math.min(dw, width - 2);
      const c = a + Math.floor((width - g) / 2);
      run.gaps.push([c, c + g - 1]);
    } else if (westRing || eastRing) {
      const g = Math.min(dw, width - 1);
      run.gaps.push(westRing ? [b - g + 1, b] : [a, a + g - 1]);
    } else {
      const g = Math.min(dw, Math.floor((width - 2) / 2));
      if (g < 1) run.gaps.push([a, b]);
      else run.gaps.push([a, a + g - 1], [b - g + 1, b]);
    }
    paint(L, run, WALL);
    for (const gap of run.gaps) {
      keepGap(L, run, gap);
      L.doorways.push(gapCells(L, run, gap));
    }
    L.leaves.push({ zone: L.zones.indexOf(order[i]), rect: { x: a, y: nd + 1, width, height: hN } });
    if (i < order.length - 1) for (let y = nd + 1; y <= sy + nd; y++) L.cell[y * w + b + 1] = WALL;
  }

  // South strips, hanging from the corridor's south wall, each cut once onto the corridor.
  const sSpans = layStrips(L, south, s0, h - 2);
  if (!sSpans) return false;
  const southWall: Wall = { axis: 'h', at: sy2, from: 1, to: w - 2, start: 'ring', end: 'ring', gaps: [], hangs: [] };
  paint(L, southWall, WALL);
  for (let i = 0; i < south.length; i++) {
    const [a, b] = sSpans[i];
    const width = b - a + 1;
    if (i < south.length - 1) for (let y = s0; y <= h - 2; y++) L.cell[y * w + b + 1] = WALL;
    const g = Math.max(1, Math.min(dw, width - 2));
    const c = a + Math.floor((width - g) / 2);
    const gap: [number, number] = [c, c + g - 1];
    southWall.gaps.push(gap);
    keepGap(L, southWall, gap);
    L.doorways.push(gapCells(L, southWall, gap));
    L.leaves.push({ zone: L.zones.indexOf(south[i]), rect: { x: a, y: s0, width, height: h - 1 - s0 } });
  }
  L.leaves.push({ zone: L.zones.indexOf(spine), rect: { x: 1, y: r0, width: w - 2, height: sw } });
  return true;
}

// A house hall: a strip `HALL_WIDTH` wide from the front door to the south wall, its two walls hanging from the
// north band; the zones on each side divided as usual, each side joined to the hall by the tree.
const HALL_WIDTH = 3;
function layHall(L: Layout, hall: Zone, west: Zone[], east: Zone[], hx: number): boolean {
  const { w, h, nd } = L;
  const top = nd + 1;
  const height = h - 2 - nd;
  const walls: Wall[] = [hx - 1, hx + HALL_WIDTH].map((at) => ({ axis: 'v', at, from: top, to: h - 2, start: 'band', end: 'ring', gaps: [], hangs: [] }));
  for (const wall of walls) {
    if (!wallClear(L, wall)) return false;
    commit(L, wall);
  }
  L.leaves.push({ zone: L.zones.indexOf(hall), rect: { x: hx, y: top, width: HALL_WIDTH, height } });
  const westRect = { x: 1, y: top, width: hx - 2, height };
  const eastRect = { x: hx + HALL_WIDTH + 1, y: top, width: w - 2 - hx - HALL_WIDTH, height };
  return divide(L, westRect, west, { n: 'band', s: 'ring', w: 'ring', e: walls[0] }, 0, null) && divide(L, eastRect, east, { n: 'band', s: 'ring', w: walls[1], e: 'ring' }, 0, null);
}

// ---------------------------------------------------------------------------------------------------------
// 4.1 Footprint and the builder.

// Two contiguous groups of an ordered list whose areas are nearest even, the first holding the entry zone.
function halves(zones: Zone[]): [Zone[], Zone[]] {
  let best = 1;
  for (let k = 1; k < zones.length; k++) if (Math.abs(areaOf(zones.slice(0, k)) - areaOf(zones) / 2) < Math.abs(areaOf(zones.slice(0, best)) - areaOf(zones) / 2)) best = k;
  return [zones.slice(0, best), zones.slice(best)];
}

function buildDivision(ctx: BuildContext, rng: Random): Plan {
  const { map, needs } = ctx;
  const root = map.root;
  const fp: Footprint | null = footprintOf(map);
  const knobs = knobsOf(root);
  const nd: 0 | 1 = fp?.northDepth ?? (wallsOf(root).northDepth > 0 ? 1 : 0);
  const narrow = (role: string) => DIVISION.narrowRoles.includes(role);
  const zones: Zone[] = map.zones.map((z) => {
    const role = zoneRole(z.id);
    return { id: z.id, role, target: floorTarget(z), min: narrow(role) ? DIVISION.minNarrowZone : DIVISION.minZone, near: z.near ?? [], entry: z.id === root.id };
  });

  // The spine: a house's `hall` gets a short hall from the front door; a `corridor` (or a non-house `hall`)
  // zone, or a plan of DIVISION.spineZones+ zones (a generated `corridor`), a corridor across the middle. A spine
  // that does not fit falls back to plain division, in the same attempt.
  const named = zones.find((z) => (z.role === 'corridor' || z.role === 'hall') && !z.entry);
  const others = zones.filter((z) => z !== named);
  const styles: ('hall' | 'corridor' | 'plain')[] = [];
  if (named?.role === 'hall' && buildingClass(root.id) === 'house') {
    if (others.length >= 2 && needs.entry === 'wall') styles.push('hall');
  } else if ((named || zones.length >= DIVISION.spineZones) && others.length >= 2) styles.push('corridor');
  styles.push('plain');

  let failure: Layout | null = null;
  let fallback: Plan | null = null;
  for (const style of styles) {
    const spine = style === 'corridor' ? (named ?? { id: 'corridor', role: 'corridor', target: 0, min: DIVISION.minNarrowZone, near: [], entry: false }) : style === 'hall' ? named! : null;
    const all = spine && !zones.includes(spine) ? [...zones, spine] : zones;
    const ordered = orderZones(all.filter((z) => z !== spine));
    const { w, h } = footprintSize(fp, knobs, all, ordered, style, nd, needs.wall, rng);
    // The front door: the columns nearest the top centre, tried in turn (a hall house: the hall's middle, the
    // hall nudged a cell either way).
    const tries: { door: number; hallX: number }[] = [];
    if (style === 'hall') {
      const [west, east] = halves(ordered);
      const free = w - 2 - HALL_WIDTH - 2;
      const ideal = clamp(Math.round((free * areaOf(west)) / Math.max(1, areaOf(west) + areaOf(east))) + rng.int(-knobs.jitter, knobs.jitter), groupMin(west), free - groupMin(east));
      for (const d of [0, -1, 1]) {
        const westW = ideal + d;
        if (westW >= groupMin(west) && westW <= free - groupMin(east)) tries.push({ door: westW + 3, hallX: westW + 2 });
      }
    } else {
      const xs = [...Array(w).keys()].filter((x) => x >= BOX.cornerGap && x <= w - 1 - BOX.cornerGap);
      const doors = doorColumns(nd, fp?.reserved ?? [], xs).sort((a, b) => Math.abs(a - Math.floor(w / 2)) - Math.abs(b - Math.floor(w / 2)));
      for (const door of needs.entry === 'wall' ? doors : doors.slice(0, 1)) tries.push({ door, hallX: -1 });
    }
    for (const t of tries) {
      const cell = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cell[y * w + x] = x === 0 || y === 0 || x === w - 1 || y === h - 1 || y <= nd ? WALL : FLOOR;
      const L: Layout = { w, h, nd, cell, zones: all, knobs, keep: new Set(), walls: [], leaves: [], doorways: [], spine: spine ? all.indexOf(spine) : -1, rng };
      for (const p of fp?.reserved ?? []) L.keep.add(p.y * w + p.x);
      // Doors first: the way back, then the other wall slots BOX.slotSpacing apart, nearest it; never beside a hall wall.
      const offHall = (x: number) => t.hallX < 0 || (Math.abs(x - (t.hallX - 1)) > 1 && Math.abs(x - (t.hallX + HALL_WIDTH)) > 1);
      const columns: number[] = [];
      if (needs.wall) columns.push(t.door);
      const rest = [...Array(w).keys()].filter((x) => x >= BOX.cornerGap && x <= w - 1 - BOX.cornerGap && offHall(x)).sort((a, b) => Math.abs(a - t.door) - Math.abs(b - t.door));
      for (const x of doorColumns(nd, fp?.reserved ?? [], rest)) if (columns.length < needs.wall && columns.every((c) => Math.abs(c - x) >= BOX.slotSpacing)) columns.push(x);
      if (columns.length < needs.wall) {
        failure = L;
        continue;
      }
      for (const x of columns) for (let y = 0; y <= nd + 2; y++) L.keep.add(y * w + x);
      const anchor: Point | null = fp?.entry ? { x: fp.entry.x, y: fp.entry.y } : needs.entry === 'wall' ? { x: columns[0], y: nd + 1 } : null;

      // 4.2 / 4.3 The layout, the tree's doorways, 4.4 the loops.
      let ok: boolean;
      if (style === 'corridor') {
        const [n, s] = halves(ordered);
        ok = layCorridor(L, spine!, n, s, anchor?.x ?? Math.floor(w / 2));
      } else if (style === 'hall') {
        const [west, east] = halves(ordered);
        ok = layHall(L, spine!, west, east, t.hallX);
      } else ok = divide(L, { x: 1, y: nd + 1, width: w - 2, height: h - 2 - nd }, ordered, { n: 'band', s: 'ring', w: 'ring', e: 'ring' }, 0, anchor);
      if (!ok || !cutTreeGaps(L)) {
        failure = L;
        continue;
      }
      if (style !== 'corridor') cutLoops(L);
      for (const wall of L.walls) for (const gap of wall.gaps) L.doorways.push(gapCells(L, wall, gap));
      const plan = finish(L, map, fp, needs, columns, rng);
      if (!zoneProblems(plan).length) return plan;
      fallback ??= plan;
    }
  }
  return fallback ?? failed(failure!, fp, 'no legal division');
}

// 4.1 The map size: a building storey's footprint, else the zones' area (a corridor plan: each side's strips at
// full width, plus the corridor and its walls) laid out `aspect` wide, inside the class's limits, wide enough
// for the wall slots.
function footprintSize(fp: Footprint | null, knobs: DivisionKnobs, all: Zone[], ordered: Zone[], style: string, nd: number, wallLinks: number, rng: Random): { w: number; h: number } {
  if (fp?.size) return fp.size;
  const area = areaOf(all) * knobs.areaFactor;
  const wLim = { min: Math.max(BOX_LIMITS.width.min, knobs.width.min), max: Math.min(BOX_LIMITS.width.max, knobs.width.max) };
  const hLim = { min: Math.max(BOX_LIMITS.height.min, knobs.height.min), max: Math.min(BOX_LIMITS.height.max, knobs.height.max) };
  const aspect = knobs.aspect.min + rng.next() * (knobs.aspect.max - knobs.aspect.min);
  let w = clamp(Math.round(Math.sqrt(area * aspect)) + 2, wLim.min, wLim.max);
  let fh = Math.round(area / Math.max(1, w - 2));
  if (style === 'corridor') {
    const [n, s] = halves(ordered);
    const sw = w >= DIVISION.spineWideAt ? DIVISION.spineWideWidth : knobs.spineWidth;
    const side = (g: Zone[]) => Math.max(3, Math.round((areaOf(g) * knobs.areaFactor) / (w - 2 - g.length + 1)));
    fh = side(n) + side(s) + sw + 2 * (1 + nd);
  }
  const h = clamp(fh + 2 + nd, hLim.min, hLim.max);
  while (wallSlotColumns(w).length < wallLinks && w < wLim.max) w++;
  return { w, h };
}

// The plan from a finished layout: zones per cell, the wall slots, the lined-up stairs, the other floor slots.
function finish(L: Layout, map: RoomMap, fp: Footprint | null, needs: BuildContext['needs'], columns: number[], rng: Random): Plan {
  const { w, h, nd, cell } = L;
  const zone = new Int16Array(w * h).fill(-1);
  for (const leaf of L.leaves) {
    for (let y = leaf.rect.y; y < leaf.rect.y + leaf.rect.height; y++) for (let x = leaf.rect.x; x < leaf.rect.x + leaf.rect.width; x++) zone[y * w + x] = leaf.zone;
  }
  // A doorway cell takes a neighbouring zone (a side room's before the spine's).
  for (const way of L.doorways) {
    for (const p of way) {
      const near = [[0, -1], [-1, 0], [1, 0], [0, 1], [0, -2], [0, 2]].map(([dx, dy]) => zone[(p.y + dy) * w + p.x + dx]).filter((z) => z >= 0);
      zone[p.y * w + p.x] = near.find((z) => z !== L.spine) ?? near[0] ?? -1;
    }
  }
  const slots: Slot[] = [];
  for (const x of columns) {
    for (let y = 0; y <= nd; y++) {
      cell[y * w + x] = FLOOR;
      zone[y * w + x] = zone[(nd + 1) * w + x];
    }
    slots.push({ x, y: 0, kind: 'wall', zone: zone[(nd + 1) * w + x] });
  }

  // Each target zone's floor target, scaled to the floor the footprint gave the zones.
  const sized = L.leaves.filter((l) => l.zone !== L.spine);
  const leafArea = sized.reduce((n, l) => n + l.rect.width * l.rect.height, 0);
  const targetArea = sized.reduce((n, l) => n + L.zones[l.zone].target, 0);
  const zones: PlanZone[] = L.zones.map((z, i) => {
    const leaf = L.leaves.find((l) => l.zone === i);
    const rect = leaf?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    if (i === L.spine) return { id: z.id, role: z.role, rect, spine: z.role === 'hall' ? 'hall' : 'corridor' };
    return { id: z.id, role: z.role, rect, target: Math.round((z.target * leafArea) / Math.max(1, targetArea)) };
  });
  const plan: Plan = {
    w,
    h,
    cell,
    zone,
    zones,
    walls: 'ring',
    northDepth: nd,
    slots,
    doorways: L.doorways,
    stats: { floorCells: 0, attempts: 0, kind: 'division', inferred: 'division', built: 'division', fallback: false, zones: zones.length, band: [0, 0], warnings: [] },
  };

  // The building's lined-up stairs, then every other floor link.
  const reserved = new Set(L.keep);
  for (const way of L.doorways) for (const p of way) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) reserved.add((p.y + dy) * w + p.x + dx);
  if (fp) {
    presetEntry(plan, fp);
    const { core, warnings } = placeStairs(plan, map, fp, reserved, rng);
    plan.stats.warnings.push(...warnings);
    plan.footprint = planFootprint(fp, core);
    for (const s of plan.slots) if (s.link) for (let dy = -1; dy <= 3; dy++) for (let dx = -2; dx <= 2; dx++) reserved.add((s.y + dy) * w + s.x + dx);
  }
  placeFloorSlots(plan, needs, reserved);
  if (needs.entry === 'floor' && !fp?.entry) {
    const first = plan.slots.findIndex((s) => s.kind === 'floor' && !s.link);
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }

  plan.stats.floorCells = cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
  // The band: the zones' floor (less a quarter for walls and rounding) up to the whole inside of the ring.
  const inside = (w - 2) * (h - 2 - nd);
  plan.stats.band = [Math.floor(0.75 * Math.min(leafArea, targetArea)), inside + columns.length * (1 + nd)];
  return plan;
}

// A layout that cannot go on: an empty plan that fails verify, so the build loop rerolls.
function failed(L: Layout, fp: Footprint | null, why: string): Plan {
  return {
    w: L.w,
    h: L.h,
    cell: L.cell, // as far as the layout got (scripts/check-rooms.ts can show it); the band fails it
    zone: new Int16Array(L.w * L.h).fill(-1),
    zones: L.zones.map((z) => ({ id: z.id, role: z.role, rect: { x: 0, y: 0, width: 0, height: 0 } })),
    walls: 'ring',
    northDepth: L.nd,
    slots: [],
    doorways: [],
    ...(fp ? { footprint: planFootprint(fp, fp.core) } : {}),
    stats: { floorCells: 0, attempts: 0, kind: 'division', inferred: 'division', built: 'division', fallback: false, zones: L.zones.length, band: [1, 0], warnings: [`division: ${why}`] },
  };
}

export { buildDivision };
