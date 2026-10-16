// The common plan model every room shape builder outputs, which algorithm builds a map (`planKind`), and the
// build loop: reroll, then fall back. Phase 2 of the indoor v2 plan (.dev/indoor-v2). Every later pass (walls,
// floors, ledges, furniture, links, containers, spawn) reads only the `Plan`, never the algorithm.
//
// Each builder draws only from `seeded(`${root.id}:<builder>:<attempt>`)` (and `hashAt`), so changing one room
// never moves another. A builder that fails verify (lib/rooms/verify.ts) reruns on its next attempt, up to
// PLAN.attempts, then falls back one step (PLAN.fallback). Generation never throws for content: a fallback, or a
// `box` that still fails, is a warning on the plan, and scripts/check-rooms.ts reports it.
import type { Rect } from '../types.ts';
import type { Random } from '../random.ts';
import type { PlanName, RoomEntry, RoomMap } from './load.ts';
import type { ArrivalFacing, DoorFacing } from '../types.ts';
import type { LinkAt, LinkId } from './link-table.ts';
import { seeded } from '../random.ts';
import { PLAN, PLAN_HINTS } from '../config/rooms.ts';
import { ROOM_MAPS } from './load.ts';
import { linkRequests, placeLinks } from './links.ts';
import { buildBox, boxInput } from './box.ts';
import { buildDivision } from './division.ts';
import { buildNetwork } from './network.ts';
import { buildBsp } from './bsp.ts';
import { buildCave } from './cave.ts';
import { buildMine } from './mine.ts';
import { verifyPlan } from './verify.ts';

// One cell of the mask. WALL is a 1-cell building wall (the `ring` painter); ROCK is solid mass (caves, mines,
// crypts: the `mass` painter, phase 4).
const VOID = 0;
const ROCK = 1;
const WALL = 2;
const FLOOR = 3;
const LIQUID = 4;
type Cell = typeof VOID | typeof ROCK | typeof WALL | typeof FLOOR | typeof LIQUID;

// A zone of the plan: a YAML room id, or a generated role ('tunnel', 'chamber', 'alcove', 'stope', 'corridor', …).
interface PlanZone {
  id: string;
  role: string;
  rect: Rect;
  // Division zones: the floor target (cells) the zone was sized for, scaled to the plan's footprint (verify
  // holds the zone within one cell of it), and whether the zone is laid as a spine (a clinic corridor, every
  // zone opening onto it) or a house hall (a short spine from the front door); neither has a target.
  target?: number;
  spine?: 'corridor' | 'hall';
  // A bsp arena: the floor cells it must hold at least (verify).
  minCells?: number;
}

// The link a slot holds, once lib/rooms/links.ts placed the map's links: its interactable id, the map it leads to
// (null = the area's overworld), the way its front faces, where a player coming in lands and faces, and for a
// hallway the `-ext` opening pieces stamped into its wall gap (lib/rooms/skin.ts).
interface SlotUse {
  type: LinkId;
  to: string | null;
  facing: DoorFacing;
  arrival: { x: number; y: number };
  arrivalFacing: ArrivalFacing;
  opening?: { x: number; y: number; piece: string }[];
}

// A link spot: a gap in the north wall (`wall`, the link stands in the gap at y), a floor cell (`floor`), or a
// gap in the south wall (`south`, the link stands in the gap at y, the plan's last row). `zone` indexes `zones`.
interface Slot {
  x: number;
  y: number;
  kind: 'wall' | 'floor' | 'south';
  zone: number;
  // A floor slot held for one link: the map id it leads to (a stair, ladder or hatch to another storey of the
  // same building, lined up with that map's way back; lib/rooms/storeys.ts). lib/indoor.ts puts that link here.
  link?: string;
  // A stair's run: its approach cells lie this way (`s`, `e` or `w`; never north, the v1 art rule).
  dir?: 's' | 'e' | 'w';
  // The link placed in it (lib/rooms/links.ts); a slot no link takes is dropped (a wall gap closed).
  use?: SlotUse;
}

// Where a building map sits in its building (lib/rooms/storeys.ts): the building (its ground floor map id), the
// storey relative to the ground floor, and the map's top-left cell in building coordinates (the ground floor's).
interface PlanFootprint {
  building: string;
  storey: number;
  x: number;
  y: number;
  core?: Rect; // the stair core (a building of STOREYS.coreStoreys+ storeys), in building coordinates
  attic?: boolean; // the attic: its long sides are drawn by the `mass` painter (lib/rooms/paint-mass.ts)
}

