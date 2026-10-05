// `CONFIG.floorSets` — ruin, warehouse, factory, power plant, control room, sewers.

export const INDUSTRIAL_FLOORS = {
  // The power plant (`CONFIG.powerPlantInteriors`): sealed concrete / riveted bunker plate (the outdoor `metal-grate`
  // deck now and then) in the turbine hall, the open `trough` of glowing `radioactive-sludge` (`liquid`, animated)
  // behind its hazard-striped lip (`liquidEdge`), the grate `catwalk` over it; radiation trefoils and turbine
  // plinths, cable trenches, a sealed hatch; sludge splashes, glowing prints and drips, irradiated scorches; a
  // tidy vinyl / linoleum control room with its shift logs and a dropped dosimeter, a concrete workshop.
  'power-plant': {
    seedSalt: 0x9E7B,
    zones: {
      hall: { 'concrete-floor': 0.4, 'bunker-plate': 0.3, 'concrete-military': 0.2, 'metal-grate': 0.1 },
      control: { 'vinyl-plain': 0.55, linoleum: 0.45 },
      workshop: { 'concrete-floor': 0.6, 'concrete-military': 0.4 },
      trough: { 'radioactive-sludge': 1 },
      catwalk: { 'metal-grate': 1 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
    liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
    lines: {
      sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
      zones: { default: { hall: 0.5 } },
      worn: { abandoned: 0.3, ransacked: 0.55 },
    },
    stamps: [
      { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.75 }, ransacked: { hall: 0.65 } }, kinds: { default: { radiation_trefoil: 1 } } },
      { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.7 } }, kinds: { default: { turbine_plinth: 1 } } },
      { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.4 } }, kinds: { default: { turbine_plinth: 1 } } },
      { sheet: 'power-plant-floor-decals', zones: { default: { hall: 0.35, workshop: 0.3, control: 0.25 } }, kinds: { default: { cable_trench_ew: 1 } } },
      { sheet: 'utility-floor-decals', zones: { default: { hall: 0.25 } }, kinds: { default: { maintenance_hatch: 1 } } },
      { sheet: 'factory-floor-decals', zones: { default: { workshop: 0.4 } }, kinds: { default: { machine_footprint: 1 } } },
    ],
    decals: [
      {
        sheet: 'power-plant-floor-decals',
        chance: { default: 0.04, ransacked: 0.065 },
        kinds: {
          default: { sludge_splash: 2, sludge_prints: 1.5, sludge_drips: 2, irradiated_stain: 1, sludge_crust: 1.5, dosimeter: 0.3, rad_stencil: 0.5 },
          ransacked: { sludge_splash: 3, sludge_prints: 3, sludge_drips: 2, irradiated_stain: 1.5, sludge_crust: 1.5, dosimeter: 0.6, rad_stencil: 0.4 },
        },
        byZone: {
          control: { sludge_splash: 0.1, sludge_prints: 0.8, sludge_drips: 0, irradiated_stain: 0.2, sludge_crust: 0.1, dosimeter: 4, rad_stencil: 0 },
          workshop: { sludge_splash: 0.5, sludge_drips: 0.5, sludge_crust: 0.5, dosimeter: 1.5, rad_stencil: 0.5 },
          catwalk: { sludge_splash: 1.5, sludge_drips: 2, sludge_prints: 1, irradiated_stain: 0, sludge_crust: 0.5, dosimeter: 0, rad_stencil: 0 },
        },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.03, ransacked: 0.05 },
        kinds: {
          default: {
            sludge_leak: 2, pipe_stub: 1, pipe_stub_open: 0.3, cable_floor: 1, hatch_round: 0.3, scorch_mark: 1, rust_stain: 1,
            coolant_spill: 0.6, drip_puddle: 0.8, bolts_washers: 1, wrench: 0.4, grit: 2,
          },
          ransacked: {
            sludge_leak: 2.5, pipe_stub: 0.6, pipe_stub_open: 1, cable_floor: 1, hatch_round: 0.3, scorch_mark: 2, rust_stain: 1,
            coolant_spill: 1, drip_puddle: 0.8, bolts_washers: 2, wrench: 0.8, grit: 3,
          },
        },
        byZone: {
          control: {
            sludge_leak: 0, pipe_stub: 0, pipe_stub_open: 0, hatch_round: 0, rust_stain: 0, coolant_spill: 0, drip_puddle: 0,
            bolts_washers: 0, wrench: 0, cable_floor: 1.5, scorch_mark: 1, grit: 0.4,
          },
          catwalk: { pipe_stub: 0, pipe_stub_open: 0, cable_floor: 0, hatch_round: 0, coolant_spill: 0 },
        },
      },
      {
        sheet: 'factory-floor-decals',
        chance: { default: 0.02, ransacked: 0.035 },
        kinds: {
          default: { metal_swarf: 2, bolt_plate: 1, weld_spatter: 1, cutting_fluid: 1, scrap_offcuts: 1 },
          ransacked: { metal_swarf: 2, bolt_plate: 1.5, weld_spatter: 1, cutting_fluid: 1, scrap_offcuts: 2.5, chain_links: 1 },
        },
        byZone: {
          workshop: { metal_swarf: 2, weld_spatter: 2, cutting_fluid: 1.5 },
          control: { metal_swarf: 0, bolt_plate: 0, weld_spatter: 0, cutting_fluid: 0, scrap_offcuts: 0, chain_links: 0 },
          catwalk: { bolt_plate: 0, cutting_fluid: 0, scrap_offcuts: 0 },
        },
      },
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.04, ransacked: 0.07 },
        kinds: { default: { paper_logs: 1 } },
        byZone: { hall: { paper_logs: 0 }, workshop: { paper_logs: 0 }, catwalk: { paper_logs: 0 } },
      },
    ],
  },
  // The power plant's pipe galleries (`networks['power-plant-galleries']`): grate ledges either side of the open
  // `radioactive-sludge` channel down every tunnel (its hazard-striped lip on the north ledge, `liquidEdge`), concrete
  // / bunker plate junctions and alcoves; trefoils and sealed hatches, sludge splashes and drips, leaks, rust, grit.
  'power-plant-galleries': {
    seedSalt: 0x9E7C,
    zones: {
      tunnel: { 'metal-grate': 0.8, 'bunker-plate': 0.2 },
      junction: { 'concrete-floor': 0.4, 'bunker-plate': 0.4, 'metal-grate': 0.2 },
      alcove: { 'concrete-floor': 0.6, 'bunker-plate': 0.4 },
      channel: { 'radioactive-sludge': 1 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.42, 0.18, 0.15, 0.13, 0.12], ransacked: [0.3, 0.16, 0.16, 0.18, 0.2] },
    liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
    liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
    stamps: [
      { sheet: 'power-plant-floor-decals', zones: { default: { junction: 0.5 } }, kinds: { default: { radiation_trefoil: 1 } } },
      { sheet: 'utility-floor-decals', zones: { default: { junction: 0.3, alcove: 0.2 } }, kinds: { default: { maintenance_hatch: 1 } } },
    ],
    decals: [
      {
        sheet: 'power-plant-floor-decals',
        chance: { default: 0.06, ransacked: 0.09 },
        kinds: {
          default: { sludge_splash: 3, sludge_prints: 1, sludge_drips: 3, irradiated_stain: 1, sludge_crust: 2, dosimeter: 0.2, rad_stencil: 0.6 },
          ransacked: { sludge_splash: 3, sludge_prints: 2.5, sludge_drips: 3, irradiated_stain: 1.5, sludge_crust: 2, dosimeter: 0.4, rad_stencil: 0.4 },
        },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.05, ransacked: 0.07 },
        kinds: {
          default: { sludge_leak: 3, drip_puddle: 2, rust_stain: 2, pipe_stub: 1, sump_grate: 1, grit: 2, bolts_washers: 0.6, cable_floor: 0.5 },
          ransacked: { sludge_leak: 3, drip_puddle: 2, rust_stain: 2, pipe_stub_open: 1, grit: 3, wrench: 0.5, scorch_mark: 1, bolts_washers: 1 },
        },
      },
    ],
  },
  // The sludge pipeline galleries (`networks['sludge-galleries']`): service walkway grating down the tunnels beside
  // the wall pipe, rough concrete / shelled slab junctions and alcoves, now and then an open `radioactive-sludge`
  // channel (the trough lip on its north ledge); glowing leak puddles and pools (visual only), drip trails off the
  // pipe, corroded and holed grating, handrail feet, pipe-support footings. `flooded`: heavier puddles, tide marks.
  'sludge-galleries': {
    seedSalt: 0x51D6,
    zones: {
      tunnel: { 'metal-grate': 0.85, 'concrete-floor': 0.15 },
      junction: { 'concrete-floor': 0.5, 'concrete-shelled': 0.3, 'metal-grate': 0.2 },
      alcove: { 'concrete-shelled': 0.55, 'concrete-floor': 0.45 },
      channel: { 'radioactive-sludge': 1 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.38, 0.18, 0.18, 0.14, 0.12], ransacked: [0.28, 0.16, 0.2, 0.18, 0.18], flooded: [0.28, 0.14, 0.18, 0.26, 0.14] },
    liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
    liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
    stamps: [
      { sheet: 'sludge-gallery-floor-decals', zones: { default: { junction: 0.45, tunnel: 0.35, alcove: 0.2 }, flooded: { junction: 0.9, tunnel: 0.8, alcove: 0.6 } }, kinds: { default: { leak_pool: 1 } } },
      { sheet: 'sludge-gallery-floor-decals', zones: { default: { tunnel: 0.5, junction: 0.3 } }, kinds: { default: { pipe_footing_ew: 1 } } },
      { sheet: 'power-plant-floor-decals', zones: { default: { junction: 0.35 } }, kinds: { default: { radiation_trefoil: 1 } } },
      { sheet: 'utility-floor-decals', zones: { default: { alcove: 0.25, junction: 0.15 } }, kinds: { default: { maintenance_hatch: 1 } } },
      { sheet: 'sludge-gallery-floor-decals', zones: { default: {}, flooded: { tunnel: 0.7, junction: 0.6 } }, kinds: { default: { leak_pool: 1 } } },
    ],
    decals: [
      {
        sheet: 'sludge-gallery-floor-decals',
        chance: { default: 0.07, ransacked: 0.09, flooded: 0.14 },
        kinds: {
          default: { leak_puddle: 2.5, leak_puddle_small: 3, leak_puddle_drying: 1.5, drip_trail: 3, drip_trail_rust: 1.5, seep_crack: 1.2, grate_corroded: 2, grate_holed: 0.4, handrail_foot: 1, valve_wheel: 0.2, warning_tag: 0.3 },
          ransacked: { leak_puddle: 2.5, leak_puddle_small: 2.5, leak_puddle_drying: 1.5, drip_trail: 2.5, drip_trail_rust: 1.5, seep_crack: 1.2, grate_corroded: 2, grate_holed: 0.8, handrail_foot: 1.5, valve_wheel: 0.6, sample_jar: 0.6, warning_tag: 0.6 },
          flooded: { leak_puddle: 4, leak_puddle_small: 3, leak_puddle_drying: 1, drip_trail: 2.5, seep_crack: 1.5, grate_corroded: 2.5, grate_holed: 0.6, tide_mark: 3, sludge_wash: 4, sample_jar: 0.3 },
        },
        // Grating wear keeps to the walkways; the slab cracks off them.
        byZone: { tunnel: { seep_crack: 0.3 }, junction: { grate_corroded: 0.3, grate_holed: 0.2, handrail_foot: 0.2 }, alcove: { grate_corroded: 0, grate_holed: 0, handrail_foot: 0 } },
      },
      {
        sheet: 'power-plant-floor-decals',
        chance: { default: 0.03, ransacked: 0.05, flooded: 0.04 },
        kinds: {
          default: { sludge_splash: 2, sludge_prints: 1, sludge_drips: 2, irradiated_stain: 1, sludge_crust: 1.5, rad_stencil: 0.5 },
          ransacked: { sludge_splash: 2, sludge_prints: 2.5, sludge_drips: 2, irradiated_stain: 1.5, sludge_crust: 1.5, dosimeter: 0.5 },
          flooded: { sludge_splash: 3, sludge_drips: 2, sludge_crust: 3, irradiated_stain: 1 },
        },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.03, ransacked: 0.05, flooded: 0.03 },
        kinds: {
          default: { sludge_leak: 2, drip_puddle: 1, rust_stain: 2.5, pipe_stub: 1, grit: 2, bolts_washers: 0.6 },
          ransacked: { sludge_leak: 2, rust_stain: 2, pipe_stub_open: 1, grit: 2.5, wrench: 0.6, scorch_mark: 1, bolts_washers: 1 },
          flooded: { sludge_leak: 3, drip_puddle: 2, rust_stain: 2, water_puddle: 1, pipe_stub_open: 1 },
        },
      },
    ],
  },
  // The raised factory control room (`controlRoomInteriors`): office vinyl / linoleum, boot prints, coffee
  // crumbs and the shift logs scattered off the desks; glass from the windows once it's been ransacked.
  'control-room': {
    seedSalt: 0xC0A8,
    zones: { overlook: { 'vinyl-plain': 0.6, linoleum: 0.4 } },
    fallback: 'vinyl-plain',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    decals: [
      {
        sheet: 'floor-stains',
        chance: { default: 0.06, ransacked: 0.12 },
        kinds: {
          default: { boot_prints: 3, grime: 2, paper: 2, crumbs: 1, water_stain: 1 },
          ransacked: { glass: 3, boot_prints: 2.5, paper: 2.5, grime: 2, blood: 0.8, soot: 0.8 },
        },
      },
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.05, ransacked: 0.09 },
        kinds: { default: { paper_logs: 1 } },
      },
    ],
  },
  // The concrete ruin's rubble basement (`bunkerTemplates['rubble-basement']`): the shelled slab, the spill
  // of rubble lit from the hole above (`debris_spill` stamp), slab chunks, plaster, damp and mildew.
  'ruin-basement': {
    seedSalt: 0x7B2B,
    zones: { floor: { 'concrete-shelled': 0.8, 'concrete-floor': 0.2 } },
    fallback: 'concrete-shelled',
    variants: { default: [0.3, 0.26, 0.2, 0.08, 0.16] },
    stamps: {
      sheet: 'level-floor-decals',
      zones: { default: { floor: 0.9 } },
      kinds: { default: { debris_spill: 1 } },
    },
    decals: [
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.1 },
        kinds: { default: { plaster_chunks: 3, slab_chunks: 2.5, light_shaft_down: 0.6 } },
      },
      {
        sheet: 'ruin-floor-decals',
        chance: { default: 0.12 },
        kinds: { default: { rubble: 3, brick_chunks: 1.5, plaster_dust: 2, rebar_bits: 1, ceiling_debris: 1.5, broken_glass: 0.8, shell_casings: 0.5 } },
      },
      {
        sheet: 'basement-floor-decals',
        chance: { default: 0.05 },
        kinds: { default: { mildew: 2, efflorescence: 1.5, mouse_droppings: 1, slab_crack: 1.5 } },
      },
    ],
  },
  // Concrete ruin interiors (`CONFIG.ruinInteriors`): the shared `concrete-shelled` slab (cracked, spalled to the
  // rebar, scorched, ash-drifted; old `concrete-floor` now and then) under `ruin-floor-decals`. Shelled: rubble,
  // brick, glass, brass, shell pits; burnt: scorch, ash, soot, charred debris; collapsed: ceiling chunks and
  // plaster, and the 2x2 `floor_hole` stamp most often (its drop to the rubble basement: `ruinInteriors.levels`).
  ruin: {
    seedSalt: 0x7B1F,
    zones: {
      hall: { 'concrete-shelled': 0.8, 'concrete-floor': 0.2 },
      back: { 'concrete-shelled': 0.7, 'concrete-floor': 0.3 },
    },
    skinZones: { burnt: { hall: { 'concrete-shelled': 1 }, back: { 'concrete-shelled': 1 } } },
    fallback: 'concrete-shelled',
    variants: {
      default: [0.34, 0.26, 0.16, 0.1, 0.14],
      burnt: [0.3, 0.14, 0.08, 0.28, 0.2],
      collapsed: [0.3, 0.26, 0.22, 0.06, 0.16],
    },
    stamps: {
      sheet: 'ruin-floor-decals',
      zones: { default: { hall: 0.3 }, burnt: { hall: 0.2 }, collapsed: { hall: 0.7, back: 0.35 } },
      kinds: { default: { floor_hole: 1 } },
    },
    decals: [
      {
        sheet: 'ruin-floor-decals',
        chance: { default: 0.16, burnt: 0.15, collapsed: 0.17 },
        kinds: {
          default: {
            rubble: 3, brick_chunks: 1.5, plaster_dust: 2, rebar_bits: 1, broken_glass: 2, scorch_mark: 0.8, ash_pile: 0.3,
            soot: 0.5, burnt_debris: 0.3, shell_casings: 2.5, blood_pool: 0.6, blood_spatter: 1, ceiling_chunk: 0.4,
            ceiling_debris: 0.6, shell_pit: 1.2, rebar_hole: 0.4,
          },
          burnt: {
            rubble: 1, brick_chunks: 0.5, plaster_dust: 0.5, rebar_bits: 0.5, broken_glass: 1, scorch_mark: 3, ash_pile: 3,
            soot: 3, burnt_debris: 3, shell_casings: 0.5, blood_pool: 0.3, blood_spatter: 0.3, ceiling_chunk: 0.3,
            ceiling_debris: 0.5, shell_pit: 0.2, rebar_hole: 0.2,
          },
          collapsed: {
            rubble: 3, brick_chunks: 1, plaster_dust: 3, rebar_bits: 1.5, broken_glass: 1, scorch_mark: 0.3, ash_pile: 0.2,
            soot: 0.3, burnt_debris: 0.3, shell_casings: 0.6, blood_pool: 0.4, blood_spatter: 0.5, ceiling_chunk: 3,
            ceiling_debris: 3, shell_pit: 0.2, rebar_hole: 1.2,
          },
        },
        byZone: { back: { rubble: 1.5, ceiling_chunk: 1.5, shell_casings: 0.5, broken_glass: 0.5 } },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.04, burnt: 0.05 },
        kinds: {
          default: { boot_prints: 2, grime: 1.5, plaster: 2, paper: 1, blood: 0.8 },
          burnt: { soot: 3, grime: 1.5, boot_prints: 1, plaster: 0.5 },
        },
      },
    ],
  },
  // The sewers' upper storm-drain level (`networks.sewers`): metal-grate and concrete ledges either side of the open
  // brown-green `sewer-sludge` channel (`liquid`, animated) down every tunnel, its brick kerb on the north ledge
  // (`liquidEdge`, floor-litter's `channel_kerb`), concrete junctions and alcoves — a sealed hatch, the odd cave-in
  // `rubble_spill`; slime, drips, silt and foam off the channel, the ladder shafts' grime rings and street-grate
  // light in the junctions, fungus and washed-up junk in the alcoves, rats; utility leaks and puddles.
  sewers: {
    seedSalt: 0x5E3B,
    zones: {
      tunnel: { 'metal-grate': 0.6, 'concrete-floor': 0.4 },
      junction: { 'concrete-floor': 0.7, 'metal-grate': 0.3 },
      alcove: { 'concrete-floor': 0.8, 'concrete-shelled': 0.2 },
      channel: { 'sewer-sludge': 1 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.45, 0.15, 0.15, 0.13, 0.12] },
    liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
    liquidEdge: { sheet: 'floor-litter', kind: 'channel_kerb' },
    stamps: [
      { sheet: 'floor-litter', zones: { default: { alcove: 0.25, junction: 0.1 }, ransacked: { alcove: 0.35, junction: 0.15 } }, kinds: { default: { rubble_spill: 1 } } },
      { sheet: 'utility-floor-decals', zones: { default: { junction: 0.2 } }, kinds: { default: { maintenance_hatch: 1 } } },
    ],
    decals: [
      {
        sheet: 'floor-rust',
        chance: { default: 0.06, ransacked: 0.09 },
        kinds: {
          default: {
            slime_sheen: 2, slime_trail: 1.5, drip_stain: 2.5, sludge_prints: 0.8, shaft_grime: 0.5, grate_light: 0.5,
            washed_junk: 1.2, dead_rat: 0.3, fungus: 0.5, sludge_foam: 1.5,
          },
          ransacked: {
            slime_sheen: 2, slime_trail: 1.5, drip_stain: 2.5, sludge_prints: 2.5, shaft_grime: 0.5, grate_light: 0.5,
            washed_junk: 2, dead_rat: 0.6, fungus: 0.4, sludge_foam: 1.5,
          },
        },
        byZone: {
          junction: { shaft_grime: 4, grate_light: 4, slime_trail: 0.5 },
          alcove: { fungus: 3, washed_junk: 2, sludge_foam: 0.3, shaft_grime: 0, grate_light: 0 },
          tunnel: { shaft_grime: 0.3, grate_light: 0.3 },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.03, ransacked: 0.05 },
        kinds: {
          default: { silt_drift: 2, rat_droppings: 1.5, rubble_floor: 0.6, brick_chunks: 0.6, wrappers: 0.5, tin_cans: 0.5 },
          ransacked: { silt_drift: 2, rat_droppings: 1.5, rubble_floor: 0.8, brick_chunks: 0.8, wrappers: 1, tin_cans: 1, batteries: 0.4 },
        },
        byZone: { alcove: { rubble_floor: 2.5, rat_droppings: 2 } },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.05, ransacked: 0.08 },
        kinds: {
          default: { water_puddle: 3, drip_puddle: 2, sludge_leak: 2, rust_stain: 2, grit: 2, pipe_stub: 1, sump_grate: 1, bolts_washers: 0.5 },
          ransacked: { water_puddle: 3, drip_puddle: 2, sludge_leak: 2, rust_stain: 2, grit: 3, pipe_stub_open: 1, wrench: 0.5, scorch_mark: 1 },
        },
      },
    ],
  },
  // The sewers' lower main line (`networks['sewers-main']`, a grate-hole ladder down from a storm-drain junction):
  // older and grimier than the storm drain — worn `stone-flag` and shelled concrete ledges (rotted grate now and
  // then) either side of the `sewer-sludge` channel and its brick kerb (`liquidEdge`), flagstone / shelled junction
  // chambers, silted earth in the dead-end stash alcoves; cave-in `rubble_spill`s often (alcoves, then junctions and
  // tunnels), collapsed-rubble floor and fallen brick, heavy silt, slime, drips, foam, mildew and rats; ladder-shaft
  // grime and grate light in the junctions; very rarely a glowing `power-plant-floor-decals` leak.
  'sewers-main': {
    seedSalt: 0x5E3C,
    zones: {
      tunnel: { 'stone-flag': 0.45, 'concrete-shelled': 0.35, 'metal-grate': 0.2 },
      junction: { 'stone-flag': 0.5, 'concrete-shelled': 0.5 },
      alcove: { 'packed-dirt': 0.5, 'concrete-shelled': 0.3, 'stone-flag': 0.2 },
      channel: { 'sewer-sludge': 1 },
    },
    fallback: 'concrete-shelled',
    variants: { default: [0.32, 0.2, 0.18, 0.14, 0.16], ransacked: [0.26, 0.18, 0.2, 0.16, 0.2] },
    liquidVariants: [0.3, 0.2, 0.1, 0.22, 0.18],
    liquidEdge: { sheet: 'floor-litter', kind: 'channel_kerb' },
    stamps: [
      { sheet: 'floor-litter', zones: { default: { alcove: 0.55, junction: 0.3, tunnel: 0.25 } }, kinds: { default: { rubble_spill: 1 } } },
      { sheet: 'floor-litter', zones: { default: { alcove: 0.3, tunnel: 0.2 } }, kinds: { default: { rubble_spill: 1 } } },
      { sheet: 'utility-floor-decals', zones: { default: { junction: 0.12 } }, kinds: { default: { maintenance_hatch: 1 } } },
    ],
    decals: [
      {
        sheet: 'floor-rust',
        chance: { default: 0.08, ransacked: 0.11 },
        kinds: {
          default: {
            slime_sheen: 2.5, slime_trail: 2, drip_stain: 3, sludge_prints: 0.6, shaft_grime: 0.4, grate_light: 0.3,
            washed_junk: 1, dead_rat: 0.6, fungus: 1.2, sludge_foam: 2,
          },
          ransacked: {
            slime_sheen: 2.5, slime_trail: 2, drip_stain: 3, sludge_prints: 2, shaft_grime: 0.4, grate_light: 0.3,
            washed_junk: 1.5, dead_rat: 1, fungus: 1, sludge_foam: 2,
          },
        },
        byZone: {
          junction: { shaft_grime: 4, grate_light: 3, slime_trail: 0.5 },
          alcove: { fungus: 3, washed_junk: 2, sludge_foam: 0.3, shaft_grime: 0, grate_light: 0 },
          tunnel: { shaft_grime: 0.2, grate_light: 0.2 },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.06, ransacked: 0.08 },
        kinds: {
          default: { silt_drift: 3, rat_droppings: 2.5, rubble_floor: 2, brick_chunks: 1.5, grit: 1, tin_cans: 0.4, wrappers: 0.3 },
          ransacked: { silt_drift: 3, rat_droppings: 2.5, rubble_floor: 2, brick_chunks: 1.5, grit: 1, tin_cans: 0.8, wrappers: 0.6, batteries: 0.4 },
        },
        byZone: { alcove: { rubble_floor: 2, brick_chunks: 1.5, rat_droppings: 1.5 }, junction: { silt_drift: 0.6 } },
      },
      {
        sheet: 'ruin-floor-decals',
        chance: { default: 0.025 },
        kinds: { default: { rubble: 2, brick_chunks: 1.5, plaster_dust: 0.5, rebar_bits: 0.3 } },
        byZone: { alcove: { rubble: 2, brick_chunks: 2 } },
      },
      {
        sheet: 'basement-floor-decals',
        chance: { default: 0.025 },
        kinds: { default: { mildew: 2, efflorescence: 1.5, mouse_droppings: 1, slab_crack: 1, rust_ring: 0.4 } },
      },
      {
        sheet: 'power-plant-floor-decals',
        chance: { default: 0.004 },
        kinds: { default: { sludge_drips: 2, sludge_splash: 1 } },
      },
    ],
  },
  // The warehouse (`CONFIG.warehouseInteriors`): sealed concrete on the floor and the dock strip, a hazard
  // stripe along the roll-up doors' north row, yellow aisle lines across the floor, a hazard lane through
  // the dock; pallet ghosts where stock stood, forklift tracks, oil, shrink wrap, broken pallets, spilled
  // stock once ransacked; a tidy vinyl / linoleum office box.
  warehouse: {
    seedSalt: 0xA4E2,
    zones: {
      floor: { 'concrete-floor': 0.7, 'concrete-military': 0.3 },
      dock: { 'concrete-floor': 0.7, 'concrete-military': 0.3 },
      office: { 'vinyl-plain': 0.6, linoleum: 0.4 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    doormat: {
      sheet: 'storefront-floor-decals', offsetY: 1,
      chance: { default: 0.5, ransacked: 0.3 },
      kinds: { default: { doormat_worn: 0.75, doormat: 0.25 } },
    },
    lines: [
      {
        sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
        zones: { default: { floor: 0.75 } },
        worn: { abandoned: 0.25, ransacked: 0.5 },
      },
      {
        sheet: 'warehouse-floor-decals', kind: 'aisle_line_ew', wornKind: 'aisle_line_ew_worn', axis: 'ew', stall: 4,
        zones: { default: { floor: 0.85 }, ransacked: { floor: 0.75 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
      {
        sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', center: true,
        zones: { default: { dock: 0.5 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
    ],
    stamps: [
      { sheet: 'warehouse-floor-decals', zones: { default: { floor: 0.6, dock: 0.7 } }, kinds: { default: { pallet_ghost: 1 } } },
      { sheet: 'warehouse-floor-decals', zones: { default: { floor: 0.35 } }, kinds: { default: { pallet_ghost: 1 } } },
      { sheet: 'floor-garage', zones: { default: { floor: 0.15, dock: 0.2 } }, kinds: { default: { oil_slick: 1 } } },
    ],
    decals: [
      {
        sheet: 'floor-garage',
        chance: { default: 0.05, ransacked: 0.08 },
        kinds: {
          default: { oil_stain: 2, oil_drip: 2, tire_marks: 3, grime: 2, sawdust: 1.5, drain_grate: 0.4 },
          ransacked: { oil_stain: 2, oil_drip: 2, tire_marks: 3, grime: 3, sawdust: 1.5, bolts: 1, drain_grate: 0.4 },
        },
        byZone: { office: { tire_marks: 0, oil_stain: 0.2, oil_drip: 0.2, drain_grate: 0, sawdust: 0.3 } },
      },
      {
        sheet: 'warehouse-floor-decals',
        chance: { default: 0.06, ransacked: 0.1 },
        kinds: {
          default: { pallet_shadow: 3, forklift_tracks: 3, shrink_wrap: 1.5, pallet_boards: 0.8 },
          ransacked: { pallet_shadow: 2, forklift_tracks: 2.5, shrink_wrap: 3, pallet_boards: 2.5 },
        },
        byZone: {
          dock: { pallet_shadow: 1.5, pallet_boards: 1.5 },
          office: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0.2, pallet_boards: 0 },
        },
      },
      {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.025, ransacked: 0.07 },
        kinds: {
          default: { cardboard: 3, wrappers: 1, boot_prints: 1.5, receipts: 0.5 },
          ransacked: { cardboard: 4, wrappers: 2, boot_prints: 2, receipts: 1.5, bottle_glass: 0.8 },
        },
        byZone: { office: { cardboard: 0.3, receipts: 4, wrappers: 1.5 } },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0, ransacked: 0.04 },
        kinds: { default: { tin_cans: 4, splinters: 2, grit: 1 } },
        byZone: { office: { tin_cans: 0.3, splinters: 0 } },
      },
    ],
  },
  // The factory floor (`CONFIG.factoryInteriors`): sealed concrete (the outdoor `metal-grate` deck now and then)
  // on the machinery floor — a hazard stripe under the roll-up doors, yellow N-S walkway lines and a cross aisle,
  // machine footprints where machines stand or stood, a KEEP CLEAR box; cutting fluid, coolant, oil, swarf,
  // chain, offcuts and weld spatter; a tidy vinyl / linoleum control room and a tiled locker room with a drain.
  factory: {
    seedSalt: 0xFAC8,
    zones: {
      floor: { 'concrete-floor': 0.6, 'concrete-military': 0.3, 'metal-grate': 0.1 },
      control: { 'vinyl-plain': 0.6, linoleum: 0.4 },
      lockers: { 'medical-tile': 0.4, 'linoleum-green': 0.35, 'vinyl-checker': 0.25 },
    },
    fallback: 'concrete-floor',
    variants: { default: [0.42, 0.2, 0.15, 0.12, 0.11], ransacked: [0.28, 0.16, 0.16, 0.18, 0.22] },
    lines: [
      {
        sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
        zones: { default: { floor: 0.7 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
      {
        sheet: 'warehouse-floor-decals', kind: 'aisle_line_ew', wornKind: 'aisle_line_ew_worn', axis: 'ew', center: true,
        zones: { default: { floor: 0.5 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
      {
        sheet: 'factory-floor-decals', kind: 'walkway_line', wornKind: 'walkway_line_worn', stall: 6,
        zones: { default: { floor: 0.8 }, ransacked: { floor: 0.7 } },
        worn: { abandoned: 0.3, ransacked: 0.55 },
      },
    ],
    stamps: [
      { sheet: 'factory-floor-decals', zones: { default: { floor: 0.75 } }, kinds: { default: { machine_footprint: 1 } } },
      { sheet: 'factory-floor-decals', zones: { default: { floor: 0.45 }, ransacked: { floor: 0.6 } }, kinds: { default: { machine_footprint: 1 } } },
      { sheet: 'factory-floor-decals', zones: { default: { floor: 0.4 } }, kinds: { default: { keep_clear: 1 } } },
      { sheet: 'floor-garage', zones: { default: { floor: 0.25 }, ransacked: { floor: 0.35 } }, kinds: { default: { oil_slick: 1 } } },
    ],
    decals: [
      {
        sheet: 'factory-floor-decals',
        chance: { default: 0.045, ransacked: 0.08 },
        kinds: {
          default: { cutting_fluid: 2, metal_swarf: 3, chain_links: 0.6, scrap_offcuts: 1.5, weld_spatter: 1.2, bolt_plate: 0.8 },
          ransacked: { cutting_fluid: 2.5, metal_swarf: 3, chain_links: 1.2, scrap_offcuts: 3, weld_spatter: 1, bolt_plate: 1.5 },
        },
        byZone: {
          control: { cutting_fluid: 0, metal_swarf: 0, chain_links: 0, scrap_offcuts: 0, weld_spatter: 0, bolt_plate: 0 },
          lockers: { cutting_fluid: 0, metal_swarf: 0, chain_links: 0, scrap_offcuts: 0, weld_spatter: 0, bolt_plate: 0 },
        },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.03, ransacked: 0.05 },
        kinds: {
          default: { coolant_spill: 2, rust_stain: 1, water_puddle: 1, drip_puddle: 0.8, bolts_washers: 1.5, wrench: 0.5, grit: 2.5, scorch_mark: 0.3, cable_floor: 0.6 },
          ransacked: { coolant_spill: 2.5, rust_stain: 1, water_puddle: 1.2, drip_puddle: 0.8, bolts_washers: 2.5, wrench: 1, grit: 3, scorch_mark: 0.8, cable_floor: 0.6 },
        },
        byZone: {
          control: { coolant_spill: 0, rust_stain: 0, water_puddle: 0, drip_puddle: 0, bolts_washers: 0, wrench: 0, grit: 0.4, scorch_mark: 1, cable_floor: 1.5 },
          lockers: { coolant_spill: 0, rust_stain: 0.3, water_puddle: 3, drip_puddle: 2, bolts_washers: 0, wrench: 0, grit: 0.4, scorch_mark: 0, cable_floor: 0 },
        },
      },
      {
        sheet: 'floor-garage',
        chance: { default: 0.04, ransacked: 0.065 },
        kinds: {
          default: { oil_drip: 2.5, oil_stain: 2, grime: 2.5, bolts: 1, sawdust: 0.6, drain_grate: 0.4 },
          ransacked: { oil_drip: 2, oil_stain: 2.5, oil_stain_large: 1, grime: 3, bolts: 1.5, kitty_litter: 0.6, drain_grate: 0.4 },
        },
        byZone: {
          control: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, bolts: 0, sawdust: 0, kitty_litter: 0, drain_grate: 0, grime: 0 },
          lockers: { oil_drip: 0, oil_stain: 0, oil_stain_large: 0, bolts: 0, sawdust: 0, kitty_litter: 0, drain_grate: 0, grime: 0 },
        },
      },
      {
        sheet: 'medical-floor-decals',
        chance: { default: 0.03 },
        kinds: { default: { floor_drain: 1 } },
        byZone: { floor: { floor_drain: 0 }, control: { floor_drain: 0 } },
      },
      {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.02, ransacked: 0.05 },
        kinds: {
          default: { boot_prints: 2, receipts: 1, scuff_marks: 1.5, water_stain: 1 },
          ransacked: { boot_prints: 2.5, receipts: 2.5, scuff_marks: 1.5, water_stain: 1, wrappers: 1.5, bottle_glass: 0.8 },
        },
        byZone: {
          floor: { receipts: 0.2, water_stain: 0, wrappers: 0.5, bottle_glass: 0.5 },
          control: { receipts: 3, water_stain: 0.3 },
          lockers: { receipts: 0.2, water_stain: 2 },
        },
      },
    ],
  },
};
