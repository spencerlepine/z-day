// Building storeys: one building, one footprint. Phase 3 of the indoor v2 plan (.dev/indoor-v2).
//
// A building is a ground-floor map (a `box` or `division` map not entered by a storey-changing link from
// another building map) plus every building map reached from it, and from each other, by storey-changing
// links. Underground networks, caves, mines and BSP maps are never footprint-bound. Its storeys share an
// outline, so they read as the same house:
//   - the ground floor is planned first, by its own builder (its zones size it);
//   - an upper storey reuses the ground floor's W exactly and its H within ±1, re-divided for its own zones;
//   - the attic (the topmost `ladder-up` storey of a house, barn or church) is W × STOREYS.atticHeight·H, one
//     zone, northDepth 0;
//   - a basement reuses its parent's W×H or shrinks to its own zones' area, whichever is smaller, northDepth 0.
// Stairs line up: the stair (ladder, hatch) linking storey s to s±1 sits at the same building-relative cell on
// both maps. The parent picks the spot once its layout is done (inside the zone the YAML puts the link in) and
// tags its floor slot with the child's id; the child pre-reserves that cell and its approach cells before its
// layout runs, and takes it as its way back (plan.slots[0]). A building of STOREYS.coreStoreys+ storeys gets a
// stair core instead: one block at the same spot on every storey holding the up stair (its west column) and the
// down stair (its east column). Every map's offset in building coordinates is on plan.footprint.
//
// Only links that stand on the floor on both sides line up (a `cellar-door` is a wall doorway above and stairs
// below); such a child is still footprint-bound, its stair placed freely.
import type { Rect } from '../types.ts';
import type { Random } from '../random.ts';
import type { RoomEntry, RoomMap } from './load.ts';
import type { Plan } from './plan.ts';
import { BOX, BOX_LIMITS, DIVISION, STOREYS, buildingClass } from '../config/rooms.ts';
import { seeded } from '../random.ts';
import { ROOM_MAPS, ROOM_MAP_BY_ID } from './load.ts';
import { FLOOR, planKind, planOf, wallsOf } from './plan.ts';
import { floodFloor } from './verify.ts';

type Point = { x: number; y: number };
type Dir = 's' | 'e' | 'w';

// A stair spot in map coordinates: the link's cell and the way its approach cells lie.
interface StairSpot {
  x: number;
  y: number;
  dir: Dir;
  link: string | null; // the map it leads to; null for the way back
}

// What a building map's builder must honour.
interface Footprint {
  building: string; // the ground floor map id
  storey: number; // relative to the ground floor
  x: number; // the map's top-left cell in building coordinates
  y: number;
  size: { w: number; h: number } | null; // the fixed map size; null for the ground floor (its builder sizes it)
  northDepth: 0 | 1 | null; // forced north wall depth (attic, basement); null = the root's YAML
  attic: boolean; // one zone, no partitions
  entry: StairSpot | null; // the way back, lined up with the parent's spot (map coordinates)
  reserved: Point[]; // cells no wall may take or touch: the entry stair and its approach, the stair core
  core: Rect | null; // the stair core in map coordinates (known before layout on every storey but the ground)
  aligned: RoomMap[]; // the maps this one picks a lined-up stair spot for, once its layout is done
}

const isBuildingKind = (map: RoomMap) => {
  const kind = planKind(map);
  return kind === 'box' || kind === 'division';
};

// The building map `map` is entered from by a storey-changing link, or undefined.
function buildingParent(map: RoomMap): RoomMap | undefined {
  if (!map.parent || map.link.storey === 0 || !isBuildingKind(map)) return undefined;
  const parent = ROOM_MAP_BY_ID.get(map.parent);
  return parent && isBuildingKind(parent) ? parent : undefined;
}

// A building child whose link stands on the floor on both maps: its stair lines up.
const isAligned = (map: RoomMap) => !!buildingParent(map) && map.link.at === 'floor' && map.link.backAt === 'floor';

function groundOf(map: RoomMap): RoomMap {
  let at = map;
  for (let up = buildingParent(at); up; up = buildingParent(at)) at = up;
  return at;
}

