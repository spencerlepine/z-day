// `CONFIG` — every knob that controls generation.

import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { Material } from './tiles.mjs';
import {
  AreaType, BorderKind, ContainerSite, ContainerType, EmplacementShape, Flora, Footing, InteriorFloor, ObjectRole, PropAnchor, Region, TreeSize, WorldEffect,
} from './vocabulary.mjs';

export const GAME_ROOT = resolve(import.meta.dirname, '..', '..', '..');

/**
 * The player's collider in px, `{ w, h }` — `PLAYER_STATS.hitboxW` / `hitboxH`, read from the game's
 * `PlayerConfig.ts` rather than restated, so the border can't be sealed against a box the player isn't.
 */
export function gamePlayerBox() {
  const source = readFileSync(join(GAME_ROOT, 'src', 'entities', 'actors', 'PlayerConfig.ts'), 'utf-8');
  const read = (key) => {
    const m = source.match(new RegExp(`\\b${key}:\\s*(\\d+)`));
    if (!m) throw new Error(`PlayerConfig.ts: no PLAYER_STATS.${key}`);
    return Number(m[1]);
  };
  return { w: read('hitboxW'), h: read('hitboxH') };
}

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
/**
 * THE shared house wall set (tools/interior-wall-generator): the wall materials per house zone, as
 * weights — 90s wallpapers and painted drywall in the living spaces, plain drywall and tile in the
 * kitchen and bathroom. Reused by every house-like interior (`CONFIG.houseInteriors.walls`).
 */
const HOUSE_WALL_SET = {
  living: { wallpaper: 0.3, 'wallpaper-floral': 0.3, 'wallpaper-trellis': 0.15, 'drywall-painted': 0.15, 'wood-panel': 0.1 },
  bedroom: { 'wallpaper-floral': 0.35, wallpaper: 0.25, 'wallpaper-trellis': 0.2, 'drywall-painted': 0.2 },
  kitchen: { drywall: 0.4, 'drywall-painted': 0.35, 'wallpaper-trellis': 0.25 },
  bathroom: { clinical: 0.6, 'drywall-painted': 0.4 },
  hall: { drywall: 0.5, 'drywall-painted': 0.3, wallpaper: 0.2 },
};
/**
 * THE shared house floorplans (`CONFIG.houseInteriors.floorplans`): reused by the farmhouse
 * (`CONFIG.farmhouseInteriors`).
 */
const HOUSE_FLOORPLANS = [
  // Bedroom over bathroom west of a hall pier, living room over kitchen east of it.
  {
    name: 'split', width: 14, height: 10, exitX: 10,
    piers: [{ x: 6, gap: [3, 4] }],
    partitions: [{ row: 5, from: 'west', to: 3 }, { row: 5, from: 'east', to: 9 }],
    zones: {
      bedroom: { x: 1, y: 1, w: 5, h: 4 }, bathroom: { x: 1, y: 5, w: 5, h: 4 },
      living: { x: 7, y: 1, w: 6, h: 4 }, kitchen: { x: 7, y: 5, w: 6, h: 4 },
    },
  },
  // The small one: the same bones in 12 x 9.
  {
    name: 'compact', width: 12, height: 9, exitX: 8,
    piers: [{ x: 5, gap: [4, 5] }],
    partitions: [{ row: 4, from: 'west', to: 2 }, { row: 4, from: 'east', to: 8 }],
    zones: {
      bedroom: { x: 1, y: 1, w: 4, h: 3 }, bathroom: { x: 1, y: 4, w: 4, h: 4 },
      living: { x: 6, y: 1, w: 5, h: 3 }, kitchen: { x: 6, y: 4, w: 5, h: 4 },
    },
  },
  // A hallway down the middle from the front door: bedroom + en-suite bath one side, living
  // room + kitchen the other.
  {
    name: 'hall', width: 15, height: 10, exitX: 7,
    piers: [{ x: 5, gap: [3, 4] }, { x: 9, gap: [3, 4] }],
    partitions: [{ row: 5, from: 'west', to: 2 }, { row: 5, from: 'east', to: 12 }],
    zones: {
      hall: { x: 6, y: 1, w: 3, h: 8 },
      bedroom: { x: 1, y: 1, w: 4, h: 4 }, bathroom: { x: 1, y: 5, w: 4, h: 4 },
      living: { x: 10, y: 1, w: 4, h: 4 }, kitchen: { x: 10, y: 5, w: 4, h: 4 },
    },
  },
];
/** Burnt ground where the army shelled its checkpoints (`rooms[].patches`): the chunks with the military props. */
const SHELLED_PATCHES = [{ material: Material.ASH, frequency: 0.08, threshold: 0.36, noiseOffset: 2500 }];
/** The army's ammo and supply crate stacks, left where it held the shelled chunks (`rooms[].containerTypes`). */
const MILITARY_CONTAINERS = Object.fromEntries(
  [ContainerSite.PEN, ContainerSite.COMPOUND, ContainerSite.BUILDING_SIDE, ContainerSite.BUILDING_SOUTH, ContainerSite.TRAIL, ContainerSite.OPEN]
    .map((site) => [site, { [ContainerType.AMMO_CRATE_STACK]: 0.25, [ContainerType.SUPPLY_CRATE_STACK]: 0.3 }]),
);

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — tweak these to control generation
// ─────────────────────────────────────────────────────────────────────────────
export const CONFIG = {
  outputDir: join(GAME_ROOT, 'src', 'assets', 'maps'),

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
  // `lots` (as in `areaTypes[area].structures.lots`): `'street'`, or a list of sheets — those sheets (`'street'`: every
  // sheet `art` rolls) stand on a street lot, their south front facing a path or way in (`streetSpots`).
  // `yardWalls` (as in `buildings.yardWalls` entries) is the wall of every compound holding a sheet building there.
  rooms: [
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
  ],

  // What each `AreaType` puts in a chunk. Every pass that used to read one global number reads it from
  // here instead, so a chunk's content is a data edit and nothing switches on the type:
  //
  //  - `border`: `kind` (a `BorderKind`, null for `border.default`) and `species` (the `Region` whose
  //    `border.forest.regions` lattice and edge species the band takes, null for the chunk's own).
  //  - `ground`: `desert` anchors a world desert on the chunk (`biome.deserts`); `floor` an
  //    `InteriorFloor` for the playable area's underlay; `patches` the noise blobs of
  //    `groundOverlay.patches` (null for those); `paths` how many of `paths` and of which materials.
  //  - `objects`: `inside`, per `ObjectRole`, the chance per block INSIDE the ring (the region's
  //    `flora` chance where a role is absent; a role the region does not grow never appears); `groves`,
  //    dense uncrossable groups of lattice clusters inside the ring (`lib/area-content.mjs`) — `noise`
  //    blobs of them (null: all of the playable area but the `trail`'s corridor), cut into world-aligned
  //    `split`-tile pieces (null: whole) that are each kept or dropped alone; at most `maxStranded` cells
  //    a grove may cut off (null for any), `clearance` tiles kept from the openings, `edgeChance` of
  //    single trees dressing a grove's leftover cells, groves under `minCells` dropped.
  //  - `structures`: counts (`{ min, max }`) of `compounds`, `buildings`, fence `pens` and `signs`;
  //    `storeys`, weights of a building's storey count (1 = the roof alone); `art`, weights per
  //    `buildings.sheets` sheet and `building-and-door` for the template (absent: the template only). `signs.art` weighs the
  //    sign's frame in `interactable/signs.json` (each sign's own, by a hash of its tile); a `-side`
  //    frame is the same sign turned to face east/west. `walls`: the material of its compound and perimeter
  //    walls — `materials`, weights per `outdoor-walls-<material>` sheet, one roll per wall — and its
  //    `damage` (a `wallMaterials.levels` key) and `overgrown` chances, rolled per cell (`skinWalls`).
  //    `lots` (optional, as `rooms[].lots`): street lots for its sheet buildings.
  //  - `containers`: per `ContainerSite`, a factor on its `chance` (1 where absent).
  //  - `river`: a river across the chunk with one ford (`lib/river.mjs`), or null.
  //  - `trail`: a trail from every opening to a clearing at the chunk's middle, or null.
  areaTypes: {
    [AreaType.FOREST]: {
      border: { kind: null, species: null, runs: { length: { min: 4, max: 12 }, weights: { trees: 6, boulders: 2, deadwood: 1 } } },
      ground: {
        desert: false,
        floor: InteriorFloor.FOREST_FLOOR,
        patches: [
          { material: Material.DIRT, frequency: 0.10, threshold: 0.30, noiseOffset: 300 },
          { material: Material.WATER, frequency: 0.05, threshold: 0.28, noiseOffset: 1100 },
          // Bare rock: outcrops where the ground thins over stone.
          { material: Material.ROCK, frequency: 0.07, threshold: 0.3, noiseOffset: 2100 },
        ],
        paths: { count: { min: 1, max: 2 }, material: [Material.DIRT, Material.DIRT_ROAD, Material.DIRT_PATH] },
      },
      objects: {
        inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.4, [ObjectRole.DEAD]: 0.15, [ObjectRole.SCATTER]: 0.35, [ObjectRole.GROUND_COVER]: 0.45 },
        groves: {
          noise: { frequency: 0.06, threshold: 0.46, noiseOffset: 8300 }, split: 12,
          minCells: 16, maxStranded: 24, clearance: 3, edgeChance: 0.5,
        },
      },
      structures: {
        compounds: { min: 0, max: 0 }, buildings: { min: 1, max: 2 }, storeys: { 1: 1 },
        // Log cabins (`CONFIG.buildings.sheets`), now and then a survivor's scrap shanty or a single-wide
        // trailer at the woods' edge; never the grey template.
        art: { 'buildings-cabins': 3, 'buildings-shanties': 1, 'buildings-trailers': 0.5 },
        pens: { min: 1, max: 2 },
        signs: { min: 1, max: 2, art: { 'sign-wooden': 2, 'sign-trailhead': 2, 'sign-wooden-side': 1, 'sign-trailhead-side': 1 } },
        walls: { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.35 },
      },
      containers: {},
      river: null,
      trail: null,
    },
    [AreaType.FIELD]: {
      border: { kind: null, species: null, runs: { length: { min: 5, max: 12 }, weights: { trees: 3, wall: 3, boulders: 1 } } },
      ground: {
        desert: false,
        floor: InteriorFloor.GRASS,
        patches: [
          { material: Material.DIRT, frequency: 0.10, threshold: 0.38, noiseOffset: 300 },
          { material: Material.WATER, frequency: 0.05, threshold: 0.3, noiseOffset: 1100 },
          // Dead, brown grass: the decay of the outskirts and the swamp fields.
          { material: Material.DEAD_GRASS, frequency: 0.08, threshold: 0.34, noiseOffset: 1500 },
          { material: Material.ROCK, frequency: 0.07, threshold: 0.3, noiseOffset: 2100 },
        ],
        paths: { count: { min: 1, max: 2 }, material: [Material.DIRT, Material.DIRT_PATH] },
      },
      objects: {
        // Dead trees, stumps, logs, bushes and rocks are the region's own (a swamp field is thick with them).
        inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.2 },
        groves: null,
      },
      structures: {
        compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 1 }, storeys: { 1: 3, 2: 1 },
        pens: { min: 2, max: 4 },
        signs: { min: 1, max: 2, art: { 'sign-wooden': 2, 'sign-road-metal': 1, 'sign-wooden-side': 1, 'sign-road-metal-side': 1 } },
        walls: { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.35 },
      },
      containers: {},
      river: null,
      trail: null,
    },
    [AreaType.TOWN]: {
      // Oak and prunus round a town wherever it is, as if planted.
      border: { kind: null, species: Region.DOWNTOWN, runs: { length: { min: 4, max: 10 }, weights: { trees: 2, wall: 3, junk: 2, barriers: 2, containers: 1 } } },
      ground: {
        desert: false,
        floor: InteriorFloor.GRASS,
        patches: null,
        paths: { count: { min: 2, max: 4 }, material: [Material.GRAVEL, Material.SIDEWALK, Material.PAVED_ROAD] },
      },
      objects: {
        inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.08, [ObjectRole.DEAD]: 0.03, [ObjectRole.SCATTER]: 0.08, [ObjectRole.GROUND_COVER]: 0.1 },
        groves: null,
      },
      structures: {
        compounds: { min: 2, max: 5 }, buildings: { min: 3, max: 6 }, storeys: { 1: 4, 2: 3, 3: 2 },
        pens: { min: 1, max: 3 },
        signs: { min: 2, max: 4, art: { 'sign-road-metal': 3, 'sign-wooden': 1, 'sign-road-metal-side': 1, 'sign-wooden-side': 1 } },
        walls: { materials: { brick: 1, concrete: 1 }, damage: 'partial', overgrown: 0.1 },
      },
      containers: { [ContainerSite.OPEN]: 0.5 },
      river: null,
      trail: null,
    },
    [AreaType.DESERT]: {
      // Walled: nothing grows on sand, so a forest border would stand on a strip of forest floor.
      border: { kind: BorderKind.WALL, species: null },
      ground: {
        desert: true,
        floor: InteriorFloor.BIOME,
        patches: null,
        paths: { count: { min: 2, max: 3 }, material: [Material.GRAVEL, Material.GRAVEL_PATH, Material.SIDEWALK] },
      },
      objects: { inside: {}, groves: null },
      structures: {
        compounds: { min: 2, max: 4 }, buildings: { min: 2, max: 4 }, storeys: { 1: 3, 2: 2 },
        pens: { min: 0, max: 1 },
        signs: { min: 2, max: 3, art: { 'sign-road-metal': 2, 'sign-wooden': 1, 'sign-road-metal-side': 1, 'sign-wooden-side': 1 } },
        walls: { materials: { sandstone: 1 }, damage: 'heavy', overgrown: 0.1 },
      },
      containers: {},
      river: null,
      trail: null,
    },
    [AreaType.RIVER]: {
      border: { kind: null, species: null, runs: { length: { min: 4, max: 10 }, weights: { trees: 4, deadwood: 2, boulders: 1, junk: 1 } } },
      ground: {
        desert: false,
        floor: InteriorFloor.BIOME,
        // No ponds: the river is the chunk's water.
        patches: [
          { material: Material.DIRT, frequency: 0.10, threshold: 0.36, noiseOffset: 300 },
          { material: Material.GRAVEL, frequency: 0.12, threshold: 0.28, noiseOffset: 700 },
          { material: Material.DEAD_GRASS, frequency: 0.08, threshold: 0.36, noiseOffset: 1500 },
        ],
        paths: { count: { min: 1, max: 2 }, material: [Material.DIRT] },
      },
      objects: { inside: {}, groves: null },
      structures: {
        compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
        pens: { min: 0, max: 1 },
        signs: { min: 1, max: 2, art: { 'sign-wooden': 2, 'sign-trailhead': 1, 'sign-wooden-side': 1, 'sign-trailhead-side': 1 } },
        walls: { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.35 },
      },
      containers: {},
      // The river: `width` tiles of water (5+ can't be crossed, like a world river) along a course
      // through the chunk's middle, turned as far from every link's bearing as it can get while keeping
      // links on both banks, and wobbled sideways by `wobble`. It runs `reach` tiles into the border
      // band at both ends, where the trees close round it (`sealRiver`), and is dry for `ford.width`
      // tiles at `ford.offset` of the way from the middle to one end.
      river: {
        width: 6, reach: 3, angleStep: 5,
        wobble: { amplitude: 3, wavelength: 34, noiseOffset: 9100 },
        ford: { width: 2, offset: 0.3 },
      },
      trail: null,
    },
    [AreaType.FOREST_PATH]: {
      border: { kind: null, species: Region.FOREST, runs: { length: { min: 4, max: 12 }, weights: { trees: 6, boulders: 2, deadwood: 1 } } },
      ground: {
        desert: false,
        floor: InteriorFloor.FOREST_FLOOR,
        patches: [],
        paths: { count: { min: 0, max: 0 }, material: [Material.DIRT] },
      },
      objects: {
        // Nothing of the biome's own inside: the groves fill all of it but the trail.
        inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0, [ObjectRole.DEAD]: 0, [ObjectRole.SCATTER]: 0 },
        groves: {
          noise: null, split: null,
          minCells: 1, maxStranded: null, clearance: 0, edgeChance: 1,
        },
      },
      structures: {
        // One ranger station / hunting cabin, only ever on the trail's lot beside the clearing (`trail.lot`;
        // none when no lot fits).
        compounds: { min: 0, max: 0 }, buildings: { min: 1, max: 1 }, storeys: { 1: 1 },
        art: { 'buildings-ranger': 1 },
        pens: { min: 0, max: 0 },
        signs: { min: 1, max: 1, art: { 'sign-trailhead': 2, 'sign-wooden': 1, 'sign-trailhead-side': 1, 'sign-wooden-side': 1 } },
        walls: { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.35 },
      },
      containers: { [ContainerSite.OPEN]: 0.5 },
      river: null,
      // The trail: `width` tiles kept clear (a `path`-wide trail of `material` down its middle) from
      // each opening's own trail to a clearing `hub` tiles round the chunk's middle. `lot`: a building's
      // sprite (tiles; a `buildings-ranger` south facing) kept clear beside the clearing, plus `buildings.spacing`.
      trail: { width: 3, path: 2, hub: 4, material: Material.DIRT_ROAD, lot: { w: 4, h: 6 } },
    },
  },

  // World layout — where each chunk sits on the world map, and how big it is. Layout only: none of
  // this changes what is inside a chunk, and nothing at runtime reads it except through
  // `globalPosistion` (the world map) and the connection doors it decides.
  //
  // Coordinates are WORLD TILES, origin top-left, y down — the same space as `globalPosistion`. The
  // world map crops to the chunks' bounding box, so the origin itself never shows.
  //
  // Redesigning the world is an edit here and nothing else: move a region's `center`, give it more
  // `radius` or bigger `chunkSize`, retag rooms into it, or draw a barrier between two regions.
  // Anything that cannot be satisfied (a region too small for its chunks, a barrier that walls a
  // region off completely) throws and names what to change.
  world: {
    // A region is a group of chunks that sit close together. Its chunks start at random spots
    // within `radius` of `center` and are then pulled in toward `center` until they pack — so the
    // radius is room to start in, not the size of the cluster, which is set by how many chunks it
    // holds and how big they roll. `chunkSize` is that w/h range, and is what makes a region read
    // as big or small on the map. Keep a region's disc on its own side of every barrier.
    regions: {
      [Region.FOREST]: { name: 'Forest', center: { x: 115, y: 110 }, radius: 170, chunkSize: { min: 72, max: 86 } },
      [Region.DOWNTOWN]: { name: 'Downtown', center: { x: 295, y: 110 }, radius: 190, chunkSize: { min: 90, max: 104 } },
      [Region.SWAMP]: { name: 'Swamp', center: { x: 205, y: 300 }, radius: 120, chunkSize: { min: 60, max: 66 } },
    },

    // A barrier is a polyline band of world space, `width` tiles across, that no chunk may sit in
    // and no connection may cross — so the two sides only meet by going around it, through some
    // other region. Purely layout: nothing is drawn in it yet, it reads as open ground on the map.
    barriers: [
      // Forest and Downtown face each other across it; the way between them is south, via the Swamp.
      { name: 'Ridge Mountains', width: 20, points: [{ x: 202, y: -40 }, { x: 205, y: 95 }, { x: 201, y: 215 }] },
    ],

    // Empty tiles kept between two chunks' footprints — the WHOLE footprint, grass margin included.
    // At least 1, or two chunks touch on the map. The inter-region gap is what makes regions read
    // as separate groups rather than one sprawl.
    intraRegionGap: 3,
    interRegionGap: 24,

    // Starting spots sampled per chunk before its region is declared too crowded to fit it.
    placementAttempts: 1500,

    // Fewest links a chunk must hold (`chunkShape`'s `doorCapacity`); sizes below it are re-rolled.
    // At least 2, so a chunk on the spanning tree can always link onward.
    minDoorCapacity: 2,
  },

  // World biome — terrain that spans the whole world rather than one chunk: lakes, rivers that run
  // into them, and forests. Planned once from the seed (`planBiome`) and then QUERIED per world tile,
  // so a chunk and the world map ask the same question about the same tile and get the same answer.
  //
  // Where a feature overlaps a chunk, the chunk takes the tiles that fall in its footprint — water
  // into `ground-overlay`, trees onto `objects` — margin included, so the view past the wall carries
  // the world on. Everywhere else it is only ever pixels on the world map (`gen-minimap.mjs`, which
  // replays this plan), the ground the player can see but never reach. Purely additive scaffolding:
  // a new feature kind is a block here plus one branch in `biomeCellAt`.
  biome: {
    // World tiles of terrain drawn past the outermost chunks, so the map has a rim of land instead
    // of stopping at the last chunk's grass.
    margin: 16,
    // Ground outside the chunks' rings — the world-map gaps AND each chunk's grass margin, so the two
    // meet without a seam — is grass with these patches over it, sampled in world coordinates. Same
    // shape as `groundOverlay.patches`, but sparser: a chunk's patches go through clean-up passes
    // that erase much of what it paints, and these are used raw. Water is left out on purpose — out
    // here it comes from lakes and rivers.
    gapPatches: [
      { material: Material.DIRT, frequency: 0.05, threshold: 0.3, noiseOffset: 4100 },
      { material: Material.GRAVEL, frequency: 0.07, threshold: 0.25, noiseOffset: 4700 },
    ],

    // A lake is a noisy disc. `shapeNoise` is how far its radius wanders (0 = a circle). Its widest
    // possible shore keeps `ringClearance` tiles outside every chunk's border (`borderReach`: the ring,
    // and a forest's band), so a lake can lap into a chunk's grass margin but never reaches the
    // border, let alone across it.
    lakes: { count: 3, radius: { min: 10, max: 18 }, shapeNoise: 0.45, ringClearance: 4, attempts: 400 },

    // A river is a meandering band from a point on the world's rim into a lake — every river ends in
    // one, round-robin over `lakes`. It NEVER crosses a chunk's border: its course is a
    // shortest path (`routeRiver`) over world tiles with every border (`borderReach`), grown by `ringClearance` tiles
    // of bank past the river's own half-width, walled off — so it goes around a town, through the
    // gaps between them, and at most runs past one in its grass margin. That path is only the
    // backbone: a shortest path on a tile grid is long straight and 45° runs, so `snake` (below)
    // is what makes it wind. `meander` is how much a noise cost field (sampled at
    // `meanderFrequency`) bends the backbone itself; `controlSpacing` is the tiles between the
    // points it is thinned to before it is smoothed into a curve.
    //
    // `fordWidth` is for the water still inside a chunk — its own patches, and a lake lapping in —
    // which is forded until the chunk's floor is one piece.
    rivers: {
      count: 2,
      // At least 5, so no river can be waded or jumped: it is a hard edge of the world, not a hazard.
      width: { min: 5, max: 6 },
      ringClearance: 3,
      meander: 1.5,
      meanderFrequency: 0.05,
      controlSpacing: 6,
      // The snaking laid over the routed course (`snakeRiver`): a sideways swing of up to
      // `amplitude` tiles, whose wavelength drifts by ±`wavelengthNoise` of `wavelength` so no two
      // bends match, eased in and out over `taper` tiles at each end so the river still leaves the
      // rim and meets its lake head-on. Near a town the swing shrinks so the bank keeps its clearance.
      snake: { amplitude: 11, wavelength: 46, wavelengthNoise: 0.5, taper: 24 },
      fordWidth: 4,
    },

    // A forest is a blob: a disc whose edge is pushed in and out by noise, `edgeNoise` of its radius
    // either way, which makes it concave as often as convex. One is centred on each `anchors` region
    // (jittered), plus `extra` anywhere in the world. What grows in it is `objects` below.
    forests: {
      anchors: [Region.FOREST],
      extra: 2,
      radius: { min: 35, max: 70 },
      edgeNoise: 0.6,
      noiseFrequency: 0.045,
      // A forest's ground, on `ground-underlay` like a desert's sand: the whole blob, under the water
      // and the dirt and gravel too. A full tile of it holds a tree exactly as full grass does. Null
      // leaves forests on grass. A desert wins where the two overlap, and sand keeps a grass gap
      // from it, since two materials on one layer cannot touch.
      floor: Material.FOREST_FLOOR,
    },

    // The biome's objects — trees, stumps, bushes, rocks, logs — on the `objects` layer. All of it is
    // data: the catalogue is read from the sheet JSONs, these rules sort it, and `flora` says what
    // grows where. Adding art is a sheet in `sheets` (plus a `kinds` rule if its names are new);
    // changing a region's look is an edit to `flora`. See "Biome objects" in the biome section.
    objects: {
      // Object sheets in `tiles/objects/static/` the catalogue is built from (their `name`s, which
      // are also the `tilesets` entries a chunk lists when it places one of their objects).
      sheets: ['trees', 'prunus-trees', 'oak-trees', 'hemlock-trees', 'fir-trees', 'shrubs', 'boulders', 'logs', 'ground-cover', 'swamp-trees'],

      // How each object NAME in those sheets is classified: the first rule whose `match` fits wins,
      // and a name no rule fits throws. `family` and `size` come from the named groups unless the
      // rule fixes them. `footings` is the ground every footprint cell must have.
      kinds: [
        { match: /^(?<family>[a-z]+)-tree-cluster-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.CLUSTER, footings: [Footing.FULL_GRASS] },
        // A trio is a cluster with one front slot open — the same cells and box, so it seals like one.
        { match: /^(?<family>[a-z]+)-tree-trio-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.CLUSTER, footings: [Footing.FULL_GRASS] },
        // A pair (two trees on one footprint row) goes wherever a single tree does.
        { match: /^(?<family>[a-z]+)-tree-pair-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.TREE, footings: [Footing.FULL_GRASS] },
        { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.TREE, footings: [Footing.FULL_GRASS] },
        // Swamp trees before the generic dead rule (it would read their family as "swamp").
        { match: /^swamp-tree-(?<size>medium|large)-dead(?:-bleached)?$/, family: Flora.SWAMP_TREE, role: ObjectRole.DEAD, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-dead$/, role: ObjectRole.DEAD, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?:dead_trunk(?:_small)?|(?:prunus|oak|fir|hemlock)-stump-small)$/, family: Flora.STUMP, size: TreeSize.SMALL, role: ObjectRole.DEAD, footings: [Footing.FULL_DIRT] },
        { match: /^(?<family>bush)-(?:low-small|dense-variation-\d+)$/, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS] },
        { match: /^bush-dead-variation-\d+$/, family: Flora.DEAD_BUSH, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^bramble-variation-\d+$/, family: Flora.BRAMBLE, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS] },
        // Mossy rocks before plain ones (the plain rule would swallow them): variation-2 of a single
        // is the swamp-moss recolour, everything else carries forest moss.
        { match: /^rock-mossy-(?<size>medium|large)-variation-2$/, family: Flora.SWAMP_ROCK, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^rock-mossy-(?<size>[a-z0-9-]+)-variation-\d+$/, family: Flora.MOSSY_ROCK, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?<family>rock)-(?<size>[a-z0-9-]+)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?<family>log)-(?<size>horizontal|vertical|small)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        // Walk-through ground cover: no collider, so it lands on `ground-decor` (see `ObjectRole.GROUND_COVER`).
        { match: /^tall-grass-variation-\d+$/, family: Flora.TALL_GRASS, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS] },
        { match: /^tall-grass-dry$/, family: Flora.DRY_GRASS, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^fern-clump-variation-\d+$/, family: Flora.FERN, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS] },
        { match: /^mushroom-cluster-variation-\d+$/, family: Flora.MUSHROOM, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^mushroom-cluster-swamp$/, family: Flora.SWAMP_MUSHROOM, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^puddle-(?:small|medium|large|pair)-variation-\d+$/, family: Flora.PUDDLE, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_DIRT] },
        { match: /^oil-puddle-(?:small|medium|large|pair)-variation-\d+$/, family: Flora.OIL_PUDDLE, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_DIRT] },
        // Water-edge flora: walk-through, and only on a land cell beside water (see `ObjectRole.SHORE`).
        { match: /^cattails-variation-\d+$/, family: Flora.CATTAIL, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^reeds-variation-\d+$/, family: Flora.REED, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?:cattails|reeds)-dry$/, family: Flora.DRY_REED, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        // Floating flora: walk-through, on open water only (see `ObjectRole.FLOATING`).
        { match: /^lily-pad-(?:small-|flower-|cluster-)?variation-\d+$/, family: Flora.LILY_PAD, size: TreeSize.SMALL, role: ObjectRole.FLOATING, footings: [Footing.WATER] },
      ],

      // One placement grid per role. The world is cut into rows of `bands` (heights, repeating) and
      // each row into blocks `w` wide; `stagger` shifts every other row one tile, brick-fashion. A
      // block holds at most one object, its foot hashed among the block's `spot.cols` left columns
      // and `spot.rows` bottom rows (the others tried in turn where the ground there holds nothing),
      // and the object must fit inside the block less `gutter` tiles on its right and top — so two
      // objects of one role never touch, and with `gutter: 0` they tile.
      // `exactHeight` takes only objects as tall as their band; `forestInset` requires a forest
      // round the object's footprint that many tiles deep (so clusters stop short of a forest's edge
      // and the singles take it); `clearance` keeps that many tiles round the object free of every
      // other object. Inside a chunk's wall ring a candidate is also thinned to `interiorDensity`.
      grids: {
        [ObjectRole.CLUSTER]: { w: 2, bands: [4, 5, 3, 4, 5, 4, 3, 5], stagger: true, spot: { cols: 1, rows: 1 }, gutter: 0, exactHeight: true, forestInset: 1, clearance: 0, interiorDensity: 0.75 },
        [ObjectRole.TREE]: { w: 3, bands: [4, 5], stagger: false, spot: { cols: 2, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
        [ObjectRole.DEAD]: { w: 5, bands: [6], stagger: true, spot: { cols: 3, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
        [ObjectRole.SCATTER]: { w: 4, bands: [4], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
        [ObjectRole.SHORE]: { w: 2, bands: [2], stagger: true, spot: { cols: 2, rows: 2 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
        [ObjectRole.FLOATING]: { w: 3, bands: [3], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
        [ObjectRole.GROUND_COVER]: { w: 3, bands: [3], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
      },

      // What grows in each region (a tile's region is its nearest chunk's), per role: the chance a
      // block gets one, `forest` where its foot is inside a forest blob and `open` elsewhere, and
      // `families` weights (`sizes` weights too, for trees; uniform when absent). A role a region
      // leaves out never appears there. Variations are chosen so no two neighbouring blocks repeat.
      flora: {
        [Region.FOREST]: {
          [ObjectRole.CLUSTER]: { forest: 0.94, open: 0, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 } },
          [ObjectRole.TREE]: { forest: 0.85, open: 0.07, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 }, sizes: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 2 } },
          [ObjectRole.DEAD]: { forest: 0.12, open: 0.1, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.3, open: 0.25, families: { [Flora.BUSH]: 3, [Flora.BRAMBLE]: 1, [Flora.ROCK]: 1, [Flora.MOSSY_ROCK]: 1, [Flora.LOG]: 1 } },
          [ObjectRole.GROUND_COVER]: { forest: 0.6, open: 0.3, families: { [Flora.TALL_GRASS]: 3, [Flora.FERN]: 3, [Flora.DRY_GRASS]: 1, [Flora.MUSHROOM]: 1, [Flora.PUDDLE]: 1, [Flora.OIL_PUDDLE]: 1 } },
          [ObjectRole.SHORE]: { forest: 0.6, open: 0.6, families: { [Flora.CATTAIL]: 3, [Flora.REED]: 2, [Flora.DRY_REED]: 1 } },
          [ObjectRole.FLOATING]: { forest: 0.35, open: 0.25, families: { [Flora.LILY_PAD]: 1 } },
        },
        [Region.DOWNTOWN]: {
          [ObjectRole.TREE]: { forest: 0.5, open: 0.06, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1 }, sizes: { [TreeSize.SMALL]: 3, [TreeSize.MEDIUM]: 2, [TreeSize.LARGE]: 1 } },
          [ObjectRole.DEAD]: { forest: 0.05, open: 0.03, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.2, open: 0.08, families: { [Flora.BUSH]: 2, [Flora.DEAD_BUSH]: 1, [Flora.ROCK]: 3 } },
          [ObjectRole.GROUND_COVER]: { forest: 0.3, open: 0.1, families: { [Flora.TALL_GRASS]: 1, [Flora.DRY_GRASS]: 2, [Flora.PUDDLE]: 1, [Flora.OIL_PUDDLE]: 1 } },
          [ObjectRole.SHORE]: { forest: 0.3, open: 0.3, families: { [Flora.REED]: 1, [Flora.DRY_REED]: 2 } },
          [ObjectRole.FLOATING]: { forest: 0.15, open: 0.1, families: { [Flora.LILY_PAD]: 1 } },
        },
        [Region.SWAMP]: {
          [ObjectRole.DEAD]: { forest: 0.9, open: 0.75, families: { [Flora.SWAMP_TREE]: 4, [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.PRUNUS]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.6, open: 0.5, families: { [Flora.LOG]: 4, [Flora.DEAD_BUSH]: 2, [Flora.BRAMBLE]: 1, [Flora.BUSH]: 1, [Flora.ROCK]: 1, [Flora.SWAMP_ROCK]: 1 } },
          [ObjectRole.GROUND_COVER]: { forest: 0.3, open: 0.2, families: { [Flora.DRY_GRASS]: 3, [Flora.FERN]: 1, [Flora.SWAMP_MUSHROOM]: 1, [Flora.PUDDLE]: 2 } },
          [ObjectRole.SHORE]: { forest: 0.8, open: 0.8, families: { [Flora.CATTAIL]: 3, [Flora.REED]: 2, [Flora.DRY_REED]: 3 } },
          [ObjectRole.FLOATING]: { forest: 0.55, open: 0.5, families: { [Flora.LILY_PAD]: 1 } },
        },
      },
    },

    // Sand — the one material on `ground-underlay`, BENEATH the overlay, so dirt, gravel and water
    // drawn over it show sand through their ragged edges instead of grass. Three sources, all
    // sampled in WORLD tiles so a chunk's margin and the world-map gaps around it agree:
    //
    //  - `patches`: small sparse blobs on grass, which may run under a dirt patch (the dirt draws
    //    over it) but never near gravel — `gravelGap` tiles of grass are kept between the two —
    //    and never within `patchWaterClearance` of water, so a pond stays grass-bordered.
    //  - `beaches`: a stretch of shore where the noise fires gets sand `width` tiles deep, and sand
    //    under the water there too, so the water's ragged edge shows sand and the beach meets it
    //    with no grass seam. Sparse on purpose — most water stays bordered by grass.
    //  - a desert (below) is sand everywhere.
    sand: {
      patches: { frequency: 0.09, threshold: 0.24, noiseOffset: 6100 },
      patchWaterClearance: 2,
      gravelGap: 1,
      beaches: {
        frequency: 0.05, threshold: 0.32, noiseOffset: 6500,
        width: { min: 1, max: 3 }, widthFrequency: 0.15, widthOffset: 6900,
      },
    },

    // A desert is a blob like a forest, centred on each chunk whose area type says `ground.desert`
    // (`areaTypes`) plus `extra` anywhere, whose floor is sand outright. On top of it the chunk's
    // own patches are replaced by `patches` — gravel only, so the layering stays sand + gravel: no
    // dirt patches, dirt paths or ponds inside one, and every structure floor in it is gravel. A
    // lake or river the world runs through it still shows, over sand, as an oasis. Nothing grows on
    // sand, so a desert has no trees.
    deserts: {
      extra: 0,
      radius: { min: 62, max: 72 },
      edgeNoise: 0.3,
      noiseFrequency: 0.04,
      patches: [
        { material: Material.GRAVEL, frequency: 0.09, threshold: 0.38, noiseOffset: 7300 },
      ],
    },
  },

  // Seed for reproducibility. Set to a number for byte-identical reruns;
  // null picks a random seed and logs it.
  seed: 1337,

  // Layer 1 — the grass shell around the room.
  //
  // The base fill is NOT the whole rectangle. It is the wall ring plus a noisy
  // band of grass `outerMargin` tiles wide outside it; everything past that is
  // left empty (gid 0). Filling the rectangle made every room read as a solid
  // green square on the world minimap, so neighbouring rooms whose bounding
  // boxes overlap painted over each other. An outlined shell keeps the corners
  // transparent, so only the actual room silhouettes can ever overlap.
  //
  // The margin still has to be wide enough that the player, standing against the
  // inside of the wall with the camera looking past it, never sees the edge of the
  // fill — that is what the unconditional rectangle fill used to guarantee. Keep
  // `outerMargin` above roughly half a viewport in tiles.
  groundBase: {
    // Tiles of grass kept outside the ring, at least — `chunkShellMargin` grows it to what the
    // largest view needs (`border.forest.view`).
    outerMargin: 10,
    // Ragged outer edge of that band, so the shell is not a clean circle.
    noiseAmplitude: 3,
    noiseFrequency: 0.09,
    noiseOffset: 2300,
  },

  // Circular perimeter — organic rounded boundary, drawn with real nine-slice wall
  // pieces (see `resolveWallGids`). The gid per cell is derived, not configured.
  perimeter: {
    noiseAmplitude: 3,
    noiseFrequency: 0.12,
    radiusShrink: 0.42,
    // Thickness of the wall ring, in tiles. ONE tile now that the ring is drawn with
    // real wall art: each piece already blocks only the strip its rail covers (5px on
    // the sides, 6px at the base of a top run), so a single course is impassable while
    // reading as a wall rather than as a 3-deep block of stone.
    thickness: 1,
  },

  // What closes each chunk in: `BorderKind.FOREST` (the default) or `BorderKind.WALL`, overridden per
  // room by its own `border`. Either way the ring above is the playable area's edge — `computeInterior`
  // reads it — and only what is drawn along it differs:
  //
  //  - WALL draws the ring itself, one course of the `walls` autotile, at `perimeter.radiusShrink`.
  //  - FOREST clears the ring and packs tree clusters into the band outside it (`placeForestBorder`),
  //    so the ground and the trees run on past the playable edge instead of stopping at a wall.
  //
  // Walled compounds INSIDE a town (`wallCompounds`) are a separate thing and stay whatever this says.
  border: {
    default: BorderKind.FOREST,
    // A FOREST border's perimeter is cut into RUNS by bearing round the ring — `areaTypes[*].border.runs`:
    // `length` tiles of the ring each (a hashed span), each a `weights` roll of `trees` (the band alone) or
    // one of these — so the edge the player walks along changes every few tiles and never reads as one line.
    // A run of `pieces` (catalogue objects or `CONFIG.props` props whose names match) packs the band's first
    // `depth` tiles (a hashed `min`–`max`, so it bumps in and out) before the trees fill the rest round it;
    // `wall` keeps the ring's own cells there as a run of the `walls` autotile, in the chunk's wall material
    // (`skinWalls`). Either way the trees stand behind and the leak test and its caps hold it shut.
    runs: {
      boulders: { pieces: /^(rock-(large|cluster-[23])|rock-mossy-(large|cluster-2)|log-horizontal)-/, depth: { min: 1, max: 2 } },
      deadwood: { pieces: /^(swamp|oak|hemlock|fir)-tree-(medium|large)-dead|-stump-small$|^log-/, depth: { min: 1, max: 3 } },
      junk: { pieces: /^(scrap-pile|tire-pile-[23]|trash-bag-pile|oil-drum-rusty-cluster)-/, depth: { min: 1, max: 2 } },
      barriers: { pieces: /^(jersey-barrier|road-barricade)-(horizontal|vertical)/, depth: { min: 1, max: 1 } },
      containers: { pieces: /^shipping-container-/, depth: { min: 2, max: 3 } },
      wall: { wall: true },
    },
    forest: {
      // Tiles of band outside the ring that a FOOTPRINT may stand in (1 = the ring's own cells).
      // Crowns may hang past it, or over the playable edge. About 5 already seals — a whole cluster in
      // every lattice column, on every side, over the ring's staircase; 8 makes it read as a forest.
      depth: 8,
      // Tiles of ground every REACHABLE cell must have around it, so the camera never shows the void
      // past the map: half the largest view `ViewportSystem` allows (32×18 tiles — `capVisible` holds
      // it on any canvas up to its MAX_SCALE) plus one for the cell the player stands part-way into,
      // the camera's 4 px lag and its 3 px shake. The camera does not clamp to the map. Every
      // chunk's map, a wall chunk's too, is sized from its ring to hold this (`chunkMapSize`) and its grass shell grown to
      // match (`chunkShellMargin`); `verify-maps.mjs` asserts it on every reachable cell.
      view: { x: 17, y: 10 },
      // Tiles past the ring a reachable pocket of the band can reach (a crown gap open to the
      // playable side), counted on top of `view`.
      pocketSlack: 3,
      // The player's collider, in px — the game's own (`gamePlayerBox`, 14×10). Two side-by-side clusters
      // must leave a slot NARROWER than `w` between their boxes, or the band has a seam you can walk
      // through (see `BORDER_LATTICE`), and the closure check (`borderLeakTest`) floods with a box this size.
      player: gamePlayerBox(),
      // The sealing lattice: columns `columnWidth` tiles wide (a cluster's width), each a stack of
      // clusters cut by `bands` (heights, repeating down the column, each holding a cluster exactly
      // that tall), every odd column shifted `shift` rows down. Per region, with the `families` that
      // grow in it. Bands of 3 and 4 only: a 5-tall cluster's three crown rows leave a gap no
      // neighbour can bridge. `shift` must put a neighbour's box beside every gap in a column — 1 or
      // 2 for `[3]`, 2 for `[3, 4]`.
      //
      // The lattice's phase is the world's, not the ring's, so where a band would put a footprint on
      // the playable side the cluster is dropped and the forest's inner edge is left ragged. `edge`
      // dresses those cells: single trees and bushes (`ObjectRole.TREE` and bushes from
      // `SCATTER`; a single tree may be a pair) of those family weights, at `edgeChance` per free band
      // cell, sized by `sizeByDepth`. Not part of the seal — the lattice is shut without them.
      // The lattice stands only in the band's first `sizeByDepth.seal` tiles; past them, see below.
      columnWidth: 2,
      regions: {
        // Against the 14 px-wide player every cluster qualifies for both column kinds; the clusters' boxes are
        // padded so the crown gaps shut to its 10 px height — see "Forest borders" in the README.
        [Region.FOREST]: {
          bands: [3, 4], shift: 2, families: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 1 },
          edge: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 2, [Flora.BUSH]: 1 },
        },
        [Region.DOWNTOWN]: {
          bands: [3, 4], shift: 2, families: { [Flora.OAK]: 1, [Flora.PRUNUS]: 1 },
          edge: { [Flora.OAK]: 2, [Flora.PRUNUS]: 2, [Flora.BUSH]: 1 },
        },
        [Region.SWAMP]: {
          bands: [3, 4], shift: 2, families: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1 },
          edge: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.BUSH]: 2 },
        },
      },
      edgeChance: 0.9,
      // Trees grow bigger the deeper into the forest they stand (`lib/forest-depth.mjs`). A foot's depth
      // is how many tiles in from the edge the player walks along it is: `distOut` in this band (1 = the
      // ring's cells), the distance from walkable ground in a grove. Sizes are weighted `near` at depth 1,
      // easing to `far` at `full` tiles and past; those weights size the edge dressing, the openings'
      // dressing and the DEEP FILL. The sealing lattice (whose sizes are its `bands`, never large) stands
      // only in the first `seal` tiles — about 5 seal alone — (a grove's first `groveSeal`: its edge is
      // ragged along a winding trail, and verify's pixel flood finds a way through 5) and past them the deep fill packs clusters,
      // trios, pairs and singles of the lattice's `families`, bottom row first, trying a cluster before a
      // pair or single at `clusterShare` of feet and falling back to smaller sizes where one won't fit.
      sizeByDepth: {
        seal: 5,
        groveSeal: 8,
        full: 8,
        // A little large at the edge too: the edge dressing is what covers the openings' flanks
        // (verify's 5-tile opening width), and small trees cover fewer cells.
        near: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 1 },
        far: { [TreeSize.SMALL]: 0, [TreeSize.MEDIUM]: 1, [TreeSize.LARGE]: 4 },
        clusterShare: 0.85,
      },
      // Caps (`capBorderLeaks`). The lattice's rows are walls north–south — side by side, two clusters' boxes
      // leave ≤ 12 px, under the player's 14 — but the crown rows between two rows run east–west, and no
      // tree closes one: a cluster's box is 21 px of its 32 px foot, so any two on the 16 px grid leave a gap
      // of 11 px or more, over the player's 10. So wherever the leak test gets out, the first cluster whose
      // cells its route crosses is swapped for a CAP — deadfall: a stack of logs and boulders down one of its
      // columns, crown row to foot, and one more at the foot of the other — from 1-wide pieces of `families`
      // whose boxes reach within `maxInset` px of their cells' top and bottom, so stacked they leave ≤ 8 px.
      // A cap goes `from` tiles into the band or deeper where one will do (`min`–`max`, hashed per route, so
      // the caps down a side don't line up), and the edge the player walks along stays trees: only the pocket
      // under its crowns is open. A grove (`placeGroves`) is capped the same way wherever the box gets more than
      // `groveReach` tiles into it; and the band wherever the box stands `canopy` tiles deep under the trees —
      // objects on every cell that near — which `verify-maps.mjs` asserts of every map. Up to `rounds` a chunk.
      cap: { families: { [Flora.LOG]: 1, [Flora.ROCK]: 2 }, maxInset: { top: 5, bottom: 3 }, from: { min: 2, max: 3 }, groveReach: 2, canopy: 2, rounds: 400 },
      // Inside the ring, tiles of bare ground (no dirt, gravel or water) kept along the forest's edge,
      // so no pond can touch the forest floor the clusters stand on.
      clearInside: 2,
      // A link is an OPENING (`planOpenings`): a straight corridor `width` tiles across (3-5), cut through
      // the band from the playable edge out to the map's edge on the side facing the neighbour, with a
      // trail down it, and an invisible `type` rectangle across it — the transition.
      opening: {
        type: 'area_exit',
        width: 4,
        // Tiles of forest kept between two openings' corridors, anywhere along them.
        spacing: 6,
        // Bearings tried, in degrees off the one straight at the neighbour, until one fits (clear of the
        // other openings and of water, and leaving the border shut). A bearing picks the side — the
        // nearest of the four — and where along it the corridor runs.
        sweep: [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 75, -75, 90, -90],
        // The trigger: `depth` tiles thick, `inset` tiles out past the corridor's mouth (its first row
        // clear of the playable area in every lane). It spans the corridor, plus up to `flank` tiles
        // into the trees either side — the first of these that leaves the border shut, since a cut
        // through the lattice can leave a crown pocket running alongside it. Overlapping a tree is
        // harmless; the player only ever touches the part they can stand in.
        trigger: { inset: 2, depth: 2, flank: [0, 1, 2, 3] },
        // Tiles inside the playable edge, on the trail, that a player coming in lands on.
        arrival: 2,
        // Lanes of the corridor kept clear, from its first: the trail's and a strip beside it — the gap's
        // visible width. Trees may stand in the rest (`openingAt`'s `beside`).
        clear: 3,
        // The trail: `width` lanes down the corridor (its middle north and south, its north lanes east
        // and west — see `openingAt`), from `inward` tiles inside the playable
        // edge out to the end of the ground (never over water): a rutted dirt road, gravel in a desert.
        path: { width: 3, inward: 7, material: Material.DIRT_ROAD, desertMaterial: Material.GRAVEL },
        // The flanks' dressing (`dressOpenings`): trees and bushes on every free cell within `reach`
        // tiles of a corridor, so the cut reads `width` wide however many lattice clusters it took out.
        dressing: { reach: 4 },
      },
    },
  },

  // Texture for the full ground tiles. Each material sheet carries four variants of its CENTER tile
  // (row 3, drawn by tools/ground-tile-generator — tools/path-tile-generator for dirt-road), and every CENTER cell on a chunk's ground layers is
  // swapped for one of them — or left plain — by `weights`: [plain, variant 1, 2, 3, 4]. Chosen by a
  // hash of the world tile at build time, never at runtime, and LAST of all the passes, so nothing
  // that reads a tile as "full dirt" or "full grass" ever sees a variant. Edges are never varied.
  groundVariants: {
    // Water's variants #3 and #4 ANIMATE — their frames ship on a separate sheet, played at runtime
    // by TileCullingSystem; the map only stores the frame-0 gid, the same as for a still variant.
    materials: [Material.GRASS, Material.DIRT, Material.GRAVEL, Material.SAND, Material.FOREST_FLOOR, Material.WATER, Material.SIDEWALK, Material.DIRT_ROAD, Material.DEAD_GRASS, Material.BOG, Material.SWAMP_WATER, Material.CONCRETE_FLOOR, Material.METAL_GRATE, Material.ROCK, Material.SNOW, Material.ASH,
      Material.DIRT_PATH, Material.GRAVEL_PATH, Material.PAVED_ROAD, Material.RAIL_ROAD, Material.CROP_ROWS, Material.CROP_ROWS_DEAD],
    weights: [0.20, 0.30, 0.166, 0.20, 0.134],
    salt: 8800,
    // Directional variants, by variant number (1-4): dirt-road's #1 is ruts running N/S, #2 E/W. A
    // roll for either lays the one along the road (see `roadHeading` in room.mjs), plain at a junction.
    headings: { [Material.DIRT_ROAD]: { ns: 1, ew: 2 } },
  },

  // Layer 2 — dirt / gravel / water blobs and paths.
  groundOverlay: {
    // Organic blotches, per material. `frequency` is the noise scale (smaller =
    // larger, smoother patches) and `threshold` the fraction of the noise range
    // that becomes material (higher = more coverage).
    patches: [
      // Thresholds are calibrated for the TWO-octave `groundNoise`, whose values
      // cluster nearer 0.5 than a single octave's — retune them if the octave
      // weighting changes, or coverage collapses.
      { material: Material.DIRT, frequency: 0.10, threshold: 0.44, noiseOffset: 300 },
      { material: Material.GRAVEL, frequency: 0.12, threshold: 0.36, noiseOffset: 700 },
      { material: Material.WATER, frequency: 0.05, threshold: 0.31, noiseOffset: 1100 },
    ],
    // Blobs smaller than this are erased rather than drawn. A 1-2 tile speckle
    // reads as noise, not as terrain, and rounding it produces mush.
    minFeatureSize: 6,
    // Narrowest a patch or path may be, in tiles. Must be >= 2: a 1-tile-wide
    // run is a "peninsula" that needs ragged edges on two OPPOSITE sides at once,
    // which no tile in the 15-tile sheet has, so it can only be drawn with a hard
    // seam down one bank. `enforceMinThickness` erases anything narrower.
    minThickness: 2,
    // Boundary roughening. Long axis-aligned edges are the tell-tale of a noise
    // threshold on a square grid (and of the square path brush); this perturbs the
    // outline with a high-frequency noise so it wobbles instead. Higher amplitude =
    // more wobble; frequency is the noise scale, and should stay high so the
    // wobble is per-tile rather than a slow bulge.
    edgeJitter: { amplitude: 0.5, frequency: 0.65, noiseOffset: 1900 },
    // Passes of the round/thicken cleanup. Each pass shaves protruding knobs and
    // fills single-tile notches, so more passes = rounder but smaller blobs.
    smoothPasses: 3,
    // Curvature smoothing (a 3×3 majority filter) — the main roundness control.
    // Each pass chamfers convex corners and fills concave dents while leaving
    // straight edges put, so more passes = rounder outlines at roughly constant
    // area. `threshold` is how many of the 9 neighbours must be material for a cell
    // to stay: 5 rounds aggressively, 6 is gentler.
    curvaturePasses: 4,
    curvatureThreshold: 5,
    // Tiles of grass kept between any two different overlay materials. Must be
    // >= 1: it is what guarantees every transition is material-over-grass, which
    // is what makes two ground layers sufficient.
    materialGap: 1,
    // The building block of every body of water: a `waterMinWidth`² square with its four corner
    // tiles cut off (`roundedStamp`). Every water cell must lie inside a fully-water stamp
    // (`enforceWaterMinWidth`), so a lake is a union of them. That rules out the 1-2 tile spikes and
    // channels a per-axis test lets through — and, because the stamp itself is chamfered, it rules
    // out a SQUARE corner too: at every convex corner one arm steps after a single tile, which the
    // corner and inner-corner tiles draw as a round. A plain square stamp left a right angle
    // wherever two straight shores met. The matching closing (`fillWaterNotches`) uses the same
    // stamp on the grass, so a notch into a lake is rounded the same way. Must be >= 4: at 3 the
    // stamp is a plus sign, whose 1-wide arms the tile sheet cannot draw.
    waterMinWidth: 4,
    // Smallest body of water a chunk keeps, as the side of a square: a pond survives only if it
    // holds one full `waterMinCore`² block of water (`eraseWaterWithoutCore`). Everything smaller
    // — the puddles a noise threshold scatters — goes back to grass, so a town has a few real
    // ponds rather than many specks. Must be >= `waterMinWidth`.
    waterMinCore: 5,
  },

  // Layer 2, per `Region` — what a region adds to its chunks' ground whatever their area type. A
  // region left out adds nothing.
  //
  //  - `water`: a `WATER_SKINS` material every water cell of the region is drawn with (its chunks'
  //    and, by `regionAt`, the world map's gaps) — a look only: every pass still sees `WATER`.
  //  - `patches`: noise blobs put AHEAD of the area type's own `ground.patches`, so where one fires it
  //    wins. The usual `materialGap` keeps them a tile off every other material.
  //  - `floors`: `{ materials, weights }` replacing `structureGround.floorMaterials` / `floorWeights`
  //    for the region's compounds, pens and door aprons. Still one material per enclosure.
  regionGround: {
    [Region.DOWNTOWN]: {
      // Cracked concrete: the poured lots and yards of the industrial side of town.
      floors: { materials: [Material.GRAVEL, Material.CONCRETE_FLOOR, Material.DIRT], weights: [0.4, 0.4, 0.2] },
    },
    [Region.SWAMP]: {
      water: Material.SWAMP_WATER,
      patches: [
        // Bog: the swamp's wet black muck, walkable.
        { material: Material.BOG, frequency: 0.06, threshold: 0.48, noiseOffset: 1700 },
      ],
    },
  },

  // Paths — walkable routes across the room. How many, and of which material, is the chunk's area
  // type's (`areaTypes[area].ground.paths`).
  // A railway (`rooms[].rail`, lib/rail.mjs): its ballast bed's width (3, so the track runs down a
  // centre column — see tools/path-tile-generator), how far in from the playable area's edge its
  // turn sits, and the salt of the hash that places it.
  rail: { width: 3, inset: 14, salt: 9100 },

  paths: {
    // Must stay >= groundOverlay.minThickness. A 1-wide path cannot be ragged on
    // BOTH banks — that needs a tile with two opposite transparent edges, which the
    // 15-tile sheet does not contain — so it would draw with a hard seam down one
    // side. Painting one anyway just gets it erased by enforceMinThickness.
    width: { min: 2, max: 3 },
    curveStrength: 0.3,
    curveSegments: 10,
  },

  // Layer 2, inside the town — the ground a STRUCTURE lays for itself.
  //
  // The patches and paths above are noise that knows nothing about the town, and that used to be
  // visible: a blob would floor half a compound's courtyard, run straight out through its wall and
  // keep going into the field or the next compound. A walled yard only reads as a yard if its
  // surface is ITS OWN, so every enclosure is now surfaced from its own footprint and the free-form
  // paint is clipped out of that footprint and a band around it. See `planStructureGround`.
  structureGround: {
    // ONE material per enclosure, never two — a second would put a material boundary INSIDE a
    // courtyard, where there is no room for the grass gap it would need. Gravel is the common case
    // because a walled lot is a paved lot; dirt reads as a pen or a yard nobody surfaced.
    floorMaterials: [Material.GRAVEL, Material.DIRT],
    floorWeights: [0.65, 0.35],

    // Tiles of bare grass kept around a floored footprint, and the entire proof that the grass-gap
    // invariant still holds: inside the band every cell is floor or grass, so a FOREIGN material can
    // only exist outside it, at least `apron + 1` tiles from the nearest floor cell against a
    // `groundOverlay.materialGap` of 1. Must stay >= that gap. 2 matches `wallCompounds.spacing`, so
    // the clean band is exactly the clearance a compound already keeps around itself.
    apron: 2,
    // A pen gets the 1-tile ring it already reserves instead. A pen is 4-6 tiles across, and a
    // 2-tile apron round one would scrub a bigger hole in the ground than the pen covers.
    fenceApron: 1,

    // Worn edge. A courtyard floored to a perfect rectangle reads as a stamp, so cells within
    // `depth` of the footprint's edge are nibbled away wherever a high-frequency noise falls below
    // `chance` — ragged along the inside of the wall, untouched in the middle.
    //
    // Noise rather than `rng()`, so wear is a property of the PLACE: re-rolling one compound's size
    // does not re-roll every other compound's edges with it.
    //
    // Compounds only. A 4-6 tile pen and a 3x2 door apron are at `groundOverlay.minFeatureSize`
    // already, so nibbling one just gets the whole thing erased by the clean-up.
    edgeWear: { chance: 0.33, depth: 2, frequency: 0.6, noiseOffset: 5300 },

    // Chance a building's door gets a patch of ground in front of it — the ground worn by people
    // using the door. Buildings have solid roofs and need no floor of their own; this is the only
    // ground they lay. Skipped where there is floor already (a building in a courtyard needs no
    // apron of its own), and never worn, since 3x2 is exactly `minFeatureSize`.
    doorApronChance: 0.5,
    doorApron: { w: 3, h: 2 },

    // Tiles of margin around the water the structural passes must keep out of. Layer 2 does not
    // exist when a compound picks its spot, so "is this water?" is answered from the biome plan and
    // the patch noise — both pure functions of position — and this is the slack covering the tile or
    // two the clean-up chain moves a water edge. Correctness does not rest on it: a floor forces any
    // water that still lands under a structure back to grass. What it buys is that a lake or a river
    // is never the thing that gets scrubbed.
    //
    // 1, not 2, and the pass itself explains why: the pre-image already covers far more than the
    // finished water does, and each structure keeps its own `spacing` clear of it on top — so the real
    // margin is 3 tiles. At 2 the reserved area grew enough to cost a fifth of the compounds and a
    // third of the buildings their spot.
    waterClearance: 1,
  },

  // Containers (crates, barrels, boxes) — placed where something would have put them: against the
  // walls of the structures a chunk or a room actually has, never scattered at random. See
  // `lib/containers.mjs`. So the count FOLLOWS the structures: a chunk with none gets only the `TRAIL`
  // and `OPEN` allowance.
  //
  // Per `ContainerSite`: `chance` a structure gets any at all; `groups` per structure (a trail is one
  // for `TRAIL`; the chunk is one for `OPEN`); `groupSize`, containers in a row along the wall; `lane`, tiles of walkable
  // ground that must stay open straight out from the wall past a container (0 for the open sites,
  // which need clear ground all round instead); `types`, weights per `ContainerType`. Metal ones need
  // the crowbar the player starts with, and carry the guns (`metal_box` a Glock, `metal_crate` a
  // shotgun) — so the metal share is highest where the yard is industrial, and lowest by a farm pen.
  containers: {
    // Its own seeded stream, per chunk and per room, so retuning containers re-rolls nothing else.
    seedSalt: 0xc0a7e5,
    // A door's approach: `halfWidth` columns either side of it, `depth` rows below it (a building door's
    // apron is 3x2 below it). An opening's trigger and arrival, a compound's gate, a pen's gap and a
    // room's pier gaps keep `clearance` tiles (Chebyshev) of container-free ground round them.
    doorApproach: { halfWidth: 2, depth: 3 },
    clearance: 2,
    // Free tiles kept between two groups, any direction, so two groups never read as one long row.
    groupSpacing: 2,
    // Tiles from a trail cell a `TRAIL` container may stand.
    trailReach: 3,
    // Types that stand only against a wall to their NORTH, in an indoor room: 1x2 pieces whose top half
    // is drawn over the wall face (the tall cabinets; later a bookshelf). A cell against any other
    // wall, and every overworld site, rolls the site's weights without them.
    northWallTypes: [ContainerType.WOODEN_TALL_CABINET, ContainerType.METAL_TALL_CABINET],
    sites: {
      [ContainerSite.PEN]: {
        chance: 0.9, groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, lane: 1,
        types: { [ContainerType.WOODEN_CRATE]: 0.35, [ContainerType.WOODEN_BARREL]: 0.35, [ContainerType.METAL_BOX]: 0.15, [ContainerType.METAL_CRATE]: 0.15 },
      },
      [ContainerSite.COMPOUND]: {
        chance: 1, groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 3 }, lane: 2,
        types: { [ContainerType.METAL_CRATE]: 0.25, [ContainerType.WOODEN_CRATE]: 0.25, [ContainerType.METAL_BARREL]: 0.2, [ContainerType.WOODEN_BARREL]: 0.15, [ContainerType.METAL_BOX]: 0.15, [ContainerType.TOOLBOX]: 0.1 },
      },
      [ContainerSite.BUILDING_SIDE]: {
        chance: 0.7, groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, lane: 2,
        types: { [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.METAL_BARREL]: 0.25, [ContainerType.WOODEN_CRATE]: 0.35, [ContainerType.TOOLBOX]: 0.08, [ContainerType.CARDBOARD_BOX_PILE]: 0.1 },
      },
      [ContainerSite.BUILDING_SOUTH]: {
        chance: 0.5, groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, lane: 2,
        types: { [ContainerType.WOODEN_CRATE]: 0.4, [ContainerType.WOODEN_BARREL]: 0.35, [ContainerType.METAL_BOX]: 0.25, [ContainerType.CARDBOARD_BOX_PILE]: 0.15 },
      },
      [ContainerSite.INTERIOR_WALL]: {
        chance: 1, groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, lane: 2,
        types: { [ContainerType.WOODEN_CRATE]: 0.3, [ContainerType.METAL_BOX]: 0.25, [ContainerType.WOODEN_BARREL]: 0.2, [ContainerType.METAL_CRATE]: 0.15, [ContainerType.METAL_BARREL]: 0.1, [ContainerType.TOOLBOX]: 0.12, [ContainerType.CARDBOARD_BOX_PILE]: 0.18,
          [ContainerType.WOODEN_TALL_CABINET]: 0.12, [ContainerType.METAL_TALL_CABINET]: 0.08 },
      },
      [ContainerSite.TRAIL]: {
        chance: 0.6, groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, lane: 0,
        types: { [ContainerType.WOODEN_CRATE]: 0.5, [ContainerType.WOODEN_BARREL]: 0.5 },
      },
      [ContainerSite.OPEN]: {
        chance: 1, groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, lane: 0,
        types: { [ContainerType.WOODEN_CRATE]: 0.4, [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.METAL_BARREL]: 0.2 },
      },
    },
  },

  // Props — man-made, non-destructible scenery on the `objects` layer: shipping containers, and the
  // lamp posts, cones, tires, barricades and wrecks that follow. Like the containers they go where
  // someone would have left them, against the structures a chunk has or by its paths; unlike them
  // they are tile art (no interactable, no loot), placed by `placeChunkProps` (`lib/props.mjs`)
  // after the structures, the finished water and the unreachable sweep, and before the containers,
  // signs, spawn, boss and biome objects, which all keep off them. A new prop is a data edit here:
  // build its sheet, list the sheet, add a family.
  //
  // `sheets`: the object sheets props come from — every object in them must match a family's `match`
  // (a name no family takes throws). A chunk lists a sheet in `tilesets` only when it placed from it.
  // `spawnClearance`: tiles (Chebyshev) of the map's middle kept free, where the spawn is searched for.
  //
  // Per family, tried in list order (earlier families claim their spots first), each on its own seeded
  // stream so adding one re-rolls no other:
  //  - `name`, a label for the log; `sheet` and `match`, the objects it draws from (picked at random
  //    per placement, the first that fits);
  //  - `where`: the chunks it may appear in — any of `rooms` (names in `rooms` above), `regions`
  //    (`Region`), `areas` (`AreaType`); every key given must match;
  //  - `anchors`: the `PropAnchor`s it tries, weighted, one roll per group; `PropAnchor.KIN` needs
  //    `kin`, the earlier families it stands beside (it finds nothing in a chunk they placed none in);
  //    `PropAnchor.WATER_EDGE` is the shore, flush against open water (an afloat family: against dry land);
  //  - `buildings` (optional): `buildings.sheets` names; the building anchors (`BUILDING_*`) then stand
  //    by those buildings only (a gas pump island by a pump canopy), `PropAnchor.YARD` fences only
  //    theirs (a churchyard railing), and `PropAnchor.WATER_EDGE` keeps to the shore a few tiles round
  //    them (a pier by a boathouse);
  //  - `district` (optional): a `districts` name; every anchor's candidates keep to that block's yard
  //    (the junkyard's aisles of car stacks), so it places nothing in a chunk that block didn't fit in;
  //  - `groups` per chunk (`{ min, max }`), `groupSize` of kin in a row along the anchor, `groupGap`
  //    free tiles between kin;
  //  - `chance` (optional, 0..1, default always): the share of the chunks its `where` takes that it
  //    places anything in at all — the first roll of its seeded stream, so it is a pure function of the
  //    chunk (a wreck in a few downtown chunks, not half of them);
  //  - `orientByPath` (optional): `{ ns, ew }` object-name suffixes — at a candidate beside a path
  //    (`PropAnchor.PATH` / `BUILDING_PATH`) running N/S or E/W, only the objects named `-<suffix>` for
  //    that heading (and any carrying neither suffix) are tried; elsewhere, or at a junction, all are;
  //  - `footings`: the `Footing`s every footprint cell must have (`Footing.PAVED` for a yard's floor);
  //    `[Footing.WATER]` alone makes the family AFLOAT: collider-less objects on bare water, every
  //    cell, at `PropAnchor.WATER_EDGE` only (a half-sunk boat);
  //  - `spacing`: free tiles (Chebyshev) between it and any prop of another group;
  //  - `yard` (only with `PropAnchor.YARD`, its sole anchor): a fenced front yard per group instead of
  //    one object — `style` the piece-name prefix (`<style>-<FencePiece>`), `depth` (`{ min, max }`)
  //    rows of yard between the wall and the fence's south run, `inset` (default 0) the most rows
  //    below the wall a side arm may start where a closed yard won't fit, `brokenChance` per straight of a
  //    walkable broken gap, `gate` (optional) the walk-through piece suffix in line with the door
  //    (default `FencePiece.BROKEN_HORIZONTAL`); `groups` counts yards, and `groupSize` / `groupGap` / `spacing` go unused;
  //  - `emplacement`: a run of joining 1x1 pieces per group instead of one object, at the family's
  //    anchors — `style` the piece-name prefix (`<style>-<WallPiece>`), `shapes` (`EmplacementShape`,
  //    weighted), `length` (`{ min, max }`) of the front run, which faces the path a `PropAnchor.PATH`
  //    candidate stands beside, and `depth` of the flanks back from it (the front row included),
  //    `gapChance` (default 0) per straight of a walk-through `WallGapPiece`;
  //    `groups` counts emplacements, and `groupSize` / `groupGap` go unused;
  //  - `deck` (an afloat family only): a dock per group instead of one object, `length` (`{ min, max }`)
  //    1x1 `<style>-<DeckPiece>` pieces straight out from the shore into the water, `brokenChance` per
  //    inner straight of a broken one, `turn` (optional, `{ chance, first, second }`) that share of docks an
  //    L of `first` cells out, a corner and `second` cells on; walkable in the game, so it may touch only the reached route and
  //    water beside it (see `lib/props.mjs`); `groups` counts docks, and `groupSize` / `groupGap` go unused.
  // Every placement keeps the tile route intact (nothing reachable before is cut off), a walkable ring
  // round its footprint (a wall anchor's wall excepted), and off door approaches, gates, pen gaps,
  // triggers and arrivals (`containers.doorApproach` / `clearance`). Crowns (the top rows the player
  // walks behind) must land on free dry ground too, so a prop never overlaps a wall it stands by.
  props: {
    seedSalt: 0x9a0b5e,
    spawnClearance: 6,
    sheets: ['industrial-props', 'street-props', 'junk', 'barriers', 'fences', 'military', 'woods-props', 'yard-props', 'decals', 'roadside-signs', 'vehicles', 'shore-props', 'cemetery'],
    families: [
      {
        // Corrugated containers, rust / olive / blue-grey, lying either way: a stack against a
        // warehouse's flank or along a yard's wall, in the three industrial chunks only, and rare.
        name: 'shipping-container', sheet: 'industrial-props', match: /^shipping-container-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Gas pump islands (two pumps on a concrete curb, intact or wrecked with one tipped over): one,
        // now and then two side by side, out front of a gas station's pump canopy, so only where one stands.
        name: 'gas-pump-island', sheet: 'street-props', match: /^gas-pump-island-/,
        where: { rooms: ['Town Center'] },
        buildings: ['buildings-gas-canopies'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.8, [PropAnchor.BUILDING_SIDE]: 0.2 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The gas station's price sign on its tall pole (faded, half its digits gone; or leaning with a
        // corner smashed out): one by the road out front of a pump canopy, else beside its flank.
        name: 'gas-price-sign', sheet: 'roadside-signs', match: /^gas-price-sign-/,
        where: { rooms: ['Town Center'] },
        buildings: ['buildings-gas-canopies'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The motel's roadside sign on its pole (dead neon MOTEL with strokes broken out; or leaning with a
        // corner smashed out): one by the road out front of a motel row or its office, else beside its flank.
        name: 'motel-sign', sheet: 'roadside-signs', match: /^motel-sign-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        buildings: ['buildings-motels', 'buildings-motel-offices'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The diner's roadside sign on its pole (dead neon EAT; or leaning, smashed, most strokes gone): one
        // by the road out front of a diner, else beside its flank.
        name: 'diner-sign', sheet: 'roadside-signs', match: /^diner-sign-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        buildings: ['buildings-diners'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Outdoor ice merchandisers (grimy off-white, blue ICE header; or pried open, door torn off):
        // at most one, against the side or south wall of a motel row, its office or a gas station kiosk.
        name: 'ice-machine', sheet: 'street-props', match: /^ice-machine/,
        where: { rooms: ['Town Center'] },
        buildings: ['buildings-motels', 'buildings-motel-offices', 'buildings-kiosks'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // Coin-op newspaper vending boxes (faded blue, red, mustard, green): now and then one, or two
        // side by side, by the walk out front of a diner, a storefront or a sidewalk newsstand.
        name: 'newspaper-box', sheet: 'street-props', match: /^newspaper-box-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        buildings: ['buildings-diners', 'buildings-shops', 'buildings-kiosks'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // Small cast-iron street lamps (painted, rusted, one bent by a crash), unlit: a few along the
        // painted paths of every town chunk, now and then two in a row down the same street.
        name: 'lamp-post-small', sheet: 'street-props', match: /^lamp-post-small/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, groupGap: 6,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // Galvanized street trash cans (lid on, open, knocked over, rusted): set out against a
        // building's south or side wall, now and then by a path, alone or two side by side.
        name: 'trash-can', sheet: 'street-props', match: /^trash-can-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.BUILDING_SOUTH]: 0.45, [PropAnchor.BUILDING_SIDE]: 0.35, [PropAnchor.PATH]: 0.2 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Box-shaped wheelie bins (faded green, slate grey), lid shut: wheeled out against a
        // building's south or side wall, alone or a pair side by side; sparser than the cans.
        name: 'trash-bin-box', sheet: 'street-props', match: /^trash-bin-box-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.BUILDING_SOUTH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Orange traffic cones (standing, grimy, one knocked over): a short row of two to four set
        // out beside a downtown or industrial path, a tile apart, a couple of rows per chunk.
        name: 'traffic-cone', sheet: 'street-props', match: /^traffic-cone-/,
        where: { regions: [Region.DOWNTOWN] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 2, max: 4 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Single worn car tires (two lying flat, one on its tread), dumped where tire piles will go:
      // three families for three contexts, as one family's `where` must match on every key.
      {
        // Industrial yards: against a warehouse flank or a yard wall, or loose on the open lot.
        name: 'tire-single-industrial', sheet: 'junk', match: /^tire-single-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.35, [PropAnchor.BUILDING_SIDE]: 0.3, [PropAnchor.OPEN]: 0.2, [PropAnchor.PATH]: 0.15 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The swamp: dumped in the open or by a path, a couple per chunk.
        name: 'tire-single-swamp', sheet: 'junk', match: /^tire-single-/,
        where: { regions: [Region.SWAMP] },
        anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The woods: rarely one by a road or trail.
        name: 'tire-single-forest-road', sheet: 'junk', match: /^tire-single-/,
        where: { regions: [Region.FOREST], areas: [AreaType.FOREST, AreaType.FOREST_PATH, AreaType.FIELD] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Piles of two tires (stacked, one leaning, one tipped on another), a tile from the loose
        // tires above wherever they landed, and rarer: at most one pile per chunk.
        name: 'tire-pile-2', sheet: 'junk', match: /^tire-pile-2-/,
        where: {},
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['tire-single-industrial', 'tire-single-swamp', 'tire-single-forest-road'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Piles of three tires (a flat stack, two heaps of 2×1): the junkyard end of the tire
        // dumps, beside the industrial loose tires or two-tire piles only, and rarer still.
        name: 'tire-pile-3', sheet: 'junk', match: /^tire-pile-3-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['tire-single-industrial', 'tire-pile-2'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Standalone creosote telephone poles (upright, one knocked leaning), no wires, 1×4 with only
      // the foot solid: two families, as one family's `where` must match on every key.
      {
        // Towns: a few down the painted paths, now and then two in a row a long block apart.
        name: 'telephone-pole-town', sheet: 'street-props', match: /^telephone-pole-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 8,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // The woods and fields: now and then one standing by a trail.
        name: 'telephone-pole-trail', sheet: 'street-props', match: /^telephone-pole-/,
        where: { regions: [Region.FOREST], areas: [AreaType.FOREST, AreaType.FOREST_PATH, AreaType.FIELD] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // Heaped garbage bags (dark-grey and olive, one 2×1 heap): dumped beside the street cans
        // and wheelie bins, or slumped against a building's south or side wall, in town chunks.
        name: 'trash-bag-pile', sheet: 'junk', match: /^trash-bag-pile-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.BUILDING_SOUTH]: 0.3, [PropAnchor.BUILDING_SIDE]: 0.2 },
        kin: ['trash-can', 'trash-bin-box'],
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Large 2×2 steel dumpsters (faded green, rust-blue), lids shut, either facing: two families,
      // as one family's `where` must match on every key (the industrial chunks are towns too).
      {
        // Towns: now and then one shoved against a building's side wall (the alley), less often its front.
        name: 'dumpster-town', sheet: 'street-props', match: /^dumpster-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Industrial yards: along a compound's wall or a warehouse flank, now and then a pair.
        name: 'dumpster-industrial', sheet: 'street-props', match: /^dumpster-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.55, [PropAnchor.BUILDING_SIDE]: 0.45 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Rusty ground-level AC condensers (faded off-white, grimy olive): set against a home's
        // or storefront's side wall, less often its front, one or two per town chunk.
        name: 'ac-condenser', sheet: 'street-props', match: /^ac-condenser-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // Wooden sawhorse road barricades (striped plank; east-west, north-south, one knocked over):
        // set out beside a town or industrial street, never on it, alone or two a tile apart, sparse.
        name: 'road-barricade', sheet: 'barriers', match: /^road-barricade-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Grey concrete jersey barriers (east-west 2×1, north-south 1×2, each whole or cracked):
      // two families, as one family's `where` must match on every key.
      {
        // Downtown and industrial streets: a short run beside the path, never on it, sparse.
        name: 'jersey-barrier-street', sheet: 'barriers', match: /^jersey-barrier-/,
        where: { regions: [Region.DOWNTOWN] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Inside a downtown or industrial compound, along its wall, off the gate.
        name: 'jersey-barrier-compound', sheet: 'barriers', match: /^jersey-barrier-/,
        where: { regions: [Region.DOWNTOWN] },
        anchors: { [PropAnchor.COMPOUND]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Cast-iron fire hydrants (chipped red, mustard yellow): one now and then beside a town
        // street, never on it, always alone — sparse, at most two per chunk.
        name: 'fire-hydrant', sheet: 'street-props', match: /^fire-hydrant-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A black wrought-iron railing round a church's or mausoleum's front churchyard (spear-topped
        // bars, a bay torn down now and then), its gate standing open in line with the door. Ahead of
        // the picket fences, which would otherwise take the church, and of the headstones, which then
        // stand inside it or beyond it. One to three a chunk, where the churchyard has room.
        name: 'iron-fence-churchyard', sheet: 'fences', match: /^iron-fence-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-churches', 'buildings-mausoleums'],
        anchors: { [PropAnchor.YARD]: 1 },
        yard: { style: 'iron-fence', gate: 'gate-horizontal', depth: { min: 2, max: 4 }, inset: 1, brokenChance: 0.08 },
        groups: { min: 1, max: 3 },
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT, Footing.NONE],
      },
      {
        // Weathered picket fences round the front yards of the suburb: from each front corner of a
        // house, south past its door approach and across, a gap in line with the door, now and then
        // a picket kicked out. Most houses in the residential chunk, where a yard fits. Ahead of the
        // street props that stand in a front strip (mailboxes, benches), so they find room round the
        // yard rather than on its fence line.
        name: 'picket-fence-yard', sheet: 'fences', match: /^picket-fence-/,
        where: { rooms: ['Residential South'] },
        anchors: { [PropAnchor.YARD]: 1 },
        // `inset` 1: where a bin stands at the house's corner, the side arm may stop a row short of it.
        // `Footing.NONE` too: a fence line may cross a path's or apron's ragged edge.
        yard: { style: 'picket-fence', depth: { min: 2, max: 4 }, inset: 1, brokenChance: 0.12 },
        groups: { min: 2, max: 4 },
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT, Footing.NONE],
      },
      {
        // Post-mounted suburban mailboxes (dark steel, sun-bleached blue-grey, one knocked leaning):
        // at the end of a house's walk, beside the path just south of it (else in its front yard),
        // in the residential chunk; roughly one per house (`spacing` keeps two off the same front).
        name: 'mailbox', sheet: 'street-props', match: /^mailbox-/,
        where: { rooms: ['Residential South'] },
        anchors: { [PropAnchor.BUILDING_PATH]: 0.8, [PropAnchor.BUILDING_FRONT]: 0.2 },
        groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // A 90s pedestal payphone under its steel hood, handset dangling: now and then one beside a
        // town street or against a building's side wall, always alone — rare, at most one per chunk.
        name: 'payphone', sheet: 'street-props', match: /^payphone-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // Stop signs and green street-name signs on galvanized posts (upright, or bent by an
        // impact): one or two beside a town street, always alone (`spacing` 2 — street edges are crowded).
        name: 'street-sign', sheet: 'street-props', match: /^(stop|street-name)-sign-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // Weathered park benches (slats on cast-iron ends; east-west 2×1, north-south 1×2): beside a
        // town street, or on the open ground / walk just south of a building, alone, one or two a chunk.
        name: 'bench', sheet: 'street-props', match: /^bench-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 0.5, [PropAnchor.BUILDING_PATH]: 0.25, [PropAnchor.BUILDING_FRONT]: 0.25 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A 3×3 bus-stop shelter (corrugated roof, bench inside, a cracked pane): beside a town
        // street (else open ground), rare — at most one per chunk, often none.
        name: 'bus-stop-shelter', sheet: 'street-props', match: /^bus-stop-shelter/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.BUILDING_PATH]: 0.2, [PropAnchor.OPEN]: 0.2 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Abandoned rusty wire shopping carts (standing 1×1, tipped on its side 2×1): two families,
      // as one family's `where` must match on every key.
      {
        // Towns: left in front of a building or out on open ground, alone, sparse.
        name: 'shopping-cart-town', sheet: 'street-props', match: /^shopping-cart-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.5, [PropAnchor.OPEN]: 0.3, [PropAnchor.BUILDING_SOUTH]: 0.2 },
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // The swamp: now and then a stray one dumped with the junk, beside the tires or in the open.
        name: 'shopping-cart-swamp', sheet: 'street-props', match: /^shopping-cart-/,
        where: { regions: [Region.SWAMP] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.OPEN]: 0.5 },
        kin: ['tire-single-swamp'],
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      // Rusty 55-gallon oil drums (a single 1×1, a 2×2 cluster of three): two families, as one
      // family's `where` must match on every key.
      {
        // Industrial yards: along a compound's wall, against a warehouse flank, or beside the
        // shipping containers, alone or two side by side.
        name: 'oil-drum-industrial', sheet: 'industrial-props', match: /^oil-drum-rusty$/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.35, [PropAnchor.BUILDING_SIDE]: 0.3, [PropAnchor.KIN]: 0.35 },
        kin: ['shipping-container'],
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The swamp: now and then one dumped with the junk (tires, carts) or out in the open.
        name: 'oil-drum-swamp', sheet: 'industrial-props', match: /^oil-drum-rusty/,
        where: { regions: [Region.SWAMP] },
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.OPEN]: 0.4 },
        kin: ['tire-single-swamp', 'shopping-cart-swamp'],
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Industrial yards: a 2×2 cluster of three drums, its own family so the single (which fits
        // far more spots) doesn't always win — beside the loose drums or the containers, else
        // against a compound's wall, at most one per chunk.
        name: 'oil-drum-cluster-industrial', sheet: 'industrial-props', match: /^oil-drum-rusty-cluster-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.COMPOUND]: 0.4 },
        kin: ['oil-drum-industrial', 'shipping-container'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Weathered wooden pallets: a stack of three (1×1, blocks) and one lying flat (1×1, no
      // collider, so it goes on `ground-decor` and is walked over). Industrial yards only.
      {
        // Stacks against a compound's or warehouse's wall, or beside the containers and drums.
        name: 'pallet-stack-industrial', sheet: 'industrial-props', match: /^pallet-stack-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.4, [PropAnchor.COMPOUND]: 0.3, [PropAnchor.BUILDING_SIDE]: 0.2, [PropAnchor.BUILDING_SOUTH]: 0.1 },
        kin: ['shipping-container', 'oil-drum-industrial', 'oil-drum-cluster-industrial'],
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A loose one dropped beside the stacks, the containers or the drums, else along a wall.
        name: 'pallet-flat-industrial', sheet: 'industrial-props', match: /^pallet-flat-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.COMPOUND]: 0.25, [PropAnchor.BUILDING_SIDE]: 0.15 },
        kin: ['pallet-stack-industrial', 'shipping-container', 'oil-drum-industrial'],
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      // Electrical gear (pad-mount transformer boxes 2×2, a caged substation 3×3 with its HIGH
      // VOLTAGE sign): two families, so the big cage doesn't crowd out the boxes. Industrial yards only.
      {
        // A transformer box against a warehouse flank or a compound's wall, now and then.
        name: 'transformer-box-industrial', sheet: 'industrial-props', match: /^transformer-box-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.COMPOUND]: 0.3, [PropAnchor.BUILDING_SOUTH]: 0.2 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The caged substation: inside a compound or beside a flank, else open ground, rare —
        // at most one per chunk, often none.
        name: 'substation-industrial', sheet: 'industrial-props', match: /^substation-caged$/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.5, [PropAnchor.BUILDING_SIDE]: 0.3, [PropAnchor.OPEN]: 0.2 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      // Above-ground pipe runs (rusty steel pipe surfacing through concrete collars: east-west 3×1 plain /
      // gate valve / leaking green sludge, north-south 1×2 plain / sludge, a 2×2 corner): short fixed
      // pieces, not a routed pipeline. Two families, so the sludge line stays with the pump houses.
      {
        // The sludge line: a short run (one piece, now and then two butted end to end) beside a pump
        // house / substation's flank or south wall, wherever one stands.
        name: 'pipe-run-pump-house', sheet: 'industrial-props', match: /^pipe-run-/,
        where: {},
        buildings: ['buildings-pumphouses'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Industrial yards: now and then a clean run along a compound's wall or a building's flank.
        name: 'pipe-run-industrial', sheet: 'industrial-props', match: /^pipe-run-(horizontal|valve-horizontal|vertical|corner)$/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.COMPOUND]: 0.5, [PropAnchor.BUILDING_SIDE]: 0.5 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Small steel lattice radio masts (full 1x4, medium 1x3, snapped halfway 1x2; only the pad
        // collides): one beside a radio shack's flank, now and then its south wall, wherever one stands.
        name: 'radio-mast-shack', sheet: 'industrial-props', match: /^radio-mast-/,
        where: {},
        buildings: ['buildings-radio'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.8, [PropAnchor.BUILDING_SOUTH]: 0.2 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      // Heaps of rusted scrap metal (sheet metal, pipes, hubcaps; two 2×2, one 2×1): the junkyard
      // filler. Two families, as one family's `where` must match on every key. Like every prop
      // they're placed before the boss, which then keeps off them.
      {
        // Industrial yards: beside the tire dumps and drums, else along a compound's wall or a flank.
        name: 'scrap-pile-industrial', sheet: 'junk', match: /^scrap-pile-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.COMPOUND]: 0.3, [PropAnchor.BUILDING_SIDE]: 0.2 },
        kin: ['tire-single-industrial', 'tire-pile-2', 'tire-pile-3', 'oil-drum-industrial', 'oil-drum-cluster-industrial'],
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The swamp: now and then one dumped with the junk (tires, carts, drums).
        name: 'scrap-pile-swamp', sheet: 'junk', match: /^scrap-pile-/,
        where: { regions: [Region.SWAMP] },
        anchors: { [PropAnchor.KIN]: 0.7, [PropAnchor.OPEN]: 0.3 },
        kin: ['tire-single-swamp', 'shopping-cart-swamp', 'oil-drum-swamp'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Crushed car stacks (2-3 baled car bodies, 3×2): industrial yards only, beside the scrap
        // heaps and tire dumps, else inside a compound's wall. Rare: at most one a chunk.
        name: 'crushed-car-stack-industrial', sheet: 'junk', match: /^crushed-car-stack-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.COMPOUND]: 0.4 },
        kin: ['scrap-pile-industrial', 'tire-pile-2', 'tire-pile-3'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      // Smoldering burn barrels (rusted drums, ash and embers in the mouth): where survivors warmed
      // their hands among the junk. Three families, as one family's `where` must match on every key.
      {
        // Industrial yards: beside the scrap heaps or drums, else along a compound's wall or a flank.
        name: 'burn-barrel-industrial', sheet: 'junk', match: /^burn-barrel-/,
        where: { rooms: ['Industrial Zone', 'Factory Grounds', 'Warehouse District'] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.COMPOUND]: 0.25, [PropAnchor.BUILDING_SIDE]: 0.25 },
        kin: ['scrap-pile-industrial', 'oil-drum-industrial'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Towns: beside the garbage bags, against a building's side wall, now and then by a path.
        name: 'burn-barrel-town', sheet: 'junk', match: /^burn-barrel-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.KIN]: 0.4, [PropAnchor.BUILDING_SIDE]: 0.4, [PropAnchor.PATH]: 0.2 },
        kin: ['trash-bag-pile'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The swamp: beside a scrap heap, else out in the open.
        name: 'burn-barrel-swamp', sheet: 'junk', match: /^burn-barrel-/,
        where: { regions: [Region.SWAMP] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.OPEN]: 0.5 },
        kin: ['scrap-pile-swamp'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // The junkyard (Industrial Zone's `junkyard` district, `CONFIG.districts`): its chain-link yard only
      // (`district`). Aisles of crushed car stacks (2-3 touching in an east-west row, `spacing` 2 keeping a
      // walkable aisle between rows), scrap heaps and tire piles beside them, burnt wrecks waiting for the
      // crusher, drums along the fence, a burn barrel and oil stains on the gravel.
      {
        name: 'crushed-car-stack-junkyard', sheet: 'junk', match: /^crushed-car-stack-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.COMPOUND]: 0.4 },
        groups: { min: 3, max: 5 }, groupSize: { min: 2, max: 3 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'wreck-junkyard', sheet: 'vehicles', match: /^(police-cruiser-burnt|ambulance-burnt|tractor-wreck)-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.OPEN]: 0.5, [PropAnchor.KIN]: 0.5 },
        kin: ['crushed-car-stack-junkyard'],
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'scrap-pile-junkyard', sheet: 'junk', match: /^scrap-pile-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.COMPOUND]: 0.4 },
        kin: ['crushed-car-stack-junkyard', 'wreck-junkyard'],
        groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'tire-pile-junkyard', sheet: 'junk', match: /^tire-(pile-2|pile-3|single)-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.COMPOUND]: 0.5 },
        kin: ['crushed-car-stack-junkyard', 'scrap-pile-junkyard'],
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'oil-drum-junkyard', sheet: 'industrial-props', match: /^oil-drum-rusty/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.COMPOUND]: 0.6, [PropAnchor.KIN]: 0.4 },
        kin: ['scrap-pile-junkyard'],
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'burn-barrel-junkyard', sheet: 'junk', match: /^burn-barrel-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.KIN]: 0.7, [PropAnchor.OPEN]: 0.3 },
        kin: ['scrap-pile-junkyard', 'oil-drum-junkyard'],
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'oil-stain-junkyard', sheet: 'decals', match: /^oil-stain-/,
        where: { rooms: ['Industrial Zone'] },
        district: 'junkyard',
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 3, max: 6 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 1,
      },
      {
        // Smoldering stone campfire rings (ash, charred logs): a survivor's camp out in the woods and
        // fields, on open ground or by a trail, never on pavement. Rare: at most one a chunk.
        name: 'campfire-ring-wild', sheet: 'junk', match: /^campfire-ring-/,
        where: { regions: [Region.FOREST, Region.SWAMP], areas: [AreaType.FOREST, AreaType.FOREST_PATH, AreaType.FIELD] },
        anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_DIRT, Footing.FULL_GRASS],
        spacing: 3,
      },
      {
        // Khaki and olive sandbag walls (straights, corners, end caps that join into runs): an
        // abandoned army checkpoint's firing positions — a short line, an L or a U whose front faces
        // the road beside it, open at the back. Where the army held the line: the Dead Zone, the eastern
        // outskirts, the factory edge and the military base (Fort Ridgeway). Rare: one per chunk where it fits.
        name: 'sandbag-emplacement', sheet: 'military', match: /^sandbag-wall-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.PATH]: 0.8, [PropAnchor.OPEN]: 0.2 },
        emplacement: {
          style: 'sandbag-wall',
          shapes: { [EmplacementShape.LINE]: 0.3, [EmplacementShape.L]: 0.3, [EmplacementShape.U]: 0.4 },
          length: { min: 3, max: 5 }, depth: { min: 2, max: 3 },
        },
        groups: { min: 1, max: 1 },
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Concertina wire on its stakes (2x1 east-west run, 1x2 north-south run, 1x1 single coil):
      // the same checkpoint chunks as the sandbags. Two families, as each wants its own anchor.
      {
        // A coil or two strung a free tile off the sandbag emplacement, guarding its flanks.
        name: 'concertina-wire-kin', sheet: 'military', match: /^concertina-wire-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['sandbag-emplacement'],
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // A short east-west run beside the road (never on it; the route check keeps it from closing
        // a way through): runs grow east, so only the east-west and single coils join one.
        name: 'concertina-wire-run', sheet: 'military', match: /^concertina-wire-(horizontal|single)$/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.PATH]: 0.8, [PropAnchor.OPEN]: 0.2 },
        groups: { min: 1, max: 2 }, groupSize: { min: 2, max: 3 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Wrecked battle tanks (olive or burnt-out, east-west 4x3 / north-south 3x4; only the hull
        // collides): the army's last stand, abandoned at the checkpoint chunks on open ground or by
        // the road. Very rare: at most one a chunk, most chunks none.
        name: 'tank-wreck', sheet: 'military', match: /^tank-wreck-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.OPEN]: 0.5, [PropAnchor.PATH]: 0.5 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      // Abandoned black-and-white police cruisers (east-west 3x2 / north-south 2x3, + burnt out on its
      // rims; the car's footprint collides). Two families, as one `where` must match on every key.
      {
        // Parked out front of a police station or beside its flank: one, now and then two side by side.
        name: 'police-cruiser-station', sheet: 'vehicles', match: /^police-cruiser-/,
        where: {},
        buildings: ['buildings-police'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.5, [PropAnchor.BUILDING_PATH]: 0.3, [PropAnchor.BUILDING_SIDE]: 0.2 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A burnt-out one left by a downtown road: at most one a chunk, most chunks none.
        name: 'police-cruiser-wreck', sheet: 'vehicles', match: /^police-cruiser-burnt-/,
        where: { regions: [Region.DOWNTOWN] },
        anchors: { [PropAnchor.PATH]: 1 },
        chance: 0.3,
        orientByPath: { ns: 'vertical', ew: 'horizontal' },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      // Fire engines (east-west 8x4 abandoned / wrecked, north-south 3x6 wrecked; the truck's footprint
      // collides), the outdoor kin of the fire station interior's bay trucks. Two families, as above.
      {
        // Left out on the apron before a fire station's bay doors, or on the road beside it: most
        // stations one, some none.
        name: 'fire-truck-station', sheet: 'vehicles', match: /^fire-truck-/,
        where: {},
        buildings: ['buildings-firestations'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.7, [PropAnchor.BUILDING_PATH]: 0.3 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A wreck abandoned along a Town Center road, at most one a chunk, most chunks none.
        name: 'fire-truck-wreck', sheet: 'vehicles', match: /^fire-truck-wrecked-/,
        where: { rooms: ['Town Center'] },
        anchors: { [PropAnchor.PATH]: 1 },
        orientByPath: { ns: 'vertical', ew: 'horizontal' },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // A flagpole with its faded, tattered US flag (still hoisted, or slipped to half-mast; 1x3, only the
        // pole's pad collides): one out front of a police station, fire station or barracks, else beside it.
        name: 'flagpole', sheet: 'street-props', match: /^flagpole-/,
        where: {},
        buildings: ['buildings-police', 'buildings-firestations', 'buildings-barracks'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.7, [PropAnchor.BUILDING_SIDE]: 0.3 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Boxy '90s ambulances (east-west 5x3 / north-south 2x5, + burnt out on its rims; the van's
      // footprint collides), the outdoor kin of the medical clinic. Two families, as above.
      {
        // Left out front of a clinic or at its side bay: most clinics one, some none.
        name: 'ambulance-clinic', sheet: 'vehicles', match: /^ambulance-/,
        where: {},
        buildings: ['buildings-clinics'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.5, [PropAnchor.BUILDING_PATH]: 0.2, [PropAnchor.BUILDING_SIDE]: 0.3 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A burnt-out one abandoned along a downtown road: at most one a chunk, most chunks none.
        name: 'ambulance-wreck', sheet: 'vehicles', match: /^ambulance-burnt-/,
        where: { regions: [Region.DOWNTOWN] },
        anchors: { [PropAnchor.PATH]: 1 },
        chance: 0.3,
        orientByPath: { ns: 'vertical', ew: 'horizontal' },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // A rusted '60s farm tractor wreck (east-west 3x3 / north-south 2x3; its footprint collides)
        // left beside a red barn's side or south wall, or out in the open field: at most one a chunk.
        name: 'tractor-wreck', sheet: 'vehicles', match: /^tractor-wreck-/,
        where: { rooms: ['Southern Fields'] },
        buildings: ['buildings-barns'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.3, [PropAnchor.BUILDING_SOUTH]: 0.2, [PropAnchor.OPEN]: 0.5 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A timber guard tower on braced legs (3x5; only the leg footprint collides, so you walk
        // past under the cabin): overlooking a checkpoint's sandbags, or standing inside a walled
        // compound in the same chunks. Very rare: at most one a chunk, most chunks none.
        name: 'guard-tower', sheet: 'military', match: /^guard-tower-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.KIN]: 0.7, [PropAnchor.COMPOUND]: 0.3 },
        kin: ['sandbag-emplacement'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Checkpoint boom gates (red / off-white striped arm lowered east-west 3x1 / north-south 1x3, each
      // + snapped, and raised 1x3; only the housing collides): two families, as one `where` must match on
      // every key. Beside the road, never on it, so a lowered arm never closes the way; the arm lies
      // across the road's heading (`orientByPath`: an east-west arm by a north-south road).
      {
        // By a guard shack's road, in the strip south of it: most shacks one, some none.
        name: 'boom-gate-shack', sheet: 'barriers', match: /^boom-gate-/,
        where: {},
        buildings: ['buildings-guardshacks'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.7, [PropAnchor.BUILDING_FRONT]: 0.3 },
        orientByPath: { ns: 'horizontal', ew: 'vertical' },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // At the abandoned checkpoints by the road: at most one a chunk, most chunks none.
        name: 'boom-gate-checkpoint', sheet: 'barriers', match: /^boom-gate-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.PATH]: 1 },
        orientByPath: { ns: 'horizontal', ew: 'vertical' },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Olive-drab squad tents (pitched east-west 3x2 / north-south 2x3, or collapsed 3x2; only
        // the canvas footprint collides): the checkpoint's billet, pitched by its sandbags, else
        // on open ground in the same chunks. Rare: at most one a chunk.
        name: 'army-tent', sheet: 'military', match: /^army-tent-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.OPEN]: 0.4 },
        kin: ['sandbag-emplacement'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Army searchlights on tripods (standing 1x2, only the tripod foot collides; toppled 2x1
        // with the lens smashed): sweeping the road from beside the checkpoint's sandbags, else
        // inside a walled compound in the same chunks. Rare: at most one a chunk.
        name: 'searchlight', sheet: 'military', match: /^searchlight-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.KIN]: 0.7, [PropAnchor.COMPOUND]: 0.3 },
        kin: ['sandbag-emplacement'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      // Military warning signs ("RESTRICTED AREA" 2x2 on two posts, the radiation trefoil 1x2 on one;
      // only the post feet collide): two families, as one `where` must match on every key.
      {
        // Posted beside the checkpoint's sandbags, by the road or inside a walled compound in the
        // same chunks. Sparse: at most one a chunk.
        name: 'warning-sign-checkpoint', sheet: 'military', match: /^warning-sign-/,
        where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway'] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.PATH]: 0.3, [PropAnchor.COMPOUND]: 0.2 },
        kin: ['sandbag-emplacement'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // The military base (Fort Ridgeway) holds more of the army's kit than a checkpoint: these add to the
      // checkpoint families above, which list it too.
      {
        // "RESTRICTED AREA" posted along the base's roads and inside its wall: one or two a chunk.
        name: 'warning-sign-base', sheet: 'military', match: /^warning-sign-restricted-/,
        where: { rooms: ['Fort Ridgeway'] },
        anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.COMPOUND]: 0.4 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 6,
      },
      {
        // Searchlights against the inside of the base's wall, covering the yard.
        name: 'searchlight-base', sheet: 'military', match: /^searchlight-/,
        where: { rooms: ['Fort Ridgeway'] },
        anchors: { [PropAnchor.COMPOUND]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 6,
      },
      {
        // A guard tower inside the base's wall.
        name: 'guard-tower-base', sheet: 'military', match: /^guard-tower-/,
        where: { rooms: ['Fort Ridgeway'] },
        anchors: { [PropAnchor.COMPOUND]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // A wrecked tank left on the motor pool's apron or by its flank.
        name: 'tank-wreck-motor-pool', sheet: 'military', match: /^tank-wreck-/,
        where: { rooms: ['Fort Ridgeway'] },
        buildings: ['buildings-motorpools'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.7, [PropAnchor.BUILDING_SIDE]: 0.3 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // Squad tents pitched on open ground outside the wall: the overflow billet.
        name: 'army-tent-base', sheet: 'military', match: /^army-tent-/,
        where: { rooms: ['Fort Ridgeway'] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Jersey barriers along the inside of the base's wall, off its gates.
        name: 'jersey-barrier-base', sheet: 'barriers', match: /^jersey-barrier-/,
        where: { rooms: ['Fort Ridgeway'] },
        anchors: { [PropAnchor.COMPOUND]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A radiation sign by the lab's surface head-house, beside its walk or its flank: most labs one.
        name: 'warning-sign-lab', sheet: 'military', match: /^warning-sign-radiation-/,
        where: {},
        buildings: ['buildings-lab'],
        anchors: { [PropAnchor.BUILDING_PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      // Waist-high dry-stacked fieldstone walls (straights, corners, end caps, walk-through rubble
      // gaps): old field boundaries along a trail or across open ground, a long line or an L — longer
      // than a sandbag run, open where stones have tumbled. Two styles, one family each, so a chunk's
      // wall is all one kind. Sparse: at most one a chunk.
      {
        // Small, closely fitted stones: the farmed fields.
        name: 'stone-wall-tight', sheet: 'fences', match: /^stone-wall-tight-/,
        where: { rooms: ['Outskirts East', 'Southern Fields'] },
        anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
        emplacement: {
          style: 'stone-wall-tight',
          shapes: { [EmplacementShape.LINE]: 0.5, [EmplacementShape.L]: 0.5 },
          length: { min: 5, max: 9 }, depth: { min: 3, max: 5 }, gapChance: 0.15,
        },
        groups: { min: 0, max: 1 },
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Big faceted boulders, mossier: the woods.
        name: 'stone-wall-chunky', sheet: 'fences', match: /^stone-wall-chunky-/,
        where: { rooms: ['Outskirts West', 'Pinewood Trail'] },
        anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
        emplacement: {
          style: 'stone-wall-chunky',
          shapes: { [EmplacementShape.LINE]: 0.5, [EmplacementShape.L]: 0.5 },
          length: { min: 5, max: 8 }, depth: { min: 3, max: 4 }, gapChance: 0.15,
        },
        groups: { min: 0, max: 1 },
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A farmer's post-and-rail fence (wooden stakes, two weathered planks, gaps where planks
        // have fallen): a paddock's side along a track or out in the fields — a line, an L, or a U
        // open at the back like a pen. At most one a chunk, in the farmed chunks.
        name: 'farm-fence', sheet: 'fences', match: /^farm-fence-/,
        where: { rooms: ['Outskirts East', 'Southern Fields'] },
        anchors: { [PropAnchor.PATH]: 0.5, [PropAnchor.OPEN]: 0.5 },
        emplacement: {
          style: 'farm-fence',
          shapes: { [EmplacementShape.LINE]: 0.3, [EmplacementShape.L]: 0.35, [EmplacementShape.U]: 0.35 },
          length: { min: 4, max: 8 }, depth: { min: 3, max: 5 }, gapChance: 0.12,
        },
        groups: { min: 0, max: 1 },
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A stack of split firewood (2x1) between two stakes: against a cabin's side or south wall in
        // the woods, now and then out in the open. At most one a chunk.
        name: 'firewood-forest', sheet: 'woods-props', match: /^firewood-stack-/,
        where: { regions: [Region.FOREST] },
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.4, [PropAnchor.BUILDING_SOUTH]: 0.3, [PropAnchor.OPEN]: 0.3 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A chopping block with its axe, a tile from the firewood wherever that landed.
        name: 'chopping-block-forest', sheet: 'woods-props', match: /^chopping-block-/,
        where: { regions: [Region.FOREST] },
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['firewood-forest'],
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // A walkable plank dock beside a boathouse: a run of 1x1 `dock-planks-*` deck pieces 3-5 tiles
      // straight out from the shore (half of them an L: 2-4 out, a corner, 1-3 on), one per chunk with a boathouse. The whole-pier objects
      // (`pier-planks-*`, 2x4 / 4x2, not walkable) are matched but no longer placed. Before the
      // rowboats, so it gets the boathouse's shore first.
      {
        name: 'dock-pier', sheet: 'shore-props', match: /^(pier|dock)-planks-/,
        deck: { style: 'dock-planks', length: { min: 3, max: 5 }, brokenChance: 0.2, turn: { chance: 0.5, first: { min: 2, max: 4 }, second: { min: 1, max: 3 } } },
        where: {},
        buildings: ['buildings-boathouses'],
        anchors: { [PropAnchor.WATER_EDGE]: 1 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.WATER],
        spacing: 2,
      },
      // Wooden rowboats at the shore of the woods' and swamp's lakes and rivers. Two families, as one
      // wants dry ground and the other water.
      {
        // Beached upright or flipped keel-up (4x2, the hull colliding), flush against the water.
        name: 'rowboat-shore', sheet: 'woods-props', match: /^rowboat-(beached|flipped)-/,
        where: { regions: [Region.FOREST, Region.SWAMP] },
        anchors: { [PropAnchor.WATER_EDGE]: 1 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Half sunk (3x2, no collider; the water blocks), afloat against the bank.
        name: 'rowboat-sunk', sheet: 'woods-props', match: /^rowboat-half-sunk-/,
        where: { regions: [Region.FOREST, Region.SWAMP] },
        anchors: { [PropAnchor.WATER_EDGE]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.WATER],
        spacing: 3,
      },
      // Tarp lean-tos (2x2, a blue tarp over a ridge pole on two forked sticks; intact or ripped): a
      // survivor's overflow shelter. Two families, as one stands by the scrap shanties wherever they are.
      {
        // Against a survivor scrap shanty's side or south wall, in any chunk that has one.
        name: 'tarp-lean-to-shanty', sheet: 'woods-props', match: /^tarp-lean-to/,
        where: {},
        buildings: ['buildings-shanties'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Left ripped out in the open woods and swamp, or by a trail: an abandoned camp. At most one a chunk.
        name: 'tarp-lean-to-wild', sheet: 'woods-props', match: /^tarp-lean-to-ripped$/,
        where: { regions: [Region.FOREST, Region.SWAMP] },
        anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
        chance: 0.15,
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Outdoor ground decals (1x1, no collider, so on `ground-decor` and walked over): dried blood,
      // old oil stains, scorch marks, newspaper litter and spent brass, on the roads, lots and dirt
      // yards of town and desert chunks. Open ground, path cells included; sparse.
      {
        name: 'decal-blood', sheet: 'decals', match: /^blood-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Where cars stood: roads, lots and the industrial yards.
        name: 'decal-oil-stain', sheet: 'decals', match: /^oil-stain-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED],
        spacing: 3,
      },
      {
        name: 'decal-scorch', sheet: 'decals', match: /^scorch-mark-/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 4,
      },
      {
        // Blown newspaper, now and then two sheets a tile apart.
        name: 'decal-newspaper', sheet: 'decals', match: /^newspaper-litter-/,
        where: { areas: [AreaType.TOWN] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
        footings: [Footing.PAVED, Footing.FULL_DIRT, Footing.FULL_GRASS],
        spacing: 2,
      },
      {
        // A firefight's brass, next to the blood now and then.
        name: 'decal-shell-casings', sheet: 'decals', match: /^shell-casings/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.KIN]: 0.5, [PropAnchor.OPEN]: 0.5 },
        kin: ['decal-blood'],
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // Shut street manholes, flush with the road (sheets/decals; the openable one is the `manhole`
        // interactable, `bunkerTemplates.sewers`). Downtown pavement (roads and
        // lots, path cells included) only, 0-2 a chunk.
        name: 'decal-manhole', sheet: 'decals', match: /^manhole-closed/,
        where: { regions: [Region.DOWNTOWN], areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED],
        spacing: 10,
      },
      {
        // Storm-drain grates (sheets/decals, models/drain-grates/; + rusted), flush with the pavement: walked over.
        // Any town's roads, sidewalks and lots, 0-3 a chunk, well apart.
        name: 'decal-storm-drain', sheet: 'decals', match: /^storm-drain-grate/,
        where: { areas: [AreaType.TOWN, AreaType.DESERT] },
        anchors: { [PropAnchor.OPEN]: 1 },
        groups: { min: 0, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED],
        spacing: 8,
      },
      // A sagging clothesline with faded rags between two rusted T-posts (2x1 east-west, 1x2
      // north-south): strung beside a trailer's or home's side wall, now and then off its south
      // wall. Three families, as one `where` must match on every key.
      {
        // The suburb's single-wides (its `trailer-park` district and street lots) first: one to three a chunk.
        name: 'clothesline-trailer', sheet: 'yard-props', match: /^clothesline-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-trailers'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.8, [PropAnchor.BUILDING_SOUTH]: 0.2 },
        groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The suburb's homes and the farm's home: at most one a chunk.
        name: 'clothesline-residential', sheet: 'yard-props', match: /^clothesline-/,
        where: { rooms: ['Residential South', 'Southern Fields'] },
        buildings: ['buildings-homes', 'buildings-homes-2'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.75, [PropAnchor.BUILDING_SOUTH]: 0.25 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The woods' cabins, shanties and single-wides: rarely one.
        name: 'clothesline-backwoods', sheet: 'yard-props', match: /^clothesline-/,
        where: { regions: [Region.FOREST], areas: [AreaType.FOREST] },
        buildings: ['buildings-trailers', 'buildings-cabins', 'buildings-shanties'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // A residential propane tank (2x1 east-west, off-white or rusted through) on block saddles:
      // set beside a trailer's, home's, cabin's or barn's side wall, now and then off its south wall.
      // Three families, as one `where` must match on every key.
      {
        // The suburb's single-wides first: one or two a chunk, mostly by a side wall.
        name: 'propane-tank-trailer', sheet: 'yard-props', match: /^propane-tank-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-trailers'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.9, [PropAnchor.BUILDING_SOUTH]: 0.1 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT, Footing.PAVED],
        spacing: 3,
      },
      {
        // The suburb's homes, and the farm's house and barn: at most one a chunk.
        name: 'propane-tank-residential', sheet: 'yard-props', match: /^propane-tank-/,
        where: { rooms: ['Residential South', 'Southern Fields'] },
        buildings: ['buildings-homes', 'buildings-homes-2', 'buildings-barns'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.8, [PropAnchor.BUILDING_SOUTH]: 0.2 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT, Footing.PAVED],
        spacing: 3,
      },
      {
        // The woods' cabins and single-wides: rarely one.
        name: 'propane-tank-backwoods', sheet: 'yard-props', match: /^propane-tank-/,
        where: { regions: [Region.FOREST], areas: [AreaType.FOREST] },
        buildings: ['buildings-trailers', 'buildings-cabins'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // A '90s satellite dish on a ground pole (1x2, grey or rusted; collides on the pole foot):
      // planted in a trailer's or home's yard, off its side or south wall. Three families, as one
      // `where` must match on every key.
      {
        // The suburb's single-wides first: one or two a chunk.
        name: 'satellite-dish-trailer', sheet: 'yard-props', match: /^satellite-dish-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-trailers'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
        groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The suburb's homes and the farm's house: at most one a chunk.
        name: 'satellite-dish-residential', sheet: 'yard-props', match: /^satellite-dish-/,
        where: { rooms: ['Residential South', 'Southern Fields'] },
        buildings: ['buildings-homes', 'buildings-homes-2'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // The woods' single-wides and cabins: rarely one.
        name: 'satellite-dish-backwoods', sheet: 'yard-props', match: /^satellite-dish-/,
        where: { regions: [Region.FOREST], areas: [AreaType.FOREST] },
        buildings: ['buildings-trailers', 'buildings-cabins'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 1 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A driveway basketball hoop on a pole (1x2, grey or rusted; collides on the pole foot): at the
        // edge of a detached garage's driveway out front, else beside its flank. At most one a chunk.
        name: 'basketball-hoop', sheet: 'yard-props', match: /^basketball-hoop-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-garages'],
        anchors: { [PropAnchor.BUILDING_FRONT]: 0.7, [PropAnchor.BUILDING_SIDE]: 0.3 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // Hay bales (square, stacked, round, a tall pyramid; fresh or rotted with mould) stacked against a
        // red barn's side or south wall, so only where one stands.
        name: 'hay-bale-barn', sheet: 'yard-props', match: /^field-hay-bale/,
        where: { rooms: ['Southern Fields'] },
        buildings: ['buildings-barns'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // The same bales left out in the fields: a small cluster in open ground or beside the farm track.
        name: 'hay-bale-field', sheet: 'yard-props', match: /^field-hay-bale/,
        where: { rooms: ['Southern Fields', 'Outskirts East'] },
        anchors: { [PropAnchor.OPEN]: 0.7, [PropAnchor.PATH]: 0.3 },
        groups: { min: 0, max: 2 }, groupSize: { min: 2, max: 3 }, groupGap: 1,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      {
        // A 2x1 galvanized stock tank (or rusted dry) beside a red barn's side or south wall: at most one.
        name: 'water-trough-barn', sheet: 'yard-props', match: /^field-water-trough-/,
        where: { rooms: ['Southern Fields'] },
        buildings: ['buildings-barns'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.BUILDING_SOUTH]: 0.5 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // A scarecrow (standing, rotted and slumped, or fallen) beside a greenhouse or red barn, else out in
        // the open field: at most one a chunk.
        name: 'scarecrow-field', sheet: 'yard-props', match: /^scarecrow/,
        where: { rooms: ['Southern Fields'] },
        buildings: ['buildings-greenhouses', 'buildings-barns'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.OPEN]: 0.5 },
        groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 3,
      },
      // Headstones (limestone / granite rounded tablets and crosses, one snapped, one tipped) in the
      // churchyard: the first rows down a church's or mausoleum's side wall or along its south wall, a
      // free tile between stones, then more rows out in the grass beside them (`gravestone-row`).
      {
        name: 'gravestone-churchyard', sheet: 'cemetery', match: /^gravestone-/,
        where: { rooms: ['Residential South'] },
        buildings: ['buildings-churches', 'buildings-mausoleums'],
        anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
        groups: { min: 1, max: 3 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        name: 'gravestone-row', sheet: 'cemetery', match: /^gravestone-/,
        where: { rooms: ['Residential South'] },
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['gravestone-churchyard'],
        groups: { min: 1, max: 3 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 2,
      },
      {
        // A 2x1 / 1x2 open grave (pit, spoil heap, shovel; collides) or a fresh / sunken grave mound
        // (walk-over) among the headstone rows: 0-2 a chunk.
        name: 'grave-churchyard', sheet: 'cemetery', match: /^(open-grave|grave-mound)-/,
        where: { rooms: ['Residential South'] },
        anchors: { [PropAnchor.KIN]: 1 },
        kin: ['gravestone-churchyard', 'gravestone-row'],
        groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
        footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
        spacing: 1,
      },
    ],
  },

  // Buildings — square shells stamped from the `building-and-door` nine-slice.
  //
  // Square and at least 3×3 because that is the smallest footprint the nine-slice can
  // draw: every cell of a 3×3 is a corner or an edge, and anything larger just repeats
  // the middle row and column. There are no interiors yet, so the roof fill is solid
  // and a door is decoration — the tile that marks where an entrance will go.
  // How many a chunk gets, and how many storeys, is its area type's (`areaTypes[area].structures`).
  buildings: {
    size: { min: 3, max: 7 },
    // Free tiles kept around a building, so two never share a wall and the player can
    // always walk round one.
    spacing: 2,
    doorChance: 0.65,
    // Street lots (`rooms[].lots`, `streetSpots`): how many rows past its `spacing` ring a building's road may run.
    streetReach: 2,
    // Yard walls paired with a building (`pairCompoundWalls`): a compound whose courtyard holds a sheet building
    // of one of these sheets rolls its wall from that entry (`structures.walls`' shape; absent `damage` /
    // `overgrown` are the chunk's) instead of the chunk's. `rooms[].yardWalls` (one entry) overrides it per chunk.
    // From the Walls table in .dev/features/FEATURE-OUTDOOR-BUILDINGS.md.
    yardWalls: {
      'buildings-cabins': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
      'buildings-ranger': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
      'buildings-outhouses': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
      'buildings-shanties': { materials: { concrete: 1, brick: 1 }, damage: 'heavy' },
      'buildings-homes': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
      'buildings-homes-2': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
      'buildings-garages': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
      'buildings-sheds': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
      'buildings-trailers': { materials: { hedge: 1, concrete: 1 }, damage: 'partial' },
      'buildings-churches': { materials: { stone: 3, brick: 1 }, damage: 'partial', overgrown: 0.5 },
      'buildings-mausoleums': { materials: { stone: 3, brick: 1 }, damage: 'partial', overgrown: 0.5 },
      'buildings-shops': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
      'buildings-diners': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
      'buildings-motels': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
      'buildings-motel-offices': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
      'buildings-gunshops': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
      'buildings-police': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
      'buildings-firestations': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
      'buildings-clinics': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
      'buildings-gas': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-gas-canopies': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-kiosks': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-concrete': { materials: { concrete: 3, brick: 1 }, damage: 'heavy' },
      'buildings-warehouses': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
      'buildings-autoshops': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
      'buildings-pumphouses': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
      'buildings-barns': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
      'buildings-greenhouses': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
      'buildings-silos': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
      'buildings-boathouses': { materials: { stone: 1, hedge: 1 }, damage: 'heavy', overgrown: 0.6 },
      // Military: concrete only.
      'buildings-bunkers': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-blast-bunkers': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-quonsets': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-barracks': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-radio': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-motorpools': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-guardshacks': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-lab': { materials: { concrete: 1 }, damage: 'heavy' },
      'buildings-vents': { materials: { concrete: 1 }, damage: 'heavy' },
    },
    // Sheet buildings: whole building sprites from tools/outdoor-building-generator, placed where an
    // area type's `structures.art` rolls the sheet (`placeSheetBuilding`). Per sheet, weights of the
    // variant's model, facing, height and condition (`<model>-<facing>-h<height>-<condition>` in the sheet
    // JSON). Only a south facing has a door; the turned ones are facades.
    // Opt-in layer conditions (`fortified-1/-2` survivors / overrun, `mossy-1/-2` north-side
    // roof moss) are rolled like any other; a sheet too full for them names its overflow sheet in `layers`.
    sheets: {
      'buildings-cabins': {
        models: { 'cabins-cabin': 3, 'cabins-cabin-shed': 2 },
        // Per model `interiorKind`: the two-box cabin's door leads into the cabin with its side shed.
        interiorKinds: { 'cabins-cabin-shed': 'cabin-shed' },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 3, 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3, 'mossy-1': 1, 'mossy-2': 0.5 },
        // An outhouse beside the cabin (`companions`: sheet -> chance, placed `spacing` off its side or back).
        companions: { 'buildings-outhouses': 0.6, 'buildings-sheds': 0.3 },
      },
      // Survivor scrap shanties (3x2 h1, plywood / corrugated / tarp): forest clearings, now and then Residential South.
      // TODO(swamp): add to Southern Fields' `rooms[].art`.
      'buildings-shanties': {
        models: { 'shanties-shanty-ply': 1, 'shanties-shanty-tarp': 1 },
        // Both models' doors lead into the one cramped shanty room (`CONFIG.shantyInteriors`).
        interiorKind: 'shanty',
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      },
      // '90s single-wide trailers (6x2 h1, enterable from the south): off-white brown band, off-white blue band,
      // faded tan with a rusted roof; and one tipped over onto its front (6x1 h2 facade, door: null). Residential
      // South and forest edges (`art`). Standing ones are h1 only, the tipped one h2 only: a missing combination
      // re-rolls, so it turns up ~1 in 7. And Residential South's `trailer-park` district (`CONFIG.districts`).
      'buildings-trailers': {
        models: { 'trailers-trailer-cream': 2, 'trailers-trailer-white': 2, 'trailers-trailer-rusted': 2, 'trailers-trailer-tipped': 2 },
        interiorKind: 'trailer',
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 2, 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      },
      // Ranger station (tan boards, tin gable) and hunting cabin (brown boards, shake gable), 4x3 h2: Pinewood
      // Trail's lot beside the clearing (FOREST_PATH `trail.lot`), so south facing only (the lot fits a 4x6 sprite).
      'buildings-ranger': {
        models: { 'ranger-station': 1, 'ranger-hunting-cabin': 1 },
        // Both models' doors lead into the ranger station suite (`CONFIG.rangerInteriors`).
        interiorKind: 'ranger-station',
        facings: { S: 1 },
        heights: { 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
      },
      // Outhouses (1x1 facades): only ever a companion of a cabin or a barn.
      'buildings-outhouses': {
        models: { 'outhouses-outhouse-tin': 2, 'outhouses-outhouse-rust': 2, 'outhouses-outhouse-tar': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      },
      // Red farm barns: small gambrel, medium gambrel, medium arched (Southern Fields).
      'buildings-barns': {
        models: { 'barns-barn-small': 3, 'barns-barn-medium': 2, 'barns-barn-arched': 2 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1, 3: 1 },   // small is h2 only, medium / arched h3 only: placeSheetBuilding re-rolls a missing variant
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
        companions: { 'buildings-outhouses': 0.4, 'buildings-sheds': 0.5, 'buildings-silos': 0.5 },
        // Every model's door leads into the stall-row barn (`CONFIG.barnInteriors`).
        interiorKind: 'barn',
      },
      // Farm silos (2x2 h3 facades, round: S only): galvanized grain bin, concrete-stave silo, wooden water tank
      // on a pump house. A companion of a barn, and the `farmstead` district (`CONFIG.districts`).
      'buildings-silos': {
        models: { 'silos-silo-bin': 2, 'silos-silo-stave': 1, 'silos-water-tank': 1 },
        facings: { S: 1 },
        heights: { 3: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2 },
      },
      // Abandoned boathouses (4x3 h1, enterable from the land end): rusted tin gable, silvered-plank shake gable,
      // rusted tin lean-to; the boat bay is on the north (water) end. `anchor: 'water-north'`: stood on the shore
      // with the water directly north of the footprint, under its roof rows (`shoreSpots`), so S facing only; with
      // no shore in the chunk it is not placed at all. Southern Fields' ponds, The Dead Zone's river (`rooms[].art`).
      'buildings-boathouses': {
        models: { 'boathouses-boathouse-tin': 2, 'boathouses-boathouse-shake': 2, 'boathouses-boathouse-leanto': 1 },
        // Every model's door leads into the boathouse with its wet slip (`CONFIG.boathouseInteriors`).
        interiorKind: 'boathouse',
        anchor: 'water-north',
        facings: { S: 1 },
        heights: { 1: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
      },
      // Farm greenhouses (4x3 h1, enterable from the south): white-framed glass gable, polycarbonate hoop house
      // (Southern Fields). No burnt variant: `damaged` is the shattered-glass one.
      'buildings-greenhouses': {
        models: { 'greenhouses-greenhouse-glass': 1, 'greenhouses-greenhouse-poly': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 2, collapsed: 1 },
        // Both models' doors lead into the planter-row greenhouse (`CONFIG.greenhouseInteriors`).
        interiorKind: 'greenhouse',
      },
      // Suburban homes, split over two sheets by shape: box + L, then T + house-with-garage.
      'buildings-homes': {
        models: { 'homes-box-cream': 2, 'homes-box-grey': 2, 'homes-box-green': 2, 'homes-l-cream': 1, 'homes-l-grey': 1, 'homes-l-green': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1, 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
        // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
        layers: 'buildings-homes-layers',
        companions: { 'buildings-sheds': 0.3 },   // a backyard shed beside or behind the house
        // The h2 (two-storey) variants' doors lead into the two-story house (`CONFIG.house2StoryInteriors`).
        heightKinds: { 2: 'house-2story' },
      },
      'buildings-homes-2': {
        models: { 'homes-t-cream': 1, 'homes-t-grey': 1, 'homes-t-green': 1, 'homes-garage-cream': 1, 'homes-garage-grey': 1, 'homes-garage-green': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1, 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
        // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
        layers: 'buildings-homes-2-layers',
        companions: { 'buildings-sheds': 0.3 },   // a backyard shed beside or behind the house
        // The h2 (two-storey) variants' doors lead into the two-story house (`CONFIG.house2StoryInteriors`).
        heightKinds: { 2: 'house-2story' },
      },
      // Detached garages, 1-car 3x3 and 2-car 5x3 (Residential South, rarer than homes). Roll-up door down =
      // facade (no door); `*-open-*` = the door run up, enterable. TODO: stand them beside a home (a
      // `companions` roll drops the companion's door, so an open garage would lose its interactable).
      'buildings-garages': {
        models: {
          'garages-1car-cream': 2, 'garages-1car-grey': 2, 'garages-1car-green': 2, 'garages-1car-tin': 1, 'garages-1car-open-grey': 2,
          'garages-2car-cream': 1, 'garages-2car-grey': 1, 'garages-2car-green': 1, 'garages-2car-open-cream': 1,
        },
        interiorKind: 'garage',
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1 },
      },
      // Sheds (2x2 h1 facades, door art only): wooden (plank, cream, grey gambrel, green), urban (cinder block
      // flat tar, galvanized steel) and an abandoned rusted lean-to. Residential South `rooms[].art`, and a
      // companion of homes, cabins (woods) and barns (farm).
      'buildings-sheds': {
        models: {
          'sheds-wood-plank': 2, 'sheds-wood-cream': 2, 'sheds-wood-grey': 2, 'sheds-wood-green': 2,
          'sheds-urban-cinder': 1, 'sheds-urban-metal': 2, 'sheds-abandoned-rust': 2,
        },
        facings: { S: 2, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
      },
      // War-torn concrete (The Dead Zone, Outskirts East, Factory Grounds): standing blocks (h2-h3, all six
      // conditions, enterable from the south), shelled ruins (h2-h3, intact / burnt, facades) and leftover
      // foundations (h1, S, intact / abandoned, a walk-in slab). Missing combinations re-roll, so the
      // foundations' weight makes up for their single facing and height.
      // Steel warehouses (6x4 h2: galvanized, two-bay blue, barrel-roof tan, green hall + block office) and a
      // small rusted steel garage (4x3 h2), enterable from the south by the person / office door (roll-ups are art).
      // Industrial Zone, Warehouse District, Factory Grounds `rooms[].art`.
      'buildings-warehouses': {
        models: {
          'warehouses-galv': 2, 'warehouses-blue': 2, 'warehouses-barrel-tan': 2, 'warehouses-green-office': 2, 'warehouses-garage-rust': 2,
        },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        companions: { 'buildings-pumphouses': 0.3 },   // a pump house / substation beside the warehouse
        // The doors lead into a warehouse (`CONFIG.warehouseInteriors`); the small rusted garage into a garage, the
        // blue two-bay hall into a factory floor (`CONFIG.factoryInteriors`).
        interiorKind: 'warehouse',
        interiorKinds: { 'warehouses-garage-rust': 'garage', 'warehouses-blue': 'factory' },
      },
      'buildings-concrete': {
        models: {
          'concrete-small-block': 3, 'concrete-medium-block': 3,
          'concrete-small-shelled': 2, 'concrete-small-gutted': 2, 'concrete-medium-shelled': 2, 'concrete-medium-blown': 2, 'concrete-medium-stub': 2,
          'concrete-foundation': 8, 'concrete-foundation-small': 8,
        },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1, 2: 2, 3: 2 },
        conditions: { intact: 3, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 2, collapsed: 1 },
        // The two standing blocks' doors lead into a shelled-out ruin (`CONFIG.ruinInteriors`); the shells are facades.
        interiorKind: 'ruin',
      },
      // Small-town Gothic Revival chapels (5x6 h2 nave, h3 corner bell tower with a spire, enterable by the nave's front
      // door): white clapboard, fieldstone, red brick, and a shelled fieldstone one with its spire snapped off (no
      // intact variant: re-rolls). Residential South `rooms[].art`; `perChunk: 1` caps it at one per chunk
      // (placeBuildings re-rolls the art). TODO: stand it on the chunk's edge.
      'buildings-churches': {
        models: { 'churches-chapel-white': 2, 'churches-chapel-stone': 1, 'churches-chapel-brick': 2, 'churches-chapel-ruined': 1 },
        perChunk: 1,
        interiorKind: 'church',
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        companions: { 'buildings-mausoleums': 0.8 },   // a family mausoleum in the churchyard, beside or behind it
      },
      // Gothic family mausoleums (3x3 h1-h2): granite front gable, fieldstone hip, flat limestone (sealed facades) and the
      // granite one with its bronze door standing open (enterable from the south). Only ever a companion of a church.
      // And the `cemetery` district (`CONFIG.districts`). The open door leads into the one-room crypt (`CONFIG.mausoleumInteriors`).
      'buildings-mausoleums': {
        models: { 'mausoleums-granite': 3, 'mausoleums-fieldstone': 2, 'mausoleums-flat': 2, 'mausoleums-open': 2 },
        interiorKind: 'mausoleum',
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 2, 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, collapsed: 1 },
      },
      // Cold War concrete pillboxes (3x3) and bunkers (5x3), h1 facades with firing slits, no doors: standing
      // (intact / abandoned / damaged / burnt) and blasted by `ruin_edge` (intact / abandoned-1 / burnt; missing
      // combinations re-roll). The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via
      // `rooms[].art`, and the `military-base` district (`CONFIG.districts`).
      'buildings-bunkers': {
        models: { 'bunkers-pillbox-small': 3, 'bunkers-bunker-medium': 3, 'bunkers-pillbox-small-blasted': 2, 'bunkers-bunker-medium-blasted': 2 },
        facings: { S: 3, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 1 },
      },
      // The one enterable bunker: a Cold War 4x3 h1 concrete entrance bunker, its olive-drab steel blast door (shut in
      // every condition) the only way in. Standing (intact / abandoned / damaged / burnt) and SE end blasted
      // (intact / abandoned-1 / burnt; missing combinations re-roll). S-heavy facings so the door is usually real.
      // The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via `rooms[].art`; the blast door
      // leads into the armory (`CONFIG.armoryInteriors`).
      'buildings-blast-bunkers': {
        models: { 'blast-bunkers-blast-bunker': 3, 'blast-bunkers-blast-bunker-blasted': 1 },
        facings: { S: 6, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 1 },
        interiorKind: 'armory',
      },
      // '90s independent auto repair shops (6x3 h1, enterable from the south by the office door; roll-up bays are art,
      // one run up on a dark, oil-stained bay): white-painted block (2 bays), red brick under a tin lean-to + flat office,
      // blue-grey painted block (1 wide bay). Industrial Zone (warehouses 3 : autoshops 1.5 : template 0.5) and Warehouse
      // District (0.5) `rooms[].art`. The office door leads into an auto repair shop (`CONFIG.autoShopInteriors`).
      'buildings-autoshops': {
        models: { 'autoshops-block-white': 2, 'autoshops-brick-shed': 2, 'autoshops-block-blue': 2 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        interiorKind: 'auto-shop',
      },
      // WWII / Cold War corrugated steel Quonset huts (4x6 h2, the door in the south end wall): galvanized with a
      // plywood end wall, olive-drab with an entry vestibule, rusted with a patched galvanized end (no collapsed:
      // its fallen beams are timber). The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via
      // `rooms[].art`; doors lead into `quonsetInteriors`; and the `military-base` district.
      'buildings-quonsets': {
        models: { 'quonsets-quonset-galv': 2, 'quonsets-quonset-olive': 2, 'quonsets-quonset-rust': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
        interiorKind: 'quonset',
      },
      // Cold War single-storey Army barracks (8x3 h1, one south entry door over a concrete stoop): white clapboard and
      // olive-drab clapboard under shallow tin gables with a turbine vent row, grey cinder block under a flat tar roof.
      // Outskirts East and The Dead Zone `rooms[].art` 0.5; doors lead into `barracksInteriors`; and the `military-base` district.
      'buildings-barracks': {
        models: { 'barracks-barracks-white': 2, 'barracks-barracks-olive': 2, 'barracks-barracks-block': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-2': 0.3 },
        interiorKind: 'barracks',
        // The flat-roofed cinder-block model stands in for the mess hall (no mess hall building yet).
        interiorKinds: { 'barracks-barracks-block': 'mess-hall' },
      },
      // Cold War comms huts (3x3 h1, the steel door in the south wall): olive-painted cinder block, olive corrugated
      // steel, bare grey block; cables down the front into a junction box, flat tar roof with an antenna mast, a
      // satellite dish, solar panels and a steel water tank (no collapsed: re-rolls). The checkpoint chunks
      // (Outskirts East, The Dead Zone) via `rooms[].art` 0.4, `perChunk: 1`; doors lead into `radioShackInteriors`.
      // And the `military-base` district (`CONFIG.districts`).
      'buildings-radio': {
        models: { 'radio-radio-block': 2, 'radio-radio-steel': 2, 'radio-radio-grey': 1 },
        perChunk: 1,
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, 'fortified-2': 0.3 },
        interiorKind: 'radio-shack',
      },
      // Checkpoint guard shacks (2x2 h1 facades: olive steel booth, cinder-block booth, white plywood booth, each
      // under a slab roof overhanging all round, windows on every side). `anchor: 'opening'`: beside a link's road
      // just inside the playable edge (`openingSpots`), else anywhere. The gate arm is a world object, not placed here.
      'buildings-guardshacks': {
        models: { 'guardshacks-guardshack-steel': 2, 'guardshacks-guardshack-block': 2, 'guardshacks-guardshack-ply': 1 },
        anchor: 'opening',
        perChunk: 2,
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      },
      // US Army motor pool maintenance sheds (6x4 h2, ribbed steel on a block knee wall, vehicle bays as art, the
      // steel person door south): olive-drab under a galvanized gable (3 bays), galvanized under a low barrel (2 wide
      // bays), olive-drab under a rusted gable (2 open bays) (no collapsed: re-rolls). Outskirts East and The Dead
      // Zone `rooms[].art` 0.5, Factory Grounds 0.3; doors lead into the motor pool garage (`motorPoolInteriors`).
      // And the `military-base` district (`CONFIG.districts`).
      'buildings-motorpools': {
        models: { 'motorpools-olive-gable': 2, 'motorpools-galv-barrel': 2, 'motorpools-olive-rust': 1 },
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
        interiorKind: 'motor-pool',
      },
      // The underground lab's surface head-house (4x4 h2, an unmarked '90s government building: poured concrete, tan
      // precast panels, concrete with an entry vestibule; a steel double door south under a concrete hood). One per
      // world: The Dead Zone's `rooms[].landmarks`, S facing only so the door is real. No collapsed (slab roofs).
      // Its door leads into the lab surface-entrance building (`labEntranceInteriors`), whose vault stair well leads
      // down to the blast-door vestibule (`vestibuleInteriors`); TODO(lab): the vestibule's sealed door to Level 1.
      'buildings-lab': {
        models: { 'labs-lab-concrete': 1, 'labs-lab-panel': 1, 'labs-lab-vestibule': 1 },
        perChunk: 1,
        facings: { S: 1 },
        heights: { 2: 1 },
        conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 0.5 },
        companions: { 'buildings-vents': 0.9 },   // a ventilation-shaft housing beside or behind the head-house
        interiorKind: 'lab-entrance',
      },
      // Ventilation-shaft housings over the underground lab (2x2 h1 facades, no door): poured concrete with louvred
      // grilles, louvred galvanized steel on a concrete curb, tan precast panels with a steel maintenance door; a flat
      // concrete roof with one big exhaust fan and whirlybirds (no collapsed: re-rolls). A companion of the lab
      // head-house (0.9), and The Dead Zone / Outskirts East `rooms[].art` 0.3.
      'buildings-vents': {
        models: { 'vents-vent-concrete': 2, 'vents-vent-louvred': 2, 'vents-vent-panel': 1 },
        facings: { S: 3, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      },
      // Sludge-line pump houses and a substation house (3x3 h1, a steel door cell south; E/W/N facades): red brick under a
      // shallow tin gable, cinder block under a flat tar slab (both with the main out of the wall into the ground), poured
      // concrete with a gravel roof and a wide door (no collapsed for the slab roofs: re-rolls). Industrial Zone and
      // Factory Grounds `rooms[].art` 0.5, Southern Fields (swamp edge) 0.3, and a companion of warehouses (0.3); doors
      // lead into `pumpHouseInteriors`.
      'buildings-pumphouses': {
        models: { 'pumphouses-pumphouse-brick': 2, 'pumphouses-pumphouse-block': 2, 'pumphouses-substation-concrete': 1 },
        facings: { S: 3, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        interiorKind: 'pump-house',
      },
      // '90s main-street storefronts (one base, 8 skins; 4x3 video rental / pawn / liquor / office, 6x3 arcade /
      // laundromat / pharmacy / restaurant), each a 1-storey (`-1`, h1) and a 2-storey (`-2`, h2) model: a missing
      // model + height re-rolls. Enterable by the front door, facing the street (S-heavy). Town Center `rooms[].art`.
      'buildings-shops': {
        models: {
          'shops-video-1': 1, 'shops-video-2': 1, 'shops-pawn-1': 1, 'shops-pawn-2': 1,
          'shops-liquor-1': 1, 'shops-liquor-2': 1, 'shops-office-1': 1, 'shops-office-2': 1,
          'shops-arcade-1': 1, 'shops-arcade-2': 1, 'shops-laundromat-1': 1, 'shops-laundromat-2': 1,
          'shops-pharmacy-1': 1, 'shops-pharmacy-2': 1, 'shops-restaurant-1': 1, 'shops-restaurant-2': 1,
        },
        interiorKind: 'storefront',
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 1: 1, 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
        // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
        layers: 'buildings-shops-layers',
        // A newsstand / food stand / booth beside the storefront (`buildings-kiosks`).
        companions: { 'buildings-kiosks': 0.3 },
      },
      // '90s sidewalk kiosks (facades, steel booths under a tin lid): a green newsstand with an open front and magazine
      // racks and a white hot-dog / coffee stand under a striped awning (2x1, S / N only: 2x2 sprites), a red ticket
      // booth and a yellow key-cutting booth (1x1, all facings) (no collapsed: re-rolls). A companion of storefronts
      // (0.3, beside the shop), and Town Center `rooms[].art` 0.3 with `anchor: 'opening'`: beside a link's road just
      // inside the playable edge, else anywhere. TODO: no sidewalk / path-edge lots inside a chunk yet.
      'buildings-kiosks': {
        models: { 'kiosks-newsstand-green': 3, 'kiosks-hotdog-white': 2, 'kiosks-ticket-red': 1, 'kiosks-keys-yellow': 1 },
        anchor: 'opening',
        perChunk: 2,
        facings: { S: 6, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      },
      // '50s stainless diners as they stand in the '90s (6x3 h1, the real door in the south front): a flat-roof roadside
      // diner (red stripe, glass-block door surround), the same with a projecting 2x1 glass-block vestibule (teal), and a
      // barrel-roof railcar diner with a dead-neon sign board on its crown (no collapsed: re-rolls). Town Center
      // `rooms[].art` 0.6, `perChunk: 1`; the door leads into a diner (`CONFIG.dinerInteriors`).
      // TODO: roadside placement along chunk-link roads (no road-edge lots yet).
      'buildings-diners': {
        models: { 'diners-diner-flat': 2, 'diners-diner-vestibule': 2, 'diners-diner-railcar': 2 },
        perChunk: 1,
        facings: { S: 6, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        interiorKind: 'diner',
      },
      // '90s small-town gun shops (4x3 h1, enterable by the barred front door): brown brick with a black steel grille
      // door, white-painted block sporting goods with a green awning, and a red brick one survivors fortified (windows
      // plated with scrap, sandbags on the roof). A high-value loot landmark: Town Center `rooms[].art` 0.5,
      // `perChunk: 1`; the door leads into the gun shop interior (`CONFIG.gunShopInteriors`, the locked back cage).
      'buildings-gunshops': {
        models: { 'gunshops-brick': 2, 'gunshops-sporting': 2, 'gunshops-fortified': 1 },
        perChunk: 1,
        interiorKind: 'gun-shop',
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      },
      // '90s small-town police stations (6x4 h2, enterable by the front door): red brick with a recessed glass entry
      // under a concrete hood and a rooftop flagpole, tan-painted block with an east entry under a canopy on posts, and
      // an older buff-brick one under a shingle mansard. Town Center `rooms[].art` 1 (the 6x4 lot often won't fit),
      // `perChunk: 1`; the door leads into the police station interior (`CONFIG.policeInteriors`).
      // '60s roadside motor court rooms as they stand in the '90s (8x3 h1 room row: five rooms under a covered walkway, the
      // middle room's door the real one, the rest art): cream stucco / turquoise doors, white-painted block / red doors,
      // mint stucco / brown doors. Town Center `rooms[].art` 0.5, `perChunk: 1`; the door leads into a motel room
      // (`CONFIG.motelInteriors`), and the office unit stands beside the row (`companions`). TODO: roadside placement
      // along chunk-link roads (no road-edge lots yet).
      'buildings-motels': {
        models: { 'motels-motel-stucco': 2, 'motels-motel-block': 2, 'motels-motel-mint': 1 },
        perChunk: 1,
        interiorKind: 'motel',
        facings: { S: 6, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        companions: { 'buildings-motel-offices': 0.9 },
      },
      // The motel office unit (3x3 h1, enterable by the glass door): flat tar roof with a satellite dish and a faded red
      // sign board, or a shingle mansard with a blue sign over the door. Only a `companions` entry of `buildings-motels`;
      // its door leads into the motel office (`CONFIG.motelOfficeInteriors`) after the row's door has first call.
      'buildings-motel-offices': {
        models: { 'motels-office-flat': 1, 'motels-office-mansard': 1 },
        interiorKind: 'motel-office',
        facings: { S: 6, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      },
      'buildings-police': {
        models: { 'police-brick': 2, 'police-block': 2, 'police-mansard': 1 },
        perChunk: 1,
        interiorKind: 'police',
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-2': 0.3 },
      },
      // '90s small-town fire stations (6x4 h2, enterable by the steel person door; the two roll-up apparatus bays are
      // art): flat-roofed red brick (west bay run up), a gabled two-bay hall with a flat office wing, and brown brick
      // under a black sign board; a civil-defence siren mast on each roof. Town Center `rooms[].art` 0.5, `perChunk: 1`;
      // the door leads into the fire station interior (`CONFIG.fireStationInteriors`).
      'buildings-firestations': {
        models: { 'firestations-brick': 2, 'firestations-gable': 2, 'firestations-brown': 2 },
        perChunk: 1,
        interiorKind: 'fire-station',
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      },
      // '90s independent roadside gas stations, in two pieces map gen assembles: the pump canopy (6x4 h2 facade, a flat
      // white slab on four white columns, faded red or blue brand stripe, no readable brand; no collapsed: re-rolls) is
      // the anchor, stood beside a link's road (`anchor: 'opening'`), and its kiosk / convenience store (4x3 h1, cream
      // stucco, white block, tan stucco with barred windows) always stands beside or behind it (`companions`), its glass
      // front door enterable into the kiosk interior (`CONFIG.kioskInteriors`). Town Center `rooms[].art` 0.5, `perChunk: 1`.
      // The canopy is solid throughout for now. TODO: walk-under canopy (posts-only collider + slab drawn over entities)
      // needs a sort-only tile collider in the game (any collider marks the cell solid for paths, bullets and sight).
      // Its pumps and price sign are `CONFIG.props` families (`buildings: ['buildings-gas-canopies']`), not placed here.
      'buildings-gas-canopies': {
        models: { 'gas-canopy-red': 1, 'gas-canopy-blue': 1 },
        anchor: 'opening',
        perChunk: 1,
        facings: { S: 4, E: 1, W: 1, N: 1 },
        heights: { 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
        companions: { 'buildings-gas': 1 },
      },
      // The gas station's kiosk: only ever a companion of a pump canopy (above).
      'buildings-gas': {
        models: { 'gas-kiosk-stucco': 2, 'gas-kiosk-block': 2, 'gas-kiosk-tan': 1 },
        interiorKind: 'kiosk',
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 1: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      },
      // '90s small-town medical clinics, standing in for the hospital (6x4, h1 / h2 as separate models): tan brick with a
      // red-cross sign board and white panels with a blue "H" board, ribbon windows, the real glass door in a recessed
      // entry bay under a flat canopy. Town Center `rooms[].art` 0.5, `perChunk: 1`; the door leads into the medical
      // clinic (`clinicInteriors`: waiting room, corridor, exam rooms, operating room, pharmacy closet).
      'buildings-clinics': {
        models: { 'clinics-brick-1': 1, 'clinics-brick-2': 1, 'clinics-panel-1': 1, 'clinics-panel-2': 1 },
        perChunk: 1,
        facings: { S: 8, E: 1, W: 1, N: 1 },
        heights: { 1: 1, 2: 1 },
        conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
        interiorKind: 'clinic',
      },
    },
  },

  // Wall materials — the `outdoor-walls-<material>` sheets (tools/outdoor-wall-generator) the
  // grayscale `walls` pieces are redrawn in, once a chunk's walls are final (`skinWalls`). The
  // autotiler still picks the `walls` piece; this only moves it to the same piece of a material's
  // block: firstgid + blockSize * block + (gid - 4181). One material per wall (a compound, or the
  // chunk's perimeter ring), from its chunk's `structures.walls`; damage per cell.
  //
  // Blocks: 0 intact, 1 weathered, 2-4 partly damaged, 5-7 heavily damaged, 8 overgrown, 9 damaged
  // and overgrown. A cell is overgrown with its `overgrown` chance (9 if it also rolls damage, else 8);
  // otherwise damaged with its level's `damaged` chance (one of `blocks`); otherwise weathered with
  // `weathered`, else intact.
  wallMaterials: {
    seedSalt: 0x3A11,
    blockSize: 16,
    weathered: 0.25,
    overgrownBlocks: { intact: 8, damaged: 9 },
    levels: {
      none: { damaged: 0, blocks: [] },
      partial: { damaged: 0.3, blocks: [2, 3, 4] },
      heavy: { damaged: 0.7, blocks: [2, 3, 4, 5, 6, 7] },
    },
  },

  // Walled compounds — large rectangular enclosures of the `walls` autotile: a parking
  // lot, a yard fenced off in concrete, the alley between two of them.
  //
  // These replaced the free-floating horizontal wall runs that used to be scattered here.
  // A lone straight strand in the middle of a field reads as a generator artefact, because
  // nothing in a real town builds a wall that encloses nothing; a wall is only ever there
  // to keep something in or out. So the unit of generation is an ENCLOSURE, and every wall
  // tile belongs to one.
  //
  // Rectangles only, and never a circle or a blob — a poured-concrete boundary follows a
  // property line. The deviation is a CORNER CUT (`cornerCutChance`), the one irregularity
  // that stays rectilinear, and the autotile already has the step pieces to draw it since
  // the map perimeter descends in the same staircase.
  // How many a chunk gets is its area type's (`areaTypes[area].structures.compounds`).
  wallCompounds: {
    // Large, so the inside is usable space rather than a box. Squarish: `aspectSkew` is the
    // most either side may deviate from the other, in tiles.
    size: { min: 10, max: 20 },
    aspectSkew: 4,
    // Entrances. Long walls, small openings — so a few short gaps per compound, never one
    // wide enough to read as a missing wall. Kept `cornerClearance` tiles clear of the
    // corners, or the enclosure loses its shape.
    //
    // Weighted rather than a uniform range: one or two ways in is what a yard has, and a
    // third opening starts to read as a wall with pieces missing, so it stays rare.
    gapCounts: [1, 2, 3],
    gapCountWeights: [0.45, 0.45, 0.1],
    gapLength: { min: 2, max: 4 },
    cornerClearance: 3,
    // How much of one corner is squared off, in tiles, when a compound takes the cut.
    cornerCutChance: 0.35,
    cornerCut: { min: 3, max: 6 },
    // Per-corner chance of a shallow staircase instead of a square turn, and how deep it
    // goes. Shallow on purpose — this is a rounded-off corner, not a chamfer.
    cornerRounding: { chance: 0.4, depth: { min: 1, max: 2 } },
    // Free tiles kept around a compound, so two never share a wall — the gap between a
    // pair of them is what makes an alley.
    spacing: 2,
  },

  // Districts (`lib/districts.mjs`): a planned block inside an existing chunk, laid before its compounds and
  // buildings, which fill in round it. Per district: `rooms` (chunk names) that host one; `size` (`w` / `h`
  // ranges, shrunk 2 at a time to the minimum where none fits); `place` ('edge': nearest the playable edge, else
  // anywhere); `walls` (as in `areaTypes[area].structures.walls`, null for an open block): a wall compound on the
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
  // open at its `gates`, the footprint floored in `floor`, and the yard left free for its props (`district` families).
  // `containerTypes` (weights per `ContainerType`) weigh in over the `COMPOUND` site's for the crates inside its wall.
  districts: {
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
  },

  // Mounted guns (`MountedWeaponSystem` in the game), written to a map's `mountedWeapons`. Meant for
  // military bases; until the generator has those, a walled compound's courtyard stands in — the
  // closest thing to a fortified yard. Rare on purpose: each compound rolls `chancePerCompound`, and
  // a chunk holds at most `maxPerRoom`. `type` is a `MountedWeaponId`. The gun needs a clear
  // (2 * `clearance` + 1)-square of open ground (its base, the gunner, room to step off) and keeps
  // `keepClearRadius` from the spawn, the boss, doors and crates; trees then keep clear of it.
  // Rolled from its own seeded stream (`seedSalt`), so turning this on or retuning it re-rolls
  // nothing else on the map.
  mountedWeapons: {
    type: 'mounted_50cal',
    chancePerCompound: 0.06,
    maxPerRoom: 1,
    clearance: 1,
    keepClearRadius: 3,
    seedSalt: 0x50ca1,
  },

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
  worldEffects: {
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
  },

  // Layer 3 — non-collider cosmetics. Only rocks exist as V2-era art so far.
  decor: {
    rockGid: 3205,
    density: 0.04,
    clusterChance: 0.4,
    clusterSize: { min: 2, max: 4 },
  },

  // The links between chunks. `doorType`, `minSeparation` and `minDoorGap` are a WALL
  // chunk's doors: every door faces SOUTH — that is the only door art there is — and so needs floor
  // below it, which puts all of a wall chunk's links on the ring's NORTH arc (`doorwayRingCells`). A
  // forest chunk's links are openings on any side (`border.forest.opening`), with no key.
  connections: {
    // KEYLESS, like a forest trail: a link between chunks is the way back as well as the way on, and
    // nothing places a key in the world — a keyed door here let a player in by a trail and never out.
    // A wooden door is smashed open by hand, and draws the same south-facing door art.
    // `verify-maps.mjs` asserts no link between chunks needs a key.
    doorType: 'wooden_door',
    // An extra (loop) link, on top of the spanning tree, is considered only between chunks whose
    // footprints are at most this many empty tiles apart — so loops close within a region, and a
    // second road between two regions never appears.
    maxLoopGap: 10,
    // Columns kept between two doors on the same arc, so a room with three links reads as three
    // gates rather than as one long hole. A PREFERENCE — relaxed when the arc is too short for it,
    // since losing a connection is worse than crowding one.
    minSeparation: 6,
    // Columns between two doors on the SAME ROW, as a hard floor. Below 3, the run pieces
    // `squareDoorwayFlanks` writes would land on a neighbouring door and bury it under solid wall.
    // Unlike `minSeparation` this is never relaxed — a dropped link is recoverable, a door silently
    // replaced by wall is not.
    minDoorGap: 3,
  },

  // Indoor rooms — the interiors behind building doors.
  //
  // A room is a floor rectangle inside a closed wall perimeter, with a door back to its parent and
  // sometimes one deeper in, so the graph of overworld chunk -> building -> room -> nested room is
  // exercised end to end. The perimeter is uniform and there is no interior subdivision yet.
  interiors: {
    size: { min: 10, max: 16 },

    // The wall perimeter — see `paintRoomPerimeter` and `INDOOR_WALLS`.
    perimeter: {
      // Floor tiles that must survive INSIDE the ring. The ring eats the outermost row and column
      // on all four sides, so a rolled size of N leaves an N-2 interior — and that interior still
      // has to hold two doors `doorSpacing` apart on the north run plus a spawn point clear of
      // them. 6 is that floor with a tile to spare; below it a room can roll small enough that a
      // door lands on a corner piece, where a wall tile would bury it.
      minInteriorSpan: 6,

      // A wall's sage side lives INSIDE its own cell (cap at y0-5, face at y6-15), so one row is a
      // complete wall with height. The NORTH wall may stand one row taller — `tallNorthWallChance`
      // that a room stacks an `INDOOR_FACES.END` row under it, as the reference room does. Two tiles
      // is the most any interior wall gets: taller and it hides the player walking behind it.
      //
      // The other three sides carry no depth variation: their only variation is the per-cell shading
      // roll on the side runs. A JOGGED perimeter would need a band that turns north and the
      // equivalent of the outdoor sheet's four `step_*` pieces, and this sheet has neither — see
      // `INDOOR_PIERS`. Room-to-room variety comes from the interior layout below instead.
      sideRunAltChance: 0.5,
      tallNorthWallChance: 0.5,
    },

    // INTERIOR LAYOUT — a hallway and the rooms either side of it.
    //
    // Built entirely from vertical PIERS, which is the one interior structure this sheet can express
    // cleanly and is exactly what the reference room does: a full-height wall broken by a gap, so
    // the two sides stay connected through it. Two piers give a corridor down the middle with a room
    // on each side; one gives a single partition.
    layout: {
      // Rooms narrow enough that a corridor plus a room either side would leave slivers get one
      // partition instead. Two piers need: floor, pier, corridor, pier, floor.
      minWidthForHallway: 13,
      corridorWidth: { min: 2, max: 3 },
      // Floor columns that must survive between a pier and the side wall, so a partition never
      // fences off a one-tile-wide strip.
      minSideRoomWidth: 3,
      // The passage through a pier. 2 is comfortable for a 12px-wide player; 1 would be a gap the
      // width of a single tile with wall either side, which snags.
      gapSize: { min: 2, max: 3 },
      // Rows the partitioned side room may be deep. Kept shallow so it reads as a room off the main
      // floor rather than as the room being halved — see `paintSideRoom`.
      sideRoomDepth: { min: 2, max: 3 },
      // The side room's partition stands as tall as the room's north wall (`perimeter.tallNorthWallChance`),
      // so a building's walls match. Piers already show a two-cell face at their open end.
      tallPartitions: true,
    },

    // Free-standing MASS walls — see `paintMasses` and `INDOOR_MASS`. Only in rooms at least
    // `minRoomWidth` wide whose north wall is tall (a mass's face is two cells): `chance` of one,
    // `secondChance` of another, each `width` cells across and `extraCapRows` deeper than the minimum
    // three rows, with `clearance` cells of open floor round it. `attempts` positions tried in all.
    masses: {
      chance: 0.35,
      secondChance: 0.25,
      minRoomWidth: 12,
      width: { min: 2, max: 4 },
      extraCapRows: { min: 0, max: 1 },
      // 1, as for a column: a one-tile ring is walkable, and the connectivity check backs it up. At 2
      // a pier layout almost never leaves a big enough patch of open floor.
      clearance: 1,
      attempts: 40,
    },

    // Free-standing columns — see `paintColumns`.
    columns: {
      count: { min: 0, max: 3 },
      // Open floor tiles that must surround a column on every side. 1 rather than 0 because a column
      // flush against a wall reads as a lump in it, and 1 rather than 2 because at 2 a typical room
      // has almost no qualifying cell left. Also what guarantees two columns are never adjacent, so
      // no pair can fence off a strip between them.
      clearance: 1,
    },

    // The DOORWAY threshold — the floor tile at the mouth of a passage through the perimeter, which is
    // how a room links to the one deeper in. It replaces what used to be a second south-facing door on
    // row 0: a threshold has no facing, so the passage can leave through the south wall OR either side
    // wall, and an east-west corridor can lead somewhere. See `openPerimeterPassage`.
    doorwayType: 'doorway',

    // Floor detail. 12% puts a wear mark on roughly one tile in eight, which reads as scattered
    // scuffing; at half the cells the marks land in a checker and read as a pattern instead.
    scuffChance: 0.12,
    // Total rooms across the whole world, counting nested ones. Building doors left over once it
    // is spent are sealed back up — see `attachBuildingInteriors`.
    // Sized for every chunk filling `maxPerMap` with room left for the nested ones.
    maxTotal: 92,
    // Interiors any ONE chunk may claim — one per building door, the rest sealed (a chunk's
    // `rooms[].maxInteriors` overrides it). This is what makes the global cap fair: chunks are
    // generated in order and drain the same budget, so without a per-map limit the first few
    // chunks took all of it — the last three got nothing and, because every depth-1 room is
    // queued before any nested one is processed, NO nested room was ever reached. Capping per
    // chunk leaves headroom for the deeper rooms.
    maxPerMap: 5,
    // Rolled kinds (`rollHouseKind`) a chunk holds at most one of, so its several buildings become
    // different places rather than two of the same shop. A building's explicit `interiorKind` keeps it.
    uniquePerMap: ['motel-office', 'kiosk', 'diner', 'gun-shop'],
    // Chance a room also holds a door to a DEEPER room, and how deep the chain may go.
    // Depth 1 is a room off the street; depth 2 is the back room behind it.
    nestedChance: 0.45,
    maxDepth: 2,
    // Doors are smash-to-open rather than key-locked: a locked building would need a key drop
    // wired up to be enterable at all, and there is none yet.
    doorType: 'wooden_door',
    // Columns between the door back out and the door deeper in, so the two never touch.
    doorSpacing: 4,
    // MULTI-LEVEL: a level above or below a room is its own nested map one depth deeper, reached through
    // a vertical-link interactable instead of a wall door (`rollLevels` / `placeFloorLink` in
    // lib/interiors.mjs). A house kind's config block, or a `bunkerTemplates` entry, opts in with
    // `levels: [{ link, template | kind, zone?, chance?, name?, exitType?, backZone?, x?, style? }]`: `template` a
    // `bunkerTemplates` key, `kind` a house kind; `zone` the floorplan zone the link goes in (a floor
    // link falls back to any zone); `chance` (default 1); `name` appended to the room's name; `exitType`
    // overrides the child's way back (`links[].back`); `backZone` the child zone a floor exit goes in; `x` pins a
    // wall link's north-run column (a floorplan column, mirrored with the plan, or a plan key's name: `'level1X'`);
    // `windowless` (a house kind) no fake windows on the child's walls; `style` (`styles`) the stair
    // art both ends draw. `zone` may be a list, tried in order. A floor link may be pinned: `underLore` (a
    // decor) on the floor cell below that partition pin, `onStamp: { sheet, kind, cell: [col, row] }` on that
    // cell of a floor stamp; with nothing to pin to, the level is simply absent. A template's `minWidth` /
    // `minHeight` let it go below the usual room size (the service pit).
    // Each level draws one room from `maxTotal`; levels nest up to `maxDepth`.
    levels: {
      seedSalt: 0x1E7E1,
      maxDepth: 8,
      // `at`: 'floor', a free floor cell of the zone (the cell south of it is the arrival), or 'wall', a
      // slot cut through the zone's north run like a door. `back`: the child's exit type.
      links: {
        trapdoor: { type: 'trapdoor', at: 'floor', back: 'ladder_up', name: 'Cellar' },
        hole: { type: 'floor_hole', at: 'floor', back: 'ladder_up', name: 'Below' },
        'stairs-down': { type: 'stairs_down', at: 'floor', back: 'stairs_up', name: 'Downstairs' },
        'stairs-up': { type: 'stairs_up', at: 'wall', back: 'stairs_down', name: 'Upstairs' },
        'ladder-up': { type: 'ladder_up', at: 'wall', back: 'ladder_hole', name: 'Loft' },
        // The indoor plank-floor ladder hole going DOWN (a loft's way back, used the other way), a ladder back up.
        'ladder-down': { type: 'ladder_hole', at: 'floor', back: 'ladder_up', name: 'Below' },
        'dirt-hole': { type: 'ladder_hole_dirt', at: 'floor', back: 'ladder_up', name: 'Below' },
        'grate-hole': { type: 'ladder_hole_grate', at: 'floor', back: 'ladder_up', name: 'Below' },
        // the bunker's riveted steel stairs: `stairs-down` in the `steel` style (a link's `style` is its levels' default)
        'bunker-stairs-down': { type: 'stairs_down', at: 'floor', back: 'stairs_up', name: 'Downstairs', style: 'steel' },
        // The vestibule's jammed-open blast door on to Level 1: an open threshold in the north-wall slot, both ways.
        'bunker-bulkhead': { type: 'doorway', at: 'wall', back: 'doorway', name: 'Level 1' },
        // The farmhouse kitchen's cellar door: an artless threshold on the floor at the foot of the
        // `cellar_door` decor (`underLore`), stairs back up.
        'cellar-door': { type: 'doorway', at: 'floor', back: 'stairs_up', name: 'Cellar' },
      },
      // Exit types that sit on the floor rather than in the north wall, by the rows their art covers
      // (drawn up from the link's cell: the stair well's lower steps are the cell above).
      floorTypes: { trapdoor: 1, floor_hole: 1, stairs_down: 2, ladder_hole: 1, ladder_hole_dirt: 1, ladder_hole_grate: 1 },
      // A level's `style`: the stair frames (vertical-links atlas) its link and the child's way back draw,
      // as a per-instance `sprites` override; absent, the wooden stairs.
      styles: {
        stone: { stairs_down: 'stairs-down-stone', stairs_up: 'stairs-up-stone' },
        concrete: { stairs_down: 'stairs-down-concrete', stairs_up: 'stairs-up-concrete' },
        steel: { stairs_down: 'stairs-down-steel', stairs_up: 'stairs-up-steel' },
      },
    },
  },

  // Interior wall materials — the `indoor-rooms-<material>` sheets from tools/interior-wall-generator,
  // each the grayscale `indoor-rooms` layout re-skinned (piece k at firstgid + k, k = gid - 4201) plus
  // baked DECOR variants of face pieces, by name (`wall_run_north_<decor>`). A room is painted in the
  // template's gids and moved onto its material as its LAST pass (`skinInteriorWalls`), so no other
  // pass needs to know materials exist.
  //
  // One material per BUILDING: rolled from the chunk's `rooms[].interiorWalls` if it has one, else its
  // region's weights here, and inherited by every room nested behind it. `decor` is the chance a
  // plain north-run cell (perimeter or partition) takes a decor variant, then which one; a material
  // listed in `windowless` never rolls a `window_*` (no fake windows in a sewer or a bunker).
  interiorMaterials: {
    seedSalt: 0x1D00,
    byRegion: {
      [Region.FOREST]: { 'wood-panel': 0.45, drywall: 0.3, wallpaper: 0.25 },
      [Region.DOWNTOWN]: { drywall: 0.35, wallpaper: 0.2, cinderblock: 0.25, clinical: 0.1, concrete: 0.1 },
      [Region.SWAMP]: { 'wood-panel': 0.5, cinderblock: 0.3, stone: 0.2 },
    },
    fallback: { drywall: 1 },
    // `byMaterial` multiplies a kind's weight in that material (a bunker grows pipes, not posters).
    // Lore kinds — calendar, wall map, blood symbol — stay rare: they are plot clues, and clues
    // everywhere stop reading as clues.
    decor: {
      chance: 0.22,
      kinds: {
        window_curtain: 0.25, window_boarded: 0.25, window_dark: 0.15, poster: 0.15, vent: 0.1, stain: 0.1,
        pipe: 0.06, crack: 0.1, calendar: 0.02, wall_map: 0.02, blood_symbol: 0.03,
      },
      byMaterial: {
        concrete: { pipe: 4, vent: 2, crack: 2 },
        steel: { pipe: 4, vent: 2 },
        'bunker-steel': { pipe: 4, vent: 2 },
        'bunker-concrete': { pipe: 3, vent: 2, crack: 2 },
        'sewer-brick': { pipe: 5, stain: 3, crack: 2 },
        cinderblock: { pipe: 2 },
        stone: { crack: 3, blood_symbol: 3 },
        'shored-earth': { stain: 3, pipe: 0, crack: 0, vent: 0.5 },
      },
      // A tall north wall's lower face row: the chance it takes its own low decor, and which. A pipe
      // is never rolled here — it only ever continues one coming down from the run above.
      lowChance: 0.15,
      lowKinds: { vent: 0.5, crack: 0.5 },
      // Run decor that carries on down into that face row (its `face_end_<kind>` tile): the pipe, and
      // the church's two-cell lancet windows, the motor pool's tall chain hoists and roll-up bay doors, the
      // fire station's turnout gear (bunker pants and boots under the coats), the command building's
      // briefing map and records-room research board, the pipe run's end drops (`decor.runs` ends), the experiment
      // labs' containment viewing windows and biomass creep.
      continueDown: ['pipe', 'stained_glass_tall', 'stained_glass_tall_shattered', 'hoist_chain_tall', 'hoist_chain_tall_hook',
        'rollup_door_tall_west', 'rollup_door_tall', 'rollup_door_tall_east', 'arch_rib', 'turnout_hooks', 'turnout_hooks_empty',
        'briefing_map_west', 'briefing_map', 'briefing_map_east', 'briefing_map_torn_west', 'briefing_map_torn', 'briefing_map_torn_east',
        'classified_board', 'classified_board_torn', 'pipe_run_west', 'pipe_run_east', 'pipe_run_single',
        'hanging_tackle', 'hanging_tackle_empty', 'fork_rack', 'fork_rack_empty', 'feed_chute',
        'blast_door_west', 'blast_door', 'blast_door_east', 'blast_door_dented_west', 'blast_door_dented', 'blast_door_dented_east',
        'blast_door_lockdown', 'freight_elevator', 'stair_rail_wall', 'stairwell_photo_row',
        'zombie_design_west', 'zombie_design', 'zombie_design_east', 'zombie_design_torn_west', 'zombie_design_torn', 'zombie_design_torn_east',
        'brain_diagram', 'brain_diagram_torn',
        'pipe_run_sludge_west', 'pipe_run_sludge_east', 'pipe_run_sludge_single', 'catwalk_ladder',
        'containment_window', 'containment_window_cracked', 'containment_window_breached', 'biomass_creep'],
      // A network face START decor that carries on down the face END under it (`mass_face_start*_<k>` -> `face_end*_<k>`).
      continueDownMass: ['bulkhead_frame', 'biomass_creep'],
    },
    // Chance a cell left plain is drawn as its weathered twin instead (`indoor-rooms-<material>` rows
    // 20-29), to break up long runs of one piece — walls, and (lower, or the floor reads dirty) floors.
    weathered: 0.2,
    weatheredFloor: 0.1,
    windowless: ['concrete', 'steel', 'sewer-brick', 'shored-earth', 'bunker-steel', 'bunker-concrete'],
    // See-through walls carry no decor at all: a poster on cage bars or a glass pane reads as a bug.
    noDecor: ['cage', 'glass'],
    // Per ROOM material, the chance a room builds its interior partitions (piers, the side room's
    // wall) in another material — a cell block's bars, a lab's observation glass
    // (`rollPartitionMaterials`). One partition material per room; then each partition takes it with
    // `partitionShare`, at least one always. Chances, not weights: what they leave over is the room
    // not mixing. A material absent here never mixes.
    partitions: {
      concrete: { cage: 0.2, glass: 0.05 },
      steel: { cage: 0.2, glass: 0.15 },
      'bunker-steel': { cage: 0.2, glass: 0.1 },
      'bunker-concrete': { cage: 0.15, glass: 0.1 },
      cinderblock: { cage: 0.15, glass: 0.05 },
      clinical: { glass: 0.3, cage: 0.03 },
      drywall: { glass: 0.06 },
      stone: { cage: 0.12 },
    },
    partitionShare: 0.5,
  },

  // House interiors — a single-story FLAT-suite (`lib/houses.mjs`): the building interiors of the
  // chunks in `rooms` are a floorplan from `floorplans` (maybe mirrored east-west), with zones
  // `living`, `kitchen`, `bedroom`, `bathroom` (and maybe `hall`) linked by gaps in the partitions,
  // and a `skin` per house. `spec.house` carries the rolled plan (zone rects, `zoneGrid`, skin, wall
  // materials) to the per-zone floor and furniture passes (`paintHouseFloors`, `placeHouseFurniture`).
  //
  // A floorplan is authored in tiles, ring included: `piers` are vertical walls hanging from the
  // north band and rising from the south, `gap` the doorway rows between (g0 >= 3, g1 <= height - 3);
  // `partitions` horizontal walls run `from` the west or east wall to column `to`, the rest of the row
  // up to the next wall the doorway (never touching a pier: the sheet has no junction for it). `exitX`
  // is the front door, on the north wall, never on or beside a pier.
  houseInteriors: {
    seedSalt: 0x4A05,
    rooms: ['Residential South'],
    mirrorChance: 0.5,
    // abandoned = baseline; ransacked = stains, cracks, blood; boarded = boarded windows dominate.
    skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
    walls: HOUSE_WALL_SET,
    // The zone floors, rugs and floor decals: a `floorSets` entry (lib/floors.mjs), keyed by `skin`.
    floorSet: 'house',
    // The zone furniture: a `furnitureSets` entry (lib/furniture.mjs), its swaps keyed by `skin`.
    furnitureSet: 'house',
    // MULTI-LEVEL (`interiors.levels`): the basement down a stair well in the kitchen, the stairs back up.
    levels: [{ link: 'stairs-down', kind: 'basement', zone: 'kitchen', chance: 0.35, name: 'Basement' }],
    // Chance per plain north-run cell (perimeter or partition), then which decor. Houses keep their
    // decor even under a lore pin: a family photo is not a clue that drowns one out.
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
        outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6 },
      boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
    },
    // Weathered-twin chance per skin, walls and floor.
    weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
    weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
    // Interior door frames: every cut end of a band (a doorway's jamb) takes `door_trim`.
    doorTrim: true,
    floorplans: HOUSE_FLOORPLANS,
  },

  // Two-story house, ground floor (MULTI-LEVEL): a house kind no chunk rolls — a two-storey home's
  // door leads into one (`CONFIG.buildings.sheets[].heightKinds`: the h2 `buildings-homes` /
  // `buildings-homes-2` variants). The house sets on 2-high walls (`northDepth` 1): a stair `hall`, the
  // living room, the kitchen and a half bath; the staircase stands in a slot cut through the hall's
  // north run (`levels` `stairs-up`) up to the `house-upstairs` kind, which keeps this floor's skin.
  house2StoryInteriors: {
    seedSalt: 0x2F10,
    rooms: [],
    mirrorChance: 0.5,
    northDepth: 1,
    skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
    walls: HOUSE_WALL_SET,
    floorSet: 'house',
    furnitureSet: 'house',
    levels: [{ link: 'stairs-up', kind: 'house-upstairs', zone: 'hall', name: 'Upstairs', backZone: 'landing', inheritSkin: true }],
    // The staircase's bottom steps in its wall slot, a mat (or dust) at its foot.
    linkDecals: {
      stairs_up: [{
        dx: 0, dy: 1, sheet: 'stair-floor-decals',
        kind: {
          default: { stair_bottom_steps_runner: 0.6, stair_bottom_steps: 0.4 },
          ransacked: { stair_bottom_steps_broken: 0.45, stair_bottom_steps_runner: 0.3, stair_bottom_steps: 0.25 },
          boarded: { stair_bottom_steps: 0.6, stair_bottom_steps_runner: 0.4 },
        },
      }, {
        dx: 0, dy: 2, sheet: 'stair-floor-decals',
        kind: {
          default: { stair_mat: 0.7, stair_dust_prints: 0.3 },
          ransacked: { stair_mat_torn: 0.65, stair_dust_prints: 0.35 },
          boarded: { stair_dust_prints: 0.6, stair_mat: 0.4 },
        },
      }],
    },
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
        outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
        stair_rail_wall: 0.03, stairwell_photo_row: 0.06,
      },
      // The stair hall's handrail under its sconce and the photos up the stairs (both 2 cells, `continueDown`).
      zones: {
        hall: { chance: 0.6, kinds: { stair_rail_wall: 8, stairwell_photo_row: 4, window_curtain: 0.3, window_boarded: 0.5 } },
        living: { kinds: { stair_rail_wall: 0.3, stairwell_photo_row: 1.5 } },
        kitchen: { kinds: { stair_rail_wall: 0, stairwell_photo_row: 0 } },
        bathroom: { kinds: { stair_rail_wall: 0, stairwell_photo_row: 0 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6, stairwell_photo_row: 0.6 },
      boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
    },
    weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
    weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
    // The staircase slot's jambs take the newel post and banister (`doorTrim.link`).
    doorTrim: { front: 'door_trim', partition: 'door_trim', link: 'stair_trim' },
    // The stair `hall` is 3 wide on the west (east when mirrored), the staircase on its column 2 (the
    // side plan's on 11), at least 3 columns from the front door; its zone top row is row 2 (`northDepth`).
    floorplans: [
      { name: 'stair-hall', width: 15, height: 12, exitX: 10,
        piers: [{ x: 4, gap: [4, 5] }], partitions: [{ row: 7, from: 'west', to: 1 }, { row: 6, from: 'east', to: 9 }],
        zones: { hall: { x: 1, y: 2, w: 3, h: 5 }, bathroom: { x: 1, y: 7, w: 3, h: 4 }, living: { x: 5, y: 2, w: 9, h: 4 }, kitchen: { x: 5, y: 6, w: 9, h: 5 } } },
      { name: 'stair-hall-compact', width: 13, height: 11, exitX: 9,
        piers: [{ x: 4, gap: [4, 5] }], partitions: [{ row: 6, from: 'west', to: 1 }, { row: 5, from: 'east', to: 8 }],
        zones: { hall: { x: 1, y: 2, w: 3, h: 4 }, bathroom: { x: 1, y: 6, w: 3, h: 4 }, living: { x: 5, y: 2, w: 7, h: 3 }, kitchen: { x: 5, y: 5, w: 7, h: 5 } } },
      { name: 'side-stair', width: 14, height: 11, exitX: 3,
        piers: [{ x: 9, gap: [4, 5] }], partitions: [{ row: 6, from: 'west', to: 4 }, { row: 6, from: 'east', to: 11 }],
        zones: { living: { x: 1, y: 2, w: 8, h: 4 }, kitchen: { x: 1, y: 6, w: 8, h: 4 }, hall: { x: 10, y: 2, w: 3, h: 4 }, bathroom: { x: 10, y: 6, w: 3, h: 4 } } },
    ],
  },

  // Two-story house, upstairs: the `house-2story` kind's `stairs-up` level (never rolled by a chunk).
  // 1-high walls; the `landing` strip down the middle holds the stair well back down (`stairs_down`, a
  // floor link: no front door, so no doormat), the master `bedroom`, the `kids` bedroom and the bathroom.
  houseUpstairsInteriors: {
    seedSalt: 0x2F11,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
    walls: { landing: HOUSE_WALL_SET.hall, bedroom: HOUSE_WALL_SET.bedroom, kids: HOUSE_WALL_SET.bedroom, bathroom: HOUSE_WALL_SET.bathroom },
    floorSet: 'house-upstairs',
    furnitureSet: 'house-upstairs',
    // The banister round the stair well (west / east of it, `_top` beside its upper cell, across its head),
    // snapped when ransacked; a mat at its top step.
    linkDecals: {
      stairs_down: [
        { dx: -1, dy: 0, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_west: 1 }, ransacked: { stairwell_rail_west: 0.55, stairwell_rail_west_broken: 0.45 } } },
        { dx: 1, dy: 0, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_east: 1 }, ransacked: { stairwell_rail_east: 0.55, stairwell_rail_east_broken: 0.45 } } },
        { dx: -1, dy: -1, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_west_top: 1 }, ransacked: { stairwell_rail_west_top: 0.6, stairwell_rail_west_broken: 0.4 } } },
        { dx: 1, dy: -1, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_east_top: 1 }, ransacked: { stairwell_rail_east_top: 0.6, stairwell_rail_east_broken: 0.4 } } },
        { dx: 0, dy: -2, sheet: 'stair-floor-decals', kind: 'stairwell_rail_north' },
        { dx: 0, dy: 1, sheet: 'stair-floor-decals', kind: { default: { stair_mat: 0.75, stair_dust_prints: 0.25 }, ransacked: { stair_mat_torn: 0.7, stair_dust_prints: 0.3 }, boarded: { stair_dust_prints: 0.6, stair_mat: 0.4 } } },
      ],
    },
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
        outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
        banister_rail: 0.1, attic_hatch_cord: 0.02, stairwell_photo_row: 0.05, kid_drawings: 0.05, growth_chart: 0.03,
        kid_poster: 0.05, kid_poster_torn: 0.01, glow_stars: 0.04,
      },
      // The landing's railing over the stair well runs on along its north run, newel posts at its ends, a
      // stretch now and then kicked through.
      runs: [{
        kinds: ['banister_rail'], extend: 0.9, west: 'banister_rail_west', east: 'banister_rail_east', single: 'banister_rail_single',
        inner: { chance: 0.2, kinds: { banister_rail_broken: 1 } },
      }],
      zones: {
        landing: {
          chance: 0.75,
          kinds: {
            banister_rail: 20, attic_hatch_cord: 12, stairwell_photo_row: 3, kid_drawings: 0, growth_chart: 0.5, kid_poster: 0,
            kid_poster_torn: 0, glow_stars: 0, window_curtain: 0.4, window_boarded: 0.4, window_dark: 0.4, outlet: 0.5,
          },
        },
        kids: {
          chance: 0.5,
          kinds: {
            kid_drawings: 10, growth_chart: 8, kid_poster: 8, kid_poster_torn: 4, glow_stars: 8, photo_frame: 0.4,
            banister_rail: 0, attic_hatch_cord: 0, stairwell_photo_row: 0,
          },
        },
        bedroom: {
          kinds: { banister_rail: 0, attic_hatch_cord: 0.5, stairwell_photo_row: 0.5, kid_drawings: 0, growth_chart: 0, kid_poster: 0, kid_poster_torn: 0, glow_stars: 0 },
        },
        bathroom: {
          kinds: { banister_rail: 0, attic_hatch_cord: 0, stairwell_photo_row: 0, kid_drawings: 0, growth_chart: 0, kid_poster: 0, kid_poster_torn: 0, glow_stars: 0 },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6, kid_poster: 0.4, kid_poster_torn: 10,
        kid_drawings: 0.6,
      },
      boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
    },
    weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
    weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
    doorTrim: true,
    // `exitX` is only the column lore pins keep clear of: the way down is the landing's stair well.
    floorplans: [
      { name: 'upstairs', width: 15, height: 10, exitX: 7,
        piers: [{ x: 5, gap: [3, 4] }, { x: 9, gap: [3, 4] }], partitions: [{ row: 5, from: 'west', to: 2 }],
        zones: { kids: { x: 1, y: 1, w: 4, h: 4 }, bathroom: { x: 1, y: 5, w: 4, h: 4 }, landing: { x: 6, y: 1, w: 3, h: 8 }, bedroom: { x: 10, y: 1, w: 4, h: 8 } } },
      { name: 'upstairs-compact', width: 13, height: 9, exitX: 6,
        piers: [{ x: 4, gap: [3, 4] }, { x: 8, gap: [3, 4] }], partitions: [{ row: 5, from: 'west', to: 1 }],
        zones: { kids: { x: 1, y: 1, w: 3, h: 4 }, bathroom: { x: 1, y: 5, w: 3, h: 3 }, landing: { x: 5, y: 1, w: 3, h: 7 }, bedroom: { x: 9, y: 1, w: 3, h: 7 } } },
    ],
  },

  // Farmhouse interiors (Farm): a house kind no chunk rolls — Southern Fields' homes lead into one
  // (`rooms[].interiorKinds`), as will a farmhouse sheet building (`interiorKind: 'farmhouse'`). The
  // house floorplans with farm dressing: plank-heavy floors, mud tracked in, cross-stitch and a shotgun
  // rack on the walls, the root-cellar door pinned on the kitchen's partition (decor only: no nested
  // cellar map yet), the big farmhouse table, wood stove and canning shelves.
  farmhouseInteriors: {
    seedSalt: 0xFA4E,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, boarded: 0.15 },
    walls: {
      living: { 'wallpaper-floral': 0.35, 'wood-panel': 0.3, 'wallpaper-trellis': 0.2, 'drywall-painted': 0.15 },
      bedroom: { 'wallpaper-floral': 0.45, 'wallpaper-trellis': 0.3, 'drywall-painted': 0.25 },
      kitchen: { 'drywall-painted': 0.45, 'wallpaper-trellis': 0.35, 'wood-panel': 0.2 },
      bathroom: { 'drywall-painted': 0.6, clinical: 0.4 },
      hall: { 'wood-panel': 0.5, 'drywall-painted': 0.3, 'wallpaper-floral': 0.2 },
    },
    floorSet: 'farmhouse',
    furnitureSet: 'farmhouse',
    // The kitchen's `cellar_door` (its partition pin below) opens onto the root cellar: a threshold at its
    // foot (`underLore`), stairs back up.
    levels: [
      { link: 'stairs-down', kind: 'basement', zone: 'kitchen', chance: 0.45, name: 'Basement' },
      { link: 'cellar-door', template: 'root-cellar', underLore: 'cellar_door', chance: 0.8, name: 'Root Cellar' },
    ],
    lore: [{ decor: 'cellar_door', zone: 'kitchen', wall: 'partition', keepClear: true }],
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain: 0.25, window_shuttered: 0.15, window_boarded: 0.1, window_dark: 0.05, cross_stitch: 0.15,
        cross_stitch_crooked: 0.02, photo_frame: 0.12, shotgun_rack: 0.06, shotgun_rack_empty: 0.02, antlers: 0.04,
        light_switch: 0.06, outlet: 0.05, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
      },
      zones: {
        bathroom: { kinds: { shotgun_rack: 0, shotgun_rack_empty: 0, antlers: 0, window_shuttered: 0.5 } },
        kitchen: { kinds: { cross_stitch: 1.5, antlers: 0 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, cross_stitch: 0.4, cross_stitch_crooked: 12,
        shotgun_rack: 0.3, shotgun_rack_empty: 6, window_dark: 2, window_curtain: 0.6,
      },
      boarded: { window_boarded: 8, window_curtain: 0.1, window_shuttered: 0.3, window_dark: 0.2 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, boarded: 0.3 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22, boarded: 0.15 },
    doorTrim: true,
    // The kitchen's canning stores: wooden crates and barrels against the walls, no metal.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.WOODEN_BARREL]: 1, [ContainerType.METAL_BARREL]: 0 } },
    floorplans: HOUSE_FLOORPLANS,
  },

  // Mobile home / trailer interiors: a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
  // `rooms` chunk's building interiors are a trailer instead of a house. The same keys as
  // `houseInteriors`; its floorplans are one long thin FLAT-single strip (no piers or partitions),
  // kitchenette / living / bed end to end. `rusted` = the rusted-through variant (floor holes, stains).
  trailerInteriors: {
    seedSalt: 0x7A11E5,
    rooms: ['Residential South'],
    chance: 0.35,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, rusted: 0.45 },
    walls: {
      kitchen: { 'wood-panel': 1 },
      living: { 'wood-panel': 1 },
      bedroom: { 'wood-panel': 0.6, 'wood-panel-dark': 0.4 },
    },
    floorSet: 'trailer',
    furnitureSet: 'trailer',
    decor: {
      chance: 0.3,
      kinds: {
        window_blinds: 0.35, window_blinds_broken: 0.08, window_curtain: 0.06, window_dark: 0.04, photo_frame: 0.08,
        light_switch: 0.04, outlet: 0.08, poster: 0.05, stain: 0.08, ceiling_sag: 0.06, crack: 0.04,
      },
    },
    skinDecor: {
      abandoned: {},
      rusted: {
        ceiling_sag: 4, window_blinds_broken: 4, window_blinds: 0.5, stain: 3, crack: 3, window_dark: 2,
        window_curtain: 0.5, photo_frame: 0.5,
      },
    },
    weathered: { abandoned: 0.25, rusted: 0.45 },
    weatheredFloor: { abandoned: 0.12, rusted: 0.3 },
    doorTrim: false,
    floorplans: [
      { name: 'single-wide', width: 18, height: 7, exitX: 8, piers: [], partitions: [],
        zones: { kitchen: { x: 1, y: 1, w: 5, h: 5 }, living: { x: 6, y: 1, w: 5, h: 5 }, bedroom: { x: 11, y: 1, w: 6, h: 5 } } },
      { name: 'single-wide-short', width: 15, height: 7, exitX: 7, piers: [], partitions: [],
        zones: { kitchen: { x: 1, y: 1, w: 4, h: 5 }, living: { x: 5, y: 1, w: 5, h: 5 }, bedroom: { x: 10, y: 1, w: 4, h: 5 } } },
    ],
  },

  // Log cabin interiors (Woods): a house kind (`rollHouseKind`, lib/houses.mjs) — every building
  // interior of a `rooms` chunk is a cabin. The same keys as `houseInteriors`; a FLAT-suite of one main
  // room (`living`: fireplace, bed, table, record player) east of a pier, the tiny `bedroom` off it
  // through the pier gap, the `pantry` nook behind the bedroom through a partition doorway.
  cabinInteriors: {
    seedSalt: 0xCAB1,
    rooms: ['Outskirts West'],
    mirrorChance: 0.5,
    skins: { abandoned: 0.6, ransacked: 0.4 },
    walls: {
      living: { log: 1 },
      bedroom: { log: 1 },
      pantry: { log: 0.7, 'wood-panel': 0.3 },
      shed: { 'stud-plywood': 0.6, log: 0.4 },
    },
    floorSet: 'cabin',
    furnitureSet: 'cabin',
    // MULTI-LEVEL (`interiors.levels`): the root cellar under a trapdoor in the pantry, a ladder back up.
    levels: [{ link: 'trapdoor', template: 'root-cellar', zone: 'pantry', chance: 0.6, name: 'Root Cellar' }],
    // Pinned per house (`rollHouse`): `{ decor, zone }` lands on a plain north-run cell of that zone.
    lore: [{ decor: 'fireplace', zone: 'living' }, { decor: 'pegboard', zone: 'shed' }],
    decor: {
      chance: 0.3,
      kinds: {
        window_shuttered: 0.3, antlers: 0.15, window_curtain: 0.1, window_boarded: 0.08, window_dark: 0.05,
        photo_frame: 0.05, stain: 0.1, crack: 0.05,
      },
      zones: { shed: { kinds: { antlers: 0, window_curtain: 0, photo_frame: 0, stain: 2, crack: 2 } } },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, window_boarded: 3, window_dark: 2, window_shuttered: 0.6, antlers: 0.5, window_curtain: 0.6 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    doorTrim: true,
    floorplans: [
      {
        name: 'cabin', width: 12, height: 9, exitX: 8,
        piers: [{ x: 4, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'west', to: 2 }],
        zones: { bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 6, h: 7 } },
      },
      {
        name: 'cabin-long', width: 13, height: 9, exitX: 9,
        piers: [{ x: 4, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'west', to: 2 }],
        zones: { bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 7, h: 7 } },
      },
    ],
    // A kind's own floorplans (`rollHouse`): the two-box `cabins-cabin-shed` building's interior
    // (`CONFIG.buildings.sheets[].interiorKinds`) — the cabin plus its plank side `shed` east through
    // a pier gap, never mirrored (the shed stands east outside), toolboxes and wooden barrels likelier
    // against its walls.
    kindFloorplans: {
      'cabin-shed': [
        {
          name: 'cabin-shed', width: 17, height: 9, exitX: 8, mirrorChance: 0,
          piers: [{ x: 4, gap: [3, 4] }, { x: 11, gap: [4, 5] }],
          partitions: [{ row: 5, from: 'west', to: 2 }],
          zones: {
            bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 6, h: 7 },
            shed: { x: 12, y: 1, w: 4, h: 7 },
          },
          containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 1.5, [ContainerType.WOODEN_BARREL]: 0.6, [ContainerType.METAL_BARREL]: 0 } },
        },
      ],
    },
  },

  // Ranger station / hunting cabin interiors (Woods): a house kind no chunk rolls — the
  // `buildings-ranger` sheet's door leads into one (`interiorKind: 'ranger-station'`). The same keys as
  // `houseInteriors`; a FLAT-suite of the front `office` (desk and radio, the trail map of the woods on
  // the wall) east of a pier, the `bunks` room off it through the pier gap, the small lookout `storage`
  // behind the bunks through a partition doorway.
  rangerInteriors: {
    seedSalt: 0x4A6E,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      office: { 'wood-panel': 0.7, log: 0.3 },
      bunks: { log: 0.6, 'wood-panel': 0.4 },
      storage: { 'stud-plywood': 0.6, log: 0.4 },
    },
    floorSet: 'ranger-station',
    furnitureSet: 'ranger-station',
    // MULTI-LEVEL (`interiors.levels`): a ladder hole in the lookout storage down to the station's provisions cellar.
    levels: [{ link: 'ladder-down', template: 'root-cellar', zone: 'storage', chance: 0.5, name: 'Storage Cellar' }],
    // The lore: the trail map of the woods over the office desk, and the notice corkboard beside it
    // (torn down in a ransacked station).
    lore: [
      { decor: 'wall_map', zone: 'office' },
      { decor: 'corkboard', zone: 'office', skin: 'abandoned' },
      { decor: 'corkboard_torn', zone: 'office', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_shuttered: 0.25, window_curtain: 0.08, window_boarded: 0.08, window_dark: 0.06, antlers: 0.08,
        calendar: 0.06, poster: 0.05, stain: 0.1, crack: 0.05,
      },
      zones: {
        bunks: { kinds: { calendar: 0, poster: 2 } },
        storage: { kinds: { antlers: 0, window_curtain: 0, calendar: 0, poster: 0, stain: 2, crack: 2 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, window_boarded: 3, window_dark: 2, window_shuttered: 0.6, antlers: 0.5, window_curtain: 0.6 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    doorTrim: true,
    // Station stores: metal boxes and supply crates over barrels.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.WOODEN_BARREL]: 0.3, [ContainerType.METAL_BARREL]: 0 } },
    floorplans: [
      {
        name: 'station', width: 14, height: 9, exitX: 9,
        piers: [{ x: 5, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'west', to: 3 }],
        zones: { bunks: { x: 1, y: 1, w: 4, h: 4 }, storage: { x: 1, y: 5, w: 4, h: 3 }, office: { x: 6, y: 1, w: 7, h: 7 } },
      },
      {
        name: 'station-deep', width: 14, height: 10, exitX: 9,
        piers: [{ x: 5, gap: [3, 4] }],
        partitions: [{ row: 6, from: 'west', to: 3 }],
        zones: { bunks: { x: 1, y: 1, w: 4, h: 5 }, storage: { x: 1, y: 6, w: 4, h: 3 }, office: { x: 6, y: 1, w: 7, h: 8 } },
      },
    ],
  },

  // Barracks interiors (Military base): a house kind no chunk rolls — a sheet building whose
  // `CONFIG.buildings.sheets` entry sets `interiorKind: 'barracks'` leads into one (`buildings-barracks`,
  // Outskirts East / The Dead Zone). The same keys as `houseInteriors`; a FLAT-suite of the long `bunks` hall
  // (bunk rows, footlockers) by the door, the small CO `office` at the end through a pier gap, and on
  // the long plan a `supply` closet under the office through a partition doorway. Its wall / floor /
  // furniture sets are THE shared military sets (mess hall, armory, radio shack, command building,
  // infirmary, quonset reuse them).
  barracksInteriors: {
    seedSalt: 0xBA22,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    // THE shared military wall: two-tone `military-block` (grey over olive drab), the CO office now and
    // then in plain painted block, the supply closet in bare concrete.
    walls: {
      bunks: { 'military-block': 1 },
      office: { 'military-block': 0.75, 'cinderblock-painted': 0.25 },
      supply: { concrete: 0.6, 'military-block': 0.4 },
    },
    floorSet: 'barracks',
    furnitureSet: 'barracks',
    // The duty roster in the bunk hall (ripped off its clip when ransacked); the base map and a
    // propaganda poster in the CO office (torn when ransacked).
    lore: [
      { decor: 'duty_roster', zone: 'bunks', skin: 'abandoned' },
      { decor: 'duty_roster_torn', zone: 'bunks', skin: 'ransacked' },
      { decor: 'wall_map', zone: 'office' },
      { decor: 'propaganda_poster', zone: 'office', skin: 'abandoned' },
      { decor: 'propaganda_poster_torn', zone: 'office', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.3, window_high_boarded: 0.06, window_high_broken: 0.03, propaganda_poster: 0.12,
        propaganda_poster_torn: 0.02, poster: 0.04, vent: 0.06, calendar: 0.03, stain: 0.1, crack: 0.06,
      },
      zones: {
        office: { kinds: { calendar: 3, vent: 0.5 } },
        supply: { kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, poster: 0, calendar: 0, window_high: 0.5, vent: 2, stain: 2, crack: 2 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
        propaganda_poster_torn: 6, poster: 0.6,
      },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    doorTrim: true,
    // Base stores: metal boxes, ammo and supply crates; no barrels indoors.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.SUPPLY_CRATE_STACK]: 0.8,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    floorplans: [
      {
        name: 'barracks', width: 17, height: 9, exitX: 9,
        piers: [{ x: 11, gap: [3, 4] }],
        partitions: [],
        zones: { bunks: { x: 1, y: 1, w: 10, h: 7 }, office: { x: 12, y: 1, w: 4, h: 7 } },
      },
      {
        name: 'barracks-long', width: 19, height: 10, exitX: 10,
        piers: [{ x: 13, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'east', to: 15 }],
        zones: { bunks: { x: 1, y: 1, w: 12, h: 8 }, office: { x: 14, y: 1, w: 4, h: 4 }, supply: { x: 14, y: 5, w: 4, h: 4 } },
      },
    ],
  },

  // Mess hall interiors (Military base): a house kind no chunk rolls — the cinder-block model of the
  // `buildings-barracks` sheet leads into one (`interiorKinds`; no mess hall building yet). The same keys as
  // `houseInteriors`; a FLAT-suite of the long `mess` hall (tables + benches) by the door, the `kitchen`
  // (serving line, stoves) down one side through a pier gap, the walk-in `pantry` off the kitchen through
  // a partition doorway. Reuses the shared military wall / floor sets.
  messHallInteriors: {
    seedSalt: 0x3E55,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      mess: { 'military-block': 1 },
      kitchen: { 'cinderblock-painted': 0.5, 'military-block': 0.3, clinical: 0.2 },
      pantry: { concrete: 0.7, 'military-block': 0.3 },
    },
    floorSet: 'mess-hall',
    furnitureSet: 'mess-hall',
    // The serving window on the hall's north run beside the kitchen pier (shuttered when the base was
    // abandoned, forced open when ransacked) first, so it gets that column; the BASIC 7 nutrition chart
    // (torn when ransacked) beside the menu board and duty roster.
    lore: [
      { decor: 'serving_window_shuttered', zone: 'mess', wall: 'pier', skin: 'abandoned' },
      { decor: 'serving_window', zone: 'mess', wall: 'pier', skin: 'ransacked' },
      { decor: 'menu_board', zone: 'mess' },
      { decor: 'duty_roster', zone: 'mess', skin: 'abandoned' },
      { decor: 'duty_roster_torn', zone: 'mess', skin: 'ransacked' },
      { decor: 'nutrition_poster', zone: 'mess', skin: 'abandoned' },
      { decor: 'nutrition_poster_torn', zone: 'mess', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.3, window_high_boarded: 0.06, window_high_broken: 0.03, propaganda_poster: 0.1,
        propaganda_poster_torn: 0.02, poster: 0.04, vent: 0.06, stain: 0.1, crack: 0.06, nutrition_poster: 0.05,
        nutrition_poster_torn: 0.01,
      },
      zones: {
        kitchen: { kinds: { propaganda_poster: 0.3, poster: 0.3, window_high: 0.6, vent: 3, stain: 3, crack: 1.5, nutrition_poster: 1.5 } },
        pantry: { kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, poster: 0, window_high: 0, vent: 1.5, stain: 2, crack: 2, nutrition_poster: 0, nutrition_poster_torn: 0 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
        propaganda_poster_torn: 6, poster: 0.6, nutrition_poster: 0.3, nutrition_poster_torn: 6,
      },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    // The kitchen's swinging door on the pier end by its gap; plain trim on the pantry doorway.
    doorTrim: { front: 'door_trim', partition: 'door_trim', pier: 'swing_door' },
    // Base stores: cardboard ration boxes, metal boxes and supply crates; no barrels.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.8, [ContainerType.SUPPLY_CRATE_STACK]: 0.8,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the pantry, supply crates there (`containerZones` / `containerZoneTypes`).
    containerZones: { pantry: 8, kitchen: 3, mess: 0.3 },
    containerZoneTypes: { pantry: { [ContainerType.SUPPLY_CRATE_STACK]: 1.6 } },
    floorplans: [
      // Kitchen down the side through the pier gap, the walk-in pantry behind it (south).
      {
        name: 'mess-hall', width: 17, height: 11, exitX: 5,
        piers: [{ x: 11, gap: [4, 5] }],
        partitions: [{ row: 6, from: 'east', to: 13 }],
        zones: { mess: { x: 1, y: 1, w: 10, h: 9 }, kitchen: { x: 12, y: 1, w: 4, h: 5 }, pantry: { x: 12, y: 6, w: 4, h: 4 } },
      },
      // A longer hall, the pantry at the north end of the side strip, the kitchen below it.
      {
        name: 'mess-hall-long', width: 19, height: 11, exitX: 6,
        piers: [{ x: 13, gap: [6, 7] }],
        partitions: [{ row: 4, from: 'east', to: 15 }],
        zones: { mess: { x: 1, y: 1, w: 12, h: 9 }, pantry: { x: 14, y: 1, w: 4, h: 3 }, kitchen: { x: 14, y: 4, w: 4, h: 6 } },
      },
    ],
  },

  // Radio shack / comms hut interiors (Military base): a house kind no chunk rolls — the `buildings-radio`
  // sheet's door leads into one (`interiorKind: 'radio-shack'`). The same keys as `houseInteriors`; a
  // FLAT-single box, one `comms` zone: radio desks on the north wall, equipment racks down the sides.
  // Reuses the shared military wall / floor sets. The last-transmissions log is art only (no readable props).
  radioShackInteriors: {
    seedSalt: 0x2AD1,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: { comms: { 'military-block': 0.8, concrete: 0.2 } },
    floorSet: 'radio-shack',
    furnitureSet: 'radio-shack',
    lore: [
      { decor: 'wall_map', zone: 'comms' },
      { decor: 'frequency_chart', zone: 'comms', skin: 'abandoned' },
      { decor: 'frequency_chart_torn', zone: 'comms', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.45,
      kinds: {
        cable_tray: 0.4, cable_tray_sagging: 0.02, transmission_log: 0.06,
        window_high: 0.2, window_high_boarded: 0.05, window_high_broken: 0.03, propaganda_poster: 0.04,
        propaganda_poster_torn: 0.01, vent: 0.08, calendar: 0.03, stain: 0.08, crack: 0.05,
      },
      // The cable tray runs on along the wall and ends where its bundle drops to the desks.
      runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
        propaganda_poster_torn: 6, cable_tray: 0.6, cable_tray_sagging: 12, transmission_log: 0.4,
      },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    doorTrim: true,
    // A hut's spares: a metal box or two, ammo now and then; no barrels.
    containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.4, [ContainerType.SUPPLY_CRATE_STACK]: 0.4,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    floorplans: [
      { name: 'comms', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
        zones: { comms: { x: 1, y: 1, w: 6, h: 5 } } },
      { name: 'comms-wide', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { comms: { x: 1, y: 1, w: 7, h: 5 } } },
    ],
  },

  // Armory interiors (Military base): a house kind no chunk rolls — the `buildings-blast-bunkers` sheet's
  // blast door leads into one (`interiorKind: 'armory'`). The same keys as `houseInteriors`; THE gun loot
  // room: an `issue` strip by the door and the arms `cage` behind a see-through cage partition
  // (`partitionMaterial`), or one bare `cage` vault. Skins: `sealed` (racks still full — the late-game
  // payoff), abandoned, ransacked. Reuses the shared military wall / floor sets. Key gating NOT done: the
  // generator places no keys, so a keyed door would shut the room for good (verify-maps' round trip).
  armoryInteriors: {
    seedSalt: 0xA2E0,
    rooms: [],
    mirrorChance: 0.5,
    skins: { sealed: 0.3, abandoned: 0.4, ransacked: 0.3 },
    walls: {
      issue: { 'military-block': 0.7, concrete: 0.3 },
      cage: { concrete: 0.6, 'military-block': 0.4 },
    },
    partitionMaterial: 'cage',
    floorSet: 'armory',
    furnitureSet: 'armory',
    // The duty roster and weapons sign-out board in the issue strip, the AMMUNITION HANDLING sign wired to the
    // cage's bars (torn when ransacked); the vault plan pins its own on its north run.
    lore: [
      { decor: 'duty_roster', zone: 'issue', skin: 'sealed' },
      { decor: 'duty_roster', zone: 'issue', skin: 'abandoned' },
      { decor: 'duty_roster_torn', zone: 'issue', skin: 'ransacked' },
      { decor: 'sign_out_board', zone: 'issue' },
      { decor: 'ammo_sign', zone: 'cage', wall: 'partition', skin: 'sealed' },
      { decor: 'ammo_sign', zone: 'cage', wall: 'partition', skin: 'abandoned' },
      { decor: 'ammo_sign_torn', zone: 'cage', wall: 'partition', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.35,
      kinds: {
        gun_rack: 0.12, gun_rack_empty: 0.1, window_high: 0.06, window_high_boarded: 0.03, propaganda_poster: 0.04,
        propaganda_poster_torn: 0.01, vent: 0.1, stain: 0.08, crack: 0.05, ammo_sign: 0.03, ammo_sign_torn: 0.01,
      },
      zones: {
        cage: { chance: 0.25, kinds: { window_high: 0, window_high_boarded: 0, propaganda_poster: 0, propaganda_poster_torn: 0, gun_rack: 2, stain: 2, ammo_sign: 0, ammo_sign_torn: 0 } },
      },
    },
    skinDecor: {
      sealed: { gun_rack_empty: 0.2, stain: 0.5, crack: 0.5, ammo_sign_torn: 0 },
      abandoned: {},
      ransacked: { gun_rack: 0.15, gun_rack_empty: 3, stain: 4, crack: 3, window_high_boarded: 4, propaganda_poster: 0.3, propaganda_poster_torn: 6, ammo_sign: 0.2, ammo_sign_torn: 4 },
    },
    weathered: { sealed: 0.12, abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { sealed: 0.06, abandoned: 0.12, ransacked: 0.25 },
    // The outer door's reinforced jamb (ARMORY / AUTHORIZED PERSONNEL ONLY; decor only, not key-gated).
    doorTrim: { front: 'armory_door_front', partition: 'cage_door' },
    // The arms room's stores: ammo crate stacks, steel crates (shotguns) and boxes; no barrels, cartons or toolboxes.
    containers: { [ContainerSite.INTERIOR_WALL]: 1 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.AMMO_CRATE_STACK]: 1.2, [ContainerType.METAL_CRATE]: 1.2, [ContainerType.METAL_BOX]: 1,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    floorplans: [
      // The cage across the back, its door at the partition's east end.
      {
        name: 'armory', width: 11, height: 9, exitX: 4,
        piers: [],
        partitions: [{ row: 4, from: 'west', to: 7 }],
        zones: { issue: { x: 1, y: 1, w: 9, h: 3 }, cage: { x: 1, y: 4, w: 9, h: 4 } },
      },
      // A wider issue strip, the cage door at the partition's west end.
      {
        name: 'armory-wide', width: 13, height: 9, exitX: 7,
        piers: [],
        partitions: [{ row: 4, from: 'east', to: 3 }],
        zones: { issue: { x: 1, y: 1, w: 11, h: 3 }, cage: { x: 1, y: 4, w: 11, h: 4 } },
      },
      // A bare vault: one box, racks round the walls.
      { name: 'armory-vault', width: 9, height: 8, exitX: 4, piers: [], partitions: [],
        zones: { cage: { x: 1, y: 1, w: 7, h: 6 } },
        lore: [
          { decor: 'sign_out_board', zone: 'cage' },
          { decor: 'ammo_sign', zone: 'cage', skin: 'sealed' },
          { decor: 'ammo_sign', zone: 'cage', skin: 'abandoned' },
          { decor: 'ammo_sign_torn', zone: 'cage', skin: 'ransacked' },
        ] },
    ],
  },

  // Pump house / substation interiors (Industrial / Junkyard): a house kind no chunk rolls — the
  // `buildings-pumphouses` sheet's door leads into one (`interiorKind: 'pump-house'`). The same keys as
  // `houseInteriors`; a FLAT-single box, one `pump` zone (pump machinery, the generator, gauge panels), the
  // `substation` plan adds a `transformer` bay behind a cage partition. The ladder down to a maintenance
  // tunnel is skipped (MULTI-LEVEL); the generator repair is art only (broken / running props, no mechanic).
  pumpHouseInteriors: {
    seedSalt: 0x9A51,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      pump: { concrete: 0.45, cinderblock: 0.35, steel: 0.2 },
      transformer: { concrete: 0.6, cinderblock: 0.4 },
    },
    floorSet: 'pump-house',
    furnitureSet: 'pump-house',
    // The DANGER HIGH VOLTAGE sign wired to the transformer bay's cage (substation only), a breaker panel
    // on the pump room's run (its door hanging open when ransacked).
    lore: [
      { decor: 'high_voltage_sign', zone: 'transformer', wall: 'partition' },
      { decor: 'breaker_panel', zone: 'pump', skin: 'abandoned' },
      { decor: 'breaker_panel_open', zone: 'pump', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.6,
      kinds: {
        pipe_run: 0.5, valve_wheel: 0.15, pressure_gauges: 0.1, transformer_cage: 0.04, high_voltage_sign: 0.03,
        pipe: 0.06, vent: 0.08, window_high: 0.06, window_high_boarded: 0.03, stain: 0.08, crack: 0.05,
      },
      // The bay's only run is its cage partition: nothing rolls on the bars but the pinned sign.
      zones: { transformer: { chance: 0 } },
      // The pipe runs on along the wall, elbowing down into the floor at its ends; a middle may carry a valve.
      runs: [{ kinds: ['pipe_run'], extend: 0.85, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
        inner: { chance: 0.5, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } }],
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 3, crack: 3, window_high: 0.5, window_high_boarded: 4, pipe_run_leaking: 6 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    doorTrim: { front: 'door_trim', partition: 'cage_door' },
    // A utility hut's spares: toolboxes, steel boxes, an oil drum; no wooden barrels.
    containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.TOOLBOX]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_BARREL]: 0.4,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
      },
    },
    floorplans: [
      { name: 'pump', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
        zones: { pump: { x: 1, y: 1, w: 6, h: 5 } } },
      { name: 'pump-wide', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { pump: { x: 1, y: 1, w: 7, h: 5 } } },
      // The substation: a transformer bay across the back behind cage bars, its gate at the partition's west end.
      { name: 'substation', width: 9, height: 8, exitX: 5, piers: [],
        partitions: [{ row: 4, from: 'east', to: 3, material: 'cage' }],
        zones: { pump: { x: 1, y: 1, w: 7, h: 3 }, transformer: { x: 1, y: 4, w: 7, h: 3 } } },
    ],
  },

  // Quonset hut interiors (Military base): a house kind no chunk rolls — the `buildings-quonsets` sheet's
  // south end-wall door leads into one (`interiorKind: 'quonset'`). The same keys as `houseInteriors`, plus
  // `northDepth` 1 (the tall arched end wall). A FLAT-single open half-cylinder, one `hut` zone, long
  // north-south from the door: `supply` (crate stacks, stored tents), `triage` (a field-hospital cot row
  // down each side of a clear aisle), `ransacked` (a picked-over supply depot).
  quonsetInteriors: {
    seedSalt: 0x0A75,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { supply: 0.45, triage: 0.35, ransacked: 0.2 },
    // The arched shell: galvanized `quonset` or the olive-drab `quonset-olive`.
    walls: { hut: { quonset: 0.6, 'quonset-olive': 0.4 } },
    floorSet: 'quonset',
    furnitureSet: 'quonset',
    lore: [
      { decor: 'wall_map', zone: 'hut', skin: 'supply' },
      { decor: 'duty_roster', zone: 'hut', skin: 'triage' },
      { decor: 'duty_roster_torn', zone: 'hut', skin: 'ransacked' },
      { decor: 'louvre_vent', zone: 'hut', skin: 'supply' },
      { decor: 'louvre_vent', zone: 'hut', skin: 'triage' },
      { decor: 'louvre_vent', zone: 'hut', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.2, window_high_boarded: 0.04, window_high_broken: 0.03, propaganda_poster: 0.06,
        propaganda_poster_torn: 0.01, vent: 0.12, stain: 0.12, crack: 0.04, louvre_vent: 0.14, arch_rib: 0.18,
      },
    },
    skinDecor: {
      supply: {},
      triage: { propaganda_poster: 0.3, stain: 1.5 },
      ransacked: {
        stain: 3, crack: 2, window_high_boarded: 5, window_high_broken: 5, window_high: 0.5, propaganda_poster: 0.3,
        propaganda_poster_torn: 6, arch_rib: 0.7,
      },
    },
    weathered: { supply: 0.25, triage: 0.3, ransacked: 0.45 },
    weatheredFloor: { supply: 0.12, triage: 0.15, ransacked: 0.25 },
    // The end wall's door leaves swung open flat either side of the doorway (run + the face row under it).
    doorTrim: { front: 'end_door' },
    // Base stores: supply and ammo crate stacks, metal boxes, ration cartons; no barrels.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.SUPPLY_CRATE_STACK]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.METAL_BOX]: 0.8,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.5, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    // Rows 0-1 are the tall end wall, so the zone starts on row 2; the door on the middle column.
    floorplans: [
      { name: 'hut', width: 11, height: 12, exitX: 5, piers: [], partitions: [],
        zones: { hut: { x: 1, y: 2, w: 9, h: 9 } } },
      { name: 'hut-long', width: 11, height: 14, exitX: 5, piers: [], partitions: [],
        zones: { hut: { x: 1, y: 2, w: 9, h: 11 } } },
    ],
  },

  // Infirmary interiors (Military base): a house kind no chunk rolls — no military infirmary building is
  // shipped, so nothing leads in (the Town Center `buildings-clinics` sheet now leads into the clinic). The same keys as `houseInteriors`; a FLAT-suite of the long
  // `ward` (bed / cot rows, privacy curtains) by the door, the `exam` room through a pier gap, and on the long
  // plan the `isolation` (quarantine) room under it through a partition doorway. Its medical floor / wall
  // decor / furniture sets are THE shared medical sets (the clinic and the lab reuse them).
  infirmaryInteriors: {
    seedSalt: 0x1F12,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.35, quarantine: 0.2 },
    walls: {
      ward: { clinical: 0.7, 'military-block': 0.3 },
      exam: { clinical: 1 },
      isolation: { clinical: 0.7, concrete: 0.3 },
    },
    floorSet: 'infirmary',
    furnitureSet: 'infirmary',
    // The first-aid station in the ward (looted when ransacked), the eye chart in the exam room, and the
    // lab-experiment breadcrumb: a QUARANTINE notice on the isolation room's partition (torn when
    // ransacked), and on the ward's north run too when the base was sealed under quarantine.
    lore: [
      { decor: 'first_aid_station', zone: 'ward', skin: 'abandoned' },
      { decor: 'first_aid_station', zone: 'ward', skin: 'quarantine' },
      { decor: 'first_aid_station_looted', zone: 'ward', skin: 'ransacked' },
      { decor: 'quarantine_notice', zone: 'ward', skin: 'quarantine' },
      { decor: 'health_poster', zone: 'ward' },
      { decor: 'eye_chart', zone: 'exam' },
      { decor: 'quarantine_notice', zone: 'isolation', wall: 'partition', skin: 'abandoned' },
      { decor: 'quarantine_notice', zone: 'isolation', wall: 'partition', skin: 'quarantine' },
      { decor: 'quarantine_notice_torn', zone: 'isolation', wall: 'partition', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.45,
      kinds: {
        curtain_rail: 0.8, curtain_rail_open: 0.1, curtain_rail_torn: 0.02, first_aid_station: 0.03,
        first_aid_station_looted: 0.01, anatomy_poster: 0.03, eye_chart: 0.01, quarantine_notice: 0.01,
        quarantine_notice_torn: 0.005, biohazard_sign: 0.01, window_high: 0.2, window_high_boarded: 0.05,
        window_high_broken: 0.03, health_poster: 0.05, vent: 0.08, stain: 0.12, crack: 0.05,
      },
      // The privacy curtain runs on along its rail between the cots, its ends at the stops.
      runs: [{ kinds: ['curtain_rail'], extend: 0.8, west: 'curtain_rail_west', east: 'curtain_rail_east', single: 'curtain_rail_single' }],
      zones: {
        exam: { kinds: { curtain_rail: 0.4, curtain_rail_open: 1.5, anatomy_poster: 5, eye_chart: 0, window_high: 0.5 } },
        isolation: {
          kinds: {
            curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, anatomy_poster: 0, eye_chart: 0, first_aid_station: 0.5,
            biohazard_sign: 12, quarantine_notice: 6, quarantine_notice_torn: 6, window_high: 0.3, health_poster: 0, vent: 2, stain: 2,
          },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, curtain_rail: 0.4,
        curtain_rail_open: 2, curtain_rail_torn: 14, first_aid_station: 0.2, first_aid_station_looted: 6,
        quarantine_notice: 0.3, quarantine_notice_torn: 6,
      },
      quarantine: { stain: 2, window_high_boarded: 8, window_high: 0.3, biohazard_sign: 8, quarantine_notice: 5, curtain_rail_open: 0.5 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, quarantine: 0.35 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25, quarantine: 0.2 },
    doorTrim: true,
    // Medical stores: metal boxes, supply crates, cartons of dressings; no barrels.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.8,
        [ContainerType.AMMO_CRATE_STACK]: 0.15, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    floorplans: [
      {
        name: 'infirmary', width: 17, height: 10, exitX: 5,
        piers: [{ x: 11, gap: [3, 4] }],
        partitions: [],
        zones: { ward: { x: 1, y: 1, w: 10, h: 8 }, exam: { x: 12, y: 1, w: 4, h: 8 } },
      },
      {
        name: 'infirmary-long', width: 19, height: 10, exitX: 6,
        piers: [{ x: 13, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'east', to: 15 }],
        zones: { ward: { x: 1, y: 1, w: 12, h: 8 }, exam: { x: 14, y: 1, w: 4, h: 4 }, isolation: { x: 14, y: 5, w: 4, h: 4 } },
      },
    ],
  },

  // Medical clinic interiors (Downtown): a house kind no chunk rolls — the Town Center `buildings-clinics`
  // sheet leads in (`interiorKind: 'clinic'`). The same keys as `houseInteriors`; a FLAT-suite in four bays
  // split by three piers: the `waiting` room (reception desk, chair rows) by the door, the operating room
  // (`surgery`) and the `pharmacy` closet (the loot room) behind it off one pier gap, a `corridor` off the
  // other leading on to the `exam` / `exam2` rooms. Reuses THE shared medical sets. Stairs down from the
  // corridor to the morgue basement (`levels`, `CONFIG.morgueInteriors`).
  clinicInteriors: {
    seedSalt: 0xC71C,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.4, quarantine: 0.15 },
    walls: {
      waiting: { clinical: 0.5, 'drywall-commercial': 0.3, 'cinderblock-painted': 0.2 },
      corridor: { clinical: 1 },
      exam: { clinical: 1 },
      exam2: { clinical: 1 },
      surgery: { clinical: 1 },
      pharmacy: { clinical: 0.6, cinderblock: 0.4 },
    },
    floorSet: 'clinic',
    furnitureSet: 'clinic',
    // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
    levels: [{ link: 'stairs-down', kind: 'morgue', zone: 'corridor', chance: 0.75, name: 'Morgue', style: 'concrete', inheritSkin: true }],
    // The check-in window and the first-aid station in the waiting room (smashed / looted when ransacked, a
    // QUARANTINE notice when the town sealed it), the scrub sink and X-ray lightbox in the operating room
    // (dead when ransacked), the eye chart and a room sign in the exam room, an anatomy chart on the second
    // exam room's partition, the green cross on the pharmacy closet's.
    lore: [
      { decor: 'first_aid_station', zone: 'waiting', skin: 'abandoned' },
      { decor: 'first_aid_station_looted', zone: 'waiting', skin: 'ransacked' },
      { decor: 'quarantine_notice', zone: 'waiting', skin: 'quarantine' },
      { decor: 'reception_window', zone: 'waiting', skin: 'abandoned' },
      { decor: 'reception_window', zone: 'waiting', skin: 'quarantine' },
      { decor: 'reception_window_broken', zone: 'waiting', skin: 'ransacked' },
      { decor: 'scrub_sink', zone: 'surgery' },
      { decor: 'x_ray_viewer', zone: 'surgery', skin: 'abandoned' },
      { decor: 'x_ray_viewer', zone: 'surgery', skin: 'quarantine' },
      { decor: 'x_ray_viewer_dark', zone: 'surgery', skin: 'ransacked' },
      { decor: 'eye_chart', zone: 'exam' },
      { decor: 'exam_room_sign', zone: 'exam' },
      { decor: 'anatomy_poster', zone: 'exam2', wall: 'partition' },
      { decor: 'pharmacy_cross', zone: 'pharmacy', wall: 'partition' },
    ],
    decor: {
      chance: 0.35,
      kinds: {
        curtain_rail: 0.3, curtain_rail_open: 0.1, curtain_rail_torn: 0.01, anatomy_poster: 0.04, health_poster: 0.06,
        biohazard_sign: 0.01, first_aid_station: 0.02, first_aid_station_looted: 0.01, quarantine_notice: 0.005,
        quarantine_notice_torn: 0.005, exam_room_sign: 0.03, x_ray_viewer: 0.02, x_ray_viewer_dark: 0.01,
        waiting_room_tv: 0.02, waiting_room_tv_smashed: 0.01, clinic_hours_sign: 0.02, scrub_sink: 0.005,
        window_blinds: 0.12, window_blinds_broken: 0.03, vent: 0.08, stain: 0.1, crack: 0.05,
      },
      runs: [{ kinds: ['curtain_rail'], extend: 0.8, west: 'curtain_rail_west', east: 'curtain_rail_east', single: 'curtain_rail_single' }],
      zones: {
        waiting: {
          chance: 0.55,
          kinds: {
            curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, anatomy_poster: 0, exam_room_sign: 0, x_ray_viewer: 0,
            x_ray_viewer_dark: 0, scrub_sink: 0, waiting_room_tv: 10, waiting_room_tv_smashed: 8, clinic_hours_sign: 8, health_poster: 2,
          },
        },
        corridor: {
          kinds: {
            curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, window_blinds: 0, window_blinds_broken: 0, waiting_room_tv: 0,
            waiting_room_tv_smashed: 0, clinic_hours_sign: 0, x_ray_viewer: 0, x_ray_viewer_dark: 0, scrub_sink: 0, exam_room_sign: 8, health_poster: 2,
          },
        },
        exam: { kinds: { anatomy_poster: 3, x_ray_viewer: 1.5, waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, scrub_sink: 0 } },
        exam2: { kinds: { anatomy_poster: 3, x_ray_viewer: 1.5, exam_room_sign: 2, waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, scrub_sink: 0 } },
        surgery: {
          kinds: {
            curtain_rail: 0.3, curtain_rail_open: 0.3, window_blinds: 0, window_blinds_broken: 0, health_poster: 0, exam_room_sign: 0,
            waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, biohazard_sign: 6, first_aid_station: 2, x_ray_viewer: 2, scrub_sink: 0,
          },
        },
        pharmacy: {
          kinds: {
            curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, window_blinds: 0, window_blinds_broken: 0, anatomy_poster: 0, exam_room_sign: 0,
            waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, x_ray_viewer: 0, x_ray_viewer_dark: 0, scrub_sink: 0,
            health_poster: 4, biohazard_sign: 3, stain: 1.5,
          },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_blinds: 0.5, window_blinds_broken: 5, curtain_rail: 0.5, curtain_rail_open: 2, curtain_rail_torn: 12,
        first_aid_station: 0.2, first_aid_station_looted: 6, quarantine_notice_torn: 4, x_ray_viewer: 0.3, x_ray_viewer_dark: 5,
        waiting_room_tv: 0.3, waiting_room_tv_smashed: 6,
      },
      quarantine: { stain: 2, biohazard_sign: 8, quarantine_notice: 6, quarantine_notice_torn: 2, curtain_rail_open: 0.5, window_blinds_broken: 2 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, quarantine: 0.35 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25, quarantine: 0.2 },
    // The OR's double swing doors on the pier beside its gap, the pharmacy's raised security grille on its
    // partition doorway (`doorTrim.zones`); door casings everywhere else.
    doorTrim: {
      front: 'door_trim', partition: 'door_trim',
      zones: { surgery: { pier: 'or_doors' }, pharmacy: { partition: 'pharmacy_shutter' } },
    },
    // Clinic stores: steel boxes, cartons of dressings, supply crates; no barrels or ammo.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6,
        [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the pharmacy, supply crates there (`containerZones` / `containerZoneTypes`).
    containerZones: { pharmacy: 4, corridor: 0.5, waiting: 0.5 },
    containerZoneTypes: { pharmacy: { [ContainerType.SUPPLY_CRATE_STACK]: 1.4 } },
    // West to east: surgery over the pharmacy (one pier gap opens on both, the partition doorway right
    // inside it), the waiting room with the door, the corridor, the two exam rooms (the same trick).
    floorplans: [
      {
        name: 'clinic', width: 24, height: 11, exitX: 10,
        piers: [{ x: 6, gap: [5, 6] }, { x: 14, gap: [3, 4] }, { x: 17, gap: [5, 6] }],
        partitions: [{ row: 6, from: 'west', to: 4 }, { row: 6, from: 'east', to: 19 }],
        zones: {
          surgery: { x: 1, y: 1, w: 5, h: 5 }, pharmacy: { x: 1, y: 6, w: 5, h: 4 }, waiting: { x: 7, y: 1, w: 7, h: 9 },
          corridor: { x: 15, y: 1, w: 2, h: 9 }, exam: { x: 18, y: 1, w: 5, h: 5 }, exam2: { x: 18, y: 6, w: 5, h: 4 },
        },
      },
      {
        name: 'clinic-wide', width: 26, height: 12, exitX: 11,
        piers: [{ x: 7, gap: [6, 7] }, { x: 16, gap: [3, 4] }, { x: 19, gap: [5, 6] }],
        partitions: [{ row: 7, from: 'west', to: 5 }, { row: 6, from: 'east', to: 21 }],
        zones: {
          surgery: { x: 1, y: 1, w: 6, h: 6 }, pharmacy: { x: 1, y: 7, w: 6, h: 4 }, waiting: { x: 8, y: 1, w: 8, h: 10 },
          corridor: { x: 17, y: 1, w: 2, h: 10 }, exam: { x: 20, y: 1, w: 5, h: 5 }, exam2: { x: 20, y: 6, w: 5, h: 5 },
        },
      },
    ],
  },

  // Clinic morgue (the clinic basement, MULTI-LEVEL): a house kind reached only down the clinic's stairs
  // (`clinicInteriors.levels`). wh1, cold and dark: the autopsy room (`morgue`, the body-drawer cold wall
  // on its north run), and in the larger plan a walk-in `cooler` behind a pier.
  morgueInteriors: {
    seedSalt: 0x3062,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.4, quarantine: 0.15 },
    walls: { morgue: { clinical: 1 }, cooler: { clinical: 0.6, steel: 0.4 } },
    floorSet: 'morgue',
    furnitureSet: 'morgue',
    lore: [
      { decor: 'body_drawers', zone: 'morgue', skin: 'abandoned' },
      { decor: 'body_drawers_open', zone: 'morgue', skin: 'abandoned' },
      { decor: 'body_drawers_bloodied', zone: 'morgue', skin: 'ransacked' },
      { decor: 'body_drawers_open', zone: 'morgue', skin: 'ransacked' },
      { decor: 'body_drawers', zone: 'morgue', skin: 'quarantine' },
      { decor: 'quarantine_notice', zone: 'morgue', skin: 'quarantine' },
      { decor: 'morgue_sign', zone: 'morgue' },
      { decor: 'scrub_sink', zone: 'morgue' },
      { decor: 'frost_creep', zone: 'cooler' },
    ],
    decor: {
      chance: 0.6,
      kinds: {
        body_drawers: 0.4, body_drawers_open: 0.08, body_drawers_bloodied: 0.02, frost_creep: 0.04, bare_bulb: 0.05, bare_bulb_out: 0.06,
        biohazard_sign: 0.03, x_ray_viewer: 0.02, x_ray_viewer_dark: 0.02, vent: 0.06, stain: 0.12, crack: 0.05,
      },
      zones: { cooler: { kinds: { frost_creep: 8, body_drawers: 1.5, x_ray_viewer: 0, x_ray_viewer_dark: 0, biohazard_sign: 0.5 } } },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, x_ray_viewer: 0.3, x_ray_viewer_dark: 4, body_drawers: 0.5, body_drawers_open: 4, body_drawers_bloodied: 10, bare_bulb: 0.3, bare_bulb_out: 4 },
      quarantine: { stain: 2, biohazard_sign: 8, quarantine_notice: 6, body_drawers_bloodied: 4 },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5, quarantine: 0.4 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3, quarantine: 0.25 },
    doorTrim: { front: 'door_trim' },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.4,
        [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    floorplans: [
      { name: 'morgue', width: 13, height: 8, exitX: 3, piers: [], partitions: [],
        zones: { morgue: { x: 1, y: 1, w: 11, h: 6 } } },
      { name: 'morgue-suite', width: 15, height: 9, exitX: 3, piers: [{ x: 10, gap: [3, 4] }], partitions: [],
        zones: { morgue: { x: 1, y: 1, w: 9, h: 7 }, cooler: { x: 11, y: 1, w: 3, h: 7 } } },
    ],
  },

  // Detached garage interiors (Suburbs): a house kind no chunk rolls — the door of a sheet building
  // whose `CONFIG.buildings.sheets` entry sets `interiorKind: 'garage'` leads into one. The same keys as
  // `houseInteriors`; a FLAT-single box (no piers or partitions), the `workshop` strip (workbench,
  // shelving) beside the `bay` (car on blocks). `containers` / `containerTypes` tune its room containers
  // as a bunker template's do.
  garageInteriors: {
    seedSalt: 0x6A2A,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.6, ransacked: 0.4 },
    walls: {
      workshop: { 'stud-plywood': 1 },
      bay: { 'stud-plywood': 1 },
    },
    floorSet: 'garage',
    furnitureSet: 'garage',
    // A pegboard always hangs over the workbench; a 2-car plan's second bay is a closed roll-up door
    // (its floorplan's `lore`), the first the open one you came in by.
    lore: [{ decor: 'pegboard', zone: 'workshop' }],
    decor: {
      chance: 0.25,
      kinds: {
        pegboard: 0.15, pegboard_empty: 0.05, window_dark: 0.1, window_boarded: 0.08, poster: 0.08, stain: 0.2,
        crack: 0.06, outlet: 0.08, tire_rack: 0.04, fan_belts: 0.04,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { pegboard: 0.3, pegboard_empty: 5, stain: 3, crack: 3, window_boarded: 2, window_dark: 2 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    // The way out is the open roll-up door: an artless threshold, its steel tracks on the band ends
    // either side (`doorTrim` names the decor drawn there).
    exitType: 'doorway',
    doorTrim: 'rollup_track',
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 1.5 } },
    floorplans: [
      { name: '1-car', width: 9, height: 8, exitX: 5, piers: [], partitions: [],
        zones: { workshop: { x: 1, y: 1, w: 3, h: 6 }, bay: { x: 4, y: 1, w: 4, h: 6 } } },
      { name: '2-car', width: 12, height: 8, exitX: 5, piers: [], partitions: [],
        zones: { workshop: { x: 1, y: 1, w: 3, h: 6 }, bay: { x: 4, y: 1, w: 7, h: 6 } },
        lore: [{ decor: 'rollup_door_west', x: 8 }, { decor: 'rollup_door', x: 9 }, { decor: 'rollup_door_east', x: 10 }] },
    ],
  },

  // Auto repair shop interiors (Industrial): a house kind no chunk rolls — the `buildings-autoshops`
  // sheet's office door leads into one (`interiorKind: 'auto-shop'`). The same keys as
  // `houseInteriors`; a FLAT-suite of the open service `bay` by the door (car on the lift, closed
  // roll-up bay doors on its north run) and the `parts` room behind a partition doorway or down one
  // side through a pier gap. An open service pit leads down into the pit room (`levels`).
  autoShopInteriors: {
    seedSalt: 0xA570,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.6, ransacked: 0.4 },
    walls: {
      bay: { cinderblock: 0.45, corrugated: 0.35, 'cinderblock-painted': 0.2 },
      parts: { 'stud-plywood': 0.5, cinderblock: 0.3, corrugated: 0.2 },
    },
    floorSet: 'auto-shop',
    furnitureSet: 'auto-shop',
    // MULTI-LEVEL: the open service pit's ladder end (its `service_pit_open` stamp, `onStamp`) is a steel
    // ladder down into the one-wide pit room, its ladder back up. A covered pit stays a floor stamp.
    levels: [{
      link: 'grate-hole', template: 'service-pit', chance: 1, name: 'Service Pit',
      onStamp: { sheet: 'floor-garage-pit', kind: 'service_pit_open', cell: [0, 0] },
    }],
    // A pegboard over the parts room's back wall and the parts-supplier calendar in the bay (its
    // floorplan's `lore`, after the roll-up door pins); tire racks and fan belts favour the parts room.
    decor: {
      chance: 0.3,
      kinds: {
        pegboard: 0.15, pegboard_empty: 0.05, window_dark: 0.08, window_boarded: 0.08, poster: 0.06, stain: 0.2,
        crack: 0.06, outlet: 0.06, pipe: 0.06, tire_rack: 0.25, tire_rack_empty: 0.05, fan_belts: 0.16, oil_sign: 0.12,
        hoist_chain: 0.06,
      },
      zones: {
        parts: { chance: 0.25, kinds: { window_dark: 0, window_boarded: 0, pegboard: 2, tire_rack: 2, fan_belts: 2.5, oil_sign: 0.5 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        pegboard: 0.3, pegboard_empty: 5, stain: 3, crack: 3, window_boarded: 2, window_dark: 2,
        tire_rack: 0.3, tire_rack_empty: 6, fan_belts: 0.5,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    doorTrim: { front: 'door_trim', partition: 'door_trim' },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.TOOLBOX]: 1.5, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_BARREL]: 0.5, [ContainerType.WOODEN_BARREL]: 0,
      },
    },
    floorplans: [
      // The parts room across the back, through a doorway at the partition's east end.
      {
        name: 'bay-back', width: 14, height: 12, exitX: 2,
        piers: [],
        partitions: [{ row: 7, from: 'west', to: 9 }],
        zones: { bay: { x: 1, y: 1, w: 12, h: 6 }, parts: { x: 1, y: 7, w: 12, h: 4 } },
        lore: [
          { decor: 'rollup_door_west', x: 5 }, { decor: 'rollup_door', x: 6 }, { decor: 'rollup_door_east', x: 7 },
          { decor: 'rollup_door_west', x: 9 }, { decor: 'rollup_door', x: 10 }, { decor: 'rollup_door_east', x: 11 },
          { decor: 'pegboard', zone: 'parts', wall: 'partition' }, { decor: 'shop_calendar', zone: 'bay' },
        ],
      },
      // The parts room down one side, through the pier's gap.
      {
        name: 'bay-side', width: 15, height: 10, exitX: 2,
        piers: [{ x: 10, gap: [4, 5] }],
        partitions: [],
        zones: { bay: { x: 1, y: 1, w: 9, h: 8 }, parts: { x: 11, y: 1, w: 3, h: 8 } },
        lore: [
          { decor: 'rollup_door_west', x: 5 }, { decor: 'rollup_door', x: 6 }, { decor: 'rollup_door_east', x: 7 },
          { decor: 'pegboard', zone: 'parts' }, { decor: 'shop_calendar', zone: 'bay' },
        ],
      },
    ],
  },

  // Motor pool garage interiors (Military base): a house kind no chunk rolls — the `buildings-motorpools`
  // sheet's door leads into one (`interiorKind: 'motor-pool'`). The same keys as `houseInteriors`, plus
  // `northDepth` 1 (a 2-high shed). A FLAT-single box: the open vehicle `bays` (closed roll-up doors on
  // their north run, a Humvee husk, painted bay lines) beside a `tools` strip (benches, tool chests, parts
  // shelving). Reuses the auto shop's garage props and floors and the shared military / corrugated walls.
  motorPoolInteriors: {
    seedSalt: 0x3B01,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      bays: { corrugated: 0.6, 'military-block': 0.4 },
      tools: { 'military-block': 0.6, corrugated: 0.4 },
    },
    floorSet: 'motor-pool',
    furnitureSet: 'motor-pool',
    // A pegboard over the tool strip; the 2-high roll-up doors, a chain hoist (its bare chain and hook when
    // ransacked) and the duty roster (torn when ransacked) in the bays (its floorplan's `lore`).
    lore: [{ decor: 'pegboard', zone: 'tools' }],
    decor: {
      chance: 0.3,
      kinds: {
        pegboard: 0.1, pegboard_empty: 0.04, tire_rack: 0.15, tire_rack_empty: 0.04, fan_belts: 0.12, oil_sign: 0.06,
        window_high: 0.18, window_high_boarded: 0.04, window_high_broken: 0.03, propaganda_poster: 0.04,
        vent: 0.08, pipe: 0.06, stain: 0.16, crack: 0.06, hoist_chain_tall: 0.15, hoist_chain_tall_hook: 0.06,
      },
      zones: {
        tools: { chance: 0.35, kinds: { window_high: 0.3, pegboard: 3, pegboard_empty: 2, fan_belts: 2.5, tire_rack: 1.5, hoist_chain_tall: 0, hoist_chain_tall_hook: 0 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        pegboard: 0.3, pegboard_empty: 5, tire_rack: 0.3, tire_rack_empty: 6, stain: 3, crack: 3,
        window_high: 0.5, window_high_boarded: 5, window_high_broken: 5, propaganda_poster: 0.3,
        hoist_chain_tall: 0.5, hoist_chain_tall_hook: 3,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    doorTrim: true,
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.TOOLBOX]: 1.2, [ContainerType.METAL_BOX]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.3,
        [ContainerType.METAL_BARREL]: 0.6, [ContainerType.WOODEN_BARREL]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so the zones start on row 2. The person door at the bays' west end,
    // the closed roll-up bay doors along their north run, the tool strip down the east side.
    floorplans: [
      { name: 'motor-pool', width: 16, height: 12, exitX: 2, piers: [], partitions: [],
        zones: { bays: { x: 1, y: 2, w: 11, h: 9 }, tools: { x: 12, y: 2, w: 3, h: 9 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 4 }, { decor: 'rollup_door_tall', x: 5 }, { decor: 'rollup_door_tall_east', x: 6 },
          { decor: 'rollup_door_tall_west', x: 8 }, { decor: 'rollup_door_tall', x: 9 }, { decor: 'rollup_door_tall_east', x: 10 },
          { decor: 'hoist_chain_tall', zone: 'bays', skin: 'abandoned' }, { decor: 'hoist_chain_tall_hook', zone: 'bays', skin: 'ransacked' },
          { decor: 'duty_roster', zone: 'bays', skin: 'abandoned' }, { decor: 'duty_roster_torn', zone: 'bays', skin: 'ransacked' },
        ] },
      { name: 'motor-pool-wide', width: 19, height: 12, exitX: 2, piers: [], partitions: [],
        zones: { bays: { x: 1, y: 2, w: 14, h: 9 }, tools: { x: 15, y: 2, w: 3, h: 9 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
          { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
          { decor: 'hoist_chain_tall', zone: 'bays', skin: 'abandoned' }, { decor: 'hoist_chain_tall_hook', zone: 'bays', skin: 'ransacked' },
          { decor: 'duty_roster', zone: 'bays', skin: 'abandoned' }, { decor: 'duty_roster_torn', zone: 'bays', skin: 'ransacked' },
        ] },
    ],
  },

  // Storefront interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — every building
  // interior of a `rooms` chunk is a storefront. The same keys as `houseInteriors`; a FLAT-suite of the
  // front `retail` floor (by the door) and the `stock` room behind a partition doorway, where the good
  // loot lives. A `skin` is the shop on those bones (video rental, pharmacy, liquor store, arcade, pawn
  // shop, laundromat, office).
  storefrontInteriors: {
    seedSalt: 0x5F0E,
    rooms: ['Town Center'],
    mirrorChance: 0.5,
    skins: { 'video-rental': 1, pharmacy: 1, liquor: 1, arcade: 1, 'pawn-shop': 1, laundromat: 1, office: 1 },
    walls: {
      retail: { 'drywall-commercial': 0.5, 'drywall-painted': 0.3, drywall: 0.2 },
      stock: { cinderblock: 0.6, concrete: 0.4 },
    },
    floorSet: 'storefront',
    furnitureSet: 'storefront',
    // Each skin's signature sign, pinned on the retail floor's north run.
    lore: [
      { decor: 'new_releases', zone: 'retail', skin: 'video-rental' },
      { decor: 'pharmacy_cross', zone: 'retail', skin: 'pharmacy' },
      { decor: 'beer_neon', zone: 'retail', skin: 'liquor' },
      { decor: 'arcade_marquee', zone: 'retail', skin: 'arcade' }, { decor: 'high_score_board', zone: 'retail', skin: 'arcade' },
      { decor: 'pawn_sign', zone: 'retail', skin: 'pawn-shop' }, { decor: 'guitar_wall', zone: 'retail', skin: 'pawn-shop' },
      { decor: 'laundromat_sign', zone: 'retail', skin: 'laundromat' }, { decor: 'laundry_rules', zone: 'retail', skin: 'laundromat' },
      { decor: 'office_directory', zone: 'retail', skin: 'office' }, { decor: 'whiteboard', zone: 'retail', skin: 'office' },
    ],
    // The laundromat's back is bare block; the office is all commercial drywall.
    wallsBySkin: {
      laundromat: { retail: { 'cinderblock-painted': 0.6, 'drywall-commercial': 0.4 } },
      office: { retail: { 'drywall-commercial': 0.8, 'drywall-painted': 0.2 } },
    },
    // Storefront glass dominates the retail run; the per-shop packs are zeroed for the other skins
    // (`skinDecor`), and the stock room (`zones.stock`) gets no glass or shop dressing, only grime.
    decor: {
      chance: 0.3,
      kinds: {
        window_storefront: 0.5, window_storefront_boarded: 0.2, poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04,
        light_switch: 0.03, movie_posters: 0.25, new_releases: 0.05, health_poster: 0.2, pharmacy_cross: 0.04,
        beer_neon: 0.12, lotto_sign: 0.12,
        arcade_marquee: 0.04, arcade_posters: 0.25, high_score_board: 0.06, prize_wall: 0.08, change_machine: 0.08,
        change_machine_smashed: 0.05, pawn_sign: 0.04, guitar_wall: 0.15, guitar_wall_empty: 0.1, tool_wall: 0.12,
        tv_shelf: 0.12, window_barred: 0.4, window_barred_broken: 0.12, handgun_board: 0.05, laundromat_sign: 0.04,
        laundry_rules: 0.12, dryer_vent: 0.15, office_directory: 0.04, whiteboard: 0.1, whiteboard_smeared: 0.08,
        motivational_poster: 0.15, wall_clock: 0.08, window_blinds: 0.3, corkboard: 0.06,
      },
      zones: {
        retail: { chance: 0.6 },
        stock: {
          chance: 0.2,
          kinds: {
            window_storefront: 0, window_storefront_boarded: 0, movie_posters: 0, new_releases: 0, health_poster: 0,
            pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0, poster: 2, stain: 3, crack: 3,
            arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0,
            pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
            handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, office_directory: 0, motivational_poster: 0, window_blinds: 0,
          },
        },
      },
    },
    skinDecor: {
      'video-rental': {
        health_poster: 0, pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0, arcade_marquee: 0, arcade_posters: 0,
        high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0, pawn_sign: 0,
        guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
        handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0, whiteboard: 0,
        whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
      },
      pharmacy: {
        movie_posters: 0, new_releases: 0, beer_neon: 0, lotto_sign: 0, arcade_marquee: 0, arcade_posters: 0,
        high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0, pawn_sign: 0,
        guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
        handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0, whiteboard: 0,
        whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
      },
      liquor: {
        movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, window_storefront_boarded: 1.5,
        arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
        change_machine_smashed: 0, pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0,
        window_barred: 0, window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0,
        dryer_vent: 0, office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0,
        wall_clock: 0, window_blinds: 0, corkboard: 0,
      },
      arcade: {
        pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0,
        window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0,
        office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0,
        window_blinds: 0, corkboard: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0,
        beer_neon: 0, lotto_sign: 0, window_storefront: 0.6, poster: 2,
      },
      'pawn-shop': {
        arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
        change_machine_smashed: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0,
        whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
        movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0,
        window_storefront: 0.2, window_storefront_boarded: 0.5,
      },
      laundromat: {
        arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, pawn_sign: 0, guitar_wall: 0,
        guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0, handgun_board: 0,
        office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0,
        window_blinds: 0, corkboard: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0,
        beer_neon: 0, lotto_sign: 0, change_machine: 1.5, poster: 2, stain: 1.5,
      },
      office: {
        arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
        change_machine_smashed: 0, pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0,
        window_barred: 0, window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0,
        dryer_vent: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, beer_neon: 0,
        lotto_sign: 0, window_storefront: 0.4, light_switch: 2,
      },
    },
    weathered: { 'video-rental': 0.25, pharmacy: 0.25, liquor: 0.3, arcade: 0.25, 'pawn-shop': 0.3, laundromat: 0.3, office: 0.2 },
    weatheredFloor: { 'video-rental': 0.12, pharmacy: 0.12, liquor: 0.15, arcade: 0.12, 'pawn-shop': 0.15, laundromat: 0.15, office: 0.1 },
    doorTrim: { front: 'door_trim', partition: 'employees_only' },
    // Stock, not junk: cartons and steel stock boxes / crates, no barrels or toolboxes. The furniture's
    // lanes keep containers off the retail walls, so most land along the stock room's free walls.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.METAL_CRATE]: 0.4,
        [ContainerType.WOODEN_CRATE]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the stock room (`containerZones`: per-zone weights, lib/containers.mjs).
    containerZones: { stock: 4, retail: 0.25 },
    floorplans: [
      // The stock room across the back, through a doorway at the partition's east end.
      {
        name: 'deep', width: 13, height: 11, exitX: 6,
        piers: [],
        partitions: [{ row: 6, from: 'west', to: 9 }],
        zones: { retail: { x: 1, y: 1, w: 11, h: 5 }, stock: { x: 1, y: 6, w: 11, h: 4 } },
      },
      // The stock room down one side, through the pier's gap.
      {
        name: 'side', width: 14, height: 10, exitX: 4,
        piers: [{ x: 9, gap: [4, 5] }],
        partitions: [],
        zones: { retail: { x: 1, y: 1, w: 8, h: 8 }, stock: { x: 10, y: 1, w: 3, h: 8 } },
      },
    ],
  },

  // Motel room interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
  // `rooms` chunk's building interiors are a motel unit instead of what the chunk would roll, and
  // `officeChance` of those the office (`CONFIG.motelOfficeInteriors`). A sheet building may also name
  // it (`interiorKind: 'motel'`). The same keys as `houseInteriors`; one FLAT-single template room
  // (`room`: bed, TV on dresser, nightstand) with the bathroom nook (`bath`) through a pier gap.
  motelInteriors: {
    seedSalt: 0x307E,
    rooms: ['Town Center'],
    chance: 0.35,
    officeChance: 0.3,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, trashed: 0.15 },
    walls: {
      room: { 'cinderblock-painted': 0.85, cinderblock: 0.15 },
      bath: { 'cinderblock-painted': 0.5, clinical: 0.5 },
    },
    floorSet: 'motel',
    furnitureSet: 'motel',
    // The print over the bed, knocked crooked and torn once the room's been turned over.
    lore: [
      { decor: 'art_cheap', zone: 'room', skin: 'abandoned' },
      { decor: 'art_cheap_crooked', zone: 'room', skin: 'ransacked' },
      { decor: 'art_cheap_crooked', zone: 'room', skin: 'trashed' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain_heavy: 0.4, window_curtain: 0.04, window_dark: 0.06, art_cheap: 0.12, art_cheap_crooked: 0.02,
        light_switch: 0.06, outlet: 0.06, stain: 0.1, crack: 0.06,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 3, crack: 3, window_dark: 2, window_curtain_heavy: 0.6, art_cheap: 0.4, art_cheap_crooked: 5 },
      trashed: { stain: 5, crack: 4, window_dark: 3, window_curtain_heavy: 0.4, art_cheap: 0.2, art_cheap_crooked: 6 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, trashed: 0.5 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22, trashed: 0.3 },
    doorTrim: true,
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0 } },
    floorplans: [
      { name: 'standard', width: 11, height: 8, exitX: 3,
        piers: [{ x: 7, gap: [3, 4] }], partitions: [],
        zones: { room: { x: 1, y: 1, w: 6, h: 6 }, bath: { x: 8, y: 1, w: 2, h: 6 } } },
      { name: 'compact', width: 10, height: 7, exitX: 3,
        piers: [{ x: 6, gap: [3, 4] }], partitions: [],
        zones: { room: { x: 1, y: 1, w: 5, h: 5 }, bath: { x: 7, y: 1, w: 2, h: 5 } } },
    ],
  },

  // The motel office unit (`motelInteriors.officeChance`, or `interiorKind: 'motel-office'`): the
  // `lobby` (front desk, key rack, vending machine) by the door, the manager's `back` room behind a
  // partition doorway. Shares the `motel` floor and furniture sets.
  motelOfficeInteriors: {
    seedSalt: 0x307F,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.6, ransacked: 0.4 },
    walls: {
      lobby: { 'cinderblock-painted': 1 },
      back: { 'cinderblock-painted': 0.6, 'wood-panel': 0.4 },
    },
    floorSet: 'motel',
    furnitureSet: 'motel',
    // The key board behind the desk (the key mechanic's prop) always hangs in the lobby.
    lore: [{ decor: 'key_rack', zone: 'lobby' }],
    decor: {
      chance: 0.3,
      kinds: {
        window_curtain_heavy: 0.15, window_blinds: 0.15, window_dark: 0.08, art_cheap: 0.1, art_cheap_crooked: 0.02,
        key_rack_empty: 0.04, poster: 0.08, stain: 0.1, crack: 0.06,
      },
    },
    skinDecor: {
      abandoned: { key_rack_empty: 0 },
      ransacked: { stain: 3, crack: 3, window_dark: 2, window_curtain_heavy: 0.6, window_blinds: 0.6, art_cheap: 0.4, art_cheap_crooked: 5 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
    doorTrim: true,
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0 } },
    floorplans: [
      { name: 'office', width: 10, height: 8, exitX: 6,
        piers: [], partitions: [{ row: 4, from: 'east', to: 4 }],
        zones: { lobby: { x: 1, y: 1, w: 8, h: 3 }, back: { x: 1, y: 4, w: 8, h: 3 } } },
    ],
  },

  // Gas station kiosk interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
  // `rooms` chunk's building interiors are a kiosk instead of a storefront; the gas station's kiosk
  // building (`buildings-gas`, a pump canopy's companion) names it with `interiorKind: 'kiosk'`. The same keys as `houseInteriors`;
  // one FLAT-single `shop` box (register counter, cooler, a gondola run, big glass to the pumps), now and
  // then a tiny stock `closet` through a pier gap. Reuses the storefront's walls, vinyl and retail props.
  kioskInteriors: {
    seedSalt: 0x6A5C,
    rooms: ['Town Center'],
    chance: 0.2,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.5 },
    walls: {
      shop: { 'drywall-commercial': 0.7, 'cinderblock-painted': 0.3 },
      closet: { cinderblock: 0.6, concrete: 0.4 },
    },
    floorSet: 'kiosk',
    furnitureSet: 'kiosk',
    // The scratch-off sign and the tobacco price board by the register.
    lore: [{ decor: 'lotto_sign', zone: 'shop' }, { decor: 'cigarette_ad', zone: 'shop' }],
    decor: {
      chance: 0.3,
      kinds: {
        window_storefront: 0.6, window_storefront_boarded: 0.2, lotto_sign: 0.12, beer_neon: 0.1, poster: 0.06,
        cigarette_ad: 0.13, ice_cold_sign: 0.1, stain: 0.08, crack: 0.05, outlet: 0.04,
      },
      zones: {
        shop: { chance: 0.65 },
        closet: {
          chance: 0.2,
          kinds: {
            window_storefront: 0, window_storefront_boarded: 0, lotto_sign: 0, beer_neon: 0, cigarette_ad: 0, ice_cold_sign: 0,
            poster: 2, stain: 3, crack: 3,
          },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { window_storefront: 0.5, window_storefront_boarded: 3, stain: 3, crack: 3 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
    doorTrim: { front: 'door_trim', partition: 'employees_only' },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.WOODEN_BARREL]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    floorplans: [
      { name: 'counter', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
        zones: { shop: { x: 1, y: 1, w: 6, h: 5 } } },
      { name: 'closet', width: 11, height: 7, exitX: 3,
        piers: [{ x: 7, gap: [3, 4] }], partitions: [],
        zones: { shop: { x: 1, y: 1, w: 6, h: 5 }, closet: { x: 8, y: 1, w: 2, h: 5 } } },
    ],
  },

  // Gun shop / sporting goods interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) —
  // `chance` of a `rooms` chunk's building interiors are a gun shop instead of a storefront (after the
  // motel, kiosk and diner rolls); a future gun shop building names it with `interiorKind: 'gun-shop'`.
  // The same keys as `houseInteriors`; a FLAT-suite of the `showroom` (emptied racks, display counters)
  // by the door and the locked back `cage` room behind a see-through cage partition (`partitionMaterial`),
  // where the high-value loot lives. The cage door is decor only — no key gating yet.
  gunShopInteriors: {
    seedSalt: 0x6005,
    rooms: ['Town Center'],
    chance: 0.15,
    mirrorChance: 0.5,
    skins: { abandoned: 0.4, looted: 0.6 },
    walls: {
      showroom: { 'drywall-commercial': 0.6, 'wood-panel': 0.25, 'drywall-painted': 0.15 },
      cage: { cinderblock: 0.6, concrete: 0.4 },
    },
    partitionMaterial: 'cage',
    floorSet: 'gun-shop',
    furnitureSet: 'gun-shop',
    decor: {
      chance: 0.3,
      kinds: {
        window_storefront: 0.35, window_storefront_boarded: 0.3, poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04,
        antlers: 0.03, deer_head: 0.04, gun_rack: 0.14, gun_rack_empty: 0.12, handgun_board: 0.06, guns_ammo_sign: 0.02,
      },
      zones: {
        showroom: { chance: 0.6 },
        cage: {
          chance: 0.2,
          kinds: {
            window_storefront: 0, window_storefront_boarded: 0, antlers: 0, deer_head: 0, gun_rack: 0, handgun_board: 0, guns_ammo_sign: 0,
            gun_rack_empty: 2, poster: 1, stain: 3, crack: 3,
          },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      looted: { window_storefront: 0.5, window_storefront_boarded: 3, stain: 3, crack: 3, gun_rack: 0.3, gun_rack_empty: 2.5 },
    },
    // The deer head and the GUNS / AMMO sign always hang in the showroom, and a long-gun rack — still
    // holding two rifles in an abandoned shop, stripped in a looted one.
    lore: [
      { decor: 'deer_head', zone: 'showroom' },
      { decor: 'guns_ammo_sign', zone: 'showroom' },
      { decor: 'gun_rack', zone: 'showroom', skin: 'abandoned' },
      { decor: 'gun_rack_empty', zone: 'showroom', skin: 'looted' },
    ],
    weathered: { abandoned: 0.25, looted: 0.35 },
    weatheredFloor: { abandoned: 0.12, looted: 0.2 },
    doorTrim: { front: 'door_trim', partition: 'cage_door' },
    // Ammo cans and steel boxes, the odd crate; no barrels, cartons or toolboxes.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.METAL_CRATE]: 0.6, [ContainerType.WOODEN_CRATE]: 0.3,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the locked cage, ammo crates there (`containerZones` / `containerZoneTypes`).
    containerZones: { cage: 4, showroom: 0.3 },
    containerZoneTypes: { cage: { [ContainerType.AMMO_CRATE_STACK]: 0.8 } },
    floorplans: [
      // The cage across the back, its door at the partition's east end.
      {
        name: 'deep', width: 13, height: 11, exitX: 6,
        piers: [],
        partitions: [{ row: 6, from: 'west', to: 9 }],
        zones: { showroom: { x: 1, y: 1, w: 11, h: 5 }, cage: { x: 1, y: 6, w: 11, h: 4 } },
      },
      // A wider showroom, the cage door at the partition's west end.
      {
        name: 'wide', width: 14, height: 11, exitX: 8,
        piers: [],
        partitions: [{ row: 7, from: 'east', to: 4 }],
        zones: { showroom: { x: 1, y: 1, w: 12, h: 6 }, cage: { x: 1, y: 7, w: 12, h: 3 } },
      },
    ],
  },

  // Diner interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a `rooms`
  // chunk's building interiors are a diner instead of a storefront (after the motel and kiosk rolls); a
  // `buildings-diners` sheet building names it with `interiorKind: 'diner'`. The same keys as `houseInteriors`; a
  // FLAT-suite: the `dining` room (booths, counter + stools) by the door, the `kitchen` down one side
  // through a pier gap, the walk-in `freezer` nook off the kitchen through a partition doorway.
  dinerInteriors: {
    seedSalt: 0xD1E5,
    rooms: ['Town Center'],
    chance: 0.2,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      dining: { 'diner-panel': 0.8, 'drywall-commercial': 0.2 },
      kitchen: { 'cinderblock-painted': 0.7, clinical: 0.3 },
      freezer: { steel: 0.75, clinical: 0.25 },
    },
    floorSet: 'diner',
    furnitureSet: 'diner',
    // The letter-board menu always hangs in the dining room.
    lore: [{ decor: 'menu_board', zone: 'dining' }],
    decor: {
      chance: 0.3,
      kinds: {
        window_diner: 0.45, window_diner_broken: 0.06, window_storefront: 0.1, window_blinds: 0.12, window_blinds_broken: 0.04,
        poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04, light_switch: 0.03,
      },
      zones: {
        dining: { chance: 0.6, kinds: { window_blinds: 0, window_blinds_broken: 0 } },
        kitchen: {
          chance: 0.25,
          kinds: { window_diner: 0, window_diner_broken: 0, window_storefront: 0, window_blinds: 2.5, window_blinds_broken: 2.5, poster: 0.5, stain: 3, crack: 2 },
        },
        freezer: {
          chance: 0.15,
          kinds: {
            window_diner: 0, window_diner_broken: 0, window_storefront: 0, window_blinds: 0, window_blinds_broken: 0, poster: 0,
            outlet: 0, light_switch: 0, stain: 3, crack: 2,
          },
        },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { window_diner: 0.5, window_diner_broken: 5, window_storefront: 0.5, window_blinds: 0.6, window_blinds_broken: 4, stain: 3, crack: 3 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
    // The freezer's heavy door on its partition doorway; the kitchen's swinging door on the pier end by its gap.
    doorTrim: { front: 'door_trim', partition: 'freezer_door', pier: 'swing_door' },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_CRATE]: 0.3,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the freezer and kitchen (`containerZones`).
    containerZones: { freezer: 8, kitchen: 3, dining: 0.3 },
    floorplans: [
      // Kitchen down the side through the pier gap, the walk-in freezer behind it (south), door on the partition.
      {
        name: 'side-kitchen', width: 15, height: 11, exitX: 4,
        piers: [{ x: 9, gap: [4, 5] }],
        partitions: [{ row: 6, from: 'east', to: 11 }],
        zones: { dining: { x: 1, y: 1, w: 8, h: 9 }, kitchen: { x: 10, y: 1, w: 4, h: 5 }, freezer: { x: 10, y: 6, w: 4, h: 4 } },
      },
      // The freezer at the north end of the side strip, the kitchen below it through the lower pier gap.
      {
        name: 'freezer-north', width: 15, height: 11, exitX: 4,
        piers: [{ x: 9, gap: [7, 8] }],
        partitions: [{ row: 4, from: 'east', to: 11 }],
        zones: { dining: { x: 1, y: 1, w: 8, h: 9 }, freezer: { x: 10, y: 1, w: 4, h: 3 }, kitchen: { x: 10, y: 4, w: 4, h: 6 } },
      },
    ],
  },

  // Survivor scrap shanty interiors (Woods): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it,
  // the `buildings-shanties` sheet's door leads into one (`interiorKind: 'shanty'`). The same keys as
  // `houseInteriors`; one cramped FLAT-single `room` — dirt floor, a sleeping bag, the burn barrel, someone's
  // scrawled notes. `abandoned`: they left in a hurry; `ransacked`: someone else came through after.
  shantyInteriors: {
    seedSalt: 0x5A47,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.6, ransacked: 0.4 },
    // Scrap patchwork (corrugated sheets, plywood boards), else a whole corrugated or plywood-and-stud shack.
    walls: { room: { 'scrap-patchwork': 0.7, corrugated: 0.15, 'stud-plywood': 0.15 } },
    floorSet: 'shanty',
    furnitureSet: 'shanty',
    // MULTI-LEVEL (`interiors.levels`): a dug ladder hole in the dirt floor down to a crawlspace stash.
    levels: [{ link: 'dirt-hole', template: 'survivor-cache', zone: 'room', chance: 0.35, name: 'Dug Cellar' }],
    // The "someone was here" clue chain on the north run: their nailed-up notes and the arrow on; the
    // `long` plan adds the days they waited (abandoned) or the route they struck out (ransacked).
    lore: [{ decor: 'scrawled_notes', zone: 'room' }],
    // Gaps in the walls with the dark outside showing, tarps nailed over some; torn open in ransacked.
    decor: {
      chance: 0.6,
      kinds: {
        window_boarded: 0.15, window_dark: 0.1, stain: 0.2, crack: 0.08, blood_symbol: 0.03,
        wall_gap: 0.18, wall_gap_tarp: 0.12, tarp_patch: 0.15,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 2, crack: 2, blood_symbol: 3, wall_gap: 2.5, wall_gap_tarp: 0.6, tarp_patch: 0.5 },
    },
    weathered: { abandoned: 0.4, ransacked: 0.55 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0.3,
      },
    },
    floorplans: [
      { name: 'lean', width: 7, height: 6, exitX: 3, piers: [], partitions: [],
        zones: { room: { x: 1, y: 1, w: 5, h: 4 } } },
      { name: 'long', width: 8, height: 6, exitX: 3, piers: [], partitions: [],
        zones: { room: { x: 1, y: 1, w: 6, h: 4 } },
        lore: [{ decor: 'tally_marks', zone: 'room', skin: 'abandoned' }, { decor: 'scrawled_map', zone: 'room', skin: 'ransacked' }] },
    ],
  },

  // Greenhouse interiors (Farm): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
  // `buildings-greenhouses` sheet's door leads into one (`interiorKind: 'greenhouse'`). The same keys as
  // `houseInteriors`; one FLAT-single glass box — a walkway `aisle` up from the door between the planting
  // `beds` and the potting `benches`. `overgrown`: the beds ran wild; `shattered`: the panes are broken in.
  greenhouseInteriors: {
    seedSalt: 0x6E1A,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.35, overgrown: 0.35, shattered: 0.3 },
    walls: {
      beds: { 'glass-greenhouse': 1 },
      aisle: { 'glass-greenhouse': 1 },
      benches: { 'glass-greenhouse': 1 },
    },
    floorSet: 'greenhouse',
    furnitureSet: 'greenhouse',
    // The hose on its bracket over the potting benches; a pane always smashed in once it's shattered.
    lore: [
      { decor: 'hose_hanging', zone: 'benches', skin: 'abandoned' },
      { decor: 'hose_hanging', zone: 'benches', skin: 'overgrown' },
      { decor: 'pane_shattered', zone: 'beds', skin: 'shattered' },
    ],
    decor: {
      chance: 0.5,
      kinds: { pane_misted: 0.25, pane_cracked: 0.2, pane_shattered: 0.08, vine_creep: 0.12, hose_hanging: 0.04, stain: 0.08 },
      zones: {
        beds: { kinds: { vine_creep: 1.5, hose_hanging: 0 } },
        aisle: { kinds: { hose_hanging: 0 } },
        benches: { kinds: { hose_hanging: 2 } },
      },
    },
    skinDecor: {
      abandoned: { pane_misted: 2, stain: 1.5, pane_shattered: 0.5, vine_creep: 0.5 },
      overgrown: { vine_creep: 5, pane_misted: 2.5, pane_shattered: 0.6 },
      shattered: { pane_shattered: 8, pane_cracked: 3, pane_misted: 0.2, vine_creep: 0.8, hose_hanging: 0.5 },
    },
    weathered: { abandoned: 0.3, overgrown: 0.4, shattered: 0.6 },
    weatheredFloor: { abandoned: 0.15, overgrown: 0.25, shattered: 0.3 },
    // Potting-shed stores: wooden crates and cardboard, no metal.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.WOODEN_BARREL]: 0.4,
      },
    },
    floorplans: [
      { name: 'aisle', width: 10, height: 8, exitX: 4, piers: [], partitions: [],
        zones: { beds: { x: 1, y: 1, w: 3, h: 6 }, aisle: { x: 4, y: 1, w: 2, h: 6 }, benches: { x: 6, y: 1, w: 3, h: 6 } } },
      { name: 'long', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
        zones: { beds: { x: 1, y: 1, w: 4, h: 6 }, aisle: { x: 5, y: 1, w: 3, h: 6 }, benches: { x: 8, y: 1, w: 4, h: 6 } } },
    ],
  },

  // Barn interiors (Farm): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
  // `buildings-barns` sheet's door leads into one (`interiorKind: 'barn'`). The same keys as `houseInteriors`,
  // plus `northDepth` 1 (every wall 2-high). One FLAT-single open barn floor: the `stalls` row down one side
  // wall (plank stall dividers + gates are furniture), the open `aisle` up from the door, the hay / tack
  // `storage` side. `rotted`: the boards have gone soft and the hay has spoiled. No hayloft (MULTI-LEVEL).
  barnInteriors: {
    seedSalt: 0xBA27,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.35, rotted: 0.2 },
    // One material for the whole room: the red `barn-board`, daylight through its gaps.
    walls: {
      stalls: { 'barn-board': 1 },
      aisle: { 'barn-board': 1 },
      storage: { 'barn-board': 1 },
    },
    floorSet: 'barn',
    furnitureSet: 'barn',
    // MULTI-LEVEL (`interiors.levels`): the hayloft up a ladder through the north wall (storage side, else
    // over the stalls), a ladder hole back down.
    levels: [{ link: 'ladder-up', kind: 'barn-loft', zone: ['storage', 'stalls'], chance: 0.75, name: 'Hayloft', backZone: 'loft', inheritSkin: true }],
    // The tack hung over the stalls and the hay chute down from the loft beside it, the tool rack on the
    // storage side — all two cells tall (`decor.continueDown`); stripped bare once it's been looted.
    lore: [
      { decor: 'hanging_tackle', zone: 'stalls', skin: 'abandoned' },
      { decor: 'hanging_tackle_empty', zone: 'stalls', skin: 'ransacked' },
      { decor: 'hanging_tackle', zone: 'stalls', skin: 'rotted' },
      { decor: 'feed_chute', zone: 'stalls' },
      { decor: 'fork_rack', zone: 'storage', skin: 'abandoned' },
      { decor: 'fork_rack_empty', zone: 'storage', skin: 'ransacked' },
      { decor: 'fork_rack', zone: 'storage', skin: 'rotted' },
    ],
    decor: {
      chance: 0.35,
      kinds: {
        barn_window: 0.18, barn_window_broken: 0.04, horseshoe_hook: 0.12, saddle_rack: 0.1, saddle_rack_empty: 0.03,
        hanging_tackle: 0.05, pegboard: 0.05, pegboard_empty: 0.02, window_shuttered: 0.04, stain: 0.12, crack: 0.06,
      },
      zones: {
        stalls: { kinds: { pegboard: 0, pegboard_empty: 0, saddle_rack: 2, saddle_rack_empty: 2 } },
        storage: { kinds: { pegboard: 3, pegboard_empty: 3, saddle_rack: 0.5, hanging_tackle: 0.5 } },
      },
    },
    skinDecor: {
      abandoned: { barn_window_broken: 0, saddle_rack_empty: 0, pegboard_empty: 0 },
      ransacked: {
        barn_window: 0.5, barn_window_broken: 5, saddle_rack: 0.2, saddle_rack_empty: 4, hanging_tackle: 0,
        pegboard: 0.3, pegboard_empty: 5, stain: 2, crack: 2,
      },
      rotted: { barn_window: 0.6, barn_window_broken: 3, stain: 4, crack: 3 },
    },
    weathered: { abandoned: 0.35, ransacked: 0.45, rotted: 0.7 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3, rotted: 0.4 },
    doorTrim: true,
    // Farm stores: wooden crates, barrels and toolboxes, no metal boxes.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.WOODEN_BARREL]: 0.8, [ContainerType.TOOLBOX]: 0.6,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.4, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0.2,
      },
    },
    // Rows 0-1 are the tall north wall, so the zones start on row 2. The door on the aisle's middle column.
    floorplans: [
      { name: 'barn', width: 15, height: 12, exitX: 7, piers: [], partitions: [],
        zones: { stalls: { x: 1, y: 2, w: 5, h: 9 }, aisle: { x: 6, y: 2, w: 3, h: 9 }, storage: { x: 9, y: 2, w: 5, h: 9 } } },
      { name: 'barn-long', width: 17, height: 13, exitX: 8, piers: [], partitions: [],
        zones: { stalls: { x: 1, y: 2, w: 6, h: 10 }, aisle: { x: 7, y: 2, w: 3, h: 10 }, storage: { x: 10, y: 2, w: 6, h: 10 } } },
    ],
  },

  // Barn hayloft (`barnInteriors.levels`): a house kind no building rolls — the barn's ladder leads up to
  // one. One FLAT-single `loft` of rustic planks under the barn-board gable (2-high, the hay door pinned on
  // it), hay stacked along the walls, the tack trunk, the open edge railed off along the south wall
  // (looking down onto the barn floor). Its way down is the ladder hole (`levels` `backZone`), so no
  // front door, no door trim. Wooden crates and barrels, more of them: the loft is the barn's stash.
  barnLoftInteriors: {
    seedSalt: 0xBA2F,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.35, rotted: 0.2 },
    walls: { loft: { 'barn-board': 1 } },
    floorSet: 'barn-loft',
    furnitureSet: 'barn-loft',
    lore: [
      { decor: 'hay_door', zone: 'loft', skin: 'abandoned' },
      { decor: 'hay_door_open', zone: 'loft', skin: 'ransacked' },
      { decor: 'hay_door_open', zone: 'loft', skin: 'rotted' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        barn_window: 0.2, barn_window_broken: 0.05, horseshoe_hook: 0.1, hanging_tackle: 0.08, hanging_tackle_empty: 0.03,
        stain: 0.12, crack: 0.08,
      },
    },
    skinDecor: {
      abandoned: { barn_window_broken: 0, hanging_tackle_empty: 0 },
      ransacked: { barn_window: 0.5, barn_window_broken: 5, hanging_tackle: 0.2, hanging_tackle_empty: 4, stain: 2, crack: 2 },
      rotted: { barn_window: 0.6, barn_window_broken: 3, stain: 4, crack: 3 },
    },
    weathered: { abandoned: 0.4, ransacked: 0.5, rotted: 0.75 },
    weatheredFloor: { abandoned: 0.25, ransacked: 0.35, rotted: 0.5 },
    containers: { [ContainerSite.INTERIOR_WALL]: 1.4 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.WOODEN_BARREL]: 0.8, [ContainerType.TOOLBOX]: 0.4,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.METAL_CRATE]: 0,
      },
    },
    // Rows 0-1 are the tall gable wall, so the loft starts on row 2. `exitX` only steers the lore pins.
    floorplans: [
      { name: 'loft', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
        zones: { loft: { x: 1, y: 2, w: 11, h: 5 } } },
      { name: 'loft-long', width: 15, height: 8, exitX: 7, piers: [], partitions: [],
        zones: { loft: { x: 1, y: 2, w: 13, h: 5 } } },
    ],
  },

  // Boathouse interiors (Swamp): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
  // `buildings-boathouses` sheet's door leads into one (`interiorKind: 'boathouse'`). The same keys as
  // `houseInteriors`; one FLAT-single plank room — the `dock` by the door, the wet `slip` along the south
  // wall: indoor swamp water (a `liquid` floor-set zone, lib/floors.mjs), the rowboat moored in it.
  // `rotted`: the planks have gone soft and holed.
  boathouseInteriors: {
    seedSalt: 0xB0A7,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.3, rotted: 0.25 },
    // One material for the whole room (each zone rolls its own): the shared `weathered-plank` boards.
    walls: {
      dock: { 'weathered-plank': 1 },
      slip: { 'weathered-plank': 1 },
    },
    floorSet: 'boathouse',
    furnitureSet: 'boathouse',
    // The net hung on the dock's north run, and the rod rack beside it — stripped once it's been looted.
    lore: [
      { decor: 'fishing_net', zone: 'dock' },
      { decor: 'fishing_rods', zone: 'dock', skin: 'abandoned' },
      { decor: 'fishing_rods_empty', zone: 'dock', skin: 'ransacked' },
      { decor: 'fishing_rods', zone: 'dock', skin: 'rotted' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        lantern_hook: 0.2, life_ring: 0.1, fishing_net: 0.04,
        window_shuttered: 0.15, window_boarded: 0.1, window_dark: 0.08, stain: 0.2, crack: 0.08,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 2, crack: 2, window_boarded: 2, life_ring: 0.5, lantern_hook: 0.5 },
      rotted: { stain: 3, crack: 2, window_shuttered: 0.5, life_ring: 0.5 },
    },
    weathered: { abandoned: 0.35, ransacked: 0.45, rotted: 0.6 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.2, rotted: 0.3 },
    // Fishing stores: toolboxes (tackle) and wooden crates, a barrel; no metal boxes.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.TOOLBOX]: 1.5, [ContainerType.WOODEN_CRATE]: 1, [ContainerType.WOODEN_BARREL]: 0.6,
        [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    floorplans: [
      { name: 'slip', width: 10, height: 8, exitX: 4, piers: [], partitions: [],
        zones: { dock: { x: 1, y: 1, w: 8, h: 4 }, slip: { x: 1, y: 5, w: 8, h: 2 } } },
      { name: 'slip-deep', width: 12, height: 9, exitX: 5, piers: [], partitions: [],
        zones: { dock: { x: 1, y: 1, w: 10, h: 4 }, slip: { x: 1, y: 5, w: 10, h: 3 } } },
    ],
  },

  // Stilt shack / fishing shack interiors (Swamp): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk
  // rolls it and no outdoor building leads in yet — a stilt / fishing shack sheet names it with
  // `interiorKind: 'stilt-shack'`. The same keys as `houseInteriors`; one cramped FLAT-single plank `room`
  // where a hermit holed up: the cot by the stove, the journal on its crate, the clippings and string
  // of the conspiracy wall, fish hung up to dry. Reuses the boathouse's dock floors and plank walls.
  stiltShackInteriors: {
    seedSalt: 0x57C7,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.3, rotted: 0.2 },
    walls: { room: { 'weathered-plank': 1 } },
    floorSet: 'stilt-shack',
    furnitureSet: 'stilt-shack',
    // The hermit's conspiracy wall on the north run (torn down once ransacked); the `long` plan adds the
    // net he mended.
    lore: [
      { decor: 'conspiracy_wall', zone: 'room', skin: 'abandoned' },
      { decor: 'conspiracy_wall_torn', zone: 'room', skin: 'ransacked' },
      { decor: 'conspiracy_wall', zone: 'room', skin: 'rotted' },
    ],
    decor: {
      chance: 0.4,
      kinds: {
        dried_fish: 0.25, lantern_hook: 0.15, fishing_rods: 0.08, scrawled_notes: 0.1,
        window_shuttered: 0.12, window_boarded: 0.1, stain: 0.2, crack: 0.08,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 2, crack: 2, window_boarded: 2, dried_fish: 0.4, fishing_rods: 0, fishing_rods_empty: 1 },
      rotted: { stain: 3, crack: 2, window_shuttered: 0.5, dried_fish: 0.5 },
    },
    weathered: { abandoned: 0.4, ransacked: 0.5, rotted: 0.65 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.25, rotted: 0.35 },
    // A hermit's stores: crates, cardboard, a toolbox of tackle; no metal.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.TOOLBOX]: 0.6,
        [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    floorplans: [
      { name: 'shack', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
        zones: { room: { x: 1, y: 1, w: 6, h: 5 } } },
      { name: 'long', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { room: { x: 1, y: 1, w: 7, h: 5 } },
        lore: [{ decor: 'fishing_net', zone: 'room' }] },
    ],
  },

  // Church / chapel interiors (Suburbs): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
  // `buildings-churches` sheet's door leads into one (`interiorKind: 'church'`). The same keys as
  // `houseInteriors`, plus `northDepth` 1: every wall 2-high (partitions too). A FLAT-suite: the `nave`
  // (pews either side of the aisle down from the door, the altar at the far south end), a side `chapel`
  // strip (organ, candle stands) through a pier gap, the tiny `vestry` behind it through a partition doorway.
  // `desecrated`: smashed glass, blood symbols. Stairs down to the crypt (`levels`, `CONFIG.cryptInteriors`);
  // a ladder up to the bell platform (`bunkerTemplates['bell-platform']`).
  churchInteriors: {
    seedSalt: 0xC4A7,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.35, desecrated: 0.2 },
    walls: {
      nave: { stone: 1 },
      chapel: { stone: 1 },
      vestry: { stone: 0.6, 'wood-panel-dark': 0.4 },
    },
    floorSet: 'church',
    furnitureSet: 'church',
    // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
    levels: [
      { link: 'stairs-down', kind: 'crypt', zone: 'chapel', chance: 0.6, name: 'Crypt', style: 'stone', inheritSkin: true },
      // The bell tower: a ladder up the nave's north (entrance) wall to the bell platform, a ladder hole back down.
      { link: 'ladder-up', template: 'bell-platform', zone: 'nave', chance: 0.9, name: 'Bell Tower' },
    ],
    // Two-cell lancet windows of stained glass (`stained_glass_tall*`, run + the face row under it) and
    // iron candle sconces; the vestry gets no glass. Ransacked / desecrated churches lose their glass.
    decor: {
      chance: 0.45,
      kinds: {
        stained_glass_tall: 0.4, stained_glass_tall_shattered: 0.06, candle_sconce: 0.14, candle_sconce_out: 0.14,
        stain: 0.08, crack: 0.08, blood_symbol: 0.02,
      },
      zones: {
        vestry: { chance: 0.3, kinds: { stained_glass_tall: 0, stained_glass_tall_shattered: 0, candle_sconce: 1.5, candle_sconce_out: 1.5, stain: 2, crack: 2 } },
      },
    },
    skinDecor: {
      abandoned: { blood_symbol: 0, candle_sconce: 0.3, candle_sconce_out: 1.7 },
      ransacked: { stain: 2, crack: 2.5, stained_glass_tall: 0.5, stained_glass_tall_shattered: 6, candle_sconce: 0.2, candle_sconce_out: 1.8 },
      desecrated: { stain: 3, crack: 2, blood_symbol: 10, stained_glass_tall: 0.35, stained_glass_tall_shattered: 7, candle_sconce: 1.6, candle_sconce_out: 0.4 },
    },
    // The money shot pinned on the nave's north run (shattered in a desecrated church), a sconce in the side chapel.
    lore: [
      { decor: 'stained_glass_tall', zone: 'nave', skin: 'abandoned' },
      { decor: 'stained_glass_tall', zone: 'nave', skin: 'ransacked' },
      { decor: 'stained_glass_tall_shattered', zone: 'nave', skin: 'desecrated' },
      { decor: 'candle_sconce_out', zone: 'chapel', skin: 'abandoned' },
      { decor: 'candle_sconce_out', zone: 'chapel', skin: 'ransacked' },
      { decor: 'candle_sconce', zone: 'chapel', skin: 'desecrated' },
    ],
    weathered: { abandoned: 0.3, ransacked: 0.4, desecrated: 0.5 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.22, desecrated: 0.3 },
    doorTrim: { front: 'door_trim', partition: 'arch_trim' },
    // Church stores: wooden crates and cardboard, no metal.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the nave's middle
    // column (the aisle), the side strip east of the pier (`x`), the vestry under the strip's partition.
    floorplans: [
      { name: 'nave', width: 15, height: 13, exitX: 5,
        piers: [{ x: 10, gap: [4, 5] }], partitions: [{ row: 8, from: 'east', to: 12 }],
        zones: { nave: { x: 1, y: 2, w: 9, h: 10 }, chapel: { x: 11, y: 2, w: 3, h: 6 }, vestry: { x: 11, y: 10, w: 3, h: 2 } } },
      { name: 'nave-long', width: 15, height: 15, exitX: 5,
        piers: [{ x: 10, gap: [4, 5] }], partitions: [{ row: 10, from: 'east', to: 12 }],
        zones: { nave: { x: 1, y: 2, w: 9, h: 12 }, chapel: { x: 11, y: 2, w: 3, h: 8 }, vestry: { x: 11, y: 12, w: 3, h: 2 } } },
      { name: 'chapel-small', width: 13, height: 12, exitX: 4,
        piers: [{ x: 8, gap: [4, 5] }], partitions: [{ row: 7, from: 'east', to: 10 }],
        zones: { nave: { x: 1, y: 2, w: 7, h: 9 }, chapel: { x: 9, y: 2, w: 3, h: 5 }, vestry: { x: 9, y: 9, w: 3, h: 2 } } },
    ],
  },

  // Mausoleum / crypt interiors (Suburbs churchyard): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk
  // rolls it, the `buildings-mausoleums` sheet's open door leads into one (`interiorKind: 'mausoleum'`). The
  // same keys as `houseInteriors`; one FLAT-single stone `crypt` — sarcophagi, burial niches, candles, the
  // family's dead. `robbed`: lids prised off, bones scattered; `desecrated`: blood symbols. Stairs down to a
  // catacomb gallery (`levels`, `CONFIG.catacombInteriors`).
  mausoleumInteriors: {
    seedSalt: 0x3A05,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
    walls: { crypt: { stone: 1 } },
    floorSet: 'mausoleum',
    furnitureSet: 'mausoleum',
    // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
    levels: [{ link: 'stairs-down', kind: 'catacomb', zone: 'crypt', chance: 0.7, name: 'Catacomb', style: 'stone', inheritSkin: true }],
    // The named niche (the key / lore spot) is pinned in every skin, its plate left whole.
    lore: [
      { decor: 'crypt_niche', zone: 'crypt' },
      { decor: 'candle_sconce_out', zone: 'crypt', skin: 'abandoned' },
      { decor: 'candle_sconce_out', zone: 'crypt', skin: 'robbed' },
      { decor: 'candle_sconce', zone: 'crypt', skin: 'desecrated' },
    ],
    decor: {
      chance: 0.6,
      kinds: {
        candle_sconce: 0.1, candle_sconce_out: 0.25, stain: 0.2, crack: 0.15, blood_symbol: 0.02,
        crypt_niche: 0.6, crypt_niche_robbed: 0.2, iron_gate: 0.12, cobweb: 0.3,
      },
    },
    skinDecor: {
      abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.25, cobweb: 1.5 },
      robbed: { crack: 2, stain: 1.5, candle_sconce: 0.3, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.8 },
      desecrated: { blood_symbol: 12, candle_sconce: 3, candle_sconce_out: 0.5, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.4 },
    },
    weathered: { abandoned: 0.45, robbed: 0.55, desecrated: 0.55 },
    weatheredFloor: { abandoned: 0.25, robbed: 0.3, desecrated: 0.3 },
    doorTrim: { front: 'arch_trim' },
    // Little to loot: a mourner's crate or two, no metal.
    containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    floorplans: [
      { name: 'crypt', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { crypt: { x: 1, y: 1, w: 7, h: 5 } } },
      { name: 'crypt-deep', width: 8, height: 8, exitX: 3, piers: [], partitions: [],
        zones: { crypt: { x: 1, y: 1, w: 6, h: 6 } } },
    ],
  },

  // House basement interiors (Suburbs): a house kind no chunk rolls — the level under a house or
  // farmhouse (their `levels`: a `stairs-down` in the kitchen / hall), the stairs back up in its exit
  // slot. The same keys as `houseInteriors`; one unfinished cinder-block FLAT-single: the `utility` end
  // (water heater, washer / dryer, drain) and `storage` (shelves, workbench), the `nook` plan's hidden
  // `stash` behind a partition. `flooded`: standing water, rust; `creepy`: blood symbols, the dark.
  basementInteriors: {
    seedSalt: 0xBA5E,
    rooms: [],
    mirrorChance: 0.5,
    skins: { storage: 0.5, flooded: 0.3, creepy: 0.2 },
    walls: {
      utility: { cinderblock: 0.75, concrete: 0.25 },
      storage: { cinderblock: 0.75, concrete: 0.25 },
      stash: { cinderblock: 0.6, concrete: 0.4 },
    },
    floorSet: 'basement',
    furnitureSet: 'basement',
    // The wall pins: the laundry shelf over the washer, the hopper window up in its well (broken in and
    // spilling dirt once flooded, boarded over in the creepy one), the creepy one's daubed symbol and candles.
    lore: [
      { decor: 'laundry_shelf', zone: 'utility' },
      { decor: 'window_well', zone: 'storage', skin: 'storage' },
      { decor: 'window_well_broken', zone: 'storage', skin: 'flooded' },
      { decor: 'window_well_boarded', zone: 'storage', skin: 'creepy' },
      { decor: 'blood_symbol', zone: 'storage', skin: 'creepy' },
      { decor: 'ritual_candles', zone: 'utility', skin: 'creepy' },
    ],
    decor: {
      chance: 0.45,
      kinds: {
        pipe_run: 0.3, breaker_panel: 0.03, fuse_box_old: 0.05, valve_wheel: 0.04, pipe: 0.05, vent: 0.03,
        window_well: 0.08, window_well_boarded: 0.03, window_well_broken: 0.02, shelf_brackets: 0.1, laundry_shelf: 0.02,
        clothesline: 0.04, dryer_vent: 0.03, mildew_bloom: 0.05, water_line: 0.01, crawlspace_dark: 0.04, loose_block: 0.01,
        stain: 0.12, crack: 0.1, cobweb: 0.04, blood_symbol: 0.005, scratch_marks: 0.06, ritual_candles: 0,
      },
      runs: [{ kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
        inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.2 } } }],
      // The utility end carries the pipes, fuse box and laundry; storage the jar shelves; the stash is
      // plain block, the crawlspace dark and the loose block.
      zones: {
        utility: { kinds: { pipe_run: 1.8, fuse_box_old: 2, laundry_shelf: 3, clothesline: 2.5, dryer_vent: 3, shelf_brackets: 0.5, window_well: 0.6 } },
        storage: { kinds: { shelf_brackets: 2, pipe_run: 0.7, laundry_shelf: 0, clothesline: 0.3, dryer_vent: 0, fuse_box_old: 0.5 } },
        stash: {
          kinds: {
            pipe_run: 0.3, window_well: 0, window_well_boarded: 0, window_well_broken: 0, laundry_shelf: 0, clothesline: 0,
            dryer_vent: 0, fuse_box_old: 0, crawlspace_dark: 5, loose_block: 4, shelf_brackets: 0.5,
          },
        },
      },
    },
    skinDecor: {
      storage: { mildew_bloom: 0.5, scratch_marks: 0 },
      flooded: {
        water_line: 40, scratch_marks: 0, mildew_bloom: 4, stain: 2.5, crack: 1.5, pipe_run_leaking: 8, window_well: 0.3, window_well_broken: 4,
        clothesline: 0.4, shelf_brackets: 0.6,
      },
      creepy: {
        blood_symbol: 30, scratch_marks: 5, crawlspace_dark: 2.5, stain: 2, crack: 2, cobweb: 3,
        window_well: 0.2, window_well_boarded: 5, clothesline: 0.2, mildew_bloom: 1.5,
      },
    },
    weathered: { storage: 0.3, flooded: 0.6, creepy: 0.5 },
    weatheredFloor: { storage: 0.2, flooded: 0.45, creepy: 0.35 },
    doorTrim: false,
    // Basement stores: cardboard box piles, the odd crate or toolbox, a footlocker in the stash.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.6, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.TOOLBOX]: 0.5,
        [ContainerType.METAL_BARREL]: 0,
      },
    },
    containerZones: { stash: 3 },
    floorplans: [
      { name: 'open', width: 10, height: 8, exitX: 5, piers: [], partitions: [],
        zones: { utility: { x: 1, y: 1, w: 4, h: 6 }, storage: { x: 5, y: 1, w: 4, h: 6 } } },
      { name: 'long', width: 12, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { utility: { x: 1, y: 1, w: 5, h: 5 }, storage: { x: 6, y: 1, w: 5, h: 5 } } },
      { name: 'nook', width: 12, height: 9, exitX: 8,
        piers: [{ x: 4, gap: [3, 4] }],
        partitions: [{ row: 5, from: 'west', to: 2 }],
        zones: { utility: { x: 1, y: 1, w: 3, h: 4 }, stash: { x: 1, y: 5, w: 3, h: 3 }, storage: { x: 5, y: 1, w: 6, h: 7 }  },
        // The hidden stash: one loose block in the partition (pulled out and emptied into the room in the creepy one).
        lore: [
          { decor: 'loose_block', zone: 'stash', wall: 'partition', skin: 'storage' },
          { decor: 'loose_block', zone: 'stash', wall: 'partition', skin: 'flooded' },
          { decor: 'loose_block_open', zone: 'stash', wall: 'partition', skin: 'creepy' },
        ] },
    ],
  },

  // Church crypt (under the church, MULTI-LEVEL): a house kind reached only down the church's stairs
  // (`churchInteriors.levels`). wh1 stone vault: the parish dead in tombs and sarcophagi, a side `ossuary`
  // through a pier gap in the larger plan. Skins as the mausoleum's.
  cryptInteriors: {
    seedSalt: 0xC4B7,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
    walls: { vault: { stone: 1 }, ossuary: { stone: 1 } },
    floorSet: 'crypt',
    furnitureSet: 'crypt',
    lore: [
      { decor: 'crypt_niche', zone: 'vault' },
      { decor: 'candle_sconce_out', zone: 'vault', skin: 'abandoned' },
      { decor: 'candle_sconce_out', zone: 'vault', skin: 'robbed' },
      { decor: 'candle_sconce', zone: 'vault', skin: 'desecrated' },
      { decor: 'iron_gate', zone: 'ossuary' },
      { decor: 'ossuary_wall', zone: 'ossuary' },
    ],
    decor: {
      chance: 0.6,
      kinds: {
        candle_sconce: 0.1, candle_sconce_out: 0.25, stain: 0.2, crack: 0.15, blood_symbol: 0.02,
        crypt_niche: 0.6, crypt_niche_robbed: 0.2, iron_gate: 0.06, cobweb: 0.3, ossuary_wall: 0.04, ossuary_wall_collapsed: 0.02,
      },
      zones: { ossuary: { chance: 0.8, kinds: { crypt_niche: 0.3, crypt_niche_robbed: 0.3, ossuary_wall: 1, ossuary_wall_collapsed: 1 } } },
    },
    skinDecor: {
      abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.25, cobweb: 1.5, ossuary_wall_collapsed: 0.3 },
      robbed: { crack: 2, stain: 1.5, candle_sconce: 0.3, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.8 },
      desecrated: { blood_symbol: 12, candle_sconce: 3, candle_sconce_out: 0.5, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.4 },
    },
    weathered: { abandoned: 0.5, robbed: 0.55, desecrated: 0.6 },
    weatheredFloor: { abandoned: 0.3, robbed: 0.3, desecrated: 0.35 },
    doorTrim: { front: 'arch_trim' },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.2, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // The stairs come down in the north wall (`exitX`).
    floorplans: [
      { name: 'crypt-hall', width: 11, height: 8, exitX: 5, piers: [], partitions: [],
        zones: { vault: { x: 1, y: 1, w: 9, h: 6 } } },
      { name: 'crypt-vault', width: 13, height: 8, exitX: 4, piers: [{ x: 8, gap: [3, 4] }], partitions: [],
        zones: { vault: { x: 1, y: 1, w: 7, h: 6 }, ossuary: { x: 9, y: 1, w: 3, h: 6 } } },
    ],
  },

  // Catacomb (under the mausoleum, MULTI-LEVEL): a house kind reached only down the mausoleum's stairs
  // (`mausoleumInteriors.levels`). A long thin wh1 E-W stone `gallery`: burial niches along the north run,
  // bone shelves (loculi) along the south wall; the `catacomb-chamber` plan ends in a small ossuary
  // `chamber` through a pier gap — the key / lore spot.
  catacombInteriors: {
    seedSalt: 0xCA7A,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
    walls: { gallery: { stone: 1 }, chamber: { stone: 1 } },
    floorSet: 'catacomb',
    furnitureSet: 'catacomb',
    lore: [
      { decor: 'crypt_niche', zone: 'gallery' },
      { decor: 'crypt_niche', zone: 'chamber' },
      { decor: 'ossuary_wall', zone: 'chamber' },
      { decor: 'candle_sconce', zone: 'chamber', skin: 'desecrated' },
    ],
    decor: {
      chance: 0.85,
      kinds: {
        crypt_niche: 0.7, crypt_niche_robbed: 0.3, cobweb: 0.2, candle_sconce_out: 0.1, candle_sconce: 0.03,
        stain: 0.12, crack: 0.12, iron_gate: 0.04, blood_symbol: 0.01, ossuary_wall: 0.35, ossuary_wall_collapsed: 0.08,
      },
      zones: { chamber: { chance: 0.6, kinds: { iron_gate: 3, candle_sconce_out: 2, ossuary_wall: 2 } } },
    },
    skinDecor: {
      abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.3, cobweb: 1.6 },
      robbed: { crypt_niche: 0.35, crypt_niche_robbed: 4, crack: 2, cobweb: 0.8, candle_sconce: 0, ossuary_wall_collapsed: 4 },
      desecrated: { blood_symbol: 14, crypt_niche: 0.35, crypt_niche_robbed: 4, candle_sconce: 4, cobweb: 0.4 },
    },
    weathered: { abandoned: 0.6, robbed: 0.65, desecrated: 0.65 },
    weatheredFloor: { abandoned: 0.35, robbed: 0.4, desecrated: 0.4 },
    doorTrim: { front: 'arch_trim' },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.1, [ContainerType.METAL_BOX]: 0,
        [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // The stairs come down at the gallery's west end (`exitX`, mirrored half the time).
    floorplans: [
      { name: 'catacomb', width: 18, height: 5, exitX: 2, piers: [], partitions: [],
        zones: { gallery: { x: 1, y: 1, w: 16, h: 3 } } },
      { name: 'catacomb-long', width: 21, height: 5, exitX: 2, piers: [], partitions: [],
        zones: { gallery: { x: 1, y: 1, w: 19, h: 3 } } },
      { name: 'catacomb-chamber', width: 22, height: 6, exitX: 2, piers: [{ x: 15, gap: [3, 3] }], partitions: [],
        zones: { gallery: { x: 1, y: 1, w: 14, h: 4 }, chamber: { x: 16, y: 1, w: 5, h: 4 } } },
    ],
  },

  // Police station interiors (Downtown): a house kind no chunk rolls — a sheet building whose
  // `CONFIG.buildings.sheets` entry sets `interiorKind: 'police'` leads into one (`buildings-police`).
  // The same keys as `houseInteriors`, plus `northDepth` 1 (every wall 2-high).
  // A FLAT-suite: the `lobby` (front desk) by the door between two piers, the office `bullpen` west of
  // it through one pier's gap, the `armory` behind the bullpen's partition doorway (its reinforced door
  // is decor — no key gating yet), the holding `cells` east behind the other pier, drawn as cell bars
  // (`material: 'cage'`, its gap the open cell door). Stairs down from the bullpen to the
  // basement evidence room (`levels`, `CONFIG.evidenceRoomInteriors`).
  policeInteriors: {
    seedSalt: 0x9017,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.5 },
    walls: {
      lobby: { 'cinderblock-painted': 0.7, 'drywall-commercial': 0.3 },
      bullpen: { 'cinderblock-painted': 0.65, 'drywall-painted': 0.35 },
      armory: { cinderblock: 0.6, concrete: 0.4 },
      cells: { cinderblock: 0.7, concrete: 0.3 },
    },
    floorSet: 'police',
    furnitureSet: 'police',
    // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
    levels: [{ link: 'stairs-down', kind: 'evidence-room', zone: 'bullpen', chance: 0.7, name: 'Evidence Room', style: 'concrete', inheritSkin: true }],
    lore: [
      { decor: 'wanted_posters', zone: 'lobby', skin: 'abandoned' },
      { decor: 'wanted_posters_torn', zone: 'lobby', skin: 'ransacked' },
      { decor: 'precinct_map', zone: 'bullpen' },
      { decor: 'corkboard', zone: 'bullpen', skin: 'abandoned' },
      { decor: 'corkboard_torn', zone: 'bullpen', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        wanted_posters: 0.12, wanted_posters_torn: 0.04, poster: 0.1, calendar: 0.04, window_blinds: 0.14, window_blinds_broken: 0.04,
        window_dark: 0.06, stain: 0.08, crack: 0.05, outlet: 0.03, light_switch: 0.03,
      },
      zones: {
        lobby: { chance: 0.4 },
        armory: { chance: 0.15, kinds: { wanted_posters: 0, wanted_posters_torn: 0, poster: 0, calendar: 0, window_blinds: 0, window_blinds_broken: 0, window_dark: 0, stain: 2, crack: 2 } },
        cells: { chance: 0.25, kinds: { wanted_posters: 0, wanted_posters_torn: 0, poster: 0, calendar: 0, window_blinds: 0, window_blinds_broken: 0, outlet: 0, light_switch: 0, stain: 4, crack: 3 } },
      },
    },
    skinDecor: {
      abandoned: { wanted_posters_torn: 0.25 },
      ransacked: { wanted_posters: 0.4, wanted_posters_torn: 3, stain: 3, crack: 3, window_blinds: 0.5, window_blinds_broken: 4, window_dark: 1.5 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
    // The reinforced armory door on the bullpen's partition doorway.
    doorTrim: { front: 'door_trim', partition: 'armory_door' },
    // Precinct stores: steel boxes, ammo crates, the odd carton of files; no barrels or toolboxes.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.3, [ContainerType.AMMO_CRATE_STACK]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the lobby between the
    // piers; the bullpen through the west pier's gap, the armory north of it behind the partition; the
    // cells east behind the cage pier.
    floorplans: [
      { name: 'precinct', width: 20, height: 12, exitX: 11,
        piers: [{ x: 8, gap: [7, 8] }, { x: 14, gap: [5, 6], material: 'cage' }],
        partitions: [{ row: 5, from: 'west', to: 5 }],
        zones: { armory: { x: 1, y: 2, w: 7, h: 3 }, bullpen: { x: 1, y: 5, w: 7, h: 6 }, lobby: { x: 9, y: 2, w: 5, h: 9 }, cells: { x: 15, y: 2, w: 4, h: 9 } } },
      { name: 'precinct-wide', width: 21, height: 13, exitX: 11,
        piers: [{ x: 8, gap: [8, 9] }, { x: 15, gap: [5, 6], material: 'cage' }],
        partitions: [{ row: 6, from: 'west', to: 5 }],
        zones: { armory: { x: 1, y: 2, w: 7, h: 4 }, bullpen: { x: 1, y: 6, w: 7, h: 6 }, lobby: { x: 9, y: 2, w: 6, h: 10 }, cells: { x: 16, y: 2, w: 4, h: 10 } } },
    ],
  },

  // Police evidence room (the precinct basement, MULTI-LEVEL): a house kind reached only down the station's
  // stairs (`policeInteriors.levels`). wh1: the `intake` room (property counter, shelving) by the stairs,
  // the caged evidence `lockup` behind a pier drawn in the `cage` material (its gap the open cage door) —
  // the loot is in the cage.
  evidenceRoomInteriors: {
    seedSalt: 0xE71D,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.5 },
    walls: {
      intake: { 'cinderblock-painted': 0.5, cinderblock: 0.3, concrete: 0.2 },
      lockup: { concrete: 0.6, cinderblock: 0.4 },
    },
    floorSet: 'evidence-room',
    furnitureSet: 'evidence-room',
    lore: [
      { decor: 'evidence_sign', zone: 'intake' },
      { decor: 'custody_log', zone: 'intake' },
      { decor: 'corkboard', zone: 'intake', skin: 'abandoned' },
      { decor: 'corkboard_torn', zone: 'intake', skin: 'ransacked' },
      { decor: 'property_window', zone: 'lockup', skin: 'abandoned' },
      { decor: 'property_window_broken', zone: 'lockup', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        calendar: 0.04, poster: 0.03, stain: 0.12, crack: 0.08, outlet: 0.03, light_switch: 0.03, vent: 0.06,
        bare_bulb: 0.1, bare_bulb_out: 0.05, evidence_sign: 0.03, custody_log: 0.03, pipe: 0.04,
      },
      zones: { lockup: { chance: 0.2, kinds: { calendar: 0, poster: 0, outlet: 0, light_switch: 0, custody_log: 0, stain: 2, crack: 2 } } },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 3, crack: 3, bare_bulb: 0.4, bare_bulb_out: 4 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    doorTrim: { front: 'door_trim' },
    // The precinct's seized goods: steel boxes, ammo, cartons of case files; leaning into the cage.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.3, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.8,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    containerZones: { lockup: 4, intake: 0.6 },
    containerZoneTypes: { lockup: { [ContainerType.AMMO_CRATE_STACK]: 1.2 } },
    floorplans: [
      { name: 'evidence', width: 14, height: 9, exitX: 3,
        piers: [{ x: 8, gap: [3, 4], material: 'cage' }], partitions: [],
        zones: { intake: { x: 1, y: 1, w: 7, h: 7 }, lockup: { x: 9, y: 1, w: 4, h: 7 } } },
      { name: 'evidence-long', width: 16, height: 9, exitX: 3,
        piers: [{ x: 10, gap: [3, 4], material: 'cage' }], partitions: [],
        zones: { intake: { x: 1, y: 1, w: 9, h: 7 }, lockup: { x: 11, y: 1, w: 4, h: 7 } } },
    ],
  },

  // Command building interiors (Military base): a house kind no chunk rolls — a sheet building whose
  // `CONFIG.buildings.sheets` entry sets `interiorKind: 'command'` leads in (no command / HQ building is
  // shipped yet: the `army-post` district's HQ barracks does, `CONFIG.districts`). The same keys as `houseInteriors`, plus `northDepth` 1 (every wall 2-high).
  // A FLAT-suite: the `briefing` room (wall map, briefing table) by the door between two piers, the staff
  // `office` west of it through one pier's gap, the `records` room behind the office's partition doorway
  // (the research-paper lore cache; its locked door is decor — no key gating yet), the CO's office (`co`)
  // east behind the other pier.
  commandInteriors: {
    seedSalt: 0xC0A1,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      briefing: { 'military-block': 1 },
      office: { 'military-block': 0.7, 'cinderblock-painted': 0.3 },
      records: { 'military-block': 0.5, concrete: 0.5 },
      co: { 'military-block': 0.6, 'cinderblock-painted': 0.4 },
    },
    floorSet: 'command',
    furnitureSet: 'command',
    // Briefing and CO pins are per floorplan (`lore` x pins: the big map, the clock row); the records
    // room's research board is two cells tall (`decor.continueDown`).
    lore: [
      { decor: 'corkboard', zone: 'records', skin: 'abandoned' },
      { decor: 'corkboard_torn', zone: 'records', skin: 'ransacked' },
      { decor: 'classified_board', zone: 'records', skin: 'abandoned' },
      { decor: 'classified_board_torn', zone: 'records', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.26, window_high_boarded: 0.05, window_high_broken: 0.03, propaganda_poster: 0.1, propaganda_poster_torn: 0.02,
        frequency_chart: 0.04, calendar: 0.04, vent: 0.06, stain: 0.1, crack: 0.05, outlet: 0.03, light_switch: 0.03,
      },
      zones: {
        co: { kinds: { calendar: 2.5, vent: 0.5, frequency_chart: 0.5 } },
        records: { chance: 0.2, kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, calendar: 0, frequency_chart: 0, window_high: 0.4, vent: 2, stain: 2, crack: 2 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
        propaganda_poster_torn: 6, frequency_chart: 0.5,
      },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
    // The locked records-room door on the office's partition doorway (decor only).
    doorTrim: { front: 'door_trim', partition: 'records_door' },
    // HQ stores: steel boxes, cartons of files, the odd ammo / supply crate; no barrels.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.4, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.3,
        [ContainerType.SUPPLY_CRATE_STACK]: 0.4, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Wall containers lean into the records room (`containerZones`).
    containerZones: { records: 10, co: 0.6 },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the briefing room
    // between the piers; the office through the west pier's gap, the records room north of it behind
    // the partition (its doorway beside the pier); the CO's office east through the other pier's gap.
    floorplans: [
      { name: 'hq', width: 21, height: 12, exitX: 11,
        piers: [{ x: 7, gap: [7, 8] }, { x: 15, gap: [7, 8] }],
        partitions: [{ row: 5, from: 'west', to: 5 }],
        zones: { records: { x: 1, y: 2, w: 6, h: 3 }, office: { x: 1, y: 5, w: 6, h: 6 }, briefing: { x: 8, y: 2, w: 7, h: 9 }, co: { x: 16, y: 2, w: 4, h: 9 } },
        // The briefing map's two end pieces (no room for the middle beside the door), the roster and poster.
        lore: [
          { decor: 'briefing_map_west', x: 13, skin: 'abandoned' }, { decor: 'briefing_map_east', x: 14, skin: 'abandoned' },
          { decor: 'briefing_map_torn_west', x: 13, skin: 'ransacked' }, { decor: 'briefing_map_torn_east', x: 14, skin: 'ransacked' },
          { decor: 'duty_roster', x: 8, skin: 'abandoned' }, { decor: 'duty_roster_torn', x: 8, skin: 'ransacked' },
          { decor: 'propaganda_poster', x: 9, skin: 'abandoned' }, { decor: 'propaganda_poster_torn', x: 9, skin: 'ransacked' },
          { decor: 'clocks_row_west', x: 16 }, { decor: 'clocks_row', x: 17, skin: 'abandoned' }, { decor: 'clocks_row_stopped', x: 17, skin: 'ransacked' },
          { decor: 'clocks_row_east', x: 18 }, { decor: 'precinct_map', x: 19 },
        ] },
      { name: 'hq-wide', width: 23, height: 13, exitX: 12,
        piers: [{ x: 7, gap: [8, 9] }, { x: 17, gap: [8, 9] }],
        partitions: [{ row: 6, from: 'west', to: 5 }],
        zones: { records: { x: 1, y: 2, w: 6, h: 4 }, office: { x: 1, y: 6, w: 6, h: 6 }, briefing: { x: 8, y: 2, w: 9, h: 10 }, co: { x: 18, y: 2, w: 4, h: 10 } },
        lore: [
          { decor: 'briefing_map_west', x: 14, skin: 'abandoned' }, { decor: 'briefing_map', x: 15, skin: 'abandoned' }, { decor: 'briefing_map_east', x: 16, skin: 'abandoned' },
          { decor: 'briefing_map_torn_west', x: 14, skin: 'ransacked' }, { decor: 'briefing_map_torn', x: 15, skin: 'ransacked' }, { decor: 'briefing_map_torn_east', x: 16, skin: 'ransacked' },
          { decor: 'duty_roster', x: 8, skin: 'abandoned' }, { decor: 'duty_roster_torn', x: 8, skin: 'ransacked' },
          { decor: 'propaganda_poster', x: 10, skin: 'abandoned' }, { decor: 'propaganda_poster_torn', x: 10, skin: 'ransacked' },
          { decor: 'clocks_row_west', x: 18 }, { decor: 'clocks_row', x: 19, skin: 'abandoned' }, { decor: 'clocks_row_stopped', x: 19, skin: 'ransacked' },
          { decor: 'clocks_row_east', x: 20 }, { decor: 'precinct_map', x: 21 },
        ] },
    ],
  },

  // Lab surface-entrance building (Military base): a house kind no chunk rolls — the `buildings-lab` head-house's
  // door leads in (`interiorKind: 'lab-entrance'`). The same keys as `houseInteriors`, plus `northDepth` 1 (every
  // wall 2-high). A FLAT-suite: the evacuees' `lobby` by the door, the security `checkpoint` (desk, monitor bank,
  // turnstile) through one pier's gap, the `vault` behind the other with the massive blast door and the way down
  // (`levels`: a stair well to the blast-door vestibule). Skins abandoned / ransacked / lockdown.
  labEntranceInteriors: {
    seedSalt: 0x1AB0,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    // THE shared bunker wall set: the vault in riveted bunker steel, the checkpoint and lobby in bunker concrete
    // with some of the base's painted military block.
    walls: {
      lobby: { 'bunker-concrete': 0.55, 'military-block': 0.45 },
      checkpoint: { 'bunker-concrete': 0.65, 'military-block': 0.35 },
      vault: { 'bunker-steel': 0.85, 'bunker-concrete': 0.15 },
    },
    floorSet: 'lab-entrance',
    furnitureSet: 'lab-entrance',
    // The way down (MULTI-LEVEL): a stair well in the vault to the blast-door vestibule (`vestibuleInteriors`).
    levels: [{ link: 'bunker-stairs-down', kind: 'blast-vestibule', zone: 'vault', name: 'Blast-Door Vestibule' }],
    // The checkpoint's armoured window and signage cluster, the lobby's evacuation notice (torn when ransacked;
    // the lab's quarantine bulletin beside it in lockdown). The vault's blast door and freight elevator are
    // per floorplan (`lore` x pins, two cells tall via `decor.continueDown`).
    lore: [
      { decor: 'checkpoint_window', zone: 'checkpoint' },
      { decor: 'warning_signs', zone: 'checkpoint' },
      { decor: 'evacuation_notice', zone: 'lobby', skin: 'abandoned' },
      { decor: 'evacuation_notice_torn', zone: 'lobby', skin: 'ransacked' },
      { decor: 'evacuation_notice', zone: 'lobby', skin: 'lockdown' },
      { decor: 'quarantine_notice', zone: 'lobby', skin: 'lockdown' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.1, window_high_boarded: 0.03, window_high_broken: 0.02, vent: 0.12, pipe: 0.08, stain: 0.14, crack: 0.08,
        warning_signs: 0.06, evacuation_notice: 0.04, evacuation_notice_torn: 0.02, high_voltage_sign: 0.03, breaker_panel: 0.03,
        breaker_panel_open: 0.01, biohazard_sign: 0.03, quarantine_notice: 0.02, quarantine_notice_torn: 0.01, propaganda_poster: 0.03,
      },
      zones: {
        vault: { chance: 0.25, kinds: { window_high: 0, window_high_boarded: 0, window_high_broken: 0, propaganda_poster: 0, evacuation_notice: 0, evacuation_notice_torn: 0, pipe: 2, vent: 1.5, biohazard_sign: 2 } },
        checkpoint: { kinds: { warning_signs: 0.5, breaker_panel: 2 } },
      },
    },
    skinDecor: {
      abandoned: { evacuation_notice_torn: 0, breaker_panel_open: 0, quarantine_notice_torn: 0 },
      ransacked: {
        stain: 4, crack: 3, window_high_boarded: 5, window_high_broken: 5, window_high: 0.5, evacuation_notice: 0.3, evacuation_notice_torn: 6,
        breaker_panel_open: 6, breaker_panel: 0.3, quarantine_notice_torn: 4,
      },
      lockdown: {
        window_high: 0.3, window_high_boarded: 2, vent: 1.5, warning_signs: 2, quarantine_notice: 5, biohazard_sign: 3, evacuation_notice_torn: 0,
        breaker_panel_open: 0, quarantine_notice_torn: 0, stain: 0.5,
      },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
    // The front doorway's keycard jamb: the olive steel jamb with its card reader, red LED lit (decor only).
    doorTrim: { front: 'records_door' },
    // Evacuees' leftovers and security stores: cartons, steel boxes, supply crates; no barrels.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6,
        [ContainerType.AMMO_CRATE_STACK]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the lobby; the checkpoint
    // through the west pier's gap, the blast-door vault through the east one.
    floorplans: [
      { name: 'lab-entrance', width: 17, height: 11, exitX: 3,
        piers: [{ x: 6, gap: [6, 7] }, { x: 11, gap: [6, 7] }],
        partitions: [],
        zones: { lobby: { x: 1, y: 2, w: 5, h: 8 }, checkpoint: { x: 7, y: 2, w: 4, h: 8 }, vault: { x: 12, y: 2, w: 4, h: 8 } },
        // The blast door on the vault's north run beside the pier, the freight elevator in the corner.
        lore: [
          { decor: 'blast_door_west', x: 12, skin: 'abandoned' }, { decor: 'blast_door', x: 13, skin: 'abandoned' }, { decor: 'blast_door_east', x: 14, skin: 'abandoned' },
          { decor: 'blast_door_dented_west', x: 12, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 13, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 14, skin: 'ransacked' },
          { decor: 'blast_door_west', x: 12, skin: 'lockdown' }, { decor: 'blast_door_lockdown', x: 13, skin: 'lockdown' }, { decor: 'blast_door_east', x: 14, skin: 'lockdown' },
          { decor: 'freight_elevator', x: 15 },
        ] },
      { name: 'lab-entrance-wide', width: 20, height: 12, exitX: 3,
        piers: [{ x: 6, gap: [7, 8] }, { x: 13, gap: [7, 8] }],
        partitions: [],
        zones: { lobby: { x: 1, y: 2, w: 5, h: 9 }, checkpoint: { x: 7, y: 2, w: 6, h: 9 }, vault: { x: 14, y: 2, w: 5, h: 9 } },
        // The blast door centred on the vault's north run, warning signs west of it, the freight elevator east.
        lore: [
          { decor: 'warning_signs', x: 14 },
          { decor: 'blast_door_west', x: 15, skin: 'abandoned' }, { decor: 'blast_door', x: 16, skin: 'abandoned' }, { decor: 'blast_door_east', x: 17, skin: 'abandoned' },
          { decor: 'blast_door_dented_west', x: 15, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 16, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 17, skin: 'ransacked' },
          { decor: 'blast_door_west', x: 15, skin: 'lockdown' }, { decor: 'blast_door_lockdown', x: 16, skin: 'lockdown' }, { decor: 'blast_door_east', x: 17, skin: 'lockdown' },
          { decor: 'freight_elevator', x: 18 },
        ] },
    ],
  },

  // Blast-door entry vestibule (Military bunker, Level 0): a house kind no chunk rolls — the lab entrance's vault
  // stair well leads down into one (`labEntranceInteriors.levels`). `northDepth` 1. A FLAT-single airlock, one
  // `airlock` zone, long east-west: the stairs back up in the north run's west end (`stairs_up` exit slot)
  // framed by the jammed-open blast door (`doorTrim.front`), the SEALED blast door at the far east end (plan
  // `lore` x pins). Skins abandoned / ransacked / lockdown.
  // LEVEL 1: the far blast door is jammed open too — each plan's `level1X` (its middle column) is the `bunker-bulkhead`
  // slot on into the Level 1 bunker wing (`networks['bunker-l1']`), framed by the same jammed `doorTrim.front`.
  vestibuleInteriors: {
    seedSalt: 0xB1A5,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.3, lockdown: 0.2 },
    walls: { airlock: { 'bunker-steel': 0.75, 'bunker-concrete': 0.25 } },
    floorSet: 'blast-vestibule',
    furnitureSet: 'blast-vestibule',
    exitType: 'stairs_up',
    levels: [{ link: 'bunker-bulkhead', network: 'bunker-l1', zone: 'airlock', x: 'level1X', name: 'Level 1 — Bunker Wing' }],
    // The airlock's wall kit is per floorplan (`lore` x pins): the cycle panels' status lamps beside each door
    // (near: amber fault / dead / red; far: green / red / red), the intercom (smashed when ransacked) and the
    // DECONTAMINATION PROCEDURE sheet (torn when ransacked; the short plan has room for one of the two).
    lore: [],
    decor: {
      chance: 0.3,
      kinds: {
        pipe: 0.1, vent: 0.12, stain: 0.12, crack: 0.06, warning_signs: 0.06, biohazard_sign: 0.04, high_voltage_sign: 0.02, breaker_panel: 0.02,
        decon_procedure: 0.04, decon_procedure_torn: 0.02, airlock_light_amber: 0.02, airlock_light_dead: 0.02, intercom_panel: 0.02, intercom_panel_smashed: 0.01,
      },
    },
    skinDecor: {
      abandoned: { decon_procedure_torn: 0, airlock_light_dead: 0, intercom_panel_smashed: 0 },
      ransacked: { stain: 4, crack: 3, decon_procedure: 0.3, decon_procedure_torn: 5, airlock_light_amber: 0.3, airlock_light_dead: 5, intercom_panel: 0.2, intercom_panel_smashed: 6 },
      lockdown: { warning_signs: 2, biohazard_sign: 3, stain: 0.5, decon_procedure: 3, decon_procedure_torn: 0, airlock_light_dead: 0, intercom_panel_smashed: 0 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
    // The near blast door jammed open round the stairs up: its leaf wedged half out, a rubble wedge and pry bar under
    // it, the amber fault lamp lit on the far jamb (decor only).
    doorTrim: { front: 'blast_door_jammed' },
    // high for its size: the decon fixtures take most of the airlock's wall runs
    containers: { [ContainerSite.INTERIOR_WALL]: 0.85 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, the airlock rows 2-5. The stairs up at x 3, the way on to Level 1 at `level1X`,
    // the cycle panels beside each door, the intercom / decon sheet in the free columns.
    floorplans: [
      { name: 'vestibule', width: 11, height: 7, exitX: 3, level1X: 8, piers: [], partitions: [],
        zones: { airlock: { x: 1, y: 2, w: 9, h: 4 } },
        lore: [
          { decor: 'decon_procedure', x: 1, skin: 'abandoned' }, { decor: 'intercom_panel_smashed', x: 1, skin: 'ransacked' }, { decor: 'intercom_panel', x: 1, skin: 'lockdown' },
          { decor: 'airlock_light_amber', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'lockdown' },
          { decor: 'airlock_light_green', x: 6, skin: 'abandoned' }, { decor: 'airlock_light_red', x: 6, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 6, skin: 'lockdown' },
        ] },
      { name: 'vestibule-long', width: 12, height: 7, exitX: 3, level1X: 9, piers: [], partitions: [],
        zones: { airlock: { x: 1, y: 2, w: 10, h: 4 } },
        lore: [
          { decor: 'intercom_panel', x: 1, skin: 'abandoned' }, { decor: 'intercom_panel_smashed', x: 1, skin: 'ransacked' }, { decor: 'intercom_panel', x: 1, skin: 'lockdown' },
          { decor: 'airlock_light_amber', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'lockdown' },
          { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure', x: 6, skin: 'lockdown' },
          { decor: 'airlock_light_green', x: 7, skin: 'abandoned' }, { decor: 'airlock_light_red', x: 7, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 7, skin: 'lockdown' },
        ] },
    ],
  },

  // Level 3 — Experiment labs (Military bunker / underground lab): the rooms off the `networks['lab-l3']` corridors,
  // behind metal doors, each a house kind of this shared block (`kindFloorplans`). `northDepth` 1. The specimen-tank hall
  // (THE set piece) and the growing-tube nursery are entered through a narrow `decon` corridor (the chem-suit gate —
  // decor only, no gating); the vivisection theater with its scrub `prep` room, cold storage with its walk-in `freezer`,
  // the animal pens (`kennel` cage rows, a barred `pen` behind a `cage` pier). Skins abandoned / ransacked / breached
  // (containment failed: tanks shattered, blood, early biomass).
  labL3Interiors: {
    seedSalt: 0x3E1A0,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.45, ransacked: 0.3, breached: 0.25 },
    walls: {
      decon: { 'bunker-steel': 0.6, clinical: 0.4 },
      tanks: { clinical: 0.65, 'bunker-concrete': 0.35 },
      theater: { clinical: 1 },
      prep: { clinical: 0.7, 'bunker-concrete': 0.3 },
      cold: { clinical: 0.6, steel: 0.4 },
      freezer: { steel: 1 },
      kennel: { clinical: 0.6, 'bunker-concrete': 0.4 },
      pen: { 'bunker-concrete': 0.6, clinical: 0.4 },
      nursery: { clinical: 0.75, 'bunker-concrete': 0.25 },
    },
    floorSet: 'lab-l3-rooms',
    furnitureSet: 'lab-l3-rooms',
    exitType: 'metal_door',
    // Zone pins only where no plan pins (each plan pins its first zone's north run — viewing windows, labels, panels,
    // cage banks, body drawers — per skin: intact / cracked / breached).
    lore: [
      { decor: 'scrub_sink', zone: 'prep' },
      { decor: 'frost_creep', zone: 'freezer' },
      { decor: 'scratch_marks', zone: 'pen' },
    ],
    // Clinical gone wrong: fallen tiles, early biomass creeping out of the grout (heavy once breached), specimen labels,
    // containment panels (alarm lit when breached), emergency beacons; the kennel's cage banks, the nursery's feed lines.
    decor: {
      chance: 0.35,
      kinds: {
        pipe: 0.06, vent: 0.1, stain: 0.12, crack: 0.06, cracked_tile: 0.12, biomass_creep: 0.05, biomass_creep_heavy: 0.03,
        biohazard_sign: 0.05, quarantine_notice: 0.03, quarantine_notice_torn: 0.02, anatomy_poster: 0.02, warning_signs: 0.04,
        breaker_panel: 0.02, frost_creep: 0.01, specimen_label: 0.04, containment_panel: 0.03, containment_panel_alarm: 0.02,
        emergency_light: 0.03, kennel_cages_open: 0.002, pipe_run: 0.004,
      },
      zones: {
        freezer: { kinds: { frost_creep: 20, anatomy_poster: 0, biomass_creep: 0.3 } },
        cold: { kinds: { frost_creep: 4 } },
        kennel: { kinds: { kennel_cages_open: 40, anatomy_poster: 0 } },
        pen: { kinds: { kennel_cages_open: 20, stain: 2, cracked_tile: 1.5 } },
        nursery: { kinds: { pipe_run: 200, biomass_creep: 2, anatomy_poster: 0 } },
        decon: { kinds: { biohazard_sign: 3, cracked_tile: 0.5 } },
        theater: { kinds: { anatomy_poster: 3 } },
      },
      // The nursery's nutrient feed line along the wall (the pump house's pipe run family).
      runs: [{ kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
        inner: { chance: 0.25, kinds: { pipe_run_valve: 1, pipe_run_leaking: 1 } } }],
    },
    skinDecor: {
      abandoned: { quarantine_notice_torn: 0, biomass_creep: 0.4, biomass_creep_heavy: 0, containment_panel_alarm: 0, kennel_cages_open: 0.3, pipe_run_leaking: 0.3 },
      ransacked: {
        stain: 4, crack: 3, cracked_tile: 2.5, quarantine_notice: 0.3, quarantine_notice_torn: 5, biomass_creep: 0.8, biomass_creep_heavy: 0.3,
        containment_panel_alarm: 0.5, specimen_label: 0.5,
      },
      breached: {
        stain: 5, crack: 4, cracked_tile: 3, biohazard_sign: 3, quarantine_notice: 2, quarantine_notice_torn: 3, biomass_creep: 5,
        biomass_creep_heavy: 6, containment_panel: 0.3, containment_panel_alarm: 5, emergency_light: 3, pipe_run_leaking: 3,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5, breached: 0.6 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3, breached: 0.35 },
    // The decon corridor's pressure door on its pier end (the chem-suit gate, decor only), the prep room's OR doors.
    doorTrim: { front: 'door_trim', zones: { decon: { pier: 'decon_door' }, prep: { pier: 'or_doors' } } },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
        [ContainerType.AMMO_CRATE_STACK]: 0.1, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0,
        [ContainerType.METAL_BARREL]: 0.2, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2; the door (`metal_door` back to the corridor) on
    // the first zone's north run.
    floorplans: [],
    kindFloorplans: {
      'specimen-hall': [
        { name: 'specimen-hall', width: 20, height: 12, exitX: 2, piers: [{ x: 4, gap: [8, 9] }], partitions: [],
          zones: { decon: { x: 1, y: 2, w: 3, h: 9 }, tanks: { x: 5, y: 2, w: 14, h: 9 } },
          lore: [
            { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
            { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
            ...[8, 9, 10].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 11 },
            { decor: 'containment_panel', x: 13, skin: 'abandoned' }, { decor: 'containment_panel', x: 13, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 13, skin: 'breached' },
            ...[14, 15, 16].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_cracked', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 17 },
            { decor: 'quarantine_notice', x: 18, skin: 'abandoned' }, { decor: 'quarantine_notice_torn', x: 18, skin: 'ransacked' }, { decor: 'quarantine_notice', x: 18, skin: 'breached' },
          ] },
        { name: 'specimen-hall-long', width: 24, height: 11, exitX: 2, piers: [{ x: 4, gap: [7, 8] }], partitions: [],
          zones: { decon: { x: 1, y: 2, w: 3, h: 8 }, tanks: { x: 5, y: 2, w: 18, h: 8 } },
          lore: [
            { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
            { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
            ...[8, 9, 10].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 11 },
            { decor: 'containment_panel', x: 13, skin: 'abandoned' }, { decor: 'containment_panel', x: 13, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 13, skin: 'breached' },
            ...[14, 15, 16].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_cracked', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 17 },
            ...[19, 20, 21].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
            { decor: 'quarantine_notice', x: 22, skin: 'abandoned' }, { decor: 'quarantine_notice_torn', x: 22, skin: 'ransacked' }, { decor: 'quarantine_notice', x: 22, skin: 'breached' },
          ] },
      ],
      vivisection: [
        { name: 'vivisection', width: 16, height: 11, exitX: 3, piers: [{ x: 11, gap: [6, 7] }], partitions: [],
          zones: { theater: { x: 1, y: 2, w: 10, h: 8 }, prep: { x: 12, y: 2, w: 3, h: 8 } },
          lore: [
            { decor: 'anatomy_poster', x: 1 },
            ...[6, 7, 8].flatMap((x) => [{ decor: 'observation_window', x, skin: 'abandoned' }, { decor: 'observation_window_broken', x, skin: 'ransacked' }, { decor: 'observation_window_broken', x, skin: 'breached' }]),
            { decor: 'x_ray_viewer', x: 10, skin: 'abandoned' }, { decor: 'x_ray_viewer_dark', x: 10, skin: 'ransacked' }, { decor: 'x_ray_viewer_dark', x: 10, skin: 'breached' },
          ] },
        { name: 'vivisection-wide', width: 18, height: 12, exitX: 3, piers: [{ x: 12, gap: [7, 8] }], partitions: [],
          zones: { theater: { x: 1, y: 2, w: 11, h: 9 }, prep: { x: 13, y: 2, w: 4, h: 9 } },
          lore: [
            { decor: 'anatomy_poster', x: 1 },
            ...[6, 7, 8, 9].flatMap((x) => [{ decor: 'observation_window', x, skin: 'abandoned' }, { decor: 'observation_window_broken', x, skin: 'ransacked' }, { decor: 'observation_window_broken', x, skin: 'breached' }]),
            { decor: 'x_ray_viewer', x: 11, skin: 'abandoned' }, { decor: 'x_ray_viewer_dark', x: 11, skin: 'ransacked' }, { decor: 'x_ray_viewer_dark', x: 11, skin: 'breached' },
          ] },
      ],
      'lab-cold-storage': [
        { name: 'cold-storage', width: 14, height: 10, exitX: 3, piers: [{ x: 9, gap: [5, 6] }], partitions: [],
          zones: { cold: { x: 1, y: 2, w: 8, h: 7 }, freezer: { x: 10, y: 2, w: 3, h: 7 } },
          lore: [
            ...[5, 6].flatMap((x) => [{ decor: 'body_drawers', x, skin: 'abandoned' }, { decor: 'body_drawers_open', x, skin: 'ransacked' }, { decor: 'body_drawers_bloodied', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 8 },
          ] },
        { name: 'cold-storage-long', width: 17, height: 10, exitX: 3, piers: [{ x: 12, gap: [5, 6] }], partitions: [],
          zones: { cold: { x: 1, y: 2, w: 11, h: 7 }, freezer: { x: 13, y: 2, w: 3, h: 7 } },
          lore: [
            ...[5, 6, 7].flatMap((x) => [{ decor: 'body_drawers', x, skin: 'abandoned' }, { decor: 'body_drawers_open', x, skin: 'ransacked' }, { decor: 'body_drawers_bloodied', x, skin: 'breached' }]),
            { decor: 'specimen_label', x: 9 },
            { decor: 'containment_panel', x: 11, skin: 'abandoned' }, { decor: 'containment_panel', x: 11, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 11, skin: 'breached' },
          ] },
      ],
      'animal-pens': [
        { name: 'animal-pens', width: 17, height: 11, exitX: 3, piers: [{ x: 11, gap: [6, 7], material: 'cage' }], partitions: [],
          zones: { kennel: { x: 1, y: 2, w: 10, h: 8 }, pen: { x: 12, y: 2, w: 4, h: 8 } },
          lore: [
            ...[5, 7, 8].flatMap((x) => [{ decor: 'kennel_cages_open', x, skin: 'abandoned' }, { decor: 'kennel_cages_open', x, skin: 'ransacked' }, { decor: 'kennel_cages_open', x, skin: 'breached' }]),
            { decor: 'kennel_cages', x: 6, skin: 'abandoned' }, { decor: 'kennel_cages_open', x: 6, skin: 'ransacked' }, { decor: 'kennel_cages_open', x: 6, skin: 'breached' },
            { decor: 'specimen_label', x: 10 },
          ] },
        { name: 'animal-pens-wide', width: 19, height: 11, exitX: 3, piers: [{ x: 13, gap: [6, 7], material: 'cage' }], partitions: [],
          zones: { kennel: { x: 1, y: 2, w: 12, h: 8 }, pen: { x: 14, y: 2, w: 4, h: 8 } },
          lore: [
            ...[5, 6, 8, 9].flatMap((x) => [{ decor: 'kennel_cages_open', x, skin: 'abandoned' }, { decor: 'kennel_cages_open', x, skin: 'ransacked' }, { decor: 'kennel_cages_open', x, skin: 'breached' }]),
            { decor: 'kennel_cages', x: 7, skin: 'abandoned' }, { decor: 'kennel_cages_open', x: 7, skin: 'ransacked' }, { decor: 'kennel_cages_open', x: 7, skin: 'breached' },
            { decor: 'specimen_label', x: 11 },
          ] },
      ],
      'growing-nursery': [
        { name: 'nursery', width: 16, height: 11, exitX: 2, piers: [{ x: 4, gap: [6, 7] }], partitions: [],
          zones: { decon: { x: 1, y: 2, w: 3, h: 8 }, nursery: { x: 5, y: 2, w: 10, h: 8 } },
          lore: [
            { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
            { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
            { decor: 'containment_panel', x: 8, skin: 'abandoned' }, { decor: 'containment_panel', x: 8, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 8, skin: 'breached' },
            { decor: 'specimen_label', x: 10 },
          ] },
        { name: 'nursery-wide', width: 19, height: 12, exitX: 2, piers: [{ x: 4, gap: [7, 8] }], partitions: [],
          zones: { decon: { x: 1, y: 2, w: 3, h: 9 }, nursery: { x: 5, y: 2, w: 13, h: 9 } },
          lore: [
            { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
            { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
            { decor: 'containment_panel', x: 8, skin: 'abandoned' }, { decor: 'containment_panel', x: 8, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 8, skin: 'breached' },
            { decor: 'specimen_label', x: 10 },
            { decor: 'containment_panel', x: 16, skin: 'abandoned' }, { decor: 'containment_panel', x: 16, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 16, skin: 'breached' },
          ] },
      ],
    },
  },

  // Level 2 — Research offices (Military bunker / underground lab): the rooms off the `networks['lab-l2']` corridors,
  // each a house kind no chunk rolls — a nested map behind a `metal_door` in a corridor's north wall (the network's
  // `rooms`). Skins abandoned / ransacked / lockdown, as the lab entrance. `lab-records` the records room (the
  // research-paper jackpot: filing banks, the file vault behind a pier), `lab-servers` the computer room (raised
  // floor, server racks, CRT terminals; the control booth behind a pier), `lab-meeting` the meeting room (the
  // zombie-design posters — THE "something is off" beat), `lab-office` the offices (carpet squares, desks, filing,
  // the coffee nook). Bunker rooms are 2-high (`northDepth` 1); the offices are 1-high.
  labRecordsInteriors: {
    seedSalt: 0x12EC0,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    walls: { records: { 'bunker-concrete': 0.7, 'military-block': 0.3 }, vault: { 'bunker-steel': 1 } },
    floorSet: 'lab-records',
    furnitureSet: 'lab-records',
    // The research board (two cells tall, `decor.continueDown`) and a corkboard in the records room, signage in the
    // file vault; the locked RECORDS door trims the way out.
    lore: [
      { decor: 'classified_board', zone: 'records', skin: 'abandoned' },
      { decor: 'classified_board', zone: 'records', skin: 'lockdown' },
      { decor: 'classified_board_torn', zone: 'records', skin: 'ransacked' },
      { decor: 'corkboard', zone: 'records', skin: 'abandoned' },
      { decor: 'corkboard', zone: 'records', skin: 'lockdown' },
      { decor: 'corkboard_torn', zone: 'records', skin: 'ransacked' },
      { decor: 'quarantine_notice', zone: 'records', skin: 'lockdown' },
      { decor: 'warning_signs', zone: 'vault' },
    ],
    decor: {
      chance: 0.25,
      kinds: {
        vent: 0.1, pipe: 0.08, stain: 0.12, crack: 0.06, warning_signs: 0.04, research_chart: 0.05, corkboard: 0.03, corkboard_torn: 0.005,
        evacuation_notice: 0.03, evacuation_notice_torn: 0.005, quarantine_notice: 0.02,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, corkboard: 0.2, corkboard_torn: 8, evacuation_notice: 0.2, evacuation_notice_torn: 8, research_chart: 0.3 },
      lockdown: { quarantine_notice: 4, evacuation_notice: 2 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
    doorTrim: { front: 'records_door' },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_TALL_CABINET]: 0.6,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    containerZones: { vault: 6, records: 1 },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door at the records room's west end;
    // the file vault east through the pier's gap.
    floorplans: [
      { name: 'records', width: 12, height: 9, exitX: 3, piers: [], partitions: [],
        zones: { records: { x: 1, y: 2, w: 10, h: 6 } } },
      { name: 'records-vault', width: 15, height: 10, exitX: 3,
        piers: [{ x: 10, gap: [6, 7] }], partitions: [],
        zones: { records: { x: 1, y: 2, w: 9, h: 7 }, vault: { x: 11, y: 2, w: 3, h: 7 } } },
    ],
  },
  labServersInteriors: {
    seedSalt: 0x12EC1,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    walls: { servers: { 'bunker-concrete': 0.6, 'bunker-steel': 0.4 }, control: { 'bunker-concrete': 0.6, 'drywall-commercial': 0.4 } },
    floorSet: 'lab-servers',
    furnitureSet: 'lab-servers',
    // The COMPUTER ROOM / HALON sign and the fire-suppression panel in the machine room; the booth's research chart.
    lore: [
      { decor: 'computer_room_sign', zone: 'servers' },
      { decor: 'halon_panel', zone: 'servers' },
      { decor: 'research_chart', zone: 'control' },
    ],
    // Cable trays run along the wall over the racks (`runs`), the air handlers' louvred returns.
    decor: {
      chance: 0.4,
      kinds: {
        cable_tray: 0.5, cable_tray_sagging: 0.01, louvre_vent: 0.1, ventilation_duct: 0.05, vent: 0.06, pipe: 0.03, stain: 0.06,
        crack: 0.03, high_voltage_sign: 0.04, breaker_panel: 0.05, breaker_panel_open: 0.005, wall_clock: 0.02,
      },
      runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
      zones: { control: { kinds: { cable_tray: 0.3, louvre_vent: 0.3, wall_clock: 4 } } },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, cable_tray: 0.6, cable_tray_sagging: 20, breaker_panel_open: 10, breaker_panel: 0.4 },
      lockdown: {},
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
    doorTrim: true,
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    // Rows 0-1 are the tall north wall. The door at the machine room's west end; the operators' control booth east
    // through the pier's gap.
    floorplans: [
      { name: 'servers', width: 13, height: 10, exitX: 3, piers: [], partitions: [],
        zones: { servers: { x: 1, y: 2, w: 11, h: 7 } } },
      { name: 'servers-control', width: 16, height: 10, exitX: 3,
        piers: [{ x: 11, gap: [6, 7] }], partitions: [],
        zones: { servers: { x: 1, y: 2, w: 10, h: 7 }, control: { x: 12, y: 2, w: 3, h: 7 } } },
    ],
  },
  labMeetingInteriors: {
    seedSalt: 0x12EC2,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    walls: { meeting: { 'drywall-commercial': 0.6, 'bunker-concrete': 0.4 } },
    floorSet: 'lab-meeting',
    furnitureSet: 'lab-meeting',
    // THE zombie-design sheet (3 wide, 2 tall) and the brain-and-tentacles specimen sheet are pinned per floorplan
    // on the north run in every roll (torn when ransacked), the rot-stage chart and the formula board beside them.
    lore: [],
    decor: {
      chance: 0.3,
      kinds: {
        vent: 0.1, stain: 0.1, crack: 0.04, wall_clock: 0.08, outlet: 0.03, light_switch: 0.03, whiteboard_formulas: 0.08,
        whiteboard_smeared: 0.005, research_chart: 0.08, quarantine_notice: 0.02,
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: { stain: 4, crack: 3, whiteboard_formulas: 0.2, whiteboard_smeared: 16, research_chart: 0.3 },
      lockdown: { quarantine_notice: 4 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
    doorTrim: true,
    containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.8,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // Rows 0-1 are the tall north wall (the posters run two cells tall); the door at the west end.
    floorplans: [
      { name: 'meeting', width: 11, height: 9, exitX: 2, piers: [], partitions: [],
        zones: { meeting: { x: 1, y: 2, w: 9, h: 6 } },
        lore: [
          ...['abandoned', 'lockdown'].flatMap((skin) => [
            { decor: 'rot_stages', x: 4, skin }, { decor: 'zombie_design_west', x: 5, skin }, { decor: 'zombie_design', x: 6, skin },
            { decor: 'zombie_design_east', x: 7, skin }, { decor: 'brain_diagram', x: 9, skin },
          ]),
          { decor: 'rot_stages_torn', x: 4, skin: 'ransacked' }, { decor: 'zombie_design_torn_west', x: 5, skin: 'ransacked' },
          { decor: 'zombie_design_torn', x: 6, skin: 'ransacked' }, { decor: 'zombie_design_torn_east', x: 7, skin: 'ransacked' },
          { decor: 'brain_diagram_torn', x: 9, skin: 'ransacked' },
        ] },
      { name: 'meeting-wide', width: 13, height: 9, exitX: 2, piers: [], partitions: [],
        zones: { meeting: { x: 1, y: 2, w: 11, h: 6 } },
        lore: [
          ...['abandoned', 'lockdown'].flatMap((skin) => [
            { decor: 'whiteboard_formulas', x: 4, skin }, { decor: 'rot_stages', x: 5, skin }, { decor: 'zombie_design_west', x: 6, skin },
            { decor: 'zombie_design', x: 7, skin }, { decor: 'zombie_design_east', x: 8, skin }, { decor: 'brain_diagram', x: 10, skin },
            { decor: 'research_chart', x: 11, skin },
          ]),
          { decor: 'whiteboard_smeared', x: 4, skin: 'ransacked' }, { decor: 'rot_stages_torn', x: 5, skin: 'ransacked' },
          { decor: 'zombie_design_torn_west', x: 6, skin: 'ransacked' }, { decor: 'zombie_design_torn', x: 7, skin: 'ransacked' },
          { decor: 'zombie_design_torn_east', x: 8, skin: 'ransacked' }, { decor: 'brain_diagram_torn', x: 10, skin: 'ransacked' },
        ] },
    ],
  },
  labOfficeInteriors: {
    seedSalt: 0x12EC3,
    rooms: [],
    mirrorChance: 0.5,
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    walls: {
      pool: { 'drywall-commercial': 0.7, 'bunker-concrete': 0.3 },
      office: { 'drywall-commercial': 0.8, 'wood-panel': 0.2 },
      break: { 'drywall-commercial': 0.7, 'cinderblock-painted': 0.3 },
    },
    floorSet: 'lab-office',
    furnitureSet: 'lab-office',
    // The open-plan pool's formula board (wiped when ransacked), motivational poster and wing directory; the private
    // office's clock; the coffee nook's safety notice.
    lore: [
      { decor: 'whiteboard_formulas', zone: 'pool', skin: 'abandoned' },
      { decor: 'whiteboard_formulas', zone: 'pool', skin: 'lockdown' },
      { decor: 'whiteboard_smeared', zone: 'pool', skin: 'ransacked' },
      { decor: 'motivational_poster', zone: 'pool' },
      { decor: 'office_directory', zone: 'pool' },
      { decor: 'wall_clock', zone: 'office' },
      { decor: 'quarantine_notice', zone: 'break', skin: 'abandoned' },
      { decor: 'quarantine_notice', zone: 'break', skin: 'lockdown' },
      { decor: 'quarantine_notice_torn', zone: 'break', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        vent: 0.08, stain: 0.1, crack: 0.04, calendar: 0.05, wall_clock: 0.04, outlet: 0.04, light_switch: 0.04, research_chart: 0.07,
        whiteboard: 0.05, whiteboard_smeared: 0.005, corkboard: 0.05, corkboard_torn: 0.005, motivational_poster: 0.03,
        evacuation_notice: 0.03, evacuation_notice_torn: 0.005, rot_stages: 0.015, rot_stages_torn: 0.002,
      },
      zones: { break: { kinds: { research_chart: 0.2, whiteboard: 0.3, calendar: 2, corkboard: 2 } } },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 4, crack: 3, whiteboard: 0.2, whiteboard_smeared: 12, corkboard: 0.2, corkboard_torn: 10, evacuation_notice: 0.2,
        evacuation_notice_torn: 8, rot_stages: 0.2, rot_stages_torn: 10, research_chart: 0.4,
      },
      lockdown: { evacuation_notice: 3 },
    },
    weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
    weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
    doorTrim: true,
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_TALL_CABINET]: 0.4,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
      },
    },
    // 1-high walls: zones start on row 1. The door on the open-plan `pool`; a private `office` through one pier's
    // gap, the coffee nook (`break`) through the other on the wide plan.
    floorplans: [
      { name: 'offices', width: 15, height: 9, exitX: 3,
        piers: [{ x: 10, gap: [4, 5] }], partitions: [],
        zones: { pool: { x: 1, y: 1, w: 9, h: 7 }, office: { x: 11, y: 1, w: 3, h: 7 } } },
      { name: 'offices-wide', width: 18, height: 10, exitX: 9,
        piers: [{ x: 6, gap: [5, 6] }, { x: 12, gap: [5, 6] }], partitions: [],
        zones: { office: { x: 1, y: 1, w: 5, h: 8 }, pool: { x: 7, y: 1, w: 5, h: 8 }, break: { x: 13, y: 1, w: 4, h: 8 } } },
    ],
  },

  // Fire station interiors (Downtown): a house kind no chunk rolls — the `buildings-firestations` sheet's
  // person door leads into one (`interiorKind: 'fire-station'`). The same keys as `houseInteriors`, plus
  // `northDepth` 1 (every wall 2-high). A FLAT-suite: the big open truck `bay` by the door (closed roll-up
  // apparatus doors on its north run, the engine parked in it), the `kitchen` east through the pier's
  // gap, the `bunks` room north of it behind the partition doorway. The 2-level variant: stairs up to
  // the dorm (`levels`, `CONFIG.fireDormInteriors`), the fireman pole coming down from it.
  fireStationInteriors: {
    seedSalt: 0xF12E,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      bay: { 'cinderblock-painted': 0.6, cinderblock: 0.4 },
      bunks: { 'cinderblock-painted': 0.6, 'drywall-painted': 0.4 },
      kitchen: { 'cinderblock-painted': 0.55, drywall: 0.45 },
    },
    floorSet: 'fire-station',
    furnitureSet: 'fire-station',
    // MULTI-LEVEL (the 2-level variant): stairs up from the bay's north wall (else the bunk room's) to the
    // upstairs dorm, where the fireman's pole drops back through the floor; its stair well back down.
    levels: [{
      link: 'stairs-up', kind: 'fire-dorm', zone: ['bay', 'bunks'], chance: 0.6, name: 'Dorm',
      backZone: 'dorm', style: 'concrete', inheritSkin: true,
    }],
    // A corkboard in the kitchen; the 2-high roll-up doors, the chalkboard duty roster (smudged when
    // ransacked) and the turnout gear hooks (stripped when ransacked) in the bay (its floorplan's `lore`).
    lore: [
      { decor: 'corkboard', zone: 'kitchen', skin: 'abandoned' },
      { decor: 'corkboard_torn', zone: 'kitchen', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        window_high: 0.16, window_high_boarded: 0.04, window_high_broken: 0.03, window_blinds: 0.08, window_blinds_broken: 0.03,
        calendar: 0.05, poster: 0.06, vent: 0.08, pipe: 0.06, stain: 0.12, crack: 0.05, outlet: 0.03, light_switch: 0.03,
        turnout_hooks: 0.1, turnout_hooks_empty: 0.03, maltese_cross: 0.05, extinguisher: 0.06, chalkboard_roster: 0.02,
      },
      zones: {
        bay: { chance: 0.3, kinds: { window_blinds: 0, window_blinds_broken: 0, outlet: 0.5, light_switch: 0.5, turnout_hooks: 2, turnout_hooks_empty: 2, maltese_cross: 1.5, extinguisher: 1.5, chalkboard_roster: 0 } },
        bunks: { chance: 0.3, kinds: { window_high: 0.3, pipe: 0.3, window_blinds: 2.5, window_blinds_broken: 2.5, calendar: 1.5, turnout_hooks: 0, turnout_hooks_empty: 0, extinguisher: 0.5, maltese_cross: 1.5 } },
        kitchen: { chance: 0.3, kinds: { window_high: 0.4, window_blinds: 2, window_blinds_broken: 2, calendar: 2, stain: 1.5, turnout_hooks: 0, turnout_hooks_empty: 0, extinguisher: 2, chalkboard_roster: 2 } },
      },
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 3, crack: 3, window_high: 0.5, window_high_boarded: 5, window_high_broken: 5,
        window_blinds: 0.5, window_blinds_broken: 4, poster: 0.5,
        turnout_hooks: 0.3, turnout_hooks_empty: 5, chalkboard_roster: 0.2, extinguisher: 0.5,
      },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    doorTrim: true,
    // Station stores: steel boxes and toolboxes off the apparatus floor, cartons of supplies; no ammo.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 0.7, [ContainerType.CARDBOARD_BOX_PILE]: 0.7,
        [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0.3,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the bay's west
    // end, the closed roll-up apparatus doors along its north run; the kitchen through the pier's gap,
    // the bunk room north of it behind the partition (its doorway beside the pier).
    floorplans: [
      { name: 'station', width: 21, height: 12, exitX: 2,
        piers: [{ x: 12, gap: [8, 9] }],
        partitions: [{ row: 5, from: 'east', to: 16 }],
        zones: { bay: { x: 1, y: 2, w: 11, h: 9 }, bunks: { x: 13, y: 2, w: 7, h: 3 }, kitchen: { x: 13, y: 5, w: 7, h: 6 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 4 }, { decor: 'rollup_door_tall', x: 5 }, { decor: 'rollup_door_tall_east', x: 6 },
          { decor: 'rollup_door_tall_west', x: 8 }, { decor: 'rollup_door_tall', x: 9 }, { decor: 'rollup_door_tall_east', x: 10 },
          { decor: 'chalkboard_roster', zone: 'bay', skin: 'abandoned' }, { decor: 'chalkboard_roster_smudged', zone: 'bay', skin: 'ransacked' },
          { decor: 'turnout_hooks', zone: 'bay', skin: 'abandoned' }, { decor: 'turnout_hooks_empty', zone: 'bay', skin: 'ransacked' },
        ] },
      { name: 'station-wide', width: 23, height: 13, exitX: 2,
        piers: [{ x: 14, gap: [9, 10] }],
        partitions: [{ row: 6, from: 'east', to: 18 }],
        zones: { bay: { x: 1, y: 2, w: 13, h: 10 }, bunks: { x: 15, y: 2, w: 7, h: 4 }, kitchen: { x: 15, y: 6, w: 7, h: 6 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
          { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
          { decor: 'chalkboard_roster', zone: 'bay', skin: 'abandoned' }, { decor: 'chalkboard_roster_smudged', zone: 'bay', skin: 'ransacked' },
          { decor: 'turnout_hooks', zone: 'bay', skin: 'abandoned' }, { decor: 'turnout_hooks_empty', zone: 'bay', skin: 'ransacked' },
        ] },
    ],
  },

  // Concrete ruin interiors (Downtown, war-torn): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it,
  // the `buildings-concrete` sheet's standing blocks lead into one (`interiorKind: 'ruin'`). The same keys as
  // `houseInteriors`; shelled-out concrete rooms — rubble piles, blown wall gaps, burnt husks. `shelled`: shot
  // up and blasted; `burnt`: gutted by fire; `collapsed`: the ceiling came down. The collapsed-floor drop to a
  // basement is skipped (MULTI-LEVEL); the hole is a floor stamp only.
  ruinInteriors: {
    seedSalt: 0x7B1E,
    rooms: [],
    mirrorChance: 0.5,
    skins: { shelled: 0.45, burnt: 0.3, collapsed: 0.25 },
    walls: {
      hall: { 'concrete-shelled': 0.75, concrete: 0.15, cinderblock: 0.1 },
      back: { 'concrete-shelled': 0.7, cinderblock: 0.3 },
    },
    // A burnt-out ruin's walls are soot-blackened (`wallsBySkin`, lib/houses.mjs).
    wallsBySkin: {
      burnt: { hall: { 'concrete-scorched': 0.85, 'concrete-shelled': 0.15 }, back: { 'concrete-scorched': 0.75, cinderblock: 0.25 } },
    },
    floorSet: 'ruin',
    furnitureSet: 'ruin',
    // MULTI-LEVEL: the collapsed floor (the 2x2 `floor_hole` stamp, `onStamp` its south-west cell) drops
    // into the rubble basement, a ladder back up its north wall.
    levels: [{
      link: 'hole', template: 'rubble-basement', chance: 1, name: 'Basement',
      onStamp: { sheet: 'ruin-floor-decals', kind: 'floor_hole', cell: [0, 1] },
    }],
    // A sandbagged window and a shell breach where the shelled ruin's last stand was, the soot plume of the
    // fire that gutted the burnt one, a rubble-choked breach in the collapsed one; days tallied in the back room.
    lore: [
      { decor: 'window_sandbagged', zone: 'hall', skin: 'shelled' }, { decor: 'wall_breach', zone: 'hall', skin: 'shelled' },
      { decor: 'soot_plume', zone: 'hall', skin: 'burnt' }, { decor: 'wall_breach_rubble', zone: 'hall', skin: 'collapsed' },
      { decor: 'tally_marks', zone: 'back' },
    ],
    // Breaches, rebar and blown windows are decor, not openings: the pier's gap is the walkable blown-through wall.
    decor: {
      chance: 0.55,
      kinds: {
        bullet_pocks: 0.2, bullet_pocks_heavy: 0.08, blast_scar: 0.08, wall_breach: 0.07, wall_breach_rubble: 0.05,
        rebar_stub: 0.08, plaster_peel: 0.1, window_blown: 0.1, window_sandbagged: 0.04, window_boarded: 0.05,
        window_dark: 0.03, pipe_snapped: 0.04, soot_plume: 0.03, stain: 0.07, crack: 0.12,
      },
      zones: {
        back: { chance: 0.6, kinds: { wall_breach: 2, wall_breach_rubble: 2.5, window_blown: 0.4, window_sandbagged: 0, window_boarded: 0.3 } },
      },
    },
    skinDecor: {
      shelled: { bullet_pocks: 1.5, bullet_pocks_heavy: 1.5, window_sandbagged: 1.5, soot_plume: 0.3 },
      burnt: { soot_plume: 8, blast_scar: 1.5, stain: 2, plaster_peel: 1.8, bullet_pocks_heavy: 0.5, window_sandbagged: 0.5 },
      collapsed: { wall_breach_rubble: 3, wall_breach: 1.5, rebar_stub: 3, crack: 2.5, window_sandbagged: 0.3 },
    },
    weathered: { shelled: 0.5, burnt: 0.55, collapsed: 0.6 },
    // Every doorway's jambs — the way in, the blown-through pier's ends — broken back to ragged concrete and rebar.
    doorTrim: { front: 'breach_trim', partition: 'breach_trim', pier: 'breach_trim' },
    weatheredFloor: { shelled: 0.4, burnt: 0.4, collapsed: 0.5 },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 0.6, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0.6,
        [ContainerType.METAL_BARREL]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
      },
    },
    floorplans: [
      { name: 'shell', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
        zones: { hall: { x: 1, y: 1, w: 7, h: 5 } } },
      { name: 'shell-wide', width: 11, height: 8, exitX: 5, piers: [], partitions: [],
        zones: { hall: { x: 1, y: 1, w: 9, h: 6 } } },
      // Two rooms, the wall between them blown through (the pier's gap).
      { name: 'gutted', width: 13, height: 9, exitX: 4,
        piers: [{ x: 8, gap: [3, 5] }], partitions: [],
        zones: { hall: { x: 1, y: 1, w: 7, h: 7 }, back: { x: 9, y: 1, w: 3, h: 7 } } },
    ],
  },

  // Warehouse interiors (Industrial / Junkyard): a house kind no chunk rolls — the `buildings-warehouses`
  // sheet's person / office door leads into one (`interiorKind: 'warehouse'`). The same keys as
  // `houseInteriors`, plus `northDepth` 1 (every wall 2-high: reads tall, capped at 2). A FLAT-suite: the
  // big open `floor` by the door (closed roll-up dock doors on its north run, shelving-rack aisles laid by
  // the furniture pass's `at: 'aisle'`), the `dock` staging strip east through the pier's gap, the small
  // `office` box north of it behind the partition doorway. The catwalk ring is MULTI-LEVEL: skipped.
  warehouseInteriors: {
    seedSalt: 0xA4E1,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      floor: { corrugated: 0.7, cinderblock: 0.3 },
      dock: { corrugated: 0.6, cinderblock: 0.4 },
      office: { 'cinderblock-painted': 0.5, 'stud-plywood': 0.3, 'drywall-commercial': 0.2 },
    },
    floorSet: 'warehouse',
    furnitureSet: 'warehouse',
    // A FORKLIFT TRAFFIC sign on the dock's partition; the stenciled dock number and the SAFETY FIRST placard
    // (torn when ransacked) on the floor after the roll-up door pins (its floorplan's `lore`).
    lore: [{ decor: 'forklift_sign', zone: 'dock', wall: 'partition' }],
    // The clerestory strip runs along the floor's north wall (`runs`: a rolled pane carries on into the next
    // cell), never on the office or the dock's partition.
    decor: {
      chance: 0.3,
      kinds: {
        window_clerestory: 0.22, window_clerestory_broken: 0.04, window_high: 0.06, window_high_boarded: 0.03, window_high_broken: 0.02,
        vent: 0.08, pipe: 0.08, stain: 0.14, crack: 0.06, oil_sign: 0.03, calendar: 0.03, window_blinds: 0.04, forklift_sign: 0.02,
      },
      zones: {
        floor: { chance: 0.45, kinds: { window_clerestory: 3, window_clerestory_broken: 3, window_high: 0.3, calendar: 0 } },
        office: { chance: 0.4, kinds: { window_clerestory: 0, window_clerestory_broken: 0, window_high: 0.6, pipe: 0.3, window_blinds: 4, calendar: 4, oil_sign: 0, forklift_sign: 0 } },
        dock: { kinds: { window_clerestory: 0, window_clerestory_broken: 0, window_high: 0, window_high_boarded: 0, window_high_broken: 0, forklift_sign: 3, calendar: 0 } },
      },
      runs: [{ kinds: ['window_clerestory', 'window_clerestory_broken'], extend: 0.8 }],
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 3, crack: 3, window_clerestory: 0.4, window_clerestory_broken: 6, window_high: 0.5, window_high_boarded: 5,
        window_high_broken: 5, window_blinds: 0.5,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    doorTrim: true,
    // Warehouse stock: cartons, crates and steel boxes along the walls; a few drums, no ammo.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.METAL_CRATE]: 0.5,
        [ContainerType.METAL_BOX]: 0.6, [ContainerType.SUPPLY_CRATE_STACK]: 0.3, [ContainerType.METAL_BARREL]: 0.3,
        [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the floor's west
    // end, closed roll-up dock doors along its north run; the dock strip through the pier's gap, the office
    // north of it behind the partition (its doorway beside the pier).
    floorplans: [
      { name: 'warehouse', width: 22, height: 15, exitX: 2,
        piers: [{ x: 16, gap: [10, 11] }],
        partitions: [{ row: 6, from: 'east', to: 18 }],
        zones: { floor: { x: 1, y: 2, w: 15, h: 12 }, office: { x: 17, y: 2, w: 4, h: 4 }, dock: { x: 17, y: 6, w: 4, h: 8 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
          { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
          { decor: 'dock_number', x: 4 },
          { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
        ] },
      { name: 'warehouse-wide', width: 24, height: 16, exitX: 2,
        piers: [{ x: 17, gap: [11, 12] }],
        partitions: [{ row: 7, from: 'east', to: 19 }],
        zones: { floor: { x: 1, y: 2, w: 16, h: 13 }, office: { x: 18, y: 2, w: 5, h: 5 }, dock: { x: 18, y: 7, w: 5, h: 8 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
          { decor: 'rollup_door_tall_west', x: 11 }, { decor: 'rollup_door_tall', x: 12 }, { decor: 'rollup_door_tall_east', x: 13 },
          { decor: 'dock_number', x: 4 },
          { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
        ] },
    ],
  },

  // The factory floor behind the blue warehouse's door (`buildings-warehouses` `interiorKinds`): a big
  // machinery floor, a control room box and a locker room (FLAT-suite); stairs up to the raised control room (`levels`).
  factoryInteriors: {
    seedSalt: 0xFAC7,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      floor: { corrugated: 0.6, concrete: 0.2, cinderblock: 0.2 },
      control: { 'cinderblock-painted': 0.5, 'drywall-commercial': 0.3, steel: 0.2 },
      lockers: { 'cinderblock-painted': 0.5, cinderblock: 0.3, clinical: 0.2 },
    },
    floorSet: 'factory',
    furnitureSet: 'factory',
    // MULTI-LEVEL: concrete stairs up the floor's north wall (else the ground-floor control room's) to the
    // raised control room overlooking the floor, its stair well back down.
    levels: [{
      link: 'stairs-up', kind: 'control-room', zone: ['floor', 'control'], chance: 0.8, name: 'Control Room',
      backZone: 'overlook', style: 'concrete', inheritSkin: true,
    }],
    // The punch clock on the locker room's partition run (stripped to one card when ransacked) and the shift /
    // quota board in the control room; the E-STOP box, the breaker panel and the SAFETY FIRST placard go on the
    // floor after the roll-up door pins (its floorplan's `lore`).
    lore: [
      { decor: 'punch_clock', zone: 'lockers', wall: 'partition', skin: 'abandoned' },
      { decor: 'punch_clock_empty', zone: 'lockers', wall: 'partition', skin: 'ransacked' },
      { decor: 'shift_board', zone: 'control', skin: 'abandoned' },
      { decor: 'shift_board_torn', zone: 'control', skin: 'ransacked' },
    ],
    // The floor's north wall carries the clerestory strip and the pipe gallery (`runs`; a middle may take a
    // valve, or weep when ransacked) between exhaust fans, ducts and gauges; hard hat hooks in the lockers.
    decor: {
      chance: 0.3,
      kinds: {
        window_clerestory: 0.2, window_clerestory_broken: 0.04, pipe_run: 0.16, pressure_gauges: 0.05, high_voltage_sign: 0.03,
        exhaust_fan: 0.06, ventilation_duct: 0.05, hearing_protection_sign: 0.03, forklift_sign: 0.02,
        hard_hat_hooks: 0.02, hard_hat_hooks_empty: 0.004, window_high: 0.05, window_high_boarded: 0.03, window_high_broken: 0.02,
        vent: 0.08, pipe: 0.06, stain: 0.12, crack: 0.06,
      },
      zones: {
        floor: { chance: 0.5, kinds: { window_clerestory: 3, window_clerestory_broken: 3, pipe_run: 2, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, window_high: 0.3 } },
        control: {
          chance: 0.4,
          kinds: { window_clerestory: 0, window_clerestory_broken: 0, pipe_run: 0, exhaust_fan: 0, forklift_sign: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, hearing_protection_sign: 0, pressure_gauges: 3, high_voltage_sign: 0 },
        },
        lockers: {
          chance: 0.6,
          kinds: { window_clerestory: 0, window_clerestory_broken: 0, pipe_run: 0, exhaust_fan: 0, pressure_gauges: 0, high_voltage_sign: 0, forklift_sign: 0, hard_hat_hooks: 40, hard_hat_hooks_empty: 40, hearing_protection_sign: 2 },
        },
      },
      runs: [
        { kinds: ['window_clerestory', 'window_clerestory_broken'], extend: 0.8 },
        { kinds: ['pipe_run'], extend: 0.85, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
          inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } },
      ],
    },
    skinDecor: {
      abandoned: {},
      ransacked: {
        stain: 3, crack: 3, window_clerestory: 0.4, window_clerestory_broken: 6, window_high: 0.5, window_high_boarded: 5, window_high_broken: 5,
        pipe_run_leaking: 6, hard_hat_hooks: 0.3, hard_hat_hooks_empty: 15,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    doorTrim: true,
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 0.8, [ContainerType.METAL_CRATE]: 0.5, [ContainerType.METAL_BARREL]: 0.5,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.4, [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0,
      },
    },
    // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the floor's west
    // end, closed roll-up doors on its north run; `factory`: the locker room through the pier's gap, the control
    // room north of it behind the partition; `factory-wide`: the control room through the pier's gap (it
    // looks out over the floor), the locker room south of it behind the partition.
    floorplans: [
      { name: 'factory', width: 22, height: 16, exitX: 2,
        piers: [{ x: 16, gap: [11, 12] }],
        partitions: [{ row: 7, from: 'east', to: 18 }],
        zones: { floor: { x: 1, y: 2, w: 15, h: 13 }, control: { x: 17, y: 2, w: 4, h: 5 }, lockers: { x: 17, y: 7, w: 4, h: 8 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 6 }, { decor: 'rollup_door_tall', x: 7 }, { decor: 'rollup_door_tall_east', x: 8 },
          { decor: 'emergency_stop', zone: 'floor' },
          { decor: 'breaker_panel', zone: 'floor', skin: 'abandoned' }, { decor: 'breaker_panel_open', zone: 'floor', skin: 'ransacked' },
          { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
        ] },
      { name: 'factory-wide', width: 26, height: 17, exitX: 2,
        piers: [{ x: 19, gap: [4, 5] }],
        partitions: [{ row: 8, from: 'east', to: 21 }],
        zones: { floor: { x: 1, y: 2, w: 18, h: 14 }, control: { x: 20, y: 2, w: 5, h: 6 }, lockers: { x: 20, y: 8, w: 5, h: 8 } },
        lore: [
          { decor: 'rollup_door_tall_west', x: 7 }, { decor: 'rollup_door_tall', x: 8 }, { decor: 'rollup_door_tall_east', x: 9 },
          { decor: 'rollup_door_tall_west', x: 13 }, { decor: 'rollup_door_tall', x: 14 }, { decor: 'rollup_door_tall_east', x: 15 },
          { decor: 'emergency_stop', zone: 'floor' },
          { decor: 'breaker_panel', zone: 'floor', skin: 'abandoned' }, { decor: 'breaker_panel_open', zone: 'floor', skin: 'ransacked' },
          { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
        ] },
    ],
  },

  // Power plant interiors (Industrial; the ZombieDoctor machine tie-in — worker zombies keep the sludge flowing):
  // a house kind no building rolls yet (no outdoor power plant sheet). FLAT-suite: the big turbine `hall` with an
  // open radioactive-sludge `trough` (a `liquid` floor-set zone) crossed by a grate `catwalk`, the `control` room
  // box and the `workshop` (worker stations); steel stairs down the hall floor to the pipe galleries
  // (`networks['power-plant-galleries']`, `levels`).
  powerPlantInteriors: {
    seedSalt: 0x9E7A,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: {
      hall: { 'bunker-steel': 0.55, 'bunker-concrete': 0.3, concrete: 0.15 },
      control: { steel: 0.4, 'cinderblock-painted': 0.4, 'bunker-concrete': 0.2 },
      workshop: { cinderblock: 0.4, concrete: 0.3, 'bunker-steel': 0.3 },
      trough: { 'bunker-steel': 1 },
      catwalk: { 'bunker-steel': 1 },
    },
    floorSet: 'power-plant',
    furnitureSet: 'power-plant',
    levels: [{ link: 'stairs-down', network: 'power-plant-galleries', zone: 'hall', name: 'Pipe Galleries', style: 'steel', inheritSkin: true }],
    // The annunciator panel and the area radiation monitor on the control room's run, the punch clock on the
    // workshop's partition (damaged twins when ransacked); the hall's pins go after its blast door (floorplan `lore`).
    lore: [
      { decor: 'control_annunciator', zone: 'control', skin: 'abandoned' },
      { decor: 'control_annunciator_dead', zone: 'control', skin: 'ransacked' },
      { decor: 'radiation_monitor', zone: 'control' },
      { decor: 'punch_clock', zone: 'workshop', wall: 'partition', skin: 'abandoned' },
      { decor: 'punch_clock_empty', zone: 'workshop', wall: 'partition', skin: 'ransacked' },
    ],
    // The hall's north wall carries the glowing sludge main (`runs`; a middle may take a valve, or weep sludge when
    // ransacked) and the service pipe between seeps, level gauges, valve wheels and the chained catwalk ladder; the
    // control room more annunciators, the workshop hard hat hooks and shift boards.
    decor: {
      chance: 0.35,
      kinds: {
        pipe_run_sludge: 0.2, pipe_run: 0.06, sludge_seep: 0.05, sludge_level_gauge: 0.04, sludge_level_gauge_cracked: 0.01,
        radiation_sign: 0.03, radiation_sign_faded: 0.01, radiation_monitor: 0.02, catwalk_ladder: 0.025,
        control_annunciator: 0.02, control_annunciator_dead: 0.005, valve_wheel: 0.04, pressure_gauges: 0.04, high_voltage_sign: 0.03,
        breaker_panel: 0.02, exhaust_fan: 0.04, hard_hat_hooks: 0.02, hard_hat_hooks_empty: 0.005, shift_board: 0.01,
        vent: 0.08, pipe: 0.04, stain: 0.1, crack: 0.06,
      },
      zones: {
        hall: { chance: 0.55, kinds: { pipe_run_sludge: 3, sludge_seep: 2, control_annunciator: 0, control_annunciator_dead: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, shift_board: 0 } },
        control: {
          chance: 0.5,
          kinds: {
            pipe_run_sludge: 0, pipe_run: 0, sludge_seep: 0, catwalk_ladder: 0, valve_wheel: 0, exhaust_fan: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0,
            control_annunciator: 30, control_annunciator_dead: 30, radiation_monitor: 4, pressure_gauges: 2, sludge_level_gauge: 1.5,
          },
        },
        workshop: {
          chance: 0.45,
          kinds: {
            pipe_run_sludge: 0.3, sludge_seep: 0.5, catwalk_ladder: 0, control_annunciator: 0, control_annunciator_dead: 0, sludge_level_gauge: 0,
            sludge_level_gauge_cracked: 0, hard_hat_hooks: 20, hard_hat_hooks_empty: 20, shift_board: 6,
          },
        },
      },
      runs: [
        { kinds: ['pipe_run_sludge'], extend: 0.85, west: 'pipe_run_sludge_west', east: 'pipe_run_sludge_east', single: 'pipe_run_sludge_single',
          inner: { chance: 0.45, kinds: { pipe_run_sludge_valve: 1, pipe_run_sludge_leaking: 0.5 } } },
        { kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
          inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } },
      ],
    },
    skinDecor: {
      abandoned: { control_annunciator_dead: 0.4, sludge_level_gauge_cracked: 0.5, radiation_sign_faded: 0.5 },
      ransacked: {
        stain: 3, crack: 3, pipe_run_sludge_leaking: 6, pipe_run_leaking: 6, sludge_seep: 2, sludge_level_gauge: 0.4, sludge_level_gauge_cracked: 8,
        radiation_sign: 0.4, radiation_sign_faded: 6, control_annunciator: 0.3, control_annunciator_dead: 6, hard_hat_hooks: 0.3, hard_hat_hooks_empty: 15,
      },
    },
    weathered: { abandoned: 0.35, ransacked: 0.5 },
    weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
    doorTrim: true,
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 0.8, [ContainerType.METAL_BARREL]: 0.6, [ContainerType.METAL_TALL_CABINET]: 0.4,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0,
      },
    },
    // Rows 0-1 the tall north wall, zones from row 2. The person door at the hall's west end. `turbine-hall`: a N-S
    // trough down the hall crossed mid-way by the catwalk, the workshop east through the pier's gap, the control
    // room north of it behind the partition; `turbine-hall-wide`: an E-W trough with a 2-wide catwalk, the control
    // room through the pier's gap (it opens onto the hall), the workshop south of it behind the partition.
    floorplans: [
      { name: 'turbine-hall', width: 24, height: 17, exitX: 2,
        piers: [{ x: 17, gap: [11, 12] }],
        partitions: [{ row: 7, from: 'east', to: 19 }],
        zones: {
          hall: { x: 1, y: 2, w: 16, h: 14 }, control: { x: 18, y: 2, w: 5, h: 5 }, workshop: { x: 18, y: 7, w: 5, h: 9 },
          trough: { x: 8, y: 5, w: 2, h: 9 }, catwalk: { x: 8, y: 9, w: 2, h: 1 },
        },
        lore: [
          { decor: 'blast_door_west', x: 12, skin: 'abandoned' }, { decor: 'blast_door', x: 13, skin: 'abandoned' }, { decor: 'blast_door_east', x: 14, skin: 'abandoned' },
          { decor: 'blast_door_dented_west', x: 12, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 13, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 14, skin: 'ransacked' },
          { decor: 'radiation_sign', zone: 'hall', skin: 'abandoned' }, { decor: 'radiation_sign_faded', zone: 'hall', skin: 'ransacked' },
          { decor: 'sludge_level_gauge', zone: 'hall', skin: 'abandoned' }, { decor: 'sludge_level_gauge_cracked', zone: 'hall', skin: 'ransacked' },
        ] },
      { name: 'turbine-hall-wide', width: 28, height: 18, exitX: 2,
        piers: [{ x: 21, gap: [4, 5] }],
        partitions: [{ row: 8, from: 'east', to: 23 }],
        zones: {
          hall: { x: 1, y: 2, w: 20, h: 15 }, control: { x: 22, y: 2, w: 5, h: 6 }, workshop: { x: 22, y: 8, w: 5, h: 9 },
          trough: { x: 4, y: 10, w: 14, h: 2 }, catwalk: { x: 10, y: 10, w: 2, h: 2 },
        },
        lore: [
          { decor: 'blast_door_west', x: 15, skin: 'abandoned' }, { decor: 'blast_door', x: 16, skin: 'abandoned' }, { decor: 'blast_door_east', x: 17, skin: 'abandoned' },
          { decor: 'blast_door_dented_west', x: 15, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 16, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 17, skin: 'ransacked' },
          { decor: 'radiation_sign', zone: 'hall', skin: 'abandoned' }, { decor: 'radiation_sign_faded', zone: 'hall', skin: 'ransacked' },
          { decor: 'sludge_level_gauge', zone: 'hall', skin: 'abandoned' }, { decor: 'sludge_level_gauge_cracked', zone: 'hall', skin: 'ransacked' },
        ] },
    ],
  },

  // Raised factory control room (`factoryInteriors.levels`): a house kind no building rolls — the factory
  // floor's stairs lead up to it. One FLAT-single `overlook`, its north run a strip of interior windows
  // looking down onto the floor (`observation_window`, joined by `decor.runs`), the control consoles under
  // them, desks and cabinets behind. Leaves down its stair well (`backZone`): no front door, no door trim.
  controlRoomInteriors: {
    seedSalt: 0xC0A7,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: { overlook: { 'cinderblock-painted': 0.5, 'drywall-commercial': 0.3, steel: 0.2 } },
    floorSet: 'control-room',
    furnitureSet: 'control-room',
    lore: [
      { decor: 'observation_window', zone: 'overlook', skin: 'abandoned' },
      { decor: 'observation_window_broken', zone: 'overlook', skin: 'ransacked' },
      { decor: 'shift_board', zone: 'overlook', skin: 'abandoned' },
      { decor: 'shift_board_torn', zone: 'overlook', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.6,
      kinds: {
        observation_window: 1, observation_window_broken: 0.15, emergency_stop: 0.06, wall_clock: 0.05,
        pressure_gauges: 0.06, breaker_panel: 0.04, stain: 0.08, crack: 0.05,
      },
      runs: [{ kinds: ['observation_window', 'observation_window_broken'], extend: 0.9 }],
    },
    skinDecor: {
      abandoned: { observation_window_broken: 0.3 },
      ransacked: { observation_window: 0.4, observation_window_broken: 6, stain: 3, crack: 3, breaker_panel: 0.5 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_TALL_CABINET]: 0.4,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0.2,
      },
    },
    // Rows 0-1 the tall north wall (the window strip), the overlook from row 2. `exitX` only steers the lore pins.
    floorplans: [
      { name: 'overlook', width: 11, height: 7, exitX: 5, piers: [], partitions: [],
        zones: { overlook: { x: 1, y: 2, w: 9, h: 4 } } },
      { name: 'overlook-wide', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
        zones: { overlook: { x: 1, y: 2, w: 11, h: 5 } } },
    ],
  },

  // Fire station upstairs dorm (`fireStationInteriors.levels`): a house kind no building rolls — the
  // station's stairs lead up to it. One FLAT-single `dorm`: bunks along the north wall with footlockers,
  // gear lockers, the captain's desk, and the fireman's pole dropping through its railed floor hole (a prop:
  // the way down is the stair well, `backZone`). The alarm bell on the wall. No front door, no door trim.
  fireDormInteriors: {
    seedSalt: 0xF13D,
    rooms: [],
    northDepth: 1,
    mirrorChance: 0.5,
    skins: { abandoned: 0.55, ransacked: 0.45 },
    walls: { dorm: { 'cinderblock-painted': 0.6, 'drywall-painted': 0.4 } },
    floorSet: 'fire-dorm',
    furnitureSet: 'fire-dorm',
    lore: [
      { decor: 'alarm_bell', zone: 'dorm' },
      { decor: 'chalkboard_roster', zone: 'dorm', skin: 'abandoned' },
      { decor: 'chalkboard_roster_smudged', zone: 'dorm', skin: 'ransacked' },
    ],
    decor: {
      chance: 0.3,
      kinds: {
        maltese_cross: 0.12, extinguisher: 0.1, window_blinds: 0.2, window_blinds_broken: 0.04, photo_frame: 0.08,
        corkboard: 0.08, stain: 0.12, crack: 0.06,
      },
    },
    skinDecor: {
      abandoned: { window_blinds_broken: 0 },
      ransacked: { window_blinds: 0.4, window_blinds_broken: 5, corkboard: 0.3, photo_frame: 0.4, stain: 3, crack: 3 },
    },
    weathered: { abandoned: 0.3, ransacked: 0.45 },
    weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_TALL_CABINET]: 0.6, [ContainerType.METAL_BOX]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    floorplans: [
      { name: 'dorm', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
        zones: { dorm: { x: 1, y: 2, w: 11, h: 5 } } },
      { name: 'dorm-long', width: 15, height: 8, exitX: 7, piers: [], partitions: [],
        zones: { dorm: { x: 1, y: 2, w: 13, h: 5 } } },
    ],
  },

  // Indoor FURNITURE SETS (`placeZoneFurniture`, lib/furniture.mjs): named, so every interior whose
  // layout names zones can share one — `house` is THE shared house furniture set (two-story house,
  // farmhouse, motel, trailer reuse it), drawn from tools/object-tile-generator's `house-furniture`
  // sheet. Per zone, `pieces` in placement order:
  //   object    the sheet object, or weights of several
  //   skins     per skin: the object (or weights) that replaces it — the ransacked skin's overturned set
  //   chance    a number, or per skin with a `default`
  //   at        `wall` | `side` | `open` | `aisle` | `water` | `south` | { beside: id } | { front: id, gap }, or a list tried in order
  //   southFirst  scan the zone's rows south to north (a car parked clear of the door)
  //   scatter   try the spots in random order (a factory's machines spread over the floor)
  //   doorColumn  `off`: never on the front door's column (the church aisle); `on`: centred on it (the altar)
  //   id        names a placed piece for a later one's `beside` / `front`
  //   sheet     the object's sheet when not the set's `sheet` (the trailer's reused house sink and stove)
  //   clearDoorways  `false`: may stand round the passages a set's `clearDoorways` keeps clear (the lab's stairwell)
  // Furniture is props, not containers: loot stays with the wall containers (`placeRoomContainers`).
  furnitureSets: {
    // The power plant (`CONFIG.powerPlantInteriors`): hall — the turbine-generators and sludge vats free-standing off the
    // door's column, spread over the floor (`scatter`; the trough and its catwalk are their own zones, kept clear), pump
    // machinery, a generator, switchgear, valve stations, gauge panels and sludge manifolds along the walls, radioactive
    // barrels, feeders and drums by the walls. control: the reactor console bank on the north wall with a chair at it, the
    // factory console, a CRT desk, filing cabinets, a chem-suit stand. workshop: the worker zombies' sludge workstations,
    // lockers, parts bins, a feeder and a suit stand. Ransacked swaps in the broken twins.
    'power-plant': {
      seedSalt: 0x9E7D,
      sheet: 'power-plant-props',
      zones: {
        hall: [
          ...[0.95, 0.6].map((chance) => ({
            object: 'turbine-horizontal', at: 'open', doorColumn: 'off', scatter: true, chance,
            skins: { abandoned: { 'turbine-horizontal': 0.75, 'turbine-wrecked-horizontal': 0.25 }, ransacked: { 'turbine-wrecked-horizontal': 0.7, 'turbine-horizontal': 0.3 } },
          })),
          ...[0.85, 0.5].map((chance) => ({
            object: 'sludge-vat', at: 'open', doorColumn: 'off', scatter: true, chance,
            skins: { abandoned: { 'sludge-vat': 0.75, 'sludge-vat-cracked': 0.25 }, ransacked: { 'sludge-vat-cracked': 0.7, 'sludge-vat': 0.3 } },
          })),
          {
            object: 'pump-machinery', sheet: 'utility-props', at: ['wall', 'open'], doorColumn: 'off', chance: 0.5,
            skins: { abandoned: { 'pump-machinery': 0.7, 'pump-machinery-wrecked': 0.3 }, ransacked: { 'pump-machinery-wrecked': 0.7, 'pump-machinery': 0.3 } },
          },
          {
            object: 'generator-broken', sheet: 'utility-props', at: ['south', 'side'], doorColumn: 'off', chance: 0.35,
            skins: { abandoned: { 'generator-broken': 0.7, 'generator-running': 0.3 } },
          },
          {
            object: 'switchgear-cabinet', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.6,
            skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
          },
          ...[0.65, 0.35].map((chance) => ({
            object: 'sludge-manifold-horizontal', at: ['wall', 'south'], chance,
            skins: { abandoned: { 'sludge-manifold-horizontal': 0.75, 'sludge-manifold-leaking-horizontal': 0.25 }, ransacked: { 'sludge-manifold-leaking-horizontal': 0.7, 'sludge-manifold-horizontal': 0.3 } },
          })),
          ...[0.7, 0.4].map((chance) => ({
            object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } },
          })),
          { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
          { object: 'pipe-run-sludge-vertical', sheet: 'industrial-props', at: 'side', chance: 0.4 },
          { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
          { object: 'radioactive-barrels-horizontal', at: ['south', 'wall'], chance: 0.55 },
          ...[0.75, 0.6, 0.4].map((chance) => ({
            object: { 'radioactive-barrel': 0.6, 'radioactive-barrel-leaking': 0.4 }, at: ['side', 'south', 'wall'], chance,
            skins: { ransacked: { 'radioactive-barrel-toppled': 0.45, 'radioactive-barrel-leaking': 0.35, 'radioactive-barrel': 0.2 } },
          })),
          { object: { 'oil-drum-rusty': 2, 'oil-drum-rusty-cluster-3-variation-1': 1 }, sheet: 'industrial-props', at: ['side', 'south'], chance: 0.4 },
          { object: 'crate-stack-wooden', sheet: 'warehouse-props', at: ['side', 'south'], chance: 0.25 },
        ],
        control: [
          {
            id: 'console', object: 'reactor-console-horizontal', at: ['wall', 'south'],
            skins: { abandoned: { 'reactor-console-horizontal': 0.8, 'reactor-console-smashed-horizontal': 0.2 }, ransacked: { 'reactor-console-smashed-horizontal': 0.75, 'reactor-console-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85,
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            object: 'control-console-horizontal', sheet: 'factory-props', at: ['wall', 'south'], chance: 0.45,
            skins: { abandoned: { 'control-console-horizontal': 0.8, 'control-console-smashed-horizontal': 0.2 }, ransacked: { 'control-console-smashed-horizontal': 0.75, 'control-console-horizontal': 0.25 } },
          },
          {
            id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['wall', 'south', 'open'], chance: 0.55,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.6,
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          ...[0.65, 0.3].map((chance) => ({
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          })),
          { object: 'chem-suit-stand', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'chem-suit-stand-stripped': 0.75, 'chem-suit-stand': 0.25 } } },
        ],
        workshop: [
          ...[1, 0.85, 0.5].map((chance) => ({
            object: 'sludge-workstation-horizontal', at: ['wall', 'open'], chance,
            skins: { abandoned: { 'sludge-workstation-horizontal': 0.65, 'sludge-workstation-abandoned-horizontal': 0.35 }, ransacked: { 'sludge-workstation-abandoned-horizontal': 0.75, 'sludge-workstation-horizontal': 0.25 } },
          })),
          {
            object: 'wall-locker-bank', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.7,
            skins: { abandoned: { 'wall-locker-bank': 0.8, 'wall-locker-bank-open': 0.2 }, ransacked: { 'wall-locker-bank-open': 0.75, 'wall-locker-bank': 0.25 } },
          },
          ...[0.7, 0.4].map((chance) => ({
            object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance,
            skins: { abandoned: { 'wall-locker': 0.8, 'wall-locker-open': 0.2 }, ransacked: { 'wall-locker-open': 0.75, 'wall-locker': 0.25 } },
          })),
          { object: 'chem-suit-stand', at: ['side', 'south'], chance: 0.6, skins: { ransacked: { 'chem-suit-stand-stripped': 0.75, 'chem-suit-stand': 0.25 } } },
          ...[0.7, 0.4].map((chance) => ({
            object: 'parts-bin', sheet: 'factory-props', at: ['side', 'south', 'open'], chance,
            skins: { abandoned: { 'parts-bin': 0.8, 'parts-bin-spilled': 0.2 }, ransacked: { 'parts-bin-spilled': 0.7, 'parts-bin': 0.3 } },
          })),
          { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
          { object: 'radioactive-barrel', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'radioactive-barrel-toppled': 0.6, 'radioactive-barrel': 0.4 } } },
        ],
      },
    },
    // The power plant's pipe galleries (`networks['power-plant-galleries']`): nothing in the tunnels (1-wide ledges either
    // side of the sludge channel). junction: valve stations, gauge panels, sludge manifolds, a vat, barrels, a feeder;
    // alcove: radioactive barrel stores, spare-parts crates, a worker's station, a suit stand.
    'power-plant-galleries': {
      seedSalt: 0x9E7E,
      sheet: 'power-plant-props',
      zones: {
        junction: [
          { object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
          { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.45, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
          {
            object: 'sludge-manifold-horizontal', at: ['wall', 'south'], chance: 0.5,
            skins: { abandoned: { 'sludge-manifold-horizontal': 0.7, 'sludge-manifold-leaking-horizontal': 0.3 }, ransacked: { 'sludge-manifold-leaking-horizontal': 0.7, 'sludge-manifold-horizontal': 0.3 } },
          },
          {
            object: 'sludge-vat', at: ['open', 'wall', 'south'], chance: 0.3,
            skins: { abandoned: { 'sludge-vat': 0.6, 'sludge-vat-cracked': 0.4 }, ransacked: { 'sludge-vat-cracked': 0.75, 'sludge-vat': 0.25 } },
          },
          ...[0.55, 0.3].map((chance) => ({
            object: { 'radioactive-barrel': 0.5, 'radioactive-barrel-leaking': 0.5 }, at: ['side', 'south', 'wall'], chance,
            skins: { ransacked: { 'radioactive-barrel-toppled': 0.45, 'radioactive-barrel-leaking': 0.4, 'radioactive-barrel': 0.15 } },
          })),
          { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.25, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
        ],
        alcove: [
          { object: { 'radioactive-barrels-horizontal': 1, 'radioactive-barrel-leaking': 0.6 }, at: ['wall', 'side', 'south'], chance: 0.6 },
          { object: 'spare-parts-crate', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance: 0.45, skins: { ransacked: 'spare-parts-crate-rifled' } },
          {
            object: 'sludge-workstation-horizontal', at: ['wall', 'south'], chance: 0.3,
            skins: { abandoned: { 'sludge-workstation-abandoned-horizontal': 0.6, 'sludge-workstation-horizontal': 0.4 }, ransacked: 'sludge-workstation-abandoned-horizontal' },
          },
          { object: 'chem-suit-stand', at: ['side', 'wall'], chance: 0.2, skins: { ransacked: 'chem-suit-stand-stripped' } },
          { object: { 'radioactive-barrel': 0.5, 'radioactive-barrel-toppled': 0.5 }, at: ['wall', 'side', 'south'], chance: 0.35 },
        ],
      },
    },
    // The blast-door vestibule (`CONFIG.vestibuleInteriors`), from the `vestibule-props` sheet: the hazmat-suit rack
    // (hooks empty: the chem suits are gone) and a chem-suit locker on the north wall, the decon shower gantry on the south
    // wall, free-standing decon showers, a suit-up bench, decon drums, the blast-door control console, an evac crate. The
    // stairs' arrival, the sealed door's sill row (its Level 1 column) and the drain stamp are passages (kept clear).
    // Abandoned orderly, ransacked broken / toppled / pried open / leaking, lockdown intact with the console lit red.
    'blast-vestibule': {
      seedSalt: 0xB1A7,
      sheet: 'vestibule-props',
      clearDoorways: true,
      zones: {
        airlock: [
          {
            object: 'hazmat-rack-horizontal', at: ['wall', 'south'], chance: { default: 0.85, lockdown: 0.95 },
            skins: {
              abandoned: { 'hazmat-rack-horizontal': 0.8, 'hazmat-rack-torn-horizontal': 0.2 },
              ransacked: { 'hazmat-rack-toppled-horizontal': 0.45, 'hazmat-rack-torn-horizontal': 0.35, 'hazmat-rack-horizontal': 0.2 },
            },
          },
          {
            object: 'decon-gantry-horizontal', at: 'south', chance: { default: 0.5, lockdown: 0.65 },
            skins: {
              abandoned: { 'decon-gantry-horizontal': 0.75, 'decon-gantry-broken-horizontal': 0.25 },
              ransacked: { 'decon-gantry-broken-horizontal': 0.75, 'decon-gantry-horizontal': 0.25 },
            },
          },
          {
            object: 'decon-shower', at: ['side', 'wall'], chance: 0.7,
            skins: { abandoned: { 'decon-shower': 0.75, 'decon-shower-broken': 0.25 }, ransacked: { 'decon-shower-broken': 0.7, 'decon-shower': 0.3 } },
          },
          {
            object: 'suit-locker', at: ['side', 'wall'], chance: 0.45,
            skins: { abandoned: { 'suit-locker': 0.7, 'suit-locker-open': 0.3 }, ransacked: { 'suit-locker-open': 0.8, 'suit-locker': 0.2 } },
          },
          {
            object: 'door-console', at: ['side', 'wall'], chance: { default: 0.45, lockdown: 0.7 },
            skins: { ransacked: { 'door-console-smashed': 0.7, 'door-console': 0.3 }, lockdown: 'door-console-lockdown' },
          },
          {
            object: 'decon-bench-horizontal', at: ['wall', 'south'], chance: 0.3,
            skins: { ransacked: { 'decon-bench-overturned-horizontal': 0.7, 'decon-bench-horizontal': 0.3 } },
          },
          {
            object: 'chem-drums', at: 'side', chance: { default: 0.4, lockdown: 0.55 },
            skins: { abandoned: { 'chem-drums': 0.8, 'chem-drums-leaking': 0.2 }, ransacked: { 'chem-drums-leaking': 0.7, 'chem-drums': 0.3 } },
          },
          { object: 'evac-crate', sheet: 'lab-entrance-props', at: 'side', chance: 0.2, skins: { ransacked: 'evac-crate-pried' } },
        ],
      },
    },
    // The lab surface-entrance building (`CONFIG.labEntranceInteriors`), from the `lab-entrance-props` sheet. Lobby: the
    // evacuees' leftovers — luggage piles, suitcases, duffels, a steamer trunk, evacuation crates along the walls, queue
    // stanchions out on the floor. Checkpoint: the security desk on the north wall (the guard's chair at its foot), the
    // CCTV monitor bank beside it, a line of turnstiles and a keycard reader post south of the desk, an equipment rack,
    // a CRT stand and a filing cabinet. Vault: a reader post, a crate or a suitcase (the blast door's sill, the
    // freight-lift deck and the stair well down to the vestibule kept clear). Abandoned orderly,
    // ransacked rifled / smashed / knocked over, lockdown intact with the monitors and reader still lit.
    'lab-entrance': {
      seedSalt: 0x1AB3,
      sheet: 'lab-entrance-props',
      clearDoorways: true,
      zones: {
        lobby: [
          {
            object: 'luggage-pile-horizontal', at: ['wall', 'south', 'side'], doorColumn: 'off', chance: { default: 0.8, lockdown: 0.6 },
            skins: { ransacked: { 'luggage-pile-rifled-horizontal': 0.85, 'luggage-pile-horizontal': 0.15 } },
          },
          {
            object: 'evac-crates-horizontal', at: ['south', 'wall'], doorColumn: 'off', chance: { default: 0.6, lockdown: 0.75 },
            skins: { ransacked: { 'evac-crates-pried-horizontal': 0.8, 'evac-crates-horizontal': 0.2 } },
          },
          { object: 'stanchions-horizontal', at: 'aisle', doorColumn: 'off', chance: { default: 0.75, ransacked: 0.65 }, skins: { ransacked: { 'stanchions-knocked-horizontal': 0.75, 'stanchions-horizontal': 0.25 } } },
          { object: 'stanchions-horizontal', at: 'aisle', doorColumn: 'off', chance: { default: 0.35, ransacked: 0.3 }, skins: { ransacked: 'stanchions-knocked-horizontal' } },
          { object: 'suitcase-stack', at: ['side', 'south'], doorColumn: 'off', chance: 0.55, skins: { ransacked: { 'suitcase-stack-rifled': 0.85, 'suitcase-stack': 0.15 } } },
          { object: 'duffel-bags', at: ['side', 'south', 'open'], doorColumn: 'off', chance: 0.45, skins: { ransacked: { 'duffel-bags-rifled': 0.85, 'duffel-bags': 0.15 } } },
          { object: 'steamer-trunk', at: ['side', 'south'], doorColumn: 'off', chance: 0.3, skins: { ransacked: 'steamer-trunk-rifled' } },
          { object: 'evac-crate', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { default: 0.35, lockdown: 0.5 }, skins: { ransacked: { 'evac-crate-pried': 0.8, 'evac-crate': 0.2 } } },
          { object: 'suitcase', sheet: 'motel-furniture', at: 'open', doorColumn: 'off', chance: { default: 0.25, ransacked: 0.45, lockdown: 0.1 }, skins: { ransacked: 'suitcase-rifled' } },
        ],
        checkpoint: [
          {
            id: 'desk', object: 'security-desk-horizontal', at: 'wall', chance: 0.95,
            skins: { ransacked: { 'security-desk-ransacked-horizontal': 0.85, 'security-desk-horizontal': 0.15 } },
          },
          { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.75, skins: { ransacked: { 'office-chair-toppled': 0.7, 'office-chair-facing-north': 0.3 } } },
          {
            object: 'monitor-bank-horizontal', at: [{ beside: 'desk' }, 'wall'], chance: 0.9,
            skins: {
              abandoned: { 'monitor-bank-horizontal': 0.85, 'monitor-bank-smashed-horizontal': 0.15 },
              ransacked: { 'monitor-bank-smashed-horizontal': 0.85, 'monitor-bank-horizontal': 0.15 },
              lockdown: 'monitor-bank-lit-horizontal',
            },
          },
          // the narrow checkpoint has no wall left for the bank: a CRT stand on the desk's other side
          { object: 'crt-terminal-stand', sheet: 'comms-props', at: [{ beside: 'desk' }, 'side'], chance: 0.6, skins: { ransacked: { 'crt-terminal-stand-smashed': 0.8, 'crt-terminal-stand': 0.2 } } },
          // the turnstile line just south of the desk, a reader post at its end
          ...[0.9, 0.75, 0.4].map((chance) => ({
            object: 'turnstile', at: 'aisle', chance,
            skins: { abandoned: { 'turnstile-forced': 0.6, turnstile: 0.4 }, ransacked: { 'turnstile-broken': 0.6, 'turnstile-forced': 0.3, turnstile: 0.1 } },
          })),
          {
            object: 'keycard-reader-post', at: ['aisle', 'side'], chance: 0.75,
            skins: { ransacked: { 'keycard-reader-post-smashed': 0.8, 'keycard-reader-post': 0.2 }, lockdown: 'keycard-reader-post-locked' },
          },
          {
            object: 'equipment-rack', sheet: 'comms-props', at: 'side', chance: 0.5,
            skins: { ransacked: { 'equipment-rack-gutted': 0.75, 'equipment-rack': 0.25 }, lockdown: 'equipment-rack-lit' },
          },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
        ],
        // the way down is the vestibule's stair well (`labEntranceInteriors.levels`), no longer the sealed set piece
        vault: [
          { object: 'keycard-reader-post', at: 'side', chance: { default: 0.3, lockdown: 0.6 }, skins: { ransacked: 'keycard-reader-post-smashed', lockdown: 'keycard-reader-post-locked' } },
          { object: 'evac-crate', at: ['side', 'south'], chance: 0.35, skins: { ransacked: 'evac-crate-pried' } },
          { object: 'suitcase-stack', at: ['side', 'south'], chance: { default: 0.2, ransacked: 0.3, lockdown: 0.1 }, skins: { ransacked: 'suitcase-stack-rifled' } },
        ],
      },
    },
    // The command building (`CONFIG.commandInteriors`), from the `command-props` sheet: the briefing
    // room's projection screen and head table on the north wall either side of the door, rows of steel
    // chairs facing them down both sides of the centre aisle, the slide projector on its cart in the
    // aisle at the back; CRT and typewriter desks, a CRT stand and filing cabinets in the staff office;
    // security filing-cabinet banks and a safe in the records room; the CO's desk, chair, flag and safe.
    command: {
      seedSalt: 0xC0A3,
      sheet: 'command-props',
      zones: {
        briefing: [
          {
            id: 'screen', object: 'projection-screen', at: 'wall', doorColumn: 'off', chance: 0.9,
            skins: { abandoned: { 'projection-screen': 0.85, 'projection-screen-torn': 0.15 }, ransacked: { 'projection-screen-torn': 0.75, 'projection-screen': 0.25 } },
          },
          {
            object: 'briefing-table-horizontal', at: ['wall', 'south'], doorColumn: 'off', chance: 0.85,
            skins: { ransacked: { 'briefing-table-overturned-horizontal': 0.7, 'briefing-table-horizontal': 0.3 } },
          },
          {
            object: 'projector-cart', at: 'aisle', doorColumn: 'on', southFirst: true, chance: 0.75,
            skins: { ransacked: { 'projector-cart-smashed': 0.7, 'projector-cart': 0.3 } },
          },
          ...[1, 1, 0.8, 0.8, 0.5, 0.5].map((chance) => ({
            object: 'chair-row-north-horizontal', at: 'aisle', doorColumn: 'off', southFirst: true, chance,
            skins: { ransacked: { 'chair-row-scattered-horizontal': 0.65, 'chair-row-north-horizontal': 0.35 } },
          })),
          ...[0.7, 0.5].map((chance) => ({
            object: 'chair-pair-north-horizontal', at: 'aisle', doorColumn: 'off', southFirst: true, chance,
            skins: { ransacked: { 'chair-pair-scattered-horizontal': 0.65, 'chair-pair-north-horizontal': 0.35 } },
          })),
        ],
        office: [
          {
            id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: 'wall',
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' },
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            id: 'typewriter', object: 'typewriter-desk-horizontal', at: 'wall', chance: 0.75,
            skins: { ransacked: { 'typewriter-desk-ransacked-horizontal': 0.75, 'typewriter-desk-horizontal': 0.25 } },
          },
          {
            object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'typewriter' }, chance: 0.8,
            skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'],
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'crt-terminal-stand', sheet: 'comms-props', at: 'side', chance: 0.45,
            skins: { ransacked: { 'crt-terminal-stand-smashed': 0.7, 'crt-terminal-stand': 0.3 } },
          },
          {
            object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.25,
            skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.2, 'bookshelf': 0.2 } },
          },
        ],
        records: [
          ...[1, 1, 0.85].map((chance) => ({
            object: 'filing-cabinet-bank-horizontal', at: 'wall', chance,
            skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
          })),
          {
            object: 'office-safe', at: ['side', 'wall'], chance: 0.75,
            skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } },
          },
        ],
        co: [
          {
            id: 'desk', object: 'co-desk-horizontal', sheet: 'station-furniture', at: 'wall',
            skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9,
            skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
          },
          {
            object: 'flag-stand', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'],
            skins: { abandoned: { 'flag-stand': 0.85, 'flag-stand-toppled': 0.15 }, ransacked: { 'flag-stand-toppled': 0.7, 'flag-stand': 0.3 } },
          },
          {
            object: 'office-safe', at: ['side', 'wall'], chance: 0.7,
            skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
      },
    },
    // The police station (`CONFIG.policeInteriors`), from the `police-props` sheet: the motel's front desk
    // in the lobby, CRT terminal desks with office chairs pulled up and steel filing cabinets in the
    // bullpen, weapon racks on the wall beside the gun lockers and an ammo rack in the armory, slab
    // bunks and a stainless toilet in the holding cells.
    police: {
      seedSalt: 0x9F17,
      sheet: 'police-props',
      zones: {
        lobby: [
          {
            object: 'front-desk-horizontal', sheet: 'motel-furniture', at: ['open', 'wall'],
            skins: { ransacked: { 'front-desk-ransacked-horizontal': 0.75, 'front-desk-horizontal': 0.25 } },
          },
          {
            object: 'office-chair', at: 'side', chance: 0.5,
            skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
        bullpen: [
          {
            id: 'desk', object: 'bullpen-desk-terminal-horizontal', at: 'wall',
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', at: { foot: 'desk' },
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            id: 'desk2', object: 'bullpen-desk-terminal-horizontal', at: [{ beside: 'desk' }, 'wall'], chance: 0.8,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', at: { foot: 'desk2' },
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            id: 'desk3', object: 'bullpen-desk-terminal-horizontal', at: 'open', chance: 0.5,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
          },
          {
            object: 'office-chair', at: { front: 'desk3', gap: 0 },
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair': 0.5 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk2' }, { beside: 'desk' }, 'wall', 'side'],
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.6,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.3,
            skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.25, 'bookshelf': 0.15 } },
          },
        ],
        armory: [
          {
            id: 'rack', object: 'weapon-rack-horizontal', at: 'wall',
            skins: { abandoned: { 'weapon-rack-horizontal': 0.6, 'weapon-rack-empty-horizontal': 0.4 }, ransacked: { 'weapon-rack-empty-horizontal': 0.85, 'weapon-rack-horizontal': 0.15 } },
          },
          {
            id: 'locker', object: 'gun-locker', sheet: 'station-furniture', at: [{ beside: 'rack' }, 'wall', 'side'],
            skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          {
            object: 'weapon-rack-horizontal', at: [{ beside: 'locker' }, { beside: 'rack' }, 'wall'], chance: 0.6,
            skins: { abandoned: { 'weapon-rack-horizontal': 0.5, 'weapon-rack-empty-horizontal': 0.5 }, ransacked: { 'weapon-rack-empty-horizontal': 0.9, 'weapon-rack-horizontal': 0.1 } },
          },
          {
            object: 'gun-locker', sheet: 'station-furniture', at: [{ beside: 'locker' }, 'wall', 'side'], chance: 0.5,
            skins: { abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
          },
          {
            object: 'ammo-rack', sheet: 'retail-props', at: 'side', chance: 0.6,
            skins: { abandoned: { 'ammo-rack': 0.6, 'ammo-rack-looted': 0.4 }, ransacked: { 'ammo-rack-looted': 0.85, 'ammo-rack': 0.15 } },
          },
        ],
        cells: [
          {
            object: 'cell-bunk-vertical', at: ['side', 'wall'],
            skins: { ransacked: { 'cell-bunk-stripped-vertical': 0.7, 'cell-bunk-vertical': 0.3 } },
          },
          {
            object: 'cell-toilet', at: ['wall', 'side'],
            skins: { abandoned: { 'cell-toilet': 0.6, 'cell-toilet-filthy': 0.4 }, ransacked: { 'cell-toilet-filthy': 0.8, 'cell-toilet': 0.2 } },
          },
          {
            object: 'cell-bunk-vertical', at: 'side', chance: 0.5,
            skins: { ransacked: { 'cell-bunk-stripped-vertical': 0.7, 'cell-bunk-vertical': 0.3 } },
          },
        ],
      },
    },
    // The police evidence room (`CONFIG.evidenceRoomInteriors`, the station basement, MULTI-LEVEL), from
    // `lower-level-props`: intake — the property counter on the north wall off the stair's column, the
    // clerk's chair at its foot, filing cabinets, evidence locker banks and a shelf along the walls; the
    // lockup behind the cage pier — rows of evidence shelving on every wall, a locker bank. `ransacked`:
    // boxes tipped, bags torn, lockers crowbarred.
    'evidence-room': {
      seedSalt: 0xE7A5,
      sheet: 'lower-level-props',
      zones: {
        intake: [
          {
            id: 'counter', object: 'property-counter-horizontal', at: 'wall', doorColumn: 'off',
            skins: { abandoned: { 'property-counter-horizontal': 0.85, 'property-counter-ransacked-horizontal': 0.15 }, ransacked: { 'property-counter-ransacked-horizontal': 0.8, 'property-counter-horizontal': 0.2 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'counter' }, chance: 0.8,
            skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'counter' }, 'wall', 'side'], doorColumn: 'off', chance: 0.7,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          ...[0.85, 0.5].map((chance) => ({
            object: 'evidence-locker', at: ['side', 'wall'], doorColumn: 'off', chance,
            skins: { abandoned: { 'evidence-locker': 0.8, 'evidence-locker-pried': 0.2 }, ransacked: { 'evidence-locker-pried': 0.8, 'evidence-locker': 0.2 } },
          })),
          {
            object: 'evidence-shelf-vertical', at: 'side', chance: 0.5,
            skins: { abandoned: { 'evidence-shelf-vertical': 0.85, 'evidence-shelf-ransacked-vertical': 0.15 }, ransacked: { 'evidence-shelf-ransacked-vertical': 0.75, 'evidence-shelf-vertical': 0.25 } },
          },
          {
            object: 'evidence-shelf-horizontal', at: 'south', doorColumn: 'off', chance: 0.45,
            skins: { abandoned: { 'evidence-shelf-horizontal': 0.85, 'evidence-shelf-ransacked-horizontal': 0.15 }, ransacked: { 'evidence-shelf-ransacked-horizontal': 0.75, 'evidence-shelf-horizontal': 0.25 } },
          },
        ],
        lockup: [
          ...[1, 0.9, 0.85, 0.7].map((chance) => ({
            object: 'evidence-shelf-horizontal', at: ['wall', 'south'], chance,
            skins: { abandoned: { 'evidence-shelf-horizontal': 0.85, 'evidence-shelf-ransacked-horizontal': 0.15 }, ransacked: { 'evidence-shelf-ransacked-horizontal': 0.75, 'evidence-shelf-horizontal': 0.25 } },
          })),
          ...[0.9, 0.8, 0.6, 0.4].map((chance) => ({
            object: 'evidence-shelf-vertical', at: 'side', chance,
            skins: { abandoned: { 'evidence-shelf-vertical': 0.85, 'evidence-shelf-ransacked-vertical': 0.15 }, ransacked: { 'evidence-shelf-ransacked-vertical': 0.75, 'evidence-shelf-vertical': 0.25 } },
          })),
          {
            object: 'evidence-locker', at: 'side', chance: 0.35,
            skins: { abandoned: { 'evidence-locker': 0.8, 'evidence-locker-pried': 0.2 }, ransacked: { 'evidence-locker-pried': 0.8, 'evidence-locker': 0.2 } },
          },
        ],
      },
    },
    // The church (`CONFIG.churchInteriors` nave / chapel / vestry), from the `church-props` sheet: the altar
    // against the south wall at the end of the aisle (the door's column, kept clear), the pulpit and
    // candelabras beside it, pew rows either side of the aisle — long pews in the 9-wide naves, short in
    // the 7-wide; the pipe organ against the chapel's north wall; the vestment wardrobe in the vestry.
    church: {
      seedSalt: 0xF0C4,
      sheet: 'church-props',
      zones: {
        nave: [
          { id: 'altar', object: 'altar-horizontal', at: 'south', doorColumn: 'on',
            skins: { ransacked: { 'altar-horizontal': 0.5, 'altar-desecrated-horizontal': 0.5 }, desecrated: 'altar-desecrated-horizontal' } },
          { id: 'pulpit', object: 'pulpit', at: { beside: 'altar' }, chance: 0.9,
            skins: { ransacked: { pulpit: 0.4, 'pulpit-smashed': 0.6 }, desecrated: 'pulpit-smashed' } },
          { object: { 'candelabra-lit': 0.7, 'candelabra-toppled-vertical': 0.3 }, at: { beside: 'altar' }, chance: 0.85,
            skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 } } },
          { object: { 'candelabra-lit': 0.7, 'candelabra-toppled-vertical': 0.3 }, at: [{ beside: 'pulpit' }, { beside: 'altar' }], chance: 0.6,
            skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 } } },
          { object: 'floor-candles', at: [{ beside: 'pulpit' }, { beside: 'altar' }], chance: { desecrated: 0.8, default: 0.15 } },
          ...Array(10).fill({ object: { 'pew-long-horizontal': 0.85, 'pew-long-broken-horizontal': 0.15 }, at: 'aisle', doorColumn: 'off', chance: 0.92,
            skins: {
              ransacked: { 'pew-long-horizontal': 0.45, 'pew-long-broken-horizontal': 0.3, 'pew-long-overturned-horizontal': 0.25 },
              desecrated: { 'pew-long-horizontal': 0.3, 'pew-long-broken-horizontal': 0.35, 'pew-long-overturned-horizontal': 0.35 },
            } }),
          ...Array(8).fill({ object: { 'pew-short-horizontal': 0.85, 'pew-short-broken-horizontal': 0.15 }, at: 'aisle', doorColumn: 'off', chance: 0.92,
            skins: {
              ransacked: { 'pew-short-horizontal': 0.45, 'pew-short-broken-horizontal': 0.3, 'pew-short-overturned-horizontal': 0.25 },
              desecrated: { 'pew-short-horizontal': 0.3, 'pew-short-broken-horizontal': 0.35, 'pew-short-overturned-horizontal': 0.35 },
            } }),
        ],
        chapel: [
          { object: 'pipe-organ-horizontal', at: 'wall', chance: 0.9,
            skins: { ransacked: { 'pipe-organ-horizontal': 0.4, 'pipe-organ-smashed-horizontal': 0.6 }, desecrated: 'pipe-organ-smashed-horizontal' } },
          { object: 'candelabra-lit', at: 'side', southFirst: true, chance: 0.8,
            skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 } } },
          { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: 'side', southFirst: true, chance: 0.4 },
          { object: 'floor-candles', at: ['side', 'wall'], chance: { desecrated: 0.7, default: 0.35 } },
        ],
        vestry: [
          { object: 'vestry-wardrobe', at: 'side', chance: 0.95,
            skins: { ransacked: { 'vestry-wardrobe': 0.3, 'vestry-wardrobe-ransacked': 0.7 }, desecrated: { 'vestry-wardrobe': 0.4, 'vestry-wardrobe-ransacked': 0.6 } } },
          { object: 'wood-cabinet', sheet: 'cabin-furniture', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: 'wood-cabinet-ransacked', desecrated: 'wood-cabinet-ransacked' } },
          { object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.35,
            skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf': 0.4 }, desecrated: { 'bookshelf-sparse': 0.7, 'bookshelf': 0.3 } } },
        ],
      },
    },
    // The mausoleum / crypt (`CONFIG.mausoleumInteriors`), from the `church-props` sheet: the family tomb against
    // the far (south) wall at the end of the door's column, limestone sarcophagi along the side walls and either
    // side of the door, candelabras and urns beside the tomb, floor candles, the bunker's slumped skeleton and a
    // sprawled one. `robbed` / `desecrated`: lids levered off, urns knocked down, the grave robber's bones.
    mausoleum: {
      seedSalt: 0xF0A5,
      sheet: 'church-props',
      zones: {
        crypt: [
          { id: 'tomb', object: 'sarcophagus-effigy-horizontal', at: 'south', doorColumn: 'on', chance: 0.9,
            skins: {
              robbed: { 'sarcophagus-effigy-robbed-horizontal': 0.8, 'sarcophagus-effigy-horizontal': 0.2 },
              desecrated: { 'sarcophagus-effigy-robbed-horizontal': 0.5, 'sarcophagus-effigy-horizontal': 0.5 },
            } },
          { object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance: 0.9,
            skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
          { object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance: 0.6,
            skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
          { object: 'sarcophagus-horizontal', at: 'wall', doorColumn: 'off', chance: 0.5,
            skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
          { object: 'skeleton-sprawled-horizontal', at: ['open', 'aisle', 'wall'], doorColumn: 'off', chance: { robbed: 0.6, desecrated: 0.5, default: 0.1 } },
          { object: 'candelabra-lit', at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.7,
            skins: { robbed: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: 'candelabra-lit' } },
          { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.4 },
          { object: 'funerary-urn', at: [{ beside: 'tomb' }, 'side', 'wall'], southFirst: true, chance: 0.8,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'funerary-urn', at: ['side', 'wall'], chance: 0.5,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'floor-candles', at: [{ beside: 'tomb' }, 'side', 'wall'], chance: { desecrated: 0.9, default: 0.4 } },
          { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], chance: { robbed: 0.6, desecrated: 0.5, default: 0.3 } },
        ],
      },
    },
    // The crypt under the church (`CONFIG.cryptInteriors`, MULTI-LEVEL): the mausoleum's `church-props` pieces
    // in a deeper vault — the family tomb against the far wall on the stair's column, sarcophagi along the
    // side walls and out on the floor, candelabras, urns and floor candles, the slumped and sprawled dead;
    // `crypt-vault`'s ossuary behind the pier: the catacomb's bone shelves (`lower-level-props`) on its
    // walls, an urn, candles. `robbed` / `desecrated`: lids levered off, urns smashed, shelves fallen in.
    crypt: {
      seedSalt: 0xC1F7,
      sheet: 'church-props',
      zones: {
        vault: [
          { id: 'tomb', object: 'sarcophagus-effigy-horizontal', at: 'south', doorColumn: 'on', chance: 0.75,
            skins: {
              robbed: { 'sarcophagus-effigy-robbed-horizontal': 0.8, 'sarcophagus-effigy-horizontal': 0.2 },
              desecrated: { 'sarcophagus-effigy-robbed-horizontal': 0.5, 'sarcophagus-effigy-horizontal': 0.5 },
            } },
          ...[0.9, 0.75, 0.45].map((chance) => ({ object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance,
            skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } })),
          { object: 'sarcophagus-horizontal', at: ['aisle', 'south'], doorColumn: 'off', chance: 0.55,
            skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
          { object: 'sarcophagus-horizontal', at: 'wall', doorColumn: 'off', chance: 0.4,
            skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
          { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.7,
            skins: { robbed: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: 'candelabra-lit' } },
          { object: 'funerary-urn', at: [{ beside: 'tomb' }, 'side', 'wall'], southFirst: true, chance: 0.7,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'funerary-urn', at: ['side', 'wall'], doorColumn: 'off', chance: 0.4,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'floor-candles', at: [{ beside: 'tomb' }, 'side', 'wall'], doorColumn: 'off', chance: { desecrated: 0.9, default: 0.35 } },
          { object: 'skeleton-sprawled-horizontal', at: ['open', 'aisle', 'wall'], doorColumn: 'off', chance: { robbed: 0.55, desecrated: 0.5, default: 0.15 } },
          { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], doorColumn: 'off', chance: { robbed: 0.5, desecrated: 0.45, default: 0.25 } },
        ],
        ossuary: [
          { object: 'loculi-shelf-horizontal', sheet: 'lower-level-props', at: ['south', 'wall'], chance: 0.9,
            skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.6, 'loculi-shelf-horizontal': 0.4 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 } } },
          { object: 'loculi-shelf-horizontal', sheet: 'lower-level-props', at: ['wall', 'south'], chance: 0.6,
            skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.6, 'loculi-shelf-horizontal': 0.4 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 } } },
          { object: 'funerary-urn', at: 'side', chance: 0.45, skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 } } },
          { object: 'floor-candles', at: 'side', chance: { desecrated: 0.8, default: 0.3 } },
        ],
      },
    },
    // The catacomb under the mausoleum (`CONFIG.catacombInteriors`, MULTI-LEVEL), from `lower-level-props`: a
    // long thin gallery, burial niches cut in its north run (wall decor), bone shelves along its south wall
    // (`at: 'south'`, off the stair's column) with the odd sarcophagus or urn between them, a walkable lane
    // left down the middle; `catacomb-chamber`'s chamber past the pier — the small ossuary altar (the lore
    // spot) against its far wall, a bone shelf, candles. `robbed` / `desecrated`: shelves collapsed, the altar defiled.
    catacomb: {
      seedSalt: 0xCA7D,
      sheet: 'lower-level-props',
      zones: {
        gallery: [
          ...[0.95, 0.9, 0.85, 0.8, 0.7, 0.6].map((chance) => ({ object: 'loculi-shelf-horizontal', at: 'south', doorColumn: 'off', chance,
            skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.45, 'loculi-shelf-horizontal': 0.55 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.35, 'loculi-shelf-horizontal': 0.65 } } })),
          { object: 'sarcophagus-horizontal', sheet: 'church-props', at: 'south', doorColumn: 'off', chance: 0.25,
            skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
          { object: 'funerary-urn', sheet: 'church-props', at: 'south', doorColumn: 'off', chance: 0.35,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'floor-candles', sheet: 'church-props', at: ['south', 'wall'], doorColumn: 'off', chance: { desecrated: 0.8, default: 0.3 } },
          { object: 'skeleton-sprawled-horizontal', sheet: 'church-props', at: 'wall', doorColumn: 'off', chance: { robbed: 0.4, desecrated: 0.35, default: 0.1 } },
          { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], doorColumn: 'off', chance: { robbed: 0.4, desecrated: 0.35, default: 0.2 } },
        ],
        chamber: [
          { id: 'altar', object: 'ossuary-altar-horizontal', at: ['wall', 'side', 'south'],
            skins: { robbed: { 'ossuary-altar-desecrated-horizontal': 0.4, 'ossuary-altar-horizontal': 0.6 }, desecrated: 'ossuary-altar-desecrated-horizontal' } },
          { object: 'floor-candles', sheet: 'church-props', at: [{ beside: 'altar' }, 'side'], chance: { desecrated: 0.9, default: 0.6 } },
          { object: 'loculi-shelf-horizontal', at: 'south', chance: 0.7,
            skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.4, 'loculi-shelf-horizontal': 0.6 } } },
          { object: 'funerary-urn', sheet: 'church-props', at: [{ beside: 'altar' }, 'side'], chance: 0.45,
            skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
          { object: 'sarcophagus-vertical', sheet: 'church-props', at: 'side', chance: 0.2,
            skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
        ],
      },
    },
    // The boathouse (`CONFIG.boathouseInteriors`): gear on the dock, the rowboat afloat in the slip (`at: 'water'`).
    boathouse: {
      seedSalt: 0xF0BA,
      sheet: 'dock-props',
      zones: {
        // The fish-cleaning table on the back wall, tackle and traps along the walls, fuel for an outboard.
        dock: [
          {
            id: 'table', object: 'fish-cleaning-table-horizontal', at: ['wall', 'side'], chance: 0.9,
            skins: {
              ransacked: { 'fish-cleaning-table-ransacked-horizontal': 0.7, 'fish-cleaning-table-horizontal': 0.3 },
              rotted: { 'fish-cleaning-table-rotted-horizontal': 0.7, 'fish-cleaning-table-ransacked-horizontal': 0.3 },
            },
          },
          {
            object: 'tackle-box', at: [{ beside: 'table' }, 'wall', 'side'], chance: 0.85,
            skins: { ransacked: { 'tackle-box-spilled': 0.7, 'tackle-box': 0.3 }, rotted: { 'tackle-box-spilled': 0.5, 'tackle-box': 0.5 } },
          },
          { object: 'crab-traps-stacked', at: ['wall', 'side'], chance: 0.6 },
          { object: 'rope-coil', at: ['side', 'wall'], chance: 0.7 },
          { object: 'bait-bucket', at: [{ beside: 'table' }, 'side', 'wall'], chance: 0.5 },
          { object: 'crab-trap', at: ['side', 'open'], chance: 0.5 },
          { object: 'gas-can', sheet: 'garage-props', at: ['side', 'wall'], chance: 0.35 },
          { object: 'battery-lantern', sheet: 'cellar-props', at: ['side', 'wall'], chance: { rotted: 0.15, default: 0.35 } },
        ],
        // The rowboat moored afloat (swamped in the ransacked / rotted skins); the woods' half-sunk wreck beside it.
        slip: [
          {
            object: 'rowboat-moored-horizontal', at: 'water', chance: { rotted: 0.5, default: 0.95 },
            skins: { ransacked: { 'rowboat-swamped-horizontal': 0.6, 'rowboat-moored-horizontal': 0.4 }, rotted: 'rowboat-swamped-horizontal' },
          },
          { object: 'rowboat-half-sunk-horizontal', sheet: 'woods-props', at: 'water', chance: { rotted: 0.75, ransacked: 0.2, default: 0 } },
        ],
      },
    },
    // The stilt shack (`CONFIG.stiltShackInteriors`): the hermit's cot by the cabin wood stove, his journal
    // open on a crate beside it (pages torn out and strewn once ransacked), bait and traps along the walls.
    'stilt-shack': {
      seedSalt: 0xF057,
      sheet: 'dock-props',
      zones: {
        room: [
          {
            id: 'bed', object: 'cot-vertical', sheet: 'bunker-props', at: ['wall', 'side'],
            skins: { ransacked: 'cot-bare-vertical', rotted: { 'cot-bare-vertical': 0.5, 'cot-vertical': 0.5 } },
          },
          {
            object: 'hermit-journal-crate', at: [{ beside: 'bed' }, 'side', 'wall'],
            skins: { ransacked: 'hermit-journal-crate-ransacked' },
          },
          { id: 'stove', object: 'wood-stove', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.9 },
          { object: 'firewood-pile', sheet: 'cabin-furniture', at: [{ beside: 'stove' }, 'side'], chance: { rotted: 0.2, default: 0.5 } },
          { object: 'bait-bucket', at: ['side', 'wall'], chance: 0.6 },
          { object: 'crab-traps-stacked', at: ['wall', 'side'], chance: 0.5 },
          {
            object: 'tackle-box', at: ['side', 'wall'], chance: 0.4,
            skins: { ransacked: 'tackle-box-spilled', rotted: { 'tackle-box-spilled': 0.5, 'tackle-box': 0.5 } },
          },
          { object: 'cans-pile', sheet: 'shanty-props', at: ['side', 'wall'], chance: 0.4 },
          { object: 'battery-lantern', sheet: 'cellar-props', at: ['side', 'wall'], chance: { rotted: 0.1, default: 0.3 } },
        ],
      },
    },
    // The barn (`CONFIG.barnInteriors` stalls / aisle / storage): the `barn-props` sheet. Down the stall row's side
    // wall a manger or water trough, then a plank stall divider, three times over — each trough fills the rows a
    // divider would take, so the dividers land 3 rows apart and split the row into stalls. Hay (square, stacked,
    // round), tack and old tractor parts on the storage side; the aisle is left clear.
    // The barn hayloft (`barnLoftInteriors`): the loft's open edge railed off along the south wall (looking
    // down onto the barn floor; snapped rails once ransacked or rotted), hay stacked along the walls, the
    // tack trunk (the loft's stash, beside the boosted wooden crates), grain sacks.
    'barn-loft': {
      seedSalt: 0xBA2D,
      sheet: 'barn-props',
      zones: {
        loft: [
          {
            id: 'rail', object: 'loft-railing-horizontal', at: 'south',
            skins: {
              ransacked: { 'loft-railing-broken-horizontal': 0.6, 'loft-railing-horizontal': 0.4 },
              rotted: { 'loft-railing-broken-horizontal': 0.8, 'loft-railing-horizontal': 0.2 },
            },
          },
          {
            object: 'loft-railing-horizontal', at: [{ beside: 'rail' }, 'south'],
            skins: {
              ransacked: { 'loft-railing-broken-horizontal': 0.6, 'loft-railing-horizontal': 0.4 },
              rotted: { 'loft-railing-broken-horizontal': 0.8, 'loft-railing-horizontal': 0.2 },
            },
          },
          { object: 'loft-railing-short-horizontal', at: 'south', chance: 0.7 },
          {
            object: 'hay-bale-stack-horizontal', at: ['wall', 'side'], chance: 0.85,
            skins: { rotted: { 'hay-bale-stack-moldy-horizontal': 0.8, 'hay-bale-stack-horizontal': 0.2 } },
          },
          { object: 'hay-bale-round', at: ['side', 'wall'], chance: 0.6, skins: { rotted: 'hay-bale-round-moldy' } },
          {
            object: 'tack-trunk', at: ['side', 'wall'], chance: 0.85,
            skins: { ransacked: 'tack-trunk-open', rotted: { 'tack-trunk-open': 0.5, 'tack-trunk': 0.5 } },
          },
          {
            object: 'hay-bale', at: ['side', 'wall'], chance: 0.7,
            skins: { ransacked: { 'hay-bale-burst': 0.6, 'hay-bale': 0.4 }, rotted: 'hay-bale-moldy' },
          },
          { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], chance: 0.45 },
          {
            object: 'hay-bale', at: ['side', 'open'], chance: 0.4,
            skins: { ransacked: 'hay-bale-burst', rotted: 'hay-bale-moldy' },
          },
        ],
      },
    },
    // The raised factory control room (`controlRoomInteriors`): the CRT control consoles under the window
    // strip, a chair at each, the shift supervisor's terminal desk and filing cabinets behind.
    'control-room': {
      seedSalt: 0xC0A9,
      sheet: 'factory-props',
      zones: {
        overlook: [
          { id: 'console1', object: 'control-console-horizontal', at: 'wall', skins: { ransacked: { 'control-console-smashed-horizontal': 0.65, 'control-console-horizontal': 0.35 } } },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console1' }, chance: 0.8,
            skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
          },
          {
            id: 'console2', object: 'control-console-horizontal', at: [{ beside: 'console1' }, 'wall'], chance: 0.85,
            skins: { ransacked: { 'control-console-smashed-horizontal': 0.65, 'control-console-horizontal': 0.35 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console2' }, chance: 0.6,
            skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
          },
          {
            object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['south', 'open'], chance: 0.75,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.8,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.5,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          { object: 'parts-bin', at: ['side', 'south'], chance: 0.3, skins: { ransacked: 'parts-bin-spilled' } },
        ],
      },
    },
    // The fire station's upstairs dorm (`fireDormInteriors`): bunks along the north wall with footlockers at
    // their feet, gear lockers, the captain's desk, and the brass pole down through its railed floor hole.
    'fire-dorm': {
      seedSalt: 0xF13F,
      sheet: 'station-furniture',
      zones: {
        dorm: [
          { object: 'fireman-pole-hole', sheet: 'level-props', at: 'open', southFirst: true },
          { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk2' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
          { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk2' }, 'wall'], chance: 0.85, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'bunk4', object: 'bunk-bed-vertical', at: [{ beside: 'bunk3' }, 'wall'], chance: 0.6, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          {
            object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.6,
            skins: { ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 } },
          },
          { object: 'co-desk-horizontal', at: ['south', 'side'], chance: 0.7, skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.7, 'co-desk-horizontal': 0.3 } } },
          { object: 'wall-locker', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        ],
      },
    },
    barn: {
      seedSalt: 0xBA29,
      sheet: 'barn-props',
      zones: {
        stalls: [
          {
            object: { 'feed-trough-vertical': 0.6, 'water-trough-vertical': 0.4 }, at: 'side',
            skins: {
              ransacked: { 'feed-trough-empty-vertical': 0.6, 'water-trough-rusted-vertical': 0.4 },
              rotted: { 'water-trough-rusted-vertical': 0.6, 'feed-trough-empty-vertical': 0.4 },
            },
          },
          {
            object: { 'stall-divider-horizontal': 0.85, 'stall-divider-rotted-horizontal': 0.15 }, at: 'side',
            skins: {
              ransacked: { 'stall-divider-broken-horizontal': 0.6, 'stall-divider-horizontal': 0.4 },
              rotted: { 'stall-divider-rotted-horizontal': 0.8, 'stall-divider-broken-horizontal': 0.2 },
            },
          },
          {
            object: { 'feed-trough-vertical': 0.5, 'water-trough-vertical': 0.5 }, at: 'side',
            skins: {
              ransacked: { 'feed-trough-empty-vertical': 0.5, 'water-trough-rusted-vertical': 0.5 },
              rotted: { 'water-trough-rusted-vertical': 0.5, 'feed-trough-empty-vertical': 0.5 },
            },
          },
          {
            object: { 'stall-divider-horizontal': 0.85, 'stall-divider-rotted-horizontal': 0.15 }, at: 'side',
            skins: {
              ransacked: { 'stall-divider-broken-horizontal': 0.6, 'stall-divider-horizontal': 0.4 },
              rotted: { 'stall-divider-rotted-horizontal': 0.8, 'stall-divider-broken-horizontal': 0.2 },
            },
          },
          {
            object: { 'feed-trough-vertical': 0.6, 'water-trough-vertical': 0.4 }, at: 'side',
            skins: {
              ransacked: { 'feed-trough-empty-vertical': 0.6, 'water-trough-rusted-vertical': 0.4 },
              rotted: { 'water-trough-rusted-vertical': 0.6, 'feed-trough-empty-vertical': 0.4 },
            },
          },
          {
            object: 'hay-bale', at: ['side', 'open'], southFirst: true, chance: 0.5,
            skins: { ransacked: { 'hay-bale-burst': 0.6, 'hay-bale': 0.4 }, rotted: 'hay-bale-moldy' },
          },
        ],
        storage: [
          {
            object: 'hay-bale-round', at: ['wall', 'side'], chance: 0.85,
            skins: { rotted: 'hay-bale-round-moldy' },
          },
          {
            object: 'hay-bale-stack-horizontal', at: ['wall', 'side'], chance: 0.8,
            skins: { rotted: { 'hay-bale-stack-moldy-horizontal': 0.8, 'hay-bale-stack-horizontal': 0.2 } },
          },
          {
            object: 'hay-bale', at: ['side', 'wall'], chance: 0.7,
            skins: { ransacked: { 'hay-bale-burst': 0.5, 'hay-bale': 0.5 }, rotted: 'hay-bale-moldy' },
          },
          {
            object: 'workbench-horizontal', sheet: 'garage-props', at: 'wall', chance: 0.4,
            skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
          },
          { object: 'saddle-stand', at: 'side', chance: 0.6, skins: { ransacked: 'saddle-stand-empty' } },
          {
            object: 'tack-trunk', at: 'side', chance: 0.6,
            skins: { ransacked: 'tack-trunk-open', rotted: { 'tack-trunk-open': 0.5, 'tack-trunk': 0.5 } },
          },
          { object: 'tractor-tire', at: ['side', 'open'], southFirst: true, chance: 0.6 },
          { object: 'disc-harrow-horizontal', at: ['side', 'open'], southFirst: true, chance: 0.45 },
          { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], southFirst: true, chance: 0.5 },
          { object: 'engine-block', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.25 },
          { object: 'gas-can', sheet: 'garage-props', at: 'side', southFirst: true, chance: 0.3 },
          {
            object: 'hay-bale', at: ['side', 'open'], southFirst: true, chance: 0.4,
            skins: { ransacked: 'hay-bale-burst', rotted: 'hay-bale-moldy' },
          },
        ],
      },
    },
    // The greenhouse (`CONFIG.greenhouseInteriors` beds / aisle / benches).
    // The greenhouse's pieces live on `farmhouse-furniture`: planter rows down the side wall and one
    // free-standing in the beds, potting benches and the seed shelf along the benches' side wall.
    greenhouse: {
      seedSalt: 0xF06E,
      sheet: 'farmhouse-furniture',
      zones: {
        beds: [
          {
            object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
            at: 'side',
            skins: {
              overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
              shattered: { 'planter-row-dead-vertical': 0.55, 'planter-row-smashed-vertical': 0.45 },
            },
          },
          {
            object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
            at: 'side', chance: 0.85,
            skins: {
              overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
              shattered: { 'planter-row-dead-vertical': 0.55, 'planter-row-smashed-vertical': 0.45 },
            },
          },
          {
            object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
            at: 'aisle', chance: 0.8,
            skins: {
              overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
              shattered: { 'planter-row-smashed-vertical': 0.6, 'planter-row-dead-vertical': 0.4 },
            },
          },
          {
            object: { 'watering-can': 0.6, 'clay-pots': 0.4 }, at: ['side', 'open'], southFirst: true, chance: 0.4,
            skins: { shattered: { 'watering-can-tipped': 0.6, 'clay-pots': 0.4 } },
          },
        ],
        aisle: [
          { object: 'watering-can', at: 'open', southFirst: true, chance: { shattered: 0, default: 0.2 } },
        ],
        benches: [
          {
            object: { 'potting-bench-dead-vertical': 0.6, 'potting-bench-vertical': 0.4 }, at: 'side',
            skins: { overgrown: { 'potting-bench-vertical': 0.6, 'potting-bench-dead-vertical': 0.4 }, shattered: 'potting-bench-dead-vertical' },
          },
          {
            object: 'seed-shelf-vertical', at: 'side', chance: 0.8,
            skins: { abandoned: { 'seed-shelf-looted-vertical': 0.5, 'seed-shelf-vertical': 0.5 }, shattered: 'seed-shelf-looted-vertical' },
          },
          {
            object: { 'potting-bench-dead-horizontal': 0.6, 'potting-bench-horizontal': 0.4 }, at: 'wall', chance: 0.6,
            skins: { overgrown: { 'potting-bench-horizontal': 0.6, 'potting-bench-dead-horizontal': 0.4 }, shattered: 'potting-bench-dead-horizontal' },
          },
          {
            object: { 'potting-bench-dead-vertical': 0.6, 'potting-bench-vertical': 0.4 }, at: 'side', chance: 0.5,
            skins: { overgrown: { 'potting-bench-vertical': 0.6, 'potting-bench-dead-vertical': 0.4 }, shattered: 'potting-bench-dead-vertical' },
          },
          { object: 'watering-can', at: ['side', 'open'], southFirst: true, chance: 0.7, skins: { shattered: 'watering-can-tipped' } },
          { object: 'clay-pots', at: ['side', 'open'], southFirst: true, chance: 0.5 },
          { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], southFirst: true, chance: 0.35 },
        ],
      },
    },
    // The diner (`CONFIG.dinerInteriors` dining / kitchen / freezer): the `diner-props` sheet. Lunch counter
    // with its stools on the back wall, the pie case beside it, red vinyl booths down the side walls (and
    // one off the back wall), now and then a jukebox or a loose table; grill + fryer run in the kitchen with
    // a prep table and the house fridge; frosted shelving of spoiled stock in the walk-in freezer.
    diner: {
      seedSalt: 0xF0D1,
      sheet: 'diner-props',
      zones: {
        dining: [
          {
            id: 'counter', object: { 'diner-counter-horizontal': 0.75, 'diner-counter-ransacked-horizontal': 0.25 }, at: 'wall',
            skins: { ransacked: { 'diner-counter-ransacked-horizontal': 0.8, 'diner-counter-horizontal': 0.2 } },
          },
          {
            object: { 'pie-case': 0.6, 'pie-case-smashed': 0.4 }, at: [{ beside: 'counter' }, 'wall'], chance: 0.6,
            skins: { ransacked: 'pie-case-smashed' },
          },
          ...[0.95, 0.9, 0.75, 0.5].map((chance) => ({
            object: { 'booth-horizontal': 0.7, 'booth-ransacked-horizontal': 0.3 }, at: 'side', chance,
            skins: { ransacked: { 'booth-ransacked-horizontal': 0.7, 'booth-horizontal': 0.3 } },
          })),
          {
            object: { 'booth-vertical': 0.7, 'booth-ransacked-vertical': 0.3 }, at: 'wall', chance: 0.6,
            skins: { ransacked: { 'booth-ransacked-vertical': 0.7, 'booth-vertical': 0.3 } },
          },
          {
            object: { jukebox: 0.7, 'jukebox-smashed': 0.3 }, at: ['wall', 'side'], chance: 0.35,
            skins: { ransacked: { 'jukebox-smashed': 0.75, jukebox: 0.25 } },
          },
          {
            object: 'table-chairs', sheet: 'cabin-furniture', at: 'open', chance: 0.3,
            skins: { ransacked: { 'table-chairs-overturned': 0.7, 'table-chairs': 0.3 } },
          },
        ],
        kitchen: [
          {
            id: 'grill', object: { 'flat-top-grill-horizontal': 0.6, 'flat-top-grill-wrecked-horizontal': 0.4 }, at: 'wall',
            skins: { ransacked: { 'flat-top-grill-wrecked-horizontal': 0.75, 'flat-top-grill-horizontal': 0.25 } },
          },
          {
            object: { fryer: 0.6, 'fryer-wrecked': 0.4 }, at: [{ beside: 'grill' }, 'wall', 'side'],
            skins: { ransacked: { 'fryer-wrecked': 0.75, fryer: 0.25 } },
          },
          {
            object: { 'prep-table-horizontal': 0.6, 'prep-table-ransacked-horizontal': 0.4 }, at: ['wall', 'aisle'], chance: 0.7,
            skins: { ransacked: { 'prep-table-ransacked-horizontal': 0.75, 'prep-table-horizontal': 0.25 } },
          },
          {
            object: { fridge: 0.5, 'fridge-open-broken': 0.5 }, sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.6,
            skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
          },
        ],
        freezer: [
          {
            object: { 'freezer-shelf': 0.6, 'freezer-shelf-looted': 0.4 }, at: 'wall',
            skins: { ransacked: { 'freezer-shelf-looted': 0.75, 'freezer-shelf': 0.25 } },
          },
          ...[0.8, 0.5].map((chance) => ({
            object: { 'freezer-shelf-vertical': 0.6, 'freezer-shelf-looted-vertical': 0.4 }, at: 'side', chance,
            skins: { ransacked: { 'freezer-shelf-looted-vertical': 0.75, 'freezer-shelf-vertical': 0.25 } },
          })),
        ],
      },
    },
    // The scrap shanty (`CONFIG.shantyInteriors`): a bedroll on the dirt, the burn barrel, a trash pile.
    // `shanty-props`: the barrel still lit (gone cold when ransacked), a milk-crate seat, a heap of
    // scavenged cans, a duffel by the bedroll (rifled when ransacked, the bag slashed open).
    shanty: {
      seedSalt: 0xF0F7,
      sheet: 'bunker-props',
      zones: {
        room: [
          { id: 'bed', object: 'sleeping-bag-vertical', at: ['wall', 'side'], chance: { ransacked: 0, default: 1 } },
          { id: 'bed', object: 'sleeping-bag-torn-vertical', sheet: 'shanty-props', at: ['wall', 'side'], chance: { ransacked: 1, default: 0 } },
          {
            id: 'barrel', object: 'burn-barrel-lit', sheet: 'shanty-props', at: ['open', 'side'],
            skins: { ransacked: 'burn-barrel-cold' },
          },
          {
            object: 'duffel-bag', sheet: 'shanty-props', at: [{ beside: 'bed' }, 'side', 'wall'], chance: 0.6,
            skins: { ransacked: 'duffel-bag-rifled' },
          },
          { object: 'milk-crate-seat', sheet: 'shanty-props', at: ['side', 'wall'], chance: { ransacked: 0.3, default: 0.55 } },
          { object: 'cans-pile', sheet: 'shanty-props', at: ['side', 'wall'], chance: 0.45 },
          {
            object: { 'trash-bag-pile-variation-1': 1, 'trash-bag-pile-variation-2': 1 }, sheet: 'junk', at: ['side', 'wall'],
            chance: { ransacked: 0.6, default: 0.2 },
          },
        ],
      },
    },
    // The gun shop (`CONFIG.gunShopInteriors`): the shared `retail-props` set's gun shop pieces. Showroom: a
    // run of glass display counters across the cage partition (smashed in the looted skin), sometimes the
    // register on the end; ammo and camping-gear wall shelves, a side-wall ammo rack, the reused cabin
    // rifle rack, a mannequin in a hunting vest (toppled when looted), now and then a picked-over gondola
    // run. Cage: the gun safes (still shut even when looted: the key-gated prize, art only, no lock),
    // station-furniture gun lockers (pried open when looted), ammo shelving and stock.
    'gun-shop': {
      seedSalt: 0x6F0E,
      sheet: 'retail-props',
      zones: {
        showroom: [
          {
            id: 'counter', object: { 'gun-counter-horizontal': 0.5, 'gun-counter-smashed-horizontal': 0.5 }, at: ['south', 'wall'],
            skins: { looted: { 'gun-counter-smashed-horizontal': 0.85, 'gun-counter-horizontal': 0.15 } },
          },
          {
            id: 'counter2', object: { 'gun-counter-horizontal': 0.5, 'gun-counter-smashed-horizontal': 0.5 }, at: { beside: 'counter' }, chance: 0.8,
            skins: { looted: { 'gun-counter-smashed-horizontal': 0.85, 'gun-counter-horizontal': 0.15 } },
          },
          {
            object: { 'checkout-counter-horizontal': 0.4, 'checkout-counter-looted-horizontal': 0.6 },
            at: [{ beside: 'counter2' }, { beside: 'counter' }], chance: 0.4,
            skins: { looted: { 'checkout-counter-looted-horizontal': 0.85, 'checkout-counter-horizontal': 0.15 } },
          },
          {
            object: { 'ammo-shelf': 0.6, 'ammo-shelf-looted': 0.4 }, at: ['wall', 'side'],
            skins: { looted: { 'ammo-shelf-looted': 0.8, 'ammo-shelf': 0.2 } },
          },
          {
            object: { 'camping-shelf': 0.6, 'camping-shelf-looted': 0.4 }, at: ['wall', 'side'], chance: 0.85,
            skins: { looted: { 'camping-shelf-looted': 0.75, 'camping-shelf': 0.25 } },
          },
          {
            object: { 'ammo-rack': 0.6, 'ammo-rack-looted': 0.4 }, at: 'side', chance: 0.6,
            skins: { looted: { 'ammo-rack-looted': 0.8, 'ammo-rack': 0.2 } },
          },
          { object: 'rifle-rack', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.5 },
          {
            object: 'mannequin-hunting-vest', at: ['open', 'side', 'wall'], chance: 0.75,
            skins: { looted: { 'mannequin-toppled-horizontal': 0.6, 'mannequin-hunting-vest': 0.4 } },
          },
          {
            object: { 'shelf-run-sparse-horizontal': 0.5, 'shelf-run-empty-horizontal': 0.5 }, at: 'aisle', southFirst: true, chance: 0.5,
            skins: { looted: { 'shelf-run-empty-horizontal': 0.5, 'shelf-run-toppled-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.2 } },
          },
        ],
        cage: [
          {
            id: 'safe', object: { 'gun-safe': 0.85, 'gun-safe-open': 0.15 }, at: ['wall', 'side'],
            skins: { looted: { 'gun-safe': 0.7, 'gun-safe-open': 0.3 } },
          },
          {
            object: { 'gun-safe': 0.85, 'gun-safe-open': 0.15 }, at: [{ beside: 'safe' }, 'side'], chance: 0.45,
            skins: { looted: { 'gun-safe': 0.6, 'gun-safe-open': 0.4 } },
          },
          {
            id: 'locker', object: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, sheet: 'station-furniture', at: ['wall', 'side'],
            skins: { looted: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          {
            object: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, sheet: 'station-furniture', at: [{ beside: 'locker' }, 'side'], chance: 0.5,
            skins: { looted: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          {
            object: { 'ammo-shelf': 0.7, 'ammo-shelf-looted': 0.3 }, at: 'wall', chance: 0.6,
            skins: { looted: { 'ammo-shelf-looted': 0.6, 'ammo-shelf': 0.4 } },
          },
          {
            object: { 'ammo-rack': 0.7, 'ammo-rack-looted': 0.3 }, at: 'side', chance: 0.7,
            skins: { looted: { 'ammo-rack-looted': 0.6, 'ammo-rack': 0.4 } },
          },
          { object: { 'stock-rack-sparse': 0.5, 'stock-rack-empty': 0.5 }, at: 'wall', chance: 0.4 },
          { object: 'box-stack', at: ['side', 'wall'], chance: 0.6 },
        ],
      },
    },
    // The gas station kiosk (`CONFIG.kioskInteriors`): the shared `retail-props` set. Register counter and
    // drink cooler against the back wall, one gondola run (mostly the snack shelf) in the middle, a motor
    // oil rack along a side wall, now and then a coffee station; stock in the closet.
    kiosk: {
      seedSalt: 0xF0F6,
      sheet: 'retail-props',
      zones: {
        shop: [
          {
            object: { 'checkout-counter-horizontal': 0.5, 'checkout-counter-looted-horizontal': 0.5 }, at: 'wall',
            skins: { ransacked: { 'checkout-counter-looted-horizontal': 0.8, 'checkout-counter-horizontal': 0.2 } },
          },
          {
            object: { 'drink-cooler': 0.5, 'drink-cooler-broken': 0.5 }, at: ['wall', 'side'],
            skins: { ransacked: { 'drink-cooler-broken': 0.75, 'drink-cooler': 0.25 } },
          },
          {
            object: {
              'snack-shelf-run-horizontal': 0.45, 'snack-shelf-run-looted-horizontal': 0.25,
              'shelf-run-sparse-horizontal': 0.15, 'shelf-run-empty-horizontal': 0.15,
            },
            at: 'aisle', southFirst: true,
            skins: {
              ransacked: {
                'snack-shelf-run-looted-horizontal': 0.4, 'shelf-run-empty-horizontal': 0.25, 'shelf-run-toppled-horizontal': 0.25,
                'snack-shelf-run-horizontal': 0.1,
              },
            },
          },
          {
            object: { 'motor-oil-rack': 0.6, 'motor-oil-rack-looted': 0.4 }, at: ['side', 'wall'], chance: 0.7,
            skins: { ransacked: 'motor-oil-rack-looted' },
          },
          {
            object: 'coffee-station', at: ['wall', 'side'], chance: 0.45,
            skins: { ransacked: { 'coffee-station-ransacked': 0.8, 'coffee-station': 0.2 } },
          },
          { object: 'beer-cases-horizontal', at: ['side', 'wall', 'open'], chance: 0.4 },
        ],
        closet: [
          { object: { 'box-stack': 0.6, 'stock-rack-sparse': 0.2, 'stock-rack-empty': 0.2 }, at: 'wall' },
          { object: 'box-stack', at: ['side', 'wall'], chance: 0.6 },
        ],
      },
    },
    // The motel (`CONFIG.motelInteriors` room + bath, `CONFIG.motelOfficeInteriors` lobby + back).
    // The house bed, nightstand and bathroom plus the `motel-furniture` sheet's TV dresser, suitcase,
    // front desk and soda machine; ransacked / trashed swap in the turned-over pieces.
    motel: {
      seedSalt: 0x3F0E,
      sheet: 'house-furniture',
      zones: {
        room: [
          {
            id: 'bed', object: 'double-bed-vertical', at: 'wall',
            skins: { ransacked: 'double-bed-ransacked-vertical', trashed: 'double-bed-ransacked-vertical' },
          },
          { object: 'nightstand', at: { beside: 'bed' }, chance: 0.85 },
          {
            object: 'dresser-tv-horizontal', sheet: 'motel-furniture', at: 'wall',
            skins: {
              ransacked: { 'dresser-tv-ransacked-horizontal': 0.7, 'dresser-tv-horizontal': 0.3 },
              trashed: 'dresser-tv-ransacked-horizontal',
            },
          },
          {
            object: 'suitcase', sheet: 'motel-furniture', at: ['open', 'wall'], chance: { default: 0.45, trashed: 0.7 },
            skins: { ransacked: 'suitcase-rifled', trashed: 'suitcase-rifled' },
          },
        ],
        // The 2-wide nook has two north-wall cells: now and then a tub, else the toilet and sink.
        bath: [
          { object: 'bathtub-horizontal', at: 'wall', chance: 0.25 },
          { object: 'toilet', at: 'wall' },
          { object: 'bathroom-sink', at: 'wall' },
        ],
        // The soda machine against the wall, then the desk free-standing clear of it.
        lobby: [
          {
            object: { 'vending-machine': 0.8, 'vending-machine-smashed': 0.2 }, sheet: 'motel-furniture', at: 'wall',
            skins: { ransacked: { 'vending-machine-smashed': 0.7, 'vending-machine': 0.3 } },
          },
          {
            object: 'front-desk-horizontal', sheet: 'motel-furniture', at: ['open', 'wall'],
            skins: { ransacked: { 'front-desk-ransacked-horizontal': 0.75, 'front-desk-horizontal': 0.25 } },
          },
          { object: 'wood-chair', sheet: 'cabin-furniture', at: 'wall', chance: 0.4 },
        ],
        // The manager's room: one row under the partition.
        back: [
          { object: 'desk-bean-can-horizontal', sheet: 'bunker-props', at: 'wall' },
          {
            object: 'wood-cabinet', sheet: 'cabin-furniture', at: 'wall',
            skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
          },
          {
            object: 'suitcase', sheet: 'motel-furniture', at: 'wall', chance: 0.4,
            skins: { ransacked: 'suitcase-rifled' },
          },
        ],
      },
    },
    // The storefront (`CONFIG.storefrontInteriors`): front retail floor + stock room, per-shop skins —
    // THE shared `retail-props` set. The skin picks the shop's wall set piece and its gondola goods;
    // stocked / picked-over / knocked-over states are weights, not skins.
    storefront: {
      seedSalt: 0xF0F5,
      sheet: 'retail-props',
      zones: {
        // Along the front wall: the shop's wall piece (the pharmacy's pill shelf with its counter in
        // front), the checkout, a second wall piece; then the gondola aisles in the open floor.
        retail: [
          {
            id: 'shopWall', object: 'vhs-wall-rack', at: 'wall',
            skins: {
              'video-rental': { 'vhs-wall-rack': 0.45, 'vhs-wall-rack-looted': 0.55 },
              pharmacy: { 'pill-shelf': 0.35, 'pill-shelf-looted': 0.65 },
              liquor: { 'bottle-shelf': 0.4, 'bottle-shelf-smashed': 0.6 },
              arcade: { 'arcade-cabinet-row-horizontal': 0.45, 'arcade-cabinet-row-smashed-horizontal': 0.55 },
              'pawn-shop': { 'guitar-wall': 0.4, 'guitar-wall-looted': 0.6 },
              laundromat: { 'dryer-bank-horizontal': 0.4, 'dryer-bank-broken-horizontal': 0.6 },
              office: { copier: 0.4, 'copier-smashed': 0.6 },
            },
          },
          { object: 'pharmacy-counter-horizontal', at: { front: 'shopWall', gap: 1 }, chance: { pharmacy: 1, default: 0 } },
          {
            object: { 'checkout-counter-horizontal': 0.45, 'checkout-counter-looted-horizontal': 0.55 }, at: 'wall',
            chance: { laundromat: 0, office: 0, default: 1 },
            skins: {
              arcade: { 'prize-counter-horizontal': 0.4, 'prize-counter-looted-horizontal': 0.6 },
              'pawn-shop': { 'jewelry-counter-horizontal': 0.4, 'jewelry-counter-smashed-horizontal': 0.6 },
            },
          },
          // The office's front: reception counter, a CRT desk with its chair, filing cabinets.
          {
            object: { 'reception-desk-horizontal': 0.45, 'reception-desk-ransacked-horizontal': 0.55 }, sheet: 'clinic-props', at: 'wall',
            chance: { office: 0.9, default: 0 },
          },
          {
            id: 'officeDesk', object: { 'bullpen-desk-terminal-horizontal': 0.4, 'bullpen-desk-terminal-ransacked-horizontal': 0.6 },
            sheet: 'police-props', at: 'wall', chance: { office: 0.75, default: 0 },
          },
          {
            object: { 'office-chair-facing-north': 0.5, 'office-chair-toppled': 0.5 }, sheet: 'police-props', at: { foot: 'officeDesk' },
            chance: { office: 0.85, default: 0 },
          },
          {
            object: { 'filing-cabinet-metal': 0.4, 'filing-cabinet-metal-ransacked': 0.6 }, sheet: 'station-furniture', at: ['side', 'wall'],
            chance: { office: 0.7, default: 0 },
          },
          {
            object: 'vhs-wall-rack', at: 'wall', chance: { pharmacy: 0, default: 0.8 },
            skins: {
              'video-rental': { 'vhs-wall-rack': 0.4, 'vhs-wall-rack-looted': 0.6 },
              liquor: { 'drink-cooler': 0.35, 'drink-cooler-broken': 0.65 },
              arcade: { 'pinball-machine': 0.45, 'pinball-machine-smashed': 0.55 },
              'pawn-shop': { 'tv-stack': 0.4, 'tv-stack-smashed': 0.6 },
              laundromat: { 'washer-row-horizontal': 0.4, 'washer-row-broken-horizontal': 0.6 },
              office: { 'water-cooler': 0.5, 'water-cooler-tipped': 0.5 },
            },
          },
          // Arcade / laundromat change machine, the pawn shop's tool wall, the laundromat's soap machine.
          { object: { 'change-machine': 0.4, 'change-machine-pried': 0.6 }, at: 'wall', chance: { arcade: 0.8, laundromat: 0.7, default: 0 } },
          { object: { 'pawn-tool-shelf': 0.4, 'pawn-tool-shelf-looted': 0.6 }, at: 'wall', chance: { 'pawn-shop': 0.85, default: 0 } },
          { object: 'rifle-rack', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: { 'pawn-shop': 0.4, default: 0 } },
          { object: { 'soap-vending-machine': 0.4, 'soap-vending-machine-smashed': 0.6 }, at: 'wall', chance: { laundromat: 0.8, default: 0 } },
          {
            object: { 'shelf-run-stocked-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.35, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
            at: 'aisle', southFirst: true,
            skins: {
              pharmacy: { 'medicine-shelf-run-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.35, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
              liquor: { 'liquor-shelf-run-horizontal': 0.35, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
              arcade: { 'arcade-cabinet-row-horizontal': 0.45, 'arcade-cabinet-row-smashed-horizontal': 0.55 },
              'pawn-shop': { 'gun-counter-horizontal': 0.25, 'gun-counter-smashed-horizontal': 0.25, 'jewelry-counter-horizontal': 0.2, 'jewelry-counter-smashed-horizontal': 0.3 },
              laundromat: { 'washer-row-horizontal': 0.4, 'washer-row-broken-horizontal': 0.6 },
              office: { cubicle: 0.45, 'cubicle-ransacked': 0.55 },
            },
          },
          {
            object: { 'shelf-run-sparse-horizontal': 0.4, 'shelf-run-empty-horizontal': 0.35, 'shelf-run-toppled-horizontal': 0.25 },
            at: 'aisle', chance: 0.8,
            skins: {
              pharmacy: { 'medicine-shelf-run-horizontal': 0.25, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.25, 'shelf-run-toppled-horizontal': 0.2 },
              liquor: { 'liquor-shelf-run-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.2 },
              arcade: { 'arcade-cabinet-row-horizontal': 0.35, 'arcade-cabinet-row-smashed-horizontal': 0.65 },
              'pawn-shop': { 'tv-stack': 0.3, 'tv-stack-smashed': 0.4, 'gun-counter-smashed-horizontal': 0.3 },
              laundromat: { 'washer-row-horizontal': 0.35, 'washer-row-broken-horizontal': 0.65 },
              office: { cubicle: 0.4, 'cubicle-ransacked': 0.6 },
            },
          },
          { object: 'new-release-display-horizontal', at: ['open', 'aisle'], chance: { 'video-rental': 0.9, default: 0 } },
          { object: 'return-box', at: ['wall', 'open'], chance: { 'video-rental': 0.75, default: 0 } },
          { object: 'beer-cases-horizontal', at: ['open', 'aisle', 'wall'], chance: { liquor: 0.75, default: 0 } },
          { object: { 'arcade-cabinet': 0.35, 'arcade-cabinet-blue': 0.35, 'arcade-cabinet-smashed': 0.3 }, at: ['wall', 'open'], chance: { arcade: 0.85, default: 0 } },
          { object: { 'arcade-cabinet': 0.3, 'arcade-cabinet-blue': 0.3, 'arcade-cabinet-smashed': 0.4 }, at: ['wall', 'open'], chance: { arcade: 0.6, default: 0 } },
          { object: { 'pinball-machine': 0.4, 'pinball-machine-smashed': 0.6 }, at: ['open', 'aisle'], chance: { arcade: 0.5, default: 0 } },
          { object: { 'folding-table-horizontal': 0.45, 'folding-table-strewn-horizontal': 0.55 }, at: ['open', 'aisle'], chance: { laundromat: 0.85, default: 0 } },
          { object: { 'laundry-cart': 0.5, 'laundry-cart-tipped': 0.5 }, at: ['open', 'aisle'], chance: { laundromat: 0.75, default: 0 } },
          { object: { 'laundry-cart': 0.4, 'laundry-cart-tipped': 0.6 }, at: ['open', 'aisle', 'wall'], chance: { laundromat: 0.4, default: 0 } },
        ],
        // The back room: pallet racks against the partition / back wall, cartons and pallets of stock.
        stock: [
          { object: { 'stock-rack-stocked': 0.3, 'stock-rack-sparse': 0.4, 'stock-rack-empty': 0.3 }, at: 'wall', chance: { office: 0, default: 1 } },
          {
            object: { 'stock-rack-stocked': 0.25, 'stock-rack-sparse': 0.4, 'stock-rack-empty': 0.35 }, at: 'wall', chance: { office: 0, default: 0.8 },
            skins: { arcade: { 'arcade-cabinet-smashed': 0.6, 'arcade-cabinet': 0.4 } },
          },
          { object: 'box-pallet-horizontal', at: ['wall', 'open'], chance: 0.6, skins: { liquor: 'beer-cases-horizontal' } },
          { object: 'box-stack', at: ['side', 'wall'], chance: 0.7 },
          // The pawn shop's back-room safe; the office's records room of filing cabinets.
          { object: { 'gun-safe': 0.4, 'gun-safe-open': 0.6 }, at: 'wall', chance: { 'pawn-shop': 0.6, default: 0 } },
          {
            object: { 'filing-cabinet-bank-horizontal': 0.35, 'filing-cabinet-bank-ransacked-horizontal': 0.65 }, sheet: 'command-props', at: 'wall',
            chance: { office: 0.95, default: 0 },
          },
          {
            object: { 'filing-cabinet-metal': 0.35, 'filing-cabinet-metal-ransacked': 0.65 }, sheet: 'station-furniture', at: ['wall', 'side'],
            chance: { office: 0.8, default: 0 },
          },
          {
            object: { 'filing-cabinet-metal': 0.35, 'filing-cabinet-metal-ransacked': 0.65 }, sheet: 'station-furniture', at: ['side', 'wall'],
            chance: { office: 0.5, default: 0 },
          },
        ],
      },
    },
    house: {
      seedSalt: 0xF0E1,
      sheet: 'house-furniture',
      zones: {
        living: [
          {
            id: 'couch', object: 'couch-horizontal', at: 'wall',
            skins: { ransacked: { 'couch-overturned-horizontal': 0.6, 'couch-horizontal': 0.4 } },
          },
          {
            object: 'coffee-table-horizontal', at: { front: 'couch', gap: 1 }, chance: 0.8,
            skins: { ransacked: { 'coffee-table-overturned-horizontal': 0.6, 'coffee-table-horizontal': 0.4 } },
          },
          {
            object: 'crt-tv-stand-horizontal', at: ['wall', 'open'],
            skins: { ransacked: { 'crt-tv-stand-empty-horizontal': 0.7, 'crt-tv-stand-horizontal': 0.3 } },
          },
          { object: 'crt-tv-smashed', at: 'open', chance: { ransacked: 0.6, default: 0 } },
          {
            object: 'bookshelf', at: 'wall', chance: 0.45,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
          },
        ],
        bedroom: [
          {
            id: 'bed', object: 'double-bed-vertical', at: 'wall',
            skins: { ransacked: 'double-bed-ransacked-vertical' },
          },
          { object: 'nightstand', at: { beside: 'bed' }, chance: 0.8 },
          {
            object: 'dresser-horizontal', at: 'wall',
            skins: { ransacked: { 'dresser-ransacked-horizontal': 0.6, 'dresser-overturned-horizontal': 0.4 } },
          },
          {
            object: 'bookshelf', at: 'wall', chance: 0.3,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
          },
        ],
        // One counter run along the wall: the pieces share a row and stand flush in scan order.
        kitchen: [
          {
            object: { fridge: 0.75, 'fridge-open-broken': 0.25 }, at: 'wall',
            skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
          },
          { object: 'kitchen-counter-sink-horizontal', at: 'wall' },
          { object: 'stove', at: 'wall' },
          { object: 'kitchen-counter-horizontal', at: 'wall', chance: 0.7 },
        ],
        // Bathrooms are small: a tub most times, else room for the toilet and sink both.
        bathroom: [
          { object: 'bathtub-horizontal', at: 'wall', chance: 0.7 },
          { object: 'toilet', at: 'wall' },
          { object: 'bathroom-sink', at: 'wall' },
        ],
      },
    },
    // The two-story house's upstairs (`CONFIG.houseUpstairsInteriors`): the house bed, nightstand,
    // dresser, bookshelf and bathroom, plus the `house-upstairs-props` kid bedroom and landing pieces.
    // The landing's stair well is kept clear by `closed`; its other pieces hug the walls.
    'house-upstairs': {
      seedSalt: 0xF0E2,
      sheet: 'house-upstairs-props',
      zones: {
        bedroom: [
          {
            id: 'bed', object: 'double-bed-vertical', sheet: 'house-furniture', at: 'wall',
            skins: { ransacked: 'double-bed-ransacked-vertical' },
          },
          { object: 'nightstand', sheet: 'house-furniture', at: { beside: 'bed' }, chance: 0.8 },
          {
            object: 'dresser-horizontal', sheet: 'house-furniture', at: ['wall', 'side'],
            skins: { ransacked: { 'dresser-ransacked-horizontal': 0.6, 'dresser-overturned-horizontal': 0.4 } },
          },
          {
            object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.3,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, bookshelf: 0.2 } },
          },
          {
            object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.35,
            skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
          },
        ],
        kids: [
          {
            id: 'bed', object: 'kid-bed-vertical', at: ['wall', 'side'],
            skins: { ransacked: 'kid-bed-ransacked-vertical' },
          },
          {
            object: { 'toy-chest': 0.6, 'toy-chest-open': 0.4 }, at: [{ beside: 'bed' }, 'wall', 'side'], chance: 0.85,
            skins: { ransacked: { 'toy-chest-ransacked': 0.6, 'toy-chest-open': 0.4 } },
          },
          {
            object: 'kid-desk-horizontal', at: 'wall', chance: 0.6,
            skins: { ransacked: { 'kid-desk-ransacked-horizontal': 0.75, 'kid-desk-horizontal': 0.25 } },
          },
          {
            object: 'rocking-horse', at: ['side', 'open'], chance: 0.45,
            skins: { ransacked: { 'rocking-horse-toppled': 0.7, 'rocking-horse': 0.3 } },
          },
          { object: 'toy-pile', at: ['open', 'side', 'wall'], chance: { ransacked: 0.8, default: 0.45 } },
          {
            object: 'bookshelf', sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.25,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, bookshelf: 0.2 } },
          },
        ],
        // The attic ladder down from its ceiling hatch, a linen cupboard, the hall table, a hamper.
        landing: [
          {
            object: 'attic-ladder', at: ['wall', 'side'], chance: 0.6,
            skins: { ransacked: { 'attic-ladder-broken': 0.6, 'attic-ladder': 0.4 }, boarded: { 'attic-ladder-broken': 0.3, 'attic-ladder': 0.7 } },
          },
          {
            object: 'linen-cabinet', at: ['side', 'wall'], chance: 0.6,
            skins: { ransacked: { 'linen-cabinet-ransacked': 0.75, 'linen-cabinet': 0.25 } },
          },
          {
            object: 'hall-table', at: ['side', 'wall'], chance: 0.55,
            skins: { ransacked: { 'hall-table-toppled': 0.65, 'hall-table': 0.35 } },
          },
          {
            object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.25,
            skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
          },
        ],
        bathroom: [
          { object: 'bathtub-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.7 },
          { object: 'toilet', sheet: 'house-furniture', at: ['wall', 'side'] },
          { object: 'bathroom-sink', sheet: 'house-furniture', at: ['wall', 'side'] },
          {
            object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.3,
            skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
          },
        ],
      },
    },
    // The farmhouse (`CONFIG.farmhouseInteriors`): the house bed, kitchen run and bath, the cabin's wood
    // stove and cupboard, the cellar's preserve-jar shelf as the kitchen's canning shelf; the living room
    // is a dining room round the big table.
    farmhouse: {
      seedSalt: 0xF0E5,
      sheet: 'house-furniture',
      zones: {
        living: [
          {
            object: 'farmhouse-table-horizontal', sheet: 'farmhouse-furniture', at: ['open', 'aisle', 'wall'],
            skins: { ransacked: { 'farmhouse-table-overturned-horizontal': 0.6, 'farmhouse-table-horizontal': 0.4 } },
          },
          { id: 'stove', object: 'wood-stove', sheet: 'cabin-furniture', at: 'wall' },
          { object: 'firewood-pile', sheet: 'cabin-furniture', at: { beside: 'stove' }, chance: 0.6 },
          {
            object: 'couch-horizontal', at: 'wall', chance: 0.6,
            skins: { ransacked: { 'couch-overturned-horizontal': 0.6, 'couch-horizontal': 0.4 } },
          },
          {
            object: 'crt-tv-stand-horizontal', at: 'wall', chance: 0.35,
            skins: { ransacked: { 'crt-tv-stand-empty-horizontal': 0.7, 'crt-tv-stand-horizontal': 0.3 } },
          },
          {
            object: 'bookshelf', at: 'wall', chance: 0.35,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
          },
        ],
        bedroom: [
          {
            id: 'bed', object: 'double-bed-vertical', at: 'wall',
            skins: { ransacked: 'double-bed-ransacked-vertical' },
          },
          { object: 'nightstand', at: { beside: 'bed' }, chance: 0.7 },
          {
            object: 'wood-cabinet', sheet: 'cabin-furniture', at: 'wall',
            skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
          },
        ],
        // The counter run along the wall, then the canning shelf down a side wall and the pantry shelf.
        kitchen: [
          {
            object: { fridge: 0.6, 'fridge-open-broken': 0.4 }, at: 'wall',
            skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
          },
          { object: 'kitchen-counter-sink-horizontal', at: 'wall' },
          { object: 'stove', at: 'wall' },
          { object: 'preserve-shelf-vertical', sheet: 'cellar-props', at: ['side', 'wall'], chance: 0.85 },
          {
            object: 'pantry-shelf', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.6,
            skins: { ransacked: 'pantry-shelf-looted' },
          },
        ],
        bathroom: [
          { object: 'bathtub-horizontal', at: 'wall', chance: 0.6 },
          { object: 'toilet', at: 'wall' },
          { object: 'bathroom-sink', at: 'wall' },
        ],
      },
    },
    // The trailer's strip (`CONFIG.trailerInteriors`): kitchenette, living, bed — the `trailer-furniture`
    // sheet plus the house sink counter and stove. `rusted` swaps in the broken / ransacked pieces.
    trailer: {
      seedSalt: 0xF0E2,
      sheet: 'trailer-furniture',
      zones: {
        // One kitchenette run along the north wall, flush in scan order.
        kitchen: [
          { object: 'mini-fridge', at: 'wall', skins: { rusted: { 'mini-fridge-open': 0.6, 'mini-fridge': 0.4 } } },
          { object: 'kitchenette-counter-horizontal', at: 'wall' },
          { object: 'kitchen-counter-sink-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.6 },
          { object: 'stove', sheet: 'house-furniture', at: 'wall', chance: 0.5 },
        ],
        // Either side of the front door: the box TV on its cabinet, the fold-down table.
        living: [
          {
            object: 'counter-box-tv-horizontal', at: ['wall', 'open'],
            skins: { rusted: { 'counter-box-tv-smashed-horizontal': 0.6, 'counter-box-tv-horizontal': 0.4 } },
          },
          {
            object: 'fold-down-table-horizontal', at: 'wall',
            skins: { rusted: { 'fold-down-table-collapsed-horizontal': 0.5, 'fold-down-table-horizontal': 0.5 } },
          },
        ],
        bedroom: [
          { id: 'bed', object: 'narrow-bed-vertical', at: 'wall', skins: { rusted: { 'narrow-bed-ransacked-vertical': 0.7, 'narrow-bed-vertical': 0.3 } } },
          {
            object: 'plastic-cabinet', at: [{ beside: 'bed' }, 'wall'], chance: 0.85,
            skins: { rusted: { 'plastic-cabinet-ransacked': 0.6, 'plastic-cabinet': 0.4 } },
          },
          { object: 'plastic-cabinet', at: 'wall', chance: 0.35, skins: { rusted: 'plastic-cabinet-ransacked' } },
        ],
      },
    },
    // The log cabin (`CONFIG.cabinInteriors`): main room, tiny bedroom, pantry nook.
    cabin: {
      seedSalt: 0xF0E3,
      sheet: 'cabin-furniture',
      zones: {
        living: [
          { id: 'stove', object: 'wood-stove', at: 'wall' },
          { object: 'firewood-pile', at: [{ beside: 'stove' }, 'wall'], chance: 0.85 },
          { object: 'single-bed-vertical', at: 'wall', skins: { ransacked: 'single-bed-ransacked-vertical' } },
          {
            object: 'table-chairs', at: 'open',
            skins: { ransacked: { 'table-chairs-overturned': 0.7, 'table-chairs': 0.3 } },
          },
          { object: 'record-player-stand', at: ['wall', 'open'] },
          { object: 'rifle-rack', at: 'wall', chance: 0.7 },
          {
            object: 'bookshelf', sheet: 'house-furniture', at: 'wall', chance: 0.3,
            skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
          },
        ],
        // 3x4: the bed and a cupboard along the north wall, the pier-gap rows left clear.
        bedroom: [
          { object: 'single-bed-vertical', at: 'wall', skins: { ransacked: 'single-bed-ransacked-vertical' } },
          {
            object: 'wood-cabinet', at: 'wall',
            skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
          },
        ],
        // Two wall cells beside the partition doorway: the pantry shelf, then a cupboard or sacks.
        pantry: [
          { object: 'pantry-shelf', at: 'wall', skins: { ransacked: 'pantry-shelf-looted' } },
          {
            object: { 'wood-cabinet': 0.6, 'grain-sacks': 0.4 }, at: 'wall',
            skins: { ransacked: { 'wood-cabinet-ransacked': 0.6, 'grain-sacks': 0.4 } },
          },
        ],
        // The side shed (`cabin-shed` floorplan): the workbench under the pegboard, the saw rack,
        // firewood and the chopping block, yard junk down the side walls.
        shed: [
          {
            object: 'workbench-horizontal', sheet: 'garage-props', at: 'wall',
            skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
          },
          {
            object: 'tool-rack-saws-horizontal', at: 'wall', chance: 0.8,
            skins: { ransacked: { 'tool-rack-saws-empty-horizontal': 0.7, 'tool-rack-saws-horizontal': 0.3 } },
          },
          { object: 'firewood-stack-horizontal', sheet: 'woods-props', at: ['wall', 'side'] },
          { object: 'chopping-block-axe', sheet: 'woods-props', at: ['open', 'side'], chance: 0.8 },
          { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', southFirst: true, chance: 0.5 },
          { object: 'gas-can', sheet: 'garage-props', at: 'side', southFirst: true, chance: 0.4 },
        ],
      },
    },
    // The barracks (`CONFIG.barracksInteriors`): THE shared military furniture set (station-furniture's
    // military pieces). The bunks hall's bunk rows head to the north wall and to the south wall, a
    // footlocker at each bunk's end (a prop: loot stays the wall containers), wall lockers between
    // bunks and in banks, the arms rack and gun locker; the CO office's desk, chair, flag and filing
    // cabinets; the supply closet's emptied arms rack, gun locker and shelving.
    barracks: {
      seedSalt: 0xBA23,
      sheet: 'station-furniture',
      zones: {
        bunks: [
          { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk1' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
          { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'bunk2' }, 'wall'], chance: 0.85, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'locker2', object: 'wall-locker', at: { beside: 'bunk3' }, chance: 0.4, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
          { id: 'bunk4', object: 'bunk-bed-vertical', at: [{ beside: 'locker2' }, { beside: 'bunk3' }, 'wall'], chance: 0.6, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk4' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          // the second row, heads to the south wall
          { id: 'sbunk1', object: 'bunk-bed-head-south-vertical', at: 'south', skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'sbunk1' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'sbunk2', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'sbunk1' }, 'south'], skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'sbunk2' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'slocker', object: 'wall-locker', at: { beside: 'sbunk2' }, chance: 0.4, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
          { id: 'sbunk3', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'slocker' }, { beside: 'sbunk2' }, 'south'], chance: 0.8, skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'sbunk3' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'sbunk4', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'sbunk3' }, 'south'], chance: 0.5, skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'sbunk4' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          {
            object: 'wall-locker-bank', at: ['side', 'wall', 'south'], chance: 0.7,
            skins: { abandoned: { 'wall-locker-bank': 0.75, 'wall-locker-bank-open': 0.25 }, ransacked: { 'wall-locker-bank-open': 0.8, 'wall-locker-bank': 0.2 } },
          },
          {
            object: 'arms-rack', at: ['wall', 'south', 'side'], chance: 0.5,
            skins: { abandoned: { 'arms-rack': 0.7, 'arms-rack-rifle': 0.3 }, ransacked: { 'arms-rack': 0.85, 'arms-rack-rifle': 0.15 } },
          },
          {
            object: 'gun-locker', at: ['side', 'wall'], chance: 0.4,
            skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          { object: 'folding-chair-steel', at: 'open', chance: { abandoned: 0.3, ransacked: 0.5 }, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
        ],
        office: [
          {
            id: 'desk', object: 'co-desk-horizontal', at: 'wall',
            skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } },
          },
          { object: 'folding-chair-steel', at: { foot: 'desk' }, chance: 0.85, skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } } },
          {
            object: 'flag-stand', at: [{ beside: 'desk' }, 'wall', 'side'],
            skins: { abandoned: { 'flag-stand': 0.85, 'flag-stand-toppled': 0.15 }, ransacked: { 'flag-stand-toppled': 0.7, 'flag-stand': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', at: [{ beside: 'desk' }, 'wall', 'side'],
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
        supply: [
          {
            object: 'arms-rack', at: ['wall', 'south'],
            skins: { abandoned: { 'arms-rack': 0.7, 'arms-rack-rifle': 0.3 }, ransacked: { 'arms-rack': 0.85, 'arms-rack-rifle': 0.15 } },
          },
          {
            object: 'gun-locker', at: ['side', 'wall', 'south'], chance: 0.8,
            skins: { abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side', chance: 0.7,
            skins: { ransacked: 'shelving-rack-sparse-vertical' },
          },
        ],
      },
    },
    // The mess hall (`CONFIG.messHallInteriors`), from the `mess-props` sheet: the serving line under the
    // serving window by the kitchen pier (`at: { lore }`), the tray stack and coffee urn beside it, long mess
    // tables with benches in rows off the door's column, a stray steel chair; the kitchen's range and steam
    // kettles on the wall, the diner's grill / prep table and the house fridge; the walk-in pantry's canned-goods
    // shelving (loot stays the wall containers). Ransacked swaps in the looted / overturned / wrecked twins.
    'mess-hall': {
      seedSalt: 0x3E56,
      sheet: 'mess-props',
      zones: {
        mess: [
          {
            id: 'line', object: { 'serving-line-vertical': 0.5, 'serving-line-horizontal': 0.5 },
            at: [{ lore: ['serving_window', 'serving_window_shuttered'] }, 'side', 'wall'],
            skins: {
              abandoned: { 'serving-line-vertical': 0.4, 'serving-line-horizontal': 0.4, 'serving-line-looted-vertical': 0.1, 'serving-line-looted-horizontal': 0.1 },
              ransacked: { 'serving-line-looted-vertical': 0.4, 'serving-line-looted-horizontal': 0.4, 'serving-line-vertical': 0.1, 'serving-line-horizontal': 0.1 },
            },
          },
          {
            id: 'trays', object: 'tray-stack', at: [{ beside: 'line' }, { front: 'line', gap: 0 }, 'wall'], chance: 0.85,
            skins: { ransacked: { 'tray-stack-scattered': 0.7, 'tray-stack': 0.3 } },
          },
          {
            object: 'coffee-urn', at: [{ beside: 'trays' }, { beside: 'line' }, 'wall', 'side'], chance: 0.6,
            skins: { ransacked: { 'coffee-urn-toppled': 0.7, 'coffee-urn': 0.3 } },
          },
          ...[1, 0.95, 0.85, 0.6].map((chance) => ({
            object: 'mess-table-horizontal', at: 'aisle', doorColumn: 'off', chance,
            skins: {
              abandoned: { 'mess-table-horizontal': 0.8, 'mess-table-ransacked-horizontal': 0.2 },
              ransacked: { 'mess-table-ransacked-horizontal': 0.45, 'mess-table-overturned-horizontal': 0.4, 'mess-table-horizontal': 0.15 },
            },
          })),
          { object: 'tray-stack-scattered', at: 'open', chance: { ransacked: 0.5, default: 0 } },
          { object: 'folding-chair-steel', sheet: 'station-furniture', at: 'open', chance: { abandoned: 0.25, ransacked: 0.5 }, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
        ],
        kitchen: [
          {
            id: 'range', object: 'range-horizontal', at: 'wall',
            skins: { abandoned: { 'range-horizontal': 0.8, 'range-wrecked-horizontal': 0.2 }, ransacked: { 'range-wrecked-horizontal': 0.75, 'range-horizontal': 0.25 } },
          },
          {
            id: 'kettle', object: 'steam-kettle', at: [{ beside: 'range' }, 'wall', 'side'],
            skins: { abandoned: { 'steam-kettle': 0.8, 'steam-kettle-wrecked': 0.2 }, ransacked: { 'steam-kettle-wrecked': 0.75, 'steam-kettle': 0.25 } },
          },
          {
            object: 'steam-kettle', at: [{ beside: 'kettle' }, { beside: 'range' }], chance: 0.5,
            skins: { abandoned: { 'steam-kettle': 0.8, 'steam-kettle-wrecked': 0.2 }, ransacked: { 'steam-kettle-wrecked': 0.75, 'steam-kettle': 0.25 } },
          },
          {
            object: { 'flat-top-grill-horizontal': 0.6, 'flat-top-grill-wrecked-horizontal': 0.4 }, sheet: 'diner-props', at: ['wall', 'aisle'], chance: 0.4,
            skins: { ransacked: { 'flat-top-grill-wrecked-horizontal': 0.75, 'flat-top-grill-horizontal': 0.25 } },
          },
          {
            object: { 'prep-table-horizontal': 0.6, 'prep-table-ransacked-horizontal': 0.4 }, sheet: 'diner-props', at: ['aisle', 'wall'], chance: 0.7,
            skins: { ransacked: { 'prep-table-ransacked-horizontal': 0.75, 'prep-table-horizontal': 0.25 } },
          },
          {
            object: { fridge: 0.5, 'fridge-open-broken': 0.5 }, sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.4,
            skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
          },
        ],
        pantry: [
          {
            object: 'pantry-shelf', at: 'wall', chance: 0.85,
            skins: { abandoned: { 'pantry-shelf': 0.8, 'pantry-shelf-looted': 0.2 }, ransacked: { 'pantry-shelf-looted': 0.75, 'pantry-shelf': 0.25 } },
          },
          ...[1, 0.6].map((chance) => ({
            object: 'pantry-shelf-vertical', at: 'side', chance,
            skins: { abandoned: { 'pantry-shelf-vertical': 0.8, 'pantry-shelf-looted-vertical': 0.2 }, ransacked: { 'pantry-shelf-looted-vertical': 0.75, 'pantry-shelf-vertical': 0.25 } },
          })),
        ],
      },
    },
    // The armory (`CONFIG.armoryInteriors`), from the `armory-props` sheet: the issue strip's armorer's bench, a
    // sign-out desk (the ranger station's logbook desk) and a gun locker by the door; the cage's rifle and
    // launcher racks along the partition, a grenade locker and a gun safe on the side walls, an ammo can pallet
    // or the military crate stacks (`quonset-props`) on the south wall — sealed racks full (the payoff),
    // abandoned mixed, ransacked mostly stripped. Few enough pieces to leave the walls for the containers.
    armory: {
      seedSalt: 0xA2F1,
      sheet: 'armory-props',
      clearDoorways: true,
      zones: {
        issue: [
          {
            object: 'armorer-bench-horizontal', at: 'wall', doorColumn: 'off', chance: 0.85,
            skins: { abandoned: { 'armorer-bench-horizontal': 0.7, 'armorer-bench-ransacked-horizontal': 0.3 }, ransacked: { 'armorer-bench-ransacked-horizontal': 0.8, 'armorer-bench-horizontal': 0.2 } },
          },
          {
            object: 'ranger-desk-logbook-horizontal', sheet: 'station-furniture', at: 'wall', doorColumn: 'off', chance: 0.2,
            skins: { ransacked: { 'ranger-desk-logbook-ransacked-horizontal': 0.8, 'ranger-desk-logbook-horizontal': 0.2 } },
          },
          {
            object: 'gun-locker', sheet: 'station-furniture', at: 'side', chance: 0.4,
            skins: { sealed: 'gun-locker', abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
          },
        ],
        cage: [
          {
            id: 'rack', object: 'rifle-rack-full-horizontal', at: 'wall',
            skins: { abandoned: { 'rifle-rack-full-horizontal': 0.55, 'rifle-rack-empty-horizontal': 0.45 }, ransacked: { 'rifle-rack-empty-horizontal': 0.85, 'rifle-rack-full-horizontal': 0.15 } },
          },
          {
            object: 'launcher-rack-horizontal', at: [{ beside: 'rack' }, 'wall'], chance: 0.7,
            skins: { abandoned: { 'launcher-rack-horizontal': 0.5, 'launcher-rack-empty-horizontal': 0.5 }, ransacked: { 'launcher-rack-empty-horizontal': 0.9, 'launcher-rack-horizontal': 0.1 } },
          },
          {
            object: 'rifle-rack-full-horizontal', at: [{ beside: 'rack' }, 'wall'], chance: 0.3,
            skins: { abandoned: { 'rifle-rack-full-horizontal': 0.45, 'rifle-rack-empty-horizontal': 0.55 }, ransacked: { 'rifle-rack-empty-horizontal': 0.9, 'rifle-rack-full-horizontal': 0.1 } },
          },
          {
            object: 'grenade-locker', at: 'side', chance: 0.7,
            skins: { abandoned: { 'grenade-locker': 0.5, 'grenade-locker-looted': 0.5 }, ransacked: { 'grenade-locker-looted': 0.85, 'grenade-locker': 0.15 } },
          },
          {
            object: 'gun-safe', sheet: 'retail-props', at: 'side', chance: 0.4,
            skins: { sealed: 'gun-safe', abandoned: { 'gun-safe': 0.7, 'gun-safe-open': 0.3 }, ransacked: { 'gun-safe-open': 0.7, 'gun-safe': 0.3 } },
          },
          {
            object: 'ammo-can-pallet-horizontal', at: 'south', chance: 0.55,
            skins: { abandoned: { 'ammo-can-pallet-horizontal': 0.6, 'ammo-can-pallet-looted-horizontal': 0.4 }, ransacked: { 'ammo-can-pallet-looted-horizontal': 0.85, 'ammo-can-pallet-horizontal': 0.15 } },
          },
          {
            object: 'supply-crate-stack-small', sheet: 'quonset-props', at: 'south', chance: 0.3,
            skins: { sealed: { 'supply-crate-stack-small': 0.5, 'ammo-crate-single': 0.5 }, abandoned: { 'supply-crate-stack-small': 0.5, 'ammo-crate-single': 0.5 }, ransacked: { 'ammo-crate-single': 1 } },
          },
        ],
      },
    },
    // The radio shack (`CONFIG.radioShackInteriors`), from the `comms-props` sheet: the comms desk (stacked
    // radio sets, headset, the open transmission log; art only) and the police bullpen's CRT terminal desk
    // on the north wall, the operator's steel chair at the desk's foot (knocked over mid-transmission),
    // equipment racks down the sides (still lit when abandoned, gutted when ransacked), a CRT terminal
    // stand and a filing cabinet.
    'radio-shack': {
      seedSalt: 0x2AD3,
      sheet: 'comms-props',
      zones: {
        comms: [
          {
            id: 'desk', object: 'comms-desk-horizontal', at: 'wall',
            skins: { abandoned: { 'comms-desk-horizontal': 0.85, 'comms-desk-smashed-horizontal': 0.15 }, ransacked: { 'comms-desk-smashed-horizontal': 0.75, 'comms-desk-horizontal': 0.25 } },
          },
          { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'desk' }, chance: 0.9, skins: { abandoned: { 'folding-chair-steel-toppled': 0.65, 'folding-chair-steel': 0.35 }, ransacked: { 'folding-chair-steel-toppled': 0.85, 'folding-chair-steel': 0.15 } } },
          {
            object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: [{ beside: 'desk' }, 'wall'], chance: 0.6,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
          },
          ...[1, 0.7].map((chance) => ({
            object: 'equipment-rack', at: 'side', chance,
            skins: { abandoned: { 'equipment-rack': 0.45, 'equipment-rack-lit': 0.4, 'equipment-rack-gutted': 0.15 }, ransacked: { 'equipment-rack-gutted': 0.7, 'equipment-rack': 0.3 } },
          })),
          {
            object: 'crt-terminal-stand', at: ['side', 'wall'], chance: 0.6,
            skins: { ransacked: { 'crt-terminal-stand-smashed': 0.75, 'crt-terminal-stand': 0.25 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.8,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
      },
    },
    // The pump house / substation (`CONFIG.pumpHouseInteriors`), from the shared `utility-props`: the pump machinery
    // block as the centrepiece, the diesel generator (abandoned: mostly broken, some still running; ransacked: broken —
    // static props, no repair mechanic), a gauge panel and valve stations on the walls, spare-parts crates, garage
    // spares. The substation's transformer bay (2 floor rows behind the cage): a pad-mount transformer and a
    // switchgear cabinet on a side wall, valve stations against the cage, a crate at the back.
    // The sewers (`networks.sewers`): valve stations, gauges and pipe runs in the junctions and chambers, washed-up
    // trash and scrap, rusty drums; crew spare parts and junk in the dead-end alcoves. Nothing in a
    // tunnel: its ledges beside the channel are one cell wide.
    // Level 3 — Experiment labs (`networks['lab-l3']`, `labL3Interiors` rooms): placeholders until the World Object pass.
    'lab-l3': { seedSalt: 0x3E1A3, sheet: 'medical-props', zones: {} },
    'lab-l3-rooms': { seedSalt: 0x3E1A4, sheet: 'clinic-props', zones: {} },
    // Level 2 — Research offices (`networks['lab-l2']` and its rooms), from the `lab-office-props` sheet. Corridors
    // stay clear (2 wide); the junction lobbies get the water cooler, coffee cart, copier, a filing bank, a dead
    // ficus; the dead-end nooks a filing bank / archive shelf / cooler (they are loot nooks: few pieces).
    'lab-l2': {
      seedSalt: 0x12EE0,
      sheet: 'lab-office-props',
      clearDoorways: true,
      zones: {
        junction: [
          { object: 'water-cooler', sheet: 'retail-props', at: ['side', 'wall'], scatter: true, chance: 0.55, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
          { object: 'coffee-cart', at: ['wall', 'side'], scatter: true, chance: 0.5, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
          { object: 'copier', sheet: 'retail-props', at: 'wall', scatter: true, chance: 0.35, skins: { ransacked: { 'copier-smashed': 0.75, copier: 0.25 } } },
          {
            object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', scatter: true, chance: 0.45,
            skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
          },
          ...[0.55, 0.3].map((chance) => ({ object: 'office-plant-dead', at: ['side', 'wall'], scatter: true, chance, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } })),
          { object: 'printer-stand', at: ['side', 'wall'], scatter: true, chance: 0.2, skins: { ransacked: 'printer-stand-smashed' } },
        ],
        alcove: [
          {
            object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', scatter: true, chance: 0.35,
            skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
          },
          { object: 'archive-shelf-vertical', at: 'side', scatter: true, chance: 0.25, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
          { object: 'water-cooler', sheet: 'retail-props', at: ['wall', 'side'], scatter: true, chance: 0.2, skins: { ransacked: 'water-cooler-tipped' } },
        ],
      },
    },
    // The records room (`labRecordsInteriors`): the research-paper jackpot — security filing banks (command-props)
    // and archive shelves along the north wall, side-wall shelves, a reading desk on the south wall with its chair,
    // a printer; the file vault a safe and one shelf (its walls stay the loot). Ransacked rifled / spilt.
    'lab-records': {
      seedSalt: 0x12EE1,
      sheet: 'lab-office-props',
      clearDoorways: true,
      zones: {
        records: [
          ...[1, 1].map((chance) => ({
            object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', chance,
            skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
          })),
          { object: 'archive-shelf-horizontal', at: 'wall', chance: 0.65, skins: { ransacked: { 'archive-shelf-ransacked-horizontal': 0.75, 'archive-shelf-horizontal': 0.25 } } },
          {
            object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', chance: 0.6,
            skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
          },
          ...[0.65, 0.35].map((chance) => ({
            object: 'archive-shelf-vertical', at: 'side', chance, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } },
          })),
          {
            id: 'desk', object: 'research-desk-horizontal', at: ['south', 'wall'], doorColumn: 'off', chance: 0.6,
            skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } },
          },
          { object: 'office-chair', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.8, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
          { object: 'printer-stand', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
        ],
        vault: [
          {
            object: 'office-safe', sheet: 'command-props', at: ['wall', 'side'], chance: 0.7,
            skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
          },
          { object: 'archive-shelf-vertical', at: 'side', chance: 0.4, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
        ],
      },
    },
    // The computer room (`labServersInteriors`): rows of server cabinets out on the raised floor (`aisle`), single
    // cabinets and tape drives on the north wall, a printer and a CRT stand; the control booth's operator console
    // on its north wall with a chair, a tape drive, a filing cabinet. Abandoned half dark, ransacked gutted /
    // smashed, lockdown still running on emergency power.
    'lab-servers': {
      seedSalt: 0x12EE2,
      sheet: 'lab-office-props',
      clearDoorways: true,
      zones: {
        servers: [
          ...[1, 0.9, 0.55].map((chance) => ({
            object: 'server-rack-row-horizontal', at: 'aisle', doorColumn: 'off', chance,
            skins: {
              abandoned: { 'server-rack-row-dead-horizontal': 0.55, 'server-rack-row-horizontal': 0.45 },
              ransacked: { 'server-rack-row-gutted-horizontal': 0.6, 'server-rack-row-dead-horizontal': 0.4 },
              lockdown: { 'server-rack-row-horizontal': 0.85, 'server-rack-row-dead-horizontal': 0.15 },
            },
          })),
          ...[0.8, 0.5].map((chance) => ({
            object: 'server-rack', at: 'wall', chance,
            skins: { abandoned: { 'server-rack-dead': 0.55, 'server-rack': 0.45 }, ransacked: { 'server-rack-gutted': 0.65, 'server-rack-dead': 0.35 } },
          })),
          ...[0.75, 0.4].map((chance) => ({ object: 'tape-drive', at: 'wall', chance, skins: { ransacked: { 'tape-drive-smashed': 0.7, 'tape-drive': 0.3 } } })),
          { object: 'printer-stand', at: ['side', 'wall'], chance: 0.35, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
          { object: 'crt-terminal-stand', sheet: 'comms-props', at: 'side', chance: 0.35, skins: { ransacked: { 'crt-terminal-stand-smashed': 0.7, 'crt-terminal-stand': 0.3 } } },
        ],
        control: [
          {
            id: 'console', object: 'control-console-horizontal', at: 'wall', chance: 0.95,
            skins: {
              abandoned: { 'control-console-horizontal': 0.85, 'control-console-smashed-horizontal': 0.15 },
              ransacked: { 'control-console-smashed-horizontal': 0.8, 'control-console-horizontal': 0.2 },
              lockdown: 'control-console-lit-horizontal',
            },
          },
          { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85, skins: { ransacked: { 'office-chair-toppled': 0.65, 'office-chair-facing-north': 0.35 } } },
          { object: 'tape-drive', at: ['side', 'wall'], chance: 0.4, skins: { ransacked: { 'tape-drive-smashed': 0.7, 'tape-drive': 0.3 } } },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: 'side', chance: 0.4, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
        ],
      },
    },
    // The meeting room (`labMeetingInteriors`): the long conference table and its six chairs in the middle of the
    // room (overturned as a barricade when ransacked), a rolling whiteboard of formulas, the slide projector cart,
    // a coffee cart, a water cooler, a dead ficus. The north wall stays clear for the zombie-design posters.
    'lab-meeting': {
      seedSalt: 0x12EE3,
      sheet: 'lab-office-props',
      clearDoorways: true,
      zones: {
        meeting: [
          {
            object: 'conference-table-horizontal', at: 'open', doorColumn: 'off', chance: 0.95,
            skins: { ransacked: { 'conference-table-overturned-horizontal': 0.7, 'conference-table-horizontal': 0.3 } },
          },
          { object: 'whiteboard-stand', at: ['side', 'south'], chance: 0.75, skins: { ransacked: { 'whiteboard-stand-toppled-horizontal': 0.6, 'whiteboard-stand': 0.4 } } },
          { object: 'projector-cart', sheet: 'command-props', at: ['open', 'side'], chance: 0.45, skins: { ransacked: { 'projector-cart-smashed': 0.7, 'projector-cart': 0.3 } } },
          { object: 'coffee-cart', at: ['side', 'south'], chance: 0.55, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
          { object: 'water-cooler', sheet: 'retail-props', at: 'side', chance: 0.4, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
          { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
        ],
      },
    },
    // The offices (`labOfficeInteriors`): research desks on the walls with their chairs, a back-to-back desk pod out
    // on the floor, cubicles, a copier, a printer, filing cabinets and a whiteboard in the pool; a desk, shelving,
    // filing and a safe in the private office; the coffee nook's cart, cooler, fridge and vending machine.
    'lab-office': {
      seedSalt: 0x12EE4,
      sheet: 'lab-office-props',
      clearDoorways: true,
      zones: {
        pool: [
          ...[['desk1', 1], ['desk2', 0.75]].flatMap(([id, chance]) => [
            { id, object: 'research-desk-horizontal', at: 'wall', chance, skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } } },
            { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: id }, chance: 0.85, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } } },
          ]),
          { object: 'desk-pod-horizontal', at: 'open', doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'desk-pod-ransacked-horizontal': 0.75, 'desk-pod-horizontal': 0.25 } } },
          { object: 'cubicle', sheet: 'retail-props', at: ['wall', 'south'], chance: 0.45, skins: { ransacked: { 'cubicle-ransacked': 0.75, cubicle: 0.25 } } },
          { object: 'copier', sheet: 'retail-props', at: ['wall', 'south'], chance: 0.35, skins: { ransacked: { 'copier-smashed': 0.75, copier: 0.25 } } },
          { object: 'printer-stand', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
          ...[0.6, 0.3].map((chance) => ({
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } },
          })),
          { object: 'whiteboard-stand', at: ['side', 'south'], chance: 0.25, skins: { ransacked: { 'whiteboard-stand-toppled-horizontal': 0.6, 'whiteboard-stand': 0.4 } } },
          { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
        ],
        office: [
          { id: 'desk', object: 'research-desk-horizontal', at: 'wall', chance: 0.95, skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } } },
          { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } } },
          { object: 'archive-shelf-vertical', at: 'side', chance: 0.45, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
          { object: 'bookshelf', sheet: 'house-furniture', at: 'side', chance: 0.3, skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.2, bookshelf: 0.2 } } },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.55, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
          {
            object: 'office-safe', sheet: 'command-props', at: ['side', 'south'], chance: 0.25,
            skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
          },
          { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.35, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
        ],
        break: [
          { object: 'coffee-cart', at: ['wall', 'side'], chance: 0.9, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
          { object: 'water-cooler', sheet: 'retail-props', at: ['side', 'wall'], chance: 0.7, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
          { object: 'fridge', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.55, skins: { ransacked: { 'fridge-open-broken': 0.5, 'fridge-overturned': 0.3, fridge: 0.2 } } },
          { object: 'vending-machine', sheet: 'motel-furniture', at: ['wall', 'side'], chance: 0.45, skins: { ransacked: { 'vending-machine-smashed': 0.75, 'vending-machine': 0.25 } } },
          { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
        ],
      },
    },
    // Level 1 — Military bunker wing (`networks['bunker-l1']`), from the shared `bunker-l1-props`: the guard post (the
    // entry chamber) — the guard desk on the north wall beside the slot back to the vestibule, a chair pulled up to it,
    // the CCTV monitor bank beside it, a reader post, lockers, and the sandbag breastwork with its M60 aimed at the
    // entry; junctions — the horseshoe last-stand nest mostly when overrun, desk barricades, staging racks, crates,
    // lockers and the tripod work light (red on battery when dark, lit when restored, dead when overrun); alcoves —
    // supply crates, lockers, a triage stretcher, an ammo pallet; tunnels — sparse, the side strips only (the
    // wayfinding line down the middle is a passage). One rect per zone kind, so the junction / alcove / tunnel pieces
    // `scatter` over every chamber of that kind. Overrun swaps in the breached / looted twins and body bags.
    'bunker-l1': {
      seedSalt: 0xB1A11,
      sheet: 'bunker-l1-props',
      zones: {
        guard: [
          {
            id: 'desk', object: 'guard-desk-horizontal', at: ['wall', 'side'], chance: 0.95,
            skins: { overrun: { 'guard-desk-ransacked-horizontal': 0.8, 'guard-desk-horizontal': 0.2 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.8,
            skins: { overrun: { 'office-chair-toppled': 0.7, 'office-chair-facing-north': 0.3 } },
          },
          {
            object: 'monitor-bank-horizontal', sheet: 'lab-entrance-props', at: [{ beside: 'desk' }, 'wall'], chance: 0.55,
            skins: { dark: { 'monitor-bank-lit-horizontal': 0.6, 'monitor-bank-horizontal': 0.4 }, overrun: 'monitor-bank-smashed-horizontal', restored: 'monitor-bank-lit-horizontal' },
          },
          {
            object: 'sandbag-m60-horizontal', at: ['open', 'south'], chance: 0.8,
            skins: { overrun: { 'sandbag-m60-breached-horizontal': 0.75, 'sandbag-m60-horizontal': 0.25 } },
          },
          {
            object: 'keycard-reader-post', sheet: 'lab-entrance-props', at: ['side', 'wall'], chance: 0.45,
            skins: { dark: 'keycard-reader-post-locked', overrun: 'keycard-reader-post-smashed' },
          },
          {
            object: { 'wall-locker': 1, 'gun-locker': 0.6 }, sheet: 'station-furniture', at: ['side', 'south'], chance: 0.4,
            skins: { overrun: { 'wall-locker-open': 1, 'gun-locker-open': 0.6 } },
          },
          {
            object: 'work-light-tripod-red', at: ['side', 'south'], chance: 0.4,
            skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: 'work-light-tripod-dead', restored: 'work-light-tripod' },
          },
        ],
        junction: [
          {
            object: 'sandbag-nest-u-horizontal', at: ['open', 'aisle'], scatter: true, chance: { overrun: 0.85, dark: 0.15, restored: 0.1 },
            skins: { overrun: { 'sandbag-nest-u-overrun-horizontal': 0.8, 'sandbag-nest-u-horizontal': 0.2 } },
          },
          { object: 'sandbag-nest-horizontal', sheet: 'ruin-props', at: ['wall', 'south'], scatter: true, chance: { overrun: 0.4, default: 0.1 } },
          {
            object: 'desk-barricade-horizontal', at: ['wall', 'south', 'side'], scatter: true, chance: { overrun: 0.6, default: 0.25 },
            skins: { overrun: { 'desk-barricade-breached-horizontal': 0.7, 'desk-barricade-horizontal': 0.3 } },
          },
          {
            object: 'staging-rack-horizontal', at: 'wall', scatter: true, chance: { overrun: 0.35, default: 0.55 },
            skins: { dark: { 'staging-rack-horizontal': 0.5, 'staging-rack-looted-horizontal': 0.5 }, overrun: { 'staging-rack-looted-horizontal': 0.8, 'staging-rack-horizontal': 0.2 } },
          },
          {
            object: 'work-light-tripod-red', at: ['side', 'south'], scatter: true, chance: 0.6,
            skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: { 'work-light-tripod-dead': 0.7, 'work-light-tripod-red': 0.3 }, restored: { 'work-light-tripod': 0.9, 'work-light-tripod-dead': 0.1 } },
          },
          {
            object: { 'supply-crate-stack-wide': 1, 'supply-crate-stack-small': 1, 'ammo-crate-single': 0.6 }, sheet: 'quonset-props', at: ['side', 'wall', 'south'], scatter: true, chance: { overrun: 0.3, default: 0.6 },
            skins: { overrun: { 'supply-crate-stack-wide-pried': 1, 'supply-crate-stack-small': 0.5 } },
          },
          {
            object: { 'wall-locker': 1, 'wall-locker-bank': 0.5 }, sheet: 'station-furniture', at: ['wall', 'side'], scatter: true, chance: { overrun: 0.3, default: 0.45 },
            skins: { overrun: { 'wall-locker-open': 1, 'wall-locker-bank-open': 0.5 } },
          },
          { object: { 'body-bag-horizontal': 1, 'body-bag-torn-horizontal': 1 }, sheet: 'lower-level-props', at: 'open', scatter: true, chance: { overrun: 0.45, default: 0 } },
        ],
        alcove: [
          {
            object: { 'supply-crate-stack-small': 1, 'supply-crate-stack-wide': 1, 'supply-crate-stack-large': 0.5 }, sheet: 'quonset-props', at: ['wall', 'side', 'south'], scatter: true, chance: 0.5,
            skins: { overrun: { 'supply-crate-stack-wide-pried': 1, 'supply-crate-stack-large-pried': 0.5, 'supply-crate-stack-small': 0.5 } },
          },
          {
            object: { 'wall-locker': 1, footlocker: 0.8 }, sheet: 'station-furniture', at: ['wall', 'side'], scatter: true, chance: 0.4,
            skins: { overrun: { 'wall-locker-open': 1, 'footlocker-rifled': 0.8 } },
          },
          {
            object: 'triage-cot-vertical', sheet: 'quonset-props', at: ['side', 'wall'], scatter: true, chance: { overrun: 0.45, default: 0.3 },
            skins: { overrun: { 'triage-cot-bloodied-vertical': 0.6, 'triage-cot-collapsed-vertical': 0.4 } },
          },
          { object: 'medical-crate', sheet: 'quonset-props', at: ['side', 'south', 'wall'], scatter: true, chance: 0.25, skins: { overrun: 'medical-crate-pried' } },
          {
            object: 'ammo-can-pallet-horizontal', sheet: 'armory-props', at: ['wall', 'south'], scatter: true, chance: 0.25,
            skins: { overrun: { 'ammo-can-pallet-looted-horizontal': 0.8, 'ammo-can-pallet-horizontal': 0.2 } },
          },
        ],
        tunnel: [
          {
            object: { 'wall-locker': 1, 'filing-cabinet-metal': 0.5 }, sheet: 'station-furniture', at: 'side', scatter: true, chance: 0.3,
            skins: { overrun: { 'wall-locker-open': 1, 'filing-cabinet-metal-ransacked': 0.5 } },
          },
          { object: { 'supply-crate-stack-small': 1, 'ammo-crate-single': 1 }, sheet: 'quonset-props', at: ['side', 'wall'], scatter: true, chance: 0.3 },
          {
            object: 'work-light-tripod-red', at: 'side', scatter: true, chance: 0.35,
            skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: { 'work-light-tripod-dead': 0.7, 'work-light-tripod-red': 0.3 }, restored: { 'work-light-tripod': 0.9, 'work-light-tripod-dead': 0.1 } },
          },
          {
            object: 'desk-barricade-breached-horizontal', at: ['wall', 'side'], scatter: true, chance: { overrun: 0.35, default: 0 },
          },
        ],
      },
    },
    sewers: {
      seedSalt: 0x5E3C,
      sheet: 'utility-props',
      zones: {
        junction: [
          { object: 'valve-station', at: ['wall', 'side'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
          { object: 'gauge-panel', at: ['side', 'wall'], chance: 0.45, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
          { object: { 'pipe-run-vertical': 0.6, 'pipe-run-sludge-vertical': 0.4 }, sheet: 'industrial-props', at: 'side', chance: 0.5 },
          { object: { 'trash-bag-pile-variation-1': 1, 'trash-bag-pile-variation-2': 1, 'trash-bag-pile-variation-3': 1 }, sheet: 'junk', at: ['south', 'side', 'open'], chance: 0.7 },
          { object: { 'scrap-pile-variation-1': 1, 'scrap-pile-variation-2': 1 }, sheet: 'junk', at: ['south', 'side', 'open'], chance: 0.45 },
          { object: 'oil-drum-rusty', sheet: 'industrial-props', at: ['side', 'wall'], chance: 0.45 },
        ],
        alcove: [
          { object: 'spare-parts-crate', at: ['wall', 'side', 'south'], chance: 0.5, skins: { ransacked: 'spare-parts-crate-rifled' } },
          { object: { 'trash-bag-pile-variation-1': 1, 'scrap-pile-variation-3': 1 }, sheet: 'junk', at: ['wall', 'side', 'south'], chance: 0.4 },
        ],
      },
    },
    'pump-house': {
      seedSalt: 0x9A52,
      sheet: 'utility-props',
      zones: {
        pump: [
          {
            object: 'pump-machinery', at: ['open', 'wall', 'south'], doorColumn: 'off', chance: 0.95,
            skins: { abandoned: { 'pump-machinery': 0.7, 'pump-machinery-wrecked': 0.3 }, ransacked: { 'pump-machinery-wrecked': 0.7, 'pump-machinery': 0.3 } },
          },
          // The broken one is the `generator` interactable (art only: its running frame awaits a repair mechanic);
          // a still-running one stays tile art.
          {
            object: 'generator-broken', at: ['south', 'wall', 'side'], doorColumn: 'off', chance: 0.85,
            skins: { abandoned: { 'generator-broken': 0.6, 'generator-running': 0.4 } },
            interactable: { 'generator-broken': 'generator' },
          },
          { object: 'gauge-panel', at: ['side', 'wall'], chance: 0.75, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
          { object: 'valve-station', at: ['wall', 'side', 'south'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
          { object: 'spare-parts-crate', at: ['side', 'south', 'wall'], chance: 0.7, skins: { ransacked: { 'spare-parts-crate-rifled': 0.75, 'spare-parts-crate': 0.25 } } },
          {
            object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'south'], chance: 0.3,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          {
            object: 'parts-shelving-vertical', sheet: 'garage-props', at: 'side', chance: 0.35,
            skins: { ransacked: { 'parts-shelving-looted-vertical': 0.7, 'parts-shelving-vertical': 0.3 } },
          },
          { object: { 'jerry-cans-olive': 1, 'gas-can': 1 }, sheet: 'garage-props', at: ['south', 'side'], chance: 0.45 },
          { object: 'valve-station', at: ['wall', 'side', 'south'], chance: 0.3, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        ],
        transformer: [
          {
            object: 'transformer-box-olive', sheet: 'industrial-props', at: 'side', chance: 0.7,
            skins: { abandoned: { 'transformer-box-olive': 0.6, 'transformer-box-rusted': 0.4 }, ransacked: 'transformer-box-rusted' },
          },
          {
            object: 'switchgear-cabinet', at: 'side', chance: 0.85,
            skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
          },
          ...[0.7, 0.4].map((chance) => ({ object: 'valve-station', at: 'wall', chance, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } })),
          { object: 'spare-parts-crate', at: ['south', 'wall'], chance: 0.4, skins: { ransacked: 'spare-parts-crate-rifled' } },
        ],
      },
    },
    // The Quonset hut (`CONFIG.quonsetInteriors`): one open `hut` floor, the door's column kept clear as the aisle,
    // a field table at its far end under the south wall. supply: an army tent stored indoors, crate stacks, pallets
    // and jerry cans along the walls, an oil heater; triage: triage cots down both side walls, an IV stand at the
    // head of some, the table laid with med supplies, medical chests; ransacked: the depot picked over — a
    // collapsed tent, pried crates, bloodied / collapsed cots, the table overturned, the heater tipped.
    quonset: {
      seedSalt: 0x0A76,
      sheet: 'quonset-props',
      zones: {
        hut: [
          {
            id: 'table', object: 'field-table-maps-horizontal', at: 'south', doorColumn: 'on', chance: { supply: 0.75, triage: 0.95, ransacked: 0.8 },
            skins: { triage: 'field-table-medical-horizontal', ransacked: { 'field-table-overturned-horizontal': 0.7, 'field-table-medical-horizontal': 0.3 } },
          },
          { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'table' }, chance: { supply: 0.6, triage: 0.5, ransacked: 0.6 }, skins: { ransacked: 'folding-chair-steel-toppled' } },
          { object: 'army-tent-horizontal', sheet: 'military', at: 'open', doorColumn: 'off', chance: { supply: 0.7, triage: 0, ransacked: 0.5 }, skins: { ransacked: 'army-tent-collapsed-horizontal' } },
          // cot rows down both side walls, filled north to south a pair of rows at a time; an IV stand takes a
          // slot in the row, standing at the head of the next cot south of it
          ...['cot', 'cot', 'iv', 'cot', 'cot', 'iv', 'cot', 'cot', 'iv', 'cot', 'cot'].map((kind, k) => (kind === 'cot' ? {
            object: 'triage-cot-vertical', at: 'side', chance: { triage: 1 - k * 0.03, supply: k < 2 ? 0.25 : 0, ransacked: 0.45 - k * 0.02 },
            skins: { ransacked: { 'triage-cot-collapsed-vertical': 0.45, 'triage-cot-bloodied-vertical': 0.4, 'triage-cot-vertical': 0.15 } },
          } : { object: 'iv-stand', at: 'side', chance: { triage: 0.75, ransacked: 0.35 }, skins: { ransacked: { 'iv-stand-toppled': 0.75, 'iv-stand': 0.25 } } })),
          {
            object: 'supply-crate-stack-large', at: ['side', 'south'], doorColumn: 'off', chance: { supply: 0.85, triage: 0.2, ransacked: 0.7 },
            skins: { ransacked: { 'supply-crate-stack-large-pried': 0.75, 'supply-crate-stack-large': 0.25 } },
          },
          ...[0.9, 0.6].map((chance) => ({
            object: 'supply-crate-stack-wide', at: ['south', 'wall', 'side'], doorColumn: 'off', chance: { supply: chance, triage: chance * 0.3, ransacked: chance * 0.7 },
            skins: { ransacked: { 'supply-crate-stack-wide-pried': 0.75, 'supply-crate-stack-wide': 0.25 } },
          })),
          { object: 'medical-crate', at: [{ beside: 'table' }, 'side', 'wall'], doorColumn: 'off', chance: { triage: 0.85, supply: 0.3, ransacked: 0.5 }, skins: { ransacked: 'medical-crate-pried' } },
          { object: 'medical-crate', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { triage: 0.5, supply: 0.15, ransacked: 0.3 }, skins: { ransacked: 'medical-crate-pried' } },
          { object: 'supply-crate-stack-small', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { supply: 0.7, triage: 0.2, ransacked: 0.4 } },
          { object: 'ammo-crate-single', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { supply: 0.5, triage: 0.1, ransacked: 0.3 } },
          { object: 'pallet-stack-variation-1', sheet: 'industrial-props', at: ['side', 'wall'], doorColumn: 'off', chance: { supply: 0.5, ransacked: 0.4 } },
          { object: 'jerry-cans', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { supply: 0.65, triage: 0.2, ransacked: 0.5 }, skins: { ransacked: 'jerry-cans-tipped' } },
          { object: 'oil-heater', at: 'open', doorColumn: 'off', chance: { supply: 0.7, triage: 0.85, ransacked: 0.6 }, skins: { ransacked: 'oil-heater-tipped' } },
        ],
      },
    },
    // The infirmary (`CONFIG.infirmaryInteriors`): the shared `medical-props` set. Ward — a hospital-bed row on
    // the north wall (IV stands, a privacy screen and a triage cot chained `beside`), a head-south row on the
    // south wall, a glass med cabinet, a stray gurney, biohazard bins; exam — exam table + instrument trolley,
    // med cabinet, scale, bin, `station-furniture` filing cabinet / desk; isolation — a bed or gurney behind
    // biohazard bins. Ransacked / quarantine swap in the stripped / bloodied / toppled twins. The med cabinet
    // is a prop, not a container; loot stays the wall containers.
    infirmary: {
      seedSalt: 0x1F13,
      sheet: 'medical-props',
      zones: {
        ward: [
          ...['bed1', 'bed2', 'bed3', 'bed4'].flatMap((id, n) => [
            {
              id, object: 'hospital-bed-vertical', at: n ? [{ beside: `sep${n}` }, { beside: `bed${n}` }, 'wall'] : 'wall', chance: [1, 0.95, 0.85, 0.6][n],
              skins: {
                ransacked: { 'hospital-bed-stripped-vertical': 0.45, 'hospital-bed-bloodied-vertical': 0.3, 'hospital-bed-vertical': 0.25 },
                quarantine: { 'hospital-bed-bloodied-vertical': 0.5, 'hospital-bed-stripped-vertical': 0.3, 'hospital-bed-vertical': 0.2 },
              },
            },
            n % 2 === 0
              ? { id: `sep${n + 1}`, object: 'iv-stand', sheet: 'quonset-props', at: { beside: id }, chance: 0.6, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 }, quarantine: { 'iv-stand-toppled': 0.4, 'iv-stand': 0.6 } } }
              : { id: `sep${n + 1}`, object: 'privacy-screen-vertical', at: { beside: id }, chance: 0.55, skins: { ransacked: { 'privacy-screen-toppled-vertical': 0.65, 'privacy-screen-vertical': 0.35 } } },
          ]),
          {
            object: 'triage-cot-vertical', sheet: 'quonset-props', at: [{ beside: 'sep4' }, { beside: 'bed4' }, 'wall'], chance: 0.5,
            skins: { ransacked: { 'triage-cot-collapsed-vertical': 0.5, 'triage-cot-bloodied-vertical': 0.35, 'triage-cot-vertical': 0.15 }, quarantine: { 'triage-cot-bloodied-vertical': 0.6, 'triage-cot-vertical': 0.4 } },
          },
          // the second row, heads to the south wall, clear of the door
          ...['sbed1', 'sbed2', 'sbed3'].flatMap((id, n) => [
            {
              id, object: 'hospital-bed-head-south-vertical', at: n ? [{ beside: `ssep${n}` }, { beside: `sbed${n}` }, 'south'] : 'south', doorColumn: 'off', chance: [0.9, 0.8, 0.55][n],
              skins: {
                ransacked: { 'hospital-bed-stripped-head-south-vertical': 0.45, 'hospital-bed-bloodied-head-south-vertical': 0.3, 'hospital-bed-head-south-vertical': 0.25 },
                quarantine: { 'hospital-bed-bloodied-head-south-vertical': 0.5, 'hospital-bed-stripped-head-south-vertical': 0.3, 'hospital-bed-head-south-vertical': 0.2 },
              },
            },
            { id: `ssep${n + 1}`, object: 'iv-stand', sheet: 'quonset-props', at: { beside: id }, doorColumn: 'off', chance: 0.4, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 } } },
          ]),
          { object: 'med-cabinet', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
          { object: 'gurney-vertical', at: 'open', doorColumn: 'off', chance: { abandoned: 0.3, ransacked: 0.45, quarantine: 0.4 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 } } },
          { object: 'biohazard-bin', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { abandoned: 0.35, ransacked: 0.45, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
          { object: 'biohazard-bin', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { quarantine: 0.6, default: 0 }, skins: { quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
          { object: 'privacy-screen-vertical', at: 'open', doorColumn: 'off', chance: { abandoned: 0.25, ransacked: 0.35, quarantine: 0.25 }, skins: { ransacked: 'privacy-screen-toppled-vertical' } },
        ],
        exam: [
          {
            id: 'table', object: 'exam-table-vertical', at: ['wall', 'side'],
            skins: { ransacked: { 'exam-table-ransacked-vertical': 0.7, 'exam-table-vertical': 0.3 }, quarantine: { 'exam-table-ransacked-vertical': 0.6, 'exam-table-vertical': 0.4 } },
          },
          { object: 'instrument-trolley', at: [{ beside: 'table' }, 'wall', 'side'], chance: 0.8, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.35, 'instrument-trolley': 0.65 } } },
          { object: 'med-cabinet', at: ['wall', 'side', 'south'], chance: 0.9, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
          { object: 'balance-scale', at: ['side', 'wall', 'south'], chance: 0.7, skins: { ransacked: { 'balance-scale-toppled': 0.65, 'balance-scale': 0.35 } } },
          { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { abandoned: 0.6, ransacked: 0.6, quarantine: 0.95 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.3, 'biohazard-bin': 0.7 } } },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall', 'south'], chance: 0.5, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
          { id: 'desk', object: 'co-desk-horizontal', sheet: 'station-furniture', at: ['south', 'wall'], chance: 0.3, skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } } },
          { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'desk' }, chance: 0.8, skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } } },
        ],
        isolation: [
          {
            id: 'bed', object: { 'hospital-bed-vertical': 0.6, 'gurney-vertical': 0.4 }, at: ['wall', 'side'],
            skins: {
              ransacked: { 'hospital-bed-stripped-vertical': 0.4, 'hospital-bed-bloodied-vertical': 0.3, 'gurney-overturned-vertical': 0.3 },
              quarantine: { 'hospital-bed-bloodied-vertical': 0.7, 'hospital-bed-stripped-vertical': 0.15, 'gurney-vertical': 0.15 },
            },
          },
          { object: 'iv-stand', sheet: 'quonset-props', at: [{ beside: 'bed' }, 'wall'], chance: 0.5, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 }, quarantine: { 'iv-stand-toppled': 0.5, 'iv-stand': 0.5 } } },
          { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { abandoned: 0.6, ransacked: 0.6, quarantine: 1 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
          { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { quarantine: 0.85, default: 0.2 }, skins: { ransacked: 'biohazard-bin-tipped', quarantine: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } } },
          { object: 'medical-crate', sheet: 'quonset-props', at: ['side', 'south'], chance: 0.35, skins: { ransacked: 'medical-crate-pried', quarantine: { 'medical-crate-pried': 0.5, 'medical-crate': 0.5 } } },
          // the lab-experiment breadcrumb: a bench of glassware where they ran the samples
          { object: 'lab-bench-horizontal', at: ['wall', 'south'], chance: { abandoned: 0.3, ransacked: 0.3, quarantine: 0.55 }, skins: { ransacked: { 'lab-bench-smashed-horizontal': 0.75, 'lab-bench-horizontal': 0.25 }, quarantine: { 'lab-bench-smashed-horizontal': 0.5, 'lab-bench-horizontal': 0.5 } } },
        ],
      },
    },
    // The Medical clinic (`CONFIG.clinicInteriors`): the `clinic-props` set over the shared `medical-props`.
    // Waiting room — the reception desk on the north wall beside the door, linked chair rows on the north and
    // south walls and a back-to-back bank in the middle, a vending machine; corridor — kept clear but for a
    // stray gurney or wheelchair against a wall; exam rooms — exam table + trolley, med cabinet, X-ray viewer,
    // scale, bins; surgery — operating table head to the north wall between the surgical lamp and the
    // anaesthesia machine; pharmacy — pill shelf and the narcotics cabinet, kept light so the wall
    // containers (the loot) still land. Cabinets are props, not containers.
    clinic: {
      seedSalt: 0xC71E,
      sheet: 'clinic-props',
      zones: {
        waiting: [
          {
            id: 'desk', object: 'reception-desk-horizontal', at: 'wall', doorColumn: 'off',
            skins: { ransacked: { 'reception-desk-ransacked-horizontal': 0.75, 'reception-desk-horizontal': 0.25 }, quarantine: { 'reception-desk-ransacked-horizontal': 0.5, 'reception-desk-horizontal': 0.5 } },
          },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'side'], doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
          { object: 'waiting-chairs-horizontal', at: 'wall', doorColumn: 'off', chance: 0.9, skins: { ransacked: { 'waiting-chairs-toppled-horizontal': 0.5, 'waiting-chairs-horizontal': 0.5 } } },
          ...[0.9, 0.55].map((chance) => ({
            object: 'waiting-chairs-north-horizontal', at: 'south', doorColumn: 'off', chance,
            skins: { ransacked: { 'waiting-chairs-toppled-horizontal': 0.45, 'waiting-chairs-north-horizontal': 0.55 } },
          })),
          { object: 'waiting-chairs-double-horizontal', at: 'aisle', southFirst: true, doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'waiting-chairs-double-scattered-horizontal': 0.6, 'waiting-chairs-double-horizontal': 0.4 } } },
          { object: 'vending-machine', sheet: 'motel-furniture', at: ['side', 'wall'], doorColumn: 'off', chance: 0.45, skins: { ransacked: { 'vending-machine-smashed': 0.75, 'vending-machine': 0.25 } } },
          { object: 'wheelchair', at: ['side', 'open'], doorColumn: 'off', chance: 0.3, skins: { ransacked: { 'wheelchair-tipped': 0.6, wheelchair: 0.4 } } },
          { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], doorColumn: 'off', chance: { quarantine: 0.6, ransacked: 0.15, default: 0 }, skins: { ransacked: 'gurney-overturned-vertical' } },
          { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], doorColumn: 'off', chance: { quarantine: 0.8, default: 0 }, skins: { quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
        ],
        // A 2-wide hallway: at most a stray piece against one wall, its lane the other column.
        corridor: [
          { object: 'gurney-vertical', sheet: 'medical-props', at: 'side', chance: { abandoned: 0.25, ransacked: 0.35, quarantine: 0.5 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
          { object: 'wheelchair', at: 'side', chance: 0.25, skins: { ransacked: { 'wheelchair-tipped': 0.6, wheelchair: 0.4 } } },
        ],
        ...Object.fromEntries(['exam', 'exam2'].map((zone, n) => [zone, [
          {
            id: `etable${n}`, object: 'exam-table-vertical', sheet: 'medical-props', at: ['wall', 'side'],
            skins: { ransacked: { 'exam-table-ransacked-vertical': 0.7, 'exam-table-vertical': 0.3 }, quarantine: { 'exam-table-ransacked-vertical': 0.6, 'exam-table-vertical': 0.4 } },
          },
          { object: 'instrument-trolley', sheet: 'medical-props', at: [{ beside: `etable${n}` }, 'wall', 'side'], chance: 0.75, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 } } },
          { object: 'med-cabinet', sheet: 'medical-props', at: ['wall', 'side', 'south'], chance: n ? 0.6 : 0.85, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
          { object: 'xray-viewer', at: ['wall', 'side'], chance: n ? 0.25 : 0.5, skins: { ransacked: { 'xray-viewer-smashed': 0.7, 'xray-viewer': 0.3 } } },
          { object: 'balance-scale', sheet: 'medical-props', at: ['side', 'wall', 'south'], chance: n ? 0.3 : 0.6, skins: { ransacked: { 'balance-scale-toppled': 0.65, 'balance-scale': 0.35 } } },
          { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south', 'wall'], chance: { abandoned: 0.5, ransacked: 0.55, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.3, 'biohazard-bin': 0.7 } } },
          { object: 'office-chair', sheet: 'police-props', at: 'open', chance: 0.4, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
          { object: 'privacy-screen-vertical', sheet: 'medical-props', at: ['side', 'wall'], chance: n ? 0.2 : 0.35, skins: { ransacked: 'privacy-screen-toppled-vertical' } },

          // exam2 doubles as the clinic's small lab: a bench of glassware for bloodwork
          { object: 'lab-bench-horizontal', sheet: 'medical-props', at: ['wall', 'south'], chance: n ? 0.4 : 0, skins: { ransacked: { 'lab-bench-smashed-horizontal': 0.75, 'lab-bench-horizontal': 0.25 }, quarantine: { 'lab-bench-smashed-horizontal': 0.5, 'lab-bench-horizontal': 0.5 } } },
        ]])),
        surgery: [
          {
            id: 'otable', object: 'operating-table-vertical', at: 'wall',
            skins: { ransacked: { 'operating-table-bloodied-vertical': 0.7, 'operating-table-vertical': 0.3 }, quarantine: { 'operating-table-bloodied-vertical': 0.75, 'operating-table-vertical': 0.25 } },
          },
          { id: 'lamp', object: 'surgical-lamp', at: [{ beside: 'otable' }, 'wall'], chance: 0.9, skins: { ransacked: { 'surgical-lamp-toppled': 0.6, 'surgical-lamp': 0.4 } } },
          { object: 'anesthesia-machine', at: [{ beside: 'otable' }, { beside: 'lamp' }, 'wall', 'side'], chance: 0.8, skins: { ransacked: { 'anesthesia-machine-wrecked': 0.7, 'anesthesia-machine': 0.3 } } },
          { object: 'instrument-trolley', sheet: 'medical-props', at: [{ beside: 'lamp' }, 'side', 'wall'], chance: 0.8, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.35, 'instrument-trolley': 0.65 } } },
          { object: 'iv-stand', sheet: 'quonset-props', at: ['side', 'wall'], chance: 0.55, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 } } },
          { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'south', 'wall'], chance: 0.7, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
          { object: 'biohazard-bin', sheet: 'medical-props', at: ['south', 'side'], chance: { abandoned: 0.65, ransacked: 0.7, quarantine: 1 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
          { object: 'biohazard-bin', sheet: 'medical-props', at: ['south', 'side'], chance: { quarantine: 0.6, default: 0.15 }, skins: { ransacked: 'biohazard-bin-tipped' } },
        ],
        // The loot room: kept light, so the wall containers still find a free wall.
        pharmacy: [
          { id: 'rx', object: 'pill-shelf', sheet: 'retail-props', at: 'wall', chance: 0.95, skins: { ransacked: { 'pill-shelf-looted': 0.8, 'pill-shelf': 0.2 }, quarantine: { 'pill-shelf-looted': 0.5, 'pill-shelf': 0.5 } } },
          { object: 'narcotics-cabinet', at: [{ beside: 'rx' }, 'wall'], chance: 0.5, skins: { ransacked: { 'narcotics-cabinet-pried': 0.8, 'narcotics-cabinet': 0.2 }, quarantine: { 'narcotics-cabinet-pried': 0.5, 'narcotics-cabinet': 0.5 } } },
        ],
      },
    },
    // The clinic morgue (`CONFIG.morgueInteriors`, the clinic basement, MULTI-LEVEL), from `lower-level-props`
    // over the shared `medical-props`: one to three autopsy tables out on the floor (empty / a body under a
    // sheet / bloodied, by skin), the organ scale and an instrument trolley, a med cabinet, a gurney and
    // biohazard bins along the walls (the north run is the body-drawer cold wall, wall decor); body bags
    // laid out on the floor of `morgue-suite`'s cooler behind the pier. `ransacked` / `quarantine`: more
    // blood, torn bags — something got up.
    morgue: {
      seedSalt: 0x30F6,
      sheet: 'lower-level-props',
      zones: {
        morgue: [
          ...[1, 0.75, 0.4].map((chance) => ({
            object: { 'morgue-slab': 0.45, 'morgue-slab-occupied': 0.4, 'morgue-slab-bloodied': 0.15 }, at: 'open', doorColumn: 'off', chance,
            skins: {
              ransacked: { 'morgue-slab-bloodied': 0.5, 'morgue-slab': 0.3, 'morgue-slab-occupied': 0.2 },
              quarantine: { 'morgue-slab-bloodied': 0.5, 'morgue-slab-occupied': 0.4, 'morgue-slab': 0.1 },
            },
          })),
          { object: 'organ-scale', at: ['side', 'south', 'open'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'organ-scale-toppled': 0.65, 'organ-scale': 0.35 } } },
          { object: 'instrument-trolley', sheet: 'medical-props', at: ['open', 'side', 'south'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.4, 'instrument-trolley': 0.6 } } },
          { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
          { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], doorColumn: 'off', chance: { abandoned: 0.35, ransacked: 0.45, quarantine: 0.5 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 } } },
          { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], doorColumn: 'off', chance: { abandoned: 0.5, ransacked: 0.55, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
          { object: 'body-bag-horizontal', at: ['south', 'open'], doorColumn: 'off', chance: { abandoned: 0.3, ransacked: 0.45, quarantine: 0.6 }, skins: { ransacked: { 'body-bag-torn-horizontal': 0.6, 'body-bag-horizontal': 0.4 }, quarantine: { 'body-bag-horizontal': 0.6, 'body-bag-torn-horizontal': 0.4 } } },
          { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
        ],
        cooler: [
          ...[0.95, 0.8, 0.6, 0.4].map((chance) => ({
            object: 'body-bag-horizontal', at: ['side', 'south', 'wall'], chance,
            skins: { ransacked: { 'body-bag-torn-horizontal': 0.55, 'body-bag-horizontal': 0.45 }, quarantine: { 'body-bag-horizontal': 0.55, 'body-bag-torn-horizontal': 0.45 } },
          })),
          { object: 'gurney-vertical', sheet: 'medical-props', at: 'side', chance: 0.35, skins: { ransacked: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
        ],
      },
    },
    // The ranger station (`CONFIG.rangerInteriors`): the office's radio and logbook desks under the
    // trail map, filing cabinets and the gun locker; the bunk room's bunk beds; the lookout storage's
    // shelving and fuel. The logbook is art only (objects have no readable interaction).
    'ranger-station': {
      seedSalt: 0xF0E9,
      sheet: 'station-furniture',
      zones: {
        office: [
          {
            id: 'desk', object: 'ranger-desk-radio-horizontal', at: 'wall',
            skins: { ransacked: { 'ranger-desk-radio-smashed-horizontal': 0.7, 'ranger-desk-radio-horizontal': 0.3 } },
          },
          {
            id: 'logbook', object: 'ranger-desk-logbook-horizontal', at: [{ beside: 'desk' }, 'wall'],
            skins: { ransacked: { 'ranger-desk-logbook-ransacked-horizontal': 0.75, 'ranger-desk-logbook-horizontal': 0.25 } },
          },
          { object: 'wood-chair', sheet: 'cabin-furniture', at: 'open', chance: 0.6 },
          {
            object: 'filing-cabinet-metal', at: [{ beside: 'logbook' }, 'wall', 'side'],
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'gun-locker', at: ['side', 'wall'], chance: 0.8,
            skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          { object: 'wood-stove', sheet: 'cabin-furniture', at: 'wall', chance: 0.6 },
          {
            object: 'filing-cabinet-metal', at: ['side', 'wall'], chance: 0.4,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
        bunks: [
          {
            id: 'bunk', object: 'bunk-bed-vertical', at: 'wall',
            skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } },
          },
          {
            object: 'bunk-bed-vertical', at: [{ beside: 'bunk' }, 'wall'], chance: 0.6,
            skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } },
          },
          {
            object: 'gun-locker', at: ['wall', 'side'], chance: 0.4,
            skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
          },
          {
            object: 'wood-cabinet', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.5,
            skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
          },
        ],
        storage: [
          {
            object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side',
            skins: { ransacked: 'shelving-rack-sparse-vertical' },
          },
          { object: 'firewood-pile', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.6 },
          {
            object: 'filing-cabinet-metal', at: ['wall', 'side'], chance: 0.35,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          { object: 'gas-can', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.5 },
        ],
      },
    },
    // The detached garage (`CONFIG.garageInteriors`): workshop strip + car bay, from the shared
    // `garage-props` sheet (auto shop, motor pool, cabin shed reuse it) plus the junk sheet's tires.
    // The house basement (`CONFIG.basementInteriors`), `basement-props`: the water heater and the washer /
    // dryer pair on the utility end's back wall, the oil furnace beside them; plank storage shelves, the
    // garage workbench and holiday totes in storage; the hidden trunk in the `nook` plan's stash (else
    // sometimes shoved in a storage corner). Flooded swaps in the rusted heater, the wrecked laundry and
    // a toppled shelf; creepy leaves the shelves bare and puts the roped chair in the floor's middle, ritual
    // candles (church-props) round it, the trunk already pried.
    basement: {
      seedSalt: 0xBA60,
      sheet: 'basement-props',
      zones: {
        utility: [
          {
            id: 'heater', object: 'water-heater', at: 'wall',
            skins: { flooded: { 'water-heater-burst': 0.75, 'water-heater': 0.25 }, creepy: { 'water-heater-burst': 0.3, 'water-heater': 0.7 } },
          },
          {
            object: 'washer-dryer-horizontal', at: [{ beside: 'heater' }, 'wall'], chance: 0.85,
            skins: { flooded: { 'washer-dryer-broken-horizontal': 0.7, 'washer-dryer-horizontal': 0.3 }, creepy: { 'washer-dryer-broken-horizontal': 0.4, 'washer-dryer-horizontal': 0.6 } },
          },
          { object: 'oil-furnace', at: ['wall', 'side'], chance: 0.45 },
          { object: 'holiday-totes', at: 'side', chance: { storage: 0.4, default: 0.15 } },
        ],
        storage: [
          {
            sheet: 'garage-props', object: 'workbench-horizontal', at: 'wall', chance: 0.5,
            skins: { flooded: { 'workbench-ransacked-horizontal': 0.6, 'workbench-horizontal': 0.4 }, creepy: 'workbench-ransacked-horizontal' },
          },
          {
            object: 'storage-shelf-stocked', at: 'wall',
            skins: {
              storage: { 'storage-shelf-stocked': 0.7, 'storage-shelf-sparse': 0.3 },
              flooded: { 'storage-shelf-sparse': 0.6, 'storage-shelf-stocked': 0.4 },
              creepy: 'storage-shelf-sparse',
            },
          },
          {
            object: 'storage-shelf-vertical', at: 'side',
            skins: {
              storage: { 'storage-shelf-vertical': 0.7, 'storage-shelf-sparse-vertical': 0.3 },
              flooded: 'storage-shelf-sparse-vertical', creepy: 'storage-shelf-sparse-vertical',
            },
          },
          { object: 'storage-shelf-toppled-horizontal', at: 'open', chance: { flooded: 0.45, creepy: 0.3, default: 0 } },
          { object: 'holiday-totes', at: ['side', 'wall'], chance: { storage: 0.6, default: 0.3 } },
          {
            object: 'stash-chest', at: ['side', 'wall'], southFirst: true, chance: 0.3,
            skins: { flooded: { 'stash-chest-pried': 0.5, 'stash-chest': 0.5 }, creepy: 'stash-chest-pried' },
          },
          { id: 'chair', object: 'bound-chair', at: 'open', scatter: true, chance: { creepy: 0.9, default: 0 } },
          { sheet: 'church-props', object: 'floor-candles', at: 'open', scatter: true, chance: { creepy: 0.8, default: 0 } },
          { sheet: 'church-props', object: 'floor-candles', at: 'open', scatter: true, chance: { creepy: 0.5, default: 0 } },
        ],
        stash: [
          {
            object: 'stash-chest', at: ['wall', 'side'], chance: 0.95,
            skins: { flooded: { 'stash-chest-pried': 0.4, 'stash-chest': 0.6 }, creepy: { 'stash-chest-pried': 0.6, 'stash-chest': 0.4 } },
          },
          { object: 'holiday-totes', at: 'side', chance: 0.35 },
        ],
      },
    },
    garage: {
      seedSalt: 0xF0E4,
      sheet: 'garage-props',
      zones: {
        // The workbench under the pegboard on the back wall, racks and cans down the side wall.
        workshop: [
          {
            id: 'bench', object: 'workbench-horizontal', at: 'wall',
            skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
          },
          {
            object: 'paint-cans', at: [{ beside: 'bench' }, 'side'], chance: 0.8,
            skins: { ransacked: { 'paint-cans-spilled': 0.6, 'paint-cans': 0.4 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', at: 'side',
            skins: {
              abandoned: { 'shelving-rack-stocked-vertical': 0.6, 'shelving-rack-sparse-vertical': 0.4 },
              ransacked: 'shelving-rack-sparse-vertical',
            },
          },
          { object: 'gas-can', at: 'side', chance: 0.5 },
        ],
        // The car up on blocks, parked south of the door, a rack and the yard gear along the side wall.
        bay: [
          {
            object: 'car-on-blocks-vertical', at: 'open', southFirst: true, chance: 0.85,
            skins: {
              abandoned: { 'car-on-blocks-vertical': 0.8, 'car-on-blocks-stripped-vertical': 0.2 },
              ransacked: { 'car-on-blocks-stripped-vertical': 0.7, 'car-on-blocks-vertical': 0.3 },
            },
          },
          // A 2-car plan's second bay: another project car parked crosswise (the 1-car bay is too narrow).
          {
            object: 'car-on-blocks-horizontal', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.4,
            skins: { ransacked: { 'car-on-blocks-stripped-horizontal': 0.7, 'car-on-blocks-horizontal': 0.3 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', at: 'side', southFirst: true, chance: 0.6,
            skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
          },
          { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.5, default: 0 } },
          {
            object: 'workbench-vertical', at: 'side', chance: 0.3,
            skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
          },
          { object: 'lawnmower', at: ['side', 'open'], southFirst: true, chance: 0.6 },
          {
            object: { 'tire-pile-2-variation-1': 1, 'tire-pile-2-variation-2': 1, 'tire-pile-3-variation-1': 1 },
            sheet: 'junk', at: 'side', southFirst: true, chance: 0.5,
          },
        ],
      },
    },
    // The auto repair shop (`CONFIG.autoShopInteriors`): the shared `garage-props` sheet — the car up on
    // the two-post lift in the open bay (now and then just on blocks), the tool chest, compressor and
    // engine hoist round it, benches and racks on the walls, tires stacked by the side wall; the parts
    // room racked out with parts shelving.
    'auto-shop': {
      seedSalt: 0xA572,
      sheet: 'garage-props',
      zones: {
        bay: [
          {
            object: 'car-on-lift-vertical', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.95,
            skins: {
              abandoned: { 'car-on-lift-vertical': 0.65, 'car-on-lift-stripped-vertical': 0.15, 'car-on-blocks-vertical': 0.2 },
              ransacked: { 'car-on-lift-stripped-vertical': 0.45, 'lift-empty-vertical': 0.3, 'car-on-blocks-stripped-vertical': 0.25 },
            },
          },
          // A second car waiting its turn, crosswise on blocks beside the lift.
          {
            object: 'car-on-blocks-horizontal', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.35,
            skins: {
              abandoned: { 'car-on-blocks-horizontal': 0.7, 'car-on-blocks-stripped-horizontal': 0.3 },
              ransacked: { 'car-on-blocks-stripped-horizontal': 0.75, 'car-on-blocks-horizontal': 0.25 },
            },
          },
          {
            object: 'workbench-horizontal', at: 'wall', chance: 0.7,
            skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
          },
          {
            object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.85,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          { object: 'air-compressor', at: ['side', 'wall'], chance: 0.7 },
          { object: 'engine-hoist', at: ['open', 'side'], southFirst: true, chance: 0.6 },
          { object: 'engine-block', at: ['side', 'open'], southFirst: true, chance: { ransacked: 0.5, default: 0.35 } },
          {
            object: 'workbench-vertical', at: 'side', chance: 0.4,
            skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
          },
          {
            object: { 'tire-pile-2-variation-1': 1, 'tire-pile-3-variation-1': 1, 'tire-pile-3-variation-2': 1 },
            sheet: 'junk', at: 'side', southFirst: true, chance: 0.7,
          },
          { object: 'gas-can', at: ['side', 'open'], southFirst: true, chance: 0.5 },
          { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.4 },
          { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.4, default: 0 } },
        ],
        parts: [
          {
            object: 'parts-shelving', at: 'wall',
            skins: {
              abandoned: { 'parts-shelving': 0.6, 'parts-shelving-looted': 0.4 },
              ransacked: { 'parts-shelving-looted': 0.8, 'parts-shelving': 0.2 },
            },
          },
          {
            object: 'shelving-rack-stocked', at: 'wall', chance: 0.6,
            skins: {
              abandoned: { 'shelving-rack-stocked': 0.6, 'shelving-rack-sparse': 0.4 },
              ransacked: 'shelving-rack-sparse',
            },
          },
          {
            object: 'parts-shelving-vertical', at: 'side',
            skins: {
              abandoned: { 'parts-shelving-vertical': 0.6, 'parts-shelving-looted-vertical': 0.4 },
              ransacked: { 'parts-shelving-looted-vertical': 0.8, 'parts-shelving-vertical': 0.2 },
            },
          },
          {
            object: 'shelving-rack-stocked-vertical', at: 'side',
            skins: {
              abandoned: { 'shelving-rack-stocked-vertical': 0.6, 'shelving-rack-sparse-vertical': 0.4 },
              ransacked: 'shelving-rack-sparse-vertical',
            },
          },
          {
            object: 'parts-shelving-vertical', at: 'side', chance: 0.5,
            skins: { ransacked: { 'parts-shelving-looted-vertical': 0.7, 'parts-shelving-vertical': 0.3 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', at: 'side', chance: 0.6,
            skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
          },
          {
            object: { 'tire-single-variation-1': 1, 'tire-pile-2-variation-2': 1 },
            sheet: 'junk', at: ['side', 'wall'], chance: 0.5,
          },
          {
            object: 'paint-cans', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'paint-cans-spilled': 0.6, 'paint-cans': 0.4 } },
          },
        ],
      },
    },
    // The motor pool garage (`CONFIG.motorPoolInteriors`): the shared `garage-props` sheet — a Humvee husk
    // on blocks in the bays (stripped or burnt out when ransacked; now and then a car on blocks instead)
    // with the engine hoist and pulled engine block, tires, gas and jerry cans by the side wall, a jerry can
    // rack on the back wall; the tool strip's benches, rolling tool chest, parts shelving and a wall locker.
    'motor-pool': {
      seedSalt: 0x3B03,
      sheet: 'garage-props',
      zones: {
        bays: [
          {
            object: 'humvee-husk-vertical', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.97,
            skins: {
              abandoned: { 'humvee-husk-vertical': 0.75, 'humvee-husk-stripped-vertical': 0.17, 'car-on-blocks-vertical': 0.08 },
              ransacked: { 'humvee-husk-stripped-vertical': 0.5, 'humvee-husk-burnt-vertical': 0.42, 'car-on-blocks-stripped-vertical': 0.08 },
            },
          },
          { object: 'engine-hoist', at: ['open', 'side'], southFirst: true, chance: 0.65 },
          { object: 'engine-block', at: ['side', 'open'], southFirst: true, chance: { ransacked: 0.6, default: 0.45 } },
          {
            object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.6,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          {
            object: { 'tire-pile-2-variation-1': 1, 'tire-pile-3-variation-1': 1, 'tire-pile-3-variation-2': 1 },
            sheet: 'junk', at: 'side', southFirst: true, chance: 0.75,
          },
          { object: 'gas-can', at: ['side', 'open'], southFirst: true, chance: 0.6 },
          { object: 'jerry-cans-olive', at: ['side', 'open'], southFirst: true, chance: 0.75 },
          { object: 'jerry-cans-olive', at: ['side', 'open'], chance: { ransacked: 0.25, default: 0.4 } },
          { object: 'jerry-can-rack-horizontal', at: 'wall', chance: { ransacked: 0.3, default: 0.55 } },
          { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.5 },
          { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.35, default: 0 } },
        ],
        tools: [
          {
            object: 'workbench-vertical', at: 'side',
            skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
          },
          {
            object: 'parts-shelving-vertical', at: 'side',
            skins: {
              abandoned: { 'parts-shelving-vertical': 0.6, 'parts-shelving-looted-vertical': 0.4 },
              ransacked: { 'parts-shelving-looted-vertical': 0.8, 'parts-shelving-vertical': 0.2 },
            },
          },
          {
            object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.8,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          { object: 'air-compressor', at: ['side', 'wall'], chance: 0.6 },
          {
            object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
            skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', at: 'side', chance: 0.5,
            skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
          },
        ],
      },
    },
    // The fire station (`CONFIG.fireStationInteriors`): the `firehouse-props` pumper parked in the truck
    // bay off the door column (wrecked when ransacked), turnout gear lockers and hose racks round its
    // walls, the fireman pole, the garage's shelving and tool chest; a row of bunks with footlockers and
    // wall lockers; the house kitchen run and the cabin table in the kitchen.
    'fire-station': {
      seedSalt: 0xF130,
      sheet: 'station-furniture',
      zones: {
        bay: [
          {
            object: 'fire-truck-vertical', sheet: 'firehouse-props', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.97,
            skins: {
              abandoned: { 'fire-truck-vertical': 0.8, 'fire-truck-wrecked-vertical': 0.2 },
              ransacked: { 'fire-truck-wrecked-vertical': 0.7, 'fire-truck-vertical': 0.3 },
            },
          },
          {
            object: 'turnout-locker-bank', sheet: 'firehouse-props', at: ['wall', 'side'],
            skins: {
              abandoned: { 'turnout-locker-bank': 0.75, 'turnout-locker-bank-looted': 0.25 },
              ransacked: { 'turnout-locker-bank-looted': 0.8, 'turnout-locker-bank': 0.2 },
            },
          },
          {
            object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.7,
            skins: {
              abandoned: { 'turnout-locker': 0.75, 'turnout-locker-looted': 0.25 },
              ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 },
            },
          },
          {
            object: 'hose-rack', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.8,
            skins: { abandoned: { 'hose-rack': 0.7, 'hose-rack-empty': 0.3 }, ransacked: { 'hose-rack-empty': 0.75, 'hose-rack': 0.25 } },
          },
          { object: 'fireman-pole', sheet: 'firehouse-props', at: 'open', chance: 0.55 },
          {
            object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.4,
            skins: {
              abandoned: { 'turnout-locker': 0.75, 'turnout-locker-looted': 0.25 },
              ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 },
            },
          },
          {
            object: 'hose-rack', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.4,
            skins: { abandoned: { 'hose-rack': 0.7, 'hose-rack-empty': 0.3 }, ransacked: { 'hose-rack-empty': 0.75, 'hose-rack': 0.25 } },
          },
          {
            object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side', chance: 0.4,
            skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
          },
          {
            object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'wall'], chance: 0.4,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          { object: 'gas-can', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.4 },
        ],
        bunks: [
          { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk1' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
          { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'bunk2' }, 'wall'], chance: 0.8, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
          { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
          { object: 'wall-locker', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        ],
        kitchen: [
          {
            object: { fridge: 0.75, 'fridge-open-broken': 0.25 }, sheet: 'house-furniture', at: 'wall',
            skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
          },
          { object: 'kitchen-counter-sink-horizontal', sheet: 'house-furniture', at: 'wall' },
          { object: 'stove', sheet: 'house-furniture', at: 'wall' },
          { object: 'kitchen-counter-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.6 },
          { id: 'table', object: 'wood-table-horizontal', sheet: 'cabin-furniture', at: ['open', 'south'], chance: 0.85 },
          {
            object: 'folding-chair-steel', at: [{ beside: 'table' }, 'open'], chance: 0.8,
            skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } },
          },
        ],
      },
    },
    // The warehouse (`CONFIG.warehouseInteriors`), from the `warehouse-props` sheet: pallet-rack runs laid end
    // to end across the open floor (`at: 'aisle'`), so they read as parallel east-west aisles, kept off the
    // front door's column (the main north-south corridor); a dead forklift parked near the south wall; pallets,
    // wrapped loads, crate stacks and a pallet jack on the dock strip; a desk, chair and filing cabinet in the
    // office box. The racks are generic: factory / power plant stores reuse them.
    // The concrete ruin (`CONFIG.ruinInteriors`): the `ruin-props` husks and rubble. shelled: shot up — a sandbag
    // firing position under the sandbagged window (its `lore` pin) with an emptied ammo crate, rubble heaps,
    // plaster-dusted furniture where it stood, a toppled filing cabinet / office chair; burnt: the furniture
    // burnt to charred husks, a little rubble; collapsed: the ceiling came down — a fallen beam or slab, big
    // rubble heaps, a stair flight snapped off, dusty furniture half buried. The blown-through back room
    // (`gutted`) takes side-wall pieces and rubble. The door column stays a way in.
    ruin: {
      seedSalt: 0x7B20,
      sheet: 'ruin-props',
      clearDoorways: true,
      zones: {
        hall: [
          {
            object: { 'ceiling-beam-collapsed-horizontal': 0.6, 'ceiling-beam-collapsed-vertical': 0.4 }, at: ['open', 'south', 'side', 'wall'], doorColumn: 'off',
            chance: { collapsed: 0.9, default: 0 },
          },
          { object: 'concrete-slab-fallen-horizontal', at: ['open', 'wall', 'south'], doorColumn: 'off', chance: { collapsed: 0.7, shelled: 0.1, default: 0 } },
          {
            id: 'nest', object: { 'sandbag-nest-horizontal': 0.65, 'sandbag-nest-short-horizontal': 0.35 },
            at: [{ lore: 'window_sandbagged' }, 'wall', 'open', 'south'], doorColumn: 'off', chance: { shelled: 0.75, collapsed: 0.15, burnt: 0.1 },
          },
          { object: 'ammo-crate-empty', at: [{ beside: 'nest' }, 'side', 'wall'], chance: { shelled: 0.55, default: 0.15 } },
          {
            object: { 'rubble-pile-large': 0.6, 'rubble-pile-brick-large': 0.4 }, at: ['wall', 'side', 'south', 'open'], doorColumn: 'off',
            chance: { collapsed: 0.9, shelled: 0.55, burnt: 0.25 },
          },
          { object: 'stair-stub-collapsed', at: ['wall', 'south'], doorColumn: 'off', chance: { collapsed: 0.35, shelled: 0.15, default: 0 } },
          {
            object: 'couch-dusty-horizontal', at: ['wall', 'south'], chance: { shelled: 0.55, burnt: 0.75, collapsed: 0.25 },
            skins: { burnt: 'couch-burnt-horizontal' },
          },
          {
            object: 'table-dusty-horizontal', at: ['open', 'wall'], chance: { shelled: 0.4, burnt: 0.6, collapsed: 0.15 },
            skins: { burnt: 'table-burnt-horizontal' },
          },
          { object: 'chair-dusty', at: ['open', 'side'], chance: { shelled: 0.4, burnt: 0.55, collapsed: 0.15 }, skins: { burnt: 'chair-burnt' } },
          { object: 'wardrobe-dusty', at: ['wall', 'side'], chance: { shelled: 0.35, burnt: 0.55, collapsed: 0.2 }, skins: { burnt: 'wardrobe-burnt' } },
          { object: 'bed-frame-dusty-vertical', at: ['side', 'wall'], chance: { shelled: 0.3, burnt: 0.5, collapsed: 0.15 }, skins: { burnt: 'bed-frame-burnt-vertical' } },
          { object: 'filing-cabinet-toppled-horizontal', at: ['wall', 'side', 'south'], chance: { shelled: 0.35, burnt: 0.15, collapsed: 0.25 } },
          { object: 'office-chair-toppled', sheet: 'police-props', at: ['open', 'side'], chance: { shelled: 0.25, default: 0.1 } },
          { object: 'rubble-pile-horizontal', at: ['wall', 'side', 'south'], chance: { collapsed: 0.75, shelled: 0.5, burnt: 0.3 } },
          ...[0.7, 0.45].map((chance) => ({
            object: { 'rubble-pile-small': 0.6, 'rubble-bricks': 0.4 }, at: ['side', 'south', 'wall', 'open'],
            chance: { burnt: chance * 0.6, default: chance },
          })),
        ],
        back: [
          { object: 'ceiling-beam-collapsed-vertical', at: 'side', chance: { collapsed: 0.6, default: 0 } },
          { object: 'sandbag-nest-short-horizontal', at: ['south', 'wall'], chance: { shelled: 0.35, default: 0.05 } },
          { object: 'wardrobe-dusty', at: 'side', chance: { shelled: 0.35, burnt: 0.5, collapsed: 0.2 }, skins: { burnt: 'wardrobe-burnt' } },
          { object: 'bed-frame-dusty-vertical', at: 'side', chance: { shelled: 0.35, burnt: 0.5, collapsed: 0.2 }, skins: { burnt: 'bed-frame-burnt-vertical' } },
          { object: 'ammo-crate-empty', at: ['side', 'south', 'wall'], chance: { shelled: 0.4, default: 0.1 } },
          { object: 'rubble-pile-horizontal', at: ['south', 'wall'], chance: { collapsed: 0.6, shelled: 0.35, burnt: 0.2 } },
          { object: { 'rubble-pile-small': 0.6, 'rubble-bricks': 0.4 }, at: ['side', 'south', 'wall'], chance: { burnt: 0.35, default: 0.6 } },
        ],
      },
    },
    warehouse: {
      seedSalt: 0xA4E3,
      sheet: 'warehouse-props',
      zones: {
        floor: [
          {
            object: { 'forklift-husk-vertical': 1 }, at: 'open', southFirst: true, doorColumn: 'off', chance: 0.6,
            skins: { ransacked: { 'forklift-husk-vertical': 0.5, 'forklift-husk-burnt-vertical': 0.5 } },
          },
          ...[1, 1, 1, 1, 1, 1, 0.9, 0.9, 0.9, 0.8, 0.8, 0.8].map((chance) => ({
            object: {
              'warehouse-rack-stocked-horizontal': 0.35, 'warehouse-rack-sparse-horizontal': 0.25, 'warehouse-rack-empty-horizontal': 0.05,
              'warehouse-rack-stocked-short-horizontal': 0.2, 'warehouse-rack-sparse-short-horizontal': 0.15,
            },
            at: 'aisle', doorColumn: 'off', chance,
            skins: {
              ransacked: {
                'warehouse-rack-sparse-horizontal': 0.25, 'warehouse-rack-empty-horizontal': 0.25, 'warehouse-rack-toppled-horizontal': 0.2,
                'warehouse-rack-sparse-short-horizontal': 0.15, 'warehouse-rack-empty-short-horizontal': 0.15,
              },
            },
          })),
        ],
        dock: [
          {
            object: 'pallet-wrapped-tower', at: ['side', 'open'],
            skins: { ransacked: { 'pallet-wrapped-tower-torn': 0.7, 'pallet-wrapped-tower': 0.3 } },
          },
          { object: 'crate-stack-wooden', at: ['side', 'open'], chance: 0.7 },
          { object: { 'pallet-stack-variation-1': 1, 'pallet-stack-variation-2': 1 }, sheet: 'industrial-props', at: ['side', 'open'] },
          { object: { 'pallet-flat-variation-1': 1, 'pallet-flat-variation-2': 1 }, sheet: 'industrial-props', at: ['side', 'open'], chance: 0.6 },
          { object: 'box-pallet-horizontal', sheet: 'retail-props', at: ['side', 'open'], chance: 0.6 },
          { object: 'pallet-jack', at: ['side', 'open'], chance: 0.75 },
          { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.4 },
          {
            object: 'forklift-husk-vertical', at: 'open', chance: 0.2,
            skins: { ransacked: { 'forklift-husk-vertical': 0.5, 'forklift-husk-burnt-vertical': 0.5 } },
          },
        ],
        office: [
          {
            id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: 'wall',
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9,
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'], chance: 0.85,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.4,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
      },
    },
    // The factory floor (`CONFIG.factoryInteriors`), from the `factory-props` sheet: the big machines stand free on
    // the floor (`open`, a clear ring round each, `scatter`ed so they spread out as obstacles to walk between), kept
    // off the front door's column (the main corridor); conveyor sections laid end to end into a line (`aisle`); parts bins, a
    // drill press, a tool chest / workbench, switchgear, a generator, a pallet jack, crates and drums along the
    // walls. control: the console bank on the back wall with a chair at it, a CRT desk, a filing cabinet. lockers:
    // locker banks and wall lockers down the side walls, a bench in the middle. Ransacked swaps in the broken twins.
    factory: {
      seedSalt: 0xFAC5,
      sheet: 'factory-props',
      zones: {
        floor: [
          {
            object: 'stamping-press', at: 'open', doorColumn: 'off', scatter: true, chance: 0.9,
            skins: { abandoned: { 'stamping-press': 0.75, 'stamping-press-broken': 0.25 }, ransacked: { 'stamping-press-broken': 0.7, 'stamping-press': 0.3 } },
          },
          ...[0.85, 0.35].map((chance) => ({
            object: 'lathe-horizontal', at: 'open', doorColumn: 'off', scatter: true, chance,
            skins: { abandoned: { 'lathe-horizontal': 0.75, 'lathe-stripped-horizontal': 0.25 }, ransacked: { 'lathe-stripped-horizontal': 0.7, 'lathe-horizontal': 0.3 } },
          })),
          {
            object: 'injection-molder', at: 'open', doorColumn: 'off', scatter: true, chance: 0.7,
            skins: { abandoned: { 'injection-molder': 0.75, 'injection-molder-wrecked': 0.25 }, ransacked: { 'injection-molder-wrecked': 0.7, 'injection-molder': 0.3 } },
          },
          ...[0.85, 0.85, 0.7, 0.5].map((chance) => ({
            object: { 'conveyor-horizontal': 0.5, 'conveyor-crates-horizontal': 0.5 }, at: 'aisle', doorColumn: 'off', chance,
            skins: { ransacked: { 'conveyor-jammed-horizontal': 0.6, 'conveyor-horizontal': 0.25, 'conveyor-crates-horizontal': 0.15 } },
          })),
          {
            object: 'drill-press', at: ['side', 'wall', 'open'], chance: 0.6,
            skins: { abandoned: { 'drill-press': 0.75, 'drill-press-broken': 0.25 }, ransacked: { 'drill-press-broken': 0.7, 'drill-press': 0.3 } },
          },
          ...[0.75, 0.5].map((chance) => ({
            object: 'parts-bin', at: ['side', 'south', 'open'], chance,
            skins: { abandoned: { 'parts-bin': 0.8, 'parts-bin-spilled': 0.2 }, ransacked: { 'parts-bin-spilled': 0.7, 'parts-bin': 0.3 } },
          })),
          {
            object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'south'], chance: 0.5,
            skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
          },
          {
            object: 'workbench-horizontal', sheet: 'garage-props', at: ['south', 'wall'], chance: 0.45,
            skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
          },
          {
            object: 'switchgear-cabinet', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.6,
            skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
          },
          {
            object: 'generator-broken', sheet: 'utility-props', at: ['south', 'side'], doorColumn: 'off', chance: 0.3,
            skins: { abandoned: { 'generator-broken': 0.7, 'generator-running': 0.3 } },
          },
          { object: 'pallet-jack', sheet: 'warehouse-props', at: ['side', 'open'], chance: 0.4 },
          { object: 'crate-stack-wooden', sheet: 'warehouse-props', at: ['side', 'south'], chance: 0.35 },
          { object: { 'oil-drum-rusty': 2, 'oil-drum-rusty-cluster-3-variation-1': 1 }, sheet: 'industrial-props', at: ['side', 'south'], chance: 0.55 },
        ],
        control: [
          {
            id: 'console', object: 'control-console-horizontal', at: ['wall', 'south'],
            skins: { abandoned: { 'control-console-horizontal': 0.8, 'control-console-smashed-horizontal': 0.2 }, ransacked: { 'control-console-smashed-horizontal': 0.75, 'control-console-horizontal': 0.25 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85,
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['wall', 'south', 'open'], chance: 0.6,
            skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
          },
          {
            object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.6,
            skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
          },
          {
            object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall', 'south'], chance: 0.7,
            skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
          },
        ],
        lockers: [
          ...[1, 0.8].map((chance) => ({
            object: 'wall-locker-bank', sheet: 'station-furniture', at: ['side', 'wall'], chance,
            skins: { abandoned: { 'wall-locker-bank': 0.8, 'wall-locker-bank-open': 0.2 }, ransacked: { 'wall-locker-bank-open': 0.75, 'wall-locker-bank': 0.25 } },
          })),
          { object: { 'bench-vertical': 1, 'bench-horizontal': 1 }, sheet: 'cellar-props', at: ['open', 'side', 'south', 'wall'], chance: 0.8 },
          ...[0.8, 0.6, 0.4].map((chance) => ({
            object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance,
            skins: { abandoned: { 'wall-locker': 0.8, 'wall-locker-open': 0.2 }, ransacked: { 'wall-locker-open': 0.75, 'wall-locker': 0.25 } },
          })),
        ],
      },
    },
  },

  // Indoor FLOOR SETS (`paintZoneFloors`, lib/floors.mjs): named, so every interior whose layout names
  // zones can share one — `house` is THE shared house set (two-story house, farmhouse, motel, trailer
  // reuse it). Sheets are tools/ground-tile-generator's indoor floors in tilesets.json. Tables keyed by
  // skin fall back to `default`.
  //   zones     zone -> floor sheet weights, rolled once per zone (`fallback` for an unnamed zone)
  //   skinZones per skin: zone -> floor sheet weights that replace `zones[zone]` for that skin
  //   variants  per skin: centre-variant weights [plain, 1, 2, 3, 4] per floor cell (#4 is the stained one)
  //   doormat   per skin: chance of one multi-tile mat (`kinds` weights, `<kind>_<col>_<row>` on `sheet`)
  //             on the floor cell inside the front door (`start`; `offsetY` rows further in)
  //   rugs      zone -> chance of one straight-edged rug, `sheets` weights, size range, centre variants
  //   lines     per skin: zone -> chance of painted north-south stall lines (`kind` / `wornKind` 1x3 cells on
  //             `sheet`, one about every `stall` cells, `worn` chance per cell); a list is several passes
  //   runner    per skin: zone -> chance of one carpet runner down the front door's column (`kind` / `wornKind`
  //             1x3 cells on `sheet`, either per skin; `worn` chance per cell) — a church aisle
  //   stamps    per skin: zone -> chance of one multi-tile decal (`kinds` weights, `<kind>_<col>_<row>` on `sheet`)
  //             (`keepClear`: its cells join the passages)
  //   sills     per skin: chance of a 3x1 strip of `kinds` (`<kind>_<col>_0` on `sheet`) under the lore pins whose
  //             decor starts with `decor` (else `width` cells centred on `zone`'s top row) — the lab's blast door
  //   decals    per skin: chance per open floor cell, then `kinds` weights (the sheet's `decals` names),
  //             times `byZone` multipliers; or a list of such passes, each its own `sheet`
  //             (`clearOverlay`: off overlaid cells — stamps, sills, mats)
  //   liquidEdge `<kind>_<col>_0` cells of `sheet` along every floor cell north of liquid floor (a dock lip)
  floorSets: {
    // The power plant (`CONFIG.powerPlantInteriors`): sealed concrete / riveted bunker plate (the outdoor `metal-grate`
    // deck now and then) in the turbine hall, the open `trough` of glowing `radioactive-sludge` (`liquid`, animated)
    // behind its hazard-striped lip (`liquidEdge`), the grate `catwalk` over it; radiation trefoils and turbine
    // plinths, cable trenches, a sealed hatch; sludge splashes, glowing prints and drips, irradiated scorches; a
    // tidy vinyl / linoleum control room with its shift logs and a dropped dosimeter, a concrete workshop.
    'power-plant': {
      seedSalt: 0x9E7B,
      zones: {
        hall: { 'concrete-floor': 0.4, 'bunker-plate': 0.3, 'concrete-military': 0.2, 'metal-grate': 0.1 },
        control: { 'vinyl-plain': 0.55, linoleum: 0.45 },
        workshop: { 'concrete-floor': 0.6, 'concrete-military': 0.4 },
        trough: { 'radioactive-sludge': 1 },
        catwalk: { 'metal-grate': 1 },
      },
      fallback: 'concrete-floor',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
      liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
      lines: {
        sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
        zones: { default: { hall: 0.5 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
      stamps: [
        { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.75 }, ransacked: { hall: 0.65 } }, kinds: { default: { radiation_trefoil: 1 } } },
        { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.7 } }, kinds: { default: { turbine_plinth: 1 } } },
        { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.4 } }, kinds: { default: { turbine_plinth: 1 } } },
        { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.35, workshop: 0.3, control: 0.25 } }, kinds: { default: { cable_trench_ew: 1 } } },
        { sheet: 'utility-floor-decals', zones: { default: { hall: 0.25 } }, kinds: { default: { maintenance_hatch: 1 } } },
        { sheet: 'factory-floor-decals', zones: { default: { workshop: 0.4 } }, kinds: { default: { machine_footprint: 1 } } },
      ],
      decals: [
        {
          sheet: 'power-plant-floor-decals',
          chance: { default: 0.04, ransacked: 0.065 },
          kinds: {
            default: { sludge_splash: 2, sludge_prints: 1.5, sludge_drips: 2, irradiated_stain: 1, sludge_crust: 1.5, dosimeter: 0.3, rad_stencil: 0.5 },
            ransacked: { sludge_splash: 3, sludge_prints: 3, sludge_drips: 2, irradiated_stain: 1.5, sludge_crust: 1.5, dosimeter: 0.6, rad_stencil: 0.4 },
          },
          byZone: {
            control: { sludge_splash: 0.1, sludge_prints: 0.8, sludge_drips: 0, irradiated_stain: 0.2, sludge_crust: 0.1, dosimeter: 4, rad_stencil: 0 },
            workshop: { sludge_splash: 0.5, sludge_drips: 0.5, sludge_crust: 0.5, dosimeter: 1.5, rad_stencil: 0.5 },
            catwalk: { sludge_splash: 1.5, sludge_drips: 2, sludge_prints: 1, irradiated_stain: 0, sludge_crust: 0.5, dosimeter: 0, rad_stencil: 0 },
          },
        },
        {
          sheet: 'utility-floor-decals',
          chance: { default: 0.03, ransacked: 0.05 },
          kinds: {
            default: {
              sludge_leak: 2, pipe_stub: 1, pipe_stub_open: 0.3, cable_floor: 1, hatch_round: 0.3, scorch_mark: 1, rust_stain: 1,
              coolant_spill: 0.6, drip_puddle: 0.8, bolts_washers: 1, wrench: 0.4, grit: 2,
            },
            ransacked: {
              sludge_leak: 2.5, pipe_stub: 0.6, pipe_stub_open: 1, cable_floor: 1, hatch_round: 0.3, scorch_mark: 2, rust_stain: 1,
              coolant_spill: 1, drip_puddle: 0.8, bolts_washers: 2, wrench: 0.8, grit: 3,
            },
          },
          byZone: {
            control: {
              sludge_leak: 0, pipe_stub: 0, pipe_stub_open: 0, hatch_round: 0, rust_stain: 0, coolant_spill: 0, drip_puddle: 0,
              bolts_washers: 0, wrench: 0, cable_floor: 1.5, scorch_mark: 1, grit: 0.4,
            },
            catwalk: { pipe_stub: 0, pipe_stub_open: 0, cable_floor: 0, hatch_round: 0, coolant_spill: 0 },
          },
        },
        {
          sheet: 'factory-floor-decals',
          chance: { default: 0.02, ransacked: 0.035 },
          kinds: {
            default: { metal_swarf: 2, bolt_plate: 1, weld_spatter: 1, cutting_fluid: 1, scrap_offcuts: 1 },
            ransacked: { metal_swarf: 2, bolt_plate: 1.5, weld_spatter: 1, cutting_fluid: 1, scrap_offcuts: 2.5, chain_links: 1 },
          },
          byZone: {
            workshop: { metal_swarf: 2, weld_spatter: 2, cutting_fluid: 1.5 },
            control: { metal_swarf: 0, bolt_plate: 0, weld_spatter: 0, cutting_fluid: 0, scrap_offcuts: 0, chain_links: 0 },
            catwalk: { bolt_plate: 0, cutting_fluid: 0, scrap_offcuts: 0 },
          },
        },
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.04, ransacked: 0.07 },
          kinds: { default: { paper_logs: 1 } },
          byZone: { hall: { paper_logs: 0 }, workshop: { paper_logs: 0 }, catwalk: { paper_logs: 0 } },
        },
      ],
    },
    // The power plant's pipe galleries (`networks['power-plant-galleries']`): grate ledges either side of the open
    // `radioactive-sludge` channel down every tunnel (its hazard-striped lip on the north ledge, `liquidEdge`), concrete
    // / bunker plate junctions and alcoves; trefoils and sealed hatches, sludge splashes and drips, leaks, rust, grit.
    'power-plant-galleries': {
      seedSalt: 0x9E7C,
      zones: {
        tunnel: { 'metal-grate': 0.8, 'bunker-plate': 0.2 },
        junction: { 'concrete-floor': 0.4, 'bunker-plate': 0.4, 'metal-grate': 0.2 },
        alcove: { 'concrete-floor': 0.6, 'bunker-plate': 0.4 },
        channel: { 'radioactive-sludge': 1 },
      },
      fallback: 'concrete-floor',
      variants: { default: [0.42, 0.18, 0.15, 0.13, 0.12], ransacked: [0.3, 0.16, 0.16, 0.18, 0.2] },
      liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
      liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
      stamps: [
        { sheet: 'power-plant-floor-decals', zones: { default: { junction: 0.5 } }, kinds: { default: { radiation_trefoil: 1 } } },
        { sheet: 'utility-floor-decals', zones: { default: { junction: 0.3, alcove: 0.2 } }, kinds: { default: { maintenance_hatch: 1 } } },
      ],
      decals: [
        {
          sheet: 'power-plant-floor-decals',
          chance: { default: 0.06, ransacked: 0.09 },
          kinds: {
            default: { sludge_splash: 3, sludge_prints: 1, sludge_drips: 3, irradiated_stain: 1, sludge_crust: 2, dosimeter: 0.2, rad_stencil: 0.6 },
            ransacked: { sludge_splash: 3, sludge_prints: 2.5, sludge_drips: 3, irradiated_stain: 1.5, sludge_crust: 2, dosimeter: 0.4, rad_stencil: 0.4 },
          },
        },
        {
          sheet: 'utility-floor-decals',
          chance: { default: 0.05, ransacked: 0.07 },
          kinds: {
            default: { sludge_leak: 3, drip_puddle: 2, rust_stain: 2, pipe_stub: 1, sump_grate: 1, grit: 2, bolts_washers: 0.6, cable_floor: 0.5 },
            ransacked: { sludge_leak: 3, drip_puddle: 2, rust_stain: 2, pipe_stub_open: 1, grit: 3, wrench: 0.5, scorch_mark: 1, bolts_washers: 1 },
          },
        },
      ],
    },
    // The blast-door vestibule (`CONFIG.vestibuleInteriors`): THE shared bunker deck plate; the lab's hazard-striped
    // blast-door sill under the jammed-open door by the stairs (`doormat`) and under the sealed one (`sills`), the
    // decon drain in the airlock floor (fouled once ransacked), decon puddles and foam, stripped-off hazmat gear.
    'blast-vestibule': {
      seedSalt: 0xB1A6,
      zones: { airlock: { 'bunker-plate': 1 } },
      fallback: 'bunker-plate',
      variants: {
        default: [0.5, 0.16, 0.14, 0.1, 0.1],
        ransacked: [0.3, 0.14, 0.18, 0.18, 0.2],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      doormat: {
        sheet: 'bunker-floor-decals', offsetY: 1,
        chance: { default: 1 },
        kinds: {
          default: { blast_threshold_ew_worn: 0.6, blast_threshold_ew: 0.4 },
          ransacked: { blast_threshold_ew_worn: 1 },
          lockdown: { blast_threshold_ew_worn: 0.3, blast_threshold_ew: 0.7 },
        },
      },
      sills: {
        sheet: 'bunker-floor-decals', decor: 'blast_door', zone: 'airlock', width: 3, links: true, row: 2,
        chance: { default: 1 },
        kinds: {
          default: { blast_threshold_ew: 0.7, blast_threshold_ew_worn: 0.3 },
          ransacked: { blast_threshold_ew: 0.1, blast_threshold_ew_worn: 0.9 },
          lockdown: { blast_threshold_ew: 1 },
        },
      },
      stamps: [{
        sheet: 'vestibule-floor-decals', keepClear: true,
        zones: { default: { airlock: 0.85 }, lockdown: { airlock: 0.95 } },
        kinds: {
          default: { decon_drain: 0.8, decon_drain_fouled: 0.2 },
          ransacked: { decon_drain_fouled: 0.75, decon_drain: 0.25 },
          lockdown: { decon_drain: 1 },
        },
      }, {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { airlock: 0.35 } },
        kinds: { default: { blood_trail: 1 } },
      }],
      decals: [{
        sheet: 'vestibule-floor-decals', clearOverlay: true,
        chance: { default: 0.09, ransacked: 0.12, lockdown: 0.1 },
        kinds: {
          default: {
            chemical_residue: 2, respirator_filters: 1.5, decon_puddle: 1.2, drain_grate: 1.2, decon_foam: 1, hazmat_glove: 1,
            suit_scraps: 1, drain_grate_rusted: 0.8, wet_footprints: 0.8, squeegee_streaks: 0.6,
          },
          ransacked: {
            suit_scraps: 2.5, blood_wash: 2.5, respirator_filters: 2, hazmat_glove: 1.5, wet_footprints: 1.5, drain_grate_rusted: 1.2,
            chemical_residue: 1, decon_puddle: 1, decon_foam: 0.8, drain_grate: 0.4,
          },
          lockdown: {
            sealant_spill: 2.5, decon_foam: 2.5, decon_puddle: 2, wet_footprints: 1.5, squeegee_streaks: 1.5, chemical_residue: 1.5,
            drain_grate: 1.5, respirator_filters: 0.6,
          },
        },
      }, {
        sheet: 'military-floor-decals', clearOverlay: true,
        chance: { default: 0.03, ransacked: 0.08, lockdown: 0.02 },
        kinds: {
          default: { boot_prints: 2, scuff_marks: 2, dust: 2, grime: 1 },
          ransacked: { blood: 2, blood_drag: 1.5, shell_casings: 1.5, boot_prints: 1, scuff_marks: 1, glass: 0.5 },
          lockdown: { boot_prints: 1, scuff_marks: 1.5, dust: 1, grime: 1 },
        },
      }],
    },
    // The lab surface-entrance building (`CONFIG.labEntranceInteriors`): the shared military floors in the
    // lobby and checkpoint, THE shared bunker deck plate in the vault; the blast door's hazard-striped sill
    // under its pins (`sills`), the sealed freight-lift deck in the vault, the checkpoint's queue line
    // (quarantine tape instead in lockdown), an AUTHORIZED PERSONNEL stripe inside the door, evacuee litter.
    'lab-entrance': {
      seedSalt: 0x1AB2,
      zones: {
        lobby: { 'concrete-military': 0.85, 'bunker-plate': 0.15 },
        checkpoint: { 'linoleum-olive': 0.55, 'concrete-military': 0.25, 'bunker-plate': 0.2 },
        vault: { 'bunker-plate': 1 },
      },
      fallback: 'concrete-military',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      doormat: {
        sheet: 'armory-floor-decals', offsetY: 1,
        chance: { default: 0.6, lockdown: 0.85 },
        kinds: {
          default: { authorized_stripe_ew: 0.6, authorized_stripe_ew_worn: 0.4 },
          ransacked: { authorized_stripe_ew: 0.15, authorized_stripe_ew_worn: 0.85 },
          lockdown: { authorized_stripe_ew: 1 },
        },
      },
      sills: {
        sheet: 'bunker-floor-decals', decor: 'blast_door', zone: 'vault', width: 3,
        chance: { default: 1 },
        kinds: {
          default: { blast_threshold_ew: 0.7, blast_threshold_ew_worn: 0.3 },
          ransacked: { blast_threshold_ew: 0.1, blast_threshold_ew_worn: 0.9 },
          lockdown: { blast_threshold_ew: 1 },
        },
      },
      lines: [{
        // Lockdown: quarantine tape strung across the checkpoint's middle row.
        sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
        zones: { default: {}, lockdown: { checkpoint: 0.8 } },
      }, {
        sheet: 'bunker-floor-decals', kind: 'queue_line_ew', axis: 'ew', center: true,
        zones: { default: { checkpoint: 0.85 }, ransacked: { checkpoint: 0.7 } },
      }],
      stamps: [{
        sheet: 'bunker-floor-decals', keepClear: true,
        zones: { default: { vault: 0.9 }, lockdown: { vault: 1 } },
        kinds: { default: { freight_lift: 1 } },
      }, {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { lobby: 0.4, checkpoint: 0.3 } },
        kinds: { default: { blood_trail: 1 } },
      }],
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.05, ransacked: 0.14, lockdown: 0.035 },
        kinds: {
          default: { boot_prints: 2.5, scuff_marks: 2.5, dust: 2, paperwork: 1.5, grime: 1, cigarette_butts: 0.8, mud: 0.6 },
          ransacked: {
            blood: 2, blood_drag: 1.2, glass: 1.8, shell_casings: 1.6, paperwork: 2, boot_prints: 2, mud: 1.2,
            scuff_marks: 1, grime: 1, mre_wrapper: 0.6, dog_tags: 0.3, cable_cut: 0.3,
          },
          lockdown: { dust: 3, boot_prints: 1.5, scuff_marks: 1.5, grime: 0.8 },
        },
        byZone: {
          checkpoint: { cable_cut: 2, glass: 1.5 },
          vault: { paperwork: 0.3, cigarette_butts: 0.3, mud: 0.4, mre_wrapper: 0, dust: 1.5 },
        },
      }, {
        // Evacuee litter: dropped ID badges, luggage tags and evacuation orders by the door, keycards at the
        // checkpoint, stand-here prints where the queue stood.
        sheet: 'bunker-floor-decals',
        chance: { default: 0.06, ransacked: 0.09, lockdown: 0.03 },
        kinds: {
          default: { evac_papers: 2.5, luggage_tag: 2, id_badge: 1.5, keycard: 0.8, stand_here: 1 },
          ransacked: { evac_papers: 3, luggage_tag: 2.5, id_badge: 2, keycard: 1, stand_here: 0.5 },
        },
        byZone: {
          lobby: { stand_here: 0, keycard: 0.4 },
          checkpoint: { stand_here: 2.5, keycard: 2.5, luggage_tag: 0.4 },
          vault: { stand_here: 0, luggage_tag: 0, evac_papers: 0.3, id_badge: 0.6 },
        },
      }, {
        // Lockdown / ransacked lab breadcrumbs: a chemical spill and bloody prints by the vault.
        sheet: 'medical-floor-decals',
        chance: { default: 0, ransacked: 0.025, lockdown: 0.02 },
        kinds: { default: { chemical_spill: 1, bloody_footprints: 1 }, lockdown: { chemical_spill: 2, biohazard_bag: 1 } },
        byZone: { lobby: { chemical_spill: 0.3, biohazard_bag: 0.3 }, checkpoint: { chemical_spill: 0.6 } },
      }],
    },
    // The command building (`CONFIG.commandInteriors`): the shared military floors — olive linoleum in the
    // briefing room and staff office, thin office carpet in the CO's office, sealed concrete in the
    // records room; paperwork everywhere, drifts of it in the records room, brass and blood once ransacked.
    command: {
      seedSalt: 0xC0A2,
      zones: {
        briefing: { 'linoleum-olive': 0.8, 'concrete-military': 0.2 },
        office: { 'linoleum-olive': 0.85, 'linoleum-green': 0.15 },
        records: { 'concrete-military': 0.6, 'linoleum-olive': 0.4 },
        co: { 'carpet-thin': 0.85, 'linoleum-olive': 0.15 },
      },
      fallback: 'linoleum-olive',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.05, ransacked: 0.15 },
        kinds: {
          default: { paperwork: 3, boot_prints: 2.5, scuff_marks: 2.5, dust: 2, grime: 1, mud: 0.8, cigarette_butts: 1, cable_coil: 0.4 },
          ransacked: {
            paperwork: 4, boot_prints: 2.5, shell_casings: 2, blood: 1.5, blood_drag: 1, glass: 1.5, mud: 1.5,
            cigarette_butts: 1.2, grime: 1.2, scuff_marks: 1.2, mre_wrapper: 0.8, dog_tags: 0.4, cable_cut: 0.4,
          },
        },
        byZone: {
          briefing: { cigarette_butts: 2, cable_coil: 2 },
          records: { paperwork: 3, dust: 2.5, grime: 1.5, mud: 0.3, cigarette_butts: 0.3, cable_coil: 0 },
          co: { mud: 0.3, scuff_marks: 0.5, cable_coil: 0, shell_casings: 1.5 },
        },
      }, {
        // Spilled files drifted across the records room floor (its own pass: the room only).
        sheet: 'military-floor-decals',
        chance: { default: 0.1, ransacked: 0.22 },
        kinds: { default: { paperwork: 3, dust: 1 }, ransacked: { paperwork: 4, dust: 0.6 } },
        byZone: { briefing: { paperwork: 0, dust: 0 }, office: { paperwork: 0, dust: 0 }, co: { paperwork: 0, dust: 0 } },
      }],
    },
    // The police station (`CONFIG.policeInteriors`): government-green linoleum lobby and bullpen (the
    // ranger station's `linoleum-green`), bare concrete armory and cell block; a mat inside the door,
    // boot prints and paper tracked through, blood and glass once it's been ransacked.
    police: {
      seedSalt: 0x9F18,
      zones: {
        lobby: { 'linoleum-green': 0.85, 'vinyl-plain': 0.15 },
        bullpen: { 'linoleum-green': 1 },
        armory: { 'concrete-floor': 1 },
        cells: { 'concrete-floor': 1 },
      },
      fallback: 'linoleum-green',
      variants: {
        default: [0.42, 0.2, 0.16, 0.12, 0.1],
        ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
      },
      doormat: {
        sheet: 'storefront-floor-decals', offsetY: 1,
        chance: { default: 0.75 },
        kinds: { default: { doormat_worn: 0.6, doormat: 0.4 } },
      },
      decals: {
        sheet: 'floor-stains',
        chance: { default: 0.06, ransacked: 0.15 },
        kinds: {
          default: { boot_prints: 3, paper: 2.5, water_stain: 2, grime: 1.5, water_stain_large: 0.5, plaster: 0.5 },
          ransacked: { paper: 3, boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1, plaster: 1, soot: 0.5 },
        },
        byZone: {
          bullpen: { paper: 2 },
          armory: { paper: 0.2, grime: 2, boot_prints: 1.5 },
          cells: { paper: 0.2, grime: 3, water_stain: 2, blood: 1.5, crumbs: 1 },
        },
      },
    },
    // The police evidence room (`CONFIG.evidenceRoomInteriors`, down the station's stairs): the `intake` room's
    // institutional linoleum or bare slab, the caged `lockup` concrete; case files, bags and tags spilt off the
    // shelves, the ransacked skin's broken seals, scene photos, evidence tents and the 2x2 chalk outline.
    'evidence-room': {
      seedSalt: 0xF1E7,
      zones: { intake: { 'linoleum-green': 0.6, 'concrete-floor': 0.4 }, lockup: { 'concrete-floor': 1 } },
      fallback: 'concrete-floor',
      variants: {
        default: [0.4, 0.2, 0.16, 0.12, 0.12],
        ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
      },
      stamps: {
        sheet: 'lower-level-floor-decals',
        zones: { default: { intake: 0.1 }, ransacked: { intake: 0.45 } },
        kinds: { default: { chalk_outline: 1 } },
      },
      decals: [
        {
          sheet: 'lower-level-floor-decals',
          chance: { default: 0.05, ransacked: 0.12 },
          kinds: {
            default: { case_files: 2.5, evidence_tag: 2, evidence_bag: 1.5, polaroids: 0.8, evidence_marker: 0.5, broken_seal: 0.4 },
            ransacked: { case_files: 3, broken_seal: 2.5, evidence_bag: 2.5, evidence_tag: 2, polaroids: 2, evidence_marker: 1.5 },
          },
          byZone: {
            intake: { case_files: 1.5, polaroids: 1.5 },
            lockup: { case_files: 0.4, polaroids: 0.4, evidence_bag: 1.5, evidence_tag: 1.5, broken_seal: 1.5 },
          },
        },
        {
          sheet: 'floor-stains',
          chance: { default: 0.06, ransacked: 0.12 },
          kinds: {
            default: { grime: 3, water_stain: 2.5, boot_prints: 2, paper: 2, water_stain_large: 0.8, plaster: 0.5 },
            ransacked: { paper: 3, boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1, plaster: 1 },
          },
          byZone: { lockup: { paper: 0.3, grime: 1.5 } },
        },
        {
          sheet: 'armory-floor-decals',
          chance: { default: 0.03, ransacked: 0.06 },
          kinds: {
            default: { anchor_bolts: 1, loose_rounds: 1, ammo_carton: 1, oil_rag: 0.5 },
            ransacked: { loose_rounds: 2.5, ammo_carton: 2, stripper_clip: 1, anchor_bolts: 1, oil_rag: 0.5 },
          },
          byZone: { intake: { anchor_bolts: 0, loose_rounds: 0, ammo_carton: 0, stripper_clip: 0, oil_rag: 0 } },
        },
      ],
    },
    // The church (`CONFIG.churchInteriors` nave / chapel / vestry): `stone-flag` nave and side chapel, a
    // plank vestry, the red carpet `runner` down the aisle from the door (worn / torn by skin), wax and
    // hymnal pages, stained-glass shards under the windows, the desecrated skin's blood and blood circle.
    church: {
      seedSalt: 0xF1C4,
      zones: {
        nave: { 'stone-flag': 1 },
        chapel: { 'stone-flag': 1 },
        vestry: { 'wood-plank': 0.5, 'rustic-plank': 0.3, 'stone-flag': 0.2 },
      },
      fallback: 'stone-flag',
      variants: {
        default: [0.42, 0.22, 0.14, 0.12, 0.1],
        ransacked: [0.3, 0.18, 0.22, 0.14, 0.16],
        desecrated: [0.26, 0.14, 0.22, 0.14, 0.24],
      },
      runner: {
        sheet: 'church-floor-decals',
        kind: 'runner',
        wornKind: { default: 'runner_worn', desecrated: 'runner_torn' },
        worn: { default: 0.25, ransacked: 0.55, desecrated: 0.45 },
        zones: { default: { nave: 0.9 }, ransacked: { nave: 0.75 }, desecrated: { nave: 0.7 } },
      },
      stamps: {
        sheet: 'church-floor-decals',
        zones: { default: {}, desecrated: { nave: 0.6 } },
        kinds: { default: { blood_circle: 1 } },
      },
      decals: [
        {
          sheet: 'church-floor-decals',
          chance: { default: 0.07, ransacked: 0.14, desecrated: 0.16 },
          kinds: {
            default: { dust: 3, candle_wax: 2, hymnal_pages: 1, stained_glass: 0.5 },
            ransacked: { hymnal_pages: 3, stained_glass: 2, splinters: 2, candle_wax: 1.5, dust: 1 },
            desecrated: { stained_glass: 2.5, blood: 2, blood_drag: 1, hymnal_pages: 2, splinters: 1.5, candle_wax: 1 },
          },
          byZone: {
            chapel: { candle_wax: 3, splinters: 0.5 },
            vestry: { hymnal_pages: 2, stained_glass: 0, dust: 1.5 },
          },
        },
        {
          sheet: 'floor-stains',
          chance: { default: 0.03, ransacked: 0.06, desecrated: 0.07 },
          kinds: {
            default: { water_stain: 2, water_stain_large: 1, grime: 1.5, plaster: 1 },
            ransacked: { boot_prints: 2, grime: 1.5, plaster: 1.5, water_stain: 1, soot: 1 },
            desecrated: { soot: 2, boot_prints: 1.5, grime: 1.5, plaster: 1, water_stain: 1 },
          },
        },
      ],
    },
    // The church's crypt (`CONFIG.cryptInteriors`, down the church's stairs): the nave's `stone-flag` in the
    // `vault` and side `ossuary`, the mausoleum's cobwebs, dust and bones, coins and a rosary left with the
    // dead, ground water seeping up; robbed bone piles and torch stubs, the desecrated skin's blood circle.
    crypt: {
      seedSalt: 0xF1C7,
      zones: { vault: { 'stone-flag': 1 }, ossuary: { 'stone-flag': 1 } },
      fallback: 'stone-flag',
      variants: {
        default: [0.34, 0.2, 0.2, 0.14, 0.12],
        robbed: [0.28, 0.16, 0.24, 0.14, 0.18],
        desecrated: [0.24, 0.14, 0.22, 0.14, 0.26],
      },
      stamps: [
        {
          sheet: 'church-floor-decals',
          zones: { default: {}, desecrated: { vault: 0.6 } },
          kinds: { default: { blood_circle: 1 } },
        },
        {
          sheet: 'crypt-floor-decals',
          zones: { default: { ossuary: 0.2 }, robbed: { vault: 0.45, ossuary: 0.5 }, desecrated: { vault: 0.25, ossuary: 0.4 } },
          kinds: { default: { bone_pile: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'church-floor-decals',
          chance: { default: 0.1, robbed: 0.12, desecrated: 0.15 },
          kinds: {
            default: { dust: 5, candle_wax: 1.5 },
            robbed: { dust: 3, splinters: 1.5, candle_wax: 1 },
            desecrated: { dust: 2, blood: 2, blood_drag: 1, candle_wax: 1.5 },
          },
        },
        {
          sheet: 'crypt-floor-decals',
          chance: { default: 0.09, robbed: 0.14, desecrated: 0.12 },
          kinds: {
            default: {
              dust_drift: 3, cobweb_nw: 2, cobweb_ne: 2, cobweb: 1.5, cobweb_torn: 1.5, rat_droppings: 1.5, dried_flowers: 1,
              bone_fragments: 0.5, wilted_wreath: 0.5,
            },
            robbed: {
              bones: 3, stone_chips: 2.5, dust_footprints: 2.5, bone_fragments: 2, coffin_splinters: 2, ribs: 1.5,
              rubble: 1.5, skull: 1, cobweb_torn: 1, rat_droppings: 0.8,
            },
            desecrated: {
              bones: 2.5, bone_fragments: 2, ribs: 1.5, dust_footprints: 1.5, skull: 1.2, stone_chips: 1,
              coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 0.6,
            },
          },
          byZone: { ossuary: { bones: 2, skull: 2, ribs: 2, bone_fragments: 2, dried_flowers: 0.3, wilted_wreath: 0 } },
        },
        {
          sheet: 'lower-level-floor-decals',
          chance: { default: 0.04, robbed: 0.06, desecrated: 0.06 },
          kinds: {
            default: { bone_dust: 2, damp_puddle: 1.5, offering_coins: 1.5, torch_stub: 0.8, rosary: 0.6 },
            robbed: { bone_dust: 2.5, torch_stub: 2, damp_puddle: 1, offering_coins: 0.4, rosary: 0.4 },
            desecrated: { torch_stub: 2.5, bone_dust: 2, damp_puddle: 1, rosary: 0.8, offering_coins: 0.3 },
          },
          byZone: { ossuary: { bone_dust: 3, offering_coins: 0.5 } },
        },
      ],
    },
    // The mausoleum / crypt (`CONFIG.mausoleumInteriors`): the church's `stone-flag`, dust drifted thick,
    // candle wax; bones and blood once it's been robbed or desecrated. `crypt-floor-decals` adds cobwebs,
    // dried flowers and a wreath while it's left alone; bones, a skull, lid chips and the `bone_pile` once robbed.
    mausoleum: {
      seedSalt: 0xF1A5,
      zones: { crypt: { 'stone-flag': 1 } },
      fallback: 'stone-flag',
      variants: {
        default: [0.36, 0.2, 0.18, 0.14, 0.12],
        robbed: [0.3, 0.16, 0.24, 0.14, 0.16],
        desecrated: [0.26, 0.14, 0.22, 0.14, 0.24],
      },
      stamps: [
        {
          sheet: 'church-floor-decals',
          zones: { default: {}, desecrated: { crypt: 0.5 } },
          kinds: { default: { blood_circle: 1 } },
        },
        {
          sheet: 'crypt-floor-decals',
          zones: { default: {}, robbed: { crypt: 0.55 }, desecrated: { crypt: 0.3 } },
          kinds: { default: { bone_pile: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'church-floor-decals',
          chance: { default: 0.12, robbed: 0.14, desecrated: 0.16 },
          kinds: {
            default: { dust: 5, candle_wax: 1.5 },
            robbed: { dust: 3, splinters: 1.5, candle_wax: 1 },
            desecrated: { dust: 2, blood: 2, blood_drag: 1, candle_wax: 1.5 },
          },
        },
        {
          sheet: 'crypt-floor-decals',
          chance: { default: 0.1, robbed: 0.15, desecrated: 0.13 },
          kinds: {
            default: {
              dust_drift: 3, cobweb_nw: 2, cobweb_ne: 2, cobweb: 1.5, cobweb_torn: 1.5, dried_flowers: 1.5,
              rat_droppings: 1.5, wilted_wreath: 0.8, bone_fragments: 0.3,
            },
            robbed: {
              bones: 3, stone_chips: 2.5, dust_footprints: 2.5, bone_fragments: 2, coffin_splinters: 2, ribs: 1.5,
              rubble: 1.5, skull: 1, cobweb_torn: 1, rat_droppings: 0.8, dried_flowers: 0.5,
            },
            desecrated: {
              bones: 2.5, bone_fragments: 2, ribs: 1.5, dust_footprints: 1.5, skull: 1.2, stone_chips: 1,
              coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 0.6, wilted_wreath: 0.5,
            },
          },
        },
      ],
    },
    // The mausoleum's catacomb (`CONFIG.catacombInteriors`, down the mausoleum's stairs): a long `stone-flag`
    // gallery (now and then packed dirt), the end `chamber` flagged; cobwebs, dust and seeps while it's left
    // alone, bones sifted out of the niches, the `bone_pile` and torch stubs once robbed, blood when desecrated.
    catacomb: {
      seedSalt: 0xF1CA,
      zones: { gallery: { 'stone-flag': 0.8, 'packed-dirt': 0.2 }, chamber: { 'stone-flag': 1 } },
      fallback: 'stone-flag',
      variants: {
        default: [0.32, 0.2, 0.2, 0.14, 0.14],
        robbed: [0.28, 0.16, 0.24, 0.14, 0.18],
        desecrated: [0.24, 0.14, 0.22, 0.14, 0.26],
      },
      stamps: [
        {
          sheet: 'church-floor-decals',
          zones: { default: {}, desecrated: { chamber: 0.6, gallery: 0.25 } },
          kinds: { default: { blood_circle: 1 } },
        },
        {
          sheet: 'crypt-floor-decals',
          zones: { default: { gallery: 0.15 }, robbed: { gallery: 0.6, chamber: 0.4 }, desecrated: { gallery: 0.35, chamber: 0.3 } },
          kinds: { default: { bone_pile: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'crypt-floor-decals',
          chance: { default: 0.11, robbed: 0.16, desecrated: 0.14 },
          kinds: {
            default: {
              dust_drift: 3, cobweb_nw: 1.5, cobweb_ne: 1.5, cobweb: 2, cobweb_torn: 1.5, rat_droppings: 2, bone_fragments: 1,
              bones: 0.5, dried_flowers: 0.5,
            },
            robbed: {
              bones: 3, bone_fragments: 2.5, dust_footprints: 2.5, ribs: 2, skull: 1.2, stone_chips: 1.5, rubble: 1,
              coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 1,
            },
            desecrated: {
              bones: 2.5, bone_fragments: 2, ribs: 1.5, skull: 1.5, dust_footprints: 1.5, stone_chips: 1, cobweb_torn: 1,
              rat_droppings: 0.8,
            },
          },
          byZone: { chamber: { dried_flowers: 2, cobweb: 0.5 } },
        },
        {
          sheet: 'lower-level-floor-decals',
          chance: { default: 0.05, robbed: 0.06, desecrated: 0.07 },
          kinds: {
            default: { bone_dust: 3, damp_puddle: 2, offering_coins: 0.8, torch_stub: 0.6, rosary: 0.3 },
            robbed: { bone_dust: 3, torch_stub: 2, damp_puddle: 1.5, offering_coins: 0.3, rosary: 0.3 },
            desecrated: { torch_stub: 2.5, bone_dust: 2.5, damp_puddle: 1.2, rosary: 0.6 },
          },
          byZone: { chamber: { offering_coins: 2.5, rosary: 2 } },
        },
        {
          sheet: 'church-floor-decals',
          chance: { default: 0.03, robbed: 0.04, desecrated: 0.08 },
          kinds: {
            default: { dust: 3, candle_wax: 1 },
            robbed: { dust: 2, splinters: 1, candle_wax: 1 },
            desecrated: { blood: 2.5, blood_drag: 1.5, candle_wax: 1.5, dust: 1 },
          },
        },
      ],
    },
    // The boathouse (`CONFIG.boathouseInteriors`): plank dock, the `slip` indoor swamp water (`liquid`:
    // its cells take `liquidVariants` and nothing lands on them). The `dock-plank` / `dock-floor-decals`
    // sheets are generic wet-dock floors — stilt shack, fishing shack and piers can reuse them.
    boathouse: {
      seedSalt: 0xF1BA,
      zones: { dock: { 'dock-plank': 0.85, 'rustic-plank': 0.15 }, slip: { 'swamp-water': 1 } },
      skinZones: { rotted: { dock: { 'dock-plank': 1 } } },
      fallback: 'dock-plank',
      variants: {
        default: [0.45, 0.08, 0.15, 0.17, 0.15],
        ransacked: [0.4, 0.1, 0.15, 0.2, 0.15],
        rotted: [0.25, 0.17, 0.25, 0.18, 0.15],
      },
      liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
      liquidEdge: { sheet: 'dock-floor-decals', kind: 'dock_edge' },
      decals: [
        {
          sheet: 'dock-floor-decals',
          chance: { default: 0.08, ransacked: 0.15, rotted: 0.18 },
          kinds: {
            default: { damp_rot: 2, water_puddle: 2, fish_scales: 1.5, rope_scrap: 1, algae_slime: 1, rot_hole: 0.5, grime: 1 },
            ransacked: {
              wet_prints: 4, fish_guts: 2, fish_scales: 2, bait_spill: 2, rope_scrap: 1.5, grime: 2, water_puddle: 1,
              rot_hole: 0.5,
            },
            rotted: {
              rot_hole: 3, rot_hole_large: 1.5, missing_plank: 2, damp_rot: 3, algae_slime: 2, water_puddle: 1.5,
              fish_scales: 0.5,
            },
          },
        },
        {
          sheet: 'floor-litter',
          chance: { default: 0, ransacked: 0.05 },
          kinds: { default: { tin_cans: 2, wrappers: 2, cigarette_butts: 1.5, burnt_paper: 1 } },
        },
      ],
    },
    // The stilt shack (`CONFIG.stiltShackInteriors`): the boathouse's dock planks, damp rot and fish scraps,
    // and the hermit's leavings — tin cans, butts, burnt paper, a blanket scrap.
    'stilt-shack': {
      seedSalt: 0xF157,
      zones: { room: { 'dock-plank': 0.8, 'rustic-plank': 0.2 } },
      skinZones: { rotted: { room: { 'dock-plank': 1 } } },
      fallback: 'dock-plank',
      variants: {
        default: [0.45, 0.08, 0.15, 0.17, 0.15],
        ransacked: [0.4, 0.1, 0.15, 0.2, 0.15],
        rotted: [0.25, 0.17, 0.25, 0.18, 0.15],
      },
      decals: [
        {
          sheet: 'dock-floor-decals',
          chance: { default: 0.1, ransacked: 0.14, rotted: 0.2 },
          kinds: {
            default: { damp_rot: 3, water_puddle: 1.5, fish_scales: 2, fish_guts: 0.5, rope_scrap: 1, algae_slime: 1, grime: 1.5, rot_hole: 0.5 },
            ransacked: { wet_prints: 3, damp_rot: 2, fish_guts: 1.5, bait_spill: 1.5, grime: 2, rope_scrap: 1, rot_hole: 0.5 },
            rotted: { damp_rot: 4, rot_hole: 3, rot_hole_large: 1.5, missing_plank: 1.5, algae_slime: 2, water_puddle: 1.5 },
          },
        },
        {
          sheet: 'floor-litter',
          chance: { default: 0.08, ransacked: 0.12, rotted: 0.05 },
          kinds: { default: { tin_cans: 3, cigarette_butts: 2, burnt_paper: 2, blanket_scrap: 1, wrappers: 1 } },
        },
      ],
    },
    // The greenhouse (`CONFIG.greenhouseInteriors`): dirt beds and a pea-gravel walkway, the benches on
    // either. Overgrown: weed mats over the beds and weeds through the gravel; shattered: fallen panes and
    // glass everywhere, rain pooled under the gaps.
    greenhouse: {
      seedSalt: 0xF16E,
      zones: {
        beds: { 'packed-dirt': 1 },
        aisle: { 'gravel-floor': 0.8, 'concrete-floor': 0.2 },
        benches: { 'gravel-floor': 0.5, 'packed-dirt': 0.5 },
      },
      fallback: 'packed-dirt',
      variants: {
        default: [0.4, 0.2, 0.15, 0.12, 0.13],
        overgrown: [0.3, 0.15, 0.13, 0.14, 0.28],
        shattered: [0.34, 0.16, 0.14, 0.14, 0.22],
      },
      stamps: {
        sheet: 'greenhouse-floor-decals',
        zones: {
          default: { beds: 0.25 },
          overgrown: { beds: 0.85, benches: 0.45, aisle: 0.3 },
          shattered: { beds: 0.5, aisle: 0.6, benches: 0.5 },
        },
        kinds: { default: { weed_overgrowth: 1 }, shattered: { fallen_pane: 1 } },
      },
      decals: [
        {
          sheet: 'greenhouse-floor-decals',
          chance: { default: 0.12, overgrown: 0.24, shattered: 0.26 },
          kinds: {
            default: {
              dead_leaves: 3, potting_soil: 2, weeds_tuft: 2, pot_shards: 1.5, moss: 0.8, glass_shards: 0.6,
              glass_glints: 0.6, dandelions: 0.5,
            },
            overgrown: {
              weeds_tuft: 4, weeds_patch: 3.5, dandelions: 2, moss: 2, dead_leaves: 1.5, potting_soil: 0.8, pot_shards: 0.6,
            },
            shattered: {
              glass_shards: 4, glass_shards_large: 3, glass_glints: 3, rain_puddle: 1.5, dead_leaves: 1.2, pot_shards: 1,
              weeds_tuft: 0.8, potting_soil: 0.5,
            },
          },
          byZone: {
            beds: { weeds_tuft: 1.6, weeds_patch: 2, dandelions: 1.5, potting_soil: 1.5, moss: 1.3, glass_glints: 0.6 },
            aisle: { weeds_patch: 0.4, moss: 0.4, glass_glints: 1.6, dead_leaves: 1.3 },
            benches: { pot_shards: 2.5, potting_soil: 2 },
          },
        },
        {
          sheet: 'floor-litter',
          chance: { default: 0.04 },
          kinds: { default: { straw: 3, grit: 1.5, splinters: 1 }, shattered: { mud_puddle: 2, straw: 2, splinters: 1.5 } },
          byZone: { beds: { straw: 2 } },
        },
      ],
    },
    // The barn (`CONFIG.barnInteriors` stalls / aisle / storage): packed dirt, deep straw bedding (`rug-straw`) forked
    // down the stall row, a dirt-or-gravel aisle, rustic plank under the tack and hay. Loose hay, grain and hoof prints;
    // hay piles in storage. `rotted`: the bedding and the heaps have spoiled to mould, the planks gone to dirt.
    barn: {
      seedSalt: 0xBA28,
      zones: {
        stalls: { 'packed-dirt': 1 },
        aisle: { 'packed-dirt': 0.55, 'gravel-floor': 0.3, 'concrete-floor': 0.15 },
        storage: { 'packed-dirt': 0.6, 'rustic-plank': 0.4 },
      },
      skinZones: { rotted: { storage: { 'packed-dirt': 0.85, 'rustic-plank': 0.15 } } },
      fallback: 'packed-dirt',
      variants: {
        default: [0.4, 0.18, 0.14, 0.14, 0.14],
        ransacked: [0.32, 0.16, 0.16, 0.16, 0.2],
        rotted: [0.28, 0.12, 0.12, 0.16, 0.32],
      },
      rugs: {
        zones: { stalls: 0.9, storage: 0.3 },
        sheets: { 'rug-straw': 0.85, 'rug-plywood': 0.15 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 7 },
        variants: {
          default: [0.5, 0.18, 0.12, 0.08, 0.12],
          ransacked: [0.36, 0.18, 0.14, 0.1, 0.22],
          rotted: [0.2, 0.12, 0.26, 0.34, 0.08],
        },
      },
      stamps: {
        sheet: 'barn-floor-decals',
        zones: {
          default: { storage: 0.75, stalls: 0.25 },
          ransacked: { storage: 0.6, stalls: 0.2, aisle: 0.2 },
          rotted: { storage: 0.8, stalls: 0.4 },
        },
        kinds: { default: { hay_pile: 1 }, rotted: { spoiled_hay_pile: 0.75, hay_pile: 0.25 } },
      },
      decals: [
        {
          sheet: 'barn-floor-decals',
          chance: { default: 0.12, ransacked: 0.16, rotted: 0.16 },
          kinds: {
            default: {
              straw_scatter: 4, loose_hay: 3, hay_tuft: 2.5, hoof_prints: 1.5, spilled_grain: 1.2, spilled_feed: 0.8,
              light_shaft: 1, feathers: 0.6, baling_twine: 0.6, tack_strap: 0.3, horseshoe: 0.3, moldy_hay: 0.3,
            },
            ransacked: {
              straw_scatter: 3.5, loose_hay: 3, spilled_grain: 2.5, spilled_feed: 2, hay_tuft: 1.5, baling_twine: 1.2,
              tack_strap: 1, hoof_prints: 1, light_shaft: 0.8, feathers: 0.6, horseshoe: 0.5, moldy_hay: 0.5,
            },
            rotted: {
              moldy_hay: 4, straw_scatter: 2.5, loose_hay: 1.5, light_shaft: 1.5, hay_tuft: 1, spilled_feed: 0.8,
              hoof_prints: 0.5, feathers: 0.5, baling_twine: 0.5, horseshoe: 0.4, tack_strap: 0.3,
            },
          },
          byZone: {
            stalls: { hoof_prints: 1.8, loose_hay: 1.5, spilled_feed: 1.5, tack_strap: 0.3, baling_twine: 0.5 },
            aisle: { hoof_prints: 2.5, light_shaft: 2, horseshoe: 2, loose_hay: 0.6, moldy_hay: 0.5 },
            storage: { spilled_grain: 2.5, baling_twine: 2.5, tack_strap: 3, hoof_prints: 0.2, feathers: 1.5 },
          },
        },
        {
          sheet: 'floor-litter',
          chance: { default: 0.04, ransacked: 0.08 },
          kinds: {
            default: { straw: 3, splinters: 1.5, grit: 1, mud_puddle: 0.5 },
            ransacked: { straw: 2, splinters: 2, wrappers: 1.5, tin_cans: 1, cigarette_butts: 0.8, grit: 1 },
            rotted: { mud_puddle: 2.5, straw: 2, splinters: 2, grit: 1 },
          },
          byZone: { aisle: { mud_puddle: 1.5 } },
        },
      ],
    },
    // The diner (`CONFIG.dinerInteriors` dining / kitchen / freezer): black-and-white checker dining room
    // with a mat inside the door, greasy quarry tile kitchen (variant #3 is the floor drain — kept rare),
    // frosted diamond-plate walk-in. Spills and crockery out front, grease on the line, frost and blood in back.
    diner: {
      seedSalt: 0xF1D1,
      zones: {
        dining: { 'diner-checker': 0.85, 'vinyl-checker': 0.15 },
        kitchen: { 'kitchen-tile-greasy': 0.85, linoleum: 0.15 },
        freezer: { 'freezer-floor': 0.8, 'concrete-floor': 0.2 },
      },
      fallback: 'diner-checker',
      variants: { default: [0.46, 0.2, 0.16, 0.05, 0.13], ransacked: [0.34, 0.18, 0.2, 0.06, 0.22] },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.75, ransacked: 0.6 },
        kinds: { default: { doormat_red: 0.45, doormat_worn: 0.35, doormat: 0.2 } },
      },
      decals: {
        sheet: 'diner-floor-decals',
        chance: { default: 0.08, ransacked: 0.16 },
        kinds: {
          default: {
            grime: 2, boot_prints: 2, napkins: 2, coffee_spill: 1.5, water_stain: 1.5, sugar_spill: 1, grease_spill: 1,
            food_scraps: 1, frost_patch: 1, ice_puddle: 0.6, broken_plates: 0.5, cutlery: 0.5, ketchup: 0.4,
            blood: 0.2, blood_drag: 0.15,
          },
          ransacked: {
            broken_plates: 3, food_scraps: 2.5, napkins: 2, glass: 2, boot_prints: 2, grime: 2, cutlery: 1.5,
            coffee_spill: 1.5, grease_spill: 1.5, ketchup: 1.5, sugar_spill: 1, frost_patch: 1, ice_puddle: 0.6,
            blood: 1, blood_drag: 0.6, water_stain: 0.5,
          },
        },
        byZone: {
          dining: { frost_patch: 0, ice_puddle: 0, grease_spill: 0.4, blood_drag: 0.3 },
          kitchen: {
            grease_spill: 5, food_scraps: 2, ketchup: 1.5, frost_patch: 0, ice_puddle: 0, napkins: 0.3, sugar_spill: 0.3,
            coffee_spill: 0.5,
          },
          freezer: {
            frost_patch: 10, ice_puddle: 6, blood: 4, blood_drag: 5, food_scraps: 2, boot_prints: 0.5, broken_plates: 0.2,
            napkins: 0, sugar_spill: 0, coffee_spill: 0, ketchup: 0, cutlery: 0, grease_spill: 0, glass: 0.3,
          },
        },
      },
    },
    // The scrap shanty (`CONFIG.shantyInteriors`): packed dirt, litter, ash from the barrel, mud tracked in.
    // A scrap plywood sheet (`rug-plywood`) thrown over the dirt; tin cans, butts, burnt paper left behind.
    shanty: {
      seedSalt: 0xF1B7,
      zones: { room: { 'packed-dirt': 1 } },
      fallback: 'packed-dirt',
      variants: { default: [0.35, 0.2, 0.2, 0.15, 0.1], ransacked: [0.25, 0.18, 0.2, 0.17, 0.2] },
      rugs: {
        zones: { room: 0.75 },
        sheets: { 'rug-plywood': 1 },
        width: { min: 2, max: 3 },
        height: { min: 2, max: 2 },
        variants: { default: [0.45, 0.18, 0.12, 0.12, 0.13], ransacked: [0.25, 0.2, 0.2, 0.17, 0.18] },
      },
      decals: [
        {
          sheet: 'floor-litter',
          chance: { default: 0.14, ransacked: 0.22 },
          kinds: {
            default: {
              wrappers: 3, grit: 2, straw: 1.5, splinters: 1.5, batteries: 1, mud_puddle: 0.5,
              tin_cans: 2, cigarette_butts: 2, burnt_paper: 1.5, blanket_scrap: 0.5,
            },
            ransacked: {
              wrappers: 4, grit: 2, splinters: 2, batteries: 1.5, straw: 1, mud_puddle: 0.5,
              tin_cans: 2.5, cigarette_butts: 1.5, burnt_paper: 1.5, blanket_scrap: 1,
            },
          },
        },
        {
          sheet: 'cabin-floor-decals',
          chance: { default: 0.06, ransacked: 0.08 },
          kinds: {
            default: { hearth_ash: 2, mud_prints: 2, candle_wax: 1, wood_chips: 0.5 },
            ransacked: { mud_prints: 3, hearth_ash: 1.5, shell_casings: 1, candle_wax: 0.5 },
          },
        },
      ],
    },
    // The gun shop (`CONFIG.gunShopInteriors`): the storefront's commercial vinyl showroom with a mat
    // inside the door, the back cage on bare concrete.
    'gun-shop': {
      seedSalt: 0x6F1B,
      zones: { showroom: { 'vinyl-checker': 0.4, 'vinyl-plain': 0.6 }, cage: { 'concrete-floor': 1 } },
      fallback: 'vinyl-plain',
      variants: { default: [0.42, 0.2, 0.15, 0.11, 0.12], looted: [0.32, 0.17, 0.17, 0.14, 0.2] },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.8 },
        kinds: { default: { doormat_worn: 0.5, doormat: 0.35, doormat_red: 0.15 } },
      },
      // The black rubber mat along the row in front of the sales counter (`paintFrontingMats`).
      fronting: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.9 },
        kind: 'counter_mat',
        wornKind: 'counter_mat_worn',
        worn: { default: 0.3, looted: 0.6 },
        objects: {
          'retail-props': [
            'checkout-counter-horizontal', 'checkout-counter-looted-horizontal', 'gun-counter-horizontal', 'gun-counter-smashed-horizontal',
          ],
        },
      },
      decals: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.07, looted: 0.13 },
        kinds: {
          default: {
            boot_prints: 3, grime: 2, scuff_marks: 2, receipts: 1.5, water_stain: 1.5, grit: 1.5, flyers: 0.5, cardboard: 0.5,
            loose_ammo: 0.4, ammo_box: 0.3,
          },
          looted: {
            boot_prints: 3, shell_casings: 2.5, bottle_glass: 2, cardboard: 2, scuff_marks: 2, grime: 2, loose_ammo: 2,
            ammo_box: 1.5, receipts: 1.5, grit: 1.5, shotgun_shells: 1.5, water_stain: 1,
          },
        },
        byZone: { cage: { cardboard: 4, grit: 4, water_stain: 2, ammo_box: 3, loose_ammo: 1.5, receipts: 0.3, flyers: 0 } },
      },
    },
    // The gas station kiosk (`CONFIG.kioskInteriors`): the storefront's commercial vinyl with a grimy
    // mat inside the door, a concrete closet. Mud, receipts and wrappers tracked in from the pumps.
    kiosk: {
      seedSalt: 0xF1B6,
      zones: { shop: { 'vinyl-checker': 0.45, 'vinyl-plain': 0.55 }, closet: { 'concrete-floor': 1 } },
      fallback: 'vinyl-plain',
      variants: { default: [0.42, 0.2, 0.15, 0.11, 0.12], ransacked: [0.32, 0.17, 0.17, 0.14, 0.2] },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.85 },
        kinds: { default: { doormat_worn: 0.6, doormat: 0.25, doormat_red: 0.15 } },
      },
      decals: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.08, ransacked: 0.14 },
        kinds: {
          default: {
            boot_prints: 3, grime: 2.5, receipts: 2, wrappers: 2, scuff_marks: 2, water_stain: 1.5, grit: 1.5,
            flyers: 0.5, cardboard: 0.4,
          },
          ransacked: {
            wrappers: 3, receipts: 2.5, bottle_glass: 2, boot_prints: 2, grime: 2, liquor_spill: 1,
            scuff_marks: 1.5, grit: 1.5, water_stain: 1, cardboard: 0.6,
          },
        },
        byZone: { closet: { cardboard: 6, grit: 4, water_stain: 2, receipts: 0.3, scuff_marks: 0.4 } },
      },
    },
    // The motel (`CONFIG.motelInteriors` room + bath, `CONFIG.motelOfficeInteriors` lobby + back).
    // Wall-to-wall patterned motel carpet (two colourways, cigarette burns in variant #2), a bath-tile
    // nook; the office lobby is carpet or vinyl, the manager's back room thin carpet. No rugs.
    motel: {
      seedSalt: 0x3F1A,
      zones: {
        room: { 'carpet-motel-burgundy': 0.5, 'carpet-motel-brown': 0.5 },
        bath: { 'bath-tile': 1 },
        lobby: { 'carpet-motel-brown': 0.4, 'vinyl-plain': 0.35, linoleum: 0.25 },
        back: { 'carpet-thin': 0.6, 'carpet-motel-brown': 0.25, linoleum: 0.15 },
      },
      fallback: 'carpet-motel-burgundy',
      variants: {
        default: [0.45, 0.2, 0.15, 0.1, 0.1],
        ransacked: [0.3, 0.15, 0.2, 0.15, 0.2],
        trashed: [0.22, 0.12, 0.22, 0.16, 0.28],
      },
      decals: {
        sheet: 'floor-stains',
        chance: { default: 0.04, ransacked: 0.14, trashed: 0.22 },
        kinds: {
          default: { water_stain: 3, water_stain_large: 1, grime: 1, plaster: 1, crumbs: 0.5 },
          ransacked: {
            paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
            crumbs: 1.5, blood: 1, plaster: 1,
          },
          trashed: {
            grime: 3, glass: 2.5, blood: 2, paper: 2, boot_prints: 2, soot: 1.5, water_stain_large: 1.5,
            plaster: 1.5, crumbs: 1, water_stain: 1,
          },
        },
        byZone: {
          bath: { grime: 2, water_stain: 2, glass: 1.5, paper: 0.4, boot_prints: 0.5, crumbs: 0.3 },
          lobby: { paper: 2, boot_prints: 1.5 },
          back: { paper: 1.5 },
        },
      },
    },
    // The storefront (`CONFIG.storefrontInteriors`): commercial vinyl retail floor with an entry mat
    // inside the front door, bare-concrete stock room. Kiosk, gun shop, diner reuse the vinyl sheets.
    storefront: {
      seedSalt: 0xF1B5,
      zones: { retail: { 'vinyl-checker': 0.5, 'vinyl-plain': 0.5 }, stock: { 'concrete-floor': 1 } },
      skinZones: {
        'video-rental': { retail: { 'vinyl-checker': 0.75, 'vinyl-plain': 0.25 } },
        pharmacy: { retail: { 'vinyl-plain': 0.8, 'vinyl-checker': 0.2 } },
        arcade: { retail: { 'carpet-motel-burgundy': 0.55, 'vinyl-checker': 0.45 } },
        'pawn-shop': { retail: { 'vinyl-plain': 0.6, linoleum: 0.25, 'vinyl-checker': 0.15 } },
        laundromat: { retail: { linoleum: 0.45, 'vinyl-checker': 0.35, 'vinyl-plain': 0.2 } },
        office: { retail: { 'carpet-thin': 0.7, 'vinyl-plain': 0.3 }, stock: { 'vinyl-plain': 0.5, 'concrete-floor': 0.5 } },
      },
      fallback: 'concrete-floor',
      variants: {
        default: [0.45, 0.2, 0.15, 0.1, 0.1], liquor: [0.38, 0.2, 0.16, 0.12, 0.14],
        arcade: [0.45, 0.15, 0.15, 0.15, 0.1], laundromat: [0.4, 0.2, 0.15, 0.1, 0.15], 'pawn-shop': [0.42, 0.2, 0.16, 0.12, 0.1],
      },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.85 },
        kinds: {
          default: { doormat: 0.5, doormat_worn: 0.3, doormat_red: 0.2 },
          pharmacy: { doormat: 0.6, doormat_red: 0.25, doormat_worn: 0.15 },
          liquor: { doormat_worn: 0.5, doormat_red: 0.3, doormat: 0.2 },
          arcade: { doormat_red: 0.5, doormat_worn: 0.3, doormat: 0.2 },
          'pawn-shop': { doormat_worn: 0.45, doormat: 0.4, doormat_red: 0.15 },
          laundromat: { doormat_worn: 0.55, doormat: 0.35, doormat_red: 0.1 },
          office: { doormat: 0.6, doormat_red: 0.3, doormat_worn: 0.1 },
        },
      },
      // The arcade / pawn shop / laundromat / office lay a second pass of their own shop debris over this one.
      decals: [{
        sheet: 'storefront-floor-decals',
        chance: { default: 0.08, liquor: 0.1, arcade: 0.05, 'pawn-shop': 0.05, laundromat: 0.05, office: 0.05 },
        kinds: {
          default: {
            scuff_marks: 3, receipts: 2, flyers: 1.5, grime: 2, water_stain: 1.5, boot_prints: 1.5,
            wrappers: 1, grit: 1, cardboard: 0.5,
          },
          'video-rental': {
            scuff_marks: 3, vhs_ribbon: 3, flyers: 2, receipts: 1.5, wrappers: 1.5, grime: 1.5,
            water_stain: 1, boot_prints: 1, grit: 1, cardboard: 0.5,
          },
          pharmacy: {
            pills: 3, receipts: 2.5, scuff_marks: 2, flyers: 1, grime: 1.5, water_stain: 1,
            boot_prints: 1, wrappers: 1, grit: 1, cardboard: 0.5,
          },
          liquor: {
            bottle_glass: 3, liquor_spill: 2.5, scuff_marks: 2, receipts: 1.5, grime: 2, boot_prints: 1.5,
            water_stain: 1, wrappers: 1, grit: 1, cardboard: 0.5,
          },
          arcade: {
            scuff_marks: 3, wrappers: 2.5, grime: 2, boot_prints: 1.5, flyers: 1, water_stain: 1, grit: 1,
            receipts: 0.5, cardboard: 0.5,
          },
          'pawn-shop': {
            scuff_marks: 2.5, receipts: 2, grime: 2, boot_prints: 1.5, cardboard: 1, water_stain: 1, grit: 1,
            wrappers: 0.5, flyers: 0.5, shell_casings: 0.4,
          },
          laundromat: {
            water_stain: 3, grime: 2, scuff_marks: 2, flyers: 1, receipts: 1, boot_prints: 1, wrappers: 1,
            grit: 0.5, cardboard: 0.5,
          },
          office: {
            flyers: 2.5, scuff_marks: 2, receipts: 1.5, water_stain: 1.5, grime: 1, boot_prints: 1, wrappers: 1,
            grit: 0.5, cardboard: 0.5,
          },
        },
        byZone: {
          retail: { cardboard: 0.2, grit: 0.5 },
          stock: {
            cardboard: 6, grit: 4, wrappers: 2, water_stain: 2, scuff_marks: 0.4, receipts: 0.3, flyers: 0.2,
          },
        },
      }, {
        sheet: 'shop-floor-decals',
        chance: { default: 0, arcade: 0.05, 'pawn-shop': 0.05, laundromat: 0.05, office: 0.05 },
        kinds: {
          default: {},
          arcade: { arcade_tokens: 3, prize_tickets: 2.5, soda_spill: 2, popcorn: 1.5, prize_trinkets: 1 },
          'pawn-shop': { price_tags: 2.5, pawn_tickets: 2, tv_glass: 2, guitar_strings: 1.5, jewelry_spill: 1 },
          laundromat: { lint_clumps: 3, water_puddle: 2, detergent_spill: 2, dropped_socks: 1.5, quarters: 1.5 },
          office: { paper_sheaf: 3, staples_clips: 2, coffee_mug: 1.5, floppy_disks: 1.5, toner_spill: 1 },
        },
        byZone: {
          stock: {
            arcade_tokens: 0.4, prize_tickets: 1.5, prize_trinkets: 2, popcorn: 0.5, soda_spill: 0.5,
            price_tags: 1.5, pawn_tickets: 2, jewelry_spill: 0.4, lint_clumps: 1.5, detergent_spill: 2,
            dropped_socks: 0.4, quarters: 0.5, paper_sheaf: 1.5, toner_spill: 3, coffee_mug: 0.5,
          },
        },
      }],
    },
    house: {
      seedSalt: 0xF1A0,
      zones: {
        living: { 'wood-plank': 0.55, 'carpet-beige': 0.45 },
        bedroom: { 'carpet-beige': 0.6, 'wood-plank': 0.4 },
        hall: { 'wood-plank': 0.8, 'carpet-beige': 0.2 },
        kitchen: { linoleum: 1 },
        bathroom: { 'bath-tile': 1 },
      },
      fallback: 'wood-plank',
      variants: {
        default: [0.5, 0.2, 0.12, 0.1, 0.08],
        ransacked: [0.3, 0.14, 0.14, 0.2, 0.22],
      },
      rugs: {
        zones: { living: 0.8, bedroom: 0.55, hall: 0.3 },
        sheets: { 'rug-red': 0.5, 'rug-blue': 0.5 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 3 },
        variants: {
          default: [0.7, 0.08, 0.1, 0.04, 0.08],
          ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
        },
      },
      decals: {
        sheet: 'floor-stains',
        chance: { abandoned: 0.04, ransacked: 0.16, boarded: 0.06, default: 0.04 },
        kinds: {
          default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1, crumbs: 0.5 },
          ransacked: {
            paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
            blood: 1, crumbs: 1, plaster: 1.5, soot: 0.5,
          },
          boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1, boot_prints: 0.5 },
        },
        byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
      },
    },
    // The two-story house's upstairs (`CONFIG.houseUpstairsInteriors`): the house floors, a carpeted landing
    // round the stair well, the master bedroom, the kids' room with its play rug and toys, the bathroom; the
    // house stains, then toys in the kids' room and dust tracked across the landing. No doormat (no front door).
    'house-upstairs': {
      seedSalt: 0xF1A6,
      zones: {
        landing: { 'carpet-beige': 0.6, 'wood-plank': 0.4 },
        bedroom: { 'carpet-beige': 0.65, 'wood-plank': 0.35 },
        kids: { 'carpet-beige': 0.5, 'wood-plank': 0.5 },
        bathroom: { 'bath-tile': 1 },
      },
      fallback: 'carpet-beige',
      variants: {
        default: [0.5, 0.2, 0.12, 0.1, 0.08],
        ransacked: [0.3, 0.14, 0.14, 0.2, 0.22],
      },
      rugs: {
        zones: { bedroom: 0.55, landing: 0.2 },
        sheets: { 'rug-red': 0.5, 'rug-blue': 0.5 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 3 },
        variants: {
          default: [0.7, 0.08, 0.1, 0.04, 0.08],
          ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
        },
      },
      stamps: {
        sheet: 'stair-floor-decals',
        zones: { default: { kids: 0.6 }, ransacked: { kids: 0.45 } },
        kinds: { default: { kid_rug: 1 } },
      },
      decals: [{
        sheet: 'floor-stains',
        chance: { abandoned: 0.04, ransacked: 0.16, boarded: 0.06, default: 0.04 },
        kinds: {
          default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1 },
          ransacked: {
            paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
            blood: 1, plaster: 1.5, soot: 0.5,
          },
          boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1, boot_prints: 0.5 },
        },
        byZone: { bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
      }, {
        // The kids' room's toys, scattered further once ransacked.
        sheet: 'stair-floor-decals',
        chance: { default: 0.12, ransacked: 0.2, boarded: 0.08 },
        kinds: { default: { toy_blocks: 2, crayons: 1.5, scattered_toys: 2 } },
        byZone: {
          landing: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
          bedroom: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
          bathroom: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
        },
      }, {
        // Dust and prints walked across the landing.
        sheet: 'stair-floor-decals',
        chance: { default: 0.06, ransacked: 0.1, boarded: 0.12 },
        kinds: { default: { stair_dust_prints: 1 } },
        byZone: { bedroom: { stair_dust_prints: 0 }, kids: { stair_dust_prints: 0 }, bathroom: { stair_dust_prints: 0 } },
      }],
    },
    // The farmhouse (`CONFIG.farmhouseInteriors`): the house zones, plank-heavy (rustic plank in the
    // living room, hall and kitchen), braided rag rugs, a worn mat inside the door, the house stains,
    // then mud and boot prints tracked in from the fields — thickest in the door's zone and the kitchen.
    farmhouse: {
      seedSalt: 0xF1A5,
      zones: {
        living: { 'rustic-plank': 0.6, 'wood-plank': 0.4 },
        bedroom: { 'wood-plank': 0.55, 'rustic-plank': 0.25, 'carpet-beige': 0.2 },
        hall: { 'rustic-plank': 0.7, 'wood-plank': 0.3 },
        kitchen: { linoleum: 0.6, 'rustic-plank': 0.4 },
        bathroom: { 'bath-tile': 0.7, linoleum: 0.3 },
      },
      fallback: 'rustic-plank',
      variants: {
        default: [0.45, 0.2, 0.14, 0.11, 0.1],
        ransacked: [0.28, 0.14, 0.16, 0.2, 0.22],
      },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.6, boarded: 0.3 },
        kinds: { default: { doormat_worn: 0.8, doormat: 0.2 } },
      },
      rugs: {
        zones: { living: 0.75, bedroom: 0.5, hall: 0.35 },
        sheets: { 'rug-braided': 0.7, 'rug-red': 0.3 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 3 },
        variants: {
          default: [0.7, 0.08, 0.1, 0.04, 0.08],
          ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
        },
      },
      decals: [
        {
          sheet: 'floor-stains',
          chance: { default: 0.04, ransacked: 0.14, boarded: 0.05 },
          kinds: {
            default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1, crumbs: 0.5 },
            ransacked: {
              paper: 2.5, glass: 2, grime: 2, water_stain: 1.5, water_stain_large: 1, blood: 1, crumbs: 1,
              plaster: 1.5, soot: 0.5,
            },
            boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1 },
          },
          byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
        },
        {
          sheet: 'cabin-floor-decals',
          chance: { default: 0.04, ransacked: 0.08 },
          kinds: {
            default: { mud_prints: 4, wood_chips: 1, hearth_ash: 0.5 },
            ransacked: { mud_prints: 4, shell_casings: 1, wood_chips: 1, hearth_ash: 0.5 },
          },
          byZone: {
            living: { mud_prints: 2, hearth_ash: 2 },
            hall: { mud_prints: 3, hearth_ash: 0 },
            kitchen: { mud_prints: 2, hearth_ash: 0 },
            bedroom: { mud_prints: 0.3, wood_chips: 0.3, hearth_ash: 0 },
            bathroom: { mud_prints: 0.3, wood_chips: 0, hearth_ash: 0, shell_casings: 0 },
          },
        },
      ],
    },
    // The trailer (`CONFIG.trailerInteriors`): kitchenette, living strip, bed end.
    trailer: {
      seedSalt: 0xF1A1,
      zones: {
        kitchen: { 'linoleum-faux-wood': 1 },
        living: { 'linoleum-faux-wood': 0.5, 'carpet-thin': 0.5 },
        bedroom: { 'carpet-thin': 0.85, 'linoleum-faux-wood': 0.15 },
      },
      fallback: 'linoleum-faux-wood',
      variants: { default: [0.45, 0.2, 0.12, 0.1, 0.13], rusted: [0.25, 0.15, 0.15, 0.2, 0.25] },
      // floor-rust: the rusted skin's see-through holes are decals only — no collider, no fall.
      decals: {
        sheet: 'floor-rust',
        chance: { default: 0.06, rusted: 0.16 },
        kinds: {
          default: { water_stain: 3, grime: 2, crumbs: 1, plaster: 1, rust_patch: 0.5, rust_flakes: 0.5 },
          rusted: {
            rust_hole: 3, rust_hole_large: 1.5, rust_patch: 3, rust_flakes: 2.5, soft_spot: 2,
            water_stain: 2, water_stain_large: 1.5, grime: 2, plaster: 1,
          },
        },
        byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bedroom: { soft_spot: 1.5, water_stain_large: 1.5 } },
      },
    },
    // The log cabin (`CONFIG.cabinInteriors`): main room, tiny bedroom, pantry nook.
    cabin: {
      seedSalt: 0xF1A2,
      zones: {
        living: { 'rustic-plank': 0.85, 'wood-plank': 0.15 },
        bedroom: { 'rustic-plank': 0.8, 'wood-plank': 0.2 },
        pantry: { 'rustic-plank': 1 },
        shed: { 'rustic-plank': 0.6, 'packed-dirt': 0.4 },
      },
      fallback: 'rustic-plank',
      variants: {
        default: [0.42, 0.2, 0.16, 0.12, 0.1],
        ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
      },
      rugs: {
        zones: { living: 0.85, bedroom: 0.3 },
        sheets: { 'rug-braided': 1 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 3 },
        variants: {
          default: [0.6, 0.1, 0.14, 0.06, 0.1],
          ransacked: [0.3, 0.28, 0.14, 0.14, 0.14],
        },
      },
      stamps: {
        sheet: 'cabin-floor-decals',
        zones: { default: { living: 0.6 }, ransacked: { living: 0.35 } },
        kinds: { default: { bear_skin: 1 } },
      },
      decals: {
        sheet: 'cabin-floor-decals',
        chance: { default: 0.06, ransacked: 0.15 },
        kinds: {
          default: { pine_needles: 3, wood_chips: 2, hearth_ash: 1.5, mud_prints: 1, candle_wax: 1 },
          ransacked: { mud_prints: 3, pine_needles: 2, hearth_ash: 2, wood_chips: 1.5, shell_casings: 1.5, candle_wax: 1 },
        },
        byZone: {
          living: { hearth_ash: 2.5, wood_chips: 1.5 }, pantry: { wood_chips: 2, hearth_ash: 0 },
          shed: { wood_chips: 6, mud_prints: 1.5, hearth_ash: 0, candle_wax: 0, pine_needles: 0.5 },
        },
      },
    },
    // The barracks (`CONFIG.barracksInteriors`): THE shared military floor set (mess hall, radio shack,
    // command building, armory, bunker level 1 reuse it by name) — grey sealed concrete, olive linoleum,
    // a yellow center line painted east-west down the bunk hall, boots and brass; ransacked: blood, glass.
    barracks: {
      seedSalt: 0xBA24,
      zones: {
        bunks: { 'concrete-military': 0.75, 'linoleum-olive': 0.25 },
        office: { 'linoleum-olive': 1 },
        supply: { 'concrete-military': 1 },
      },
      fallback: 'concrete-military',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      lines: {
        sheet: 'military-floor-decals',
        kind: 'center_line_ew',
        wornKind: 'center_line_ew_worn',
        axis: 'ew',
        center: true,
        zones: { default: { bunks: 0.9 } },
        worn: { default: 0.3, ransacked: 0.6 },
      },
      decals: {
        sheet: 'military-floor-decals',
        chance: { default: 0.05, ransacked: 0.15 },
        kinds: {
          default: {
            boot_prints: 3, scuff_marks: 3, dust: 2.5, grime: 1.5, mud: 1, paperwork: 1, cigarette_butts: 1,
            playing_cards: 0.3, dog_tags: 0.2,
          },
          ransacked: {
            boot_prints: 3, mud: 2, paperwork: 2.5, shell_casings: 2.5, blood: 1.5, blood_drag: 1, glass: 1.5,
            mre_wrapper: 1.5, cigarette_butts: 1.5, grime: 1.5, scuff_marks: 1.5, dog_tags: 0.6, playing_cards: 0.8,
          },
        },
        byZone: {
          bunks: { playing_cards: 2, cigarette_butts: 1.5, mre_wrapper: 1.5, paperwork: 0.4 },
          office: { paperwork: 4, mud: 0.4, cigarette_butts: 0.8, playing_cards: 0 },
          supply: { dust: 2, grime: 2, mre_wrapper: 2, paperwork: 0.3, playing_cards: 0, blood_drag: 0 },
        },
      },
    },
    // The mess hall (`CONFIG.messHallInteriors`): the shared military floors — olive linoleum / sealed concrete
    // hall, the diner's greasy quarry tile in the kitchen, bare concrete pantry; boots and brass, then food on the floor.
    'mess-hall': {
      seedSalt: 0x3E57,
      zones: {
        mess: { 'linoleum-olive': 0.7, 'concrete-military': 0.3 },
        kitchen: { 'kitchen-tile-greasy': 0.85, 'concrete-military': 0.15 },
        pantry: { 'concrete-military': 1 },
      },
      fallback: 'linoleum-olive',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      decals: [
        {
          sheet: 'military-floor-decals',
          chance: { default: 0.04, ransacked: 0.1 },
          kinds: {
            default: { boot_prints: 3, scuff_marks: 3, dust: 2.5, grime: 1.5, mud: 1, cigarette_butts: 1, mre_wrapper: 0.6, playing_cards: 0.3 },
            ransacked: {
              boot_prints: 3, mud: 2, shell_casings: 2, blood: 1.5, blood_drag: 1, glass: 1.5, mre_wrapper: 2,
              cigarette_butts: 1.2, grime: 1.5, scuff_marks: 1.5, paperwork: 0.6, dog_tags: 0.4,
            },
          },
          byZone: {
            mess: { playing_cards: 2, cigarette_butts: 1.5 },
            kitchen: { mud: 0.3, playing_cards: 0, cigarette_butts: 0.5, shell_casings: 0.5 },
            pantry: { dust: 2, grime: 2, mre_wrapper: 3, playing_cards: 0, cigarette_butts: 0.3 },
          },
        },
        {
          sheet: 'diner-floor-decals',
          chance: { default: 0.04, ransacked: 0.08 },
          kinds: {
            default: { food_scraps: 2, grease_spill: 1.5, water_stain: 1.5, coffee_spill: 1, cutlery: 1, napkins: 0.5, broken_plates: 0.4 },
            ransacked: {
              food_scraps: 3, broken_plates: 2.5, cutlery: 2, grease_spill: 1.5, coffee_spill: 1, water_stain: 0.5,
              sugar_spill: 1, glass: 1, blood: 0.6, blood_drag: 0.4,
            },
          },
          byZone: {
            mess: { grease_spill: 0.3 },
            kitchen: { grease_spill: 5, food_scraps: 2, cutlery: 0.5, napkins: 0.2, coffee_spill: 0.4 },
            pantry: { food_scraps: 2, sugar_spill: 3, grease_spill: 0, cutlery: 0, napkins: 0, coffee_spill: 0, broken_plates: 0.3 },
          },
        },
      ],
    },
    // The armory (`CONFIG.armoryInteriors`): the shared military sealed concrete, bare concrete in the cage;
    // the painted AUTHORIZED PERSONNEL stripe inside the door, a hazard-striped threshold across the cage
    // doorway; boots and dust, a NO SMOKING stencil, oily rags; loose rounds, clips and grenade pins when ransacked.
    armory: {
      seedSalt: 0xA2F2,
      zones: { issue: { 'concrete-military': 1 }, cage: { 'concrete-military': 0.6, 'concrete-floor': 0.4 } },
      fallback: 'concrete-military',
      variants: {
        default: [0.5, 0.16, 0.14, 0.1, 0.1],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      doormat: {
        sheet: 'armory-floor-decals',
        chance: { default: 0.9, sealed: 0.95, ransacked: 0.85 },
        kinds: {
          default: { authorized_stripe_ew: 0.45, authorized_stripe_ew_worn: 0.55 },
          sealed: { authorized_stripe_ew: 0.8, authorized_stripe_ew_worn: 0.2 },
          ransacked: { authorized_stripe_ew: 0.2, authorized_stripe_ew_worn: 0.8 },
        },
      },
      thresholds: {
        sheet: 'armory-floor-decals',
        kind: 'cage_threshold_ew',
        wornKind: 'cage_threshold_ew_worn',
        chance: { default: 0.9 },
        worn: { default: 0.4, sealed: 0.15, ransacked: 0.65 },
      },
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.05, sealed: 0.03, ransacked: 0.15 },
        kinds: {
          default: { boot_prints: 3, scuff_marks: 3, dust: 3, grime: 1.5, paperwork: 0.6 },
          sealed: { dust: 5, scuff_marks: 1, boot_prints: 1 },
          ransacked: { boot_prints: 3, shell_casings: 4, paperwork: 1.5, blood: 1.2, blood_drag: 0.8, glass: 1, scuff_marks: 1.5, grime: 1.5, mud: 1 },
        },
        byZone: { cage: { dust: 2, shell_casings: 1.5, paperwork: 0.3 } },
      }, {
        sheet: 'armory-floor-decals',
        chance: { default: 0.03, sealed: 0.02, ransacked: 0.08 },
        kinds: {
          default: { no_smoking: 0.6, floor_arrow: 0.5, oil_rag: 1.2, stripper_clip: 0.6, loose_rounds: 0.6, ammo_carton: 0.5, anchor_bolts: 0.3 },
          sealed: { no_smoking: 1, floor_arrow: 0.8, oil_rag: 1 },
          ransacked: { loose_rounds: 3, stripper_clip: 2, grenade_pins: 1.5, ammo_carton: 2, anchor_bolts: 1.5, oil_rag: 1, no_smoking: 0.3, floor_arrow: 0.3 },
        },
        byZone: {
          issue: { no_smoking: 1.5, floor_arrow: 2, anchor_bolts: 0.3 },
          cage: { floor_arrow: 0, no_smoking: 0.5, anchor_bolts: 2, loose_rounds: 1.5 },
        },
      }],
    },
    // The radio shack (`CONFIG.radioShackInteriors`): the shared military floors — olive linoleum over sealed
    // concrete; a cable run taped across the middle of the floor, coils, junction boxes, boots, paperwork and
    // cigarette butts by the radios; ransacked: cut cables, brass, glass, blood.
    'radio-shack': {
      seedSalt: 0x2AD2,
      zones: { comms: { 'linoleum-olive': 0.7, 'concrete-military': 0.3 } },
      fallback: 'linoleum-olive',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      lines: {
        sheet: 'military-floor-decals',
        kind: 'cable_run_ew',
        wornKind: 'cable_run_ew_taped',
        axis: 'ew',
        center: true,
        zones: { default: { comms: 0.8 }, ransacked: { comms: 0.65 } },
        worn: { default: 0.45, ransacked: 0.25 },
      },
      decals: {
        sheet: 'military-floor-decals',
        chance: { default: 0.09, ransacked: 0.17 },
        kinds: {
          default: {
            cable_coil: 3, cable_bend: 3, cable_taped: 3, cable_junction: 1.5, boot_prints: 1.5, scuff_marks: 2, dust: 1.5,
            paperwork: 2, cigarette_butts: 1.5, grime: 0.6, mre_wrapper: 0.4,
          },
          ransacked: {
            cable_cut: 3, cable_coil: 2.5, cable_bend: 2, cable_taped: 1, cable_junction: 1, boot_prints: 2, paperwork: 2.5,
            shell_casings: 1.5, glass: 1.5, blood: 1, blood_drag: 0.6, cigarette_butts: 1, scuff_marks: 1, mre_wrapper: 0.6,
            dog_tags: 0.3,
          },
        },
      },
    },
    // MULTI-LEVEL levels (`interiors.levels`). The barn hayloft (`barnLoftInteriors`): rustic planks under
    // straw bedding and hay piles, loose hay, and the pigeons' droppings, feathers and nests from the
    // shared `level-floor-decals`; gaps between the planks show the dark barn below.
    'barn-loft': {
      seedSalt: 0xBA2E,
      zones: { loft: { 'rustic-plank': 1 } },
      fallback: 'rustic-plank',
      variants: {
        default: [0.36, 0.2, 0.16, 0.14, 0.14],
        ransacked: [0.3, 0.18, 0.16, 0.16, 0.2],
        rotted: [0.24, 0.12, 0.14, 0.18, 0.32],
      },
      rugs: {
        zones: { loft: 0.6 },
        sheets: { 'rug-straw': 1 },
        width: { min: 2, max: 4 },
        height: { min: 2, max: 3 },
        variants: { default: [0.5, 0.18, 0.12, 0.08, 0.12], rotted: [0.2, 0.12, 0.26, 0.34, 0.08] },
      },
      stamps: {
        sheet: 'barn-floor-decals',
        zones: { default: { loft: 0.8 } },
        kinds: { default: { hay_pile: 1 }, rotted: { spoiled_hay_pile: 0.75, hay_pile: 0.25 } },
      },
      decals: [
        {
          sheet: 'barn-floor-decals',
          chance: { default: 0.12, rotted: 0.15 },
          kinds: {
            default: { loose_hay: 4, straw_scatter: 3, hay_tuft: 2, light_shaft: 1.2, baling_twine: 1, feathers: 0.8, spilled_grain: 0.6 },
            rotted: { moldy_hay: 4, straw_scatter: 2, loose_hay: 1.5, light_shaft: 1.5, feathers: 0.8, baling_twine: 0.5 },
          },
        },
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.07, ransacked: 0.08, rotted: 0.11 },
          kinds: { default: { pigeon_droppings: 3, grey_feathers: 2, plank_gap: 1.5, bird_nest: 0.6, rope_frayed: 0.8 } },
        },
      ],
    },
    // The raised factory control room (`controlRoomInteriors`): office vinyl / linoleum, boot prints, coffee
    // crumbs and the shift logs scattered off the desks; glass from the windows once it's been ransacked.
    'control-room': {
      seedSalt: 0xC0A8,
      zones: { overlook: { 'vinyl-plain': 0.6, linoleum: 0.4 } },
      fallback: 'vinyl-plain',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      decals: [
        {
          sheet: 'floor-stains',
          chance: { default: 0.06, ransacked: 0.12 },
          kinds: {
            default: { boot_prints: 3, grime: 2, paper: 2, crumbs: 1, water_stain: 1 },
            ransacked: { glass: 3, boot_prints: 2.5, paper: 2.5, grime: 2, blood: 0.8, soot: 0.8 },
          },
        },
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.05, ransacked: 0.09 },
          kinds: { default: { paper_logs: 1 } },
        },
      ],
    },
    // The fire station's upstairs dorm (`fireDormInteriors`): the bunk room's green linoleum, boot prints,
    // paper and a bedsheet dragged off a bunk.
    'fire-dorm': {
      seedSalt: 0xF13E,
      zones: { dorm: { 'linoleum-green': 0.75, 'vinyl-plain': 0.25 } },
      fallback: 'linoleum-green',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      decals: [
        {
          sheet: 'floor-stains',
          chance: { default: 0.05, ransacked: 0.11 },
          kinds: {
            default: { boot_prints: 3, water_stain: 1.5, grime: 1.5, paper: 1.5, crumbs: 0.5 },
            ransacked: { boot_prints: 2.5, glass: 1.5, blood: 1.2, grime: 2, paper: 2, soot: 1 },
          },
        },
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.03, ransacked: 0.06 },
          kinds: { default: { sheet_tangle: 2, paper_logs: 1 } },
        },
      ],
    },
    // The church's bell platform (`bunkerTemplates['bell-platform']`): weathered planks white with pigeon
    // droppings, feathers and nests, frayed rope and the bell rope's hole down to the nave.
    belfry: {
      seedSalt: 0xBE11,
      zones: { floor: { 'rustic-plank': 1 } },
      fallback: 'rustic-plank',
      variants: { default: [0.3, 0.18, 0.18, 0.16, 0.18] },
      decals: [
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.3 },
          kinds: { default: { pigeon_droppings: 4, grey_feathers: 2.5, bird_nest: 1, plank_gap: 1, rope_frayed: 0.8, bell_rope_hole: 0.4 } },
        },
        {
          sheet: 'church-floor-decals',
          chance: { default: 0.08 },
          kinds: { default: { dust: 3, splinters: 2 } },
        },
      ],
    },
    // The auto shop's service pit room (`bunkerTemplates['service-pit']`): an oil-soaked concrete trench,
    // its drain, sludge, a dropped socket and a rag.
    'service-pit': {
      seedSalt: 0x5E71,
      zones: { floor: { 'concrete-floor': 1 } },
      fallback: 'concrete-floor',
      variants: { default: [0.3, 0.16, 0.16, 0.18, 0.2] },
      decals: [
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.4 },
          kinds: { default: { oil_pool: 3, sludge_puddle: 2, oily_rag: 1.5, dropped_socket: 1, pit_drain: 1 } },
        },
        {
          sheet: 'floor-garage',
          chance: { default: 0.2 },
          kinds: { default: { oil_drip: 3, oil_stain: 2, bolts: 1, kitty_litter: 0.5 } },
        },
      ],
    },
    // The concrete ruin's rubble basement (`bunkerTemplates['rubble-basement']`): the shelled slab, the spill
    // of rubble lit from the hole above (`debris_spill` stamp), slab chunks, plaster, damp and mildew.
    'ruin-basement': {
      seedSalt: 0x7B2B,
      zones: { floor: { 'concrete-shelled': 0.8, 'concrete-floor': 0.2 } },
      fallback: 'concrete-shelled',
      variants: { default: [0.3, 0.26, 0.2, 0.08, 0.16] },
      stamps: {
        sheet: 'level-floor-decals',
        zones: { default: { floor: 0.9 } },
        kinds: { default: { debris_spill: 1 } },
      },
      decals: [
        {
          sheet: 'level-floor-decals',
          chance: { default: 0.1 },
          kinds: { default: { plaster_chunks: 3, slab_chunks: 2.5, light_shaft_down: 0.6 } },
        },
        {
          sheet: 'ruin-floor-decals',
          chance: { default: 0.12 },
          kinds: { default: { rubble: 3, brick_chunks: 1.5, plaster_dust: 2, rebar_bits: 1, ceiling_debris: 1.5, broken_glass: 0.8, shell_casings: 0.5 } },
        },
        {
          sheet: 'basement-floor-decals',
          chance: { default: 0.05 },
          kinds: { default: { mildew: 2, efflorescence: 1.5, mouse_droppings: 1, slab_crack: 1.5 } },
        },
      ],
    },
    // Concrete ruin interiors (`CONFIG.ruinInteriors`): the shared `concrete-shelled` slab (cracked, spalled to the
    // rebar, scorched, ash-drifted; old `concrete-floor` now and then) under `ruin-floor-decals`. Shelled: rubble,
    // brick, glass, brass, shell pits; burnt: scorch, ash, soot, charred debris; collapsed: ceiling chunks and
    // plaster, and the 2x2 `floor_hole` stamp most often (its drop to the rubble basement: `ruinInteriors.levels`).
    ruin: {
      seedSalt: 0x7B1F,
      zones: {
        hall: { 'concrete-shelled': 0.8, 'concrete-floor': 0.2 },
        back: { 'concrete-shelled': 0.7, 'concrete-floor': 0.3 },
      },
      skinZones: { burnt: { hall: { 'concrete-shelled': 1 }, back: { 'concrete-shelled': 1 } } },
      fallback: 'concrete-shelled',
      variants: {
        default: [0.34, 0.26, 0.16, 0.1, 0.14],
        burnt: [0.3, 0.14, 0.08, 0.28, 0.2],
        collapsed: [0.3, 0.26, 0.22, 0.06, 0.16],
      },
      stamps: {
        sheet: 'ruin-floor-decals',
        zones: { default: { hall: 0.3 }, burnt: { hall: 0.2 }, collapsed: { hall: 0.7, back: 0.35 } },
        kinds: { default: { floor_hole: 1 } },
      },
      decals: [
        {
          sheet: 'ruin-floor-decals',
          chance: { default: 0.16, burnt: 0.15, collapsed: 0.17 },
          kinds: {
            default: {
              rubble: 3, brick_chunks: 1.5, plaster_dust: 2, rebar_bits: 1, broken_glass: 2, scorch_mark: 0.8, ash_pile: 0.3,
              soot: 0.5, burnt_debris: 0.3, shell_casings: 2.5, blood_pool: 0.6, blood_spatter: 1, ceiling_chunk: 0.4,
              ceiling_debris: 0.6, shell_pit: 1.2, rebar_hole: 0.4,
            },
            burnt: {
              rubble: 1, brick_chunks: 0.5, plaster_dust: 0.5, rebar_bits: 0.5, broken_glass: 1, scorch_mark: 3, ash_pile: 3,
              soot: 3, burnt_debris: 3, shell_casings: 0.5, blood_pool: 0.3, blood_spatter: 0.3, ceiling_chunk: 0.3,
              ceiling_debris: 0.5, shell_pit: 0.2, rebar_hole: 0.2,
            },
            collapsed: {
              rubble: 3, brick_chunks: 1, plaster_dust: 3, rebar_bits: 1.5, broken_glass: 1, scorch_mark: 0.3, ash_pile: 0.2,
              soot: 0.3, burnt_debris: 0.3, shell_casings: 0.6, blood_pool: 0.4, blood_spatter: 0.5, ceiling_chunk: 3,
              ceiling_debris: 3, shell_pit: 0.2, rebar_hole: 1.2,
            },
          },
          byZone: { back: { rubble: 1.5, ceiling_chunk: 1.5, shell_casings: 0.5, broken_glass: 0.5 } },
        },
        {
          sheet: 'floor-stains',
          chance: { default: 0.04, burnt: 0.05 },
          kinds: {
            default: { boot_prints: 2, grime: 1.5, plaster: 2, paper: 1, blood: 0.8 },
            burnt: { soot: 3, grime: 1.5, boot_prints: 1, plaster: 0.5 },
          },
        },
      ],
    },
    // Level 3 — Experiment labs (`networks['lab-l3']` network corridors): filthy white medical tile, chemical spills
    // and dried blood in the tunnels, reagent debris in alcoves, broken-beaker glass in junctions; breached =
    // biomass + shattered tank glass, ransacked = drag marks + blood, abandoned = drain grime + reagent stains.
    'lab-l3': {
      seedSalt: 0x3E1A1,
      zones: { tunnel: { 'medical-tile': 0.8, 'medical-tile-olive': 0.2 }, junction: { 'medical-tile': 1 }, alcove: { 'medical-tile': 0.7, 'concrete-military': 0.3 } },
      fallback: 'medical-tile',
      variants: {
        default: [0.38, 0.16, 0.16, 0.14, 0.16],
        ransacked: [0.24, 0.14, 0.18, 0.2, 0.24],
        breached: [0.2, 0.12, 0.18, 0.22, 0.28],
      },
      lines: {
        sheet: 'medical-floor-decals',
        kind: 'direction_stripe',
        wornSheet: 'clinic-floor-decals',
        wornKind: 'direction_stripe_worn',
        center: true,
        zones: { default: { tunnel: 0.5 }, ransacked: { tunnel: 0.3 }, breached: { tunnel: 0.2 } },
        worn: { default: 0.35, ransacked: 0.7, breached: 0.85 },
      },
      stamps: [
        {
          sheet: 'vestibule-floor-decals', keepClear: true,
          zones: { default: { junction: 0.4 }, ransacked: { junction: 0.3 }, breached: { junction: 0.25 } },
          kinds: { default: { decon_drain: 0.7, decon_drain_fouled: 0.3 }, ransacked: { decon_drain_fouled: 0.8, decon_drain: 0.2 }, breached: { decon_drain_fouled: 1 } },
        },
        {
          sheet: 'medical-floor-decals',
          zones: { default: {}, ransacked: { tunnel: 0.25, junction: 0.3 }, breached: { tunnel: 0.35, junction: 0.4 } },
          kinds: { default: { blood_trail: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'lab-floor-decals',
          chance: { default: 0.04, ransacked: 0.07, breached: 0.09 },
          kinds: {
            default: { reagent_green: 1.5, reagent_amber: 1, drain_fouled: 1.2, broken_beakers: 1, dried_blood: 0.6, tank_glass: 0.3, biomass_specks: 0.2 },
            ransacked: { dried_blood: 2.5, drag_marks: 2, broken_beakers: 1.5, reagent_green: 1, reagent_amber: 0.8, tank_glass: 0.6, drain_fouled: 0.8, biomass_specks: 0.3 },
            breached: { biomass_specks: 3, biomass_patch: 2, dried_blood: 2, tank_glass: 2, blood_spatter_dried: 1.5, reagent_green: 0.8, drain_fouled: 0.6 },
          },
          byZone: {
            alcove: { reagent_green: 2, reagent_amber: 2, broken_beakers: 2, drain_fouled: 0.3, biomass_specks: 0.5 },
            junction: { broken_beakers: 1.5, drain_fouled: 1.5 },
          },
        },
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.025, ransacked: 0.04, breached: 0.05 },
          kinds: {
            default: { floor_drain: 1.5, chemical_spill: 1, clipboard: 0.8, swabs_caps: 0.6, bloody_footprints: 0.3 },
            ransacked: { bloody_footprints: 2.5, chemical_spill: 1.5, clipboard: 1, floor_drain: 0.8, biohazard_bag: 1 },
            breached: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.5, floor_drain: 0.6, swabs_caps: 0.8 },
          },
        },
        {
          sheet: 'lower-level-floor-decals',
          chance: { default: 0.015, ransacked: 0.03, breached: 0.04 },
          kinds: {
            default: { formalin_spill: 1.5, drag_smear: 0.6, autopsy_tools: 0.4, toe_tag: 0.3 },
            ransacked: { drag_smear: 2.5, formalin_spill: 1.5, toe_tag: 1, autopsy_tools: 0.8 },
            breached: { drag_smear: 2, formalin_spill: 1, sheet_dropped: 1, toe_tag: 0.8, autopsy_tools: 0.6 },
          },
        },
      ],
    },
    // Level 3 — Experiment labs room kinds (`labL3Interiors`): per-zone floors — `decon` bunker grating +
    // vestibule decals, `tanks` white medical tile, `freezer` frosted diamond plate, `pen` military concrete,
    // `kennel` straw + rat droppings, `nursery` specimen fluid decals; skin `breached` = heavy blood +
    // biomass + shattered glass stamps, `ransacked` = drag + broken glass, `abandoned` = drains + dried spills.
    'lab-l3-rooms': {
      seedSalt: 0x3E1A2,
      zones: {
        decon: { 'bunker-plate': 1 }, tanks: { 'medical-tile': 1 }, theater: { 'medical-tile': 1 }, prep: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
        cold: { 'medical-tile': 0.7, 'concrete-military': 0.3 }, freezer: { 'freezer-floor': 1 },
        kennel: { 'medical-tile': 0.6, 'concrete-military': 0.4 }, pen: { 'concrete-military': 0.7, 'medical-tile': 0.3 }, nursery: { 'medical-tile': 1 },
      },
      fallback: 'medical-tile',
      variants: {
        default: [0.38, 0.16, 0.16, 0.14, 0.16],
        ransacked: [0.24, 0.14, 0.18, 0.2, 0.24],
        breached: [0.2, 0.12, 0.18, 0.22, 0.28],
      },
      lines: [
        {
          sheet: 'lab-floor-decals',
          kind: 'decon_grating',
          center: true,
          zones: { default: { decon: 0.9 }, ransacked: { decon: 0.8 }, breached: { decon: 0.7 } },
        },
        {
          sheet: 'medical-floor-decals',
          kind: 'quarantine_tape_ew',
          axis: 'ew',
          center: true,
          zones: { default: {}, breached: { tanks: 0.4, nursery: 0.3 } },
        },
      ],
      stamps: [
        {
          sheet: 'lab-floor-decals',
          zones: { default: {}, ransacked: { tanks: 0.2 }, breached: { tanks: 0.65, nursery: 0.4 } },
          kinds: { default: { specimen_spill: 1 } },
        },
        {
          sheet: 'vestibule-floor-decals', keepClear: true,
          zones: { default: { decon: 0.7 }, ransacked: { decon: 0.55 }, breached: { decon: 0.5 } },
          kinds: {
            default: { decon_drain: 0.75, decon_drain_fouled: 0.25 },
            ransacked: { decon_drain_fouled: 0.7, decon_drain: 0.3 },
            breached: { decon_drain_fouled: 1 },
          },
        },
        {
          sheet: 'clinic-floor-decals',
          zones: { default: { theater: 0.15 }, ransacked: { theater: 0.4, tanks: 0.2 }, breached: { theater: 0.6, tanks: 0.4, nursery: 0.35 } },
          kinds: { default: { or_blood_pool: 1 } },
        },
        {
          sheet: 'medical-floor-decals',
          zones: { default: {}, ransacked: { tanks: 0.25, kennel: 0.15 }, breached: { tanks: 0.35, kennel: 0.25, nursery: 0.3 } },
          kinds: { default: { blood_trail: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'lab-floor-decals',
          chance: { default: 0.04, ransacked: 0.07, breached: 0.1 },
          kinds: {
            default: {
              reagent_green: 1.5, reagent_amber: 1, drain_fouled: 1, broken_beakers: 0.8, dried_blood: 0.5,
              tank_glass: 0.3, biomass_specks: 0.15, drag_marks: 0.2, nursery_fluid: 0.3,
            },
            ransacked: {
              dried_blood: 2.5, drag_marks: 2.5, broken_beakers: 1.5, tank_glass: 1, reagent_green: 0.8, reagent_amber: 0.6,
              drain_fouled: 0.6, blood_spatter_dried: 1.2, biomass_specks: 0.3, nursery_fluid: 0.5,
            },
            breached: {
              biomass_specks: 3, biomass_patch: 2.5, tank_glass: 2.5, dried_blood: 2, blood_spatter_dried: 2,
              drag_marks: 1.5, reagent_green: 0.6, drain_fouled: 0.4, nursery_fluid: 0.8,
            },
          },
          byZone: {
            decon: { reagent_green: 0.3, reagent_amber: 0.3, broken_beakers: 0, drain_fouled: 2, nursery_fluid: 0, cage_straw: 0, rat_droppings: 0 },
            tanks: { tank_glass: 2, nursery_fluid: 0.5, drain_fouled: 0.8 },
            theater: { broken_beakers: 0, tank_glass: 0.3, drain_fouled: 1.5, drag_marks: 1.5 },
            prep: { broken_beakers: 2, reagent_green: 1.5, reagent_amber: 1.5, drain_fouled: 0.5 },
            cold: { dried_blood: 0.4, drain_fouled: 0.3, biomass_specks: 0.2 },
            freezer: { dried_blood: 0, drain_fouled: 0, reagent_green: 0, reagent_amber: 0, broken_beakers: 0, biomass_specks: 0, biomass_patch: 0, nursery_fluid: 0 },
            kennel: { cage_straw: 4, rat_droppings: 3, drain_fouled: 1, broken_beakers: 0.3, tank_glass: 0 },
            pen: { cage_straw: 3, rat_droppings: 2.5, drain_fouled: 0.8, broken_beakers: 0, nursery_fluid: 0 },
            nursery: { nursery_fluid: 3, biomass_specks: 2, biomass_patch: 1.5, reagent_green: 1.5, drain_fouled: 0.8 },
          },
        },
        {
          sheet: 'vestibule-floor-decals', clearOverlay: true,
          chance: { default: 0.03, ransacked: 0.05, breached: 0.04 },
          kinds: {
            default: { chemical_residue: 2, drain_grate: 1.5, decon_puddle: 1, decon_foam: 0.8, wet_footprints: 0.6 },
            ransacked: { blood_wash: 2, suit_scraps: 1.5, drain_grate_rusted: 1.2, chemical_residue: 1, decon_puddle: 0.8 },
            breached: { blood_wash: 2.5, chemical_residue: 1.5, drain_grate_rusted: 1, decon_puddle: 0.6, suit_scraps: 1 },
          },
          byZone: {
            decon: { chemical_residue: 2, decon_foam: 2, decon_puddle: 2, wet_footprints: 2 },
            tanks: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0 },
            theater: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0 },
            kennel: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0, chemical_residue: 0 },
            pen: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0, chemical_residue: 0 },
            freezer: { chemical_residue: 0, drain_grate: 0, decon_puddle: 0, decon_foam: 0, wet_footprints: 0, blood_wash: 0, suit_scraps: 0, drain_grate_rusted: 0 },
          },
        },
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.02, ransacked: 0.04, breached: 0.05 },
          kinds: {
            default: { floor_drain: 1.2, chemical_spill: 1, clipboard: 0.8, swabs_caps: 0.6, bloody_footprints: 0.3 },
            ransacked: { bloody_footprints: 2.5, chemical_spill: 1.2, clipboard: 1, biohazard_bag: 1, floor_drain: 0.6 },
            breached: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.5, floor_drain: 0.5, swabs_caps: 0.8 },
          },
          byZone: {
            decon: { floor_drain: 0.3, clipboard: 0, swabs_caps: 0 },
            freezer: { floor_drain: 0, chemical_spill: 0, clipboard: 0, swabs_caps: 0 },
            kennel: { floor_drain: 0.5, clipboard: 0, swabs_caps: 0 },
            pen: { floor_drain: 0.3, clipboard: 0, swabs_caps: 0 },
          },
        },
        {
          sheet: 'diner-floor-decals',
          chance: { default: 0.12, ransacked: 0.1, breached: 0.12 },
          kinds: {
            default: { frost_patch: 3, ice_puddle: 1.5, water_stain: 1 },
            ransacked: { frost_patch: 2, ice_puddle: 2, blood: 1, blood_drag: 0.8 },
            breached: { frost_patch: 2.5, ice_puddle: 1.5, blood: 1.5, blood_drag: 1 },
          },
          byZone: {
            decon: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            tanks: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            theater: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            prep: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            kennel: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            pen: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
            nursery: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          },
        },
        {
          sheet: 'clinic-floor-decals',
          chance: { default: 0.02, ransacked: 0.04, breached: 0.035 },
          kinds: {
            default: { instrument_spill: 1.5, vial_glass: 1, suture_packets: 0.8, surgical_mask: 0.8, scrub_puddle: 0.6 },
            ransacked: { instrument_spill: 2, vial_glass: 2, suture_packets: 1, surgical_mask: 0.8, scrub_puddle: 0.8 },
            breached: { surgical_mask: 2, instrument_spill: 1.5, vial_glass: 1.5, scrub_puddle: 1, suture_packets: 0.8 },
          },
          byZone: {
            decon: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0.3, scrub_puddle: 0 },
            theater: { instrument_spill: 4, suture_packets: 3, scrub_puddle: 4, surgical_mask: 2 },
            prep: { instrument_spill: 2, suture_packets: 2, vial_glass: 1.5 },
            kennel: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0, scrub_puddle: 0 },
            pen: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0, scrub_puddle: 0 },
            freezer: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0.3, scrub_puddle: 0 },
          },
        },
      ],
    },
    // The pump house / substation (`CONFIG.pumpHouseInteriors`): bare concrete slab (the outdoor `metal-grate`
    // deck now and then — its plain centre a steel plate, variants grate / rusted grate / sludge / welded plate),
    // the transformer bay often on grate. `utility-floor-decals`: a sealed 2x2 maintenance hatch (visual only — the
    // ladder down is MULTI-LEVEL), pipe stubs, a sump, leaks, puddles and tools in the pump room; the transformer
    // bay kept bare — scorch marks, grit; the garage's oil and drains over both.
    // The sewers (`networks.sewers`): metal-grate ledges, concrete junctions and alcoves, `swamp-water` standing in
    // for sludge in the `channel` strip (until a sewer sludge ground exists); utility leaks and puddles.
    // Level 2 — Research offices (`networks['lab-l2']`): office corridors in olive / government-green institutional
    // VCT (bare sealed slab in the dead-end filing / coffee nooks), the junction lobbies now and then carpeted; the
    // ransacked-research paper drift everywhere — military paperwork, office paper / floppies / staples / toner
    // (`shop-floor-decals`), case files and photos (`lower-level-floor-decals`), dropped ID badges and keycards;
    // ransacked blood, brass and glass, lockdown biohazard bags and bloody prints.
    'lab-l2': {
      seedSalt: 0x12ED0,
      zones: {
        tunnel: { 'linoleum-olive': 0.55, 'linoleum-green': 0.3, 'concrete-military': 0.15 },
        junction: { 'linoleum-green': 0.45, 'linoleum-olive': 0.35, 'carpet-thin': 0.2 },
        alcove: { 'concrete-military': 0.6, 'linoleum-olive': 0.4 },
      },
      fallback: 'linoleum-olive',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.3, 0.14, 0.18, 0.18, 0.2],
        lockdown: [0.58, 0.14, 0.12, 0.08, 0.08],
      },
      stamps: {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { tunnel: 0.5, junction: 0.3 }, lockdown: { tunnel: 0.2 } },
        kinds: { default: { blood_trail: 1 } },
      },
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.05, ransacked: 0.1, lockdown: 0.04 },
        kinds: {
          default: { paperwork: 3, boot_prints: 2, scuff_marks: 2.5, dust: 2.5, grime: 1.2, cigarette_butts: 0.6, cable_coil: 0.3 },
          ransacked: {
            paperwork: 4, boot_prints: 2, shell_casings: 1.8, blood: 1.6, blood_drag: 1, glass: 1.6, scuff_marks: 1.2,
            dust: 1, grime: 1, cable_cut: 0.3,
          },
          lockdown: { dust: 3, paperwork: 2, boot_prints: 1.2, scuff_marks: 1.2, blood: 0.4 },
        },
        byZone: { alcove: { dust: 2, paperwork: 1.5, boot_prints: 0.4 }, junction: { cigarette_butts: 2 } },
      }, {
        sheet: 'shop-floor-decals',
        chance: { default: 0.035, ransacked: 0.07, lockdown: 0.03 },
        kinds: {
          default: { paper_sheaf: 3, staples_clips: 1.5, floppy_disks: 1, coffee_mug: 0.4, toner_spill: 0.4 },
          ransacked: { paper_sheaf: 4, floppy_disks: 2, staples_clips: 1.5, toner_spill: 1, coffee_mug: 0.8 },
        },
        byZone: { alcove: { coffee_mug: 3, paper_sheaf: 1.5 } },
      }, {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.012, ransacked: 0.03, lockdown: 0.015 },
        kinds: { default: { case_files: 3, polaroids: 0.8 }, lockdown: { case_files: 2, broken_seal: 1.5, polaroids: 0.5 } },
      }, {
        sheet: 'bunker-floor-decals',
        chance: { default: 0.01, ransacked: 0.02 },
        kinds: { default: { id_badge: 2, keycard: 1.5, evac_papers: 1 } },
      }, {
        sheet: 'medical-floor-decals',
        chance: { default: 0, ransacked: 0.01, lockdown: 0.025 },
        kinds: {
          default: { bloody_footprints: 1 },
          lockdown: { biohazard_bag: 2, bloody_footprints: 1.5, chemical_spill: 1, clipboard: 1 },
        },
      }],
    },
    // The records room: bare slab under the filing banks (olive VCT now and then), the file vault on riveted
    // `bunker-plate`; the research-paper jackpot drifted ankle-deep — three paper passes (military paperwork, office
    // sheaves / staples, case files / photos / shift logs), heaviest when ransacked and in the vault; lockdown the
    // quarantine tape across the vault and torn evidence seals.
    'lab-records': {
      seedSalt: 0x12ED1,
      zones: { records: { 'concrete-military': 0.55, 'linoleum-olive': 0.45 }, vault: { 'bunker-plate': 1 } },
      fallback: 'concrete-military',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      lines: {
        sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
        zones: { default: {}, lockdown: { vault: 0.7, records: 0.25 } },
      },
      stamps: {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { records: 0.3 } },
        kinds: { default: { blood_trail: 1 } },
      },
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.12, ransacked: 0.22, lockdown: 0.09 },
        kinds: {
          default: { paperwork: 5, dust: 2, boot_prints: 1, scuff_marks: 1, grime: 0.8 },
          ransacked: { paperwork: 6, boot_prints: 1.5, dust: 1, glass: 1, shell_casings: 0.8, blood: 0.8, scuff_marks: 0.8 },
          lockdown: { paperwork: 3, dust: 3, boot_prints: 0.8 },
        },
        byZone: { vault: { paperwork: 1.5, boot_prints: 0.4, glass: 0.3 } },
      }, {
        sheet: 'shop-floor-decals',
        chance: { default: 0.05, ransacked: 0.1, lockdown: 0.04 },
        kinds: {
          default: { paper_sheaf: 4, staples_clips: 1.5, floppy_disks: 0.6 },
          ransacked: { paper_sheaf: 5, staples_clips: 2, floppy_disks: 1, toner_spill: 0.4 },
        },
      }, {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.04, ransacked: 0.08, lockdown: 0.05 },
        kinds: {
          default: { case_files: 4, polaroids: 1, evidence_tag: 0.6 },
          lockdown: { case_files: 3, broken_seal: 2, polaroids: 0.6, evidence_tag: 0.6 },
        },
        byZone: { vault: { case_files: 1.5, broken_seal: 1.5 } },
      }, {
        sheet: 'level-floor-decals',
        chance: { default: 0.02, ransacked: 0.04 },
        kinds: { default: { paper_logs: 1 } },
      }],
    },
    // The computer room on the raised access floor (`raised-floor`: perforated airflow panels in the cold aisle,
    // cable cut-outs, lifted-out panels showing the cable void — most when ransacked, via `materialVariants`), the
    // control booth raised, olive VCT or carpet; a taped E-W cable run across the floor, cable coils / junction
    // boxes, printout and floppies; ransacked cut cables, CRT glass, brass; lockdown quarantine tape.
    'lab-servers': {
      seedSalt: 0x12ED2,
      zones: {
        servers: { 'raised-floor': 1 },
        control: { 'raised-floor': 0.5, 'linoleum-olive': 0.3, 'carpet-thin': 0.2 },
      },
      fallback: 'raised-floor',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      materialVariants: {
        'raised-floor': {
          default: [0.58, 0.2, 0.08, 0.12, 0.02],
          ransacked: [0.42, 0.16, 0.08, 0.16, 0.18],
          lockdown: [0.62, 0.2, 0.08, 0.08, 0.02],
        },
      },
      lines: [{
        sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
        zones: { default: {}, lockdown: { control: 0.6, servers: 0.3 } },
      }, {
        sheet: 'military-floor-decals', kind: 'cable_run_ew', wornKind: 'cable_run_ew_taped', axis: 'ew', center: true,
        zones: { default: { servers: 0.45 }, ransacked: { servers: 0.35 } },
        worn: { default: 0.5, ransacked: 0.3 },
      }],
      decals: [{
        sheet: 'military-floor-decals',
        chance: { default: 0.06, ransacked: 0.13, lockdown: 0.04 },
        kinds: {
          default: { cable_coil: 2, cable_bend: 1.5, cable_taped: 1.5, cable_junction: 1, dust: 2, paperwork: 1.5, scuff_marks: 1 },
          ransacked: { cable_cut: 2.5, cable_coil: 1.5, glass: 2, paperwork: 2, shell_casings: 1, blood: 0.8, boot_prints: 1.2 },
          lockdown: { dust: 3, cable_coil: 1, cable_junction: 0.8, paperwork: 1 },
        },
        byZone: { control: { paperwork: 2.5, cable_junction: 0.3, cable_bend: 0.5 } },
      }, {
        sheet: 'shop-floor-decals',
        chance: { default: 0.03, ransacked: 0.07, lockdown: 0.02 },
        kinds: {
          default: { paper_sheaf: 2, floppy_disks: 2.5, staples_clips: 0.6, coffee_mug: 0.4 },
          ransacked: { floppy_disks: 3, paper_sheaf: 2.5, tv_glass: 2, toner_spill: 0.8, coffee_mug: 0.5 },
        },
        byZone: { control: { coffee_mug: 3, paper_sheaf: 1.5 } },
      }, {
        sheet: 'level-floor-decals',
        chance: { default: 0.015, ransacked: 0.03 },
        kinds: { default: { paper_logs: 1 } },
      }],
    },
    // The meeting room: institutional carpet (`carpet-thin`, `carpet-beige` now and then, green VCT); coffee, crumbs,
    // handouts and staples round the table; ransacked strewn papers, glass, blood; lockdown biohazard bags.
    'lab-meeting': {
      seedSalt: 0x12ED3,
      zones: { meeting: { 'carpet-thin': 0.65, 'carpet-beige': 0.15, 'linoleum-green': 0.2 } },
      fallback: 'carpet-thin',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      decals: [{
        sheet: 'shop-floor-decals',
        chance: { default: 0.06, ransacked: 0.11, lockdown: 0.04 },
        kinds: {
          default: { paper_sheaf: 3, staples_clips: 1.5, coffee_mug: 1.2, floppy_disks: 0.4 },
          ransacked: { paper_sheaf: 4, staples_clips: 1.5, coffee_mug: 1.5, floppy_disks: 0.8, toner_spill: 0.5 },
        },
      }, {
        sheet: 'floor-stains',
        chance: { default: 0.04, ransacked: 0.09, lockdown: 0.03 },
        kinds: {
          default: { paper: 3, crumbs: 1.5, water_stain: 1, grime: 1, boot_prints: 1 },
          ransacked: { paper: 3, glass: 2, blood: 1.2, boot_prints: 2, grime: 1, plaster: 0.6 },
        },
      }, {
        sheet: 'clinic-floor-decals',
        chance: { default: 0.015, ransacked: 0.02 },
        kinds: { default: { coffee_spill: 2, magazines: 1 } },
      }, {
        sheet: 'medical-floor-decals',
        chance: { default: 0, lockdown: 0.025 },
        kinds: { default: { biohazard_bag: 2, clipboard: 1.5, bloody_footprints: 1 } },
      }],
    },
    // The offices: 1990s institutional carpet in the open-plan pool and private offices (`carpet-thin`, beige in
    // some private offices, green VCT now and then), VCT / sheet linoleum in the coffee nook; paper everywhere —
    // office sheaves, staples, floppies, the military paperwork, case files — coffee spills and mugs in the nook;
    // ransacked toner, glass, blood and brass; lockdown biohazard bags and clipboards.
    'lab-office': {
      seedSalt: 0x12ED4,
      zones: {
        pool: { 'carpet-thin': 0.75, 'linoleum-green': 0.25 },
        office: { 'carpet-thin': 0.6, 'carpet-beige': 0.25, 'linoleum-green': 0.15 },
        break: { 'linoleum-olive': 0.5, linoleum: 0.3, 'linoleum-green': 0.2 },
      },
      fallback: 'carpet-thin',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      decals: [{
        sheet: 'shop-floor-decals',
        chance: { default: 0.07, ransacked: 0.13, lockdown: 0.05 },
        kinds: {
          default: { paper_sheaf: 3.5, staples_clips: 1.5, floppy_disks: 1, coffee_mug: 0.6, toner_spill: 0.3 },
          ransacked: { paper_sheaf: 4.5, staples_clips: 1.5, floppy_disks: 1.8, coffee_mug: 0.8, toner_spill: 1.2 },
        },
        byZone: { break: { coffee_mug: 4, paper_sheaf: 0.3, staples_clips: 0.3, floppy_disks: 0.2 } },
      }, {
        sheet: 'military-floor-decals',
        chance: { default: 0.04, ransacked: 0.09, lockdown: 0.03 },
        kinds: {
          default: { paperwork: 3, scuff_marks: 1.5, boot_prints: 1, dust: 1.5, cigarette_butts: 0.5 },
          ransacked: { paperwork: 4, boot_prints: 2, glass: 1.5, blood: 1, shell_casings: 0.8, scuff_marks: 1 },
        },
        byZone: { break: { paperwork: 0.3, cigarette_butts: 3 } },
      }, {
        sheet: 'floor-stains',
        chance: { default: 0.03, ransacked: 0.05 },
        kinds: { default: { crumbs: 2, water_stain: 1.5, grime: 1, paper: 1 }, ransacked: { crumbs: 1.5, glass: 1.5, grime: 1, blood: 0.8 } },
        byZone: { break: { crumbs: 2.5, water_stain: 2, paper: 0.3 }, pool: { crumbs: 0.4 }, office: { crumbs: 0.4 } },
      }, {
        sheet: 'clinic-floor-decals',
        chance: { default: 0.012, ransacked: 0.02 },
        kinds: { default: { coffee_spill: 2, magazines: 1 } },
        byZone: { break: { coffee_spill: 4, magazines: 2 } },
      }, {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.01, ransacked: 0.025 },
        kinds: { default: { case_files: 3, polaroids: 1 } },
        byZone: { break: { case_files: 0, polaroids: 0 } },
      }, {
        sheet: 'medical-floor-decals',
        chance: { default: 0, lockdown: 0.02 },
        kinds: { default: { biohazard_bag: 2, clipboard: 1.5, bloody_footprints: 1 } },
      }],
    },
    // Level 1 — Military bunker wing (`networks['bunker-l1']`): THE shared bunker deck plate down the tunnels, the military
    // slab in the guard post and the alcoves; each wing's painted line (`wayfinding`, laid first, so every pass here
    // keeps off it), boots and grime; dark — dead red emergency-lamp lenses, burnt-out flares; overrun (a last stand
    // at the junctions) — burst sandbags, brass, blood, gas masks; restored — swept. Evacuee litter, decon gear.
    'bunker-l1': {
      seedSalt: 0xB1A10,
      zones: {
        tunnel: { 'bunker-plate': 0.85, 'concrete-military': 0.15 },
        junction: { 'bunker-plate': 0.7, 'concrete-military': 0.3 },
        alcove: { 'concrete-military': 0.6, 'bunker-plate': 0.4 },
        guard: { 'concrete-military': 0.55, 'bunker-plate': 0.3, 'linoleum-olive': 0.15 },
      },
      fallback: 'bunker-plate',
      variants: {
        default: [0.5, 0.16, 0.14, 0.1, 0.1],
        dark: [0.46, 0.16, 0.14, 0.12, 0.12],
        overrun: [0.28, 0.14, 0.18, 0.18, 0.22],
        restored: [0.6, 0.14, 0.12, 0.08, 0.06],
      },
      stamps: [
        { sheet: 'utility-floor-decals', zones: { default: { alcove: 0.2, junction: 0.15 } }, kinds: { default: { maintenance_hatch: 1 } } },
        { sheet: 'medical-floor-decals', zones: { default: {}, overrun: { junction: 0.4, tunnel: 0.3 } }, kinds: { default: { blood_trail: 1 } } },
      ],
      decals: [{
        sheet: 'military-floor-decals', clearOverlay: true,
        chance: { default: 0.05, overrun: 0.1, restored: 0.035 },
        kinds: {
          default: { boot_prints: 2, scuff_marks: 2, dust: 2, grime: 1.5, cigarette_butts: 0.4, paperwork: 0.4, mre_wrapper: 0.3 },
          overrun: { shell_casings: 3, blood: 2, blood_drag: 1.5, boot_prints: 1.5, scuff_marks: 1, glass: 0.8, dog_tags: 0.6, mre_wrapper: 0.5 },
          restored: { scuff_marks: 2, boot_prints: 1.5, dust: 1, grime: 1, paperwork: 0.5 },
        },
        byZone: { junction: { shell_casings: 2.5, blood: 1.5, dog_tags: 1.5 }, guard: { paperwork: 2.5, cigarette_butts: 2.5 } },
      }, {
        sheet: 'bunker-wayfinding', clearOverlay: true,
        chance: { default: 0.02, dark: 0.025, overrun: 0.05, restored: 0.012 },
        kinds: {
          default: { emergency_lens: 1, road_flare: 1, gas_mask: 0.6, sandbag_spill: 0.5 },
          dark: { road_flare: 2.5, emergency_lens: 1.5, gas_mask: 0.6, sandbag_spill: 0.4 },
          overrun: { sandbag_spill: 2.5, gas_mask: 1.5, road_flare: 1.5, emergency_lens: 1 },
          restored: { sandbag_spill: 0.6, gas_mask: 0.5, emergency_lens: 0.5, road_flare: 0.3 },
        },
        byZone: { junction: { sandbag_spill: 2.5 }, guard: { sandbag_spill: 2, gas_mask: 1.5 }, alcove: { road_flare: 0.5 } },
      }, {
        sheet: 'bunker-floor-decals', clearOverlay: true,
        chance: { default: 0.012, overrun: 0.025 },
        kinds: { default: { evac_papers: 2, id_badge: 1, keycard: 0.8, luggage_tag: 0.3 } },
        byZone: { guard: { id_badge: 2, keycard: 2 } },
      }, {
        sheet: 'vestibule-floor-decals', clearOverlay: true,
        chance: { default: 0.01, overrun: 0.015 },
        kinds: {
          default: { drain_grate: 2, drain_grate_rusted: 1.5, respirator_filters: 1, chemical_residue: 0.6, wet_footprints: 0.5 },
          overrun: { respirator_filters: 2, drain_grate_rusted: 2, blood_wash: 1, hazmat_glove: 1 },
        },
      }],
    },
    sewers: {
      seedSalt: 0x5E3B,
      zones: {
        tunnel: { 'metal-grate': 0.8, 'concrete-floor': 0.2 },
        junction: { 'concrete-floor': 0.7, 'metal-grate': 0.3 },
        alcove: { 'concrete-floor': 1 },
        channel: { 'swamp-water': 1 },
      },
      fallback: 'concrete-floor',
      variants: { default: [0.45, 0.15, 0.15, 0.13, 0.12] },
      liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
      decals: {
        sheet: 'utility-floor-decals',
        chance: { default: 0.08, ransacked: 0.12 },
        kinds: {
          default: { water_puddle: 3, drip_puddle: 2, sludge_leak: 2, rust_stain: 2, grit: 2, pipe_stub: 1, sump_grate: 1, bolts_washers: 0.5 },
          ransacked: { water_puddle: 3, drip_puddle: 2, sludge_leak: 2, rust_stain: 2, grit: 3, pipe_stub_open: 1, wrench: 0.5, scorch_mark: 1 },
        },
      },
    },
    'pump-house': {
      seedSalt: 0x9A53,
      zones: {
        pump: { 'concrete-floor': 0.55, 'concrete-military': 0.35, 'metal-grate': 0.1 },
        transformer: { 'metal-grate': 0.5, 'concrete-floor': 0.35, 'concrete-military': 0.15 },
      },
      fallback: 'concrete-floor',
      variants: {
        default: [0.46, 0.17, 0.13, 0.12, 0.12],
        ransacked: [0.3, 0.15, 0.18, 0.17, 0.2],
      },
      stamps: {
        sheet: 'utility-floor-decals',
        zones: { default: { pump: 0.35 }, ransacked: { pump: 0.4 } },
        kinds: { default: { maintenance_hatch: 1 } },
      },
      decals: [
        {
          sheet: 'utility-floor-decals',
          chance: { default: 0.08, ransacked: 0.13 },
          kinds: {
            default: {
              pipe_stub: 1.5, pipe_stub_open: 0.4, cable_floor: 0.8, sump_grate: 0.8, hatch_round: 0.4, hatch_square: 0.3,
              water_puddle: 2, drip_puddle: 1.5, rust_stain: 2, coolant_spill: 0.6, sludge_leak: 0.8, scorch_mark: 0.6,
              coiled_hose: 0.8, bolts_washers: 1.2, wrench: 0.5, grit: 2.5,
            },
            ransacked: {
              pipe_stub: 1, pipe_stub_open: 1.2, cable_floor: 0.8, sump_grate: 0.6, hatch_round: 0.3, hatch_square: 0.3,
              water_puddle: 2.5, drip_puddle: 1.5, rust_stain: 2, coolant_spill: 1.2, sludge_leak: 1.5, scorch_mark: 1.5,
              coiled_hose: 0.6, bolts_washers: 2, wrench: 1, grit: 3,
            },
          },
          byZone: {
            transformer: {
              scorch_mark: 3, grit: 1.5, cable_floor: 1.5, pipe_stub: 0, pipe_stub_open: 0, sump_grate: 0, hatch_round: 0,
              hatch_square: 0, water_puddle: 0.2, drip_puddle: 0, coolant_spill: 0, sludge_leak: 0, coiled_hose: 0,
              rust_stain: 0.3, wrench: 0.4, bolts_washers: 0.4,
            },
          },
        },
        {
          sheet: 'floor-garage',
          chance: { default: 0.05, ransacked: 0.08 },
          kinds: {
            default: { oil_drip: 3, oil_stain: 2, drain_grate: 1, grime: 2 },
            ransacked: { oil_drip: 2, oil_stain: 3, oil_stain_large: 1, drain_grate: 0.8, grime: 3, kitty_litter: 0.6 },
          },
          byZone: { transformer: { oil_drip: 0.4, oil_stain: 0.3, oil_stain_large: 0, drain_grate: 0, kitty_litter: 0, grime: 1 } },
        },
      ],
    },
    // The Quonset hut (`CONFIG.quonsetInteriors`): the shared military slab, or plywood sheets laid over packed
    // dirt; boots, dust and MRE wrappers in a supply hut; ransacked: brass, glass, blood.
    quonset: {
      seedSalt: 0x0A77,
      zones: { hut: { 'concrete-military': 0.8, 'packed-dirt': 0.2 } },
      skinZones: {
        triage: { hut: { 'concrete-military': 0.6, 'packed-dirt': 0.4 } },
        ransacked: { hut: { 'concrete-military': 0.6, 'packed-dirt': 0.4 } },
      },
      fallback: 'concrete-military',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      },
      rugs: {
        zones: { hut: 0.5 },
        sheets: { 'rug-plywood': 1 },
        width: { min: 2, max: 3 },
        height: { min: 2, max: 3 },
        variants: { default: [0.5, 0.16, 0.12, 0.1, 0.12], ransacked: [0.25, 0.2, 0.2, 0.17, 0.18] },
      },
      stamps: {
        sheet: 'triage-floor-decals',
        zones: { default: {}, triage: { hut: 0.8 }, ransacked: { hut: 0.2 } },
        kinds: { default: { chalk_zone: 1, chalk_zone_ns: 1 } },
      },
      decals: [
        {
          sheet: 'military-floor-decals',
          chance: { default: 0.05, ransacked: 0.14 },
          kinds: {
            default: { boot_prints: 3, scuff_marks: 2.5, dust: 3, grime: 1.5, mud: 1.5, mre_wrapper: 1.5, cigarette_butts: 1, paperwork: 0.6 },
            triage: { boot_prints: 3, mud: 2, blood: 2, blood_drag: 1, grime: 1.5, dust: 1, paperwork: 1, dog_tags: 0.6, mre_wrapper: 0.6 },
            ransacked: {
              boot_prints: 3, mud: 2, shell_casings: 2.5, glass: 1.5, blood: 1.5, blood_drag: 1, mre_wrapper: 2.5,
              paperwork: 1.5, grime: 1.5, dog_tags: 0.4,
            },
          },
        },
        {
          sheet: 'triage-floor-decals',
          chance: { default: 0.003, triage: 0.1, ransacked: 0.035 },
          kinds: {
            default: { bandage_wrappers: 2, pills: 1 },
            triage: {
              chalk_t1: 1.2, chalk_t2: 1.2, chalk_t3: 1, chalk_x: 0.8, chalk_arrow: 0.8, bloody_gauze: 2.5, bandage_wrappers: 2.5,
              syringe: 1.2, iv_bag: 1, aid_kit_lid: 0.6, iodine_stain: 1, blood_pool: 1.2, blood_spatter: 1.5, pills: 0.8, glove: 1.2, shears: 0.4,
            },
            ransacked: {
              chalk_x: 0.6, bloody_gauze: 1.5, bandage_wrappers: 2, syringe: 1, iv_bag: 0.6, aid_kit_lid: 0.8, blood_pool: 1.5,
              blood_spatter: 1.5, pills: 1.5, glove: 0.6,
            },
          },
        },
      ],
    },
    // The infirmary (`CONFIG.infirmaryInteriors`): THE shared medical tile — dirty white checkered olive in the
    // ward, grey in the exam room, white or bare slab in isolation; a blue wayfinding stripe down the ward, red
    // quarantine tape across the exam / isolation rooms and blood trails in the quarantine skin; swabs, clipboards,
    // drains, then the triage debris (gauze, syringes, pills, blood). Clinic and lab levels reuse the sheets.
    infirmary: {
      seedSalt: 0x1F14,
      zones: {
        ward: { 'medical-tile-olive': 0.7, 'medical-tile': 0.3 },
        exam: { 'medical-tile': 1 },
        isolation: { 'medical-tile': 0.7, 'concrete-military': 0.3 },
      },
      fallback: 'medical-tile-olive',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        quarantine: [0.32, 0.12, 0.16, 0.18, 0.22],
      },
      lines: [
        {
          sheet: 'medical-floor-decals',
          kind: 'direction_stripe_ew',
          wornKind: 'direction_stripe_ew_worn',
          axis: 'ew',
          center: true,
          zones: { default: { ward: 0.75 }, ransacked: { ward: 0.6 }, quarantine: { ward: 0.6 } },
          worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
        },
        {
          sheet: 'medical-floor-decals',
          kind: 'quarantine_tape_ew',
          axis: 'ew',
          center: true,
          zones: { default: {}, ransacked: { isolation: 0.2 }, quarantine: { exam: 0.5, isolation: 0.9 } },
        },
      ],
      stamps: {
        sheet: 'medical-floor-decals',
        zones: {
          default: { ward: 0.1 },
          ransacked: { ward: 0.4, isolation: 0.3 },
          quarantine: { ward: 0.5, exam: 0.3, isolation: 0.7 },
        },
        kinds: { default: { blood_trail: 1 } },
      },
      decals: [
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.035, ransacked: 0.07, quarantine: 0.08 },
          kinds: {
            default: { swabs_caps: 2, clipboard: 1.5, floor_drain: 0.5, bloody_footprints: 0.4, chemical_spill: 0.3 },
            ransacked: { swabs_caps: 2, clipboard: 2, bloody_footprints: 2.5, biohazard_bag: 1, chemical_spill: 0.6, floor_drain: 0.3 },
            quarantine: { biohazard_bag: 2.5, chemical_spill: 2, bloody_footprints: 2, swabs_caps: 1.5, clipboard: 1, floor_drain: 0.4 },
          },
          byZone: {
            exam: { floor_drain: 2, clipboard: 1.5 },
            isolation: { floor_drain: 3, chemical_spill: 2.5, bloody_footprints: 2, biohazard_bag: 1.5 },
          },
        },
        {
          sheet: 'triage-floor-decals',
          chance: { default: 0.03, ransacked: 0.07, quarantine: 0.06 },
          kinds: {
            default: { bandage_wrappers: 2, pills: 1, glove: 1, syringe: 0.6, iodine_stain: 0.6 },
            ransacked: {
              bloody_gauze: 2, bandage_wrappers: 2, pills: 2, blood_spatter: 1.5, blood_pool: 1, syringe: 1, aid_kit_lid: 0.6, glove: 0.8,
            },
            quarantine: {
              blood_pool: 2, blood_spatter: 2, bloody_gauze: 2, syringe: 1.2, glove: 1.5, iv_bag: 0.6, iodine_stain: 0.8, chalk_x: 0.4,
            },
          },
          byZone: { isolation: { blood_pool: 2.5, blood_spatter: 2.5, bloody_gauze: 1.5, bandage_wrappers: 0.5 } },
        },
      ],
    },
    // The medical clinic (`CONFIG.clinicInteriors`): THE shared white medical tile through the corridor, exam and
    // operating rooms, vinyl or sheet linoleum in the waiting room, bare slab in some pharmacy closets; the blue
    // wayfinding stripe down the corridor, quarantine tape across it, blood drags and the operating room's pool;
    // pharmacy stock, instruments, waiting-room litter, then the medical and triage debris.
    clinic: {
      seedSalt: 0xC71D,
      zones: {
        waiting: { 'vinyl-plain': 0.45, 'medical-tile': 0.35, linoleum: 0.2 },
        corridor: { 'medical-tile': 1 },
        exam: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
        exam2: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
        surgery: { 'medical-tile': 1 },
        pharmacy: { 'vinyl-plain': 0.5, 'medical-tile': 0.25, 'concrete-floor': 0.25 },
      },
      fallback: 'medical-tile',
      variants: {
        default: [0.48, 0.16, 0.14, 0.1, 0.12],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        quarantine: [0.32, 0.12, 0.16, 0.18, 0.22],
      },
      doormat: {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.8, ransacked: 0.6, quarantine: 0.6 },
        kinds: { default: { doormat_worn: 0.55, doormat: 0.45 } },
      },
      // The tape first, so the stripe stops at it.
      lines: [
        {
          sheet: 'medical-floor-decals',
          kind: 'quarantine_tape_ew',
          axis: 'ew',
          center: true,
          zones: { default: {}, ransacked: { pharmacy: 0.15 }, quarantine: { corridor: 0.7, surgery: 0.4, exam2: 0.3 } },
        },
        {
          sheet: 'medical-floor-decals',
          kind: 'direction_stripe',
          wornSheet: 'clinic-floor-decals',
          wornKind: 'direction_stripe_worn',
          center: true,
          zones: { default: { corridor: 0.85 }, ransacked: { corridor: 0.7 }, quarantine: { corridor: 0.75 } },
          worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
        },
        {
          sheet: 'medical-floor-decals',
          kind: 'direction_stripe_ew',
          wornKind: 'direction_stripe_ew_worn',
          axis: 'ew',
          center: true,
          zones: { default: { waiting: 0.3 }, ransacked: { waiting: 0.25 }, quarantine: { waiting: 0.25 } },
          worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
        },
      ],
      stamps: [
        {
          sheet: 'clinic-floor-decals',
          zones: { default: { surgery: 0.3 }, ransacked: { surgery: 0.55 }, quarantine: { surgery: 0.75 } },
          kinds: { default: { or_blood_pool: 1 } },
        },
        {
          sheet: 'clinic-floor-decals',
          zones: { default: {}, ransacked: { corridor: 0.35 }, quarantine: { corridor: 0.6 } },
          kinds: { default: { blood_trail_ns: 1 } },
        },
        {
          sheet: 'medical-floor-decals',
          zones: {
            default: { waiting: 0.08 },
            ransacked: { waiting: 0.3, exam: 0.15, exam2: 0.15 },
            quarantine: { waiting: 0.4, exam: 0.3, exam2: 0.3, surgery: 0.3 },
          },
          kinds: { default: { blood_trail: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'clinic-floor-decals',
          chance: { default: 0.04, ransacked: 0.08, quarantine: 0.06 },
          kinds: {
            default: {
              magazines: 1.5, coffee_spill: 0.8, prescription_slips: 1, wheelchair_tracks: 1, pill_bottles: 0.6, blister_packs: 0.6,
              surgical_mask: 0.8, suture_packets: 0.4, instrument_spill: 0.3, scrub_puddle: 0.3, vial_glass: 0.3,
            },
            ransacked: {
              pill_bottles: 2.5, blister_packs: 2, prescription_slips: 2, vial_glass: 1.5, magazines: 1.5, coffee_spill: 0.6,
              wheelchair_tracks: 0.6, surgical_mask: 0.8, instrument_spill: 1, suture_packets: 0.8, scrub_puddle: 0.4,
            },
            quarantine: {
              surgical_mask: 2.5, wheelchair_tracks: 1.5, instrument_spill: 1, scrub_puddle: 0.8, vial_glass: 1, suture_packets: 0.8,
              pill_bottles: 0.8, blister_packs: 0.6, prescription_slips: 0.8, magazines: 0.8, coffee_spill: 0.4,
            },
          },
          byZone: {
            waiting: { magazines: 2.5, coffee_spill: 2.5, wheelchair_tracks: 1.5, instrument_spill: 0, suture_packets: 0, scrub_puddle: 0, vial_glass: 0.2 },
            corridor: { wheelchair_tracks: 4, magazines: 0.2, coffee_spill: 0.5, scrub_puddle: 0 },
            exam: { magazines: 0.2, coffee_spill: 0.2, suture_packets: 2, prescription_slips: 1.5, scrub_puddle: 0 },
            exam2: { magazines: 0.2, coffee_spill: 0.2, suture_packets: 2, prescription_slips: 1.5, scrub_puddle: 0 },
            surgery: {
              instrument_spill: 5, suture_packets: 4, scrub_puddle: 5, surgical_mask: 2, vial_glass: 1.5,
              magazines: 0, coffee_spill: 0, prescription_slips: 0, pill_bottles: 0.2, blister_packs: 0.2, wheelchair_tracks: 0.3,
            },
            pharmacy: {
              pill_bottles: 6, blister_packs: 5, vial_glass: 3, prescription_slips: 2,
              magazines: 0, coffee_spill: 0, wheelchair_tracks: 0, instrument_spill: 0.2, scrub_puddle: 0, surgical_mask: 0.2,
            },
          },
        },
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.025, ransacked: 0.05, quarantine: 0.07 },
          kinds: {
            default: { swabs_caps: 2, clipboard: 1.5, floor_drain: 0.3, bloody_footprints: 0.3, chemical_spill: 0.2 },
            ransacked: { clipboard: 2, swabs_caps: 1.5, bloody_footprints: 2.5, biohazard_bag: 1, chemical_spill: 0.4, floor_drain: 0.2 },
            quarantine: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.2, swabs_caps: 1.5, clipboard: 1, floor_drain: 0.3 },
          },
          byZone: {
            waiting: { floor_drain: 0, swabs_caps: 0.3, chemical_spill: 0 },
            exam: { clipboard: 1.5, swabs_caps: 1.5 },
            exam2: { clipboard: 1.5, swabs_caps: 1.5 },
            surgery: { floor_drain: 6, biohazard_bag: 2, bloody_footprints: 2, clipboard: 0.5 },
            pharmacy: { floor_drain: 0, clipboard: 1.5, chemical_spill: 1.5, bloody_footprints: 0.5 },
          },
        },
        {
          sheet: 'triage-floor-decals',
          chance: { default: 0.025, ransacked: 0.06, quarantine: 0.06 },
          kinds: {
            default: { bandage_wrappers: 2, glove: 1, pills: 0.8, syringe: 0.6, iodine_stain: 0.6 },
            ransacked: {
              bandage_wrappers: 2, pills: 2, bloody_gauze: 1.5, blood_spatter: 1.2, syringe: 1, glove: 0.8, aid_kit_lid: 0.6, blood_pool: 0.6,
            },
            quarantine: {
              blood_pool: 2, blood_spatter: 2, bloody_gauze: 2, glove: 1.5, syringe: 1.2, iv_bag: 0.6, iodine_stain: 0.8, chalk_x: 0.4,
            },
          },
          byZone: {
            waiting: { iodine_stain: 0.3, iv_bag: 0.3, blood_pool: 0.6 },
            surgery: { bloody_gauze: 3, blood_pool: 2.5, blood_spatter: 2, iodine_stain: 2.5, glove: 2, pills: 0.2 },
            pharmacy: { pills: 4, syringe: 2, aid_kit_lid: 2, blood_pool: 0.3, blood_spatter: 0.5, bloody_gauze: 0.3 },
          },
        },
      ],
    },
    // The clinic's morgue (`CONFIG.morgueInteriors`, down the clinic's stairs): the shared `medical-tile` in the
    // autopsy room, the walk-in `cooler`'s frosted `freezer-floor`; floor drains, toe tags, formalin and dropped
    // sheets, frost in the cooler; the ransacked skin's tools and drag smears, the quarantine skin's tape and blood.
    morgue: {
      seedSalt: 0xF1D0,
      zones: { morgue: { 'medical-tile': 1 }, cooler: { 'freezer-floor': 1 } },
      fallback: 'medical-tile',
      variants: {
        default: [0.42, 0.16, 0.16, 0.12, 0.14],
        ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
        quarantine: [0.3, 0.12, 0.16, 0.18, 0.24],
      },
      lines: {
        sheet: 'medical-floor-decals',
        kind: 'quarantine_tape_ew',
        axis: 'ew',
        center: true,
        zones: { default: {}, quarantine: { morgue: 0.6 } },
      },
      stamps: [
        {
          sheet: 'clinic-floor-decals',
          zones: { default: { morgue: 0.1 }, ransacked: { morgue: 0.3 }, quarantine: { morgue: 0.5 } },
          kinds: { default: { or_blood_pool: 1 } },
        },
        {
          sheet: 'medical-floor-decals',
          zones: { default: {}, ransacked: { morgue: 0.35, cooler: 0.2 }, quarantine: { morgue: 0.4, cooler: 0.3 } },
          kinds: { default: { blood_trail: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'lower-level-floor-decals',
          chance: { default: 0.05, ransacked: 0.09, quarantine: 0.08 },
          kinds: {
            default: { toe_tag: 2, formalin_spill: 1.5, sheet_dropped: 1, drag_smear: 0.6, autopsy_tools: 0.5 },
            ransacked: { drag_smear: 2.5, autopsy_tools: 2, formalin_spill: 2, sheet_dropped: 2, toe_tag: 1.5 },
            quarantine: { sheet_dropped: 2.5, drag_smear: 2, toe_tag: 2, formalin_spill: 1, autopsy_tools: 1 },
          },
          byZone: { cooler: { toe_tag: 2, sheet_dropped: 1.5, autopsy_tools: 0.2, formalin_spill: 0.3 } },
        },
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.035, ransacked: 0.06, quarantine: 0.08 },
          kinds: {
            default: { floor_drain: 1.5, chemical_spill: 1, clipboard: 1, swabs_caps: 0.8, bloody_footprints: 0.3 },
            ransacked: { bloody_footprints: 2.5, clipboard: 1.5, chemical_spill: 1.2, floor_drain: 0.8, biohazard_bag: 1, swabs_caps: 1 },
            quarantine: { biohazard_bag: 3, bloody_footprints: 2, chemical_spill: 1.2, floor_drain: 0.8, swabs_caps: 1 },
          },
          byZone: { cooler: { floor_drain: 0, clipboard: 0.3, chemical_spill: 0.3 } },
        },
        {
          sheet: 'diner-floor-decals',
          chance: { default: 0.14, ransacked: 0.12, quarantine: 0.14 },
          kinds: {
            default: { frost_patch: 3, ice_puddle: 1.5, water_stain: 1 },
            ransacked: { frost_patch: 2, ice_puddle: 2, blood: 1, blood_drag: 1, water_stain: 1 },
            quarantine: { frost_patch: 2.5, ice_puddle: 1.5, blood: 1.5, blood_drag: 1 },
          },
          byZone: { morgue: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 } },
        },
        {
          sheet: 'clinic-floor-decals',
          chance: { default: 0.02, ransacked: 0.05, quarantine: 0.04 },
          kinds: {
            default: { instrument_spill: 1.5, suture_packets: 1, surgical_mask: 1, vial_glass: 0.8, scrub_puddle: 0.8 },
            ransacked: { instrument_spill: 2.5, vial_glass: 2, suture_packets: 1.5, surgical_mask: 1, scrub_puddle: 1 },
            quarantine: { surgical_mask: 2.5, instrument_spill: 1.5, vial_glass: 1, scrub_puddle: 1, suture_packets: 1 },
          },
          byZone: { cooler: { instrument_spill: 0, suture_packets: 0, surgical_mask: 0.5, vial_glass: 0.3, scrub_puddle: 0 } },
        },
      ],
    },
    // The ranger station (`CONFIG.rangerInteriors`): government-green office linoleum, plank bunk room and storage,
    // mud and pine needles tracked in off the trail.
    'ranger-station': {
      seedSalt: 0xF1A9,
      zones: {
        office: { 'linoleum-green': 0.8, 'rustic-plank': 0.2 },
        bunks: { 'rustic-plank': 1 },
        storage: { 'rustic-plank': 0.7, 'packed-dirt': 0.3 },
      },
      fallback: 'rustic-plank',
      variants: {
        default: [0.42, 0.2, 0.16, 0.12, 0.1],
        ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
      },
      rugs: {
        zones: { bunks: 0.35 },
        sheets: { 'rug-braided': 1 },
        width: { min: 2, max: 3 },
        height: { min: 2, max: 2 },
        variants: { default: [0.6, 0.1, 0.14, 0.06, 0.1], ransacked: [0.3, 0.28, 0.14, 0.14, 0.14] },
      },
      decals: {
        sheet: 'cabin-floor-decals',
        chance: { default: 0.07, ransacked: 0.16 },
        kinds: {
          default: { mud_prints: 3, pine_needles: 3, wood_chips: 1 },
          ransacked: { mud_prints: 3, pine_needles: 2, shell_casings: 2, wood_chips: 1 },
        },
        byZone: { office: { mud_prints: 1.5, wood_chips: 0 }, storage: { wood_chips: 3, pine_needles: 0.5 } },
      },
    },
    // The detached garage (`CONFIG.garageInteriors`): concrete slab, workshop strip + car bay. Its
    // `floor-garage` sheet (oil, tire marks, drain, painted stall lines) is generic — auto repair shop,
    // motor pool, warehouse and fire-station truck bays can reuse it.
    garage: {
      seedSalt: 0xF1A3,
      zones: { workshop: { 'concrete-floor': 1 }, bay: { 'concrete-floor': 1 } },
      fallback: 'concrete-floor',
      variants: { default: [0.45, 0.2, 0.15, 0.1, 0.1], ransacked: [0.3, 0.15, 0.15, 0.2, 0.2] },
      lines: {
        sheet: 'floor-garage',
        kind: 'paint_line',
        wornKind: 'paint_line_worn',
        stall: 3,
        zones: { default: { bay: 0.6 } },
        worn: { default: 0.35, ransacked: 0.6 },
      },
      stamps: {
        sheet: 'floor-garage',
        zones: { default: { bay: 0.55 }, ransacked: { bay: 0.75 } },
        kinds: { default: { oil_slick: 1 } },
      },
      decals: {
        sheet: 'floor-garage',
        chance: { default: 0.08, ransacked: 0.16 },
        kinds: {
          default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1, tire_marks: 1.5, grime: 2, sawdust: 1, bolts: 1, drain_grate: 0.3 },
          ransacked: {
            oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2, grime: 2.5,
            bolts: 2, paint_drips: 1.5, sawdust: 1, drain_grate: 0.3,
          },
        },
        byZone: {
          workshop: { sawdust: 4, bolts: 3, paint_drips: 2, tire_marks: 0, oil_stain_large: 0.3 },
          bay: { oil_stain: 1.5, oil_stain_large: 2, tire_marks: 2, kitty_litter: 1.5, sawdust: 0.3 },
        },
      },
    },
    // The auto repair shop (`CONFIG.autoShopInteriors`): the garage's concrete and `floor-garage` sheet —
    // painted bay outline, the covered service pit (`floor-garage-pit`, visual only) and an oil slick in
    // the bay, a cleaner parts room.
    'auto-shop': {
      seedSalt: 0xA571,
      zones: { bay: { 'concrete-floor': 1 }, parts: { 'concrete-floor': 1 } },
      fallback: 'concrete-floor',
      variants: { default: [0.4, 0.2, 0.15, 0.12, 0.13], ransacked: [0.28, 0.15, 0.15, 0.2, 0.22] },
      lines: {
        sheet: 'floor-garage',
        kind: 'paint_line',
        wornKind: 'paint_line_worn',
        stall: 4,
        zones: { default: { bay: 0.8 } },
        worn: { default: 0.4, ransacked: 0.6 },
      },
      stamps: [
        {
          sheet: 'floor-garage-pit',
          zones: { default: { bay: 0.75 } },
          kinds: { default: { service_pit: 3, service_pit_open: 1 }, ransacked: { service_pit: 1, service_pit_open: 3 } },
        },
        {
          sheet: 'floor-garage',
          zones: { default: { bay: 0.7 }, ransacked: { bay: 0.85 } },
          kinds: { default: { oil_slick: 1 } },
        },
      ],
      decals: {
        sheet: 'floor-garage',
        chance: { default: 0.1, ransacked: 0.18 },
        kinds: {
          default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1.5, tire_marks: 2, grime: 2, bolts: 1.5, drain_grate: 0.4, kitty_litter: 1 },
          ransacked: {
            oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2, grime: 2.5,
            bolts: 2.5, paint_drips: 1, drain_grate: 0.4,
          },
        },
        byZone: {
          bay: { oil_stain_large: 2, tire_marks: 2.5, kitty_litter: 1.5, drain_grate: 1.5 },
          parts: { bolts: 3, grime: 1.5, tire_marks: 0, oil_stain_large: 0.3, drain_grate: 0 },
        },
      },
    },
    // The motor pool garage (`CONFIG.motorPoolInteriors`): the military sealed slab and the garage's
    // concrete under a trench drain and painted bay lines, the auto shop's covered service pit and oil slicks, floor drains,
    // oil and tire marks; the military sheet's boots and brass over it.
    'motor-pool': {
      seedSalt: 0x3B02,
      zones: { bays: { 'concrete-military': 0.6, 'concrete-floor': 0.4 }, tools: { 'concrete-military': 0.7, 'concrete-floor': 0.3 } },
      fallback: 'concrete-military',
      variants: { default: [0.4, 0.2, 0.15, 0.12, 0.13], ransacked: [0.28, 0.15, 0.15, 0.2, 0.22] },
      lines: [
        {
          sheet: 'floor-garage-pit',
          kind: 'trench_drain_ew',
          wornKind: 'trench_drain_ew_clogged',
          axis: 'ew',
          center: true,
          zones: { default: { bays: 0.7 } },
          worn: { default: 0.3, ransacked: 0.6 },
        },
        {
          sheet: 'floor-garage',
          kind: 'paint_line',
          wornKind: 'paint_line_worn',
          stall: 4,
          zones: { default: { bays: 0.85 } },
          worn: { default: 0.45, ransacked: 0.65 },
        },
      ],
      stamps: [
        {
          sheet: 'floor-garage-pit',
          zones: { default: { bays: 0.5 } },
          kinds: { default: { service_pit: 3, service_pit_open: 1 }, ransacked: { service_pit: 1, service_pit_open: 3 } },
        },
        {
          sheet: 'floor-garage',
          zones: { default: { bays: 0.75 }, ransacked: { bays: 0.9 } },
          kinds: { default: { oil_slick: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'floor-garage',
          chance: { default: 0.1, ransacked: 0.16 },
          kinds: {
            default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1.5, tire_marks: 2.5, grime: 2, bolts: 1.5, drain_grate: 0.6, kitty_litter: 1 },
            ransacked: {
              oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2.5, grime: 2.5,
              bolts: 2.5, paint_drips: 1, drain_grate: 0.6,
            },
          },
          byZone: {
            bays: { oil_stain_large: 2, tire_marks: 2.5, kitty_litter: 1.5, drain_grate: 0.8 },
            tools: { bolts: 3, grime: 1.5, tire_marks: 0, oil_stain_large: 0.3, drain_grate: 0 },
          },
        },
        {
          sheet: 'military-floor-decals',
          chance: { default: 0.03, ransacked: 0.06 },
          kinds: {
            default: { boot_prints: 3, mud: 2, scuff_marks: 2, cigarette_butts: 1, dust: 1 },
            ransacked: { boot_prints: 3, mud: 2, shell_casings: 2, blood: 1, blood_drag: 0.6, mre_wrapper: 1, cigarette_butts: 1 },
          },
        },
      ],
    },
    // The fire station (`CONFIG.fireStationInteriors`): the truck bay's sealed slab under painted lane
    // lines and the motor pool's trench drain across the middle, oil and tire marks; the police station's
    // government-green linoleum in the bunk room, greasy quarry tile in the kitchen, crumbs and boot prints.
    'fire-station': {
      seedSalt: 0xF12F,
      zones: {
        bay: { 'concrete-military': 0.65, 'concrete-floor': 0.35 },
        bunks: { 'linoleum-green': 0.75, 'vinyl-plain': 0.25 },
        kitchen: { 'kitchen-tile-greasy': 0.55, linoleum: 0.25, 'linoleum-green': 0.2 },
      },
      fallback: 'concrete-military',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      lines: [
        {
          sheet: 'floor-garage-pit',
          kind: 'trench_drain_ew',
          wornKind: 'trench_drain_ew_clogged',
          axis: 'ew',
          center: true,
          zones: { default: { bay: 0.75 } },
          worn: { default: 0.3, ransacked: 0.6 },
        },
        {
          sheet: 'floor-garage',
          kind: 'paint_line',
          wornKind: 'paint_line_worn',
          stall: 4,
          zones: { default: { bay: 0.9 } },
          worn: { default: 0.4, ransacked: 0.6 },
        },
      ],
      stamps: {
        sheet: 'floor-garage',
        zones: { default: { bay: 0.5 }, ransacked: { bay: 0.7 } },
        kinds: { default: { oil_slick: 1 } },
      },
      decals: [
        {
          sheet: 'floor-garage',
          chance: { default: 0.08, ransacked: 0.12 },
          kinds: {
            default: { oil_drip: 3, oil_stain: 2, tire_marks: 2.5, grime: 2, drain_grate: 0.8, bolts: 0.5 },
            ransacked: { oil_drip: 2.5, oil_stain: 2.5, oil_stain_large: 1, tire_marks: 2.5, grime: 2.5, kitty_litter: 1, drain_grate: 0.8, bolts: 1 },
          },
          byZone: {
            bunks: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, tire_marks: 0, grime: 0, drain_grate: 0, bolts: 0, kitty_litter: 0 },
            kitchen: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, tire_marks: 0, grime: 0, drain_grate: 0, bolts: 0, kitty_litter: 0 },
          },
        },
        {
          sheet: 'floor-stains',
          chance: { default: 0.05, ransacked: 0.12 },
          kinds: {
            default: { boot_prints: 3, water_stain: 2, grime: 1.5, crumbs: 1, paper: 1 },
            ransacked: { boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1.5, paper: 1.5, soot: 1, crumbs: 1 },
          },
          byZone: {
            bay: { crumbs: 0, paper: 0.3, water_stain: 1.5, soot: 2 },
            bunks: { crumbs: 0.3, paper: 2 },
            kitchen: { crumbs: 4, water_stain: 1.5 },
          },
        },
      ],
    },
    // The house basement (`CONFIG.basementInteriors`): bare concrete (the stash nook half dirt) and the
    // `basement-floor-decals` sheet — drains, mildew, mineral bloom, mice; `flooded`: the 2x2 standing water,
    // silt, tide lines, soggy boxes; `creepy`: the church's blood circle, chalk, black candles, salt, gouges.
    basement: {
      seedSalt: 0xBA5F,
      zones: { utility: { 'concrete-floor': 1 }, storage: { 'concrete-floor': 1 }, stash: { 'concrete-floor': 0.6, 'packed-dirt': 0.4 } },
      fallback: 'concrete-floor',
      variants: { default: [0.4, 0.2, 0.15, 0.13, 0.12], flooded: [0.25, 0.15, 0.2, 0.2, 0.2], creepy: [0.3, 0.15, 0.18, 0.17, 0.2] },
      stamps: [
        {
          sheet: 'basement-floor-decals',
          zones: { default: { utility: 0.12 }, flooded: { utility: 0.85, storage: 0.6, stash: 0.3 } },
          kinds: { default: { standing_water: 1 } },
        },
        {
          sheet: 'church-floor-decals',
          zones: { default: {}, creepy: { storage: 0.5, stash: 0.7 } },
          kinds: { default: { blood_circle: 1 } },
        },
      ],
      decals: [
        {
          sheet: 'basement-floor-decals',
          chance: { default: 0.08, flooded: 0.16, creepy: 0.13 },
          kinds: {
            default: {
              floor_drain: 0.6, floor_drain_clogged: 0.2, efflorescence: 1.5, mildew: 1, rust_ring: 0.6, mouse_droppings: 1.5,
              smashed_jar: 0.5, tinsel: 0.4, wet_cardboard: 0.3, slab_crack: 2, tide_line: 0.2, flood_silt: 0.2,
            },
            flooded: {
              floor_drain: 0.3, floor_drain_clogged: 1, tide_line: 2.5, flood_silt: 3, efflorescence: 2, mildew: 2.5,
              rust_ring: 1, wet_cardboard: 1.5, mouse_droppings: 0.5, smashed_jar: 0.3, slab_crack: 1.5,
            },
            creepy: {
              floor_drain: 0.5, floor_drain_clogged: 0.3, chalk_sigil: 2, black_candles: 2.5, salt_ring: 1.2, scratch_marks: 2,
              mildew: 1.2, mouse_droppings: 1.5, smashed_jar: 0.5, slab_crack: 1.5, efflorescence: 0.6,
            },
          },
          byZone: {
            utility: { floor_drain: 3, floor_drain_clogged: 3, rust_ring: 3, smashed_jar: 0.3, tinsel: 0.2 },
            storage: { floor_drain: 0.2, floor_drain_clogged: 0.2, rust_ring: 0.2, smashed_jar: 2, tinsel: 2, wet_cardboard: 2 },
            stash: { floor_drain: 0, floor_drain_clogged: 0, rust_ring: 0, mouse_droppings: 2, chalk_sigil: 2, salt_ring: 2 },
          },
        },
        {
          sheet: 'utility-floor-decals',
          chance: { default: 0.03, flooded: 0.08, creepy: 0.03 },
          kinds: {
            default: { water_puddle: 1, drip_puddle: 1.5, rust_stain: 1, grit: 2 },
            flooded: { water_puddle: 3, drip_puddle: 2, rust_stain: 1.5, sludge_leak: 1, grit: 0.5 },
          },
          byZone: { stash: { water_puddle: 0.3, drip_puddle: 0.3 } },
        },
        {
          sheet: 'shop-floor-decals',
          chance: { default: 0.025, flooded: 0.02, creepy: 0.01 },
          kinds: { default: { lint_clumps: 1.5, detergent_spill: 1, dropped_socks: 0.6 } },
          byZone: { storage: { lint_clumps: 0, detergent_spill: 0, dropped_socks: 0 }, stash: { lint_clumps: 0, detergent_spill: 0, dropped_socks: 0 } },
        },
        {
          sheet: 'crypt-floor-decals',
          chance: { default: 0.02, flooded: 0.01, creepy: 0.06 },
          kinds: {
            default: { cobweb: 1, dust_drift: 1, rat_droppings: 0.5 },
            creepy: { cobweb: 1.5, cobweb_torn: 1, dust_footprints: 1, bones: 0.5, rat_droppings: 1 },
          },
        },
        {
          sheet: 'church-floor-decals',
          chance: { default: 0, creepy: 0.05 },
          kinds: { default: { blood: 1.5, blood_drag: 1, candle_wax: 1 } },
        },
      ],
    },
    // THE shared earthen set: storm / root cellars (one `floor` zone), later sheds and barns.
    cellar: {
      seedSalt: 0xCE11,
      zones: { floor: { 'packed-dirt': 0.8, 'concrete-floor': 0.2 } },
      fallback: 'packed-dirt',
      variants: { default: [0.45, 0.2, 0.15, 0.1, 0.1] },
      decals: {
        sheet: 'floor-litter',
        chance: { default: 0.1 },
        kinds: { default: { straw: 3, grit: 2, mud_puddle: 1.5, splinters: 1.5, wrappers: 1, batteries: 0.5 } },
      },
    },
    // The warehouse (`CONFIG.warehouseInteriors`): sealed concrete on the floor and the dock strip, a hazard
    // stripe along the roll-up doors' north row, yellow aisle lines across the floor, a hazard lane through
    // the dock; pallet ghosts where stock stood, forklift tracks, oil, shrink wrap, broken pallets, spilled
    // stock once ransacked; a tidy vinyl / linoleum office box.
    warehouse: {
      seedSalt: 0xA4E2,
      zones: {
        floor: { 'concrete-floor': 0.7, 'concrete-military': 0.3 },
        dock: { 'concrete-floor': 0.7, 'concrete-military': 0.3 },
        office: { 'vinyl-plain': 0.6, linoleum: 0.4 },
      },
      fallback: 'concrete-floor',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      doormat: {
        sheet: 'storefront-floor-decals', offsetY: 1,
        chance: { default: 0.5, ransacked: 0.3 },
        kinds: { default: { doormat_worn: 0.75, doormat: 0.25 } },
      },
      lines: [
        {
          sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
          zones: { default: { floor: 0.75 } },
          worn: { abandoned: 0.25, ransacked: 0.5 },
        },
        {
          sheet: 'warehouse-floor-decals', kind: 'aisle_line_ew', wornKind: 'aisle_line_ew_worn', axis: 'ew', stall: 4,
          zones: { default: { floor: 0.85 }, ransacked: { floor: 0.75 } },
          worn: { abandoned: 0.3, ransacked: 0.55 },
        },
        {
          sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', center: true,
          zones: { default: { dock: 0.5 } },
          worn: { abandoned: 0.3, ransacked: 0.55 },
        },
      ],
      stamps: [
        { sheet: 'warehouse-floor-decals', zones: { default: { floor: 0.6, dock: 0.7 } }, kinds: { default: { pallet_ghost: 1 } } },
        { sheet: 'warehouse-floor-decals', zones: { default: { floor: 0.35 } }, kinds: { default: { pallet_ghost: 1 } } },
        { sheet: 'floor-garage', zones: { default: { floor: 0.15, dock: 0.2 } }, kinds: { default: { oil_slick: 1 } } },
      ],
      decals: [
        {
          sheet: 'floor-garage',
          chance: { default: 0.05, ransacked: 0.08 },
          kinds: {
            default: { oil_stain: 2, oil_drip: 2, tire_marks: 3, grime: 2, sawdust: 1.5, drain_grate: 0.4 },
            ransacked: { oil_stain: 2, oil_drip: 2, tire_marks: 3, grime: 3, sawdust: 1.5, bolts: 1, drain_grate: 0.4 },
          },
          byZone: { office: { tire_marks: 0, oil_stain: 0.2, oil_drip: 0.2, drain_grate: 0, sawdust: 0.3 } },
        },
        {
          sheet: 'warehouse-floor-decals',
          chance: { default: 0.06, ransacked: 0.1 },
          kinds: {
            default: { pallet_shadow: 3, forklift_tracks: 3, shrink_wrap: 1.5, pallet_boards: 0.8 },
            ransacked: { pallet_shadow: 2, forklift_tracks: 2.5, shrink_wrap: 3, pallet_boards: 2.5 },
          },
          byZone: {
            dock: { pallet_shadow: 1.5, pallet_boards: 1.5 },
            office: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0.2, pallet_boards: 0 },
          },
        },
        {
          sheet: 'storefront-floor-decals',
          chance: { default: 0.025, ransacked: 0.07 },
          kinds: {
            default: { cardboard: 3, wrappers: 1, boot_prints: 1.5, receipts: 0.5 },
            ransacked: { cardboard: 4, wrappers: 2, boot_prints: 2, receipts: 1.5, bottle_glass: 0.8 },
          },
          byZone: { office: { cardboard: 0.3, receipts: 4, wrappers: 1.5 } },
        },
        {
          sheet: 'floor-litter',
          chance: { default: 0, ransacked: 0.04 },
          kinds: { default: { tin_cans: 4, splinters: 2, grit: 1 } },
          byZone: { office: { tin_cans: 0.3, splinters: 0 } },
        },
      ],
    },
    // The factory floor (`CONFIG.factoryInteriors`): sealed concrete (the outdoor `metal-grate` deck now and then)
    // on the machinery floor — a hazard stripe under the roll-up doors, yellow N-S walkway lines and a cross aisle,
    // machine footprints where machines stand or stood, a KEEP CLEAR box; cutting fluid, coolant, oil, swarf,
    // chain, offcuts and weld spatter; a tidy vinyl / linoleum control room and a tiled locker room with a drain.
    factory: {
      seedSalt: 0xFAC8,
      zones: {
        floor: { 'concrete-floor': 0.6, 'concrete-military': 0.3, 'metal-grate': 0.1 },
        control: { 'vinyl-plain': 0.6, linoleum: 0.4 },
        lockers: { 'medical-tile': 0.4, 'linoleum-green': 0.35, 'vinyl-checker': 0.25 },
      },
      fallback: 'concrete-floor',
      variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
      lines: [
        {
          sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
          zones: { default: { floor: 0.7 } },
          worn: { abandoned: 0.3, ransacked: 0.55 },
        },
        {
          sheet: 'warehouse-floor-decals', kind: 'aisle_line_ew', wornKind: 'aisle_line_ew_worn', axis: 'ew', center: true,
          zones: { default: { floor: 0.5 } },
          worn: { abandoned: 0.3, ransacked: 0.55 },
        },
        {
          sheet: 'factory-floor-decals', kind: 'walkway_line', wornKind: 'walkway_line_worn', stall: 6,
          zones: { default: { floor: 0.8 }, ransacked: { floor: 0.7 } },
          worn: { abandoned: 0.3, ransacked: 0.55 },
        },
      ],
      stamps: [
        { sheet: 'factory-floor-decals', zones: { default: { floor: 0.75 } }, kinds: { default: { machine_footprint: 1 } } },
        { sheet: 'factory-floor-decals', zones: { default: { floor: 0.45 }, ransacked: { floor: 0.6 } }, kinds: { default: { machine_footprint: 1 } } },
        { sheet: 'factory-floor-decals', zones: { default: { floor: 0.4 } }, kinds: { default: { keep_clear: 1 } } },
        { sheet: 'floor-garage', zones: { default: { floor: 0.25 }, ransacked: { floor: 0.35 } }, kinds: { default: { oil_slick: 1 } } },
      ],
      decals: [
        {
          sheet: 'factory-floor-decals',
          chance: { default: 0.045, ransacked: 0.08 },
          kinds: {
            default: { cutting_fluid: 2, metal_swarf: 3, chain_links: 0.6, scrap_offcuts: 1.5, weld_spatter: 1.2, bolt_plate: 0.8 },
            ransacked: { cutting_fluid: 2.5, metal_swarf: 3, chain_links: 1.2, scrap_offcuts: 3, weld_spatter: 1, bolt_plate: 1.5 },
          },
          byZone: {
            control: { cutting_fluid: 0, metal_swarf: 0, chain_links: 0, scrap_offcuts: 0, weld_spatter: 0, bolt_plate: 0 },
            lockers: { cutting_fluid: 0, metal_swarf: 0, chain_links: 0, scrap_offcuts: 0, weld_spatter: 0, bolt_plate: 0 },
          },
        },
        {
          sheet: 'utility-floor-decals',
          chance: { default: 0.03, ransacked: 0.05 },
          kinds: {
            default: { coolant_spill: 2, rust_stain: 1, water_puddle: 1, drip_puddle: 0.8, bolts_washers: 1.5, wrench: 0.5, grit: 2.5, scorch_mark: 0.3, cable_floor: 0.6 },
            ransacked: { coolant_spill: 2.5, rust_stain: 1, water_puddle: 1.2, drip_puddle: 0.8, bolts_washers: 2.5, wrench: 1, grit: 3, scorch_mark: 0.8, cable_floor: 0.6 },
          },
          byZone: {
            control: { coolant_spill: 0, rust_stain: 0, water_puddle: 0, drip_puddle: 0, bolts_washers: 0, wrench: 0, grit: 0.4, scorch_mark: 1, cable_floor: 1.5 },
            lockers: { coolant_spill: 0, rust_stain: 0.3, water_puddle: 3, drip_puddle: 2, bolts_washers: 0, wrench: 0, grit: 0.4, scorch_mark: 0, cable_floor: 0 },
          },
        },
        {
          sheet: 'floor-garage',
          chance: { default: 0.04, ransacked: 0.065 },
          kinds: {
            default: { oil_drip: 2.5, oil_stain: 2, grime: 2.5, bolts: 1, sawdust: 0.6, drain_grate: 0.4 },
            ransacked: { oil_drip: 2, oil_stain: 2.5, oil_stain_large: 1, grime: 3, bolts: 1.5, kitty_litter: 0.6, drain_grate: 0.4 },
          },
          byZone: {
            control: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, bolts: 0, sawdust: 0, kitty_litter: 0, drain_grate: 0, grime: 0 },
            lockers: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, bolts: 0, sawdust: 0, kitty_litter: 0, drain_grate: 0, grime: 0 },
          },
        },
        {
          sheet: 'medical-floor-decals',
          chance: { default: 0.03 },
          kinds: { default: { floor_drain: 1 } },
          byZone: { floor: { floor_drain: 0 }, control: { floor_drain: 0 } },
        },
        {
          sheet: 'storefront-floor-decals',
          chance: { default: 0.02, ransacked: 0.05 },
          kinds: {
            default: { boot_prints: 2, receipts: 1, scuff_marks: 1.5, water_stain: 1 },
            ransacked: { boot_prints: 2.5, receipts: 2.5, scuff_marks: 1.5, water_stain: 1, wrappers: 1.5, bottle_glass: 0.8 },
          },
          byZone: {
            floor: { receipts: 0.2, water_stain: 0, wrappers: 0.5, bottle_glass: 0.5 },
            control: { receipts: 3, water_stain: 0.3 },
            lockers: { receipts: 0.2, water_stain: 2 },
          },
        },
      ],
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // BOSSES — authored placements, keyed by chunk index (0-based; chunk 0 is `001_overworld`).
  //
  // A boss is hand-assigned, not rolled: at most one per map, on a chosen tile, and it must
  // live HERE rather than in the map JSON, because the generator deletes and rewrites every
  // generated map file. Editing a placement into a generated file loses it on the
  // next run — this config is the only durable home for one.
  //
  // `type` is an `EnemyType` whose definition carries a `boss` block (see EnemyTypes.ts).
  // `offsetX` / `offsetY` are tiles from the map's own spawn point, so a boss sits a fixed
  // distance from where the player arrives however the terrain scattered this seed. The
  // generator searches outward from that tile for a valid one, and warns if it finds none.
  // ───────────────────────────────────────────────────────────────────────────
  bosses: {
    // TODO-DEV-TESTING: the Brute is pinned to the starting chunk so the fight is reachable
    // without crossing the map. Move or remove this once boss rooms are placed properly.
    0: { type: 'brute', offsetX: 8, offsetY: -6 },
  },

  // Optional cutscenes keyed by overworld map index. The scene plays once when that map is
  // entered, before its location card appears.
  cutscenes: {
    0: 'intro',
  },

  // Rings (in tiles) searched outward from a boss's requested tile for a valid placement.
  bossPlacementSearchRadius: 12,

  // BUNKERS — authored underground rooms, keyed by chunk index like `bosses`, entered through a hatch
  // on open ground (`placeBunker`, the `bunkerHatchType` interactable: opened by hand, then stepped onto). `offsetX` / `offsetY`
  // are tiles from the chunk's spawn, searched outward like a boss's. The room is fixed: `width` x
  // `height` including its ring, `northDepth` 1 for a 2-high north wall, no pier layout, no room
  // deeper in, in `material`. `lore` pins decor on the north run by column — `{ decor, x }`, a decor
  // kind from tools/interior-wall-generator's `DECOR`, kept off the exit door's column and the two
  // beside it.
  //
  // A chunk may list several (an array); each is placed in turn, keeping off the hatches before it.
  //
  // Chunk 0's is the player's own, from the intro: the "Day 20" calendar on the wall.
  bunkerHatchType: 'bunker_hatch',
  bunkers: {
    0: {
      name: 'The Bunker', offsetX: -4, offsetY: 3, material: 'concrete',
      width: 9, height: 9, northDepth: 1,
      lore: [{ decor: 'calendar', x: 6 }],
      // The way back out: the ladder up to the hatch, at the end of the door slot.
      exitType: 'bunker_ladder',
      // The intro's furniture, `{ sheet, object, x, y }` by top-left cell (tools/object-tile-generator
      // sheets/bunker-props): the desk under the calendar, the bag along the east wall, the tool shelf
      // in the south-west corner. The exit slot is column 2.
      furniture: [
        { sheet: 'bunker-props', object: 'desk-bean-can-horizontal', x: 5, y: 2 },
        { sheet: 'bunker-props', object: 'sleeping-bag-vertical', x: 7, y: 4 },
        { sheet: 'bunker-props', object: 'tool-rack-horizontal', x: 1, y: 7 },
      ],
    },
    // The hidden veteran bunkers (plot: a suburb full of veterans with hidden bunkers), from
    // `bunkerTemplates`. Residential South (7) has two, Pinewood Trail (3) one.
    // Pinewood Trail also hides a survivor's dug cache off the trail (`survivor-cache`, a dirt ladder hole).
    3: [
      { template: 'veteran-dead', name: 'Hidden Bunker', offsetX: 14, offsetY: -10 },
      { template: 'survivor-cache', name: 'Dug Cache', offsetX: -18, offsetY: 6 },
    ],
    7: [
      { template: 'veteran-pristine', name: 'Hidden Bunker', offsetX: -16, offsetY: 12 },
      { template: 'veteran-raided', name: 'Hidden Bunker', offsetX: 18, offsetY: 14 },
    ],
    // Outskirts East's farm fields: the root cellar.
    1: [{ template: 'root-cellar', name: 'Root Cellar', offsetX: -12, offsetY: 10 }],
    // Southern Fields' farm: the storm cellar.
    // Southern Fields' farm: the storm cellar; out in the swamp grass, a survivor's dug cache.
    6: [
      { template: 'storm-cellar', name: 'Storm Cellar', offsetX: 10, offsetY: 8 },
      { template: 'survivor-cache', name: 'Dug Cache', offsetX: -16, offsetY: -12 },
    ],
    // The sewers (`bunkerTemplates.sewers`): ONE level under downtown, a street manhole into it in Industrial
    // Zone (its owner, the lowest chunk), Factory Grounds and Warehouse District — each a way in and out, so
    // the tunnels join them. Another hatch joins it with `template: 'sewers'` (or `shared: 'sewers'` + `network`).
    2: [{ template: 'sewers', name: 'Sewers', offsetX: 12, offsetY: 6 }],
    5: [{ template: 'sewers', name: 'Sewers', offsetX: -10, offsetY: 10 }],
    8: [{ template: 'sewers', name: 'Sewers', offsetX: -12, offsetY: 8 }],
    // Town Center: an open utility shaft (a grate ladder hole) on a concrete pad or the pavement, into the same
    // sewers. One hatch per chunk into a shared level: its way back up lands at the chunk's first hatch on it.
    4: [{ template: 'sewers', hatchType: 'ladder_hole_grate', name: 'Sewers', offsetX: 10, offsetY: -8,
      ground: [Material.CONCRETE_FLOOR, Material.METAL_GRATE, Material.SIDEWALK, Material.PAVED_ROAD] }],
  },
  // How far `placeBunker` looks from the requested tile for a hatch on its template's `ground`.
  bunkerGroundSearchRadius: 30,

  // Reusable bunker rooms: a `bunkers` entry naming one with `template` takes its keys, its own on
  // top. The veteran bunkers are the smallest an authored room may be (8 x 8 with its ring, a 1-high
  // north wall, the exit slot at column 2), one per variant: a pristine prepper stash, a long-dead
  // occupant, and one already emptied and raided. `containers` / `containerTypes` tune its room containers
  // as an area type's `containers` and a room's `containerTypes` do (the loot tier).
  bunkerTemplates: {
    'veteran-pristine': {
      material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
      lore: [{ decor: 'checklist', x: 4 }, { decor: 'wall_map', x: 6 }],
      // The jackpot: the gun wall and a stocked shelf along the north wall, a made cot, the radio.
      furniture: [
        { sheet: 'bunker-props', object: 'gun-wall', x: 3, y: 1 },
        { sheet: 'bunker-props', object: 'prepper-shelf-stocked', x: 5, y: 1 },
        { sheet: 'bunker-props', object: 'cot-vertical', x: 1, y: 4 },
        { sheet: 'bunker-props', object: 'ham-radio-desk-horizontal', x: 5, y: 6 },
      ],
      // Loot tier: ammo and supply crate stacks crowd out the usual room containers.
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.AMMO_CRATE_STACK]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 1.2 } },
    },
    'veteran-dead': {
      material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
      lore: [{ decor: 'tally_marks', x: 4 }, { decor: 'last_words', x: 6 }],
      // The occupant on his cot by the east wall, the radio under his last words, a shelf run dry.
      furniture: [
        { sheet: 'bunker-props', object: 'prepper-shelf-sparse', x: 3, y: 1 },
        { sheet: 'bunker-props', object: 'ham-radio-desk-horizontal', x: 5, y: 1 },
        { sheet: 'bunker-props', object: 'cot-skeleton-vertical', x: 6, y: 3 },
      ],
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.SUPPLY_CRATE_STACK]: 0.6 } },
    },
    'veteran-raided': {
      material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
      lore: [{ decor: 'bare_outline', x: 4 }, { decor: 'empty_brackets', x: 6 }],
      // Picked clean: a stripped shelf, one pulled over, the cot slashed, its owner in the corner.
      furniture: [
        { sheet: 'bunker-props', object: 'prepper-shelf-empty', x: 3, y: 1 },
        { sheet: 'bunker-props', object: 'skeleton-slumped', x: 6, y: 1 },
        { sheet: 'bunker-props', object: 'cot-bare-vertical', x: 1, y: 4 },
        { sheet: 'bunker-props', object: 'prepper-shelf-toppled-horizontal', x: 4, y: 5 },
      ],
      // Fewer containers, mostly picked-over cardboard.
      containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 2 } },
    },
    // A farm's storm cellar (tornado country): the same bones, hatch-entered. `hatchType` overrides
    // `bunkerHatchType`; `floorSet` lays its floor from `CONFIG.floorSets` as one `floor` zone.
    'storm-cellar': {
      material: 'shored-earth', width: 8, height: 8, northDepth: 0, exitType: 'cellar_ladder',
      hatchType: 'cellar_hatch', floorSet: 'cellar',
      lore: [{ decor: 'emergency_poster', x: 4 }, { decor: 'shelter_sign', x: 6 }],
      // Sitting out the storm (sheets/cellar-props): benches along the north and both side walls, the
      // lantern between them, the water and the kits by the walls, the radio in the corner; the
      // south-west corner is left for the supplies.
      furniture: [
        { sheet: 'cellar-props', object: 'emergency-kit', x: 1, y: 1 },
        { sheet: 'cellar-props', object: 'bench-horizontal', x: 3, y: 1 },
        { sheet: 'cellar-props', object: 'water-jug-crate-horizontal', x: 5, y: 1 },
        { sheet: 'cellar-props', object: 'bench-vertical', x: 1, y: 3 },
        { sheet: 'cellar-props', object: 'bench-vertical', x: 6, y: 3 },
        { sheet: 'cellar-props', object: 'battery-lantern', x: 3, y: 4 },
        { sheet: 'cellar-props', object: 'water-jugs', x: 6, y: 5 },
        { sheet: 'cellar-props', object: 'emergency-kit-stack-horizontal', x: 4, y: 6 },
        { sheet: 'cellar-props', object: 'weather-radio-crate', x: 6, y: 6 },
      ],
      // Loot tier: a few supply boxes, mostly cardboard.
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.5 } },
    },
    // The sewers under downtown (`CONFIG.bunkers` 2 / 5 / 8): a street manhole (sheets/manholes) on the road or
    // sidewalk straight into the `networks.sewers` tunnels, the bunker's steel ladder back up. `shared` joins
    // every chunk's manhole into one level (`joinSharedLevels`), each chunk's ladder a way out to it.
    sewers: {
      network: 'sewers', shared: 'sewers', material: 'sewer-brick', exitType: 'bunker_ladder', hatchType: 'manhole',
      ground: [Material.PAVED_ROAD, Material.SIDEWALK], difficulty: 'hostile',
    },
    // The sewers' drain valve room (`networks.sewers.rooms`), behind a metal door off a tunnel: sewer brick,
    // the city's drain valves and gauges on the north wall, a wrecked sump pump.
    'storm-drain': {
      material: 'sewer-brick', width: 8, height: 8, northDepth: 0, exitType: 'metal_door',
      lore: [{ decor: 'pipe', x: 5 }],
      furniture: [
        { sheet: 'utility-props', object: 'gauge-panel', x: 4, y: 1 },
        { sheet: 'utility-props', object: 'valve-station', x: 6, y: 1 },
        { sheet: 'utility-props', object: 'pump-machinery-wrecked', x: 5, y: 5 },
        { sheet: 'utility-props', object: 'spare-parts-crate-rifled', x: 1, y: 6 },
      ],
      // Loot tier: a few metal boxes and toolboxes left by the city crews.
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0 } },
    },
    // MULTI-LEVEL levels reached from house kinds (`levels` `template`); each leaves by its link's way back.
    // The church bell tower's platform (`churchInteriors.levels`): a tiny plank deck in the stone belfry,
    // louvred openings in its north wall, the bell hung in its frame in the middle, a coil of bell rope;
    // the ladder hole back down lands on a free floor cell.
    'bell-platform': {
      material: 'stone', width: 7, height: 7, minWidth: 7, northDepth: 0, exitType: 'ladder_hole', floorSet: 'belfry',
      lore: [{ decor: 'belfry_louver', x: 2 }, { decor: 'belfry_louver_broken', x: 4 }],
      furniture: [
        { sheet: 'church-props', object: 'church-bell', x: 2, y: 2 },
        { sheet: 'church-props', object: 'bell-rope-coil', x: 5, y: 1 },
      ],
      containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0.5, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0 } },
    },
    // The auto shop's service pit (`autoShopInteriors.levels`): a one-wide concrete trench (`minHeight` 3),
    // the steel ladder back up in its north wall, the trouble light, tool strip and oil streaks along it,
    // a drain pan and a work lamp at its ends. A toolbox at most.
    'service-pit': {
      material: 'concrete', width: 8, height: 3, minHeight: 3, northDepth: 0, exitType: 'ladder_up', floorSet: 'service-pit',
      lore: [{ decor: 'pit_lamp', x: 4 }, { decor: 'pit_tool_tray', x: 5 }, { decor: 'oil_streaks', x: 6 }],
      furniture: [
        { sheet: 'level-props', object: 'drain-pan', x: 1, y: 1 },
        { sheet: 'level-props', object: 'trouble-light', x: 6, y: 1 },
      ],
      containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0 } },
    },
    // The concrete ruin's rubble basement (`ruinInteriors.levels`): shelled concrete, the heap of the
    // collapsed floor under the hole it fell through, a fallen slab, dusty wreckage; the ladder back up.
    'rubble-basement': {
      material: 'concrete-shelled', width: 9, height: 8, northDepth: 0, exitType: 'ladder_up', floorSet: 'ruin-basement',
      lore: [{ decor: 'pipe_snapped', x: 4 }, { decor: 'wall_breach_rubble', x: 6 }],
      furniture: [
        { sheet: 'level-props', object: 'collapse-debris-cone', x: 4, y: 3 },
        { sheet: 'level-props', object: 'collapse-debris-cone-small', x: 2, y: 5 },
        { sheet: 'ruin-props', object: 'rubble-pile-small', x: 7, y: 1 },
        { sheet: 'ruin-props', object: 'concrete-slab-fallen-horizontal', x: 5, y: 6 },
        { sheet: 'ruin-props', object: 'chair-dusty', x: 1, y: 3 },
      ],
      containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0.5,
          [ContainerType.AMMO_CRATE_STACK]: 0.15, [ContainerType.WOODEN_BARREL]: 0,
        },
      },
    },
    // A farm's root cellar (also the cabin cellar): the storm cellar's bones and hatch, lined with food stores.
    'root-cellar': {
      material: 'shored-earth', width: 8, height: 8, northDepth: 0, exitType: 'cellar_ladder',
      hatchType: 'cellar_hatch', floorSet: 'cellar',
      lore: [{ decor: 'root_tendrils', x: 4 }, { decor: 'root_tendrils_hanging', x: 6 }],
      // The food stash (sheets/cellar-props): preserve-jar shelves along the north and both side walls,
      // a potato crate by the ladder, the cider barrel in the north-east corner, the herb rack standing
      // free in the middle; the south wall is left for the containers.
      furniture: [
        { sheet: 'cellar-props', object: 'potato-crate', x: 1, y: 1 },
        { sheet: 'cellar-props', object: 'preserve-shelf-full', x: 3, y: 1 },
        { sheet: 'cellar-props', object: 'cider-barrel-crock-horizontal', x: 5, y: 1 },
        { sheet: 'cellar-props', object: 'preserve-shelf-vertical', x: 1, y: 3 },
        { sheet: 'cellar-props', object: 'herb-drying-rack-horizontal', x: 3, y: 3 },
        { sheet: 'cellar-props', object: 'preserve-shelf-vertical', x: 6, y: 3 },
      ],
      // Loot tier: farm food stores, cardboard and wooden crates, no metal.
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_CRATE]: 0, [ContainerType.METAL_BARREL]: 0 } },
    },
    // A survivor's hidden cache (`CONFIG.bunkers` 3 / 6): a dirt ladder hole in the woods or the swamp grass down
    // into a 5 x 5 dug pit, shored earth, the ladder back up. Someone holed up here: scrawled notes and tally
    // marks on the lagging, a sleeping bag and the lantern by it, water and a kit in the corners.
    'survivor-cache': {
      material: 'shored-earth', width: 7, height: 7, minWidth: 7, northDepth: 0, exitType: 'ladder_up',
      hatchType: 'ladder_hole_dirt', floorSet: 'cellar',
      lore: [{ decor: 'scrawled_notes', x: 3 }, { decor: 'tally_marks', x: 5 }],
      furniture: [
        { sheet: 'cellar-props', object: 'emergency-kit', x: 5, y: 1 },
        { sheet: 'cellar-props', object: 'battery-lantern', x: 4, y: 3 },
        { sheet: 'bunker-props', object: 'sleeping-bag-vertical', x: 5, y: 3 },
        { sheet: 'cellar-props', object: 'water-jugs', x: 1, y: 5 },
      ],
      // Loot tier: a scavenger's stash, supply crates and cardboard, no metal.
      containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.SUPPLY_CRATE_STACK]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_CRATE]: 0, [ContainerType.METAL_BARREL]: 0 } },
    },
  },

  // COMPLEX-network interiors (lib/networks.mjs `generateNetworkRoom`): tunnels, junctions, chambers and
  // alcoves carved out of rock and walled with the shared interior pieces (mass caps, two-cell faces,
  // piers where rock is one cell wide, `void_fill` beyond `rockDepth`), so any `material` draws them.
  // Reached as a `levels` / `exits` entry's `network`, or a `bunkers` entry's `network` (hatch straight in).
  // `grid` node slots `spacing` apart; `nodes` how many the graph grows to by `pieces` weights (`straight`,
  // `corner`, `tee`, `cross`, `end`); `loops` the chance a neighbouring pair is linked anyway; `corridorWidth`
  // 1-3; `chambers` (junction nodes: `chance`, `size`); `alcoves` (dead-end stubs per tunnel: `chance`,
  // `depth`, `width`); `channel` (3-wide tunnels: the middle strip is zone `channel`, `chance` per tunnel).
  // Zones `tunnel` / `junction` / `alcove` / `channel` feed `floorSet`, `furnitureSet`, `containerZones`.
  // `exitType` the way back when the parent does not say; `entrance.zone` where it goes; `rooms` (`kind` |
  // `template` | `network`, `chance`, `zone`, `door`) nested rooms behind doors in a tunnel's north wall;
  // `exits` (or `levels`, the same) `levels`-shaped links deeper; `decor` ({ chance, kinds }) on the face start row; `lore` pins.
  // `entrance.chamber` ({ size, zone }) carves the start node as a chamber of its own zone; `wayfinding` ({ sheet,
  // prefix, colors, chance, worn }) a painted line per wing down the tunnels' middle; `doorTrim` a face-start decor on
  // both jambs of every slot; `strips` ({ chance, minRun, kinds per skin }) one decor along whole face-start runs; a
  // room's / wall exit's `sign` a decor two cells beside its slot (all `networks['bunker-l1']`).
  networks: {
    seedSalt: 0x4E7A0,
    // The sewers under downtown (`bunkerTemplates.sewers`, a manhole straight in from each of its chunks): sewer-brick
    // tunnels, 3 wide, a sludge channel down the middle of every one (swamp water standing in for sludge: liquid, so
    // walked round, never through) between metal-grate ledges, crossing at concrete junctions and chambers; dead-end
    // alcoves of crew stores and junk; a pump-house maintenance room and the drain valve room behind metal doors.
    // `bunker_ladder` slots in the tunnel walls lead up to each manhole, spread across the network.
    sewers: {
      material: 'sewer-brick',
      grid: { cols: 5, rows: 4 },
      spacing: 10,
      nodes: { min: 11, max: 15 },
      pieces: { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 },
      loops: 0.2,
      corridorWidth: 3,
      chambers: { chance: 0.7, size: { min: 5, max: 7 } },
      alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
      channel: { chance: 1 },
      exitType: 'bunker_ladder',
      floorSet: 'sewers',
      furnitureSet: 'sewers',
      skins: { abandoned: 0.6, ransacked: 0.4 },
      decor: { chance: 0.14, kinds: { pipe: 3, stain: 3, crack: 2, poster: 0.3, blood_symbol: 0.3, wall_map: 0.2 } },
      rooms: [
        { kind: 'pump-house', chance: 0.7, name: 'Maintenance Room', door: 'metal_door' },
        { template: 'storm-drain', chance: 0.6, name: 'Drain Valve Room', door: 'metal_door' },
      ],
      containers: { [ContainerSite.INTERIOR_WALL]: 1.3 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BARREL]: 0.6, [ContainerType.WOODEN_CRATE]: 0.4,
          [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
        },
      },
      containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
    },
    // The power plant's pipe galleries (`powerPlantInteriors.levels`, steel stairs down from the turbine hall),
    // heading toward the boss lair: riveted bunker steel / concrete tunnels, 3 wide, an open channel of
    // radioactive sludge down the middle of every one between grate ledges, crossing at junctions and chambers.
    // `exits` is left empty for the future Sludge pipeline galleries link.
    'power-plant-galleries': {
      material: { 'bunker-steel': 0.6, 'bunker-concrete': 0.4 },
      grid: { cols: 5, rows: 3 },
      spacing: 10,
      nodes: { min: 8, max: 12 },
      pieces: { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 },
      loops: 0.15,
      corridorWidth: 3,
      chambers: { chance: 0.6, size: { min: 5, max: 7 } },
      alcoves: { chance: 0.35, depth: { min: 2, max: 3 }, width: 2 },
      channel: { chance: 1 },
      floorSet: 'power-plant-galleries',
      furnitureSet: 'power-plant-galleries',
      skins: { abandoned: 0.6, ransacked: 0.4 },
      // Sludge seeping through the tunnel walls' seams and CAUTION RADIATION trefoils (one always pinned).
      decor: { chance: 0.16, kinds: { pipe: 3, stain: 3, crack: 2, sludge_seep: 2.5, radiation_sign: 0.6 } },
      lore: [{ decor: 'radiation_sign', on: ['mass'] }],
      exits: [],
      containers: { [ContainerSite.INTERIOR_WALL]: 1 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BARREL]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
        },
      },
      containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
    },
    // Level 1 — Military bunker wing (Military bunker / underground lab): through the blast-door vestibule's jammed far
    // door (`vestibuleInteriors.levels`, a `doorway` threshold both ways). A corridor spine 3 wide in THE shared bunker
    // set, the guard post as the entry chamber (`entrance.chamber`, zone `guard`), junction chambers and dead-end
    // alcoves; painted wayfinding lines one colour per wing (`wayfinding`); bulkhead frames on every door slot
    // (`doorTrim`), the emergency-lighting strip along the corridor walls (`strips`: red on battery when dark, lit when
    // restored, smashed when overrun) and a wing sign beside each room's door. Rooms behind metal doors: the dorms
    // (barracks), the armory, the mess and the generator room (pump house: its broken generator is the `generator`
    // interactable). Skins dark / overrun / restored. `levels` (empty): Level 2 appends its stairs down to `lab-l2`.
    'bunker-l1': {
      material: { 'bunker-steel': 0.55, 'bunker-concrete': 0.45 },
      grid: { cols: 4, rows: 3 },
      spacing: 10,
      nodes: { min: 7, max: 10 },
      pieces: { straight: 3, corner: 2, tee: 2, cross: 0.6, end: 1 },
      loops: 0.15,
      corridorWidth: 3,
      chambers: { chance: 0.55, size: { min: 5, max: 7 } },
      alcoves: { chance: 0.3, depth: { min: 2, max: 3 }, width: 2 },
      exitType: 'doorway',
      entrance: { zone: 'guard', chamber: { size: { min: 6, max: 7 }, zone: 'guard' }, sign: 'wing_sign_guard' },
      floorSet: 'bunker-l1',
      furnitureSet: 'bunker-l1',
      skins: { dark: 0.55, overrun: 0.3, restored: 0.15 },
      wayfinding: {
        sheet: 'bunker-wayfinding', prefix: 'wayline', colors: ['red', 'blue', 'yellow', 'green'],
        chance: { default: 0.95, overrun: 0.85 }, worn: { default: 0.2, overrun: 0.5, restored: 0.1 },
      },
      doorTrim: 'bulkhead_frame',
      strips: {
        chance: 0.8, minRun: 3,
        kinds: {
          dark: { emergency_strip_red: 0.85, emergency_strip_dead: 0.15 },
          overrun: { emergency_strip_dead: 0.55, emergency_strip_red: 0.45 },
          restored: { emergency_strip: 0.9, emergency_strip_dead: 0.1 },
        },
      },
      decor: { chance: 0.12, kinds: { stain: 3, crack: 1.5, poster: 0.4, wall_map: 0.3, calendar: 0.2, level_stencil: 0.6 } },
      rooms: [
        { kind: 'barracks', chance: 1, name: 'Dormitory', door: 'metal_door', windowless: true, sign: 'wing_sign_dorms' },
        { kind: 'armory', chance: 0.85, name: 'Armory', door: 'metal_door', sign: 'wing_sign_armory' },
        { kind: 'mess-hall', chance: 0.8, name: 'Mess', door: 'metal_door', windowless: true, sign: 'wing_sign_mess' },
        { kind: 'pump-house', chance: 1, name: 'Generator Room', door: 'metal_door', windowless: true, sign: 'wing_sign_power' },
      ],
      levels: [{ link: 'bunker-stairs-down', network: 'lab-l2', name: 'Level 2 — Research Offices' }],
      containers: { [ContainerSite.INTERIOR_WALL]: 0.9 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.5,
          [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0.2, [ContainerType.TOOLBOX]: 0.3,
        },
      },
      containerZones: { alcove: 3, junction: 1.3, guard: 0.6, tunnel: 0.3 },
    },
    // Level 2 — Research offices (Military bunker / underground lab): reached by Level 1's (`bunker-l1`) steel stairs
    // down. Office corridors 2 wide in the shared bunker concrete, junction lobbies, dead-end filing / coffee nooks;
    // the rooms off them behind metal doors — the records room (research-paper jackpot), the computer room, the
    // meeting room with the zombie-design posters, and offices. `levels` (empty): the Level 3 agent links `lab-l3` here.
    'lab-l2': {
      material: 'bunker-concrete',
      grid: { cols: 4, rows: 3 },
      spacing: 10,
      nodes: { min: 7, max: 10 },
      pieces: { straight: 3, corner: 2, tee: 2, cross: 0.5, end: 0.8 },
      loops: 0.25,
      corridorWidth: 2,
      chambers: { chance: 0.5, size: { min: 4, max: 6 } },
      alcoves: { chance: 0.3, depth: { min: 2, max: 2 }, width: 2 },
      exitType: 'stairs_up',
      entrance: { zone: 'tunnel' },
      floorSet: 'lab-l2',
      furnitureSet: 'lab-l2',
      skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
      // The B2 RESEARCH wayfinding plate rolls along the corridors' mass faces (`wing_sign`).
      decor: { chance: 0.2, kinds: { vent: 2, pipe: 2, stain: 2, crack: 1.5, poster: 0.4, wall_map: 0.3, calendar: 0.3, wing_sign: 3 } },
      rooms: [
        { kind: 'lab-records', chance: 1, name: 'Records Room', door: 'metal_door' },
        { kind: 'lab-meeting', chance: 1, name: 'Meeting Room', door: 'metal_door' },
        { kind: 'lab-servers', chance: 1, name: 'Computer Room', door: 'metal_door' },
        { kind: 'lab-office', chance: 1, name: 'Offices', door: 'metal_door' },
        { kind: 'lab-office', chance: 0.5, name: 'Offices', door: 'metal_door' },
      ],
      levels: [{ link: 'bunker-stairs-down', network: 'lab-l3', zone: 'junction', name: 'Level 3 — Experiment Labs' }],
      containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_TALL_CABINET]: 0.3,
          [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
        },
      },
      containerZones: { alcove: 3, junction: 1.2, tunnel: 0.4 },
    },
    // Level 3 — Experiment labs (Military bunker / underground lab): white-tiled corridors gone wrong under Level 2
    // (`networks['lab-l2']` steel stairs down; a steel `stairs_up` the way back), 2-3 wide, crossing at lab-bench
    // chambers, dead-end alcoves of chemical stores; the experiment rooms behind metal doors (`labL3Interiors` kinds).
    // LEVEL 4 HOOK: the boss lair links from here — add `{ link, network | kind, zone, name }` to `levels` (read as
    // `exits`). Note `CONFIG.bosses` / `placeBoss` (lib/room.mjs) only places bosses on overworld chunks.
    'lab-l3': {
      material: { clinical: 0.65, 'bunker-concrete': 0.35 },
      grid: { cols: 4, rows: 3 },
      spacing: 11,
      nodes: { min: 7, max: 10 },
      pieces: { straight: 2, corner: 2, tee: 3, cross: 1, end: 1 },
      loops: 0.25,
      corridorWidth: { min: 2, max: 3 },
      chambers: { chance: 0.75, size: { min: 5, max: 7 } },
      alcoves: { chance: 0.35, depth: { min: 2, max: 3 }, width: 2 },
      exitType: 'stairs_up',
      floorSet: 'lab-l3',
      furnitureSet: 'lab-l3',
      skins: { abandoned: 0.45, ransacked: 0.3, breached: 0.25 },
      // Clinical gone wrong on the corridor faces: fallen tiles, early biomass (heavy once breached), containment panels
      // (alarm lit when breached), emergency beacons, viewing windows into the holding cells.
      decor: {
        chance: 0.18,
        kinds: {
          stain: 3, poster: 0.4, blood_symbol: 0.5, ceiling_sag: 0.3, cracked_tile: 2.5, biomass_creep: 0.8, biomass_creep_heavy: 0.3,
          containment_panel: 0.6, containment_panel_alarm: 0.3, emergency_light: 0.5, containment_window: 0.4,
        },
      },
      skinDecor: {
        abandoned: { blood_symbol: 0.3, biomass_creep: 0.4, biomass_creep_heavy: 0, containment_panel_alarm: 0 },
        ransacked: { stain: 1.5, blood_symbol: 2, cracked_tile: 1.6, biomass_creep_heavy: 0.5, containment_panel_alarm: 1 },
        breached: { poster: 0.3, cracked_tile: 1.5, biomass_creep: 4, biomass_creep_heavy: 8, containment_panel: 0.3, containment_panel_alarm: 5, emergency_light: 3 },
      },
      // Each room's door `sign`: the tank hall's viewing window beside it, beacons / status panels by the others.
      rooms: [
        { kind: 'specimen-hall', chance: 1, name: 'Specimen Tank Hall', door: 'metal_door', sign: 'containment_window' },
        { kind: 'vivisection', chance: 0.8, name: 'Vivisection Theater', door: 'metal_door', sign: 'emergency_light' },
        { kind: 'lab-cold-storage', chance: 0.7, name: 'Cold Storage', door: 'metal_door' },
        { kind: 'animal-pens', chance: 0.75, name: 'Animal Pens', door: 'metal_door', sign: { default: 'containment_panel', breached: 'containment_panel_alarm' } },
        { kind: 'growing-nursery', chance: 0.7, name: 'Growing-Tube Nursery', door: 'metal_door', sign: { default: 'containment_panel', breached: 'containment_panel_alarm' } },
      ],
      levels: [],
      containers: { [ContainerSite.INTERIOR_WALL]: 1 },
      containerTypes: {
        [ContainerSite.INTERIOR_WALL]: {
          [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.7, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
          [ContainerType.METAL_BARREL]: 0.3, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
        },
      },
      containerZones: { alcove: 3, junction: 1.2, tunnel: 0.4 },
    },
  },

  // Plateaus — raised ground up to 3 levels and holes up to 2 deep, with ledges and stairs
  // (`lib/plateaus.mjs`, the `ledges` sheet from tools/ledge-tile-generator). Per area type: how many
  // (`count`), the base shape's `size`, `parts` (rectangles unioned) and `cutChance` (a corner
  // stair-stepped), `levels` (weights of how high it rises), `holeChance` (that it sinks instead) and
  // `holeDepth` (weights), the stairs (`facings` tried; one per step between levels, `length` cells
  // wide) and their `stairStyle` (`stone`, `dirt` or `log` for the wilds — or weights of them, rolled
  // per plateau). An area type absent here gets
  // none. `margin` tiles of open grass round every drawn cell, `approach` tiles kept clear in front of
  // and behind every stair, `attempts` placements tried per plateau, `positions` of them per shape
  // before another is rolled. Rolled from its own stream (`seedSalt`), so a plateau re-rolls nothing
  // in another chunk. `cliffs` (absent: none): the `chance` a plateau is a vertical cliff instead —
  // `rows` (weights) how many levels its sheer wall rises at once, `bumpChance` of the rocks along its
  // foot (2+ rows; the sheet also has bare-footed and one-row cliffs, unused for now: a bare foot reads
  // unnatural), `kinds` (weights) plain, `on-slope` (standing on a slope hill) or `terrace` (a
  // slope level on its top). `ground` (weights of `Material`s, or a list taken in turn; grass by default) is rolled per plateau:
  // anything but grass is planned as a patch under and `margin` round it, the plateau drawn in that
  // ground's material; `overgrownChance` that a grass one is `overgrown` (vines down its south faces).
  // `onDesert` lets an area's plateaus stand in a desert. `rooms[].plateaus` overrides keys per chunk.
  plateaus: {
    material: 'grass-dirt',
    // A ground's ledge material. A piece standing on one of the underlay's (once it is final: forest
    // floor, desert sand) is redrawn in it; a plateau rolling an overlay one is drawn in it.
    grounds: {
      [Material.FOREST_FLOOR]: 'forest-floor', [Material.SAND]: 'sand', [Material.GRAVEL]: 'gravel', [Material.DIRT]: 'dirt',
      [Material.DEAD_GRASS]: 'dead-grass', [Material.ROCK]: 'rock', [Material.BOG]: 'mud', [Material.SNOW]: 'snow', [Material.ASH]: 'ash',
    },
    overgrown: 'grass-overgrown',
    seedSalt: 0x9147ea,
    attempts: 600,
    positions: 30,
    minCells: 24,
    margin: 2,
    approach: 2,
    areas: {
      [AreaType.FIELD]: {
        count: { min: 1, max: 2 },
        size: { w: { min: 8, max: 13 }, h: { min: 6, max: 10 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
        levels: { 1: 1, 2: 2, 3: 2 }, holeChance: 0.3, holeDepth: { 1: 2, 2: 1 },
        facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: 'dirt',
        cliffs: { chance: 0.4, rows: { 2: 1, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 1, terrace: 1 } },
        ground: { [Material.GRASS]: 3, [Material.DIRT]: 1, [Material.DEAD_GRASS]: 1, [Material.ROCK]: 1 }, overgrownChance: 0.3,
      },
      [AreaType.FOREST]: {
        count: { min: 1, max: 1 },
        size: { w: { min: 7, max: 12 }, h: { min: 6, max: 9 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
        levels: { 1: 2, 2: 2, 3: 1 }, holeChance: 0.35, holeDepth: { 1: 2, 2: 1 },
        facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: { dirt: 1, log: 1 },
        cliffs: { chance: 0.3, rows: { 2: 2, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 1, terrace: 1 } },
        ground: { [Material.GRASS]: 3, [Material.ROCK]: 1, [Material.DIRT]: 1 }, overgrownChance: 0.5,
      },
      [AreaType.TOWN]: {
        count: { min: 0, max: 1 },
        size: { w: { min: 6, max: 10 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 1 }, cutChance: 0.5,
        levels: { 1: 2, 2: 1 }, holeChance: 0.1, holeDepth: { 1: 1 },
        facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 2 } }, stairStyle: 'stone',
        ground: { [Material.GRASS]: 2, [Material.GRAVEL]: 1 },
      },
      // The desert town: sand plateaus (the desert's underlay).
      [AreaType.DESERT]: {
        count: { min: 2, max: 2 },
        size: { w: { min: 6, max: 10 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 2 }, cutChance: 0.5,
        levels: { 1: 2, 2: 1 }, holeChance: 0, holeDepth: { 1: 1 },
        facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 2 } }, stairStyle: 'stone',
        onDesert: true,
      },
    },
  },

  // Sunken water — a chunk's ponds of `minCells` or more drawn below the ground round them, behind a
  // bank (`lib/sunken-water.mjs`, the `water-ledges` sheet from tools/ledge-tile-generator/sunken.py).
  // Per area type: the `chance` a pond is sunk, and `kinds` (weights): `b` a half-height rocky bank,
  // `B2` / `B3` a vertical cliff two / three rows tall with rocks at the waterline (one that doesn't
  // fit falls back to a lower one). A pond that can't be drawn stays flat; an area type absent here,
  // a swamp-skinned chunk and the world's lakes and rivers always do.
  sunkenWater: {
    seedSalt: 0x5a7e12,
    minCells: 40,
    areas: {
      [AreaType.FIELD]: { chance: 0.8, kinds: { b: 4, B2: 2, B3: 1 } },
      [AreaType.FOREST]: { chance: 0.8, kinds: { b: 3, B2: 2, B3: 2 } },
      [AreaType.TOWN]: { chance: 0.6, kinds: { b: 1 } },
    },
  },

  // Ambient
  // `ambientMusic` is a quiet looping bed, not music; `ambientSounds` are far-off one-shots played
  // over it at random. The `rain*` pair replaces the bed and joins the one-shot pool only while
  // the weather is rain — every bed recorded so far has rain in it, so for now clear weather has
  // no bed. Overworlds look theirs up by `region`; every interior shares `interiorAmbience`. A
  // region missing here falls back to the forest.
  regionAmbience: {
    [Region.FOREST]: {
      ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
      rainMusic: '/sfx/ambient/loops/forest.ogg',
      rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
    },
    [Region.DOWNTOWN]: {
      ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
      rainMusic: '/sfx/ambient/loops/town.ogg',
      rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
    },
    [Region.SWAMP]: {
      ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg'],
      rainMusic: '/sfx/ambient/loops/swamp.ogg',
      rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
    },
  },
  interiorAmbience: {
    ambientSounds: ['/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/drip.ogg', '/sfx/ambient/oneshots/pipe-knock.ogg'],
    rainMusic: '/sfx/ambient/loops/interior.ogg',
  },
};
