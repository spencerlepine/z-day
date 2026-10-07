// `CONFIG.rooms` — the overworld chunks, one map each.

import { Material } from '../tiles.mjs';
import { AreaType, ContainerSite, ContainerType, Region } from '../vocabulary.mjs';

/** Structure floors of the industrial chunks (`rooms[].floors`): metal-grate decking, concrete lots, gravel. */
const INDUSTRIAL_FLOORS = { materials: [Material.METAL_GRATE, Material.CONCRETE_FLOOR, Material.GRAVEL], weights: [0.3, 0.4, 0.3] };
/** The industrial chunks' walls (`rooms[].walls`): poured concrete, heavily damaged. */
const INDUSTRIAL_WALLS = { materials: { concrete: 1 }, damage: 'heavy', overgrown: 0.05 };
/**
 * The scientist's mark in blood, the plot's first clue that someone is still out here (`rooms[].interiorLore`,
 * the pins `resolveLorePins` places in a chunk's first building interior): on a partition, else a free
 * mass wall, else the north wall — wherever that interior's layout rolled a wall for it.
 */
const SCIENTIST_MARK = [{ decor: 'blood_symbol', on: ['partition', 'mass', 'north'] }];
/** The industrial chunks' building interiors (`rooms[].interiorWalls`, see `CONFIG.interiorMaterials`). */
const INDUSTRIAL_INTERIORS = { concrete: 0.45, cinderblock: 0.4, steel: 0.15 };
/** Burnt ground where the army shelled its checkpoints (`rooms[].patches`): the chunks with the military props. */
const SHELLED_PATCHES = [{ material: Material.ASH, frequency: 0.08, threshold: 0.36, noiseOffset: 2500 }];
/** The army's ammo and supply crate stacks, left where it held the shelled chunks (`rooms[].containerTypes`). */
const MILITARY_CONTAINERS = Object.fromEntries(
  [ContainerSite.PEN, ContainerSite.COMPOUND, ContainerSite.BUILDING_SIDE, ContainerSite.BUILDING_SOUTH, ContainerSite.TRAIL, ContainerSite.OPEN]
    .map((site) => [site, { [ContainerType.AMMO_CRATE_STACK]: 0.25, [ContainerType.SUPPLY_CRATE_STACK]: 0.3 }]),
);