// Every map of each building, by ground floor id.
let buildings: Map<string, RoomMap[]> | null = null;
function buildingMaps(ground: RoomMap): RoomMap[] {
  if (!buildings) {
    buildings = new Map();
    for (const map of ROOM_MAPS) {
      if (!isBuildingKind(map)) continue;
      const g = groundOf(map).id;
      buildings.set(g, [...(buildings.get(g) ?? []), map]);
    }
  }
  return buildings.get(ground.id) ?? [ground];
}

const hasCore = (ground: RoomMap) => new Set(buildingMaps(ground).map((m) => m.storey)).size >= STOREYS.coreStoreys;

// The topmost `ladder-up` storey of a house, barn or church.
function isAttic(map: RoomMap, ground: RoomMap): boolean {
  if (map.entry !== 'ladder-up' || !STOREYS.attic.test(ground.id)) return false;
  return !ROOM_MAPS.some((m) => m.parent === map.id && m.link.storey > 0);
}

// A zone's floor target (cells): a roll in each of its `size` ranges on `seeded(`${zone}:size`)`, so changing one
// room never moves another. A zone without a size counts as a 3×3.
function floorTarget(zone: RoomEntry): number {
  if (!zone.size) return 9;
  const rng = seeded(`${zone.id}:size`);
  return rng.int(zone.size.width[0], zone.size.width[1]) * rng.int(zone.size.height[0], zone.size.height[1]);
}

// The floor `map`'s zones ask for: their targets times the building class's slack for interior walls.
const floorArea = (map: RoomMap, ground: RoomMap) => map.zones.reduce((n, z) => n + floorTarget(z), 0) * DIVISION[buildingClass(ground.id)].areaFactor;

// The cells a lined-up stair takes: its own and the approach cells its run faces.
function stairCells(spot: { x: number; y: number; dir: Dir }): Point[] {
  const out: Point[] = [{ x: spot.x, y: spot.y }];
  for (let k = 1; k <= STOREYS.approach; k++) {
    out.push(spot.dir === 's' ? { x: spot.x, y: spot.y + k } : { x: spot.x + (spot.dir === 'e' ? k : -k), y: spot.y });
  }
  return out;
}

// The core's two stairs: up in its west column, down in its east, both running south.
const coreSpot = (core: Rect, up: boolean): { x: number; y: number; dir: Dir } => ({ x: up ? core.x : core.x + core.width - 1, y: core.y, dir: 's' });

