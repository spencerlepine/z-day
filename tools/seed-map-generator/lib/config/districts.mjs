// `CONFIG.districts` and the district dressing: mounted weapons, world effects, decor, connections.

import { Material } from '../tiles.mjs';
import { AreaType, ContainerType, Footing, WorldEffect } from '../vocabulary.mjs';

// Districts (`lib/districts.mjs`): a planned block inside an existing chunk, laid before its compounds and
// buildings, which fill in round it. Per district: `rooms` (chunk names) that host one; `size` (`w` / `h`
// ranges, shrunk 2 at a time to the minimum where none fits); `place` ('edge': nearest the playable edge, 'far':
// farthest from the chunk's ways in, else anywhere); `walls` (as in `areaTypes[area].structures.walls`, null for an open block): a wall compound on the
// rectangle in that material, its `gates` on those sides ('W' / 'E' of a `rows` block: where its lanes run
// out; any other side: one gate at a random spot), `yard: 'grass'` keeping its courtyard unfloored; `lane`
// (`{ material, width }`, or none): the road the buildings face; `layout` — 'rows' (rows of buildings facing
// S onto a lane below each, `back` ones as N-facing facades across it, at most `rows.max` rows) or 'cluster'
// (the `anchor` across the back of the yard, its lane up from the first gate, the rest anywhere in it);
// `spacing`, the free tiles round each building (`buildings.spacing` where absent);
// `buildings` (`{ sheet, count }`, placed in order; `gate`: beside a gate first, by its `anchor: 'opening'`;
// `interiorKind`: its door leads into that house kind instead of the sheet's);
// `pens` (fence pens in the yard); `interiors`, added to the room's `maxInteriors` for its doors.
// `fence` (`{ floor }`, instead of `walls`): a chain-link ring (the pens' `metal_fence_*`) on the rectangle,
// open at its `gates`, the footprint floored in `floor`, and the yard left free for its props (`district` families);
// `floor: null` leaves its ground unfloored; `style` rings it in that `fences` sheet style's pieces instead, `gate` (prop
// weights) an arch over each S gate, `walk` (`{ material, width }`) a path round the outside of it.
// `gateWidth` (else the lane's width, else 3) is how wide each gate is. A `buildings` entry's `models` are its own model weights.
// `containerTypes` (weights per `ContainerType`) weigh in over the `COMPOUND` site's for the crates inside its wall.
export const districts = {
  // A walled farmstead: the barn across the back (its silo / shed / outhouse companions), a greenhouse, a
  // farmhouse (Southern Fields' `interiorKinds`), pens, and the dirt farm track in from the field gate.
  farmstead: {
    rooms: ['Southern Fields'],
    size: { w: { min: 18, max: 24 }, h: { min: 16, max: 20 } },
    place: 'any',
    spacing: 1,
    walls: { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.35 },
    gates: ['S', 'E'],
    yard: 'grass',
    lane: { material: Material.DIRT_ROAD, width: 2 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-barns', count: { min: 1, max: 1 }, anchor: true },
      { sheet: 'buildings-greenhouses', count: { min: 1, max: 1 } },
      { sheet: 'buildings-homes', count: { min: 0, max: 1 } },
      { sheet: 'buildings-silos', count: { min: 0, max: 1 } },
      { sheet: 'buildings-sheds', count: { min: 0, max: 1 } },
    ],
    pens: { min: 1, max: 2 },
    interiors: 2,
  },
  // A trailer park on the edge of town: two rows of single-wides facing a gravel lane each, the lanes out
  // through gates in a hedge (now and then cinder) lot wall, sheds and a shanty in the gaps.
  'trailer-park': {
    rooms: ['Residential South'],
    size: { w: { min: 24, max: 30 }, h: { min: 13, max: 21 } },
    place: 'edge',
    spacing: 1,
    walls: { materials: { hedge: 2, concrete: 1 }, damage: 'partial', overgrown: 0.25 },
    gates: ['W', 'E'],
    yard: 'grass',
    lane: { material: Material.GRAVEL, width: 2 },
    layout: 'rows',
    rows: { max: 2 },
    buildings: [
      { sheet: 'buildings-trailers', count: { min: 4, max: 6 } },
      { sheet: 'buildings-sheds', count: { min: 1, max: 2 } },
      { sheet: 'buildings-shanties', count: { min: 0, max: 1 } },
    ],
    interiors: 4,
  },
  // The churchyard at the edge of town: the church across the back, a gravel path up to it from the gate, family
  // mausoleums round it, inside a fieldstone wall (no wrought-iron wall sheet). Headstones are props
  // (`CONFIG.props` families `gravestone-churchyard` / `gravestone-row`), open graves and grave mounds too (`grave-churchyard`).
  cemetery: {
    rooms: ['Residential South'],
    size: { w: { min: 16, max: 20 }, h: { min: 18, max: 20 } },
    place: 'edge',
    spacing: 1,
    walls: { materials: { stone: 3, brick: 1 }, damage: 'partial', overgrown: 0.4 },
    gates: ['S'],
    yard: 'grass',
    lane: { material: Material.GRAVEL_PATH, width: 2 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-churches', count: { min: 1, max: 1 }, anchor: true },
      { sheet: 'buildings-mausoleums', count: { min: 2, max: 4 } },
    ],
    interiors: 2,
  },
  // A walled base in the checkpoint chunks: a concrete-walled compound, a guard shack inside its one gate, and
  // rows of the motor pool, barracks, Quonsets, the radio shack and bunkers facing the floored yard. The Dead
  // Zone's river leaves it no room on most seeds (the lab's head-house stands there alone).
  'military-base': {
    rooms: ['Outskirts East', 'The Dead Zone'],
    size: { w: { min: 22, max: 30 }, h: { min: 16, max: 26 } },
    place: 'any',
    spacing: 1,
    walls: { materials: { concrete: 1 }, damage: 'heavy', overgrown: 0.1 },
    gates: ['S'],
    layout: 'rows',
    rows: { max: 2 },
    buildings: [
      { sheet: 'buildings-guardshacks', count: { min: 1, max: 1 }, gate: true },
      { sheet: 'buildings-motorpools', count: { min: 1, max: 1 } },
      { sheet: 'buildings-barracks', count: { min: 1, max: 2 } },
      { sheet: 'buildings-quonsets', count: { min: 1, max: 2 } },
      { sheet: 'buildings-radio', count: { min: 1, max: 1 } },
      { sheet: 'buildings-blast-bunkers', count: { min: 0, max: 1 } },
      { sheet: 'buildings-bunkers', count: { min: 1, max: 2 } },
    ],
    interiors: 6,
  },
  // The military base proper (Fort Ridgeway): a concrete-walled post, the paved parade road through it east to
  // west out of a gate each end, and the guard shack inside its south gate. Two rows facing the road: the HQ and
  // the mess hall (barracks shells, their doors into `commandInteriors` / `messHallInteriors`), the barracks, the
  // motor pool, Quonsets, the radio shack, the armory's blast bunker and a pillbox.
  'army-post': {
    rooms: ['Fort Ridgeway'],
    size: { w: { min: 26, max: 36 }, h: { min: 18, max: 28 } },
    place: 'any',
    spacing: 1,
    walls: { materials: { concrete: 1 }, damage: 'heavy', overgrown: 0.1 },
    gates: ['W', 'E', 'S'],
    lane: { material: Material.PAVED_ROAD, width: 2 },
    layout: 'rows',
    rows: { max: 2 },
    buildings: [
      { sheet: 'buildings-guardshacks', count: { min: 1, max: 1 }, gate: true },
      { sheet: 'buildings-barracks', count: { min: 1, max: 1 }, interiorKind: 'command' },
      { sheet: 'buildings-barracks', count: { min: 1, max: 1 }, interiorKind: 'mess-hall' },
      { sheet: 'buildings-barracks', count: { min: 1, max: 2 } },
      { sheet: 'buildings-motorpools', count: { min: 1, max: 1 } },
      { sheet: 'buildings-quonsets', count: { min: 1, max: 2 } },
      { sheet: 'buildings-radio', count: { min: 1, max: 1 } },
      { sheet: 'buildings-blast-bunkers', count: { min: 1, max: 1 } },
      { sheet: 'buildings-bunkers', count: { min: 0, max: 1 } },
    ],
    interiors: 7,
  },
  // Main street: a paved road with the civic buildings and storefronts facing it from the north, and more
  // storefronts' backs across it (N-facing facades) — the town-type downtown block (Town Center is desert).
  downtown: {
    rooms: ['Warehouse District'],
    size: { w: { min: 38, max: 46 }, h: { min: 17, max: 17 } },
    place: 'any',
    spacing: 1,
    lane: { material: Material.PAVED_ROAD, width: 3 },
    layout: 'rows',
    rows: { max: 1 },
    buildings: [
      { sheet: 'buildings-police', count: { min: 1, max: 1 } },
      { sheet: 'buildings-firestations', count: { min: 1, max: 1 } },
      { sheet: 'buildings-clinics', count: { min: 1, max: 1 } },
      { sheet: 'buildings-gunshops', count: { min: 1, max: 1 } },
      { sheet: 'buildings-diners', count: { min: 1, max: 1 } },
      { sheet: 'buildings-shops', count: { min: 2, max: 3 } },
      { sheet: 'buildings-shops', count: { min: 4, max: 5 }, back: true },
    ],
    interiors: 6,
  },
  // The junkyard on the industrial edge of downtown (the plot's way out to the swamp): a chain-link yard on
  // gravel, its gate off the south walkway, the scrap shanty office across the back with the gravel drive up to
  // its door, maybe a shed. Its props are `district: 'junkyard'` families (`CONFIG.props`): aisles of crushed
  // car stacks, scrap, tires, burnt wrecks, drums, a burn barrel, oil stains; its fence-side crates run to
  // toolboxes and metal boxes (`containerTypes`).
  junkyard: {
    rooms: ['Industrial Zone'],
    size: { w: { min: 20, max: 26 }, h: { min: 14, max: 18 } },
    place: 'any',
    spacing: 1,
    fence: { floor: Material.GRAVEL },
    gates: ['S'],
    lane: { material: Material.GRAVEL, width: 2 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-shanties', count: { min: 1, max: 1 }, anchor: true },
      { sheet: 'buildings-sheds', count: { min: 0, max: 1 } },
    ],
    containerTypes: { [ContainerType.TOOLBOX]: 0.5, [ContainerType.METAL_BOX]: 0.4 },
    interiors: 1,
  },
  // Hollis Conservatory Gardens' glasshouse garden (`.dev/features/BOTANICAL-GARDEN-DESIGN.md`): a wrought-iron fence
  // (`fence.style`, the `fences` sheet's `iron-fence` pieces) on a lawn, its one S gate under the brick-piered entrance arch
  // (`fence.gate`), a gravel walk round the railings (`fence.walk`) and up from the gate to the palm house across the
  // back, the curvilinear range, the bandstand and maybe the potting shed round the lawn; a plain service gate on the E
  // side (the arch's middle tiles carry its posts' boxes, so the game's tile-flood playable mask needs a second way out).
  // Its fountain court, hedges, topiary, beds and arbors are `district: 'botanical-garden'` prop families (props/botanical.mjs).
  'botanical-garden': {
    rooms: ['Hollis Conservatory Gardens'],
    size: { w: { min: 34, max: 40 }, h: { min: 24, max: 28 } },
    place: 'any',
    spacing: 1,
    fence: {
      floor: null, style: 'iron-fence', gate: { 'garden-gate-arch': 2, 'garden-gate-arch-broken': 1 },
      walk: { material: Material.GRAVEL_PATH, width: 2 },
    },
    gates: ['S', 'E'],
    gateWidth: 2,
    yard: 'grass',
    lane: { material: Material.GRAVEL_PATH, width: 2 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-botanical', models: { 'botanical-palm-house': 1 }, count: { min: 1, max: 1 }, anchor: true },
      { sheet: 'buildings-botanical', models: { 'botanical-curved-range': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-botanical', models: { 'botanical-bandstand': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-botanical', models: { 'botanical-potting-shed': 1 }, count: { min: 0, max: 1 } },
    ],
    interiors: 3,
  },
  // Hollis Old City's avenue (`.dev/features/ABANDONED-CITY-DESIGN.md`): a 3-wide paved avenue, the walk-ups, the corner
  // shop, the bank, the office stub and maybe the parking garage facing it from the north (per-entry `models`), more
  // walk-ups, a shelled block and the garage's backs across it (N-facing facades). The buses, traffic lights and
  // streetlights line it (props/city.mjs, `PropAnchor.PATH`).
  'city-avenue': {
    rooms: ['Hollis Old City'],
    size: { w: { min: 50, max: 58 }, h: { min: 27, max: 27 } },
    place: 'any',
    spacing: 1,
    lane: { material: Material.PAVED_ROAD, width: 3 },
    layout: 'rows',
    rows: { max: 1 },
    buildings: [
      { sheet: 'buildings-city-blocks', models: { 'city-apartments': 1 }, count: { min: 2, max: 2 } },
      { sheet: 'buildings-city-blocks', models: { 'city-corner-shop': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-city-blocks', models: { 'city-bank': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-city-blocks', models: { 'city-office-stub': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-city-blocks', models: { 'city-parking-garage': 1 }, count: { min: 0, max: 1 } },
      { sheet: 'buildings-city-blocks', models: { 'city-apartments-shelled': 1, 'city-apartments': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-city-blocks', models: { 'city-apartments': 1, 'city-apartments-shelled': 1, 'city-parking-garage': 0.6, 'city-office-stub': 0.4 }, count: { min: 3, max: 4 }, back: true },
    ],
    interiors: 5,
  },
  // Hollis Food King's parking lot, where the Guard ran the ration line: a chain-link lot floored in asphalt, the
  // supermarket across the back with the paved drive up to its doors from the S gate, a W gate onto the street. Its
  // cart corrals, carts, the Guard's barricades and sandbags and the fallen sign letters are `district: 'city-market'`
  // prop families (props/city.mjs).
  'city-market': {
    rooms: ['Hollis Old City'],
    size: { w: { min: 26, max: 32 }, h: { min: 22, max: 26 } },
    place: 'any',
    spacing: 1,
    fence: { floor: Material.PAVED_ROAD },
    gates: ['S', 'W'],
    gateWidth: 3,
    lane: { material: Material.PAVED_ROAD, width: 3 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-city-grocery', count: { min: 1, max: 1 }, anchor: true },
    ],
    interiors: 1,
  },
  // WKZD's compound (`.dev/features/RADIO-BROADCAST-DESIGN.md`): a chain-link yard on gravel, its S gate where the gravel
  // road up the hill arrives (the room's `streets` carry the lane on out of it), the transmitter hall across the back
  // (anchor; its 9x13 sprite's crown rows stand against the north fence, where nothing else could go), the studio wing,
  // the generator shed and the helix house round the yard. Its guyed mast and anchors, the giant tower, the uplink dish,
  // the antennas, the cabinets and the ice bridge are `district: 'broadcast-station'` prop families (props/broadcast.mjs).
  'broadcast-station': {
    rooms: ['WKZD Radio Hill'],
    size: { w: { min: 36, max: 40 }, h: { min: 26, max: 30 } },
    place: 'far',
    spacing: 1,
    fence: { floor: Material.GRAVEL },
    gates: ['S'],
    gateWidth: 3,
    lane: { material: Material.GRAVEL, width: 3 },
    layout: 'cluster',
    buildings: [
      { sheet: 'buildings-broadcast', models: { 'broadcast-transmitter-hall': 1 }, count: { min: 1, max: 1 }, anchor: true },
      { sheet: 'buildings-broadcast', models: { 'broadcast-studio': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-broadcast', models: { 'broadcast-generator-shed': 1 }, count: { min: 1, max: 1 } },
      { sheet: 'buildings-broadcast', models: { 'broadcast-helix-house': 1 }, count: { min: 1, max: 1 } },
    ],
    containerTypes: { [ContainerType.METAL_BOX]: 0.6, [ContainerType.TOOLBOX]: 0.4 },
    interiors: 3,
  },
};

// Mounted guns (`MountedWeaponSystem` in the game), written to a map's `mountedWeapons`. Meant for
// military bases; until the generator has those, a walled compound's courtyard stands in — the
// closest thing to a fortified yard. Rare on purpose: each compound rolls `chancePerCompound`, and
// a chunk holds at most `maxPerRoom`. `types` weights each `MountedWeaponId`, rolled per gun placed:
// the common machine guns most, the heavy guns (recoilless, twin AA) least. The gun needs a clear
// (2 * `clearance` + 1)-square of open ground (its base, the gunner, room to step off) and keeps
// `keepClearRadius` from the spawn, the boss, doors and crates; trees then keep clear of it.
// `typeRules` narrows a kind: `rooms` (chunk names it may appear in; absent = any) and `clearance`
// (`{ x, y }` half-extents in tiles, for a gun bigger than the square — the tanks' hulls).
// Rolled from its own seeded stream (`seedSalt`), so turning this on or retuning it re-rolls
// nothing else on the map.
export const mountedWeapons = {
  types: {
    mounted_50cal: 3,
    mounted_minigun: 2,
    mounted_mk19: 2,
    mounted_potato_cannon: 2,
    mounted_scrap_ballista: 2,
    mounted_twin_aa: 1,
    mounted_recoilless: 1,
    mounted_cupola: 2,
    mounted_rocket_pods: 1,
    mounted_sonic_dish: 1,
    sentry_m1919: 2,
    sentry_mortar: 2,
    mounted_tank_olive_horizontal: 1,
    mounted_tank_olive_vertical: 1,
    mounted_tank_tan_horizontal: 1,
    mounted_tank_tan_vertical: 1,
    mounted_humvee_olive_horizontal: 1,
    mounted_humvee_olive_vertical: 1,
    mounted_humvee_tan_horizontal: 1,
    mounted_humvee_tan_vertical: 1,
  },
  // Kinds with a fixed cone: placed with a `facing` (the cone's centre) instead of turning full circle.
  coned: ['sentry_m1919', 'sentry_mortar'],
  // The tanks and humvees: only where the army made its stand (the static `tank-*` / `humvee-*`
  // props' rooms), and room for the hull (the tank's 4x3 / 3x4, the humvee's smaller) plus a tile to
  // step off onto all round.
  typeRules: Object.fromEntries([
    ['mounted_tank_olive_horizontal', { x: 3, y: 2 }],
    ['mounted_tank_olive_vertical', { x: 2, y: 3 }],
    ['mounted_tank_tan_horizontal', { x: 3, y: 2 }],
    ['mounted_tank_tan_vertical', { x: 2, y: 3 }],
    ['mounted_humvee_olive_horizontal', { x: 3, y: 2 }],
    ['mounted_humvee_olive_vertical', { x: 2, y: 3 }],
    ['mounted_humvee_tan_horizontal', { x: 3, y: 2 }],
    ['mounted_humvee_tan_vertical', { x: 2, y: 3 }],
  ].map(([type, clearance]) => [type, { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'], clearance }])),
  chancePerCompound: 0.06,
  maxPerRoom: 1,
  clearance: 1,
  keepClearRadius: 3,
  seedSalt: 0x50ca1,
};

// Water enemies (`EnemySystem` in the game), written to a map's sparse `placedEnemies`. A swamp zombie
// lurks in swamp water, so only a chunk whose water is skinned swamp (`regionGround[...].water`) gets
// them: one per `tilesPerEnemy` full water tiles, at most `maxPerRoom`, on a full water tile within
// `maxShoreDistance` (Chebyshev) of dry land so the player can reach it and its loot, `minSpacing`
// from one another and `keepClearRadius` from the spawn, the boss and the doors. Rolled from its own
// seeded stream (`seedSalt`), so turning this on or retuning it re-rolls nothing else on the map.
export const waterEnemies = {
  type: 'swamp-lurker-zombie',
  tilesPerEnemy: 20,
  maxPerRoom: 4,
  minSpacing: 6,
  maxShoreDistance: 2,
  keepClearRadius: 10,
  seedSalt: 0x5A9B1E,
};

// Ambient world effects (`WorldEffectSystem` in the game), written to a map's sparse `effects`
// array — walk-through, no collider, never saved. Each kind places its `types` (a `WorldEffect`,
// by `weights`) on reachable, open interior ground: never water, a structure, an `objects` or
// `ground-decor` gid, an interactable or a door's approach, and more than `keepClearRadius` past
// every `keepClear` entry's own radius. A cell qualifies when it matches one of `anchors` — a
// `footing` (the cell's `Footing`) or a `material` (its overlay is that material's full tile) —
// and its underlay is none of `avoidUnderlay`. How many: `perArea` rolls a count per chunk by its
// area type (absent = none); `perPatch` instead places one per `cellsEach` anchor cells of each
// 4-connected patch of anchors, at most `max`. `spacing` is the least Chebyshev distance between
// two of a kind; `minSpacing` between any two (2 = never touching). Rolled from its own seeded
// stream (`seedSalt`), so it re-rolls nothing else on the map. Outdoor chunks only — interiors
// have no floor any effect anchors to.
export const worldEffects = {
  seedSalt: 0xEFFEC7,
  keepClearRadius: 1,
  minSpacing: 2,
  kinds: [
    {
      // Burnt-out fires from the outbreak: town lots and roads, the desert town, a field's dirt.
      // Never the woods (a burning forest reads as a hazard) and never plain grass.
      name: 'smolder',
      types: [WorldEffect.SMOLDER_SMALL, WorldEffect.SMOLDER_TALL],
      weights: [0.7, 0.3],
      anchors: [{ footing: Footing.FULL_DIRT }, { footing: Footing.PAVED }],
      avoidUnderlay: [Material.FOREST_FLOOR],
      perArea: {
        [AreaType.TOWN]: { min: 2, max: 4 },
        [AreaType.DESERT]: { min: 2, max: 3 },
        [AreaType.FIELD]: { min: 1, max: 2 },
        [AreaType.RIVER]: { min: 0, max: 1 },
        [AreaType.CITY]: { min: 2, max: 4 },
      },
      spacing: 12,
    },
    {
      // Steam rising from drains under the industrial catwalk decking.
      // TODO-HUMAN-ADD-ART: sewer grate / manhole — once one exists as a tile or object, add it
      // here as an anchor and steam uses it with no code change.
      name: 'steam',
      types: [WorldEffect.STEAM],
      weights: [1],
      anchors: [{ material: Material.METAL_GRATE }],
      avoidUnderlay: [],
      perPatch: { cellsEach: 30, max: 3 },
      spacing: 4,
    },
  ],
};

// Layer 3 — non-collider cosmetics. Only rocks exist as V2-era art so far.
export const decor = {
  rockGid: 3205,
  density: 0.04,
  clusterChance: 0.4,
  clusterSize: { min: 2, max: 4 },
};

// The links between chunks. `doorType`, `minSeparation` and `minDoorGap` are a WALL
// chunk's doors: every door faces SOUTH — that is the only door art there is — and so needs floor
// below it, which puts all of a wall chunk's links on the ring's NORTH arc (`doorwayRingCells`). A
// forest chunk's links are openings on any side (`border.forest.opening`), with no key.
export const connections = {
  // KEYLESS, like a forest trail: a link between chunks is the way back as well as the way on, and
  // nothing places a key in the world — a keyed door here let a player in by a trail and never out.
  // A wooden door is smashed open by hand, and draws the same south-facing door art.
  // `verify-maps.mjs` asserts no link between chunks needs a key.
  doorType: 'door',
  // An extra (loop) link, on top of the spanning tree, is considered only between chunks whose
  // footprints are at most this many empty tiles apart — so loops close within a region, and a
  // second road between two regions never appears.
  maxLoopGap: 10,
  // Every pair of chunks at most this many empty tiles apart is linked too, so a region has more than one way
  // through it. Not a `place`d chunk, which keeps its one link.
  loopGap: 30,
  // Columns kept between two doors on the same arc, so a room with three links reads as three
  // gates rather than as one long hole. A PREFERENCE — relaxed when the arc is too short for it,
  // since losing a connection is worse than crowding one.
  minSeparation: 6,
  // Columns between two doors on the SAME ROW, as a hard floor. Below 3, the run pieces
  // `squareDoorwayFlanks` writes would land on a neighbouring door and bury it under solid wall.
  // Unlike `minSeparation` this is never relaxed — a dropped link is recoverable, a door silently
  // replaced by wall is not.
  minDoorGap: 3,
};