interface PlanStats {
  floorCells: number;
  attempts: number; // builds run in all, across fallbacks
  kind: string; // `built`, or `inferred>built` when a kind built as something else (a stand-in or a fallback)
  inferred: PlanName; // planKind(map)
  built: PlanName; // the builder that made this plan
  fallback: boolean; // a builder failed every attempt and the map fell back
  zones: number;
  band: [number, number]; // the floorCells accept band verify checks
  warnings: string[];
}

interface Plan {
  w: number;
  h: number;
  cell: Uint8Array; // Cell per tile, row by row
  zone: Int16Array; // index into zones, -1 = none
  zones: PlanZone[];
  walls: 'ring' | 'mass'; // which painter draws it
  // Face rows under the north wall: the root's walls.northDepth on a ring plan; always 1 on a mass plan, whose
  // face is two rows (START over END), so a wall slot at y (the START row) has its approach at y + 2.
  northDepth: 0 | 1;
  rockDepth?: number; // mass plans: cap cells this far from floor or face, the rest void (lib/rooms/paint-mass.ts)
  slots: Slot[]; // slots[0] is the way back (the map's entry); then the other wall slots, then the floor slots
  doorways: { x: number; y: number }[][]; // cut gaps; later passes keep them and their approach cells clear
  footprint?: PlanFootprint; // building maps only
  // Mine plans: the mine-rail track cells along the main haulage way's long straight drifts, each with its run
  // (`ns` / `ew`). The plan has no decor layer: the furniture / decor pass (phase 12) draws them on ground-decor
  // from `mine-floor-decals`' `rail_iron_ns` / `rail_iron_ew` (curves and switches: `mine-workings-props`).
  rails?: { x: number; y: number; dir: 'ns' | 'ew' }[];
  stats: PlanStats;
}

// How many links a map holds, by where they stand: the way back (`entry`, counted in its own kind) plus one per
// map entered from this one and one per join out of it.
interface LinkNeeds {
  entry: LinkAt;
  wall: number;
  floor: number;
}

// One build: the map, the kind it builds for (a stand-in box sizes itself from it), what links it needs, and
// whether this is the builder's last attempt.
interface BuildContext {
  map: RoomMap;
  kind: PlanName;
  needs: LinkNeeds;
  last: boolean;
}
type Builder = (ctx: BuildContext, rng: Random) => Plan;

// The builders, one per kind (a kind without one would build as a stand-in `network`, PLAN.standIn).
const BUILDERS: Partial<Record<PlanName, Builder>> = {
  box: (ctx, rng) => buildBox(boxInput(ctx), rng),
  division: buildDivision,
  network: buildNetwork,
  bsp: buildBsp,
  cave: buildCave,
  mine: buildMine,
};

// The YAML `walls` block (_common.yaml).
interface WallsArt {
  sheets: Record<string, number>;
  partitions: Record<string, number>;
  northDepth: number;
  shapes?: Record<string, number>; // shaped re-draw weights by sheet path (a flat sheet's path = flat)
  extras?: string[]; // overflow and shape-context sheets
}
const wallsOf = (room: RoomEntry): WallsArt => (room.walls ?? { sheets: {}, partitions: {}, northDepth: 0 }) as WallsArt;

// A wall sheet path's material (`/art/…/indoor-rooms-mine-rock.json` → `mine-rock`); '' for anything else.
const materialOf = (sheet: string): string => /indoor-rooms-(.+)\.json$/.exec(sheet)?.[1] ?? '';

const CAVE_ID = /(cave|cavern|lake|river|cenote|hollow)$/;
const CAVE_ENTRY = new Set(['cave-mouth', 'rope-hole', 'dirt-hole']);
const BSP_WALLS = /^(crypt-stone|ossuary-bone|gothic-stone|bunker-.*|clinical)$/;
const NETWORK_WALLS = /^(sewer-brick.*|duct-steel)$/;
const MINE_WALLS = /^(mine-.*|shored-earth)$/;

