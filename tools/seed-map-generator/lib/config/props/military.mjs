// `CONFIG.props.families` — the army, emergency vehicles and wrecks.

import { EmplacementShape, Footing, PropAnchor, Region } from '../../vocabulary.mjs';

export const MILITARY_FAMILIES = [
  {
    // Khaki and olive sandbag walls (straights, corners, end caps that join into runs): an
    // abandoned army checkpoint's firing positions — a short line, an L or a U whose front faces
    // the road beside it, open at the back. Where the army held the line: the Dead Zone, the eastern
    // outskirts, the factory edge, the military base (Fort Ridgeway) and the Guard's ration line (Hollis Old City). Rare: one per chunk where it fits.
    name: 'sandbag-emplacement', sheet: 'military', match: /^sandbag-wall-/,
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport', 'Hollis Old City'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport', 'Hollis Old City'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
    anchors: { [PropAnchor.PATH]: 0.8, [PropAnchor.OPEN]: 0.2 },
    groups: { min: 1, max: 2 }, groupSize: { min: 2, max: 3 }, groupGap: 0,
    footings: [Footing.PAVED, Footing.FULL_GRASS, Footing.FULL_DIRT],
    spacing: 3,
  },
  {
    // Abandoned battle tanks and humvees (the static stills of the mountable ones, olive or desert
    // tan, east-west / north-south; only the hull collides): the army's last stand, left at the
    // checkpoint chunks on open ground or by the road. Very rare: at most one a chunk, most chunks none.
    name: 'army-vehicle', sheet: 'military', match: /^(tank|humvee)-(olive|tan)-static-/,
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    where: { rooms: ['The Dead Zone', 'Outskirts East', 'Factory Grounds', 'Fort Ridgeway', 'Hollis County Airport'] },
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
    // A tank or humvee left on the motor pool's apron or by its flank.
    name: 'army-vehicle-motor-pool', sheet: 'military', match: /^(tank|humvee)-(olive|tan)-static-/,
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
];