const coreCells = (core: Rect): Point[] => {
  const out: Point[] = [];
  for (let y = core.y; y < core.y + core.height; y++) for (let x = core.x; x < core.x + core.width; x++) out.push({ x, y });
  return out;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// The footprint `map`'s builder honours, or null for a map in no building (or alone in its building). A child
// reads its parent's finished plan (planOf), so the ground floor is always planned first.
const footprints = new Map<string, Footprint | null>();
function footprintOf(map: RoomMap): Footprint | null {
  if (footprints.has(map.id)) return footprints.get(map.id)!;
  const fp = computeFootprint(map);
  footprints.set(map.id, fp);
  return fp;
}

function computeFootprint(map: RoomMap): Footprint | null {
  if (!isBuildingKind(map)) return null;
  const ground = groundOf(map);
  const maps = buildingMaps(ground);
  if (maps.length < 2) return null;
  const aligned = ROOM_MAPS.filter((m) => m.parent === map.id && isAligned(m));
  const parent = buildingParent(map);
  if (!parent) return { building: ground.id, storey: 0, x: 0, y: 0, size: null, northDepth: null, attic: false, entry: null, reserved: [], core: null, aligned };

  const parentPlan = planOf(parent);
  const pf = parentPlan.footprint ?? { building: ground.id, storey: parent.storey - ground.storey, x: 0, y: 0 };
  const groundPlan = planOf(ground);
  const storey = map.storey - ground.storey;
  const attic = isAttic(map, ground);
  const nd: 0 | 1 = attic || storey < 0 ? 0 : wallsOf(map.root).northDepth > 0 ? 1 : 0;

  // The cells this map must hold, in building coordinates: the parent's spot for it and its approach, the core.
  const coreB = groundPlan.footprint?.core ?? null;
  const slot = isAligned(map) ? parentPlan.slots.find((s) => s.link === map.id) : undefined;
  const spotB = slot ? { x: slot.x + pf.x, y: slot.y + pf.y, dir: slot.dir ?? 's' } : null;
  const must = [...(spotB ? stairCells(spotB) : []), ...(coreB ? coreCells(coreB) : [])];

  // The size.
  let w: number;
  let h: number;
  const area = floorArea(map, ground);
  if (storey > 0 && !attic) {
    w = groundPlan.w;
    h = clamp(Math.round(area / Math.max(1, w - 2)) + 2 + nd, groundPlan.h - 1, groundPlan.h + 1);
  } else if (attic) {
    w = groundPlan.w;
    h = Math.max(BOX_LIMITS.height.min, Math.round(STOREYS.atticHeight * groundPlan.h));
  } else {
    const aspect = (parentPlan.w - 2) / Math.max(1, parentPlan.h - 2 - parentPlan.northDepth);
    const fw = Math.round(Math.sqrt(area * aspect));
    const fh = Math.round(area / Math.max(1, fw));
    w = Math.min(parentPlan.w, Math.max(BOX_LIMITS.width.min, fw + 2));
    h = Math.min(parentPlan.h, Math.max(BOX_LIMITS.height.min, fh + 2 + nd));
  }
  // Room for the cells it must hold inside the ring.
  if (must.length) {
    const xs = must.map((p) => p.x);
    const ys = must.map((p) => p.y);
    w = Math.max(w, Math.max(...xs) - Math.min(...xs) + 1 + 2);
    h = Math.max(h, Math.max(...ys) - Math.min(...ys) + 1 + 2 + nd);
  }

  // The offset: an upper storey (and the attic) spans the ground floor's width from its west wall, an upper
  // storey from its north wall too (the ground floor kept its stairs off the row it may lose); a basement sits
  // centred under its parent and the attic under the roof's middle, shifted to hold their cells.
  const upper = storey > 0 && !attic;
  let x = storey > 0 ? 0 : pf.x + Math.round((parentPlan.w - w) / 2);
  let y = upper ? 0 : pf.y + Math.round((parentPlan.h - h) / 2);
  if (must.length && !upper) {
    const xs = must.map((p) => p.x);
    const ys = must.map((p) => p.y);
    // Local x in [1, w-2], local y in [nd+1, h-2]: inside the ring and under the north face.
    if (storey < 0) x = clamp(x, Math.max(...xs) - (w - 2), Math.min(...xs) - 1);
    y = clamp(y, Math.max(...ys) - (h - 2), Math.min(...ys) - (nd + 1));
  }
  const local = (p: Point): Point => ({ x: p.x - x, y: p.y - y });
  const entry = spotB ? { ...local(spotB), dir: spotB.dir, link: null } : null;
  const core = coreB ? { ...local(coreB), width: coreB.width, height: coreB.height } : null;
  return {
    building: ground.id,
    storey,
    x,
    y,
    size: { w, h },
    northDepth: nd,
    attic,
    entry,
    reserved: must.map(local),
    core,
    aligned,
  };
}

// The PlanFootprint a builder writes on its plan.
const planFootprint = (fp: Footprint, core: Rect | null) => ({
  building: fp.building,
  storey: fp.storey,
  x: fp.x,
  y: fp.y,
  ...(core ? { core: { x: core.x + fp.x, y: core.y + fp.y, width: core.width, height: core.height } } : {}),
  ...(fp.attic ? { attic: true } : {}),
});

// The way back of a building child: a floor slot at its lined-up spot, first among the slots.
function presetEntry(plan: Plan, fp: Footprint | null): void {
  if (!fp?.entry) return;
  plan.slots.unshift({ x: fp.entry.x, y: fp.entry.y, kind: 'floor', zone: plan.zone[fp.entry.y * plan.w + fp.entry.x], dir: fp.entry.dir });
}

// After `plan`'s layout: a lined-up floor slot for every child in `fp.aligned`, tagged with its id. With a stair
// core, the ground floor picks the core block first (every other storey inherits it); the up stair takes its
// west column, the down stair its east. Without one, each stair goes on a cell of the zone the YAML puts the
// link in (else any zone), running south (else east or west), with its approach cells and both sides floor,
// clear of `keep` (door approaches, doorways, other links), and leaving the floor connected (v1's commit,
// flood-fill, undo). Returns the core (map coordinates) and the warnings.
function placeStairs(plan: Plan, map: RoomMap, fp: Footprint, keep: Set<number>, rng: Random): { core: Rect | null; warnings: string[] } {
  const warnings: string[] = [];
  const { w, h } = plan;
  const ground = ROOM_MAP_BY_ID.get(fp.building)!;
  let core = fp.core;
  if (!fp.aligned.length) return { core, warnings };
  const floorAt = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && plan.cell[y * w + x] === FLOOR;
  const blocked = new Set(plan.slots.filter((s) => s.kind === 'floor').map((s) => s.y * w + s.x));
  const start = plan.slots[0] ? (plan.slots[0].kind === 'wall' ? { x: plan.slots[0].x, y: plan.northDepth + 1 } : null) : null;
  const connected = (extra: number[]) => {
    for (const i of extra) blocked.add(i);
    const from = start ?? firstOpen(plan, blocked);
    const ok = !!from && floodFloor(plan, blocked, from).unreached === 0;
    for (const i of extra) blocked.delete(i);
    return ok;
  };
  // An upper storey reuses W and H-1 at least: its stair cells stay off the last row it may lose.
  const uppers = fp.aligned.some((m) => m.storey > map.storey && !isAttic(m, ground));
  const rowOk = (y: number) => !uppers || (y >= 2 && y <= h - 3);
  const clear = (p: Point) => floorAt(p.x, p.y) && !keep.has(p.y * w + p.x) && !blocked.has(p.y * w + p.x) && rowOk(p.y);

  if (!core && fp.storey === 0 && hasCore(ground)) {
    const size = STOREYS.core;
    const options: { x: number; y: number; score: number }[] = [];
    for (let y = 1; y + size <= h - 1; y++) {
      for (let x = 1; x + size <= w - 1; x++) {
        const block = coreCells({ x, y, width: size, height: size });
        if (!block.every(clear)) continue;
        // Rather a block with floor either side (a way past it) in a zone that holds one of the stairs.
        const sides = [...Array(size).keys()].every((k) => floorAt(x - 1, y + k) && floorAt(x + size, y + k));
        const rooms = fp.aligned.map((m) => plan.zones.findIndex((z) => z.id === m.parentRoom));
        options.push({ x, y, score: rng.next() + (sides ? 0 : 2) + (rooms.includes(plan.zone[y * w + x]) ? 0 : 1) });
      }
    }
    options.sort((a, b) => a.score - b.score);
    const pick = options.find((o) => {
      const c = { x: o.x, y: o.y, width: size, height: size };
      return connected([coreSpot(c, true), coreSpot(c, false)].map((s) => s.y * w + s.x));
    });
    if (pick) core = { x: pick.x, y: pick.y, width: size, height: size };
    else warnings.push(`${map.id}: no room for a ${size}x${size} stair core; stairs placed one by one`);
  }

  for (const child of fp.aligned) {
    const up = child.storey > map.storey;
    let spot: { x: number; y: number; dir: Dir } | undefined;
    if (core) spot = coreSpot(core, up);
    else {
      const room = plan.zones.findIndex((z) => z.id === child.parentRoom);
      const candidates: { x: number; y: number; dir: Dir; score: number }[] = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 2; x < w - 2; x++) {
          for (const dir of ['s', 'e', 'w'] as Dir[]) {
            const cells = stairCells({ x, y, dir });
            if (!cells.every(clear)) continue;
            // Floor both sides of the run (no wall end against the stair).
            const sides = dir === 's' ? cells.flatMap((p) => [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }]) : cells.flatMap((p) => [{ x: p.x, y: p.y - 1 }, { x: p.x, y: p.y + 1 }]);
            if (!sides.every((p) => floorAt(p.x, p.y))) continue;
            const inRoom = room >= 0 && plan.zone[y * w + x] === room;
            candidates.push({ x, y, dir, score: (inRoom ? 0 : 10) + (dir === 's' ? 0 : 1) + rng.next() });
          }
        }
      }
      candidates.sort((a, b) => a.score - b.score);
      spot = candidates.find((c) => connected([c.y * w + c.x]));
    }
    if (!spot) {
      warnings.push(`${map.id}: no room for the stair to ${child.id}`);
      continue;
    }
    blocked.add(spot.y * w + spot.x);
    for (const p of stairCells(spot)) {
      keep.add(p.y * w + p.x);
      // Keep other stairs a cell away.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) keep.add((p.y + dy) * w + p.x + dx);
    }
    plan.slots.push({ x: spot.x, y: spot.y, kind: 'floor', zone: plan.zone[spot.y * w + spot.x], link: child.id, dir: spot.dir });
  }
  return { core, warnings };
}

