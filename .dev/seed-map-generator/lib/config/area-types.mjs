// `CONFIG.areaTypes` — what each area type grows and builds.

import { Material } from '../tiles.mjs';
import { AreaType, BorderKind, ContainerSite, InteriorFloor, ObjectRole, Region } from '../vocabulary.mjs';

// What each `AreaType` puts in a chunk. Every pass that used to read one global number reads it from
// here instead, so a chunk's content is a data edit and nothing switches on the type:
//
//  - `border`: `kind` (a `BorderKind`, null for `border.default`) and `species` (the `Region` whose
//    `border.forest.regions` lattice and edge species the band takes, null for the chunk's own).
//  - `ground`: `desert` anchors a world desert on the chunk (`biome.deserts`); `floor` an
//    `InteriorFloor` for the playable area's underlay; `patches` the noise blobs of
//    `groundOverlay.patches` (null for those); `paths` how many of `paths` and of which materials;
//    `trail` (optional) the openings' trails' material instead of `border.forest.opening.path`'s.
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
export const areaTypes = {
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
  [AreaType.GRAVEYARD]: {
    // Residential South's oak and prunus border and tree density, but nothing else: no compounds, pens, signs or
    // template buildings (the room names its one building in `rooms[].buildings` / `landmarks`); gravel paths only.
    border: { kind: null, species: Region.DOWNTOWN, runs: { length: { min: 4, max: 10 }, weights: { trees: 2, wall: 3, junk: 2, barriers: 2, containers: 1 } } },
    ground: {
      desert: false,
      floor: InteriorFloor.GRASS,
      patches: null,
      paths: { count: { min: 2, max: 3 }, material: [Material.GRAVEL_PATH] },
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.08, [ObjectRole.DEAD]: 0.03, [ObjectRole.SCATTER]: 0.08, [ObjectRole.GROUND_COVER]: 0.1 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 0, max: 0, art: {} },
      walls: { materials: { stone: 1 }, damage: 'partial', overgrown: 0.3 },
    },
    containers: {},
    river: null,
    trail: null,
  },
  [AreaType.MINES]: {
    // The mine's surface plant in the hills (`.dev/features/MINES-DESIGN.md` L0): a forest border thick with boulders,
    // the ground worked bare — big dirt, gravel and rock patches, dirt-road and gravel tracks — and few trees; the
    // maze is its cliffed plateaus (`plateaus.areas`); its buildings are the `buildings-mines` sheet only (`art`).
    border: { kind: null, species: null, runs: { length: { min: 4, max: 10 }, weights: { trees: 3, boulders: 4, deadwood: 1 } } },
    ground: {
      desert: false,
      // Bare earth under the patches, not lawn.
      floor: InteriorFloor.FOREST_FLOOR,
      patches: [
        { material: Material.DIRT, frequency: 0.06, threshold: 0.56, noiseOffset: 6100 },
        { material: Material.GRAVEL, frequency: 0.08, threshold: 0.44, noiseOffset: 6500 },
        { material: Material.ROCK, frequency: 0.07, threshold: 0.4, noiseOffset: 6900 },
      ],
      paths: { count: { min: 2, max: 3 }, material: [Material.DIRT_ROAD, Material.GRAVEL] },
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.06, [ObjectRole.DEAD]: 0.06, [ObjectRole.SCATTER]: 0.3, [ObjectRole.GROUND_COVER]: 0.15 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 0 }, buildings: { min: 5, max: 7 }, storeys: { 1: 1 },
      art: { 'buildings-mines': 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 1, max: 1, art: { 'sign-wooden': 2, 'sign-wooden-side': 1 } },
      walls: { materials: { stone: 1 }, damage: 'heavy', overgrown: 0.2 },
    },
    // No crates out on open ground: the conservative tile flood can't climb a cliffed plateau to one on its top.
    containers: { [ContainerSite.OPEN]: 0 },
    river: null,
    trail: null,
  },
  [AreaType.AIRFIELD]: {
    // The airport and military airfield (`.dev/features/AIRPORT-AIRFIELD-DESIGN.md`): grass verges and dead grass round
    // the asphalt runway and apron (`rooms[].runway`, lib/runway.mjs), a perimeter of concrete wall, jersey barriers
    // and the town's trees, no plateaus (`plateaus.areas` has none) and hardly a tree inside. Its buildings are the
    // room's (`landmarks`, `art`, `buildings`); 0 here, as FIELD's.
    border: { kind: null, species: Region.DOWNTOWN, runs: { length: { min: 5, max: 12 }, weights: { trees: 2, wall: 3, barriers: 2, containers: 0.5 } } },
    ground: {
      desert: false,
      floor: InteriorFloor.GRASS,
      patches: [
        { material: Material.DEAD_GRASS, frequency: 0.07, threshold: 0.36, noiseOffset: 7100 },
        { material: Material.CONCRETE_FLOOR, frequency: 0.05, threshold: 0.3, noiseOffset: 7500 },
      ],
      paths: { count: { min: 1, max: 2 }, material: [Material.PAVED_ROAD, Material.SIDEWALK] },
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.03, [ObjectRole.DEAD]: 0.02, [ObjectRole.SCATTER]: 0.05, [ObjectRole.GROUND_COVER]: 0.12 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
      art: { 'buildings-airfield': 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 1, max: 1, art: { 'sign-road-metal': 2, 'sign-road-metal-side': 1 } },
      walls: { materials: { concrete: 1 }, damage: 'heavy', overgrown: 0.1 },
    },
    containers: {},
    river: null,
    trail: null,
  },
  [AreaType.BOTANICAL]: {
    // A Victorian botanical garden gone to seed (`.dev/features/BOTANICAL-GARDEN-DESIGN.md`): the town's planted oak and
    // prunus border with clipped hedge runs, lawns gone to dead grass, bare dirt beds and gravel walks; the glasshouse
    // garden itself is the iron-fenced `botanical-garden` district (`CONFIG.districts`). No plateaus (`plateaus.areas`
    // has none). Its buildings are the room's (`buildings`, `art`) and the district's; 0 here, as FIELD's.
    border: { kind: null, species: Region.DOWNTOWN, runs: { length: { min: 4, max: 10 }, weights: { trees: 3, wall: 2, boulders: 0.5 } } },
    ground: {
      desert: false,
      floor: InteriorFloor.GRASS,
      patches: [
        { material: Material.DEAD_GRASS, frequency: 0.07, threshold: 0.34, noiseOffset: 8100 },
        // Planting beds dug over and left bare.
        { material: Material.DIRT, frequency: 0.14, threshold: 0.3, noiseOffset: 8500 },
      ],
      paths: { count: { min: 2, max: 3 }, material: [Material.GRAVEL_PATH] },
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.08, [ObjectRole.DEAD]: 0.04, [ObjectRole.SCATTER]: 0.1, [ObjectRole.GROUND_COVER]: 0.25 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
      art: { 'buildings-botanical': 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 1, max: 1, art: { 'sign-wooden': 2, 'sign-wooden-side': 1 } },
      walls: { materials: { hedge: 1 }, damage: 'partial', overgrown: 0.5 },
    },
    containers: {},
    river: null,
    trail: null,
  },
  [AreaType.CITY]: {
    // The abandoned city past downtown (`.dev/features/ABANDONED-CITY-DESIGN.md`): the town's planted border with concrete
    // wall, junk and barrier runs, the ground paved over — concrete lots, dead verges, ash round the burnt blocks — and
    // crossed by sidewalks; hardly a tree. Its streets are the room's grid (`rooms[].streets`), the avenue's blocks and the
    // supermarket lot districts (`CONFIG.districts`), the room's `buildings` / `art` the rest. No plateaus.
    border: { kind: null, species: Region.DOWNTOWN, runs: { length: { min: 4, max: 10 }, weights: { trees: 1, wall: 3, junk: 2, barriers: 3, containers: 1 } } },
    ground: {
      desert: false,
      floor: InteriorFloor.GRASS,
      patches: [
        { material: Material.CONCRETE_FLOOR, frequency: 0.05, threshold: 0.46, noiseOffset: 9300 },
        { material: Material.DEAD_GRASS, frequency: 0.07, threshold: 0.4, noiseOffset: 9700 },
        { material: Material.ASH, frequency: 0.09, threshold: 0.24, noiseOffset: 9900 },
      ],
      paths: { count: { min: 1, max: 2 }, material: [Material.SIDEWALK] },
      // The way in is a paved road, carried on by the room's street grid (`rooms[].streets`).
      trail: Material.PAVED_ROAD,
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.03, [ObjectRole.DEAD]: 0.04, [ObjectRole.SCATTER]: 0.05, [ObjectRole.GROUND_COVER]: 0.12 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 1 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
      art: { 'buildings-city-blocks': 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 1, max: 2, art: { 'sign-road-metal': 2, 'sign-road-metal-side': 1 } },
      walls: { materials: { concrete: 2, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
    },
    containers: { [ContainerSite.OPEN]: 0.5 },
    river: null,
    trail: null,
  },
  [AreaType.BROADCAST]: {
    // WKZD's hilltop (`.dev/features/RADIO-BROADCAST-DESIGN.md`): a border of conifers and boulders on the slopes, the
    // crown wind-scoured — dead grass, bare rock and dirt — under a few cliffed outcrops (`plateaus.areas`), a gravel
    // road up from the trail (`rooms[].streets`); the station is the fenced `broadcast-station` district
    // (`CONFIG.districts`), its relay towers and wrecked masts `CONFIG.props` (props/broadcast.mjs). No buildings of its
    // own (0 here, as FIELD's).
    border: { kind: null, species: Region.FOREST, runs: { length: { min: 4, max: 10 }, weights: { trees: 3, boulders: 4, deadwood: 1 } } },
    ground: {
      desert: false,
      floor: InteriorFloor.GRASS,
      patches: [
        { material: Material.DEAD_GRASS, frequency: 0.07, threshold: 0.38, noiseOffset: 10100 },
        { material: Material.ROCK, frequency: 0.08, threshold: 0.34, noiseOffset: 10500 },
        { material: Material.DIRT, frequency: 0.1, threshold: 0.26, noiseOffset: 10900 },
      ],
      paths: { count: { min: 0, max: 1 }, material: [Material.GRAVEL_PATH] },
      // The way in is the station's gravel road, carried on to its gate by the room's street lines (`rooms[].streets`).
      trail: Material.GRAVEL,
    },
    objects: {
      inside: { [ObjectRole.CLUSTER]: 0, [ObjectRole.TREE]: 0.04, [ObjectRole.DEAD]: 0.04, [ObjectRole.SCATTER]: 0.22, [ObjectRole.GROUND_COVER]: 0.18 },
      groves: null,
    },
    structures: {
      compounds: { min: 0, max: 0 }, buildings: { min: 0, max: 0 }, storeys: { 1: 1 },
      art: { 'buildings-broadcast': 1 },
      pens: { min: 0, max: 0 },
      signs: { min: 1, max: 1, art: { 'sign-road-metal': 2, 'sign-road-metal-side': 1 } },
      walls: { materials: { stone: 1 }, damage: 'heavy', overgrown: 0.2 },
    },
    // No crates out on open ground: the conservative tile flood can't climb a cliffed outcrop to one on its top.
    containers: { [ContainerSite.OPEN]: 0 },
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
};
