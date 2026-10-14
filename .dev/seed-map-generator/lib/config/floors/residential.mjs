// `CONFIG.floorSets` — houses, farmhouse, trailer, cabin, ranger station, basement.

export const RESIDENTIAL_FLOORS = {
  house: {
    seedSalt: 0xF1A0,
    zones: {
      living: { 'wood-plank': 0.55, 'carpet-beige': 0.45 },
      bedroom: { 'carpet-beige': 0.6, 'wood-plank': 0.4 },
      hall: { 'wood-plank': 0.8, 'carpet-beige': 0.2 },
      kitchen: { linoleum: 1 },
      bathroom: { 'bath-tile': 1 },
    },
    fallback: 'wood-plank',
    variants: {
      default: [0.5, 0.2, 0.12, 0.1, 0.08],
      ransacked: [0.3, 0.14, 0.14, 0.2, 0.22],
    },
    rugs: {
      zones: { living: 0.8, bedroom: 0.55, hall: 0.3 },
      sheets: { 'rug-red': 0.5, 'rug-blue': 0.5 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 3 },
      variants: {
        default: [0.7, 0.08, 0.1, 0.04, 0.08],
        ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
      },
    },
    decals: {
      sheet: 'floor-stains',
      chance: { abandoned: 0.04, ransacked: 0.16, boarded: 0.06, default: 0.04 },
      kinds: {
        default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1, crumbs: 0.5 },
        ransacked: {
          paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
          blood: 1, crumbs: 1, plaster: 1.5, soot: 0.5,
        },
        boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1, boot_prints: 0.5 },
      },
      byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
    },
  },
  // The two-story house's upstairs (`CONFIG.houseUpstairsInteriors`): the house floors, a carpeted landing
  // round the stair well, the master bedroom, the kids' room with its play rug and toys, the bathroom; the
  // house stains, then toys in the kids' room and dust tracked across the landing. No doormat (no front door).
  'house-upstairs': {
    seedSalt: 0xF1A6,
    zones: {
      landing: { 'carpet-beige': 0.6, 'wood-plank': 0.4 },
      bedroom: { 'carpet-beige': 0.65, 'wood-plank': 0.35 },
      kids: { 'carpet-beige': 0.5, 'wood-plank': 0.5 },
      bathroom: { 'bath-tile': 1 },
    },
    fallback: 'carpet-beige',
    variants: {
      default: [0.5, 0.2, 0.12, 0.1, 0.08],
      ransacked: [0.3, 0.14, 0.14, 0.2, 0.22],
    },
    rugs: {
      zones: { bedroom: 0.55, landing: 0.2 },
      sheets: { 'rug-red': 0.5, 'rug-blue': 0.5 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 3 },
      variants: {
        default: [0.7, 0.08, 0.1, 0.04, 0.08],
        ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
      },
    },
    stamps: {
      sheet: 'stair-floor-decals',
      zones: { default: { kids: 0.6 }, ransacked: { kids: 0.45 } },
      kinds: { default: { kid_rug: 1 } },
    },
    decals: [{
      sheet: 'floor-stains',
      chance: { abandoned: 0.04, ransacked: 0.16, boarded: 0.06, default: 0.04 },
      kinds: {
        default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1 },
        ransacked: {
          paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
          blood: 1, plaster: 1.5, soot: 0.5,
        },
        boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1, boot_prints: 0.5 },
      },
      byZone: { bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
    }, {
      // The kids' room's toys, scattered further once ransacked.
      sheet: 'stair-floor-decals',
      chance: { default: 0.12, ransacked: 0.2, boarded: 0.08 },
      kinds: { default: { toy_blocks: 2, crayons: 1.5, scattered_toys: 2 } },
      byZone: {
        landing: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
        bedroom: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
        bathroom: { toy_blocks: 0, crayons: 0, scattered_toys: 0 },
      },
    }, {
      // Dust and prints walked across the landing.
      sheet: 'stair-floor-decals',
      chance: { default: 0.06, ransacked: 0.1, boarded: 0.12 },
      kinds: { default: { stair_dust_prints: 1 } },
      byZone: { bedroom: { stair_dust_prints: 0 }, kids: { stair_dust_prints: 0 }, bathroom: { stair_dust_prints: 0 } },
    }],
  },
  // The farmhouse (`CONFIG.farmhouseInteriors`): the house zones, plank-heavy (rustic plank in the
  // living room, hall and kitchen), braided rag rugs, a worn mat inside the door, the house stains,
  // then mud and boot prints tracked in from the fields — thickest in the door's zone and the kitchen.
  farmhouse: {
    seedSalt: 0xF1A5,
    zones: {
      living: { 'rustic-plank': 0.6, 'wood-plank': 0.4 },
      bedroom: { 'wood-plank': 0.55, 'rustic-plank': 0.25, 'carpet-beige': 0.2 },
      hall: { 'rustic-plank': 0.7, 'wood-plank': 0.3 },
      kitchen: { linoleum: 0.6, 'rustic-plank': 0.4 },
      bathroom: { 'bath-tile': 0.7, linoleum: 0.3 },
    },
    fallback: 'rustic-plank',
    variants: {
      default: [0.45, 0.2, 0.14, 0.11, 0.1],
      ransacked: [0.28, 0.14, 0.16, 0.2, 0.22],
    },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.6, boarded: 0.3 },
      kinds: { default: { doormat_worn: 0.8, doormat: 0.2 } },
    },
    rugs: {
      zones: { living: 0.75, bedroom: 0.5, hall: 0.35 },
      sheets: { 'rug-braided': 0.7, 'rug-red': 0.3 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 3 },
      variants: {
        default: [0.7, 0.08, 0.1, 0.04, 0.08],
        ransacked: [0.35, 0.3, 0.15, 0.1, 0.1],
      },
    },
    decals: [
      {
        sheet: 'floor-stains',
        chance: { default: 0.04, ransacked: 0.14, boarded: 0.05 },
        kinds: {
          default: { water_stain: 3, water_stain_large: 1, plaster: 2, grime: 1, crumbs: 0.5 },
          ransacked: {
            paper: 2.5, glass: 2, grime: 2, water_stain: 1.5, water_stain_large: 1, blood: 1, crumbs: 1,
            plaster: 1.5, soot: 0.5,
          },
          boarded: { water_stain: 2, water_stain_large: 1.5, plaster: 3, grime: 1 },
        },
        byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bathroom: { grime: 2, water_stain: 2, glass: 1.5 } },
      },
      {
        sheet: 'cabin-floor-decals',
        chance: { default: 0.04, ransacked: 0.08 },
        kinds: {
          default: { mud_prints: 4, wood_chips: 1, hearth_ash: 0.5 },
          ransacked: { mud_prints: 4, shell_casings: 1, wood_chips: 1, hearth_ash: 0.5 },
        },
        byZone: {
          living: { mud_prints: 2, hearth_ash: 2 },
          hall: { mud_prints: 3, hearth_ash: 0 },
          kitchen: { mud_prints: 2, hearth_ash: 0 },
          bedroom: { mud_prints: 0.3, wood_chips: 0.3, hearth_ash: 0 },
          bathroom: { mud_prints: 0.3, wood_chips: 0, hearth_ash: 0, shell_casings: 0 },
        },
      },
    ],
  },
  // The trailer (`CONFIG.trailerInteriors`): kitchenette, living strip, bed end.
  trailer: {
    seedSalt: 0xF1A1,
    zones: {
      kitchen: { 'linoleum-faux-wood': 1 },
      living: { 'linoleum-faux-wood': 0.5, 'carpet-thin': 0.5 },
      bedroom: { 'carpet-thin': 0.85, 'linoleum-faux-wood': 0.15 },
    },
    fallback: 'linoleum-faux-wood',
    variants: { default: [0.45, 0.2, 0.12, 0.1, 0.13], rusted: [0.25, 0.15, 0.15, 0.2, 0.25] },
    // floor-rust: the rusted skin's see-through holes are decals only — no collider, no fall.
    decals: {
      sheet: 'floor-rust',
      chance: { default: 0.06, rusted: 0.16 },
      kinds: {
        default: { water_stain: 3, grime: 2, crumbs: 1, plaster: 1, rust_patch: 0.5, rust_flakes: 0.5 },
        rusted: {
          rust_hole: 3, rust_hole_large: 1.5, rust_patch: 3, rust_flakes: 2.5, soft_spot: 2,
          water_stain: 2, water_stain_large: 1.5, grime: 2, plaster: 1,
        },
      },
      byZone: { kitchen: { crumbs: 4, grime: 1.5 }, bedroom: { soft_spot: 1.5, water_stain_large: 1.5 } },
    },
  },
  // The log cabin (`CONFIG.cabinInteriors`): main room, tiny bedroom, pantry nook.
  cabin: {
    seedSalt: 0xF1A2,
    zones: {
      living: { 'rustic-plank': 0.85, 'wood-plank': 0.15 },
      bedroom: { 'rustic-plank': 0.8, 'wood-plank': 0.2 },
      pantry: { 'rustic-plank': 1 },
      shed: { 'rustic-plank': 0.6, 'packed-dirt': 0.4 },
    },
    fallback: 'rustic-plank',
    variants: {
      default: [0.42, 0.2, 0.16, 0.12, 0.1],
      ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
    },
    rugs: {
      zones: { living: 0.85, bedroom: 0.3 },
      sheets: { 'rug-braided': 1 },
      width: { min: 2, max: 4 },
      height: { min: 2, max: 3 },
      variants: {
        default: [0.6, 0.1, 0.14, 0.06, 0.1],
        ransacked: [0.3, 0.28, 0.14, 0.14, 0.14],
      },
    },
    stamps: {
      sheet: 'cabin-floor-decals',
      zones: { default: { living: 0.6 }, ransacked: { living: 0.35 } },
      kinds: { default: { bear_skin: 1 } },
    },
    decals: {
      sheet: 'cabin-floor-decals',
      chance: { default: 0.06, ransacked: 0.15 },
      kinds: {
        default: { pine_needles: 3, wood_chips: 2, hearth_ash: 1.5, mud_prints: 1, candle_wax: 1 },
        ransacked: { mud_prints: 3, pine_needles: 2, hearth_ash: 2, wood_chips: 1.5, shell_casings: 1.5, candle_wax: 1 },
      },
      byZone: {
        living: { hearth_ash: 2.5, wood_chips: 1.5 }, pantry: { wood_chips: 2, hearth_ash: 0 },
        shed: { wood_chips: 6, mud_prints: 1.5, hearth_ash: 0, candle_wax: 0, pine_needles: 0.5 },
      },
    },
  },
  // The ranger station (`CONFIG.rangerInteriors`): government-green office linoleum, plank bunk room and storage,
  // mud and pine needles tracked in off the trail.
  'ranger-station': {
    seedSalt: 0xF1A9,
    zones: {
      office: { 'linoleum-green': 0.8, 'rustic-plank': 0.2 },
      bunks: { 'rustic-plank': 1 },
      storage: { 'rustic-plank': 0.7, 'packed-dirt': 0.3 },
    },
    fallback: 'rustic-plank',
    variants: {
      default: [0.42, 0.2, 0.16, 0.12, 0.1],
      ransacked: [0.26, 0.16, 0.18, 0.18, 0.22],
    },
    rugs: {
      zones: { bunks: 0.35 },
      sheets: { 'rug-braided': 1 },
      width: { min: 2, max: 3 },
      height: { min: 2, max: 2 },
      variants: { default: [0.6, 0.1, 0.14, 0.06, 0.1], ransacked: [0.3, 0.28, 0.14, 0.14, 0.14] },
    },
    decals: {
      sheet: 'cabin-floor-decals',
      chance: { default: 0.07, ransacked: 0.16 },
      kinds: {
        default: { mud_prints: 3, pine_needles: 3, wood_chips: 1 },
        ransacked: { mud_prints: 3, pine_needles: 2, shell_casings: 2, wood_chips: 1 },
      },
      byZone: { office: { mud_prints: 1.5, wood_chips: 0 }, storage: { wood_chips: 3, pine_needles: 0.5 } },
    },
  },
  // The house basement (`CONFIG.basementInteriors`): bare concrete (the stash nook half dirt) and the
  // `basement-floor-decals` sheet — drains, mildew, mineral bloom, mice; `flooded`: the 2x2 standing water,
  // silt, tide lines, soggy boxes; `creepy`: the church's blood circle, chalk, black candles, salt, gouges.
  basement: {
    seedSalt: 0xBA5F,
    zones: { utility: { 'concrete-floor': 1 }, storage: { 'concrete-floor': 1 }, stash: { 'concrete-floor': 0.6, 'packed-dirt': 0.4 } },
    fallback: 'concrete-floor',
    variants: { default: [0.4, 0.2, 0.15, 0.13, 0.12], flooded: [0.25, 0.15, 0.2, 0.2, 0.2], creepy: [0.3, 0.15, 0.18, 0.17, 0.2] },
    stamps: [
      {
        sheet: 'basement-floor-decals',
        zones: { default: { utility: 0.12 }, flooded: { utility: 0.85, storage: 0.6, stash: 0.3 } },
        kinds: { default: { standing_water: 1 } },
      },
      {
        sheet: 'church-floor-decals',
        zones: { default: {}, creepy: { storage: 0.5, stash: 0.7 } },
        kinds: { default: { blood_circle: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'basement-floor-decals',
        chance: { default: 0.08, flooded: 0.16, creepy: 0.13 },
        kinds: {
          default: {
            floor_drain: 0.6, floor_drain_clogged: 0.2, efflorescence: 1.5, mildew: 1, rust_ring: 0.6, mouse_droppings: 1.5,
            smashed_jar: 0.5, tinsel: 0.4, wet_cardboard: 0.3, slab_crack: 2, tide_line: 0.2, flood_silt: 0.2,
          },
          flooded: {
            floor_drain: 0.3, floor_drain_clogged: 1, tide_line: 2.5, flood_silt: 3, efflorescence: 2, mildew: 2.5,
            rust_ring: 1, wet_cardboard: 1.5, mouse_droppings: 0.5, smashed_jar: 0.3, slab_crack: 1.5,
          },
          creepy: {
            floor_drain: 0.5, floor_drain_clogged: 0.3, chalk_sigil: 2, black_candles: 2.5, salt_ring: 1.2, scratch_marks: 2,
            mildew: 1.2, mouse_droppings: 1.5, smashed_jar: 0.5, slab_crack: 1.5, efflorescence: 0.6,
          },
        },
        byZone: {
          utility: { floor_drain: 3, floor_drain_clogged: 3, rust_ring: 3, smashed_jar: 0.3, tinsel: 0.2 },
          storage: { floor_drain: 0.2, floor_drain_clogged: 0.2, rust_ring: 0.2, smashed_jar: 2, tinsel: 2, wet_cardboard: 2 },
          stash: { floor_drain: 0, floor_drain_clogged: 0, rust_ring: 0, mouse_droppings: 2, chalk_sigil: 2, salt_ring: 2 },
        },
      },
      {
        sheet: 'utility-floor-decals',
        chance: { default: 0.03, flooded: 0.08, creepy: 0.03 },
        kinds: {
          default: { water_puddle: 1, drip_puddle: 1.5, rust_stain: 1, grit: 2 },
          flooded: { water_puddle: 3, drip_puddle: 2, rust_stain: 1.5, sludge_leak: 1, grit: 0.5 },
        },
        byZone: { stash: { water_puddle: 0.3, drip_puddle: 0.3 } },
      },
      {
        sheet: 'shop-floor-decals',
        chance: { default: 0.025, flooded: 0.02, creepy: 0.01 },
        kinds: { default: { lint_clumps: 1.5, detergent_spill: 1, dropped_socks: 0.6 } },
        byZone: { storage: { lint_clumps: 0, detergent_spill: 0, dropped_socks: 0 }, stash: { lint_clumps: 0, detergent_spill: 0, dropped_socks: 0 } },
      },
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.02, flooded: 0.01, creepy: 0.06 },
        kinds: {
          default: { cobweb: 1, dust_drift: 1, rat_droppings: 0.5 },
          creepy: { cobweb: 1.5, cobweb_torn: 1, dust_footprints: 1, bones: 0.5, rat_droppings: 1 },
        },
      },
      {
        sheet: 'church-floor-decals',
        chance: { default: 0, creepy: 0.05 },
        kinds: { default: { blood: 1.5, blood_drag: 1, candle_wax: 1 } },
      },
    ],
  },
  // THE shared earthen set: storm / root cellars (one `floor` zone), later sheds and barns.
  cellar: {
    seedSalt: 0xCE11,
    zones: { floor: { 'packed-dirt': 0.8, 'concrete-floor': 0.2 } },
    fallback: 'packed-dirt',
    variants: { default: [0.45, 0.2, 0.15, 0.1, 0.1] },
    decals: {
      sheet: 'floor-litter',
      chance: { default: 0.1 },
      kinds: { default: { straw: 3, grit: 2, mud_puddle: 1.5, splinters: 1.5, wrappers: 1, batteries: 0.5 } },
    },
  },
};
