// Indoor room plans (lib/rooms/plan.ts and the builders): the knobs and thresholds. Starting values from the
// indoor v2 design (.dev/indoor-v2); they may move to a room's YAML `planParams` later.
import type { PlanName } from '../rooms/load.ts';

type Span = { min: number; max: number };

// The build loop: a builder that fails verify reruns on its next attempt's stream, up to `attempts`, then the
// map falls back one step along `fallback`. `box` (end of the division chain) and `network` (end of the others)
// must always succeed; until phase 4 ports `network`, every chain ends at `box`.
const PLAN = {
  attempts: 8,
  fallback: { cave: 'bsp', mine: 'network', division: 'box', bsp: 'network' } as Partial<Record<PlanName, PlanName>>,
  // The kinds that have a builder. Every other kind builds as a stand-in `box` (sized by STAND_IN) until its
  // phase adds it: network 4, bsp 5, cave 6, mine 7.
  built: ['box', 'division'] as PlanName[],
};

// Map dimensions (cells, walls included) every ring plan stays inside.
const BOX_LIMITS = { width: { min: 7, max: 31 }, height: { min: 5, max: 20 } };

// The stand-in box for a `size: null` root whose kind has no builder yet: the lower bound of the kind's size
// target (cells, walls included), clamped to BOX_LIMITS. The first row whose `kind` matches and whose `id`
// pattern (if any) matches the root id wins.
const STAND_IN: { kind: PlanName; id?: RegExp; width: number; height: number }[] = [
  { kind: 'bsp', id: /catacombs/, width: 44, height: 36 },
  { kind: 'bsp', id: /arena|boss-lair/, width: 40, height: 32 },
  { kind: 'bsp', id: /bunker|lab/, width: 36, height: 28 },
  { kind: 'bsp', width: 38, height: 30 },
  { kind: 'cave', id: /river|lake/, width: 52, height: 36 },
  { kind: 'cave', width: 44, height: 34 },
  { kind: 'mine', id: /-(adit|raise)$/, width: 16, height: 16 },
  { kind: 'mine', width: 44, height: 36 },
  // v1's CONFIG.networks lattices run 30-40 cells a side.
  { kind: 'network', width: 30, height: 24 },
  { kind: 'division', width: 14, height: 10 },
  { kind: 'box', width: 12, height: 10 },
];

// A multi-zone map built as a stand-in box: its floor is the sum of its zones' floor targets (the middle of
// each zone's `size` ranges) times `areaFactor`, laid out `aspect` wide to high.
const DIVISION_STAND_IN = { areaFactor: 1.12, aspect: 1.4 };

// The `box` builder: v1's box room (.dev/seed-map-generator/lib/interiors.mjs generateInteriorRoom), ported.
const BOX = {
  // The box band: floor cells at least this share of the smallest rolled interior (piers, columns and the side
  // room eat some), at most the largest interior plus the door slots.
  minFloorShare: 0.6,
  // North-wall link slots: `spacing` columns apart, and never within `cornerGap` of a corner, so both cells
  // beside a slot are plain north wall that can close on the cut.
  slotSpacing: 3,
  cornerGap: 2,
  // Floor-link slots keep this many cells (Chebyshev) from each other and from a wall slot's approach.
  floorSlotGap: 2,
  // v1 CONFIG.interiors.layout: piers (one, or two with a corridor between) broken by a gap, and a side room.
  layout: {
    minWidthForHallway: 13,
    corridorWidth: { min: 2, max: 3 } as Span,
    minSideRoomWidth: 3,
    gapSize: { min: 2, max: 3 } as Span,
    sideRoomDepth: { min: 2, max: 3 } as Span,
    tallPartitions: true,
  },
  // v1 CONFIG.interiors.columns: free-standing two-cell columns with `clearance` floor round them.
  columns: { count: { min: 0, max: 3 } as Span, clearance: 1 },
  // The last attempt builds a plain ring (no piers, side room or columns), which always verifies.
  plainOnLastAttempt: true,
};

// The ring painter: v1 CONFIG.interiors.perimeter.sideRunAltChance, the `_alt` side run per row.
const RING = { sideRunAltChance: 0.5 };

// Hints from the v1 comment lines above a room in its YAML file (`# … — v1 network mines-adit`): the loader does
// not keep comments, so they are listed here. A `cave`-named room (planKind's id test) wins over a hint, so the
// `cave` rooms with a v1 mine comment (quarry-mines-quarry-cave, rock-caves-cave) are left out.
const PLAN_HINTS: Record<string, PlanName> = {
  'quarry-mines-timber-adit': 'mine',
  'quarry-mines-galleries': 'mine',
  'quarry-mines-workings': 'mine',
  'quarry-mines-flooded': 'mine',
  'quarry-mines-motherlode': 'mine',
  'quarry-mines-concrete-adit': 'mine',
  'quarry-mines-caved-adit': 'mine',
  'quarry-mines-prospect-raise': 'mine',
  'rock-caves-mine-deep': 'mine',
  'secret-mineshaft-mine': 'mine',
  'secret-mineshaft-mine-deep': 'mine',
  // v1 network sludge-galleries: a pipe lattice, though its walls are bunker concrete.
  'nuclear-power-plant-sludge-galleries': 'network',
};

// The floor every FLOOR cell takes when the first zone's top `floor.sheets` entry is not a registered ground
// sheet (content/art/world/tilesets.json). Real flooring is phase 9.
const FALLBACK_FLOOR = 'wood-plank';

