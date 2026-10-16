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
  // phase adds it: division 3, network 4, bsp 5, cave 6, mine 7.
  built: ['box'] as PlanName[],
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

export { BOX, BOX_LIMITS, DIVISION_STAND_IN, FALLBACK_FLOOR, PLAN, PLAN_HINTS, RING, STAND_IN };
