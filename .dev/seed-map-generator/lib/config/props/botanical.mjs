// `CONFIG.props.families` — Hollis Conservatory Gardens (`.dev/features/BOTANICAL-GARDEN-DESIGN.md`): the fountain court,
// beds, hedges, topiary, arbors, statues and signs of the iron-fenced garden (`district: 'botanical-garden'`) and its
// grounds (`botanical-props`), park benches and lamp posts (`street-props`), and the walk-over leaf litter, gravel
// spill, stepping stones, pot shards and moss (`botanical-decals`). The gate arch is the district fence's own.

import { Footing, PropAnchor } from '../../vocabulary.mjs';

const GARDENS = { rooms: ['Hollis Conservatory Gardens'] };
const GARDEN_GROUND = [Footing.FULL_GRASS, Footing.PAVED, Footing.FULL_DIRT];

export const BOTANICAL_FAMILIES = [
  // The tiered fountain (dry, or its basin broken) in the middle of the lawn: the fountain court.
  {
    name: 'botanical-fountain', sheet: 'botanical-props', match: /^fountain-tiered/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 3,
  },
  // Round the fountain: the statue on its plinth, the sundial, birdbaths and urn planters, now and then toppled.
  {
    name: 'botanical-fountain-court', sheet: 'botanical-props', match: /^(statue|sundial|birdbath)/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.KIN]: 0.8, [PropAnchor.OPEN]: 0.2 },
    kin: ['botanical-fountain'],
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // Raised brick beds, dead, dug over or gone wild, in short rows on the garden's lawns...
  {
    name: 'botanical-beds-garden', sheet: 'botanical-props', match: /^raised-bed/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
    groups: { min: 3, max: 4 }, groupSize: { min: 2, max: 3 }, groupGap: 1,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // ... and out in the grounds.
  {
    name: 'botanical-beds', sheet: 'botanical-props', match: /^raised-bed/,
    where: GARDENS,
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 3 }, groupGap: 1,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // Clipped hedges gone shaggy (and dead), in runs along the garden's walk...
  {
    name: 'botanical-hedges-garden', sheet: 'botanical-props', match: /^hedge/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 3, max: 5 }, groupSize: { min: 2, max: 3 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // ... and the grounds' gravel walks.
  {
    name: 'botanical-hedges', sheet: 'botanical-props', match: /^hedge/,
    where: GARDENS,
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 2, max: 4 }, groupSize: { min: 2, max: 3 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // Cone and ball topiary, overgrown or dead, beside the garden's walks.
  {
    name: 'botanical-topiary', sheet: 'botanical-props', match: /^topiary-/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 3, max: 6 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // Rose arbors and trellis panels (standing, collapsed, fallen) over the lawns.
  {
    name: 'botanical-arbors', sheet: 'botanical-props', match: /^(rose-arbor|trellis)/,
    where: GARDENS, district: 'botanical-garden',
    anchors: { [PropAnchor.PATH]: 0.5, [PropAnchor.OPEN]: 0.5 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // Dead palms in their tubs and urn planters against the glasshouses' walls and in front of them.
  {
    name: 'botanical-tubs', sheet: 'botanical-props', match: /^(palm-tub|urn-planter)/,
    where: GARDENS, buildings: ['buildings-botanical'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.BUILDING_FRONT]: 0.5 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // The visitor map board, the signposts and the plant labels, beside the walks.
  {
    name: 'botanical-signs', sheet: 'botanical-props', match: /^(map-board|signpost|plant-label)/,
    where: GARDENS,
    anchors: { [PropAnchor.PATH]: 0.8, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 3,
  },
  // The gardeners' service yard: wheelbarrows, hose reels and compost heaps beside the glasshouses and the shed.
  {
    name: 'botanical-service', sheet: 'botanical-props', match: /^(wheelbarrow|hose-reel|compost-heap)/,
    where: GARDENS, buildings: ['buildings-botanical'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.2, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: GARDEN_GROUND,
    spacing: 2,
  },
  // The entrance arch over the garden's gate: stood by the district's fence (`placeFenceRing`, `fence.gate`), never
  // scattered — listed so the sheet's every object has a family and verify knows their footing.
  {
    name: 'botanical-gate-arch', sheet: 'botanical-props', match: /^garden-gate-arch/,
    where: GARDENS, chance: 0,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 0 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: [...GARDEN_GROUND, Footing.NONE],
    spacing: 1,
  },
  // Park benches along the walks.
  {
    name: 'botanical-benches', sheet: 'street-props', match: /^bench-/,
    where: GARDENS,
    anchors: { [PropAnchor.PATH]: 0.8, [PropAnchor.BUILDING_FRONT]: 0.2 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 3,
  },
  // Cast-iron lamp posts (now and then rusted or bent) along the walks.
  {
    name: 'botanical-lamps', sheet: 'street-props', match: /^lamp-post-small/,
    where: GARDENS,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 4,
  },
  // Litter bins by the walks.
  {
    name: 'botanical-bins', sheet: 'street-props', match: /^trash-can-/,
    where: GARDENS,
    anchors: { [PropAnchor.PATH]: 0.7, [PropAnchor.BUILDING_FRONT]: 0.3 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 4,
  },
  // Walk-over: leaf litter, wet leaves, gravel spill, stepping stones, pot shards, dead petals, moss, clippings, mud
  // prints and trampled weeds over the lawns, beds and walks.
  {
    name: 'botanical-ground-decals', sheet: 'botanical-decals', match: /-variation-\d$/,
    where: GARDENS,
    anchors: { [PropAnchor.OPEN]: 0.7, [PropAnchor.PATH]: 0.3 },
    groups: { min: 16, max: 24 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: GARDEN_GROUND,
    spacing: 1,
  },
];
