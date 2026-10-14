// `CONFIG.props.families` — walls, farms, woods, shore, ground decals, yards, graves.

import { AreaType, EmplacementShape, Footing, PropAnchor, Region } from '../../vocabulary.mjs';

export const RURAL_FAMILIES = [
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_DIRT],
    spacing: 3,
  },
  {
    // Where cars stood: roads, lots and the industrial yards.
    name: 'decal-oil-stain', sheet: 'decals', match: /^oil-stain-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED],
    spacing: 3,
  },
  {
    name: 'decal-scorch', sheet: 'decals', match: /^scorch-mark-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_DIRT],
    spacing: 4,
  },
  {
    // Blown newspaper, now and then two sheets a tile apart.
    name: 'decal-newspaper', sheet: 'decals', match: /^newspaper-litter-/,
    where: { areas: [AreaType.TOWN, AreaType.CITY] },
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: [Footing.PAVED, Footing.FULL_DIRT, Footing.FULL_GRASS],
    spacing: 2,
  },
  {
    // A firefight's brass, next to the blood now and then.
    name: 'decal-shell-casings', sheet: 'decals', match: /^shell-casings/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { regions: [Region.DOWNTOWN], areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED],
    spacing: 10,
  },
  {
    // Storm-drain grates (sheets/decals, models/drain-grates/; + rusted), flush with the pavement: walked over.
    // Any town's roads, sidewalks and lots, 0-3 a chunk, well apart.
    name: 'decal-storm-drain', sheet: 'decals', match: /^storm-drain-grate/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { rooms: ['Residential South', 'Haunted Graveyard'] },
    buildings: ['buildings-churches', 'buildings-mausoleums', 'buildings-haunted-church'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
    groups: { min: 1, max: 3 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
    footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 2,
  },
  {
    name: 'gravestone-row', sheet: 'cemetery', match: /^gravestone-/,
    where: { rooms: ['Residential South', 'Haunted Graveyard'] },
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
    where: { rooms: ['Residential South', 'Haunted Graveyard'] },
    anchors: { [PropAnchor.KIN]: 1 },
    kin: ['gravestone-churchyard', 'gravestone-row'],
    groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 1,
  },
];
