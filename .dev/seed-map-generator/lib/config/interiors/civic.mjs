// Building interiors — police station, evidence room, fire station, fire dorm.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Police station interiors (Downtown): a house kind no chunk rolls — a sheet building whose
// `CONFIG.buildings.sheets` entry sets `interiorKind: 'police'` leads into one (`buildings-police`).
// The same keys as `houseInteriors`, plus `northDepth` 1 (every wall 2-high).
// A FLAT-suite: the `lobby` (front desk) by the door between two piers, the office `bullpen` west of
// it through one pier's gap, the `armory` behind the bullpen's partition doorway (its reinforced door
// is decor — no key gating yet), the holding `cells` east behind the other pier, drawn as cell bars
// (`material: 'cage'`, its gap the open cell door). Stairs down from the bullpen to the
// basement evidence room (`levels`, `CONFIG.evidenceRoomInteriors`).
export const policeInteriors = {
  seedSalt: 0x9017,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.5 },
  walls: {
    lobby: { 'cinderblock-painted': 0.7, 'drywall-commercial': 0.3 },
    bullpen: { 'cinderblock-painted': 0.65, 'drywall-painted': 0.35 },
    armory: { cinderblock: 0.6, concrete: 0.4 },
    cells: { cinderblock: 0.7, concrete: 0.3 },
  },
  floorSet: 'police',
  furnitureSet: 'police',
  // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
  levels: [{ link: 'stairs-down', kind: 'evidence-room', zone: 'bullpen', chance: 0.7, name: 'Evidence Room', style: 'concrete', inheritSkin: true }],
  lore: [
    { decor: 'wanted_posters', zone: 'lobby', skin: 'abandoned' },
    { decor: 'wanted_posters_torn', zone: 'lobby', skin: 'ransacked' },
    { decor: 'precinct_map', zone: 'bullpen' },
    { decor: 'corkboard', zone: 'bullpen', skin: 'abandoned' },
    { decor: 'corkboard_torn', zone: 'bullpen', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      wanted_posters: 0.12, wanted_posters_torn: 0.04, poster: 0.1, calendar: 0.04, window_blinds: 0.14, window_blinds_broken: 0.04,
      window_dark: 0.06, stain: 0.08, crack: 0.05, outlet: 0.03, light_switch: 0.03,
    },
    zones: {
      lobby: { chance: 0.4 },
      armory: { chance: 0.15, kinds: { wanted_posters: 0, wanted_posters_torn: 0, poster: 0, calendar: 0, window_blinds: 0, window_blinds_broken: 0, window_dark: 0, stain: 2, crack: 2 } },
      cells: { chance: 0.25, kinds: { wanted_posters: 0, wanted_posters_torn: 0, poster: 0, calendar: 0, window_blinds: 0, window_blinds_broken: 0, outlet: 0, light_switch: 0, stain: 4, crack: 3 } },
    },
  },
  skinDecor: {
    abandoned: { wanted_posters_torn: 0.25 },
    ransacked: { wanted_posters: 0.4, wanted_posters_torn: 3, stain: 3, crack: 3, window_blinds: 0.5, window_blinds_broken: 4, window_dark: 1.5 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
  // The reinforced armory door on the bullpen's partition doorway.
  doorTrim: { front: 'door_trim', partition: 'armory_door' },
  // Precinct stores: steel boxes, ammo crates, the odd carton of files; no barrels or toolboxes.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.3, [ContainerType.AMMO_CRATE_STACK]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the lobby between the
  // piers; the bullpen through the west pier's gap, the armory north of it behind the partition; the
  // cells east behind the cage pier.
  floorplans: [
    { name: 'precinct', width: 20, height: 12, exitX: 11,
      piers: [{ x: 8, gap: [7, 8] }, { x: 14, gap: [5, 6], material: 'cage' }],
      partitions: [{ row: 5, from: 'west', to: 5 }],
      zones: { armory: { x: 1, y: 2, w: 7, h: 3 }, bullpen: { x: 1, y: 5, w: 7, h: 6 }, lobby: { x: 9, y: 2, w: 5, h: 9 }, cells: { x: 15, y: 2, w: 4, h: 9 } } },
    { name: 'precinct-wide', width: 21, height: 13, exitX: 11,
      piers: [{ x: 8, gap: [8, 9] }, { x: 15, gap: [5, 6], material: 'cage' }],
      partitions: [{ row: 6, from: 'west', to: 5 }],
      zones: { armory: { x: 1, y: 2, w: 7, h: 4 }, bullpen: { x: 1, y: 6, w: 7, h: 6 }, lobby: { x: 9, y: 2, w: 6, h: 10 }, cells: { x: 16, y: 2, w: 4, h: 10 } } },
  ],
};

// Police evidence room (the precinct basement, MULTI-LEVEL): a house kind reached only down the station's
// stairs (`policeInteriors.levels`). wh1: the `intake` room (property counter, shelving) by the stairs,
// the caged evidence `lockup` behind a pier drawn in the `cage` material (its gap the open cage door) —
// the loot is in the cage.
export const evidenceRoomInteriors = {
  seedSalt: 0xE71D,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.5 },
  walls: {
    intake: { 'cinderblock-painted': 0.5, cinderblock: 0.3, concrete: 0.2 },
    lockup: { concrete: 0.6, cinderblock: 0.4 },
  },
  floorSet: 'evidence-room',
  furnitureSet: 'evidence-room',
  lore: [
    { decor: 'evidence_sign', zone: 'intake' },
    { decor: 'custody_log', zone: 'intake' },
    { decor: 'corkboard', zone: 'intake', skin: 'abandoned' },
    { decor: 'corkboard_torn', zone: 'intake', skin: 'ransacked' },
    { decor: 'property_window', zone: 'lockup', skin: 'abandoned' },
    { decor: 'property_window_broken', zone: 'lockup', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      calendar: 0.04, poster: 0.03, stain: 0.12, crack: 0.08, outlet: 0.03, light_switch: 0.03, vent: 0.06,
      bare_bulb: 0.1, bare_bulb_out: 0.05, evidence_sign: 0.03, custody_log: 0.03, pipe: 0.04,
    },
    zones: { lockup: { chance: 0.2, kinds: { calendar: 0, poster: 0, outlet: 0, light_switch: 0, custody_log: 0, stain: 2, crack: 2 } } },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 3, crack: 3, bare_bulb: 0.4, bare_bulb_out: 4 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  doorTrim: { front: 'door_trim' },
  // The precinct's seized goods: steel boxes, ammo, cartons of case files; leaning into the cage.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.3, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.8,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  containerZones: { lockup: 4, intake: 0.6 },
  containerZoneTypes: { lockup: { [ContainerType.AMMO_CRATE_STACK]: 1.2 } },
  floorplans: [
    { name: 'evidence', width: 14, height: 9, exitX: 3,
      piers: [{ x: 8, gap: [3, 4], material: 'cage' }], partitions: [],
      zones: { intake: { x: 1, y: 1, w: 7, h: 7 }, lockup: { x: 9, y: 1, w: 4, h: 7 } } },
    { name: 'evidence-long', width: 16, height: 9, exitX: 3,
      piers: [{ x: 10, gap: [3, 4], material: 'cage' }], partitions: [],
      zones: { intake: { x: 1, y: 1, w: 9, h: 7 }, lockup: { x: 11, y: 1, w: 4, h: 7 } } },
  ],
};

// Fire station interiors (Downtown): a house kind no chunk rolls — the `buildings-firestations` sheet's
// person door leads into one (`interiorKind: 'fire-station'`). The same keys as `houseInteriors`, plus
// `northDepth` 1 (every wall 2-high). A FLAT-suite: the big open truck `bay` by the door (closed roll-up
// apparatus doors on its north run, the engine parked in it), the `kitchen` east through the pier's
// gap, the `bunks` room north of it behind the partition doorway. The 2-level variant: stairs up to
// the dorm (`levels`, `CONFIG.fireDormInteriors`), the fireman pole coming down from it.
export const fireStationInteriors = {
  seedSalt: 0xF12E,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    bay: { 'cinderblock-painted': 0.6, cinderblock: 0.4 },
    bunks: { 'cinderblock-painted': 0.6, 'drywall-painted': 0.4 },
    kitchen: { 'cinderblock-painted': 0.55, drywall: 0.45 },
  },
  floorSet: 'fire-station',
  furnitureSet: 'fire-station',
  // MULTI-LEVEL (the 2-level variant): stairs up from the bay's north wall (else the bunk room's) to the
  // upstairs dorm, where the fireman's pole drops back through the floor; its stair well back down.
  levels: [{
    link: 'stairs-up', kind: 'fire-dorm', zone: ['bay', 'bunks'], chance: 0.6, name: 'Dorm',
    backZone: 'dorm', style: 'concrete', inheritSkin: true,
  }],
  // A corkboard in the kitchen; the 2-high roll-up doors, the chalkboard duty roster (smudged when
  // ransacked) and the turnout gear hooks (stripped when ransacked) in the bay (its floorplan's `lore`).
  lore: [
    { decor: 'corkboard', zone: 'kitchen', skin: 'abandoned' },
    { decor: 'corkboard_torn', zone: 'kitchen', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.16, window_high_boarded: 0.04, window_high_broken: 0.03, window_blinds: 0.08, window_blinds_broken: 0.03,
      calendar: 0.05, poster: 0.06, vent: 0.08, pipe: 0.06, stain: 0.12, crack: 0.05, outlet: 0.03, light_switch: 0.03,
      turnout_hooks: 0.1, turnout_hooks_empty: 0.03, maltese_cross: 0.05, extinguisher: 0.06, chalkboard_roster: 0.02,
    },
    zones: {
      bay: { chance: 0.3, kinds: { window_blinds: 0, window_blinds_broken: 0, outlet: 0.5, light_switch: 0.5, turnout_hooks: 2, turnout_hooks_empty: 2, maltese_cross: 1.5, extinguisher: 1.5, chalkboard_roster: 0 } },
      bunks: { chance: 0.3, kinds: { window_high: 0.3, pipe: 0.3, window_blinds: 2.5, window_blinds_broken: 2.5, calendar: 1.5, turnout_hooks: 0, turnout_hooks_empty: 0, extinguisher: 0.5, maltese_cross: 1.5 } },
      kitchen: { chance: 0.3, kinds: { window_high: 0.4, window_blinds: 2, window_blinds_broken: 2, calendar: 2, stain: 1.5, turnout_hooks: 0, turnout_hooks_empty: 0, extinguisher: 2, chalkboard_roster: 2 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 3, crack: 3, window_high: 0.5, window_high_boarded: 5, window_high_broken: 5,
      window_blinds: 0.5, window_blinds_broken: 4, poster: 0.5,
      turnout_hooks: 0.3, turnout_hooks_empty: 5, chalkboard_roster: 0.2, extinguisher: 0.5,
    },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  doorTrim: true,
  // Station stores: steel boxes and toolboxes off the apparatus floor, cartons of supplies; no ammo.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 0.7, [ContainerType.CARDBOARD_BOX_PILE]: 0.7,
      [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0.3,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the bay's west
  // end, the closed roll-up apparatus doors along its north run; the kitchen through the pier's gap,
  // the bunk room north of it behind the partition (its doorway beside the pier).
  floorplans: [
    { name: 'station', width: 21, height: 12, exitX: 2,
      piers: [{ x: 12, gap: [8, 9] }],
      partitions: [{ row: 5, from: 'east', to: 16 }],
      zones: { bay: { x: 1, y: 2, w: 11, h: 9 }, bunks: { x: 13, y: 2, w: 7, h: 3 }, kitchen: { x: 13, y: 5, w: 7, h: 6 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 4 }, { decor: 'rollup_door_tall', x: 5 }, { decor: 'rollup_door_tall_east', x: 6 },
        { decor: 'rollup_door_tall_west', x: 8 }, { decor: 'rollup_door_tall', x: 9 }, { decor: 'rollup_door_tall_east', x: 10 },
        { decor: 'chalkboard_roster', zone: 'bay', skin: 'abandoned' }, { decor: 'chalkboard_roster_smudged', zone: 'bay', skin: 'ransacked' },
        { decor: 'turnout_hooks', zone: 'bay', skin: 'abandoned' }, { decor: 'turnout_hooks_empty', zone: 'bay', skin: 'ransacked' },
      ] },
    { name: 'station-wide', width: 23, height: 13, exitX: 2,
      piers: [{ x: 14, gap: [9, 10] }],
      partitions: [{ row: 6, from: 'east', to: 18 }],
      zones: { bay: { x: 1, y: 2, w: 13, h: 10 }, bunks: { x: 15, y: 2, w: 7, h: 4 }, kitchen: { x: 15, y: 6, w: 7, h: 6 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
        { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
        { decor: 'chalkboard_roster', zone: 'bay', skin: 'abandoned' }, { decor: 'chalkboard_roster_smudged', zone: 'bay', skin: 'ransacked' },
        { decor: 'turnout_hooks', zone: 'bay', skin: 'abandoned' }, { decor: 'turnout_hooks_empty', zone: 'bay', skin: 'ransacked' },
      ] },
  ],
};

// Fire station upstairs dorm (`fireStationInteriors.levels`): a house kind no building rolls — the
// station's stairs lead up to it. One FLAT-single `dorm`: bunks along the north wall with footlockers,
// gear lockers, the captain's desk, and the fireman's pole dropping through its railed floor hole (a prop:
// the way down is the stair well, `backZone`). The alarm bell on the wall. No front door, no door trim.
export const fireDormInteriors = {
  seedSalt: 0xF13D,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: { dorm: { 'cinderblock-painted': 0.6, 'drywall-painted': 0.4 } },
  floorSet: 'fire-dorm',
  furnitureSet: 'fire-dorm',
  lore: [
    { decor: 'alarm_bell', zone: 'dorm' },
    { decor: 'chalkboard_roster', zone: 'dorm', skin: 'abandoned' },
    { decor: 'chalkboard_roster_smudged', zone: 'dorm', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      maltese_cross: 0.12, extinguisher: 0.1, window_blinds: 0.2, window_blinds_broken: 0.04, photo_frame: 0.08,
      corkboard: 0.08, stain: 0.12, crack: 0.06,
    },
  },
  skinDecor: {
    abandoned: { window_blinds_broken: 0 },
    ransacked: { window_blinds: 0.4, window_blinds_broken: 5, corkboard: 0.3, photo_frame: 0.4, stain: 3, crack: 3 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_TALL_CABINET]: 0.6, [ContainerType.METAL_BOX]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    { name: 'dorm', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
      zones: { dorm: { x: 1, y: 2, w: 11, h: 5 } } },
    { name: 'dorm-long', width: 15, height: 8, exitX: 7, piers: [], partitions: [],
      zones: { dorm: { x: 1, y: 2, w: 13, h: 5 } } },
  ],
};