// The overworld chunks, one map each. Index order IS the map id (`001_overworld` is index 0), and
// `bosses` / `cutscenes` below are keyed by that index — reorder this list and move them with it.
// `region` places the chunk on the world map (see `world` below) and decides which species grow in
// it; `area` (an `AreaType`) decides what the chunk IS — its border, ground, objects, structures and
// containers, all read from `areaTypes[area]` below. `border` (a `BorderKind`) overrides both the
// profile's and `border.default` for that chunk. `floors` (`{ materials, weights }`, as in
// `regionGround`) overrides the region's structure-floor roll for that chunk alone; `patches` (as in
// `groundOverlay.patches`) are noise blobs put ahead of the region's and the area type's own;
// `plateaus` keys over the area type's `plateaus.areas` entry (its count, its plateaus' `ground`).
// `walls` (as in `areaTypes[area].structures.walls`) overrides the area type's wall materials.
// `art` (as in `areaTypes[area].structures.art`) overrides the area type's building art.
// `interiorKinds` (sheet -> house kind) sends that sheet's doors in this chunk into that interior kind.
// `maxInteriors` overrides `CONFIG.interiors.maxPerMap`: how many of its building doors open.
// `buildings` (as in `areaTypes[area].structures.buildings`, `{ min, max }`) overrides its building count.
// `containerTypes` (per `ContainerSite`, weights per `ContainerType`) adds to that site's `types` there.
// `rail: true` runs a railway across the chunk (`CONFIG.rail`, lib/rail.mjs).
// `landmarks` (sheet names) are placed first, one each, before `art` rolls the rest (`placeBuildings`): a one-off building.
// A landmark may be `{ sheet, models }`, its own model weights over the sheet's (the mines' headframe, its magazine).
// `lots` (as in `areaTypes[area].structures.lots`): `'street'`, or a list of sheets — those sheets (`'street'`: every
// sheet `art` rolls) stand on a street lot, their south front facing a path or way in (`streetSpots`).
// `yardWalls` (as in `buildings.yardWalls` entries) is the wall of every compound holding a sheet building there.
export const rooms = [
  // The start: a forest with a cabin and a pen, its groves the first thing the player walks round.
  { name: 'Outskirts West', difficulty: 'nightmare', region: Region.FOREST, area: AreaType.FOREST },
  // Shelled: war-torn concrete blocks and ruins (`CONFIG.buildings.sheets`), set per room (Southern Fields shares FIELD).
  { name: 'Outskirts East', difficulty: 'moderate', region: Region.FOREST, area: AreaType.FIELD, patches: SHELLED_PATCHES, containerTypes: MILITARY_CONTAINERS, rail: true,
    art: { 'buildings-concrete': 1, 'buildings-bunkers': 0.5, 'buildings-blast-bunkers': 0.5, 'buildings-quonsets': 0.7, 'buildings-barracks': 0.5, 'buildings-radio': 0.4, 'buildings-motorpools': 0.5, 'buildings-guardshacks': 0.5, 'buildings-vents': 0.3 },
    plateaus: { count: { min: 2, max: 2 }, ground: [Material.ROCK, Material.ASH] } },
  // The industrial chunks floor some yards in metal grate (catwalk decking over drains) besides concrete.
  { name: 'Industrial Zone', difficulty: 'dangerous', region: Region.DOWNTOWN, area: AreaType.TOWN, floors: INDUSTRIAL_FLOORS, walls: INDUSTRIAL_WALLS, interiorWalls: INDUSTRIAL_INTERIORS,
    art: { 'buildings-warehouses': 3, 'buildings-autoshops': 1.5, 'building-and-door': 0.5, 'buildings-pumphouses': 0.5 },
    lots: ['buildings-autoshops'],
    plateaus: { ground: [Material.GRAVEL] } },
  // The forest between the start and the swamp: one trail through it, north to south.
  { name: 'Pinewood Trail', difficulty: 'moderate', region: Region.FOREST, area: AreaType.FOREST_PATH },
  // A desert town, walled (the DESERT profile's border) — nothing grows on sand — and the one chunk
  // that keeps the wall-ring pipeline exercised and verified.
  // Main-street storefronts (`CONFIG.buildings.sheets['buildings-shops']`), a small share of the grey template.
  { name: 'Town Center', difficulty: 'dangerous', region: Region.DOWNTOWN, area: AreaType.DESERT,
    art: { 'buildings-shops': 3, 'building-and-door': 0.5, 'buildings-gunshops': 2, 'buildings-diners': 0.6, 'buildings-police': 1, 'buildings-firestations': 0.5, 'buildings-clinics': 0.5, 'buildings-kiosks': 0.3, 'buildings-gas-canopies': 0.5, 'buildings-motels': 0.5 },
    // Storefronts along the streets; a compound round one of its buildings is the desert town's sandstone.
    lots: 'street', yardWalls: { materials: { sandstone: 3, concrete: 1 }, damage: 'heavy' } },
  { name: 'Factory Grounds', difficulty: 'hostile', region: Region.DOWNTOWN, area: AreaType.TOWN, floors: INDUSTRIAL_FLOORS, walls: INDUSTRIAL_WALLS, interiorWalls: INDUSTRIAL_INTERIORS, patches: SHELLED_PATCHES, containerTypes: MILITARY_CONTAINERS,
    art: { 'buildings-concrete': 2, 'building-and-door': 1, 'buildings-bunkers': 1, 'buildings-warehouses': 2, 'buildings-blast-bunkers': 0.5, 'buildings-quonsets': 0.5, 'buildings-pumphouses': 0.5, 'buildings-motorpools': 0.3, 'buildings-guardshacks': 0.5 },
    plateaus: { count: { min: 2, max: 2 }, ground: [Material.ASH, Material.DIRT] } },
  // The swamp's plateaus are mud (bog) and dead grass. Red barns and greenhouses (`CONFIG.buildings.sheets`), never
  // the grey template; set here, not on AreaType.FIELD, which Outskirts East (shelled, military) shares. One more
  // building than FIELD's 0-1, for the greenhouse.
  { name: 'Southern Fields', difficulty: 'safe', region: Region.SWAMP, area: AreaType.FIELD,
    art: { 'buildings-barns': 2, 'buildings-greenhouses': 1, 'buildings-homes': 1, 'buildings-boathouses': 0.6, 'buildings-pumphouses': 0.3 }, buildings: { min: 0, max: 2 },
    // A box / L home stands in for the farmhouse (no farmhouse sheet yet): its door leads into one.
    interiorKinds: { 'buildings-homes': 'farmhouse' },
    // Ploughed fields round the farms: east-west crop rows, mostly gone to dead stalks, now and then still growing.
    patches: [
      { material: Material.CROP_ROWS_DEAD, frequency: 0.06, threshold: 0.3, noiseOffset: 3500 },
      { material: Material.CROP_ROWS, frequency: 0.06, threshold: 0.26, noiseOffset: 3100 },
    ],
    plateaus: { count: { min: 1, max: 1 }, ground: [Material.BOG] } },
  // Its lawns gone to seed: a dead-grass plateau and an overgrown one. Suburban homes
  // (`CONFIG.buildings.sheets`), never the grey template.
  { name: 'Residential South', difficulty: 'moderate', region: Region.FOREST, area: AreaType.TOWN, interiorLore: SCIENTIST_MARK,
    art: { 'buildings-homes': 1, 'buildings-homes-2': 1, 'buildings-garages': 0.5, 'buildings-sheds': 0.5, 'buildings-trailers': 0.4, 'buildings-shanties': 0.2, 'buildings-churches': 0.3 },
    // Homes on the street; sheds and shanties wherever they fit.
    lots: ['buildings-homes', 'buildings-homes-2', 'buildings-garages', 'buildings-trailers', 'buildings-churches'],
    plateaus: { count: { min: 2, max: 2 }, ground: [Material.DEAD_GRASS, Material.GRASS], overgrownChance: 1 } },
  // The far north under the Ridge Mountains, the last chunk on the way from the start: snowed over.
  { name: 'Warehouse District', difficulty: 'dangerous', region: Region.DOWNTOWN, area: AreaType.TOWN, interiorWalls: INDUSTRIAL_INTERIORS, patches: [{ material: Material.SNOW, frequency: 0.04, threshold: 0.6, noiseOffset: 2900 }],
    art: { 'buildings-warehouses': 4, 'buildings-autoshops': 0.5, 'building-and-door': 1 },
    lots: ['buildings-autoshops'],
    plateaus: { count: { min: 1, max: 2 }, ground: [Material.SNOW] } },
  // Shelled ruins along the river: its own building count (RIVER has none) and the concrete sheet.
  { name: 'The Dead Zone', difficulty: 'nightmare', region: Region.SWAMP, area: AreaType.RIVER, patches: SHELLED_PATCHES, containerTypes: MILITARY_CONTAINERS,
    buildings: { min: 1, max: 3 }, art: { 'buildings-concrete': 1, 'buildings-bunkers': 0.5, 'buildings-boathouses': 0.4, 'buildings-blast-bunkers': 0.5, 'buildings-quonsets': 0.7, 'buildings-barracks': 0.5, 'buildings-radio': 0.4, 'buildings-motorpools': 0.5, 'buildings-guardshacks': 0.5, 'buildings-vents': 0.3 },
    // The plot's endgame: the military chunk the secret lab lies under. Its surface head-house, always tried first.
    landmarks: ['buildings-lab'] },
  // The military base, the last stop before the lab: the swamp-side army post the Dead Zone's checkpoints fell
  // back on. Appended last so every chunk before it keeps its index (`bosses`, `cutscenes`, `bunkers`). The
  // `military-base` district walls its core (`CONFIG.districts`); more of the army's buildings stand round it on
  // shelled concrete and gravel, and the military prop families (`CONFIG.props`) list it with the checkpoints.
  { name: 'Fort Ridgeway', difficulty: 'nightmare', region: Region.SWAMP, area: AreaType.FIELD, containerTypes: MILITARY_CONTAINERS,
    patches: [
      ...SHELLED_PATCHES,
      { material: Material.CONCRETE_FLOOR, frequency: 0.05, threshold: 0.34, noiseOffset: 5500 },
      { material: Material.GRAVEL, frequency: 0.07, threshold: 0.28, noiseOffset: 5900 },
    ],
    floors: { materials: [Material.CONCRETE_FLOOR, Material.GRAVEL], weights: [0.6, 0.4] },
    buildings: { min: 2, max: 4 }, art: { 'buildings-quonsets': 1, 'buildings-barracks': 1, 'buildings-motorpools': 0.7, 'buildings-bunkers': 0.7, 'buildings-blast-bunkers': 0.5, 'buildings-radio': 0.4, 'buildings-guardshacks': 0.6, 'buildings-concrete': 0.5 },
    plateaus: { count: { min: 1, max: 1 }, ground: [Material.GRAVEL, Material.ASH] } },
  // The graveyard: Residential South's planted border and trees (`AreaType.GRAVEYARD` copies TOWN's) round a near-empty
  // yard with gravel paths, the one haunted gothic church (`landmarks`; `buildings` min 1 because the area type has none)
  // and a few headstones and graves (`CONFIG.props`, rural.mjs). Appended last so every chunk before it keeps its index
  // (`bosses`, `cutscenes`, `bunkers`). TODO(graveyard): flesh out the yard.
  { name: 'Haunted Graveyard', difficulty: 'dangerous', region: Region.FOREST, area: AreaType.GRAVEYARD,
    buildings: { min: 1, max: 1 }, landmarks: ['buildings-haunted-church'] },
  // The mines (`.dev/features/MINES-DESIGN.md`, Vesper Silver Mine No. 2): `AreaType.MINES`' cliffed plateaus, worked
  // ground and a railway; the headframe (its cage straight down to L3) and the powder magazine (into L1) are `landmarks`
  // (one model each), the office row rolled after them (`CONFIG.buildings.sheets['buildings-mines']`); the portals, shaft
  // collar and ground hatch into the levels are `CONFIG.bunkers` 12, the levels `CONFIG.networks` (config/mines.mjs),
  // the yard props `CONFIG.props` (props/mines.mjs). Appended last so every chunk before it keeps its index.
  { name: 'Vesper Mine', difficulty: 'hostile', region: Region.FOREST, area: AreaType.MINES, rail: true, maxInteriors: 8,
    landmarks: [
      { sheet: 'buildings-mines', models: { 'mines-headframe-timber': 2, 'mines-headframe-steel': 1 } },
      { sheet: 'buildings-mines', models: { 'mines-powder-magazine': 1 } },
    ] },
];
