// Building interiors — Hollis County Airport (`.dev/features/AIRPORT-AIRFIELD-DESIGN.md`): the house kinds behind the
// `buildings-airport` / `buildings-airfield` doors (`CONFIG.buildings.sheets[*].interiorKinds`), none rolled by a chunk.
// No new wall or floor material: drywall-commercial / glass / clinical in the terminal, military-block and glass in the
// tower, corrugated / quonset-olive in the hangars, bunker-concrete in the shelter, military-block at the gate.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

const ABANDONED_RANSACKED = { abandoned: 0.5, ransacked: 0.5 };

// The terminal (northDepth 1, a tall hall): the check-in hall behind the glass vestibule door (counters along its
// north wall, queue stanchions, the flight-info pylons), the baggage claim west of it through one pier's gap
// (carousels, trolleys, abandoned luggage), security east through a glass pier (the X-ray belt, the walk-through
// detector) and the departure lounge behind security's partition doorway (gate podium, seat rows).
export const airportTerminalInteriors = {
  seedSalt: 0xA1F0,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: ABANDONED_RANSACKED,
  walls: {
    checkin: { 'drywall-commercial': 1 },
    baggage: { 'drywall-commercial': 0.6, 'cinderblock-painted': 0.4 },
    security: { 'drywall-commercial': 0.6, clinical: 0.4 },
    lounge: { 'drywall-commercial': 0.5, glass: 0.5 },
  },
  floorSet: 'airport-terminal',
  furnitureSet: 'airport-terminal',
  // The departures board's row of world clocks over check-in, the evacuation notice taped up by the town, the
  // checkpoint window into security, the last flights' clock stopped in the lounge.
  lore: [
    { decor: 'clocks_row', zone: 'checkin', skin: 'abandoned' },
    { decor: 'clocks_row_stopped', zone: 'checkin', skin: 'ransacked' },
    { decor: 'evacuation_notice', zone: 'checkin', skin: 'abandoned' },
    { decor: 'evacuation_notice_torn', zone: 'checkin', skin: 'ransacked' },
    { decor: 'checkpoint_window', zone: 'security' },
    { decor: 'wall_clock', zone: 'lounge' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      window_storefront: 0.25, window_storefront_boarded: 0.06, office_directory: 0.05, emergency_poster: 0.04, health_poster: 0.02,
      waiting_room_tv: 0.04, waiting_room_tv_smashed: 0.02, wall_clock: 0.03, vent: 0.08, stain: 0.1, crack: 0.05, extinguisher: 0.04,
    },
    zones: {
      baggage: { kinds: { window_storefront: 0.2, waiting_room_tv: 0, waiting_room_tv_smashed: 0, office_directory: 0.5 } },
      security: { kinds: { window_storefront: 0, window_storefront_boarded: 0, waiting_room_tv: 0, waiting_room_tv_smashed: 0, emergency_poster: 3 } },
      lounge: { chance: 0.5, kinds: { window_storefront: 2, waiting_room_tv: 3, waiting_room_tv_smashed: 2 } },
    },
    runs: [{ kinds: ['window_storefront', 'window_storefront_boarded'], extend: 0.8 }],
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 3, crack: 3, window_storefront: 0.4, window_storefront_boarded: 6, waiting_room_tv: 0.3, waiting_room_tv_smashed: 6, blood_symbol: 2 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  // Travellers' leavings: cartons, steel boxes, the odd supply crate the army flew in.
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.8, [ContainerType.SUPPLY_CRATE_STACK]: 0.5,
      [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.AMMO_CRATE_STACK]: 0,
    },
  },
  containerZones: { baggage: 2, lounge: 1, checkin: 0.6, security: 0.4 },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. West to east: baggage claim, the check-in
  // hall with the door, security over the lounge (one glass pier gap opens on security, its partition doorway on
  // the lounge).
  floorplans: [
    {
      name: 'terminal', width: 28, height: 14, exitX: 13,
      piers: [{ x: 7, gap: [8, 9] }, { x: 20, gap: [4, 5], material: 'glass' }],
      partitions: [{ row: 7, from: 'east', to: 23 }],
      zones: {
        baggage: { x: 1, y: 2, w: 6, h: 11 }, checkin: { x: 8, y: 2, w: 12, h: 11 },
        security: { x: 21, y: 2, w: 6, h: 5 }, lounge: { x: 21, y: 7, w: 6, h: 6 },
      },
    },
    {
      name: 'terminal-wide', width: 30, height: 14, exitX: 14,
      piers: [{ x: 7, gap: [8, 9] }, { x: 21, gap: [4, 5], material: 'glass' }],
      partitions: [{ row: 7, from: 'east', to: 24 }],
      zones: {
        baggage: { x: 1, y: 2, w: 6, h: 11 }, checkin: { x: 8, y: 2, w: 13, h: 11 },
        security: { x: 22, y: 2, w: 7, h: 5 }, lounge: { x: 22, y: 7, w: 7, h: 6 },
      },
    },
  ],
};

