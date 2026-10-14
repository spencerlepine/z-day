// `CONFIG.floorSets` — Vesper Mine's levels (`CONFIG.networks`, config/mines.mjs), its rooms and its surface buildings.

// Rough mine floor: rock chips, gravel and spilt ore, drips and boot prints; candle stubs and lamp wicks in the dead ends.
const MINE_DECALS = {
  sheet: 'mine-floor-decals', clearOverlay: true,
  chance: { default: 0.08 },
  kinds: {
    default: {
      rock_chips: 3, gravel_scatter: 2.5, ore_chips: 1.2, coal_spill: 1, drip_puddle: 1.5, water_puddle: 0.8, rockfall: 1, mineral_seep: 0.8,
      boot_prints: 1, broken_sleeper: 0.8, candle_stub: 0.6, lamp_wick: 0.4,
    },
  },
  byZone: { alcove: { candle_stub: 3, lamp_wick: 3, ore_chips: 2 }, junction: { coal_spill: 2, broken_sleeper: 2, ore_chips: 1.5 } },
};
const PLANK_BRIDGES = { sheet: 'mine-floor-decals', zones: { default: { tunnel: 0.3, junction: 0.15 } }, kinds: { default: { plank_bridge_ew: 1, plank_bridge_ns: 1 } } };

