// `CONFIG.floorSets` — shanty, greenhouse, barn, barn loft, boathouse, stilt shack, mine.

export const RURAL_FLOORS = {
  // The boathouse (`CONFIG.boathouseInteriors`): plank dock, the `slip` indoor swamp water (`liquid`:
  // its cells take `liquidVariants` and nothing lands on them). The `dock-plank` / `dock-floor-decals`
  // sheets are generic wet-dock floors — stilt shack, fishing shack and piers can reuse them.
  boathouse: {
    seedSalt: 0xF1BA,
    zones: { dock: { 'dock-plank': 0.85, 'rustic-plank': 0.15 }, slip: { 'swamp-water': 1 } },
    skinZones: { rotted: { dock: { 'dock-plank': 1 } } },
    fallback: 'dock-plank',
    variants: {
      default: [0.45, 0.08, 0.15, 0.17, 0.15],
      ransacked: [0.4, 0.1, 0.15, 0.2, 0.15],
      rotted: [0.25, 0.17, 0.25, 0.18, 0.15],
    },
    liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
    liquidEdge: { sheet: 'dock-floor-decals', kind: 'dock_edge' },
    decals: [
      {
        sheet: 'dock-floor-decals',
        chance: { default: 0.08, ransacked: 0.15, rotted: 0.18 },
        kinds: {
          default: { damp_rot: 2, water_puddle: 2, fish_scales: 1.5, rope_scrap: 1, algae_slime: 1, rot_hole: 0.5, grime: 1 },
          ransacked: {
            wet_prints: 4, fish_guts: 2, fish_scales: 2, bait_spill: 2, rope_scrap: 1.5, grime: 2, water_puddle: 1,
            rot_hole: 0.5,
          },
          rotted: {
            rot_hole: 3, rot_hole_large: 1.5, missing_plank: 2, damp_rot: 3, algae_slime: 2, water_puddle: 1.5,
            fish_scales: 0.5,
          },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0, ransacked: 0.05 },
        kinds: { default: { tin_cans: 2, wrappers: 2, cigarette_butts: 1.5, burnt_paper: 1 } },
      },
    ],
  },
  // The stilt shack (`CONFIG.stiltShackInteriors`): the boathouse's dock planks, damp rot and fish scraps,
  // and the hermit's leavings — tin cans, butts, burnt paper, a blanket scrap.
  'stilt-shack': {
    seedSalt: 0xF157,
    zones: { room: { 'dock-plank': 0.8, 'rustic-plank': 0.2 } },
    skinZones: { rotted: { room: { 'dock-plank': 1 } } },
    fallback: 'dock-plank',
    variants: {
      default: [0.45, 0.08, 0.15, 0.17, 0.15],
      ransacked: [0.4, 0.1, 0.15, 0.2, 0.15],
      rotted: [0.25, 0.17, 0.25, 0.18, 0.15],
    },
    decals: [
      {
        sheet: 'dock-floor-decals',
        chance: { default: 0.1, ransacked: 0.14, rotted: 0.2 },
        kinds: {
          default: { damp_rot: 3, water_puddle: 1.5, fish_scales: 2, fish_guts: 0.5, rope_scrap: 1, algae_slime: 1, grime: 1.5, rot_hole: 0.5 },
          ransacked: { wet_prints: 3, damp_rot: 2, fish_guts: 1.5, bait_spill: 1.5, grime: 2, rope_scrap: 1, rot_hole: 0.5 },
          rotted: { damp_rot: 4, rot_hole: 3, rot_hole_large: 1.5, missing_plank: 1.5, algae_slime: 2, water_puddle: 1.5 },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.08, ransacked: 0.12, rotted: 0.05 },
        kinds: { default: { tin_cans: 3, cigarette_butts: 2, burnt_paper: 2, blanket_scrap: 1, wrappers: 1 } },
      },
    ],
  },
  // The greenhouse (`CONFIG.greenhouseInteriors`): dirt beds and a pea-gravel walkway, the benches on
  // either. Overgrown: weed mats over the beds and weeds through the gravel; shattered: fallen panes and
  // glass everywhere, rain pooled under the gaps.
  greenhouse: {
    seedSalt: 0xF16E,
    zones: {
      beds: { 'packed-dirt': 1 },
      aisle: { 'gravel-floor': 0.8, 'concrete-floor': 0.2 },
      benches: { 'gravel-floor': 0.5, 'packed-dirt': 0.5 },
    },
    fallback: 'packed-dirt',
    variants: {
      default: [0.4, 0.2, 0.15, 0.12, 0.13],
      overgrown: [0.3, 0.15, 0.13, 0.14, 0.28],
      shattered: [0.34, 0.16, 0.14, 0.14, 0.22],
    },
    stamps: {
      sheet: 'greenhouse-floor-decals',
      zones: {
        default: { beds: 0.25 },
        overgrown: { beds: 0.85, benches: 0.45, aisle: 0.3 },
        shattered: { beds: 0.5, aisle: 0.6, benches: 0.5 },
      },
      kinds: { default: { weed_overgrowth: 1 }, shattered: { fallen_pane: 1 } },
    },
    decals: [
      {
        sheet: 'greenhouse-floor-decals',
        chance: { default: 0.12, overgrown: 0.24, shattered: 0.26 },
        kinds: {
          default: {
            dead_leaves: 3, potting_soil: 2, weeds_tuft: 2, pot_shards: 1.5, moss: 0.8, glass_shards: 0.6,
            glass_glints: 0.6, dandelions: 0.5,
          },
          overgrown: {
            weeds_tuft: 4, weeds_patch: 3.5, dandelions: 2, moss: 2, dead_leaves: 1.5, potting_soil: 0.8, pot_shards: 0.6,
          },
          shattered: {
            glass_shards: 4, glass_shards_large: 3, glass_glints: 3, rain_puddle: 1.5, dead_leaves: 1.2, pot_shards: 1,
            weeds_tuft: 0.8, potting_soil: 0.5,
          },
        },
        byZone: {
          beds: { weeds_tuft: 1.6, weeds_patch: 2, dandelions: 1.5, potting_soil: 1.5, moss: 1.3, glass_glints: 0.6 },
          aisle: { weeds_patch: 0.4, moss: 0.4, glass_glints: 1.6, dead_leaves: 1.3 },
          benches: { pot_shards: 2.5, potting_soil: 2 },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.04 },
        kinds: { default: { straw: 3, grit: 1.5, splinters: 1 }, shattered: { mud_puddle: 2, straw: 2, splinters: 1.5 } },
        byZone: { beds: { straw: 2 } },
      },
    ],
  },
  // The barn (`CONFIG.barnInteriors` stalls / aisle / storage): packed dirt, deep straw bedding (`rug-straw`) forked
  // down the stall row, a dirt-or-gravel aisle, rustic plank under the tack and hay. Loose hay, grain and hoof prints;
  // hay piles in storage. `rotted`: the bedding and the heaps have spoiled to mould, the planks gone to dirt.
  barn: {
    seedSalt: 0xBA28,
    zones: {
      stalls: { 'packed-dirt': 1 },
      aisle: { 'packed-dirt': 0.55, 'gravel-floor': 0.3, 'concrete-floor': 0.15 },
      storage: { 'packed-dirt': 0.6, 'rustic-plank': 0.4 },
    },
    skinZones: { rotted: { storage: { 'packed-dirt': 0.85, 'rustic-plank': 0.15 } } },
    fallback: 'packed-dirt',
    variants: {
      default: [0.4, 0.18, 0.14, 0.14, 0.14],
      ransacked: [0.32, 0.16, 0.16, 0.16, 0.2],
      rotted: [0.28, 0.12, 0.12, 0.16, 0.32],
    },
    rugs: {
      zones: { stalls: 0.9, storage: 0.3 },
      sheets: { 'rug-straw': 0.85, 'rug-plywood': 0.15 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 7 },
      variants: {
        default: [0.5, 0.18, 0.12, 0.08, 0.12],
        ransacked: [0.36, 0.18, 0.14, 0.1, 0.22],
        rotted: [0.2, 0.12, 0.26, 0.34, 0.08],
      },
    },
    stamps: {
      sheet: 'barn-floor-decals',
      zones: {
        default: { storage: 0.75, stalls: 0.25 },
        ransacked: { storage: 0.6, stalls: 0.2, aisle: 0.2 },
        rotted: { storage: 0.8, stalls: 0.4 },
      },
      kinds: { default: { hay_pile: 1 }, rotted: { spoiled_hay_pile: 0.75, hay_pile: 0.25 } },
    },
    decals: [
      {
        sheet: 'barn-floor-decals',
        chance: { default: 0.12, ransacked: 0.16, rotted: 0.16 },
        kinds: {
          default: {
            straw_scatter: 4, loose_hay: 3, hay_tuft: 2.5, hoof_prints: 1.5, spilled_grain: 1.2, spilled_feed: 0.8,
            light_shaft: 1, feathers: 0.6, baling_twine: 0.6, tack_strap: 0.3, horseshoe: 0.3, moldy_hay: 0.3,
          },
          ransacked: {
            straw_scatter: 3.5, loose_hay: 3, spilled_grain: 2.5, spilled_feed: 2, hay_tuft: 1.5, baling_twine: 1.2,
            tack_strap: 1, hoof_prints: 1, light_shaft: 0.8, feathers: 0.6, horseshoe: 0.5, moldy_hay: 0.5,
          },
          rotted: {
            moldy_hay: 4, straw_scatter: 2.5, loose_hay: 1.5, light_shaft: 1.5, hay_tuft: 1, spilled_feed: 0.8,
            hoof_prints: 0.5, feathers: 0.5, baling_twine: 0.5, horseshoe: 0.4, tack_strap: 0.3,
          },
        },
        byZone: {
          stalls: { hoof_prints: 1.8, loose_hay: 1.5, spilled_feed: 1.5, tack_strap: 0.3, baling_twine: 0.5 },
          aisle: { hoof_prints: 2.5, light_shaft: 2, horseshoe: 2, loose_hay: 0.6, moldy_hay: 0.5 },
          storage: { spilled_grain: 2.5, baling_twine: 2.5, tack_strap: 3, hoof_prints: 0.2, feathers: 1.5 },
        },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.04, ransacked: 0.08 },
        kinds: {
          default: { straw: 3, splinters: 1.5, grit: 1, mud_puddle: 0.5 },
          ransacked: { straw: 2, splinters: 2, wrappers: 1.5, tin_cans: 1, cigarette_butts: 0.8, grit: 1 },
          rotted: { mud_puddle: 2.5, straw: 2, splinters: 2, grit: 1 },
        },
        byZone: { aisle: { mud_puddle: 1.5 } },
      },
    ],
  },
  // The scrap shanty (`CONFIG.shantyInteriors`): packed dirt, litter, ash from the barrel, mud tracked in.
  // A scrap plywood sheet (`rug-plywood`) thrown over the dirt; tin cans, butts, burnt paper left behind.
  shanty: {
    seedSalt: 0xF1B7,
    zones: { room: { 'packed-dirt': 1 } },
    fallback: 'packed-dirt',
    variants: { default: [0.35, 0.2, 0.2, 0.15, 0.1], ransacked: [0.25, 0.18, 0.2, 0.17, 0.2] },
    rugs: {
      zones: { room: 0.75 },
      sheets: { 'rug-plywood': 1 },
      width: { min: 2, max: 3 },
      height: { min: 2, max: 2 },
      variants: { default: [0.45, 0.18, 0.12, 0.12, 0.13], ransacked: [0.25, 0.2, 0.2, 0.17, 0.18] },
    },
    decals: [
      {
        sheet: 'floor-litter',
        chance: { default: 0.14, ransacked: 0.22 },
        kinds: {
          default: {
            wrappers: 3, grit: 2, straw: 1.5, splinters: 1.5, batteries: 1, mud_puddle: 0.5,
            tin_cans: 2, cigarette_butts: 2, burnt_paper: 1.5, blanket_scrap: 0.5,
          },
          ransacked: {
            wrappers: 4, grit: 2, splinters: 2, batteries: 1.5, straw: 1, mud_puddle: 0.5,
            tin_cans: 2.5, cigarette_butts: 1.5, burnt_paper: 1.5, blanket_scrap: 1,
          },
        },
      },
      {
        sheet: 'cabin-floor-decals',
        chance: { default: 0.06, ransacked: 0.08 },
        kinds: {
          default: { hearth_ash: 2, mud_prints: 2, candle_wax: 1, wood_chips: 0.5 },
          ransacked: { mud_prints: 3, hearth_ash: 1.5, shell_casings: 1, candle_wax: 0.5 },
        },
      },
    ],
  },
  // MULTI-LEVEL levels (`interiors.levels`). The barn hayloft (`barnLoftInteriors`): rustic planks under
  // straw bedding and hay piles, loose hay, and the pigeons' droppings, feathers and nests from the
  // shared `level-floor-decals`; gaps between the planks show the dark barn below.
  'barn-loft': {
    seedSalt: 0xBA2E,
    zones: { loft: { 'rustic-plank': 1 } },
    fallback: 'rustic-plank',
    variants: {
      default: [0.36, 0.2, 0.16, 0.14, 0.14],
      ransacked: [0.3, 0.18, 0.16, 0.16, 0.2],
      rotted: [0.24, 0.12, 0.14, 0.18, 0.32],
    },
    rugs: {
      zones: { loft: 0.6 },
      sheets: { 'rug-straw': 1 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 3 },
      variants: { default: [0.5, 0.18, 0.12, 0.08, 0.12], rotted: [0.2, 0.12, 0.26, 0.34, 0.08] },
    },
    stamps: {
      sheet: 'barn-floor-decals',
      zones: { default: { loft: 0.8 } },
      kinds: { default: { hay_pile: 1 }, rotted: { spoiled_hay_pile: 0.75, hay_pile: 0.25 } },
    },
    decals: [
      {
        sheet: 'barn-floor-decals',
        chance: { default: 0.12, rotted: 0.15 },
        kinds: {
          default: { loose_hay: 4, straw_scatter: 3, hay_tuft: 2, light_shaft: 1.2, baling_twine: 1, feathers: 0.8, spilled_grain: 0.6 },
          rotted: { moldy_hay: 4, straw_scatter: 2, loose_hay: 1.5, light_shaft: 1.5, feathers: 0.8, baling_twine: 0.5 },
        },
      },
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.07, ransacked: 0.08, rotted: 0.11 },
        kinds: { default: { pigeon_droppings: 3, grey_feathers: 2, plank_gap: 1.5, bird_nest: 0.6, rope_frayed: 0.8 } },
      },
    ],
  },
  // The mine / cave tunnel's upper gallery (`networks.mine`): rough natural `mine-stone` and trodden packed dirt, the
  // mine-cart rails down the tunnels (`wayfinding`, `mine-floor-decals` `rail_iron_*`), plank bridges over fissures;
  // gravel, rock chips, ore and spilled coal, drip puddles, boot prints, candle stubs and lamp wicks in the alcoves.
  mine: {
    seedSalt: 0x313E,
    zones: {
      tunnel: { 'mine-stone': 0.65, 'packed-dirt': 0.35 },
      junction: { 'mine-stone': 0.8, 'gravel-floor': 0.2 },
      alcove: { 'packed-dirt': 0.55, 'mine-stone': 0.45 },
      channel: { 'swamp-water': 1 },
    },
    fallback: 'mine-stone',
    variants: { default: [0.4, 0.18, 0.16, 0.14, 0.12] },
    liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
    stamps: [
      { sheet: 'mine-floor-decals', zones: { default: { tunnel: 0.35, junction: 0.15 } }, kinds: { default: { plank_bridge_ew: 1, plank_bridge_ns: 1 } } },
    ],
    decals: [
      {
        sheet: 'mine-floor-decals', clearOverlay: true,
        chance: { default: 0.07 },
        kinds: {
          default: {
            gravel_scatter: 3, rock_chips: 2.5, drip_puddle: 2, coal_spill: 1.2, ore_chips: 1, water_puddle: 1, rockfall: 1,
            mineral_seep: 1, boot_prints: 1, broken_sleeper: 0.6, candle_stub: 0.6, lamp_wick: 0.4,
          },
        },
        byZone: { alcove: { candle_stub: 3, lamp_wick: 3, ore_chips: 2 }, junction: { coal_spill: 2, broken_sleeper: 2 } },
      },
      {
        sheet: 'floor-litter', clearOverlay: true,
        chance: { default: 0.02 },
        kinds: { default: { grit: 2, splinters: 2, mud_puddle: 1 } },
      },
    ],
  },
  // The mine's flooded lower gallery (`networks['mine-deep']`): damper, darker — mine-stone and bare `rock`, the damp
  // variant weighted up, seep water standing in the `channel` strip (`swamp-water`) and in 2x2 pools; drip puddles,
  // mineral seeps and rockfalls, ore glinting in the grit, broken sleepers off the old track.
  'mine-deep': {
    seedSalt: 0x313F,
    zones: {
      tunnel: { 'mine-stone': 0.6, rock: 0.4 },
      junction: { rock: 0.5, 'mine-stone': 0.5 },
      alcove: { 'mine-stone': 0.6, 'packed-dirt': 0.4 },
      channel: { 'swamp-water': 1 },
    },
    fallback: 'mine-stone',
    variants: { default: [0.3, 0.16, 0.14, 0.28, 0.12] },
    materialVariants: { 'mine-stone': { default: [0.28, 0.16, 0.14, 0.3, 0.12] } },
    liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
    stamps: [
      { sheet: 'basement-floor-decals', zones: { default: { junction: 0.4, alcove: 0.3, tunnel: 0.25 } }, kinds: { default: { standing_water: 1 } } },
      { sheet: 'mine-floor-decals', zones: { default: { tunnel: 0.4, junction: 0.2 } }, kinds: { default: { plank_bridge_ew: 1, plank_bridge_ns: 1 } } },
    ],
    decals: [
      {
        sheet: 'mine-floor-decals', clearOverlay: true,
        chance: { default: 0.1 },
        kinds: {
          default: {
            drip_puddle: 4, water_puddle: 3, mineral_seep: 2, gravel_scatter: 2, rock_chips: 2, ore_chips: 1.5, rockfall: 1.5,
            broken_sleeper: 1, coal_spill: 0.6, boot_prints: 0.6, candle_stub: 0.5, lamp_wick: 0.4,
          },
        },
        byZone: { alcove: { candle_stub: 2.5, lamp_wick: 2.5, ore_chips: 2 }, junction: { water_puddle: 1.5, rockfall: 2 } },
      },
      {
        sheet: 'floor-litter', clearOverlay: true,
        chance: { default: 0.02 },
        kinds: { default: { mud_puddle: 3, grit: 2, splinters: 1 } },
      },
    ],
  },
};