// The `division` builder (lib/rooms/division.ts): recursive division of a building footprint into its YAML zones.
// One row per building class (`buildingClass`): the footprint (`areaFactor` × the zones' floor targets, laid out
// `aspect` wide to high, inside `width` × `height` map cells), the doorway width, the chance of a second
// doorway in a wall between two zones not joined by the tree (`loopChance`), the split jitter (cells), and the
// corridor spine width. A root's `planParams` override any of these knobs by name.
type BuildingClass = 'house' | 'clinic' | 'barracks';
interface DivisionKnobs {
  areaFactor: number;
  aspect: Span;
  width: Span;
  height: Span;
  doorway: number;
  loopChance: number;
  jitter: number;
  spineWidth: number; // spine floor rows; `spineWideWidth` from a `spineWideAt`-wide map on
}
const DIVISION: Record<BuildingClass, DivisionKnobs> & { spineZones: number; spineWideAt: number; spineWideWidth: number; minZone: number; minNarrowZone: number; narrowRoles: string[] } = {
  house: { areaFactor: 1.12, aspect: { min: 1.2, max: 1.6 }, width: { min: 9, max: 18 }, height: { min: 7, max: 14 }, doorway: 1, loopChance: 0.15, jitter: 1, spineWidth: 2 },
  clinic: { areaFactor: 1.12, aspect: { min: 1.6, max: 2.6 }, width: { min: 14, max: 31 }, height: { min: 5, max: 20 }, doorway: 2, loopChance: 0.3, jitter: 1, spineWidth: 2 },
  barracks: { areaFactor: 1.1, aspect: { min: 1.3, max: 2.0 }, width: { min: 7, max: 31 }, height: { min: 5, max: 20 }, doorway: 2, loopChance: 0.2, jitter: 1, spineWidth: 2 },
  spineZones: 5,
  spineWideAt: 22,
  spineWideWidth: 3,
  // A zone keeps at least this many floor cells across (the narrow roles: 2).
  minZone: 3,
  minNarrowZone: 2,
  narrowRoles: ['corridor', 'hall', 'bathroom', 'closet'],
};

// The building class of a division (or box) root, from its id: long institutional buildings (clinics,
// hospitals, offices, police, prisons, labs, schools, terminals) are `clinic`; barracks, bunkhouses,
// mess halls, warehouses and other big halls are `barracks`; everything else is a `house`. The one lookup.
const CLINIC_ID = /hospital|clinic|infirmary|asylum|police|sheriff|prison|office|school|terminal|lab-|records/;
const BARRACKS_ID = /barracks|bunkhouse|dormitory|mess|warehouse|hangar|factory|plant-hall|depot|fire-station|supermarket|garage|motor-pool|bays?$|-floor$/;
function buildingClass(rootId: string): BuildingClass {
  // Room ids name their area first; a `-house-` or `-cabin-` root is a house whatever its area says.
  if (/-(house|farmhouse|cabin|trailer|apartment)-/.test(rootId)) return 'house';
  if (CLINIC_ID.test(rootId)) return 'clinic';
  if (BARRACKS_ID.test(rootId)) return 'barracks';
  return 'house';
}

// A zone's role, from its id's last word (`suburbs-house-kitchen` → kitchen, `hospital-clinic-exam2` → exam,
// `hospital-er-trauma-bay` → er). The one mapping; `room` when the word names no role.
const ROLE_ALIASES: Record<string, string> = { bath: 'bathroom', latrine: 'showers', shower: 'showers', lobby: 'waiting', dining: 'living', lounge: 'living' };
const ROLES = new Set(['corridor', 'hall', 'kitchen', 'living', 'bedroom', 'bathroom', 'kids', 'landing', 'closet', 'pantry', 'waiting', 'exam', 'surgery', 'pharmacy', 'radiology', 'er', 'bunks', 'office', 'supply', 'showers', 'storage']);
function zoneRole(id: string): string {
  if (/-er-/.test(id)) return 'er';
  const word = (id.split('-').pop() ?? '').replace(/\d+$/, '');
  const role = ROLE_ALIASES[word] ?? word;
  return ROLES.has(role) ? role : 'room';
}

// The adjacency preferences division orders zones by (a zone's YAML `near: [ids]` replaces its own): a zone
// of one role prefers a wall (and a doorway) with a zone of the other.
const ADJACENT: [string, string][] = [
  ['kitchen', 'living'],
  ['living', 'hall'],
  ['hall', 'bedroom'],
  ['hall', 'bathroom'],
  ['hall', 'kids'],
  ['landing', 'bedroom'],
  ['landing', 'kids'],
  ['landing', 'bathroom'],
  ['waiting', 'corridor'],
  ['corridor', 'exam'],
  ['corridor', 'surgery'],
  ['corridor', 'pharmacy'],
  ['corridor', 'radiology'],
  ['corridor', 'er'],
  ['bunks', 'office'],
  ['bunks', 'supply'],
  ['bunks', 'showers'],
];

// Building storeys (lib/rooms/storeys.ts): the attic is `atticHeight` × the ground floor's height; a building
// with `coreStoreys`+ storeys gets a `core` × `core` stair core at the same spot on every storey; a stair (or
// ladder, or hatch) keeps `approach` cells clear in front of it, the way its run faces.
const STOREYS = { atticHeight: 0.6, attic: /-(house|farmhouse|cabin)-|barn|church|chapel/, coreStoreys: 3, core: 3, approach: 2 };

export { ADJACENT, BOX, BOX_LIMITS, DIVISION, DIVISION_STAND_IN, FALLBACK_FLOOR, PLAN, PLAN_HINTS, RING, STAND_IN, STOREYS, buildingClass, zoneRole };
export type { BuildingClass, DivisionKnobs };