// Which algorithm builds `map`: the root's explicit `plan:` always wins, else it is inferred from the root (the
// design table in .dev/indoor-v2): a sized root is a `division` (2+ zones) or a `box`; an unsized one is a
// `cave` by its id, a `mine` (or a v1 hint, PLAN_HINTS) by its entry or walls, a `cave` by its entry, a `bsp`
// by its walls or as an arena / boss lair, a `network` by its walls. Anything left over is a `network`.
function planKind(map: RoomMap): PlanName {
  const root = map.root;
  if (root.plan) return root.plan;
  if (root.size) return map.zones.length >= 2 ? 'division' : 'box';
  const walls = Object.keys(wallsOf(root).sheets).map(materialOf);
  if (CAVE_ID.test(root.id)) return 'cave';
  if (PLAN_HINTS[root.id]) return PLAN_HINTS[root.id];
  if (root.entry.startsWith('mine-') || walls.some((m) => MINE_WALLS.test(m))) return 'mine';
  if (CAVE_ENTRY.has(root.entry)) return 'cave';
  if (walls.some((m) => BSP_WALLS.test(m)) || /arena|boss-lair/.test(root.id)) return 'bsp';
  if (walls.some((m) => NETWORK_WALLS.test(m))) return 'network';
  return 'network';
}

// The links `map` holds (lib/rooms/links.ts linkRequests): its way back, the way into every map entered from it,
// every join out of it, and the way back out of every join into it.
function linkNeeds(map: RoomMap, maps: RoomMap[] = ROOM_MAPS): LinkNeeds {
  const requests = linkRequests(map, maps);
  const needs: LinkNeeds = { entry: requests[0].at, wall: 0, floor: 0 };
  for (const r of requests) needs[r.at]++;
  return needs;
}

// Builds `map`'s plan: its kind's builder (a stand-in network until the kind has one), rerolled up to PLAN.attempts,
// then one step down PLAN.fallback per failed kind. Never throws: the last plan built is returned with the
// problems as warnings when nothing verifies.
function buildPlan(map: RoomMap, needs: LinkNeeds = linkNeeds(map)): Plan {
  const inferred = planKind(map);
  const warnings: string[] = [];
  let kind: PlanName = inferred;
  let attempts = 0;
  let fallback = false;
  for (;;) {
    const name: PlanName = BUILDERS[kind] ? kind : PLAN.standIn;
    const build = BUILDERS[name]!;
    let plan: Plan | null = null;
    let errors: string[] = [];
    for (let attempt = 0; attempt < PLAN.attempts; attempt++) {
      attempts++;
      plan = build({ map, kind, needs, last: attempt === PLAN.attempts - 1 }, seeded(`${map.id}:${name}:${attempt}`));
      // The links go in their slots before verify, which then checks the floor around them (phase 8).
      const unplaced = placeLinks(plan, map);
      errors = [...unplaced, ...verifyPlan(plan, needs).errors];
      if (!errors.length) break;
    }
    const next = errors.length ? PLAN.fallback[name] : undefined;
    if (errors.length && next && next !== name) {
      warnings.push(`${map.id}: ${name} failed ${PLAN.attempts} attempts (${errors[0]}); falling back to ${next}`);
      fallback = true;
      kind = next;
      continue;
    }
    if (errors.length) warnings.push(...errors.map((e) => `${map.id}: ${e}`));
    const done = plan!;
    done.stats = {
      ...done.stats,
      attempts,
      inferred,
      built: name,
      kind: inferred === name ? name : `${inferred}>${name}`,
      fallback,
      zones: done.zones.length,
      warnings: [...warnings, ...done.stats.warnings],
    };
    return done;
  }
}

// Each map's plan, built once per run.
const plans = new Map<string, Plan>();
function planOf(map: RoomMap): Plan {
  if (!plans.has(map.id)) plans.set(map.id, buildPlan(map));
  return plans.get(map.id)!;
}

// The cell index of (x, y), and the cell at (x, y) (VOID outside the plan).
const indexOf = (plan: Plan, x: number, y: number): number => y * plan.w + x;
const cellAt = (plan: Plan, x: number, y: number): Cell =>
  x < 0 || y < 0 || x >= plan.w || y >= plan.h ? VOID : (plan.cell[y * plan.w + x] as Cell);

export { BUILDERS, FLOOR, LIQUID, ROCK, VOID, WALL, buildPlan, cellAt, indexOf, linkNeeds, materialOf, planKind, planOf, wallsOf };
export type { BuildContext, Builder, Cell, LinkNeeds, Plan, PlanFootprint, PlanStats, PlanZone, Slot, SlotUse, WallsArt };