// The control tower's ground floor (the ops room: the duty desk, radio racks, files) and the concrete stair up to
// the cab (`levels`).
export const airportTowerInteriors = {
  seedSalt: 0xA1F1,
  rooms: [],
  mirrorChance: 0.5,
  skins: ABANDONED_RANSACKED,
  walls: { ops: { 'military-block': 0.6, 'drywall-commercial': 0.4 } },
  floorSet: 'airport-tower',
  furnitureSet: 'airport-tower',
  levels: [{ link: 'stairs-up', kind: 'airport-tower-cab', zone: 'ops', name: 'Tower Cab', backZone: 'cab', inheritSkin: true, style: 'concrete' }],
  lore: [
    { decor: 'frequency_chart', zone: 'ops', skin: 'abandoned' },
    { decor: 'frequency_chart_torn', zone: 'ops', skin: 'ransacked' },
    { decor: 'sign_out_board', zone: 'ops' },
  ],
  decor: {
    chance: 0.4,
    kinds: {
      cable_tray: 0.3, transmission_log: 0.06, window_high: 0.15, window_high_broken: 0.03, wall_map: 0.04, calendar: 0.03,
      vent: 0.08, stain: 0.08, crack: 0.05, extinguisher: 0.03,
    },
    runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 4, crack: 3, window_high_broken: 6, window_high: 0.5, transmission_log: 0.4 } },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.METAL_TALL_CABINET]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.5,
      [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    // Wide enough that the stair slot finds a north-run column clear of the door and the lore.
    { name: 'tower-ops', width: 13, height: 8, exitX: 3, piers: [], partitions: [], zones: { ops: { x: 1, y: 1, w: 11, h: 6 } } },
    { name: 'tower-ops-wide', width: 14, height: 8, exitX: 3, piers: [], partitions: [], zones: { ops: { x: 1, y: 1, w: 12, h: 6 } } },
  ],
};

// The tower cab (the `airport-tower` kind's `stairs-up` level): one glass room — a ring of ATC consoles, the radar
// scope, the light gun and the binoculars at the glass, the flight-strip board ("all traffic hold — Ridgeway
// priority"), the stair well back down (`stairs_down`, a floor link in `cab`).
export const airportTowerCabInteriors = {
  seedSalt: 0xA1F2,
  rooms: [],
  mirrorChance: 0.5,
  skins: ABANDONED_RANSACKED,
  walls: { cab: { glass: 1 } },
  floorSet: 'airport-tower',
  furnitureSet: 'airport-tower-cab',
  lore: [{ decor: 'clocks_row', zone: 'cab', skin: 'abandoned' }, { decor: 'clocks_row_stopped', zone: 'cab', skin: 'ransacked' }],
  decor: {
    chance: 0.7,
    kinds: { observation_window: 1, observation_window_broken: 0.15, frequency_chart: 0.05, cable_tray: 0.05, stain: 0.04 },
    runs: [{ kinds: ['observation_window', 'observation_window_broken'], extend: 0.9 }],
  },
  skinDecor: { abandoned: {}, ransacked: { observation_window: 0.6, observation_window_broken: 6, stain: 3 } },
  weathered: { abandoned: 0.2, ransacked: 0.35 },
  weatheredFloor: { abandoned: 0.1, ransacked: 0.2 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0.4,
      [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.AMMO_CRATE_STACK]: 0,
    },
  },
  floorplans: [
    { name: 'tower-cab', width: 12, height: 9, exitX: 5, piers: [], partitions: [], zones: { cab: { x: 1, y: 1, w: 10, h: 7 } } },
  ],
};

