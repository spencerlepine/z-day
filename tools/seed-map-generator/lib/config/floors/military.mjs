// `CONFIG.floorSets` — barracks, mess hall, radio shack, armory, pump house, quonset, command, bunker.

export const MILITARY_FLOORS = {
  // The command building (`CONFIG.commandInteriors`): the shared military floors — olive linoleum in the
  // briefing room and staff office, thin office carpet in the CO's office, sealed concrete in the
  // records room; paperwork everywhere, drifts of it in the records room, brass and blood once ransacked.
  command: {
    seedSalt: 0xC0A2,
    zones: {
      briefing: { 'linoleum-olive': 0.8, 'concrete-military': 0.2 },
      office: { 'linoleum-olive': 0.85, 'linoleum-green': 0.15 },
      records: { 'concrete-military': 0.6, 'linoleum-olive': 0.4 },
      co: { 'carpet-thin': 0.85, 'linoleum-olive': 0.15 },
    },
    fallback: 'linoleum-olive',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.05, ransacked: 0.15 },
      kinds: {
        default: { paperwork: 3, boot_prints: 2.5, scuff_marks: 2.5, dust: 2, grime: 1, mud: 0.8, cigarette_butts: 1, cable_coil: 0.4 },
        ransacked: {
          paperwork: 4, boot_prints: 2.5, shell_casings: 2, blood: 1.5, blood_drag: 1, glass: 1.5, mud: 1.5,
          cigarette_butts: 1.2, grime: 1.2, scuff_marks: 1.2, mre_wrapper: 0.8, dog_tags: 0.4, cable_cut: 0.4,
        },
      },
      byZone: {
        briefing: { cigarette_butts: 2, cable_coil: 2 },
        records: { paperwork: 3, dust: 2.5, grime: 1.5, mud: 0.3, cigarette_butts: 0.3, cable_coil: 0 },
        co: { mud: 0.3, scuff_marks: 0.5, cable_coil: 0, shell_casings: 1.5 },
      },
    }, {
      // Spilled files drifted across the records room floor (its own pass: the room only).
      sheet: 'military-floor-decals',
      chance: { default: 0.1, ransacked: 0.22 },
      kinds: { default: { paperwork: 3, dust: 1 }, ransacked: { paperwork: 4, dust: 0.6 } },
      byZone: { briefing: { paperwork: 0, dust: 0 }, office: { paperwork: 0, dust: 0 }, co: { paperwork: 0, dust: 0 } },
    }],
  },
  // The barracks (`CONFIG.barracksInteriors`): THE shared military floor set (mess hall, radio shack,
  // command building, armory, bunker level 1 reuse it by name) — grey sealed concrete, olive linoleum,
  // a yellow center line painted east-west down the bunk hall, boots and brass; ransacked: blood, glass.
  barracks: {
    seedSalt: 0xBA24,
    zones: {
      bunks: { 'concrete-military': 0.75, 'linoleum-olive': 0.25 },
      office: { 'linoleum-olive': 1 },
      supply: { 'concrete-military': 1 },
    },
    fallback: 'concrete-military',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    lines: {
      sheet: 'military-floor-decals',
      kind: 'center_line_ew',
      wornKind: 'center_line_ew_worn',
      axis: 'ew',
      center: true,
      zones: { default: { bunks: 0.9 } },
      worn: { default: 0.3, ransacked: 0.6 },
    },
    decals: {
      sheet: 'military-floor-decals',
      chance: { default: 0.05, ransacked: 0.15 },
      kinds: {
        default: {
          boot_prints: 3, scuff_marks: 3, dust: 2.5, grime: 1.5, mud: 1, paperwork: 1, cigarette_butts: 1,
          playing_cards: 0.3, dog_tags: 0.2,
        },
        ransacked: {
          boot_prints: 3, mud: 2, paperwork: 2.5, shell_casings: 2.5, blood: 1.5, blood_drag: 1, glass: 1.5,
          mre_wrapper: 1.5, cigarette_butts: 1.5, grime: 1.5, scuff_marks: 1.5, dog_tags: 0.6, playing_cards: 0.8,
        },
      },
      byZone: {
        bunks: { playing_cards: 2, cigarette_butts: 1.5, mre_wrapper: 1.5, paperwork: 0.4 },
        office: { paperwork: 4, mud: 0.4, cigarette_butts: 0.8, playing_cards: 0 },
        supply: { dust: 2, grime: 2, mre_wrapper: 2, paperwork: 0.3, playing_cards: 0, blood_drag: 0 },
      },
    },
  },
  // The mess hall (`CONFIG.messHallInteriors`): the shared military floors — olive linoleum / sealed concrete
  // hall, the diner's greasy quarry tile in the kitchen, bare concrete pantry; boots and brass, then food on the floor.
  'mess-hall': {
    seedSalt: 0x3E57,
    zones: {
      mess: { 'linoleum-olive': 0.7, 'concrete-military': 0.3 },
      kitchen: { 'kitchen-tile-greasy': 0.85, 'concrete-military': 0.15 },
      pantry: { 'concrete-military': 1 },
    },
    fallback: 'linoleum-olive',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    decals: [
      {
        sheet: 'military-floor-decals',
        chance: { default: 0.04, ransacked: 0.1 },
        kinds: {
          default: { boot_prints: 3, scuff_marks: 3, dust: 2.5, grime: 1.5, mud: 1, cigarette_butts: 1, mre_wrapper: 0.6, playing_cards: 0.3 },
          ransacked: {
            boot_prints: 3, mud: 2, shell_casings: 2, blood: 1.5, blood_drag: 1, glass: 1.5, mre_wrapper: 2,
            cigarette_butts: 1.2, grime: 1.5, scuff_marks: 1.5, paperwork: 0.6, dog_tags: 0.4,
          },
        },
        byZone: {
          mess: { playing_cards: 2, cigarette_butts: 1.5 },
          kitchen: { mud: 0.3, playing_cards: 0, cigarette_butts: 0.5, shell_casings: 0.5 },
          pantry: { dust: 2, grime: 2, mre_wrapper: 3, playing_cards: 0, cigarette_butts: 0.3 },
        },
      },
      {
        sheet: 'diner-floor-decals',
        chance: { default: 0.04, ransacked: 0.08 },
        kinds: {
          default: { food_scraps: 2, grease_spill: 1.5, water_stain: 1.5, coffee_spill: 1, cutlery: 1, napkins: 0.5, broken_plates: 0.4 },
          ransacked: {
            food_scraps: 3, broken_plates: 2.5, cutlery: 2, grease_spill: 1.5, coffee_spill: 1, water_stain: 0.5,
            sugar_spill: 1, glass: 1, blood: 0.6, blood_drag: 0.4,
          },
        },
        byZone: {
          mess: { grease_spill: 0.3 },
          kitchen: { grease_spill: 5, food_scraps: 2, cutlery: 0.5, napkins: 0.2, coffee_spill: 0.4 },
          pantry: { food_scraps: 2, sugar_spill: 3, grease_spill: 0, cutlery: 0, napkins: 0, coffee_spill: 0, broken_plates: 0.3 },
        },
      },
    ],
  },
  // The armory (`CONFIG.armoryInteriors`): the shared military sealed concrete, bare concrete in the cage;
  // the painted AUTHORIZED PERSONNEL stripe inside the door, a hazard-striped threshold across the cage
  // doorway; boots and dust, a NO SMOKING stencil, oily rags; loose rounds, clips and grenade pins when ransacked.
  armory: {
    seedSalt: 0xA2F2,
    zones: { issue: { 'concrete-military': 1 }, cage: { 'concrete-military': 0.6, 'concrete-floor': 0.4 } },
    fallback: 'concrete-military',
    variants: {
      default: [0.5, 0.16, 0.14, 0.1, 0.1],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    doormat: {
      sheet: 'armory-floor-decals',
      chance: { default: 0.9, sealed: 0.95, ransacked: 0.85 },
      kinds: {
        default: { authorized_stripe_ew: 0.45, authorized_stripe_ew_worn: 0.55 },
        sealed: { authorized_stripe_ew: 0.8, authorized_stripe_ew_worn: 0.2 },
        ransacked: { authorized_stripe_ew: 0.2, authorized_stripe_ew_worn: 0.8 },
      },
    },
    thresholds: {
      sheet: 'armory-floor-decals',
      kind: 'cage_threshold_ew',
      wornKind: 'cage_threshold_ew_worn',
      chance: { default: 0.9 },
      worn: { default: 0.4, sealed: 0.15, ransacked: 0.65 },
    },
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.05, sealed: 0.03, ransacked: 0.15 },
      kinds: {
        default: { boot_prints: 3, scuff_marks: 3, dust: 3, grime: 1.5, paperwork: 0.6 },
        sealed: { dust: 5, scuff_marks: 1, boot_prints: 1 },
        ransacked: { boot_prints: 3, shell_casings: 4, paperwork: 1.5, blood: 1.2, blood_drag: 0.8, glass: 1, scuff_marks: 1.5, grime: 1.5, mud: 1 },
      },
      byZone: { cage: { dust: 2, shell_casings: 1.5, paperwork: 0.3 } },
    }, {
      sheet: 'armory-floor-decals',
      chance: { default: 0.03, sealed: 0.02, ransacked: 0.08 },
      kinds: {
        default: { no_smoking: 0.6, floor_arrow: 0.5, oil_rag: 1.2, stripper_clip: 0.6, loose_rounds: 0.6, ammo_carton: 0.5, anchor_bolts: 0.3 },
        sealed: { no_smoking: 1, floor_arrow: 0.8, oil_rag: 1 },
        ransacked: { loose_rounds: 3, stripper_clip: 2, grenade_pins: 1.5, ammo_carton: 2, anchor_bolts: 1.5, oil_rag: 1, no_smoking: 0.3, floor_arrow: 0.3 },
      },
      byZone: {
        issue: { no_smoking: 1.5, floor_arrow: 2, anchor_bolts: 0.3 },
        cage: { floor_arrow: 0, no_smoking: 0.5, anchor_bolts: 2, loose_rounds: 1.5 },
      },
    }],
  },
  // The radio shack (`CONFIG.radioShackInteriors`): the shared military floors — olive linoleum over sealed
  // concrete; a cable run taped across the middle of the floor, coils, junction boxes, boots, paperwork and
  // cigarette butts by the radios; ransacked: cut cables, brass, glass, blood.
  'radio-shack': {
    seedSalt: 0x2AD2,
    zones: { comms: { 'linoleum-olive': 0.7, 'concrete-military': 0.3 } },
    fallback: 'linoleum-olive',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    lines: {
      sheet: 'military-floor-decals',
      kind: 'cable_run_ew',
      wornKind: 'cable_run_ew_taped',
      axis: 'ew',
      center: true,
      zones: { default: { comms: 0.8 }, ransacked: { comms: 0.65 } },
      worn: { default: 0.45, ransacked: 0.25 },
    },
    decals: {
      sheet: 'military-floor-decals',
      chance: { default: 0.09, ransacked: 0.17 },
      kinds: {
        default: {
          cable_coil: 3, cable_bend: 3, cable_taped: 3, cable_junction: 1.5, boot_prints: 1.5, scuff_marks: 2, dust: 1.5,
          paperwork: 2, cigarette_butts: 1.5, grime: 0.6, mre_wrapper: 0.4,
        },
        ransacked: {
          cable_cut: 3, cable_coil: 2.5, cable_bend: 2, cable_taped: 1, cable_junction: 1, boot_prints: 2, paperwork: 2.5,
          shell_casings: 1.5, glass: 1.5, blood: 1, blood_drag: 0.6, cigarette_butts: 1, scuff_marks: 1, mre_wrapper: 0.6,
          dog_tags: 0.3,
        },
      },
    },
  },
  // Level 1 — Military bunker wing (`networks['bunker-l1']`): THE shared bunker deck plate down the tunnels, the military
  // slab in the guard post and the alcoves; each wing's painted line (`wayfinding`, laid first, so every pass here
  // keeps off it), boots and grime; dark — dead red emergency-lamp lenses, burnt-out flares; overrun (a last stand
  // at the junctions) — burst sandbags, brass, blood, gas masks; restored — swept. Evacuee litter, decon gear.
  'bunker-l1': {
    seedSalt: 0xB1A10,
    zones: {
      tunnel: { 'bunker-plate': 0.85, 'concrete-military': 0.15 },
      junction: { 'bunker-plate': 0.7, 'concrete-military': 0.3 },
      alcove: { 'concrete-military': 0.6, 'bunker-plate': 0.4 },
      guard: { 'concrete-military': 0.55, 'bunker-plate': 0.3, 'linoleum-olive': 0.15 },
    },
    fallback: 'bunker-plate',
    variants: {
      default: [0.5, 0.16, 0.14, 0.1, 0.1],
      dark: [0.46, 0.16, 0.14, 0.12, 0.12],
      overrun: [0.28, 0.14, 0.18, 0.18, 0.22],
      restored: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    stamps: [
      { sheet: 'utility-floor-decals', zones: { default: { alcove: 0.2, junction: 0.15 } }, kinds: { default: { maintenance_hatch: 1 } } },
      { sheet: 'medical-floor-decals', zones: { default: {}, overrun: { junction: 0.4, tunnel: 0.3 } }, kinds: { default: { blood_trail: 1 } } },
    ],
    decals: [{
      sheet: 'military-floor-decals', clearOverlay: true,
      chance: { default: 0.05, overrun: 0.1, restored: 0.035 },
      kinds: {
        default: { boot_prints: 2, scuff_marks: 2, dust: 2, grime: 1.5, cigarette_butts: 0.4, paperwork: 0.4, mre_wrapper: 0.3 },
        overrun: { shell_casings: 3, blood: 2, blood_drag: 1.5, boot_prints: 1.5, scuff_marks: 1, glass: 0.8, dog_tags: 0.6, mre_wrapper: 0.5 },
        restored: { scuff_marks: 2, boot_prints: 1.5, dust: 1, grime: 1, paperwork: 0.5 },
      },
      byZone: { junction: { shell_casings: 2.5, blood: 1.5, dog_tags: 1.5 }, guard: { paperwork: 2.5, cigarette_butts: 2.5 } },
    }, {
      sheet: 'bunker-wayfinding', clearOverlay: true,
      chance: { default: 0.02, dark: 0.025, overrun: 0.05, restored: 0.012 },
      kinds: {
        default: { emergency_lens: 1, road_flare: 1, gas_mask: 0.6, sandbag_spill: 0.5 },
        dark: { road_flare: 2.5, emergency_lens: 1.5, gas_mask: 0.6, sandbag_spill: 0.4 },
        overrun: { sandbag_spill: 2.5, gas_mask: 1.5, road_flare: 1.5, emergency_lens: 1 },
        restored: { sandbag_spill: 0.6, gas_mask: 0.5, emergency_lens: 0.5, road_flare: 0.3 },
      },
      byZone: { junction: { sandbag_spill: 2.5 }, guard: { sandbag_spill: 2, gas_mask: 1.5 }, alcove: { road_flare: 0.5 } },
    }, {
      sheet: 'bunker-floor-decals', clearOverlay: true,
      chance: { default: 0.012, overrun: 0.025 },
      kinds: { default: { evac_papers: 2, id_badge: 1, keycard: 0.8, luggage_tag: 0.3 } },
      byZone: { guard: { id_badge: 2, keycard: 2 } },
    }, {
      sheet: 'vestibule-floor-decals', clearOverlay: true,
      chance: { default: 0.01, overrun: 0.015 },
      kinds: {
        default: { drain_grate: 2, drain_grate_rusted: 1.5, respirator_filters: 1, chemical_residue: 0.6, wet_footprints: 0.5 },
        overrun: { respirator_filters: 2, drain_grate_rusted: 2, blood_wash: 1, hazmat_glove: 1 },
      },
    }],
  },
  'pump-house': {
    seedSalt: 0x9A53,
    zones: {
      pump: { 'concrete-floor': 0.55, 'concrete-military': 0.35, 'metal-grate': 0.1 },
      transformer: { 'metal-grate': 0.5, 'concrete-floor': 0.35, 'concrete-military': 0.15 },
    },
    fallback: 'concrete-floor',
    variants: {
      default: [0.46, 0.17, 0.13, 0.12, 0.12],
      ransacked: [0.3, 0.15, 0.18, 0.17, 0.2],
    },
    stamps: {
      sheet: 'utility-floor-decals',
      zones: { default: { pump: 0.35 }, ransacked: { pump: 0.4 } },
      kinds: { default: { maintenance_hatch: 1 } },
    },
    decals: [
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.08, ransacked: 0.13 },
        kinds: {
          default: {
            pipe_stub: 1.5, pipe_stub_open: 0.4, cable_floor: 0.8, sump_grate: 0.8, hatch_round: 0.4, hatch_square: 0.3,
            water_puddle: 2, drip_puddle: 1.5, rust_stain: 2, coolant_spill: 0.6, sludge_leak: 0.8, scorch_mark: 0.6,
            coiled_hose: 0.8, bolts_washers: 1.2, wrench: 0.5, grit: 2.5,
          },
          ransacked: {
            pipe_stub: 1, pipe_stub_open: 1.2, cable_floor: 0.8, sump_grate: 0.6, hatch_round: 0.3, hatch_square: 0.3,
            water_puddle: 2.5, drip_puddle: 1.5, rust_stain: 2, coolant_spill: 1.2, sludge_leak: 1.5, scorch_mark: 1.5,
            coiled_hose: 0.6, bolts_washers: 2, wrench: 1, grit: 3,
          },
        },
        byZone: {
          transformer: {
            scorch_mark: 3, grit: 1.5, cable_floor: 1.5, pipe_stub: 0, pipe_stub_open: 0, sump_grate: 0, hatch_round: 0,
            hatch_square: 0, water_puddle: 0.2, drip_puddle: 0, coolant_spill: 0, sludge_leak: 0, coiled_hose: 0,
            rust_stain: 0.3, wrench: 0.4, bolts_washers: 0.4,
          },
        },
      },
      {
        sheet: 'floor-garage',
        chance: { default: 0.05, ransacked: 0.08 },
        kinds: {
          default: { oil_drip: 3, oil_stain: 2, drain_grate: 1, grime: 2 },
          ransacked: { oil_drip: 2, oil_stain: 3, oil_stain_large: 1, drain_grate: 0.8, grime: 3, kitty_litter: 0.6 },
        },
        byZone: { transformer: { oil_drip: 0.4, oil_stain: 0.3, oil_stain_large: 0, drain_grate: 0, kitty_litter: 0, grime: 1 } },
      },
    ],
  },
  // The Quonset hut (`CONFIG.quonsetInteriors`): the shared military slab, or plywood sheets laid over packed
  // dirt; boots, dust and MRE wrappers in a supply hut; ransacked: brass, glass, blood.
  quonset: {
    seedSalt: 0x0A77,
    zones: { hut: { 'concrete-military': 0.8, 'packed-dirt': 0.2 } },
    skinZones: {
      triage: { hut: { 'concrete-military': 0.6, 'packed-dirt': 0.4 } },
      ransacked: { hut: { 'concrete-military': 0.6, 'packed-dirt': 0.4 } },
    },
    fallback: 'concrete-military',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    rugs: {
      zones: { hut: 0.5 },
      sheets: { 'rug-plywood': 1 },
      width: { min: 2, max: 3 },
      height: { min: 2, max: 3 },
      variants: { default: [0.5, 0.16, 0.12, 0.1, 0.12], ransacked: [0.25, 0.2, 0.2, 0.17, 0.18] },
    },
    stamps: {
      sheet: 'triage-floor-decals',
      zones: { default: {}, triage: { hut: 0.8 }, ransacked: { hut: 0.2 } },
      kinds: { default: { chalk_zone: 1, chalk_zone_ns: 1 } },
    },
    decals: [
      {
        sheet: 'military-floor-decals',
        chance: { default: 0.05, ransacked: 0.14 },
        kinds: {
          default: { boot_prints: 3, scuff_marks: 2.5, dust: 3, grime: 1.5, mud: 1.5, mre_wrapper: 1.5, cigarette_butts: 1, paperwork: 0.6 },
          triage: { boot_prints: 3, mud: 2, blood: 2, blood_drag: 1, grime: 1.5, dust: 1, paperwork: 1, dog_tags: 0.6, mre_wrapper: 0.6 },
          ransacked: {
            boot_prints: 3, mud: 2, shell_casings: 2.5, glass: 1.5, blood: 1.5, blood_drag: 1, mre_wrapper: 2.5,
            paperwork: 1.5, grime: 1.5, dog_tags: 0.4,
          },
        },
      },
      {
        sheet: 'triage-floor-decals',
        chance: { default: 0.003, triage: 0.1, ransacked: 0.035 },
        kinds: {
          default: { bandage_wrappers: 2, pills: 1 },
          triage: {
            chalk_t1: 1.2, chalk_t2: 1.2, chalk_t3: 1, chalk_x: 0.8, chalk_arrow: 0.8, bloody_gauze: 2.5, bandage_wrappers: 2.5,
            syringe: 1.2, iv_bag: 1, aid_kit_lid: 0.6, iodine_stain: 1, blood_pool: 1.2, blood_spatter: 1.5, pills: 0.8, glove: 1.2, shears: 0.4,
          },
          ransacked: {
            chalk_x: 0.6, bloody_gauze: 1.5, bandage_wrappers: 2, syringe: 1, iv_bag: 0.6, aid_kit_lid: 0.8, blood_pool: 1.5,
            blood_spatter: 1.5, pills: 1.5, glove: 0.6,
          },
        },
      },
    ],
  },
};
