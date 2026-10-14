// `CONFIG.floorSets` — the lab: entrance, vestibule, levels and rooms.

export const LAB_FLOORS = {
  // The blast-door vestibule (`CONFIG.vestibuleInteriors`): THE shared bunker deck plate; the lab's hazard-striped
  // blast-door sill under the jammed-open door by the stairs (`doormat`) and under the sealed one (`sills`), the
  // decon drain in the airlock floor (fouled once ransacked), decon puddles and foam, stripped-off hazmat gear.
  'blast-vestibule': {
    seedSalt: 0xB1A6,
    zones: { airlock: { 'bunker-plate': 1 } },
    fallback: 'bunker-plate',
    variants: {
      default: [0.5, 0.16, 0.14, 0.1, 0.1],
      ransacked: [0.3, 0.14, 0.18, 0.18, 0.2],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    doormat: {
      sheet: 'bunker-floor-decals', offsetY: 1,
      chance: { default: 1 },
      kinds: {
        default: { blast_threshold_ew_worn: 0.6, blast_threshold_ew: 0.4 },
        ransacked: { blast_threshold_ew_worn: 1 },
        lockdown: { blast_threshold_ew_worn: 0.3, blast_threshold_ew: 0.7 },
      },
    },
    sills: {
      sheet: 'bunker-floor-decals', decor: 'blast_door', zone: 'airlock', width: 3, links: true, row: 2,
      chance: { default: 1 },
      kinds: {
        default: { blast_threshold_ew: 0.7, blast_threshold_ew_worn: 0.3 },
        ransacked: { blast_threshold_ew: 0.1, blast_threshold_ew_worn: 0.9 },
        lockdown: { blast_threshold_ew: 1 },
      },
    },
    stamps: [{
      sheet: 'vestibule-floor-decals', keepClear: true,
      zones: { default: { airlock: 0.85 }, lockdown: { airlock: 0.95 } },
      kinds: {
        default: { decon_drain: 0.8, decon_drain_fouled: 0.2 },
        ransacked: { decon_drain_fouled: 0.75, decon_drain: 0.25 },
        lockdown: { decon_drain: 1 },
      },
    }, {
      sheet: 'medical-floor-decals',
      zones: { default: {}, ransacked: { airlock: 0.35 } },
      kinds: { default: { blood_trail: 1 } },
    }],
    decals: [{
      sheet: 'vestibule-floor-decals', clearOverlay: true,
      chance: { default: 0.09, ransacked: 0.12, lockdown: 0.1 },
      kinds: {
        default: {
          chemical_residue: 2, respirator_filters: 1.5, decon_puddle: 1.2, drain_grate: 1.2, decon_foam: 1, hazmat_glove: 1,
          suit_scraps: 1, drain_grate_rusted: 0.8, wet_footprints: 0.8, squeegee_streaks: 0.6,
        },
        ransacked: {
          suit_scraps: 2.5, blood_wash: 2.5, respirator_filters: 2, hazmat_glove: 1.5, wet_footprints: 1.5, drain_grate_rusted: 1.2,
          chemical_residue: 1, decon_puddle: 1, decon_foam: 0.8, drain_grate: 0.4,
        },
        lockdown: {
          sealant_spill: 2.5, decon_foam: 2.5, decon_puddle: 2, wet_footprints: 1.5, squeegee_streaks: 1.5, chemical_residue: 1.5,
          drain_grate: 1.5, respirator_filters: 0.6,
        },
      },
    }, {
      sheet: 'military-floor-decals', clearOverlay: true,
      chance: { default: 0.03, ransacked: 0.08, lockdown: 0.02 },
      kinds: {
        default: { boot_prints: 2, scuff_marks: 2, dust: 2, grime: 1 },
        ransacked: { blood: 2, blood_drag: 1.5, shell_casings: 1.5, boot_prints: 1, scuff_marks: 1, glass: 0.5 },
        lockdown: { boot_prints: 1, scuff_marks: 1.5, dust: 1, grime: 1 },
      },
    }],
  },
  // The lab surface-entrance building (`CONFIG.labEntranceInteriors`): the shared military floors in the
  // lobby and checkpoint, THE shared bunker deck plate in the vault; the blast door's hazard-striped sill
  // under its pins (`sills`), the sealed freight-lift deck in the vault, the checkpoint's queue line
  // (quarantine tape instead in lockdown), an AUTHORIZED PERSONNEL stripe inside the door, evacuee litter.
  'lab-entrance': {
    seedSalt: 0x1AB2,
    zones: {
      lobby: { 'concrete-military': 0.85, 'bunker-plate': 0.15 },
      checkpoint: { 'linoleum-olive': 0.55, 'concrete-military': 0.25, 'bunker-plate': 0.2 },
      vault: { 'bunker-plate': 1 },
    },
    fallback: 'concrete-military',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    doormat: {
      sheet: 'armory-floor-decals', offsetY: 1,
      chance: { default: 0.6, lockdown: 0.85 },
      kinds: {
        default: { authorized_stripe_ew: 0.6, authorized_stripe_ew_worn: 0.4 },
        ransacked: { authorized_stripe_ew: 0.15, authorized_stripe_ew_worn: 0.85 },
        lockdown: { authorized_stripe_ew: 1 },
      },
    },
    sills: {
      sheet: 'bunker-floor-decals', decor: 'blast_door', zone: 'vault', width: 3,
      chance: { default: 1 },
      kinds: {
        default: { blast_threshold_ew: 0.7, blast_threshold_ew_worn: 0.3 },
        ransacked: { blast_threshold_ew: 0.1, blast_threshold_ew_worn: 0.9 },
        lockdown: { blast_threshold_ew: 1 },
      },
    },
    lines: [{
      // Lockdown: quarantine tape strung across the checkpoint's middle row.
      sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
      zones: { default: {}, lockdown: { checkpoint: 0.8 } },
    }, {
      sheet: 'bunker-floor-decals', kind: 'queue_line_ew', axis: 'ew', center: true,
      zones: { default: { checkpoint: 0.85 }, ransacked: { checkpoint: 0.7 } },
    }],
    stamps: [{
      sheet: 'bunker-floor-decals', keepClear: true,
      zones: { default: { vault: 0.9 }, lockdown: { vault: 1 } },
      kinds: { default: { freight_lift: 1 } },
    }, {
      sheet: 'medical-floor-decals',
      zones: { default: {}, ransacked: { lobby: 0.4, checkpoint: 0.3 } },
      kinds: { default: { blood_trail: 1 } },
    }],
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.05, ransacked: 0.14, lockdown: 0.035 },
      kinds: {
        default: { boot_prints: 2.5, scuff_marks: 2.5, dust: 2, paperwork: 1.5, grime: 1, cigarette_butts: 0.8, mud: 0.6 },
        ransacked: {
          blood: 2, blood_drag: 1.2, glass: 1.8, shell_casings: 1.6, paperwork: 2, boot_prints: 2, mud: 1.2,
          scuff_marks: 1, grime: 1, mre_wrapper: 0.6, dog_tags: 0.3, cable_cut: 0.3,
        },
        lockdown: { dust: 3, boot_prints: 1.5, scuff_marks: 1.5, grime: 0.8 },
      },
      byZone: {
        checkpoint: { cable_cut: 2, glass: 1.5 },
        vault: { paperwork: 0.3, cigarette_butts: 0.3, mud: 0.4, mre_wrapper: 0, dust: 1.5 },
      },
    }, {
      // Evacuee litter: dropped ID badges, luggage tags and evacuation orders by the door, keycards at the
      // checkpoint, stand-here prints where the queue stood.
      sheet: 'bunker-floor-decals',
      chance: { default: 0.06, ransacked: 0.09, lockdown: 0.03 },
      kinds: {
        default: { evac_papers: 2.5, luggage_tag: 2, id_badge: 1.5, keycard: 0.8, stand_here: 1 },
        ransacked: { evac_papers: 3, luggage_tag: 2.5, id_badge: 2, keycard: 1, stand_here: 0.5 },
      },
      byZone: {
        lobby: { stand_here: 0, keycard: 0.4 },
        checkpoint: { stand_here: 2.5, keycard: 2.5, luggage_tag: 0.4 },
        vault: { stand_here: 0, luggage_tag: 0, evac_papers: 0.3, id_badge: 0.6 },
      },
    }, {
      // Lockdown / ransacked lab breadcrumbs: a chemical spill and bloody prints by the vault.
      sheet: 'medical-floor-decals',
      chance: { default: 0, ransacked: 0.025, lockdown: 0.02 },
      kinds: { default: { chemical_spill: 1, bloody_footprints: 1 }, lockdown: { chemical_spill: 2, biohazard_bag: 1 } },
      byZone: { lobby: { chemical_spill: 0.3, biohazard_bag: 0.3 }, checkpoint: { chemical_spill: 0.6 } },
    }],
  },
  // Level 3 — Experiment labs (`networks['lab-l3']` network corridors): filthy white medical tile, chemical spills
  // and dried blood in the tunnels, reagent debris in alcoves, broken-beaker glass in junctions; breached =
  // biomass + shattered tank glass, ransacked = drag marks + blood, abandoned = drain grime + reagent stains.
  'lab-l3': {
    seedSalt: 0x3E1A1,
    zones: { tunnel: { 'medical-tile': 0.8, 'medical-tile-olive': 0.2 }, junction: { 'medical-tile': 1 }, alcove: { 'medical-tile': 0.7, 'concrete-military': 0.3 } },
    fallback: 'medical-tile',
    variants: {
      default: [0.38, 0.16, 0.16, 0.14, 0.16],
      ransacked: [0.24, 0.14, 0.18, 0.2, 0.24],
      breached: [0.2, 0.12, 0.18, 0.22, 0.28],
    },
    lines: {
      sheet: 'medical-floor-decals',
      kind: 'direction_stripe',
      wornSheet: 'clinic-floor-decals',
      wornKind: 'direction_stripe_worn',
      center: true,
      zones: { default: { tunnel: 0.5 }, ransacked: { tunnel: 0.3 }, breached: { tunnel: 0.2 } },
      worn: { default: 0.35, ransacked: 0.7, breached: 0.85 },
    },
    stamps: [
      {
        sheet: 'vestibule-floor-decals', keepClear: true,
        zones: { default: { junction: 0.4 }, ransacked: { junction: 0.3 }, breached: { junction: 0.25 } },
        kinds: { default: { decon_drain: 0.7, decon_drain_fouled: 0.3 }, ransacked: { decon_drain_fouled: 0.8, decon_drain: 0.2 }, breached: { decon_drain_fouled: 1 } },
      },
      {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { tunnel: 0.25, junction: 0.3 }, breached: { tunnel: 0.35, junction: 0.4 } },
        kinds: { default: { blood_trail: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'lab-floor-decals',
        chance: { default: 0.04, ransacked: 0.07, breached: 0.09 },
        kinds: {
          default: { reagent_green: 1.5, reagent_amber: 1, drain_fouled: 1.2, broken_beakers: 1, dried_blood: 0.6, tank_glass: 0.3, biomass_specks: 0.2 },
          ransacked: { dried_blood: 2.5, drag_marks: 2, broken_beakers: 1.5, reagent_green: 1, reagent_amber: 0.8, tank_glass: 0.6, drain_fouled: 0.8, biomass_specks: 0.3 },
          breached: { biomass_specks: 3, biomass_patch: 2, dried_blood: 2, tank_glass: 2, blood_spatter_dried: 1.5, reagent_green: 0.8, drain_fouled: 0.6 },
        },
        byZone: {
          alcove: { reagent_green: 2, reagent_amber: 2, broken_beakers: 2, drain_fouled: 0.3, biomass_specks: 0.5 },
          junction: { broken_beakers: 1.5, drain_fouled: 1.5 },
        },
      },
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.025, ransacked: 0.04, breached: 0.05 },
        kinds: {
          default: { floor_drain: 1.5, chemical_spill: 1, clipboard: 0.8, swabs_caps: 0.6, bloody_footprints: 0.3 },
          ransacked: { bloody_footprints: 2.5, chemical_spill: 1.5, clipboard: 1, floor_drain: 0.8, biohazard_bag: 1 },
          breached: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.5, floor_drain: 0.6, swabs_caps: 0.8 },
        },
      },
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.015, ransacked: 0.03, breached: 0.04 },
        kinds: {
          default: { formalin_spill: 1.5, drag_smear: 0.6, autopsy_tools: 0.4, toe_tag: 0.3 },
          ransacked: { drag_smear: 2.5, formalin_spill: 1.5, toe_tag: 1, autopsy_tools: 0.8 },
          breached: { drag_smear: 2, formalin_spill: 1, sheet_dropped: 1, toe_tag: 0.8, autopsy_tools: 0.6 },
        },
      },
    ],
  },
  // Level 3 — Experiment labs room kinds (`labL3Interiors`): per-zone floors — `decon` bunker grating +
  // vestibule decals, `tanks` white medical tile, `freezer` frosted diamond plate, `pen` military concrete,
  // `kennel` straw + rat droppings, `nursery` specimen fluid decals; skin `breached` = heavy blood +
  // biomass + shattered glass stamps, `ransacked` = drag + broken glass, `abandoned` = drains + dried spills.
  'lab-l3-rooms': {
    seedSalt: 0x3E1A2,
    zones: {
      decon: { 'bunker-plate': 1 }, tanks: { 'medical-tile': 1 }, theater: { 'medical-tile': 1 }, prep: { 'medical-tile': 0.8, 'vinyl-plain': 0.2 },
      cold: { 'medical-tile': 0.7, 'concrete-military': 0.3 }, freezer: { 'freezer-floor': 1 },
      kennel: { 'medical-tile': 0.6, 'concrete-military': 0.4 }, pen: { 'concrete-military': 0.7, 'medical-tile': 0.3 }, nursery: { 'medical-tile': 1 },
    },
    fallback: 'medical-tile',
    variants: {
      default: [0.38, 0.16, 0.16, 0.14, 0.16],
      ransacked: [0.24, 0.14, 0.18, 0.2, 0.24],
      breached: [0.2, 0.12, 0.18, 0.22, 0.28],
    },
    lines: [
      {
        sheet: 'lab-floor-decals',
        kind: 'decon_grating',
        center: true,
        zones: { default: { decon: 0.9 }, ransacked: { decon: 0.8 }, breached: { decon: 0.7 } },
      },
      {
        sheet: 'medical-floor-decals',
        kind: 'quarantine_tape_ew',
        axis: 'ew',
        center: true,
        zones: { default: {}, breached: { tanks: 0.4, nursery: 0.3 } },
      },
    ],
    stamps: [
      {
        sheet: 'lab-floor-decals',
        zones: { default: {}, ransacked: { tanks: 0.2 }, breached: { tanks: 0.65, nursery: 0.4 } },
        kinds: { default: { specimen_spill: 1 } },
      },
      {
        sheet: 'vestibule-floor-decals', keepClear: true,
        zones: { default: { decon: 0.7 }, ransacked: { decon: 0.55 }, breached: { decon: 0.5 } },
        kinds: {
          default: { decon_drain: 0.75, decon_drain_fouled: 0.25 },
          ransacked: { decon_drain_fouled: 0.7, decon_drain: 0.3 },
          breached: { decon_drain_fouled: 1 },
        },
      },
      {
        sheet: 'clinic-floor-decals',
        zones: { default: { theater: 0.15 }, ransacked: { theater: 0.4, tanks: 0.2 }, breached: { theater: 0.6, tanks: 0.4, nursery: 0.35 } },
        kinds: { default: { or_blood_pool: 1 } },
      },
      {
        sheet: 'medical-floor-decals',
        zones: { default: {}, ransacked: { tanks: 0.25, kennel: 0.15 }, breached: { tanks: 0.35, kennel: 0.25, nursery: 0.3 } },
        kinds: { default: { blood_trail: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'lab-floor-decals',
        chance: { default: 0.04, ransacked: 0.07, breached: 0.1 },
        kinds: {
          default: {
            reagent_green: 1.5, reagent_amber: 1, drain_fouled: 1, broken_beakers: 0.8, dried_blood: 0.5,
            tank_glass: 0.3, biomass_specks: 0.15, drag_marks: 0.2, nursery_fluid: 0.3,
          },
          ransacked: {
            dried_blood: 2.5, drag_marks: 2.5, broken_beakers: 1.5, tank_glass: 1, reagent_green: 0.8, reagent_amber: 0.6,
            drain_fouled: 0.6, blood_spatter_dried: 1.2, biomass_specks: 0.3, nursery_fluid: 0.5,
          },
          breached: {
            biomass_specks: 3, biomass_patch: 2.5, tank_glass: 2.5, dried_blood: 2, blood_spatter_dried: 2,
            drag_marks: 1.5, reagent_green: 0.6, drain_fouled: 0.4, nursery_fluid: 0.8,
          },
        },
        byZone: {
          decon: { reagent_green: 0.3, reagent_amber: 0.3, broken_beakers: 0, drain_fouled: 2, nursery_fluid: 0, cage_straw: 0, rat_droppings: 0 },
          tanks: { tank_glass: 2, nursery_fluid: 0.5, drain_fouled: 0.8 },
          theater: { broken_beakers: 0, tank_glass: 0.3, drain_fouled: 1.5, drag_marks: 1.5 },
          prep: { broken_beakers: 2, reagent_green: 1.5, reagent_amber: 1.5, drain_fouled: 0.5 },
          cold: { dried_blood: 0.4, drain_fouled: 0.3, biomass_specks: 0.2 },
          freezer: { dried_blood: 0, drain_fouled: 0, reagent_green: 0, reagent_amber: 0, broken_beakers: 0, biomass_specks: 0, biomass_patch: 0, nursery_fluid: 0 },
          kennel: { cage_straw: 4, rat_droppings: 3, drain_fouled: 1, broken_beakers: 0.3, tank_glass: 0 },
          pen: { cage_straw: 3, rat_droppings: 2.5, drain_fouled: 0.8, broken_beakers: 0, nursery_fluid: 0 },
          nursery: { nursery_fluid: 3, biomass_specks: 2, biomass_patch: 1.5, reagent_green: 1.5, drain_fouled: 0.8 },
        },
      },
      {
        sheet: 'vestibule-floor-decals', clearOverlay: true,
        chance: { default: 0.03, ransacked: 0.05, breached: 0.04 },
        kinds: {
          default: { chemical_residue: 2, drain_grate: 1.5, decon_puddle: 1, decon_foam: 0.8, wet_footprints: 0.6 },
          ransacked: { blood_wash: 2, suit_scraps: 1.5, drain_grate_rusted: 1.2, chemical_residue: 1, decon_puddle: 0.8 },
          breached: { blood_wash: 2.5, chemical_residue: 1.5, drain_grate_rusted: 1, decon_puddle: 0.6, suit_scraps: 1 },
        },
        byZone: {
          decon: { chemical_residue: 2, decon_foam: 2, decon_puddle: 2, wet_footprints: 2 },
          tanks: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0 },
          theater: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0 },
          kennel: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0, chemical_residue: 0 },
          pen: { decon_foam: 0, decon_puddle: 0, wet_footprints: 0, chemical_residue: 0 },
          freezer: { chemical_residue: 0, drain_grate: 0, decon_puddle: 0, decon_foam: 0, wet_footprints: 0, blood_wash: 0, suit_scraps: 0, drain_grate_rusted: 0 },
        },
      },
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.02, ransacked: 0.04, breached: 0.05 },
        kinds: {
          default: { floor_drain: 1.2, chemical_spill: 1, clipboard: 0.8, swabs_caps: 0.6, bloody_footprints: 0.3 },
          ransacked: { bloody_footprints: 2.5, chemical_spill: 1.2, clipboard: 1, biohazard_bag: 1, floor_drain: 0.6 },
          breached: { biohazard_bag: 2.5, bloody_footprints: 2, chemical_spill: 1.5, floor_drain: 0.5, swabs_caps: 0.8 },
        },
        byZone: {
          decon: { floor_drain: 0.3, clipboard: 0, swabs_caps: 0 },
          freezer: { floor_drain: 0, chemical_spill: 0, clipboard: 0, swabs_caps: 0 },
          kennel: { floor_drain: 0.5, clipboard: 0, swabs_caps: 0 },
          pen: { floor_drain: 0.3, clipboard: 0, swabs_caps: 0 },
        },
      },
      {
        sheet: 'diner-floor-decals',
        chance: { default: 0.12, ransacked: 0.1, breached: 0.12 },
        kinds: {
          default: { frost_patch: 3, ice_puddle: 1.5, water_stain: 1 },
          ransacked: { frost_patch: 2, ice_puddle: 2, blood: 1, blood_drag: 0.8 },
          breached: { frost_patch: 2.5, ice_puddle: 1.5, blood: 1.5, blood_drag: 1 },
        },
        byZone: {
          decon: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          tanks: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          theater: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          prep: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          kennel: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          pen: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
          nursery: { frost_patch: 0, ice_puddle: 0, water_stain: 0, blood: 0, blood_drag: 0 },
        },
      },
      {
        sheet: 'clinic-floor-decals',
        chance: { default: 0.02, ransacked: 0.04, breached: 0.035 },
        kinds: {
          default: { instrument_spill: 1.5, vial_glass: 1, suture_packets: 0.8, surgical_mask: 0.8, scrub_puddle: 0.6 },
          ransacked: { instrument_spill: 2, vial_glass: 2, suture_packets: 1, surgical_mask: 0.8, scrub_puddle: 0.8 },
          breached: { surgical_mask: 2, instrument_spill: 1.5, vial_glass: 1.5, scrub_puddle: 1, suture_packets: 0.8 },
        },
        byZone: {
          decon: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0.3, scrub_puddle: 0 },
          theater: { instrument_spill: 4, suture_packets: 3, scrub_puddle: 4, surgical_mask: 2 },
          prep: { instrument_spill: 2, suture_packets: 2, vial_glass: 1.5 },
          kennel: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0, scrub_puddle: 0 },
          pen: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0, scrub_puddle: 0 },
          freezer: { instrument_spill: 0, vial_glass: 0, suture_packets: 0, surgical_mask: 0.3, scrub_puddle: 0 },
        },
      },
    ],
  },
  // The pump house / substation (`CONFIG.pumpHouseInteriors`): bare concrete slab (the outdoor `metal-grate`
  // deck now and then — its plain centre a steel plate, variants grate / rusted grate / sludge / welded plate),
  // the transformer bay often on grate. `utility-floor-decals`: a sealed 2x2 maintenance hatch (visual only — the
  // ladder down is MULTI-LEVEL), pipe stubs, a sump, leaks, puddles and tools in the pump room; the transformer
  // bay kept bare — scorch marks, grit; the garage's oil and drains over both.
  // The sewers (`networks.sewers` / `networks['sewers-main']`): see `sewers` / `'sewers-main'` in floors/industrial.mjs —
  // the brown-green `sewer-sludge` channel between grate / concrete (upper) or flagstone / shelled (lower) ledges.
  // Level 2 — Research offices (`networks['lab-l2']`): office corridors in olive / government-green institutional
  // VCT (bare sealed slab in the dead-end filing / coffee nooks), the junction lobbies now and then carpeted; the
  // ransacked-research paper drift everywhere — military paperwork, office paper / floppies / staples / toner
  // (`shop-floor-decals`), case files and photos (`lower-level-floor-decals`), dropped ID badges and keycards;
  // ransacked blood, brass and glass, lockdown biohazard bags and bloody prints.
  'lab-l2': {
    seedSalt: 0x12ED0,
    zones: {
      tunnel: { 'linoleum-olive': 0.55, 'linoleum-green': 0.3, 'concrete-military': 0.15 },
      junction: { 'linoleum-green': 0.45, 'linoleum-olive': 0.35, 'carpet-thin': 0.2 },
      alcove: { 'concrete-military': 0.6, 'linoleum-olive': 0.4 },
    },
    fallback: 'linoleum-olive',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.3, 0.14, 0.18, 0.18, 0.2],
      lockdown: [0.58, 0.14, 0.12, 0.08, 0.08],
    },
    stamps: {
      sheet: 'medical-floor-decals',
      zones: { default: {}, ransacked: { tunnel: 0.5, junction: 0.3 }, lockdown: { tunnel: 0.2 } },
      kinds: { default: { blood_trail: 1 } },
    },
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.05, ransacked: 0.1, lockdown: 0.04 },
      kinds: {
        default: { paperwork: 3, boot_prints: 2, scuff_marks: 2.5, dust: 2.5, grime: 1.2, cigarette_butts: 0.6, cable_coil: 0.3 },
        ransacked: {
          paperwork: 4, boot_prints: 2, shell_casings: 1.8, blood: 1.6, blood_drag: 1, glass: 1.6, scuff_marks: 1.2,
          dust: 1, grime: 1, cable_cut: 0.3,
        },
        lockdown: { dust: 3, paperwork: 2, boot_prints: 1.2, scuff_marks: 1.2, blood: 0.4 },
      },
      byZone: { alcove: { dust: 2, paperwork: 1.5, boot_prints: 0.4 }, junction: { cigarette_butts: 2 } },
    }, {
      sheet: 'shop-floor-decals',
      chance: { default: 0.035, ransacked: 0.07, lockdown: 0.03 },
      kinds: {
        default: { paper_sheaf: 3, staples_clips: 1.5, floppy_disks: 1, coffee_mug: 0.4, toner_spill: 0.4 },
        ransacked: { paper_sheaf: 4, floppy_disks: 2, staples_clips: 1.5, toner_spill: 1, coffee_mug: 0.8 },
      },
      byZone: { alcove: { coffee_mug: 3, paper_sheaf: 1.5 } },
    }, {
      sheet: 'lower-level-floor-decals',
      chance: { default: 0.012, ransacked: 0.03, lockdown: 0.015 },
      kinds: { default: { case_files: 3, polaroids: 0.8 }, lockdown: { case_files: 2, broken_seal: 1.5, polaroids: 0.5 } },
    }, {
      sheet: 'bunker-floor-decals',
      chance: { default: 0.01, ransacked: 0.02 },
      kinds: { default: { id_badge: 2, keycard: 1.5, evac_papers: 1 } },
    }, {
      sheet: 'medical-floor-decals',
      chance: { default: 0, ransacked: 0.01, lockdown: 0.025 },
      kinds: {
        default: { bloody_footprints: 1 },
        lockdown: { biohazard_bag: 2, bloody_footprints: 1.5, chemical_spill: 1, clipboard: 1 },
      },
    }],
  },
  // The records room: bare slab under the filing banks (olive VCT now and then), the file vault on riveted
  // `bunker-plate`; the research-paper jackpot drifted ankle-deep — three paper passes (military paperwork, office
  // sheaves / staples, case files / photos / shift logs), heaviest when ransacked and in the vault; lockdown the
  // quarantine tape across the vault and torn evidence seals.
  'lab-records': {
    seedSalt: 0x12ED1,
    zones: { records: { 'concrete-military': 0.55, 'linoleum-olive': 0.45 }, vault: { 'bunker-plate': 1 } },
    fallback: 'concrete-military',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    lines: {
      sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
      zones: { default: {}, lockdown: { vault: 0.7, records: 0.25 } },
    },
    stamps: {
      sheet: 'medical-floor-decals',
      zones: { default: {}, ransacked: { records: 0.3 } },
      kinds: { default: { blood_trail: 1 } },
    },
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.12, ransacked: 0.22, lockdown: 0.09 },
      kinds: {
        default: { paperwork: 5, dust: 2, boot_prints: 1, scuff_marks: 1, grime: 0.8 },
        ransacked: { paperwork: 6, boot_prints: 1.5, dust: 1, glass: 1, shell_casings: 0.8, blood: 0.8, scuff_marks: 0.8 },
        lockdown: { paperwork: 3, dust: 3, boot_prints: 0.8 },
      },
      byZone: { vault: { paperwork: 1.5, boot_prints: 0.4, glass: 0.3 } },
    }, {
      sheet: 'shop-floor-decals',
      chance: { default: 0.05, ransacked: 0.1, lockdown: 0.04 },
      kinds: {
        default: { paper_sheaf: 4, staples_clips: 1.5, floppy_disks: 0.6 },
        ransacked: { paper_sheaf: 5, staples_clips: 2, floppy_disks: 1, toner_spill: 0.4 },
      },
    }, {
      sheet: 'lower-level-floor-decals',
      chance: { default: 0.04, ransacked: 0.08, lockdown: 0.05 },
      kinds: {
        default: { case_files: 4, polaroids: 1, evidence_tag: 0.6 },
        lockdown: { case_files: 3, broken_seal: 2, polaroids: 0.6, evidence_tag: 0.6 },
      },
      byZone: { vault: { case_files: 1.5, broken_seal: 1.5 } },
    }, {
      sheet: 'level-floor-decals',
      chance: { default: 0.02, ransacked: 0.04 },
      kinds: { default: { paper_logs: 1 } },
    }],
  },
  // The ventilation crawl network (`networks['vent-crawl']`: 1-wide `tunnel` duct runs, `junction` chambers, dead-end
  // `alcove` stubs): galvanised `vent-duct` throughout — dented noisy panels, dust film, seam rust, riveted patches by
  // skin. Spy-hole grates sparse: a 2x1 / 1x2 louvered grate stamp or two along the tunnels, 1x1 grates now and then
  // (most at junctions, none in alcoves). Dust bunnies, drifts, crawl scuffs and handprints; dust heaps up in the
  // alcoves. Skins: dusty = deep dust, fouled = grime, filth, mould and rust, breached = claw gouges, blood, drag trails.
  'vent-crawl': {
    seedSalt: 0x7E9C,
    zones: { tunnel: { 'vent-duct': 1 }, junction: { 'vent-duct': 1 }, alcove: { 'vent-duct': 1 } },
    fallback: 'vent-duct',
    variants: {
      default: [0.5, 0.14, 0.16, 0.12, 0.08],
      dusty: [0.4, 0.12, 0.32, 0.08, 0.08],
      fouled: [0.34, 0.12, 0.14, 0.3, 0.1],
      breached: [0.3, 0.3, 0.12, 0.14, 0.14],
    },
    stamps: [
      {
        sheet: 'vent-floor-decals',
        zones: { default: { tunnel: 0.6, junction: 0.25 } },
        kinds: { default: { vent_grate_ew: 1 } },
      },
      {
        sheet: 'vent-floor-decals',
        zones: { default: { tunnel: 0.6 } },
        kinds: { default: { vent_grate_ns: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'vent-floor-decals', clearOverlay: true,
        chance: { default: 0.1, dusty: 0.18, fouled: 0.12, breached: 0.12 },
        kinds: {
          default: { dust_bunny: 2, dust_bunnies: 1.5, dust_drift: 1.5, grime_streaks: 1, crawl_scuffs: 1, rust_spots: 1, rat_droppings: 0.8, handprints: 0.6, drag_trail: 0.3 },
          dusty: { dust_bunny: 3, dust_bunnies: 3, dust_drift: 3, crawl_scuffs: 1.2, handprints: 1, rat_droppings: 1, grime_streaks: 0.5, rust_spots: 0.4 },
          fouled: { grime_streaks: 2.5, filth_smear: 2, mold_bloom: 2, rust_spots: 2, rat_droppings: 1.5, dust_bunny: 0.8, drag_trail: 0.6 },
          breached: { claw_scratches: 2, blood_smear: 2, drag_trail: 2, cloth_scrap: 1.2, handprints: 1, crawl_scuffs: 1, dust_bunny: 0.8, rust_spots: 0.6 },
        },
        byZone: {
          alcove: { dust_bunny: 2, dust_bunnies: 2.5, dust_drift: 2.5, rat_droppings: 2, mold_bloom: 1.5, cloth_scrap: 1.5 },
          junction: { crawl_scuffs: 1.5, handprints: 1.5, drag_trail: 1.5, claw_scratches: 1.5 },
        },
      },
      {
        sheet: 'vent-floor-decals', clearOverlay: true,
        chance: { default: 0.025, dusty: 0.02, breached: 0.03 },
        kinds: {
          default: { vent_grate: 1, vent_grate_bent: 0.15 },
          fouled: { vent_grate: 1, vent_grate_bent: 0.3 },
          breached: { vent_grate: 0.5, vent_grate_bent: 1 },
        },
        byZone: { alcove: { vent_grate: 0, vent_grate_bent: 0 }, junction: { vent_grate: 3, vent_grate_bent: 3 } },
      },
    ],
  },
  // The computer room on the raised access floor (`raised-floor`: perforated airflow panels in the cold aisle,
  // cable cut-outs, lifted-out panels showing the cable void — most when ransacked, via `materialVariants`), the
  // control booth raised, olive VCT or carpet; a taped E-W cable run across the floor, cable coils / junction
  // boxes, printout and floppies; ransacked cut cables, CRT glass, brass; lockdown quarantine tape.
  'lab-servers': {
    seedSalt: 0x12ED2,
    zones: {
      servers: { 'raised-floor': 1 },
      control: { 'raised-floor': 0.5, 'linoleum-olive': 0.3, 'carpet-thin': 0.2 },
    },
    fallback: 'raised-floor',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    materialVariants: {
      'raised-floor': {
        default: [0.58, 0.2, 0.08, 0.12, 0.02],
        ransacked: [0.42, 0.16, 0.08, 0.16, 0.18],
        lockdown: [0.62, 0.2, 0.08, 0.08, 0.02],
      },
    },
    lines: [{
      sheet: 'medical-floor-decals', kind: 'quarantine_tape_ew', axis: 'ew', center: true,
      zones: { default: {}, lockdown: { control: 0.6, servers: 0.3 } },
    }, {
      sheet: 'military-floor-decals', kind: 'cable_run_ew', wornKind: 'cable_run_ew_taped', axis: 'ew', center: true,
      zones: { default: { servers: 0.45 }, ransacked: { servers: 0.35 } },
      worn: { default: 0.5, ransacked: 0.3 },
    }],
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.06, ransacked: 0.13, lockdown: 0.04 },
      kinds: {
        default: { cable_coil: 2, cable_bend: 1.5, cable_taped: 1.5, cable_junction: 1, dust: 2, paperwork: 1.5, scuff_marks: 1 },
        ransacked: { cable_cut: 2.5, cable_coil: 1.5, glass: 2, paperwork: 2, shell_casings: 1, blood: 0.8, boot_prints: 1.2 },
        lockdown: { dust: 3, cable_coil: 1, cable_junction: 0.8, paperwork: 1 },
      },
      byZone: { control: { paperwork: 2.5, cable_junction: 0.3, cable_bend: 0.5 } },
    }, {
      sheet: 'shop-floor-decals',
      chance: { default: 0.03, ransacked: 0.07, lockdown: 0.02 },
      kinds: {
        default: { paper_sheaf: 2, floppy_disks: 2.5, staples_clips: 0.6, coffee_mug: 0.4 },
        ransacked: { floppy_disks: 3, paper_sheaf: 2.5, tv_glass: 2, toner_spill: 0.8, coffee_mug: 0.5 },
      },
      byZone: { control: { coffee_mug: 3, paper_sheaf: 1.5 } },
    }, {
      sheet: 'level-floor-decals',
      chance: { default: 0.015, ransacked: 0.03 },
      kinds: { default: { paper_logs: 1 } },
    }],
  },
  // The meeting room: institutional carpet (`carpet-thin`, `carpet-beige` now and then, green VCT); coffee, crumbs,
  // handouts and staples round the table; ransacked strewn papers, glass, blood; lockdown biohazard bags.
  'lab-meeting': {
    seedSalt: 0x12ED3,
    zones: { meeting: { 'carpet-thin': 0.65, 'carpet-beige': 0.15, 'linoleum-green': 0.2 } },
    fallback: 'carpet-thin',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    decals: [{
      sheet: 'shop-floor-decals',
      chance: { default: 0.06, ransacked: 0.11, lockdown: 0.04 },
      kinds: {
        default: { paper_sheaf: 3, staples_clips: 1.5, coffee_mug: 1.2, floppy_disks: 0.4 },
        ransacked: { paper_sheaf: 4, staples_clips: 1.5, coffee_mug: 1.5, floppy_disks: 0.8, toner_spill: 0.5 },
      },
    }, {
      sheet: 'floor-stains',
      chance: { default: 0.04, ransacked: 0.09, lockdown: 0.03 },
      kinds: {
        default: { paper: 3, crumbs: 1.5, water_stain: 1, grime: 1, boot_prints: 1 },
        ransacked: { paper: 3, glass: 2, blood: 1.2, boot_prints: 2, grime: 1, plaster: 0.6 },
      },
    }, {
      sheet: 'clinic-floor-decals',
      chance: { default: 0.015, ransacked: 0.02 },
      kinds: { default: { coffee_spill: 2, magazines: 1 } },
    }, {
      sheet: 'medical-floor-decals',
      chance: { default: 0, lockdown: 0.025 },
      kinds: { default: { biohazard_bag: 2, clipboard: 1.5, bloody_footprints: 1 } },
    }],
  },
  // The offices: 1990s institutional carpet in the open-plan pool and private offices (`carpet-thin`, beige in
  // some private offices, green VCT now and then), VCT / sheet linoleum in the coffee nook; paper everywhere —
  // office sheaves, staples, floppies, the military paperwork, case files — coffee spills and mugs in the nook;
  // ransacked toner, glass, blood and brass; lockdown biohazard bags and clipboards.
  'lab-office': {
    seedSalt: 0x12ED4,
    zones: {
      pool: { 'carpet-thin': 0.75, 'linoleum-green': 0.25 },
      office: { 'carpet-thin': 0.6, 'carpet-beige': 0.25, 'linoleum-green': 0.15 },
      break: { 'linoleum-olive': 0.5, linoleum: 0.3, 'linoleum-green': 0.2 },
    },
    fallback: 'carpet-thin',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
      lockdown: [0.6, 0.14, 0.12, 0.08, 0.06],
    },
    decals: [{
      sheet: 'shop-floor-decals',
      chance: { default: 0.07, ransacked: 0.13, lockdown: 0.05 },
      kinds: {
        default: { paper_sheaf: 3.5, staples_clips: 1.5, floppy_disks: 1, coffee_mug: 0.6, toner_spill: 0.3 },
        ransacked: { paper_sheaf: 4.5, staples_clips: 1.5, floppy_disks: 1.8, coffee_mug: 0.8, toner_spill: 1.2 },
      },
      byZone: { break: { coffee_mug: 4, paper_sheaf: 0.3, staples_clips: 0.3, floppy_disks: 0.2 } },
    }, {
      sheet: 'military-floor-decals',
      chance: { default: 0.04, ransacked: 0.09, lockdown: 0.03 },
      kinds: {
        default: { paperwork: 3, scuff_marks: 1.5, boot_prints: 1, dust: 1.5, cigarette_butts: 0.5 },
        ransacked: { paperwork: 4, boot_prints: 2, glass: 1.5, blood: 1, shell_casings: 0.8, scuff_marks: 1 },
      },
      byZone: { break: { paperwork: 0.3, cigarette_butts: 3 } },
    }, {
      sheet: 'floor-stains',
      chance: { default: 0.03, ransacked: 0.05 },
      kinds: { default: { crumbs: 2, water_stain: 1.5, grime: 1, paper: 1 }, ransacked: { crumbs: 1.5, glass: 1.5, grime: 1, blood: 0.8 } },
      byZone: { break: { crumbs: 2.5, water_stain: 2, paper: 0.3 }, pool: { crumbs: 0.4 }, office: { crumbs: 0.4 } },
    }, {
      sheet: 'clinic-floor-decals',
      chance: { default: 0.012, ransacked: 0.02 },
      kinds: { default: { coffee_spill: 2, magazines: 1 } },
      byZone: { break: { coffee_spill: 4, magazines: 2 } },
    }, {
      sheet: 'lower-level-floor-decals',
      chance: { default: 0.01, ransacked: 0.025 },
      kinds: { default: { case_files: 3, polaroids: 1 } },
      byZone: { break: { case_files: 0, polaroids: 0 } },
    }, {
      sheet: 'medical-floor-decals',
      chance: { default: 0, lockdown: 0.02 },
      kinds: { default: { biohazard_bag: 2, clipboard: 1.5, bloody_footprints: 1 } },
    }],
  },
};
