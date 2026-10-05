// `CONFIG.floorSets` — police station, evidence room, fire station, fire dorm.

export const CIVIC_FLOORS = {
  // The police station (`CONFIG.policeInteriors`): government-green linoleum lobby and bullpen (the
  // ranger station's `linoleum-green`), bare concrete armory and cell block; a mat inside the door,
  // boot prints and paper tracked through, blood and glass once it's been ransacked.
  police: {
    seedSalt: 0x9F18,
    zones: {
      lobby: { 'linoleum-green': 0.85, 'vinyl-plain': 0.15 },
      bullpen: { 'linoleum-green': 1 },
      armory: { 'concrete-floor': 1 },
      cells: { 'concrete-floor': 1 },
    },
    fallback: 'linoleum-green',
    variants: {
      default: [0.42, 0.2, 0.16, 0.12, 0.1],
      ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
    },
    doormat: {
      sheet: 'storefront-floor-decals', offsetY: 1,
      chance: { default: 0.75 },
      kinds: { default: { doormat_worn: 0.6, doormat: 0.4 } },
    },
    decals: {
      sheet: 'floor-stains',
      chance: { default: 0.06, ransacked: 0.15 },
      kinds: {
        default: { boot_prints: 3, paper: 2.5, water_stain: 2, grime: 1.5, water_stain_large: 0.5, plaster: 0.5 },
        ransacked: { paper: 3, boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1, plaster: 1, soot: 0.5 },
      },
      byZone: {
        bullpen: { paper: 2 },
        armory: { paper: 0.2, grime: 2, boot_prints: 1.5 },
        cells: { paper: 0.2, grime: 3, water_stain: 2, blood: 1.5, crumbs: 1 },
      },
    },
  },
  // The police evidence room (`CONFIG.evidenceRoomInteriors`, down the station's stairs): the `intake` room's
  // institutional linoleum or bare slab, the caged `lockup` concrete; case files, bags and tags spilt off the
  // shelves, the ransacked skin's broken seals, scene photos, evidence tents and the 2x2 chalk outline.
  'evidence-room': {
    seedSalt: 0xF1E7,
    zones: { intake: { 'linoleum-green': 0.6, 'concrete-floor': 0.4 }, lockup: { 'concrete-floor': 1 } },
    fallback: 'concrete-floor',
    variants: {
      default: [0.4, 0.2, 0.16, 0.12, 0.12],
      ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
    },
    stamps: {
      sheet: 'lower-level-floor-decals',
      zones: { default: { intake: 0.1 }, ransacked: { intake: 0.45 } },
      kinds: { default: { chalk_outline: 1 } },
    },
    decals: [
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.05, ransacked: 0.12 },
        kinds: {
          default: { case_files: 2.5, evidence_tag: 2, evidence_bag: 1.5, polaroids: 0.8, evidence_marker: 0.5, broken_seal: 0.4 },
          ransacked: { case_files: 3, broken_seal: 2.5, evidence_bag: 2.5, evidence_tag: 2, polaroids: 2, evidence_marker: 1.5 },
        },
        byZone: {
          intake: { case_files: 1.5, polaroids: 1.5 },
          lockup: { case_files: 0.4, polaroids: 0.4, evidence_bag: 1.5, evidence_tag: 1.5, broken_seal: 1.5 },
        },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.06, ransacked: 0.12 },
        kinds: {
          default: { grime: 3, water_stain: 2.5, boot_prints: 2, paper: 2, water_stain_large: 0.8, plaster: 0.5 },
          ransacked: { paper: 3, boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1, plaster: 1 },
        },
        byZone: { lockup: { paper: 0.3, grime: 1.5 } },
      },
      {
        sheet: 'armory-floor-decals',
        chance: { default: 0.03, ransacked: 0.06 },
        kinds: {
          default: { anchor_bolts: 1, loose_rounds: 1, ammo_carton: 1, oil_rag: 0.5 },
          ransacked: { loose_rounds: 2.5, ammo_carton: 2, stripper_clip: 1, anchor_bolts: 1, oil_rag: 0.5 },
        },
        byZone: { intake: { anchor_bolts: 0, loose_rounds: 0, ammo_carton: 0, stripper_clip: 0, oil_rag: 0 } },
      },
    ],
  },
  // The fire station's upstairs dorm (`fireDormInteriors`): the bunk room's green linoleum, boot prints,
  // paper and a bedsheet dragged off a bunk.
  'fire-dorm': {
    seedSalt: 0xF13E,
    zones: { dorm: { 'linoleum-green': 0.75, 'vinyl-plain': 0.25 } },
    fallback: 'linoleum-green',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    decals: [
      {
        sheet: 'floor-stains',
        chance: { default: 0.05, ransacked: 0.11 },
        kinds: {
          default: { boot_prints: 3, water_stain: 1.5, grime: 1.5, paper: 1.5, crumbs: 0.5 },
          ransacked: { boot_prints: 2.5, glass: 1.5, blood: 1.2, grime: 2, paper: 2, soot: 1 },
        },
      },
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.03, ransacked: 0.06 },
        kinds: { default: { sheet_tangle: 2, paper_logs: 1 } },
      },
    ],
  },
  // The fire station (`CONFIG.fireStationInteriors`): the truck bay's sealed slab under painted lane
  // lines and the motor pool's trench drain across the middle, oil and tire marks; the police station's
  // government-green linoleum in the bunk room, greasy quarry tile in the kitchen, crumbs and boot prints.
  'fire-station': {
    seedSalt: 0xF12F,
    zones: {
      bay: { 'concrete-military': 0.65, 'concrete-floor': 0.35 },
      bunks: { 'linoleum-green': 0.75, 'vinyl-plain': 0.25 },
      kitchen: { 'kitchen-tile-greasy': 0.55, linoleum: 0.25, 'linoleum-green': 0.2 },
    },
    fallback: 'concrete-military',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    lines: [
      {
        sheet: 'floor-garage-pit',
        kind: 'trench_drain_ew',
        wornKind: 'trench_drain_ew_clogged',
        axis: 'ew',
        center: true,
        zones: { default: { bay: 0.75 } },
        worn: { default: 0.3, ransacked: 0.6 },
      },
      {
        sheet: 'floor-garage',
        kind: 'paint_line',
        wornKind: 'paint_line_worn',
        stall: 4,
        zones: { default: { bay: 0.9 } },
        worn: { default: 0.4, ransacked: 0.6 },
      },
    ],
    stamps: {
      sheet: 'floor-garage',
      zones: { default: { bay: 0.5 }, ransacked: { bay: 0.7 } },
      kinds: { default: { oil_slick: 1 } },
    },
    decals: [
      {
        sheet: 'floor-garage',
        chance: { default: 0.08, ransacked: 0.12 },
        kinds: {
          default: { oil_drip: 3, oil_stain: 2, tire_marks: 2.5, grime: 2, drain_grate: 0.8, bolts: 0.5 },
          ransacked: { oil_drip: 2.5, oil_stain: 2.5, oil_stain_large: 1, tire_marks: 2.5, grime: 2.5, kitty_litter: 1, drain_grate: 0.8, bolts: 1 },
        },
        byZone: {
          bunks: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, tire_marks: 0, grime: 0, drain_grate: 0, bolts: 0, kitty_litter: 0 },
          kitchen: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, tire_marks: 0, grime: 0, drain_grate: 0, bolts: 0, kitty_litter: 0 },
        },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.05, ransacked: 0.12 },
        kinds: {
          default: { boot_prints: 3, water_stain: 2, grime: 1.5, crumbs: 1, paper: 1 },
          ransacked: { boot_prints: 2.5, glass: 2, blood: 1.5, grime: 2, water_stain: 1.5, paper: 1.5, soot: 1, crumbs: 1 },
        },
        byZone: {
          bay: { crumbs: 0, paper: 0.3, water_stain: 1.5, soot: 2 },
          bunks: { crumbs: 0.3, paper: 2 },
          kitchen: { crumbs: 4, water_stain: 1.5 },
        },
      },
    ],
  },
};
