// `CONFIG.props.families` — street furniture: signs, bins, poles, barricades, fences, benches, carts.

import { AreaType, Footing, PropAnchor, Region } from '../../vocabulary.mjs';

export const STREET_FAMILIES = [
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, groupGap: 6,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 4,
  },
  {
    // Galvanized street trash cans (lid on, open, knocked over, rusted): set out against a
    // building's south or side wall, now and then by a path, alone or two side by side.
    name: 'trash-can', sheet: 'street-props', match: /^trash-can-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.BUILDING_SOUTH]: 0.45, [PropAnchor.BUILDING_SIDE]: 0.35, [PropAnchor.PATH]: 0.2 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 3,
  },
  {
    // Box-shaped wheelie bins (faded green, slate grey), lid shut: wheeled out against a
    // building's south or side wall, alone or a pair side by side; sparser than the cans.
    name: 'trash-bin-box', sheet: 'street-props', match: /^trash-bin-box-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.BUILDING_SOUTH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 3,
  },
  {
    // Orange traffic cones (standing, grimy, one knocked over): a short row of two to four set
    // out beside a downtown or industrial path, a tile apart, a couple of rows per chunk.
    name: 'traffic-cone', sheet: 'street-props', match: /^traffic-cone-/,
    // Not on WKZD's hill road (`AreaType.BROADCAST`).
    where: { regions: [Region.DOWNTOWN], areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 2,
  },
  {
    // Wooden sawhorse road barricades (striped plank; east-west, north-south, one knocked over):
    // set out beside a town or industrial street, never on it, alone or two a tile apart, sparse.
    name: 'road-barricade', sheet: 'barriers', match: /^road-barricade-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    // Not on WKZD's hill road (`AreaType.BROADCAST`).
    where: { regions: [Region.DOWNTOWN], areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
    groups: { min: 0, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 4,
  },
  {
    // Stop signs and green street-name signs on galvanized posts (upright, or bent by an
    // impact): one or two beside a town street, always alone (`spacing` 2 — street edges are crowded).
    name: 'street-sign', sheet: 'street-props', match: /^(stop|street-name)-sign-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 2,
  },
  {
    // Weathered park benches (slats on cast-iron ends; east-west 2×1, north-south 1×2): beside a
    // town street, or on the open ground / walk just south of a building, alone, one or two a chunk.
    name: 'bench', sheet: 'street-props', match: /^bench-/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
    anchors: { [PropAnchor.PATH]: 0.5, [PropAnchor.BUILDING_PATH]: 0.25, [PropAnchor.BUILDING_FRONT]: 0.25 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 3,
  },
  {
    // A 3×3 bus-stop shelter (corrugated roof, bench inside, a cracked pane): beside a town
    // street (else open ground), rare — at most one per chunk, often none.
    name: 'bus-stop-shelter', sheet: 'street-props', match: /^bus-stop-shelter/,
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
    where: { areas: [AreaType.TOWN, AreaType.DESERT, AreaType.CITY] },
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
];