const firstOpen = (plan: Plan, blocked: Set<number>): Point | null => {
  for (let i = 0; i < plan.cell.length; i++) if (plan.cell[i] === FLOOR && !blocked.has(i)) return { x: i % plan.w, y: Math.floor(i / plan.w) };
  return null;
};

// Storey alignment (verify check 4 for buildings): every lined-up link of `map` stands at the same building
// cell on both maps, an upper storey keeps the ground floor's W and its H within ±1, and an attic its W.
function alignmentProblems(map: RoomMap): string[] {
  const out: string[] = [];
  const plan = planOf(map);
  const fp = plan.footprint;
  const parent = buildingParent(map);
  if (!parent || !fp) return out;
  const ground = planOf(groundOf(map));
  if (fp.storey > 0 && plan.w !== ground.w) out.push(`storey: ${plan.w} wide, the ground floor is ${ground.w}`);
  if (fp.storey > 0 && !isAttic(map, groundOf(map)) && Math.abs(plan.h - ground.h) > 1) out.push(`storey: ${plan.h} high, the ground floor is ${ground.h}`);
  if (!isAligned(map)) return out;
  const parentPlan = planOf(parent);
  const pf = parentPlan.footprint;
  const above = parentPlan.slots.find((s) => s.link === map.id);
  const back = plan.slots[0];
  if (!pf || !above) out.push(`storey: ${parent.id} holds no lined-up slot for ${map.id}`);
  else if (!back || back.kind !== 'floor') out.push('storey: the way back is not a floor slot');
  else if (above.x + pf.x !== back.x + fp.x || above.y + pf.y !== back.y + fp.y) {
    out.push(`storey: the link to ${parent.id} is at building (${back.x + fp.x},${back.y + fp.y}), ${parent.id}'s at (${above.x + pf.x},${above.y + pf.y})`);
  }
  // The paired cells hold the paired links (lib/rooms/links.ts), each a stair running south, east or west.
  if (above && above.use?.to !== map.id) out.push(`storey: ${parent.id}'s lined-up slot holds ${above.use ? `the link to ${above.use.to ?? 'the overworld'}` : 'no link'}, not the one to ${map.id}`);
  if (back && back.use?.to !== parent.id) out.push(`storey: the way back holds ${back.use ? `the link to ${back.use.to ?? 'the overworld'}` : 'no link'}, not the one to ${parent.id}`);
  for (const s of [above, back]) if (s?.use && s.use.facing === 'north' && s.use.type.startsWith('stairs_')) out.push(`storey: the stair at (${s.x},${s.y}) runs north`);
  return out;
}

// The north-wall slot columns of a `w`-wide map that keep a column clear of every reserved cell in the top rows
// (a stair spot or core near the north wall), nearest the top centre first (box.ts wallSlotColumns spacing).
function doorColumns(nd: number, reserved: Point[], columns: number[]): number[] {
  return columns.filter((x) => !reserved.some((p) => Math.abs(p.x - x) <= 1 && p.y <= nd + 2 + BOX.floorSlotGap));
}

export { alignmentProblems, buildingParent, doorColumns, floorArea, floorTarget, footprintOf, groundOf, isAligned, placeStairs, planFootprint, presetEntry, stairCells };
export type { Footprint, StairSpot };
