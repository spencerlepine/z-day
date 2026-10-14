// Building interiors — infirmary, clinic, morgue.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Infirmary interiors (Military base): a house kind no chunk rolls — no military infirmary building is
// shipped, so nothing leads in (the Town Center `buildings-clinics` sheet now leads into the clinic). The same keys as `houseInteriors`; a FLAT-suite of the long
// `ward` (bed / cot rows, privacy curtains) by the door, the `exam` room through a pier gap, and on the long
// plan the `isolation` (quarantine) room under it through a partition doorway. Its medical floor / wall
// decor / furniture sets are THE shared medical sets (the clinic and the lab reuse them).
export const infirmaryInteriors = {
  seedSalt: 0x1F12,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.35, quarantine: 0.2 },
  walls: {
    ward: { clinical: 0.7, 'military-block': 0.3 },
    exam: { clinical: 1 },
    isolation: { clinical: 0.7, concrete: 0.3 },
  },
  floorSet: 'infirmary',
  furnitureSet: 'infirmary',
  // The first-aid station in the ward (looted when ransacked), the eye chart in the exam room, and the
  // lab-experiment breadcrumb: a QUARANTINE notice on the isolation room's partition (torn when
  // ransacked), and on the ward's north run too when the base was sealed under quarantine.
  lore: [
    { decor: 'first_aid_station', zone: 'ward', skin: 'abandoned' },
    { decor: 'first_aid_station', zone: 'ward', skin: 'quarantine' },
    { decor: 'first_aid_station_looted', zone: 'ward', skin: 'ransacked' },
    { decor: 'quarantine_notice', zone: 'ward', skin: 'quarantine' },
    { decor: 'health_poster', zone: 'ward' },
    { decor: 'eye_chart', zone: 'exam' },
    { decor: 'quarantine_notice', zone: 'isolation', wall: 'partition', skin: 'abandoned' },
    { decor: 'quarantine_notice', zone: 'isolation', wall: 'partition', skin: 'quarantine' },
    { decor: 'quarantine_notice_torn', zone: 'isolation', wall: 'partition', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.45,
    kinds: {
      curtain_rail: 0.8, curtain_rail_open: 0.1, curtain_rail_torn: 0.02, first_aid_station: 0.03,
      first_aid_station_looted: 0.01, anatomy_poster: 0.03, eye_chart: 0.01, quarantine_notice: 0.01,
      quarantine_notice_torn: 0.005, biohazard_sign: 0.01, window_high: 0.2, window_high_boarded: 0.05,
      window_high_broken: 0.03, health_poster: 0.05, vent: 0.08, stain: 0.12, crack: 0.05,
    },
    // The privacy curtain runs on along its rail between the cots, its ends at the stops.
    runs: [{ kinds: ['curtain_rail'], extend: 0.8, west: 'curtain_rail_west', east: 'curtain_rail_east', single: 'curtain_rail_single' }],
    zones: {
      exam: { kinds: { curtain_rail: 0.4, curtain_rail_open: 1.5, anatomy_poster: 5, eye_chart: 0, window_high: 0.5 } },
      isolation: {
        kinds: {
          curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, anatomy_poster: 0, eye_chart: 0, first_aid_station: 0.5,
          biohazard_sign: 12, quarantine_notice: 6, quarantine_notice_torn: 6, window_high: 0.3, health_poster: 0, vent: 2, stain: 2,
        },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, curtain_rail: 0.4,
      curtain_rail_open: 2, curtain_rail_torn: 14, first_aid_station: 0.2, first_aid_station_looted: 6,
      quarantine_notice: 0.3, quarantine_notice_torn: 6,
    },
    quarantine: { stain: 2, window_high_boarded: 8, window_high: 0.3, biohazard_sign: 8, quarantine_notice: 5, curtain_rail_open: 0.5 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, quarantine: 0.35 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25, quarantine: 0.2 },
  doorTrim: true,
  // Medical stores: metal boxes, supply crates, cartons of dressings; no barrels.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.FIRST_AID_KIT]: 0.4, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.8,
      [ContainerType.AMMO_CRATE_STACK]: 0.15, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  floorplans: [
    {
      name: 'infirmary', width: 17, height: 10, exitX: 5,
      piers: [{ x: 11, gap: [3, 4] }],
      partitions: [],
      zones: { ward: { x: 1, y: 1, w: 10, h: 8 }, exam: { x: 12, y: 1, w: 4, h: 8 } },
    },
    {
      name: 'infirmary-long', width: 19, height: 10, exitX: 6,
      piers: [{ x: 13, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'east', to: 15 }],
      zones: { ward: { x: 1, y: 1, w: 12, h: 8 }, exam: { x: 14, y: 1, w: 4, h: 4 }, isolation: { x: 14, y: 5, w: 4, h: 4 } },
    },
  ],
};

// Medical clinic interiors (Downtown): a house kind no chunk rolls — the Town Center `buildings-clinics`
// sheet leads in (`interiorKind: 'clinic'`). The same keys as `houseInteriors`; a FLAT-suite in four bays
// split by three piers: the `waiting` room (reception desk, chair rows) by the door, the operating room
// (`surgery`) and the `pharmacy` closet (the loot room) behind it off one pier gap, a `corridor` off the
// other leading on to the `exam` / `exam2` rooms. Reuses THE shared medical sets. Stairs down from the
// corridor to the morgue basement (`levels`, `CONFIG.morgueInteriors`).
export const clinicInteriors = {
  seedSalt: 0xC71C,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.4, quarantine: 0.15 },
  walls: {
    waiting: { clinical: 0.5, 'drywall-commercial': 0.3, 'cinderblock-painted': 0.2 },
    corridor: { clinical: 1 },
    exam: { clinical: 1 },
    exam2: { clinical: 1 },
    surgery: { clinical: 1 },
    pharmacy: { clinical: 0.6, cinderblock: 0.4 },
  },
  floorSet: 'clinic',
  furnitureSet: 'clinic',
  // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
  levels: [{ link: 'stairs-down', kind: 'morgue', zone: 'corridor', chance: 0.75, name: 'Morgue', style: 'concrete', inheritSkin: true }],
  // The check-in window and the first-aid station in the waiting room (smashed / looted when ransacked, a
  // QUARANTINE notice when the town sealed it), the scrub sink and X-ray lightbox in the operating room
  // (dead when ransacked), the eye chart and a room sign in the exam room, an anatomy chart on the second
  // exam room's partition, the green cross on the pharmacy closet's.
  lore: [
    { decor: 'first_aid_station', zone: 'waiting', skin: 'abandoned' },
    { decor: 'first_aid_station_looted', zone: 'waiting', skin: 'ransacked' },
    { decor: 'quarantine_notice', zone: 'waiting', skin: 'quarantine' },
    { decor: 'reception_window', zone: 'waiting', skin: 'abandoned' },
    { decor: 'reception_window', zone: 'waiting', skin: 'quarantine' },
    { decor: 'reception_window_broken', zone: 'waiting', skin: 'ransacked' },
    { decor: 'scrub_sink', zone: 'surgery' },
    { decor: 'x_ray_viewer', zone: 'surgery', skin: 'abandoned' },
    { decor: 'x_ray_viewer', zone: 'surgery', skin: 'quarantine' },
    { decor: 'x_ray_viewer_dark', zone: 'surgery', skin: 'ransacked' },
    { decor: 'eye_chart', zone: 'exam' },
    { decor: 'exam_room_sign', zone: 'exam' },
    { decor: 'anatomy_poster', zone: 'exam2', wall: 'partition' },
    { decor: 'pharmacy_cross', zone: 'pharmacy', wall: 'partition' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      curtain_rail: 0.3, curtain_rail_open: 0.1, curtain_rail_torn: 0.01, anatomy_poster: 0.04, health_poster: 0.06,
      biohazard_sign: 0.01, first_aid_station: 0.02, first_aid_station_looted: 0.01, quarantine_notice: 0.005,
      quarantine_notice_torn: 0.005, exam_room_sign: 0.03, x_ray_viewer: 0.02, x_ray_viewer_dark: 0.01,
      waiting_room_tv: 0.02, waiting_room_tv_smashed: 0.01, clinic_hours_sign: 0.02, scrub_sink: 0.005,
      window_blinds: 0.12, window_blinds_broken: 0.03, vent: 0.08, stain: 0.1, crack: 0.05,
    },
    runs: [{ kinds: ['curtain_rail'], extend: 0.8, west: 'curtain_rail_west', east: 'curtain_rail_east', single: 'curtain_rail_single' }],
    zones: {
      waiting: {
        chance: 0.55,
        kinds: {
          curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, anatomy_poster: 0, exam_room_sign: 0, x_ray_viewer: 0,
          x_ray_viewer_dark: 0, scrub_sink: 0, waiting_room_tv: 10, waiting_room_tv_smashed: 8, clinic_hours_sign: 8, health_poster: 2,
        },
      },
      corridor: {
        kinds: {
          curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, window_blinds: 0, window_blinds_broken: 0, waiting_room_tv: 0,
          waiting_room_tv_smashed: 0, clinic_hours_sign: 0, x_ray_viewer: 0, x_ray_viewer_dark: 0, scrub_sink: 0, exam_room_sign: 8, health_poster: 2,
        },
      },
      exam: { kinds: { anatomy_poster: 3, x_ray_viewer: 1.5, waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, scrub_sink: 0 } },
      exam2: { kinds: { anatomy_poster: 3, x_ray_viewer: 1.5, exam_room_sign: 2, waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, scrub_sink: 0 } },
      surgery: {
        kinds: {
          curtain_rail: 0.3, curtain_rail_open: 0.3, window_blinds: 0, window_blinds_broken: 0, health_poster: 0, exam_room_sign: 0,
          waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, biohazard_sign: 6, first_aid_station: 2, x_ray_viewer: 2, scrub_sink: 0,
        },
      },
      pharmacy: {
        kinds: {
          curtain_rail: 0, curtain_rail_open: 0, curtain_rail_torn: 0, window_blinds: 0, window_blinds_broken: 0, anatomy_poster: 0, exam_room_sign: 0,
          waiting_room_tv: 0, waiting_room_tv_smashed: 0, clinic_hours_sign: 0, x_ray_viewer: 0, x_ray_viewer_dark: 0, scrub_sink: 0,
          health_poster: 4, biohazard_sign: 3, stain: 1.5,
        },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_blinds: 0.5, window_blinds_broken: 5, curtain_rail: 0.5, curtain_rail_open: 2, curtain_rail_torn: 12,
      first_aid_station: 0.2, first_aid_station_looted: 6, quarantine_notice_torn: 4, x_ray_viewer: 0.3, x_ray_viewer_dark: 5,
      waiting_room_tv: 0.3, waiting_room_tv_smashed: 6,
    },
    quarantine: { stain: 2, biohazard_sign: 8, quarantine_notice: 6, quarantine_notice_torn: 2, curtain_rail_open: 0.5, window_blinds_broken: 2 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, quarantine: 0.35 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25, quarantine: 0.2 },
  // The OR's double swing doors on the pier beside its gap, the pharmacy's raised security grille on its
  // partition doorway (`doorTrim.zones`); door casings everywhere else.
  doorTrim: {
    front: 'door_trim', partition: 'door_trim',
    zones: { surgery: { pier: 'or_doors' }, pharmacy: { partition: 'pharmacy_shutter' } },
  },
  // Clinic stores: steel boxes, cartons of dressings, supply crates; no barrels or ammo.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.FIRST_AID_KIT]: 0.4, [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6,
      [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the pharmacy, supply crates there (`containerZones` / `containerZoneTypes`).
  containerZones: { pharmacy: 4, corridor: 0.5, waiting: 0.5 },
  containerZoneTypes: { pharmacy: { [ContainerType.SUPPLY_CRATE_STACK]: 1.4 } },
  // West to east: surgery over the pharmacy (one pier gap opens on both, the partition doorway right
  // inside it), the waiting room with the door, the corridor, the two exam rooms (the same trick).
  floorplans: [
    {
      name: 'clinic', width: 24, height: 11, exitX: 10,
      piers: [{ x: 6, gap: [5, 6] }, { x: 14, gap: [3, 4] }, { x: 17, gap: [5, 6] }],
      partitions: [{ row: 6, from: 'west', to: 4 }, { row: 6, from: 'east', to: 19 }],
      zones: {
        surgery: { x: 1, y: 1, w: 5, h: 5 }, pharmacy: { x: 1, y: 6, w: 5, h: 4 }, waiting: { x: 7, y: 1, w: 7, h: 9 },
        corridor: { x: 15, y: 1, w: 2, h: 9 }, exam: { x: 18, y: 1, w: 5, h: 5 }, exam2: { x: 18, y: 6, w: 5, h: 4 },
      },
    },
    {
      name: 'clinic-wide', width: 26, height: 12, exitX: 11,
      piers: [{ x: 7, gap: [6, 7] }, { x: 16, gap: [3, 4] }, { x: 19, gap: [5, 6] }],
      partitions: [{ row: 7, from: 'west', to: 5 }, { row: 6, from: 'east', to: 21 }],
      zones: {
        surgery: { x: 1, y: 1, w: 6, h: 6 }, pharmacy: { x: 1, y: 7, w: 6, h: 4 }, waiting: { x: 8, y: 1, w: 8, h: 10 },
        corridor: { x: 17, y: 1, w: 2, h: 10 }, exam: { x: 20, y: 1, w: 5, h: 5 }, exam2: { x: 20, y: 6, w: 5, h: 5 },
      },
    },
  ],
};

// Clinic morgue (the clinic basement, MULTI-LEVEL): a house kind reached only down the clinic's stairs
// (`clinicInteriors.levels`). wh1, cold and dark: the autopsy room (`morgue`, the body-drawer cold wall
// on its north run), and in the larger plan a walk-in `cooler` behind a pier.
export const morgueInteriors = {
  seedSalt: 0x3062,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.4, quarantine: 0.15 },
  walls: { morgue: { clinical: 1 }, cooler: { clinical: 0.6, steel: 0.4 } },
  floorSet: 'morgue',
  furnitureSet: 'morgue',
  lore: [
    { decor: 'body_drawers', zone: 'morgue', skin: 'abandoned' },
    { decor: 'body_drawers_open', zone: 'morgue', skin: 'abandoned' },
    { decor: 'body_drawers_bloodied', zone: 'morgue', skin: 'ransacked' },
    { decor: 'body_drawers_open', zone: 'morgue', skin: 'ransacked' },
    { decor: 'body_drawers', zone: 'morgue', skin: 'quarantine' },
    { decor: 'quarantine_notice', zone: 'morgue', skin: 'quarantine' },
    { decor: 'morgue_sign', zone: 'morgue' },
    { decor: 'scrub_sink', zone: 'morgue' },
    { decor: 'frost_creep', zone: 'cooler' },
  ],
  decor: {
    chance: 0.6,
    kinds: {
      body_drawers: 0.4, body_drawers_open: 0.08, body_drawers_bloodied: 0.02, frost_creep: 0.04, bare_bulb: 0.05, bare_bulb_out: 0.06,
      biohazard_sign: 0.03, x_ray_viewer: 0.02, x_ray_viewer_dark: 0.02, vent: 0.06, stain: 0.12, crack: 0.05,
    },
    zones: { cooler: { kinds: { frost_creep: 8, body_drawers: 1.5, x_ray_viewer: 0, x_ray_viewer_dark: 0, biohazard_sign: 0.5 } } },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, x_ray_viewer: 0.3, x_ray_viewer_dark: 4, body_drawers: 0.5, body_drawers_open: 4, body_drawers_bloodied: 10, bare_bulb: 0.3, bare_bulb_out: 4 },
    quarantine: { stain: 2, biohazard_sign: 8, quarantine_notice: 6, body_drawers_bloodied: 4 },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5, quarantine: 0.4 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3, quarantine: 0.25 },
  doorTrim: { front: 'door_trim' },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.4,
      [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  floorplans: [
    { name: 'morgue', width: 13, height: 8, exitX: 3, piers: [], partitions: [],
      zones: { morgue: { x: 1, y: 1, w: 11, h: 6 } } },
    { name: 'morgue-suite', width: 15, height: 9, exitX: 3, piers: [{ x: 10, gap: [3, 4] }], partitions: [],
      zones: { morgue: { x: 1, y: 1, w: 9, h: 7 }, cooler: { x: 11, y: 1, w: 3, h: 7 } } },
  ],
};
