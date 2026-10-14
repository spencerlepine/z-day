// Building interiors — WKZD Radio Hill (`.dev/features/RADIO-BROADCAST-DESIGN.md`): the house kinds behind the
// `buildings-broadcast` doors (`CONFIG.buildings.sheets[*].interiorKinds`), none rolled by a chunk. No new wall or floor
// material: military block / concrete in the transmitter hall and the generator shed, commercial drywall in the studio.
// No ON AIR or acoustic-foam wall decor yet (an interior-wall-generator follow-up): the ON AIR light box is furniture.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

const SKINS = { abandoned: 0.55, ransacked: 0.45 };
// A station's spares: steel boxes and toolboxes, a crate now and then; no barrels.
const STATION_CONTAINERS = {
  [ContainerSite.INTERIOR_WALL]: {
    [ContainerType.METAL_BOX]: 1.4, [ContainerType.TOOLBOX]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.4,
    [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
  },
};

// The transmitter hall: the transmitter floor — banks of transmitter cabinets along the walls and down the middle,
// switchgear and racks, cable runs taped across the floor — and the engineer's control room through a pier's gap (the
// console, the duty desk, the tape drive, the logs). The last engineer's log is pinned up by the console.
export const broadcastTransmitterHallInteriors = {
  seedSalt: 0xB2C1,
  rooms: [],
  mirrorChance: 0.5,
  skins: SKINS,
  walls: { floor: { 'military-block': 0.7, concrete: 0.3 }, control: { 'military-block': 0.8, 'drywall-commercial': 0.2 } },
  floorSet: 'broadcast-transmitter-hall',
  furnitureSet: 'broadcast-transmitter-hall',
  lore: [
    { decor: 'frequency_chart', zone: 'control', skin: 'abandoned' },
    { decor: 'frequency_chart_torn', zone: 'control', skin: 'ransacked' },
    { decor: 'transmission_log', zone: 'control' },
    { decor: 'emergency_poster', zone: 'floor' },
  ],
  decor: {
    chance: 0.45,
    kinds: {
      cable_tray: 0.4, cable_tray_sagging: 0.03, vent: 0.12, window_high: 0.2, window_high_boarded: 0.05,
      window_high_broken: 0.03, calendar: 0.03, wall_clock: 0.04, stain: 0.08, crack: 0.05, pipe: 0.06,
    },
    runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, cable_tray: 0.6, cable_tray_sagging: 12, blood_symbol: 1 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: STATION_CONTAINERS,
  containerZones: { control: 1.5, floor: 0.6 },
  floorplans: [
    {
      name: 'transmitter-hall', width: 17, height: 10, exitX: 5,
      piers: [{ x: 11, gap: [4, 5] }], partitions: [],
      zones: { floor: { x: 1, y: 1, w: 10, h: 8 }, control: { x: 12, y: 1, w: 4, h: 8 } },
    },
    {
      name: 'transmitter-hall-wide', width: 19, height: 10, exitX: 6,
      piers: [{ x: 13, gap: [5, 6] }], partitions: [],
      zones: { floor: { x: 1, y: 1, w: 12, h: 8 }, control: { x: 14, y: 1, w: 4, h: 8 } },
    },
  ],
};

// The studio wing: the control room by the door (the mixing console, the cart racks, the tape-reel shelves), and through
// the partition's doorway Studio A — the presenter's desk with its boom mic, guest mics on stands, the ON AIR light box
// still lit on the backup generator. The night jock's scrawled last words on the studio wall.
export const broadcastStudioInteriors = {
  seedSalt: 0xB2C2,
  rooms: [],
  mirrorChance: 0.5,
  skins: SKINS,
  walls: { control: { 'drywall-commercial': 0.7, 'drywall-painted': 0.3 }, booth: { 'drywall-commercial': 0.6, 'drywall-painted': 0.4 } },
  floorSet: 'broadcast-studio',
  furnitureSet: 'broadcast-studio',
  lore: [
    { decor: 'last_words', zone: 'booth' },
    { decor: 'wall_clock', zone: 'control' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      wall_clock: 0.06, poster: 0.12, motivational_poster: 0.06, corkboard: 0.08, whiteboard: 0.06, outlet: 0.05,
      light_switch: 0.04, window_blinds: 0.25, stain: 0.08, crack: 0.04,
    },
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 4, crack: 3, corkboard: 0.3, corkboard_torn: 4, window_blinds: 0.5, window_blinds_broken: 5, blood_symbol: 1 } },
  weathered: { abandoned: 0.2, ransacked: 0.35 },
  weatheredFloor: { abandoned: 0.1, ransacked: 0.2 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
  containerTypes: STATION_CONTAINERS,
  containerZones: { control: 1, booth: 1 },
  floorplans: [
    // Studio A across the back, through a doorway at the partition's east end.
    {
      name: 'studio-deep', width: 14, height: 11, exitX: 4,
      piers: [],
      partitions: [{ row: 6, from: 'west', to: 9 }],
      zones: { control: { x: 1, y: 1, w: 12, h: 5 }, booth: { x: 1, y: 6, w: 12, h: 4 } },
    },
    // Studio A down one side, through the pier's gap.
    {
      name: 'studio-side', width: 15, height: 10, exitX: 4,
      piers: [{ x: 8, gap: [5, 6] }], partitions: [],
      zones: { control: { x: 1, y: 1, w: 7, h: 8 }, booth: { x: 9, y: 1, w: 5, h: 8 } },
    },
  ],
};

// The generator shed: one ribbed-steel room — the standby generator (running or seized), the switchgear and the gauge
// panel, the spare-parts crates, the valve on the day tank's line.
export const broadcastGeneratorShedInteriors = {
  seedSalt: 0xB2C3,
  rooms: [],
  mirrorChance: 0.5,
  skins: SKINS,
  walls: { shed: { concrete: 0.6, 'military-block': 0.4 } },
  floorSet: 'broadcast-generator-shed',
  furnitureSet: 'broadcast-generator-shed',
  lore: [{ decor: 'checklist', zone: 'shed' }],
  decor: {
    chance: 0.4,
    kinds: { vent: 0.2, pipe: 0.15, window_high: 0.1, window_high_boarded: 0.05, stain: 0.15, crack: 0.08 },
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 3, crack: 3, window_high_boarded: 4 } },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BOX]: 0.8, [ContainerType.METAL_BARREL]: 0.4,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.CARDBOARD_BOX_PILE]: 0,
    },
  },
  floorplans: [
    { name: 'shed', width: 9, height: 7, exitX: 4, piers: [], partitions: [], zones: { shed: { x: 1, y: 1, w: 7, h: 5 } } },
    { name: 'shed-long', width: 10, height: 7, exitX: 4, piers: [], partitions: [], zones: { shed: { x: 1, y: 1, w: 8, h: 5 } } },
  ],
};
