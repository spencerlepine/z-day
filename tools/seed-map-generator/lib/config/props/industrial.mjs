// `CONFIG.props.families` — industrial yards, the junkyard, campfires.

import { AreaType, Footing, PropAnchor, Region } from '../../vocabulary.mjs';

export const INDUSTRIAL_FAMILIES = [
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
];
