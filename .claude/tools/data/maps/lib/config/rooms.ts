// Indoor room plans (lib/rooms/plan.ts and the builders): the knobs and thresholds. Starting values from the
// indoor v2 design (.dev/indoor-v2); they may move to a room's YAML `planParams` later.
import type { PlanName } from '../rooms/load.ts';

type Span = { min: number; max: number };

// The build loop: a builder that fails verify reruns on its next attempt's stream, up to `attempts`, then the
// map falls back one step along `fallback`. `box` (end of the division chain) and `network` (end of the others)
// must always succeed.
const PLAN = {
  attempts: 8,
  fallback: { cave: 'bsp', mine: 'network', division: 'box', bsp: 'network' } as Partial<Record<PlanName, PlanName>>,
  // The kinds that have a builder (every kind since phase 7). A kind without one would build as the stand-in
  // `standIn` (with that kind's NETWORK_STAND_IN knobs).
  built: ['box', 'division', 'network', 'bsp', 'cave', 'mine'] as PlanName[],
  standIn: 'network' as PlanName,
};

// Map dimensions (cells, walls included) every ring plan stays inside.
const BOX_LIMITS = { width: { min: 7, max: 31 }, height: { min: 5, max: 20 } };

// The box for a `size: null` root built as a `box` (an explicit `plan: box`): the lower bound of the kind's size
// target (cells, walls included), clamped to BOX_LIMITS. The first row whose `kind` matches and whose `id`
// pattern (if any) matches the root id wins. (Unbuilt kinds now stand in as a `network`, NETWORK_STAND_IN.)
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

// The `network` builder (lib/rooms/network.ts): v1's lattice network (.dev/seed-map-generator/lib/networks.mjs),
// one v1 CONFIG.networks table per map. A network root carries its table in its YAML `planParams` (values
// unchanged from v1); any knob it leaves out takes NETWORK_STAND_IN's row for its kind. A count or size is a
// number or a `{ min, max }` range. See lib/rooms/network.ts for what each knob does.
type Count = number | Span;
interface NetworkKnobs {
  grid: { cols: number; rows: number };
  spacing: number;
  nodes: Count;
  pieces: { straight: number; corner: number; tee: number; cross: number; end: number };
  // v1 passed its roll function (not a roll) to weightedKey, so every node took the last piece kind its free
  // neighbours allowed (cross, else tee, corner, straight, end) and `pieces` only switched kinds off (weight 0).
  // That is the lattice look v1 shipped; `weighted: true` rolls `pieces` by weight instead.
  weighted: boolean;
  loops: number;
  corridorWidth: Count;
  chambers: { chance: number; size: Count; chamfer?: number } | null;
  alcoves: { chance: number; depth: Count; width: number } | null;
  channel: { chance: number } | null; // a LIQUID strip down the middle of a 3-wide tunnel (zone `channel`)
  jitter: number;
  diagonals: number;
  bevel: number;
  margin: number;
  rockDepth: number; // cap cells this far from floor or face; the rest is void (lib/rooms/paint-mass.ts)
  startLinks?: ('n' | 's' | 'w' | 'e')[];
  entrance?: { chamber?: { size: Count; zone?: string } };
  arena?: {
    node?: 'far' | 'start';
    size?: { w: Count; h: Count };
    bands?: { zone: string; depth: number }[];
    core?: string;
    round?: boolean;
    chamfer?: number;
    mask?: string[];
    legend?: Record<string, string>;
    anchor?: [number, number];
    seal?: number;
  };
}

// v1 CONFIG.networks.sewers: the defaults every knob falls back to.
const NETWORK: NetworkKnobs = {
  grid: { cols: 5, rows: 4 },
  spacing: 10,
  nodes: { min: 11, max: 15 },
  pieces: { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 },
  weighted: false,
  loops: 0.2,
  corridorWidth: 3,
  chambers: { chance: 0.7, size: { min: 5, max: 7 } },
  alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
  channel: { chance: 1 },
  jitter: 0,
  diagonals: 0,
  bevel: 0,
  margin: 2,
  rockDepth: 1,
};