// The hangars (the barrel-vault and the arch hangar, northDepth 1): one big bay round a jet or a helicopter on jacks,
// its engine on a stand, tool carts and parts racks; a stores room behind a pier. The hardened aircraft shelter: a
// bare concrete bay of bomb carts and trailers, the burnt jet that crashed in, ammo pallets.
export const airportHangarInteriors = {
  seedSalt: 0xA1F3,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: ABANDONED_RANSACKED,
  walls: {
    bay: { corrugated: 0.55, 'quonset-olive': 0.45 },
    stores: { cinderblock: 0.6, corrugated: 0.4 },
    shelter: { 'bunker-concrete': 1 },
  },
  floorSet: 'airport-hangar',
  furnitureSet: 'airport-hangar',
  lore: [{ decor: 'safety_first', zone: 'bay', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'bay', skin: 'ransacked' }],
  decor: {
    chance: 0.35,
    kinds: {
      window_clerestory: 0.2, window_clerestory_broken: 0.05, hoist_chain: 0.06, hoist_chain_tall: 0.03, extinguisher: 0.04, hearing_protection_sign: 0.03,
      propaganda_poster: 0.03, arch_rib: 0.12, louvre_vent: 0.06, vent: 0.06, stain: 0.12, crack: 0.05, pipe: 0.04,
    },
    zones: {
      stores: { kinds: { window_clerestory: 0, window_clerestory_broken: 0, hoist_chain: 0, hoist_chain_tall: 0, arch_rib: 0 } },
      shelter: {
        chance: 0.3,
        kinds: { window_clerestory: 0, window_clerestory_broken: 0, propaganda_poster: 0, arch_rib: 0, louvre_vent: 0, hoist_chain_tall: 0, blast_scar: 3, bullet_pocks: 2, warning_signs: 2 },
      },
    },
    runs: [{ kinds: ['window_clerestory', 'window_clerestory_broken'], extend: 0.8 }],
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 3, crack: 3, window_clerestory: 0.4, window_clerestory_broken: 6, propaganda_poster: 0.3, bullet_pocks: 3 } },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_CRATE]: 0.7, [ContainerType.METAL_BARREL]: 0.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.6,
      [ContainerType.AMMO_CRATE_STACK]: 0.4, [ContainerType.METAL_BOX]: 0.5, [ContainerType.WOODEN_BARREL]: 0,
    },
  },
  containerZones: { stores: 3, bay: 1 },
  floorplans: [],
  kindFloorplans: {
    // Rows 0-1 are the tall back wall. The bay wide enough for a fighter on its ring of open floor.
    'airport-hangar': [
      { name: 'hangar', width: 18, height: 13, exitX: 4, piers: [{ x: 14, gap: [8, 9] }], partitions: [],
        zones: { bay: { x: 1, y: 2, w: 13, h: 10 }, stores: { x: 15, y: 2, w: 2, h: 10 } } },
      { name: 'hangar-wide', width: 20, height: 13, exitX: 4, piers: [{ x: 15, gap: [8, 9] }], partitions: [],
        zones: { bay: { x: 1, y: 2, w: 14, h: 10 }, stores: { x: 16, y: 2, w: 3, h: 10 } } },
    ],
    'airport-shelter': [
      { name: 'shelter', width: 17, height: 12, exitX: 8, piers: [], partitions: [], zones: { shelter: { x: 1, y: 2, w: 15, h: 9 } } },
    ],
  },
};

// The MP gatehouse: the post (the MP desk and its gate log, the weapons rack, the radio) and the holding cell behind
// a barred pier.
export const airportGatehouseInteriors = {
  seedSalt: 0xA1F4,
  rooms: [],
  mirrorChance: 0.5,
  skins: ABANDONED_RANSACKED,
  walls: { post: { 'military-block': 1 }, cell: { 'military-block': 1 } },
  floorSet: 'airport-gatehouse',
  furnitureSet: 'airport-gatehouse',
  lore: [{ decor: 'custody_log', zone: 'post' }, { decor: 'sign_out_board', zone: 'post' }],
  decor: {
    chance: 0.4,
    kinds: {
      window_high: 0.2, window_high_boarded: 0.05, window_barred: 0.1, wanted_posters: 0.04, propaganda_poster: 0.05, duty_roster: 0.06,
      vent: 0.06, stain: 0.1, crack: 0.05,
    },
    zones: { cell: { kinds: { window_high: 0, window_high_boarded: 0, wanted_posters: 0, propaganda_poster: 0, duty_roster: 0, window_barred: 3, scratch_marks: 2 } } },
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 4, crack: 3, window_high_boarded: 6, window_high: 0.5, blood_symbol: 2, bullet_pocks: 3 } },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.AMMO_CRATE_STACK]: 1, [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.5,
      [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  containerZones: { post: 2, cell: 0.2 },
  floorplans: [
    { name: 'gatehouse', width: 12, height: 8, exitX: 3, piers: [{ x: 8, gap: [3, 4], material: 'cage' }], partitions: [],
      zones: { post: { x: 1, y: 1, w: 7, h: 6 }, cell: { x: 9, y: 1, w: 2, h: 6 } } },
  ],
};
