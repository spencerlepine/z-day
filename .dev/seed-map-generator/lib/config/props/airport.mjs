// `CONFIG.props.families` — Hollis County Airport (`.dev/features/AIRPORT-AIRFIELD-DESIGN.md`): the aircraft parked
// and wrecked on the apron and runway (`airfield-aircraft`), the apron's ground vehicles, the runway's lights and
// signs, the radar, the fuel farm, the gate barriers and bomb trailers (`airfield-props`), and the walk-over paint
// (`airfield-decals`: skid marks, scorch, seams; the runway's own markings are lib/runway.mjs's).

import { Footing, PropAnchor } from '../../vocabulary.mjs';

const AIRPORT = { rooms: ['Hollis County Airport'] };
const APRON = [Footing.PAVED];
const AIRFIELD_GROUND = [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT];

export const AIRPORT_FAMILIES = [
  // The commuter jet that broke up on the runway trying to leave: its wing section is laid across the runway by the
  // runway pass (lib/runway.mjs, `placeRunwayWreck`); the nose and tail sections are unplaced (their crown rows over a
  // thin body fail the canopy rule). Listed so every object has a family and verify knows their footing.
  {
    name: 'airfield-airliner-sections', sheet: 'airfield-aircraft', match: /^airliner-(nose|wing|tail)-section-/,
    where: AIRPORT, chance: 0,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 0 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // Its debris thrown clear: the detached engine, a wing fragment, spilt seats.
  {
    name: 'airfield-airliner-debris', sheet: 'airfield-aircraft', match: /^airliner-(engine|wing-fragment|seat-spill)/,
    where: AIRPORT,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 2,
  },
  // The aircraft still standing: the parked commuter jet, the cargo plane with its ramp down, the helicopters, the
  // fighter and the light plane, on the apron and the grass.
  {
    name: 'airfield-parked-aircraft', sheet: 'airfield-aircraft',
    match: /^(commuter-jet-vertical|cargo-plane-horizontal|utility-helicopter-horizontal|attack-helicopter-horizontal|fighter-jet-horizontal|light-plane-horizontal)$/,
    where: AIRPORT,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // The ones that didn't make it: the crashed and burnt helicopters, the burnt fighter, the flipped light plane.
  {
    name: 'airfield-aircraft-wrecks', sheet: 'airfield-aircraft', match: /-(crashed|burnt|flipped)-horizontal$/,
    where: AIRPORT,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // The jet bridges against the terminal (and collapsed).
  {
    name: 'airfield-jet-bridge', sheet: 'airfield-props', match: /^jet-bridge-/,
    where: AIRPORT, buildings: ['buildings-airport'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 1 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 2,
  },
  // Apron ground vehicles: baggage tugs and dollies, the pushback tug, the stair truck, the belt loader, the fuel
  // bowser, the ground power unit, chocks.
  {
    name: 'airfield-apron-vehicles', sheet: 'airfield-props',
    match: /^(baggage-tug|baggage-dolly|pushback-tug|stair-truck|belt-loader|fuel-bowser|ground-power-unit|wheel-chocks)/,
    where: AIRPORT,
    anchors: { [PropAnchor.OPEN]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.2, [PropAnchor.BUILDING_SIDE]: 0.2 },
    groups: { min: 4, max: 7 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: APRON,
    spacing: 2,
  },
  // Runway and taxiway edge lights down the verges, now and then broken.
  {
    name: 'airfield-edge-lights', sheet: 'airfield-props', match: /^(runway|taxiway)-edge-light/,
    where: AIRPORT,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 10, max: 16 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 2,
  },
  // The airfield's furniture by the runway: taxiway signs, the PAPI, the windsock, the beacon tower.
  {
    name: 'airfield-runway-signs', sheet: 'airfield-props', match: /^(taxiway-sign|papi-unit|windsock|airport-beacon-tower)/,
    where: AIRPORT,
    anchors: { [PropAnchor.PATH]: 0.7, [PropAnchor.OPEN]: 0.3 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // The ASR radar on its pedestal (now and then wrecked), by the tower or out on the grass.
  {
    name: 'airfield-radar', sheet: 'airfield-props', match: /^asr-radar/,
    where: AIRPORT, buildings: ['buildings-airport'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.4, [PropAnchor.OPEN]: 0.6 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // The fuel farm: big and small tanks, skid tanks, the pump stand, fuel bladders, beside the hangars or out on
  // the grass.
  {
    name: 'airfield-fuel-farm', sheet: 'airfield-props', match: /^fuel-(tank|pump-stand|bladder)/,
    where: AIRPORT, buildings: ['buildings-airfield'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.OPEN]: 0.5 },
    groups: { min: 1, max: 2 }, groupSize: { min: 2, max: 4 }, groupGap: 1,
    footings: AIRFIELD_GROUND,
    spacing: 3,
  },
  // The base gate's defences on the way in: the anti-ram wedges, dragon's teeth, Czech hedgehogs and the warning
  // board, by the gatehouse and along the roads.
  {
    name: 'airfield-gate-barriers', sheet: 'airfield-props', match: /^(wedge-barrier|dragons-teeth|czech-hedgehog|gate-warning-sign)/,
    where: AIRPORT, buildings: ['buildings-airfield'],
    anchors: { [PropAnchor.BUILDING_FRONT]: 0.4, [PropAnchor.PATH]: 0.4, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 3 }, groupGap: 1,
    footings: AIRFIELD_GROUND,
    spacing: 2,
  },
  // Bomb trailers, loaded and empty, beside the hangars and the shelter.
  {
    name: 'airfield-bomb-trailers', sheet: 'airfield-props', match: /^bomb-trailer-/,
    where: AIRPORT, buildings: ['buildings-airfield'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.6, [PropAnchor.BUILDING_SOUTH]: 0.4 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: AIRFIELD_GROUND,
    spacing: 2,
  },
  // Walk-over paint on the asphalt: tyre skid marks, jet-blast scorch, asphalt seams and patches.
  {
    name: 'airfield-ground-decals', sheet: 'airfield-decals', match: /^(tyre-skid|jet-blast-scorch|asphalt-seam|asphalt-patch)/,
    where: AIRPORT,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 8, max: 14 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: APRON,
    spacing: 1,
  },
  // The runway, taxiway and stand markings: laid by the runway pass (lib/runway.mjs, `paintRunwayMarkings`), never
  // scattered — listed so the sheet's every object has a family and verify knows their footing.
  {
    name: 'airfield-paint', sheet: 'airfield-decals', match: /^(runway-|taxiway-|stand-)/,
    where: AIRPORT, chance: 0,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 0, max: 0 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: APRON,
    spacing: 1,
  },
];