// The knobs a mine takes when it falls back to a `network` (PLAN.fallback mine → network), from the v1 table
// nearest it: mine-deep for mines (a small lattice for adits and raises).
// The first row whose `kind` matches and whose `id` pattern (if any) matches the root id wins; a root's
// `planParams` still override it. (bsp has its own builder since phase 5: BSP below; cave since phase 6: CAVE.)
const NETWORK_STAND_IN: { kind: PlanName; id?: RegExp; knobs: Partial<NetworkKnobs> }[] = [
  {
    kind: 'mine',
    id: /-(adit|raise)$/,
    knobs: {
      grid: { cols: 3, rows: 2 }, spacing: 10, nodes: { min: 3, max: 4 }, pieces: { straight: 2, corner: 2, tee: 2, cross: 0.5, end: 1.5 }, loops: 0.1,
      corridorWidth: 2, chambers: { chance: 0.6, size: { min: 5, max: 6 } }, alcoves: { chance: 0.5, depth: { min: 2, max: 3 }, width: 2 }, channel: null,
    },
  },
  {
    kind: 'mine',
    knobs: {
      grid: { cols: 3, rows: 3 }, spacing: 10, nodes: { min: 5, max: 8 }, pieces: { straight: 2, corner: 2, tee: 2, cross: 0.5, end: 1.5 }, loops: 0.1,
      corridorWidth: { min: 2, max: 3 }, chambers: { chance: 0.6, size: { min: 5, max: 6 } }, alcoves: { chance: 0.5, depth: { min: 2, max: 3 }, width: 2 },
      channel: { chance: 0.35 },
    },
  },
];

// The network builder's own loop: a lattice whose north walls hold too few link slots is carved again from the
// same stream, up to `carves` times (v1 tried 20).
const NETWORK_BUILD = { carves: 20 };

// The `bsp` builder (lib/rooms/bsp.ts): binary space partitioning, chambers joined by corridors in a rock mass.
//   width, height  the canvas (cells) the tree splits; floorShare (the accept band) is floor cells over its area
//   minLeaf        a leaf splits while it is at least twice this along an axis, up to maxDepth
//   ratio          where a split cuts the longer axis; stopChance: a leaf stops early at depth 1..stopBelow-1
//   fill, inset    a chamber spans `fill` (rolled per axis) of its leaf inside the inset from the leaf edge (the bottom inset is
//                  never under 3 - inset.min, so two chambers stacked across a split keep the 3-row rock rule)
//   minChamber     the smallest chamber (cells)
//   corridorWidth  corridor floor width; chamfer: corner cut at 45 degrees on chambers and corridor turns (0 none)
//   extraLoops     corridors added between non-sibling chambers, times the leaf count
//   gallery        a leaf whose aspect exceeds `aspect` is a `width`-wide burial corridor with 1-cell niches
//                  (`alcove`) every `niche` cells along both long walls
//   arena          the smallest subtree that holds `min` (plus insets) merges into one room, role `arena`, of
//                  at least `cells` floor; `mask` (rows of `legend` characters, spaces rock) replaces the rectangle
//   vaultCells     a dead-end chamber (one corridor) of at least this many cells is a `vault`, else an `alcove`
//   margin         rock kept round the floor's bounds after the crop (3 rows above at least: cap, face start, end)
type BspArena = { min: { w: number; h: number }; cells: number; mask?: string[]; legend?: Record<string, string> };
interface BspKnobs {
  width: Span;
  height: Span;
  minLeaf: { w: number; h: number };
  ratio: Span;
  maxDepth: number;
  stopChance: number;
  stopBelow: number;
  fill: Span;
  inset: Span;
  minChamber: { w: number; h: number };
  corridorWidth: number;
  chamfer: Span;
  extraLoops: number;
  gallery: { aspect: number; width: number; niche: Span } | null;
  arena: BspArena | null;
  floorShare: Span;
  vaultCells: number;
  margin: number;
  rockDepth: number;
}

// v1's haunted church nave (.dev/seed-map-generator/lib/config/haunted.mjs NAVE): the nave up from the south, the
// crossing between the transept arms, the apse at the north end, corners cut at 45 degrees.
const NAVE = [
  '         aaaaa         ',
  '        aaaaaaa        ',
  '       aaaaaaaaa       ',
  '       aaaaaaaaa       ',
  '      aaaaaaaaaaa      ',
  '  wwwwwccccccccceeeee  ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  '  wwwwwccccccccceeeee  ',
  '   wwwwccccccccceeee   ',
  '      nnnnnnnnnnn      ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
];

