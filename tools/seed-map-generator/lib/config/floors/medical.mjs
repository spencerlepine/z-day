// `CONFIG.floorSets` — infirmary, clinic, morgue.

export const MEDICAL_FLOORS = {
  // The infirmary (`CONFIG.infirmaryInteriors`): THE shared medical tile — dirty white checkered olive in the
  // ward, grey in the exam room, white or bare slab in isolation; a blue wayfinding stripe down the ward, red
  // quarantine tape across the exam / isolation rooms and blood trails in the quarantine skin; swabs, clipboards,
  // drains, then the triage debris (gauze, syringes, pills, blood). Clinic and lab levels reuse the sheets.
  infirmary: {
    seedSalt: 0x1F14,
    zones: {
      ward: { 'medical-tile-olive': 0.7, 'medical-tile': 0.3 },
      exam: { 'medical-tile': 1 },
      isolation: { 'medical-tile': 0.7, 'concrete-military': 0.3 },
    },
    fallback: 'medical-tile-olive',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      quarantine: [0.32, 0.12, 0.16, 0.18, 0.22],
    },
    lines: [
      {
        sheet: 'medical-floor-decals',
        kind: 'direction_stripe_ew',
        wornKind: 'direction_stripe_ew_worn',
        axis: 'ew',
        center: true,
        zones: { default: { ward: 0.75 }, ransacked: { ward: 0.6 }, quarantine: { ward: 0.6 } },
        worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
      },
      {
        sheet: 'medical-floor-decals',
        kind: 'quarantine_tape_ew',
        axis: 'ew',
        center: true,
        zones: { default: {}, ransacked: { isolation: 0.2 }, quarantine: { exam: 0.5, isolation: 0.9 } },
      },
    ],
    stamps: {
      sheet: 'medical-floor-decals',
      zones: {
        default: { ward: 0.1 },
        ransacked: { ward: 0.4, isolation: 0.3 },
        quarantine: { ward: 0.5, exam: 0.3, isolation: 0.7 },
      },
      kinds: { default: { blood_trail: 1 } },
    },
    decals: [
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.035, ransacked: 0.07, quarantine: 0.08 },
        kinds: {
          default: { swabs_caps: 2, clipboard: 1.5, floor_drain: 0.5, bloody_footprints: 0.4, chemical_spill: 0.3 },
          ransacked: { swabs_caps: 2, clipboard: 2, bloody_footprints: 2.5, biohazard_bag: 1, chemical_spill: 0.6, floor_drain: 0.3 },
          quarantine: { biohazard_bag: 2.5, chemical_spill: 2, bloody_footprints: 2, swabs_caps: 1.5, clipboard: 1, floor_drain: 0.4 },
        },
        byZone: {
          exam: { floor_drain: 2, clipboard: 1.5 },
          isolation: { floor_drain: 3, chemical_spill: 2.5, bloody_footprints: 2, biohazard_bag: 1.5 },
        },
      },
      {
        sheet: 'triage-floor-decals',
        chance: { default: 0.03, ransacked: 0.07, quarantine: 0.06 },
        kinds: {
          default: { bandage_wrappers: 2, pills: 1, glove: 1, syringe: 0.6, iodine_stain: 0.6 },
          ransacked: {
            bloody_gauze: 2, bandage_wrappers: 2, pills: 2, blood_spatter: 1.5, blood_pool: 1, syringe: 1, aid_kit_lid: 0.6, glove: 0.8,
          },
          quarantine: {
            blood_pool: 2, blood_spatter: 2, bloody_gauze: 2, syringe: 1.2, glove: 1.5, iv_bag: 0.6, iodine_stain: 0.8, chalk_x: 0.4,
          },
        },
        byZone: { isolation: { blood_pool: 2.5, blood_spatter: 2.5, bloody_gauze: 1.5, bandage_wrappers: 0.5 } },
      },
    ],
  },
  // The medical clinic (`CONFIG.clinicInteriors`): THE shared white medical tile through the corridor, exam and
  // operating rooms, vinyl or sheet linoleum in the waiting room, bare slab in some pharmacy closets; the blue
  // wayfinding stripe down the corridor, quarantine tape across it, blood drags and the operating room's pool;
  // pharmacy stock, instruments, waiting-room litter, then the medical and triage debris.
  clinic: {
    seedSalt: 0xC71D,
    zones: {
      waiting: { 'vinyl-plain': 0.45, 'medical-tile': 0.35, linoleum: 0.2 },
      corridor: { 'medical-tile': 1 },
      exam: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
      exam2: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
      surgery: { 'medical-tile': 1 },
      pharmacy: { 'vinyl-plain': 0.5, 'medical-tile': 0.25, 'concrete-floor': 0.25 },
    },
    fallback: 'medical-tile',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      quarantine: [0.32, 0.12, 0.16, 0.18, 0.22],
    },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.8, ransacked: 0.6, quarantine: 0.6 },
      kinds: { default: { doormat_worn: 0.55, doormat: 0.45 } },
    },
    // The tape first, so the stripe stops at it.
    lines: [
      {
        sheet: 'medical-floor-decals',
        kind: 'quarantine_tape_ew',
        axis: 'ew',
        center: true,
        zones: { default: {}, ransacked: { pharmacy: 0.15 }, quarantine: { corridor: 0.7, surgery: 0.4, exam2: 0.3 } },
      },
      {
        sheet: 'medical-floor-decals',
        kind: 'direction_stripe',
        wornSheet: 'clinic-floor-decals',
        wornKind: 'direction_stripe_worn',
        center: true,
        zones: { default: { corridor: 0.85 }, ransacked: { corridor: 0.7 }, quarantine: { corridor: 0.75 } },
        worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
      },
      {
        sheet: 'medical-floor-decals',
        kind: 'direction_stripe_ew',
        wornKind: 'direction_stripe_ew_worn',
        axis: 'ew',
        center: true,
        zones: { default: { waiting: 0.3 }, ransacked: { waiting: 0.25 }, quarantine: { waiting: 0.25 } },
        worn: { default: 0.3, ransacked: 0.6, quarantine: 0.45 },
      },
    ],
    stamps: [
      {
        sheet: 'clinic-floor-decals',
        zones: { default: { surgery: 0.3 }, ransacked: { surgery: 0.55 }, quarantine: { surgery: 0.75 } },
        kinds: { default: { or_blood_pool: 1 } },
      },
      {
        sheet: 'clinic-floor-decals',
        zones: { default: {}, ransacked: { corridor: 0.35 }, quarantine: { corridor: 0.6 } },
        kinds: { default: { blood_trail_ns: 1 } },
      },
      {
        sheet: 'medical-floor-decals',
        zones: {
          default: { waiting: 0.08 },
          ransacked: { waiting: 0.3, exam: 0.15, exam2: 0.15 },
          quarantine: { waiting: 0.4, exam: 0.3, exam2: 0.3, surgery: 0.3 },
        },
        kinds: { default: { blood_trail: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'clinic-floor-decals',
        chance: { default: 0.04, ransacked: 0.08, quarantine: 0.06 },
        kinds: {
          default: {
            magazines: 1.5, coffee_spill: 0.8, prescription_slips: 1, wheelchair_tracks: 1, pill_bottles: 0.6, blister_packs: 0.6,
            surgical_mask: 0.8, suture_packets: 0.4, instrument_spill: 0.3, scrub_puddle: 0.3, vial_glass: 0.3,
          },
          ransacked: {
            pill_bottles: 2.5, blister_packs: 2, prescription_slips: 2, vial_glass: 1.5, magazines: 1.5, coffee_spill: 0.6,
            wheelchair_tracks: 0.6, surgical_mask: 0.8, instrument_spill: 1, suture_packets: 0.8, scrub_puddle: 0.4,
          },
          quarantine: {
            surgical_mask: 2.5, wheelchair_tracks: 1.5, instrument_spill: 1, scrub_puddle: 0.8, vial_glass: 1, suture_packets: 0.8,
            pill_bottles: 0.8, blister_packs: 0.6, prescription_slips: 0.8, magazines: 0.8, coffee_spill: 0.4,
          },
        },
        byZone: {
          waiting: { magazines: 2.5, coffee_spill: 2.5, wheelchair_tracks: 1.5, instrument_spill: 0, suture_packets: 0, scrub_puddle: 0, vial_glass: 0.2 },
          corridor: { wheelchair_tracks: 4, magazines: 0.2, coffee_spill: 0.5, scrub_puddle: 0 },
          exam: { magazines: 0.2, coffee_spill: 0.2, suture_packets: 2, prescription_slips: 1.5, scrub_puddle: 0 },
          exam2: { magazines: 0.2, coffee_spill: 0.2, suture_packets: 2, prescription_slips: 1.5, scrub_puddle: 0 },
          surgery: {
            instrument_spill: 5, suture_packets: 4, scrub_puddle: 5, surgical_mask: 2, vial_glass: 1.5,
            magazines: 0, coffee_spill: 0, prescription_slips: 0, pill_bottles: 0.2, blister_packs: 0.2, wheelchair_tracks: 0.3,
          },
          pharmacy: {
            pill_bottles: 6, blister_packs: 5, vial_glass: 3, prescription_slips: 2,
            magazines: 0, coffee_spill: 0, wheelchair_tracks: 0, instrument_spill: 0.2, scrub_puddle: 0, surgical_mask: 0.2,
          },
        },
      },
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.025, ransacked: 0.05, quarantine: 0.07 },
        kinds: {
          default: { swabs_caps: 2, clipboard: 1.5, floor_drain: 0.3, bloody_footprints: 0.3, chemical_spill: 0.2 },
          ransacked: { clipboard: 2, swabs_caps: 1.5, bloody_footprints: 2.5, biohazard_bag: 1, chemical_spill: 0.4, floor_drain: 0.2 },
          quarantine: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.2, swabs_caps: 1.5, clipboard: 1, floor_drain: 0.3 },
        },
        byZone: {
          waiting: { floor_drain: 0, swabs_caps: 0.3, chemical_spill: 0 },
          exam: { clipboard: 1.5, swabs_caps: 1.5 },
          exam2: { clipboard: 1.5, swabs_caps: 1.5 },
          surgery: { floor_drain: 6, biohazard_bag: 2, bloody_footprints: 2, clipboard: 0.5 },
          pharmacy: { floor_drain: 0, clipboard: 1.5, chemical_spill: 1.5, bloody_footprints: 0.5 },
        },
      },
      {
        sheet: 'triage-floor-decals',
        chance: { default: 0.025, ransacked: 0.06, quarantine: 0.06 },
        kinds: {
          default: { bandage_wrappers: 2, glove: 1, pills: 0.8, syringe: 0.6, iodine_stain: 0.6 },
          ransacked: {
            bandage_wrappers: 2, pills: 2, bloody_gauze: 1.5, blood_spatter: 1.2, syringe: 1, glove: 0.8, aid_kit_lid: 0.6, blood_pool: 0.6,
          },
          quarantine: {
            blood_pool: 2, blood_spatter: 2, bloody_gauze: 2, glove: 1.5, syringe: 1.2, iv_bag: 0.6, iodine_stain: 0.8, chalk_x: 0.4,
          },
        },
        byZone: {
          waiting: { iodine_stain: 0.3, iv_bag: 0.3, blood_pool: 0.6 },
          surgery: { bloody_gauze: 3, blood_pool: 2.5, blood_spatter: 2, iodine_stain: 2.5, glove: 2, pills: 0.2 },
          pharmacy: { pills: 4, syringe: 2, aid_kit_lid: 2, blood_pool: 0.3, blood_spatter: 0.5, bloody_gauze: 0.3 },
        },
      },
    ],
  },
  // The clinic's morgue (`CONFIG.morgueInteriors`, down the clinic's stairs): the shared `medical-tile` in the
  // autopsy room, the walk-in `cooler`'s frosted `freezer-floor`; floor drains, toe tags, formalin and dropped
  // sheets, frost in the cooler; the ransacked skin's tools and drag smears, the quarantine skin's tape and blood.
  morgue: {
    seedSalt: 0xF1D0,
    zones: { morgue: { 'medical-tile': 1 }, cooler: { 'freezer-floor': 1 } },
    fallback: 'medical-tile',
    variants: {
      default: [0.42, 0.16, 0.16, 0.12, 0.14],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      quarantine: [0.3, 0.12, 0.16, 0.18, 0.24],
    },
    lines: {
      sheet: 'medical-floor-decals',
      kind: 'quarantine_tape_ew',
      axis: 'ew',
      center: true,
      zones: { default: {}, quarantine: { morgue: 0.6 } },
    },
    stamps: [
      {
        sheet: 'clinic-floor-decals',
        zones: { default: { morgue: 0.1 }, ransacked: { morgue: 0.3 }, quarantine: { morgue: 0.5 } },
        kinds: { default: { or_blood_pool: 1 } },
      },
      {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { morgue: 0.35, cooler: 0.2 }, quarantine: { morgue: 0.4, cooler: 0.3 } },
        kinds: { default: { blood_trail: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.05, ransacked: 0.09, quarantine: 0.08 },
        kinds: {
          default: { toe_tag: 2, formalin_spill: 1.5, sheet_dropped: 1, drag_smear: 0.6, autopsy_tools: 0.5 },
          ransacked: { drag_smear: 2.5, autopsy_tools: 2, formalin_spill: 2, sheet_dropped: 2, toe_tag: 1.5 },
          quarantine: { sheet_dropped: 2.5, drag_smear: 2, toe_tag: 2, formalin_spill: 1, autopsy_tools: 1 },
        },
        byZone: { cooler: { toe_tag: 2, sheet_dropped: 1.5, autopsy_tools: 0.2, formalin_spill: 0.3 } },
      },
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.035, ransacked: 0.06, quarantine: 0.08 },
        kinds: {
          default: { floor_drain: 1.5, chemical_spill: 1, clipboard: 1, swabs_caps: 0.8, bloody_footprints: 0.3 },
          ransacked: { bloody_footprints: 2.5, clipboard: 1.5, chemical_spill: 1.2, floor_drain: 0.8, biohazard_bag: 1, swabs_caps: 1 },
          quarantine: { biohazard_bag: 3, bloody_footprints: 2, chemical_spill: 1.2, floor_drain: 0.8, swabs_caps: 1 },
        },
        byZone: { cooler: { floor_drain: 0, clipboard: 0.3, chemical_spill: 0.3 } },
      },
      {
        sheet: 'diner-floor-decals',
        chance: { default: 0.14, ransacked: 0.12, quarantine: 0.14 },
        kinds: {
          default: { frost_patch: 3, ice_puddle: 1.5, water_stain: 1 },
          ransacked: { frost_patch: 2, ice_puddle: 2, blood: 1, blood_drag: 1, water_stain: 1 },
          quarantine: { frost_patch: 2.5, ice_puddle: 1.5, blood: 1.5, blood_drag: 1 },
        },
        byZone: { morgue: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 } },
      },
      {
        sheet: 'clinic-floor-decals',
        chance: { default: 0.02, ransacked: 0.05, quarantine: 0.04 },
        kinds: {
          default: { instrument_spill: 1.5, suture_packets: 1, surgical_mask: 1, vial_glass: 0.8, scrub_puddle: 0.8 },
          ransacked: { instrument_spill: 2.5, vial_glass: 2, suture_packets: 1.5, surgical_mask: 1, scrub_puddle: 1 },
          quarantine: { surgical_mask: 2.5, instrument_spill: 1.5, vial_glass: 1, scrub_puddle: 1, suture_packets: 1 },
        },
        byZone: { cooler: { instrument_spill: 0, suture_packets: 0, surgical_mask: 0.5, vial_glass: 0.3, scrub_puddle: 0 } },
      },
    ],
  },
};
