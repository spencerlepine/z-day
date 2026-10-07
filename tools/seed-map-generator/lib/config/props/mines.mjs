// `CONFIG.props.families` — Vesper Mine's surface plant (`.dev/features/MINES-DESIGN.md` L0): the yard round the mine
// buildings and down the tracks (`mine-yard-props`, `mine-blasting-props`).

import { Footing, PropAnchor } from '../../vocabulary.mjs';

const MINES = { rooms: ['Vesper Mine'] };
const WORKED_GROUND = [Footing.FULL_GRASS, Footing.FULL_DIRT, Footing.PAVED];

export const MINES_FAMILIES = [
  // The waste dumps: tailings piles, slag heaps and waste-rock dumps out on the worked ground, now and then against a
  // building's side — the maze's low walls between the plateaus.
  {
    name: 'mine-tailings', sheet: 'mine-yard-props', match: /^mine-(tailings-pile|slag-heap|waste-rock-dump)/,
    where: MINES,
    anchors: { [PropAnchor.OPEN]: 0.7, [PropAnchor.BUILDING_SIDE]: 0.3 },
    groups: { min: 4, max: 6 }, groupSize: { min: 1, max: 3 }, groupGap: 1,
    footings: WORKED_GROUND,
    spacing: 2,
  },
  // Rail trestles and their broken spans across the yard, beside the tracks.
  {
    name: 'mine-trestle', sheet: 'mine-yard-props', match: /^mine-trestle-/,
    where: MINES,
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.OPEN]: 0.4 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 0,
    footings: WORKED_GROUND,
    spacing: 3,
  },
  // Ore carts on and off the rails, the ore wagon wreck, rail and wheel stacks, beside the tracks.
  {
    name: 'mine-yard-carts', sheet: 'mine-yard-props', match: /^mine-(cart-on-rail|cart-derailed|ore-wagon-wreck|rail-pile|wheel-sets)/,
    where: MINES,
    anchors: { [PropAnchor.PATH]: 0.7, [PropAnchor.OPEN]: 0.3 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: WORKED_GROUND,
    spacing: 2,
  },
  // The headframe's yard machinery against the buildings: the steam boiler (now and then burst), the cable reel and
  // wire rope, the ore chute, the fallen sheave wheel, stacked timbers.
  {
    name: 'mine-yard-machinery', sheet: 'mine-yard-props', match: /^mine-(steam-boiler|cable-reel|wire-rope-coil|ore-chute|sheave-wheel-fallen|timber-stack)/,
    where: MINES,
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.BUILDING_SOUTH]: 0.2, [PropAnchor.OPEN]: 0.3 },
    groups: { min: 3, max: 5 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: WORKED_GROUND,
    spacing: 2,
  },
  // The claim signs, the signal bell post and the mule trough by the tracks; the mule's skeleton out in the yard.
  {
    name: 'mine-yard-signs', sheet: 'mine-yard-props', match: /^mine-(claim-sign|signal-bell-post|mule-trough-pump|mule-skeleton)/,
    where: MINES,
    anchors: { [PropAnchor.PATH]: 0.6, [PropAnchor.BUILDING_FRONT]: 0.2, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: WORKED_GROUND,
    spacing: 3,
  },
  // Blasting stores by the buildings: DANGER signs, powder kegs and dynamite crates (the magazine's overflow).
  {
    name: 'mine-yard-blasting', sheet: 'mine-blasting-props', match: /^mine-(danger-sign-post|powder-keg|dynamite-crate-(stack|pallet|full|tipped))/,
    where: MINES,
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.5, [PropAnchor.BUILDING_SOUTH]: 0.3, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 2 }, groupGap: 1,
    footings: WORKED_GROUND,
    spacing: 2,
  },
  // The rest of the blasting gear dropped round the yard: the plunger and its wire, cap tins, loose sticks, the drill.
  {
    name: 'mine-yard-blasting-litter', sheet: 'mine-blasting-props',
    match: /^mine-(dynamite-sticks|dynamite-bundle|plunger-detonator|firing-wire-coil|blasting-cap-tins|powder-magazine-shelf|danger-sign-knocked|jackleg-drill|drill-steel-rack|charged-rock-face|blast-rubble)/,
    where: MINES,
    anchors: { [PropAnchor.BUILDING_SIDE]: 0.4, [PropAnchor.OPEN]: 0.6 },
    groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, groupGap: 0,
    footings: WORKED_GROUND,
    spacing: 2,
  },
];