// The crypt / church-underground row: the defaults every BSP_ROWS row and a root's `planParams` override.
const BSP: BspKnobs = {
  width: { min: 38, max: 46 },
  height: { min: 30, max: 36 },
  minLeaf: { w: 10, h: 8 },
  ratio: { min: 0.38, max: 0.62 },
  maxDepth: 5,
  stopChance: 0.15,
  stopBelow: 3,
  fill: { min: 0.55, max: 0.9 },
  inset: { min: 1, max: 2 },
  minChamber: { w: 4, h: 3 },
  corridorWidth: 2,
  chamfer: { min: 1, max: 2 },
  extraLoops: 0.15,
  gallery: { aspect: 2.2, width: 3, niche: { min: 2, max: 3 } },
  arena: null,
  floorShare: { min: 0.28, max: 0.45 },
  vaultCells: 30,
  margin: 2,
  rockDepth: 1,
};

// The first row whose `id` pattern matches the root id overrides BSP (a row without `id` matches every root).
const BSP_ROWS: { id?: RegExp; knobs: Partial<BspKnobs> }[] = [
  // The haunted church: v1's nave mask as the arena, on a canvas wide enough to hold it (v1's church was 61x42).
  {
    id: /haunted-church$/,
    knobs: {
      width: { min: 48, max: 56 }, height: { min: 38, max: 44 }, minLeaf: { w: 12, h: 10 },
      arena: { min: { w: 23, h: 18 }, cells: 200, mask: NAVE, legend: { n: 'nave', c: 'crossing', w: 'west-arm', e: 'east-arm', a: 'apse' } },
      floorShare: { min: 0.25, max: 0.45 },
    },
  },
  { id: /catacomb/, knobs: { width: { min: 44, max: 52 }, height: { min: 36, max: 44 }, floorShare: { min: 0.25, max: 0.42 } } },
  {
    id: /arena|boss-lair/,
    knobs: {
      width: { min: 40, max: 50 }, height: { min: 32, max: 40 }, minLeaf: { w: 11, h: 9 }, corridorWidth: 3, chamfer: { min: 0, max: 0 }, extraLoops: 0.2, gallery: null,
      arena: { min: { w: 18, h: 12 }, cells: 200 }, floorShare: { min: 0.28, max: 0.5 },
    },
  },
  { id: /crypt|ossuary|church/, knobs: {} },
  // Bunkers, labs, the power-plant galleries, the facility hall.
  {
    knobs: {
      width: { min: 36, max: 44 }, height: { min: 28, max: 36 }, minLeaf: { w: 11, h: 9 }, corridorWidth: 3, chamfer: { min: 0, max: 0 }, extraLoops: 0.2, gallery: null,
      floorShare: { min: 0.3, max: 0.48 },
    },
  },
];

// The `cave` builder (lib/rooms/cave.ts): cellular automata, the most organic maps.
//   width, height    the canvas (cells); floorShare (the accept band) is floor + liquid cells over its area
//   border           rock forced round the canvas: `side` cells on the west, east and south, `top` on the north
//                    (3: a cap row over the two face rows, so the top chambers can hold north-wall slots)
//   fill             the seed: a cell starts as rock when hashAt(...) < fill
//   early, late      iterations: `early` with ROCK if N1 >= 5 or N2 <= 2 (the N2 term plants pillars in open
//                    areas), then `late` with ROCK if N1 >= 5 (smooths the walls); N1/N2 = rock in the 3x3 / 5x5
//   minRegion        floor regions under this are filled; the rest are joined to the largest by a biased drunk
//                    walk (`joinBias` of the steps toward it, a `joinWidth` brush): the joins are `tunnel` cells
//   speck            rock components under this many cells turn to floor
//   minPillar        a free-standing rock pillar grows to at least this bounding box (mass art)
//   minChoke         a floor passage narrower than this widens by a cell, into rock `chokeRock`+ thick if it can
//   chamberClearance a floor cell this far (8-way) from rock is a chamber core; a core grown by clearance - 1
//                    cells is a `chamber` when it holds chamberRegion+ floor; the largest needs chamberCells+
//   alcoveCells      a floor pocket outside the chambers, off at most one chamber and no join, of min..max cells
//                    is an `alcove` (a smaller one off a chamber is part of it); the rest is `tunnel`
//   water            by root role: a river channel (width, fords left as floor, wander = sway as a share of the
//                    width) or a lake (`share` of the largest chamber's height from the bottom, `shore` cells of
//                    floor kept between it and the rock)
type Span2 = { w: number; h: number };
type CaveWater = { kind: 'river'; width: Span; fords: number; wander: number } | { kind: 'lake'; share: number; shore: number };
interface CaveKnobs {
  width: Span;
  height: Span;
  border: { side: number; top: number };
  fill: number;
  early: number;
  late: number;
  minRegion: number;
  joinWidth: number;
  joinBias: number;
  speck: number;
  minPillar: Span2;
  minChoke: number;
  chokeRock: number;
  chamberClearance: number;
  chamberRegion: number;
  chamberCells: number;
  alcoveCells: Span;
  water: CaveWater | null;
  floorShare: Span;
  rockDepth: number;
}

