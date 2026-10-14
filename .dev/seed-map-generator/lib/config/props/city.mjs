// `CONFIG.props.families` — Hollis Old City (`.dev/features/ABANDONED-CITY-DESIGN.md`): the buses and box trucks
// abandoned on the evacuation route (`city-vehicles`), the dead traffic lights, cobra streetlights, parking meters,
// planters, bollards, street trees and subway stairs along the streets, the cart corrals, cart trains and fallen sign
// letters of the Food King lot (`city-street-props`), the Guard's barricades there (`barriers`), rubble off the shelled
// blocks (`ruin-props`) and the walk-over asphalt seams and patches (`airfield-decals`). The street furniture every
// town has (bins, hydrants, benches, the bus shelter, signs) is the town families' (props/street.mjs, `AreaType.CITY`).

import { Footing, PropAnchor } from '../../vocabulary.mjs';

const CITY = { rooms: ['Hollis Old City'] };
const STREET = [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT];
const PAVEMENT = [Footing.PAVED];

export const CITY_FAMILIES = [
  // The Food King lot (`city-market`), first so the lot gets its own before the vehicles take it: cart-return corrals
  // (empty, packed), trains of nested carts, loose carts, the sign's fallen letters out front of the store, the Guard's
  // jersey barriers and sawhorses round the ration line.
  {
    name: 'city-cart-corral', sheet: 'city-street-props', match: /^city-cart-corral/,
    where: CITY, district: 'city-market',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 2, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 3,
  },
  {
    name: 'city-cart-train', sheet: 'city-street-props', match: /^city-cart-train/,
    where: CITY, district: 'city-market',
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.KIN]: 0.4 },
    kin: ['city-cart-corral'],
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 2,
  },
  {
    name: 'city-shopping-cart', sheet: 'street-props', match: /^shopping-cart-/,
    where: CITY, district: 'city-market',
    anchors: { [PropAnchor.OPEN]: 0.7, [PropAnchor.BUILDING_FRONT]: 0.3 },
    groups: { min: 3, max: 6 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 2,
  },
  {
    name: 'city-sign-letters', sheet: 'city-street-props', match: /^city-sign-letters-fallen/,
    where: CITY, district: 'city-market', buildings: ['buildings-city-grocery'],
    anchors: { [PropAnchor.BUILDING_FRONT]: 0.5, [PropAnchor.BUILDING_SOUTH]: 0.2, [PropAnchor.OPEN]: 0.3 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: STREET,
    spacing: 2,
  },
  {
    name: 'city-ration-barricade', sheet: 'barriers', match: /^(jersey-barrier|road-barricade)-/,
    where: CITY, district: 'city-market',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 3 }, groupGap: 0,
    footings: STREET,
    spacing: 2,
  },
  // The city buses sent for the evacuation that never left, on the streets and lots: whole, burnt out, one on its side.
  {
    name: 'city-bus', sheet: 'city-vehicles', match: /^city-bus-/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 3,
  },
  // Delivery box trucks jack-knifed across a lane or left at the curb (+ burnt).
  {
    name: 'city-box-truck', sheet: 'city-vehicles', match: /^box-truck-/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 0.7, [PropAnchor.BUILDING_SIDE]: 0.3 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 3,
  },
  // The police cruisers and ambulances that came for the evacuation, left on the streets.
  {
    name: 'city-emergency-vehicle', sheet: 'vehicles', match: /^(police-cruiser|ambulance)-/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.PATH]: 0.4 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 3,
  },
  // Dead traffic signals on their poles (now and then bent over by a crash) at the street corners...
  {
    name: 'city-traffic-light', sheet: 'city-street-props', match: /^city-traffic-light-pole/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 3, max: 6 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 5,
  },
  // ... and one or two knocked down, lying across the road.
  {
    name: 'city-traffic-light-down', sheet: 'city-street-props', match: /^city-traffic-light-knocked-down/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 4,
  },
  // Tall cobra-head streetlights, unlit, on the pavement and out front of the blocks (their arm overhangs, so not by a path)...
  {
    name: 'city-streetlight', sheet: 'city-street-props', match: /^city-cobra-streetlight$/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.BUILDING_FRONT]: 0.4 },
    groups: { min: 4, max: 7 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 5,
  },
  // ... and now and then one toppled across the pavement.
  {
    name: 'city-streetlight-toppled', sheet: 'city-street-props', match: /^city-cobra-streetlight-toppled/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 4,
  },
  // Coin parking meters (expired, now and then snapped off) in short runs along the curb.
  {
    name: 'city-parking-meter', sheet: 'city-street-props', match: /^city-parking-meter/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 2, max: 4 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
    footings: STREET,
    spacing: 3,
  },
  // Precast sidewalk planters of dead shrubs (+ smashed), concrete bollards, dead street trees in their grates.
  {
    name: 'city-planter', sheet: 'city-street-props', match: /^city-concrete-planter/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 0.7, [PropAnchor.BUILDING_FRONT]: 0.3 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: STREET,
    spacing: 3,
  },
  {
    name: 'city-bollard', sheet: 'city-street-props', match: /^city-concrete-bollard$/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.BUILDING_FRONT]: 0.4 },
    groups: { min: 2, max: 4 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
    footings: STREET,
    spacing: 3,
  },
  {
    name: 'city-street-tree', sheet: 'city-street-props', match: /^city-street-tree-grate$/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 2, max: 5 }, groupSize: { min: 1, max: 2 }, groupGap: 2,
    footings: STREET,
    spacing: 3,
  },
  // A railed subway stairwell into the dark (or chained shut, boarded over): one, out on the pavement.
  {
    name: 'city-subway-entrance', sheet: 'city-street-props', match: /^city-subway-entrance/,
    where: CITY,
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 4,
  },
  // Rubble off the shelled blocks: brick and concrete piles, fallen slabs, beside the buildings and out on the streets.
  {
    name: 'city-rubble', sheet: 'ruin-props', match: /^(rubble-|concrete-slab-fallen)/,
    where: CITY,
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.35, [PropAnchor.BUILDING_SOUTH]: 0.25, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 5, max: 9 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: STREET,
    spacing: 2,
  },
  // The ruin sheet's furniture is interior art (`CONFIG.furnitureSets.ruin`): never scattered outdoors — listed so every
  // object of the sheet has a family.
  {
    name: 'ruin-furniture', sheet: 'ruin-props', match: /^(?!rubble-|concrete-slab-fallen)/,
    where: CITY, chance: 0,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 0 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STREET,
    spacing: 1,
  },
  // Walk-over cracks in the asphalt: seams and patches over the streets and lots.
  {
    name: 'city-asphalt-cracks', sheet: 'airfield-decals', match: /^(asphalt-seam|asphalt-patch|tyre-skid)/,
    where: CITY,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 10, max: 16 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: PAVEMENT,
    spacing: 1,
  },
];