export const MINES_FLOORS = {
  // L1, the upper galleries: worn mine-stone and packed dirt down the haulage tunnels, gravel at the junctions.
  'mines-galleries': {
    seedSalt: 0x3141,
    zones: {
      tunnel: { 'mine-stone': 0.6, 'packed-dirt': 0.4 },
      junction: { 'mine-stone': 0.7, 'gravel-floor': 0.3 },
      alcove: { 'packed-dirt': 0.6, 'mine-stone': 0.4 },
    },
    fallback: 'mine-stone',
    variants: { default: [0.4, 0.18, 0.16, 0.14, 0.12] },
    stamps: [PLANK_BRIDGES],
    decals: [MINE_DECALS, { sheet: 'floor-litter', clearOverlay: true, chance: { default: 0.02 }, kinds: { default: { grit: 2, splinters: 2, tin_cans: 0.5, cigarette_butts: 0.5 } } }],
  },
  // L2, the ore workings: bare rock in the stopes, mine-stone down the drifts, ore and rockfall everywhere.
  'mines-workings': {
    seedSalt: 0x3142,
    zones: {
      tunnel: { 'mine-stone': 0.65, rock: 0.35 },
      junction: { rock: 0.55, 'mine-stone': 0.3, 'gravel-floor': 0.15 },
      alcove: { rock: 0.5, 'packed-dirt': 0.5 },
    },
    fallback: 'mine-stone',
    variants: { default: [0.36, 0.18, 0.16, 0.18, 0.12] },
    stamps: [PLANK_BRIDGES],
    decals: [{ ...MINE_DECALS, chance: { default: 0.1 }, byZone: { ...MINE_DECALS.byZone, junction: { ore_chips: 3, rockfall: 2, coal_spill: 1.5 } } }],
  },
  // L3, the flooded deep: wet rock, standing water down the drifts' middle (`channel`, liquid) and in pools.
  'mines-flooded': {
    seedSalt: 0x3143,
    zones: {
      tunnel: { rock: 0.55, 'mine-stone': 0.45 },
      junction: { rock: 0.6, 'mine-stone': 0.4 },
      alcove: { 'mine-stone': 0.5, 'packed-dirt': 0.5 },
      channel: { 'swamp-water': 1 },
    },
    fallback: 'rock',
    variants: { default: [0.3, 0.16, 0.14, 0.28, 0.12] },
    liquidVariants: [0.4, 0.15, 0.1, 0.2, 0.15],
    stamps: [
      { sheet: 'basement-floor-decals', zones: { default: { junction: 0.5, alcove: 0.35, tunnel: 0.3 } }, kinds: { default: { standing_water: 1 } } },
      { sheet: 'mine-floor-decals', zones: { default: { tunnel: 0.35 } }, kinds: { default: { plank_bridge_ew: 1, plank_bridge_ns: 1 } } },
    ],
    decals: [
      {
        ...MINE_DECALS, chance: { default: 0.11 },
        kinds: { default: { drip_puddle: 4, water_puddle: 3, mineral_seep: 2.5, rock_chips: 1.5, rockfall: 1.5, broken_sleeper: 1, ore_chips: 0.8, boot_prints: 0.3 } },
      },
      { sheet: 'haunted-depths-decals', chance: { default: 0.03 }, kinds: { default: { skulls_small: 1, bones_scattered: 1.5, mushrooms_tiny: 2, rail_fragment: 1 } } },
    ],
  },
  // L4, the Motherlode: dark rock round the geode, packed dirt in the nest, bones and fungus.
  'mines-motherlode': {
    seedSalt: 0x3144,
    zones: { geode: { 'mine-stone': 1 }, 'geode-rim': { rock: 1 }, nest: { 'packed-dirt': 1 }, tunnel: { rock: 0.6, 'mine-stone': 0.4 } },
    fallback: 'rock',
    variants: { default: [0.3, 0.18, 0.16, 0.24, 0.12] },
    decals: [
      { ...MINE_DECALS, chance: { default: 0.07 }, kinds: { default: { rock_chips: 3, mineral_seep: 2, drip_puddle: 1.5, rockfall: 1, ore_chips: 1 } } },
      {
        sheet: 'haunted-depths-decals', chance: { default: 0.06 },
        kinds: { default: { bones_scattered: 2, skulls_small: 1.5, ribcage: 0.6, mushrooms_tiny: 2, blood_smear: 0.4 } },
        byZone: { nest: { ribcage: 4, bones_scattered: 4, skull_cracked: 2 } },
      },
    ],
  },
  // The rooms off the galleries (`CONFIG.bunkerTemplates['mine-lamp-room' | 'mine-foreman-office' | ...]`): plank floors
  // laid over the rock, grit and boot prints.
  'mines-room': {
    seedSalt: 0x3145,
    zones: { floor: { 'rustic-plank': 0.6, 'packed-dirt': 0.4 } },
    fallback: 'rustic-plank',
    variants: { default: [0.4, 0.18, 0.16, 0.14, 0.12] },
    decals: [
      { sheet: 'mine-floor-decals', clearOverlay: true, chance: { default: 0.06 }, kinds: { default: { boot_prints: 2, rock_chips: 1.5, gravel_scatter: 1, candle_stub: 1, lamp_wick: 1 } } },
      { sheet: 'floor-litter', clearOverlay: true, chance: { default: 0.04 }, kinds: { default: { grit: 2, splinters: 1.5, cigarette_butts: 1, burnt_paper: 0.5, tin_cans: 0.5 } } },
    ],
  },
  // The surface buildings (`CONFIG.mineSurfaceInteriors`): plank floors in the office and the change house, stone flags
  // in the assay shed, gravel and concrete in the hoist house.
  'mines-surface': {
    seedSalt: 0x3146,
    zones: {
      office: { 'rustic-plank': 0.7, 'wood-plank': 0.3 },
      assay: { 'stone-flag': 0.7, 'packed-dirt': 0.3 },
      hoist: { 'gravel-floor': 0.5, 'concrete-floor': 0.5 },
      change: { 'rustic-plank': 1 },
    },
    fallback: 'rustic-plank',
    variants: { default: [0.4, 0.18, 0.16, 0.14, 0.12] },
    decals: [
      { sheet: 'mine-floor-decals', clearOverlay: true, chance: { default: 0.05 }, kinds: { default: { boot_prints: 3, gravel_scatter: 1.5, rock_chips: 1, ore_chips: 0.5 } } },
      { sheet: 'floor-litter', clearOverlay: true, chance: { default: 0.05 }, kinds: { default: { grit: 2, splinters: 1.5, cigarette_butts: 1, burnt_paper: 1, tin_cans: 0.5, wrappers: 0.5 } } },
    ],
  },
};