const CAVE: CaveKnobs = {
  width: { min: 44, max: 56 },
  height: { min: 34, max: 44 },
  border: { side: 2, top: 3 },
  fill: 0.47,
  early: 4,
  late: 3,
  minRegion: 40,
  joinWidth: 2,
  joinBias: 0.7,
  speck: 4,
  minPillar: { w: 2, h: 3 },
  minChoke: 2,
  chokeRock: 4,
  chamberClearance: 3,
  chamberRegion: 60,
  chamberCells: 120,
  alcoveCells: { min: 6, max: 30 },
  water: null,
  floorShare: { min: 0.36, max: 0.55 },
  rockDepth: 1,
};

// The first row whose `id` pattern matches the root id overrides CAVE (a row without `id` matches every root); a
// root's `planParams` override both (e.g. `{ fill: 0.5 }`).
const CAVE_ROWS: { id?: RegExp; knobs: Partial<CaveKnobs> }[] = [
  { id: /river$/, knobs: { width: { min: 52, max: 60 }, height: { min: 36, max: 44 }, water: { kind: 'river', width: { min: 2, max: 3 }, fords: 2, wander: 3 } } },
  { id: /(lake|cenote)$/, knobs: { width: { min: 52, max: 60 }, height: { min: 36, max: 44 }, water: { kind: 'lake', share: 0.4, shore: 2 } } },
];

// The `mine` builder (lib/rooms/mine.ts, lib/rooms/mine-dig.ts): an agent-based tunneler in a rock mass.
//   width, height   the canvas (cells; all rock to start); floorShare (the accept band) is floor + liquid over it
//   margin          rock kept clear at the sides, top (3: cap, face start, face end) and bottom
//   minStraight     steps an agent runs before it may turn (turnChance per step after); turnRoom: free cells it
//                   needs ahead in the new direction (it never turns toward a nearer margin)
//   branchChance    per step, a child agent off at a right angle (`drift` wide, branchLife of the parent's life),
//                   at most maxBranches per map
//   stopeChance     per step after stopeAfter steps, a stope (stope w x h) off the drift's side down a crosscut
//                   (2 cells across, 3 down or up so the rock rule holds); `cavern`: the first stope is this big
//                   (the motherlode's crystal cavern) and the plan fails without it
//   joinChance      an agent that meets floor (not its own last 4 steps) within `look` cells joins it (a loop,
//                   then it dies), else it turns or dies 3 cells short (the rock rule)
//   life            steps per agent; dead-end tips (the last `tip` steps) are `alcove`s
//   drift, main     drift width; the first agent's width (the main haulage way on galleries / workings), or null
//   restarts        dead agents restarted from a drift cell while floor is under floorShare.min, at most this many
//   railMin         a straight run of the main way at least this many steps carries rails (mine-rail decor)
//   flood           the lowest `share` of the drift cells (by y) of every 3-wide drift fill with LIQUID (role
//                   `channel`), a 1-cell dry ledge left along the left-hand side; null = dry
//   bevel           cells filled at 45 degrees in a turn's inner corner (v1 networks bevel) when the walls roll one
//                   of bevelShapes
type MineKnobs = {
  width: Span;
  height: Span;
  margin: { side: number; top: number; bottom: number };
  minStraight: number;
  turnChance: number;
  turnRoom: number;
  branchChance: number;
  maxBranches: number;
  branchLife: number;
  stopeChance: number;
  stopeAfter: number;
  stope: Span2Range;
  cavern: Span2Range | null;
  joinChance: number;
  look: number;
  life: Span;
  tip: number;
  drift: number;
  main: number | null;
  restarts: number;
  railMin: number;
  flood: { share: number } | null;
  bevel: number;
  bevelShapes: string[];
  floorShare: Span;
  rockDepth: number;
};
type Span2Range = { w: Span; h: Span };

