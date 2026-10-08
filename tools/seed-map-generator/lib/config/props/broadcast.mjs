// `CONFIG.props.families` — WKZD Radio Hill (`.dev/features/RADIO-BROADCAST-DESIGN.md`): the antenna farm inside the
// fenced station (`district: 'broadcast-station'`) — the guyed AM mast and its anchors, the giant FM tower, the uplink
// dish, the log-periodic / whip / dipole antennas, equipment cabinets, the ice bridge by the helix house (`radio-towers`,
// `broadcast-yard-props`), transformers, drums and the small masts (`industrial-props`) — and outside it the tall relay towers stood along the gravel road like telephone poles, the
// station's entrance sign by the road, creosote poles and the wrecked masts on the hillside.

import { Footing, PropAnchor } from '../../vocabulary.mjs';

const STATION = { rooms: ['WKZD Radio Hill'] };
const STATION_GROUND = [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT];

export const BROADCAST_FAMILIES = [
  // The AM mast (3x9, lit or gone dark with a guy snapped), out in the yard.
  {
    name: 'broadcast-guyed-mast', sheet: 'radio-towers', match: /^guyed-mast/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 3,
  },
  // Its guy-wire anchor blocks, round its foot.
  {
    name: 'broadcast-guy-anchors', sheet: 'radio-towers', match: /^guy-anchor$/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.KIN]: 1 },
    kin: ['broadcast-guyed-mast'],
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 1,
  },
  // The four-legged FM tower (2x8, lit or dark).
  {
    name: 'broadcast-giant-tower', sheet: 'radio-towers', match: /^lattice-tower-giant/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 3,
  },
  // The uplink dish (3x3, intact or sagging and holed) beside a building or out in the yard.
  {
    name: 'broadcast-uplink-dish', sheet: 'broadcast-yard-props', match: /^uplink-dish/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.4, [PropAnchor.OPEN]: 0.6 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 2,
  },
  // The antenna farm: log-periodic antennas on their poles, whip antennas, the wire dipole between two poles.
  {
    name: 'broadcast-antennas', sheet: 'broadcast-yard-props', match: /^(log-periodic-antenna|whip-antennas|wire-dipole-antenna)/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 2,
  },
  // Grey equipment cabinets (now and then pried open) at the towers' feet and against the buildings.
  {
    name: 'broadcast-cabinets', sheet: 'radio-towers', match: /^tower-equipment-cabinet/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.KIN]: 0.6, [PropAnchor.BUILDING_SIDE]: 0.4 },
    kin: ['broadcast-guyed-mast', 'broadcast-giant-tower'],
    groups: { min: 2, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 1,
  },
  // The coax ice bridge, off a building's flank (the helix house's, the hall's) toward the masts.
  {
    name: 'broadcast-ice-bridge', sheet: 'radio-towers', match: /^ice-bridge-/,
    where: STATION, district: 'broadcast-station', buildings: ['buildings-broadcast'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 1 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 1,
  },
  // The station's power: transformer boxes and the caged substation beside the buildings or out in the yard.
  {
    name: 'broadcast-transformers', sheet: 'industrial-props', match: /^(transformer-box|substation-caged)/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.OPEN]: 0.5 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 2,
  },
  // Rusted diesel drums by the buildings (the generator's fuel).
  {
    name: 'broadcast-drums', sheet: 'industrial-props', match: /^oil-drum-rusty/,
    where: STATION, district: 'broadcast-station', buildings: ['buildings-broadcast'],
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.7, [PropAnchor.BUILDING_SOUTH]: 0.3 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 2,
  },
  // Small lattice masts (the old 1x3 / 1x4 ones) among the antennas.
  {
    name: 'broadcast-small-masts', sheet: 'industrial-props', match: /^radio-mast-(full|medium)$/,
    where: STATION, district: 'broadcast-station',
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 2,
  },
  // WKZD's art-deco entrance sign (intact or a pylon knocked flat), beside the road up to the gate.
  {
    name: 'broadcast-entrance-sign', sheet: 'broadcast-yard-props', match: /^broadcast-sign/,
    where: STATION,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 3,
  },
  // Tall relay towers along the road up the hill, like telephone poles: three-legged lattice towers (lit / dark) and
  // drum-dish microwave relays (now and then torn), a long way apart.
  {
    name: 'broadcast-relay-towers', sheet: 'radio-towers', match: /^(lattice-tower-tall|microwave-relay-tower)/,
    where: STATION,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 4,
  },
  // A cabinet now and then at a relay tower's foot.
  {
    name: 'broadcast-relay-cabinets', sheet: 'radio-towers', match: /^tower-equipment-cabinet/,
    where: STATION,
    anchors: { [PropAnchor.KIN]: 1 },
    kin: ['broadcast-relay-towers'],
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 1,
  },
  // Creosote telephone poles carrying the line up the road too.
  {
    name: 'broadcast-telephone-poles', sheet: 'street-props', match: /^telephone-pole-/,
    where: STATION,
    anchors: { [PropAnchor.PATH]: 1 },
    groups: { min: 2, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 6,
    footings: STATION_GROUND,
    spacing: 4,
  },
  // Out on the hillside: relay masts that went over — leaning, snapped, toppled flat.
  {
    name: 'broadcast-tower-wrecks', sheet: 'radio-towers', match: /^lattice-tower-(leaning|snapped|collapsed)/,
    where: STATION,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 4,
  },
  // A tall lattice tower or two standing alone out on the crown of the hill.
  {
    name: 'broadcast-hill-towers', sheet: 'radio-towers', match: /^lattice-tower-tall/,
    where: STATION,
    anchors: { [PropAnchor.OPEN]: 1 },
    groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: STATION_GROUND,
    spacing: 6,
  },
];