const MINE: MineKnobs = {
  width: { min: 44, max: 56 },
  height: { min: 36, max: 46 },
  margin: { side: 2, top: 3, bottom: 2 },
  minStraight: 5,
  turnChance: 0.12,
  turnRoom: 5,
  branchChance: 0.06,
  maxBranches: 6,
  branchLife: 0.6,
  stopeChance: 0.04,
  stopeAfter: 8,
  stope: { w: { min: 5, max: 8 }, h: { min: 4, max: 6 } },
  cavern: null,
  joinChance: 0.35,
  look: 3,
  life: { min: 30, max: 60 },
  tip: 3,
  drift: 2,
  main: null,
  restarts: 40,
  railMin: 8,
  flood: null,
  bevel: 1,
  bevelShapes: ['rough-damaged', 'rocky-low-poly'],
  floorShare: { min: 0.18, max: 0.28 },
  rockDepth: 1,
};

// The first row whose `id` pattern matches the root id overrides MINE; a root's `planParams` override both.
// Adits (and the log cabin's cellar tunnel) are one short agent; raises and shafts a smaller canvas still.
const ADIT: Partial<MineKnobs> = { life: { min: 14, max: 22 }, stopeChance: 0.1, branchChance: 0, turnRoom: 3, minStraight: 4, floorShare: { min: 0.15, max: 0.3 } };
const MINE_ROWS: { id?: RegExp; knobs: Partial<MineKnobs> }[] = [
  { id: /-(galleries|workings)$/, knobs: { main: 3 } },
  { id: /-flooded$/, knobs: { drift: 3, main: 3, flood: { share: 0.3 } } },
  { id: /-motherlode$/, knobs: { cavern: { w: { min: 14, max: 18 }, h: { min: 10, max: 14 } } } },
  { id: /-(adit|tunnel)$/, knobs: { ...ADIT, width: { min: 16, max: 20 }, height: { min: 16, max: 20 } } },
  { id: /-(raise|shaft)$/, knobs: { ...ADIT, width: { min: 12, max: 16 }, height: { min: 14, max: 18 } } },
];

// Wall shapes (lib/rooms/skin.ts): a mass plan's walls drawn in a shaped re-draw of the material sheet, rolled
// per zone from the room's `walls.shapes` weights. `variantChance`: the chance a plain run cell takes one of its
// interchangeable variants (v1 CONFIG.interiorMaterials.shapes.variantChance). `ring`: whether ring plans (box
// rooms; never a building's) roll a shape too, as v1 box rooms did; off until a ring phase wants it.
const WALL_SHAPES = { variantChance: 0.67, ring: false };

// Link placement (lib/rooms/links.ts, phase 8 of the indoor v2 plan).
//   south      link ids that leave a ring plan through a cut in its south wall (v1's openPerimeterPassage) rather
//              than a north-wall slot: a doorway deeper in, and the hallway out through a south wall
//              (doors.yaml hallway_north faces north, into the room). Never the way back (the plan's first slot).
//   floorGap   Chebyshev cells a re-placed floor link keeps from every other link's cell and approach cells
//   approach   the cells in front of a floor link (a stair's run) kept open; the arrival is the farthest one
//   opening    the hallway pieces stamped into a wall gap, on the zone's `-ext` sheet (indoor-rooms-<material>-ext):
//              `north` in a one-row gap, `north` + tallTop / tallFoot in a two-row one, `south` in a south cut
//   overworld  an overworld link with no building door: on open ground, this many tiles from every other one
const LINK_PLACE = {
  south: ['doorway', 'hallway_north'] as readonly string[],
  floorGap: 2,
  approach: 2,
  opening: { north: 'floor_plain_b_opening_corridor', south: 'floor_plain_b_opening_south_fade', tallTop: '_tall_top', tallFoot: '_tall_foot' },
  overworld: { spacing: 6 },
};

export { ADJACENT, BOX, BOX_LIMITS, BSP, BSP_ROWS, CAVE, CAVE_ROWS, DIVISION, DIVISION_STAND_IN, FALLBACK_FLOOR, LINK_PLACE, MINE, MINE_ROWS, NETWORK, NETWORK_BUILD, NETWORK_STAND_IN, PLAN, PLAN_HINTS, RING, STAND_IN, STOREYS, WALL_SHAPES, buildingClass, zoneRole };
export type { BspArena, BspKnobs, BuildingClass, CaveKnobs, CaveWater, Count, DivisionKnobs, MineKnobs, NetworkKnobs, Span };
