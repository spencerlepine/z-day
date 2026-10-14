// `CONFIG.floorSets` — the haunted gothic church's four levels (`CONFIG.networks`, config/haunted.mjs) and its side rooms.

export const HAUNTED_FLOORS = {
  // L0, the church: cracked charcoal `gothic-flag`, the oxblood-and-gold carpet `runner` down the nave from the door and
  // on through the apse, the oval rose-window medallion in the crossing; purple damask rugs in the hall chambers, black
  // wax, candle stubs, cobwebs and the odd blood smear down the halls.
  'haunted-church': {
    seedSalt: 0xF1D1,
    zones: {},
    fallback: 'gothic-flag',
    variants: { default: [0.34, 0.2, 0.18, 0.14, 0.14] },
    runner: {
      sheet: 'haunted-church-decals',
      kind: 'haunted_runner',
      wornKind: { default: 'haunted_runner_torn' },
      worn: { default: 0.3 },
      zones: { default: { nave: 1, apse: 1 } },
    },
    stamps: [
      { sheet: 'haunted-church-decals', center: true, zones: { default: { crossing: 1 } }, kinds: { default: { haunted_medallion: 1 } } },
      { sheet: 'haunted-depths-decals', zones: { default: { junction: 0.25 } }, kinds: { default: { ritual_circle: 1 } } },
    ],
    rugs: { sheets: { 'rug-haunted': 1 }, zones: { junction: 0.55 }, width: { min: 3, max: 5 }, height: { min: 2, max: 4 }, variants: { default: [0.6, 0.15, 0.1, 0.1, 0.05] } },
    decals: [
      {
        sheet: 'haunted-depths-decals',
        chance: { default: 0.07 },
        kinds: { default: { wax_drips: 3, wax_pool: 1.5, black_candle_stub: 2, black_candles_toppled: 0.6, cobweb_sw: 0.8, cobweb_se: 0.8, blood_smear: 0.5, rubble_masonry: 0.8 } },
        byZone: { nave: { rubble_masonry: 0.3 }, apse: { wax_pool: 3, black_candle_stub: 2 } },
      },
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.06 },
        kinds: { default: { dust: 3, candle_wax: 2, hymnal_pages: 1.2, stained_glass: 0.8, splinters: 0.5 } },
      },
    ],
  },
  // The church's wallpapered side rooms (gallery, library, parlour, dining hall, vestry): ebony `haunted-parquet`, a damask rug.
  'haunted-house': {
    seedSalt: 0xF1D5,
    zones: {},
    fallback: 'haunted-parquet',
    variants: { default: [0.4, 0.2, 0.15, 0.15, 0.1] },
    rugs: {
      sheets: { 'rug-haunted': 1 },
      zones: { gallery: 0.4, library: 0.8, parlour: 1, dining: 0.9, vestry: 0.3 },
      width: { min: 3, max: 6 }, height: { min: 2, max: 4 }, variants: { default: [0.6, 0.15, 0.1, 0.1, 0.05] },
    },
    decals: [
      {
        sheet: 'haunted-depths-decals',
        chance: { default: 0.06 },
        kinds: { default: { wax_drips: 2, black_candle_stub: 1.5, cobweb_sw: 1, cobweb_se: 1, blood_smear: 0.4 } },
      },
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.05 },
        kinds: { default: { dust: 3, hymnal_pages: 1.5, splinters: 0.6, candle_wax: 1 } },
      },
    ],
  },
  // L1, the crypt: green-grey `crypt-flag`, the dead's dust and cobwebs, wreaths and offerings, coffin wood and nails.
  'haunted-crypt': {
    seedSalt: 0xF1D2,
    zones: {},
    fallback: 'crypt-flag',
    variants: { default: [0.32, 0.2, 0.2, 0.14, 0.14] },
    stamps: [{ sheet: 'crypt-floor-decals', zones: { default: { alcove: 0.35, junction: 0.2 } }, kinds: { default: { bone_pile: 1 } } }],
    decals: [
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.1 },
        kinds: {
          default: {
            dust_drift: 3, cobweb_nw: 1.5, cobweb_ne: 1.5, cobweb: 1, cobweb_torn: 1, rat_droppings: 1.2, dried_flowers: 1, wilted_wreath: 0.6,
            bone_fragments: 1, bones: 0.8, skull: 0.4, coffin_splinters: 1, stone_chips: 1,
          },
        },
        byZone: { alcove: { bones: 3, skull: 3, bone_fragments: 2 } },
      },
      {
        sheet: 'haunted-depths-decals',
        chance: { default: 0.05 },
        kinds: { default: { wax_drips: 2, black_candle_stub: 2, coffin_nails: 1.5, cobweb_sw: 1, cobweb_se: 1, wick_sigil: 0.3 } },
      },
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.025 },
        kinds: { default: { offering_coins: 1, rosary: 1, torch_stub: 1.5, bone_dust: 1.5, damp_puddle: 1 } },
      },
    ],
  },
  // L2, the catacombs: bone-flecked `ossuary-dirt`, skulls and bones everywhere, the Wick's chalk circles in the chambers.
  'haunted-catacombs': {
    seedSalt: 0xF1D3,
    zones: {},
    fallback: 'ossuary-dirt',
    variants: { default: [0.3, 0.22, 0.2, 0.16, 0.12] },
    stamps: [
      { sheet: 'haunted-depths-decals', zones: { default: { junction: 0.6 } }, kinds: { default: { ritual_circle: 1 } } },
      { sheet: 'crypt-floor-decals', zones: { default: { alcove: 0.5, tunnel: 0.3 } }, kinds: { default: { bone_pile: 1 } } },
    ],
    decals: [
      {
        sheet: 'haunted-depths-decals',
        chance: { default: 0.1 },
        kinds: {
          default: {
            skull_cracked: 1.5, skull_jawed: 1.5, skull_wick: 0.8, skulls_small: 2, bones_scattered: 3, ribcage: 1,
            wax_drips: 1.5, black_candle_stub: 1.5, wick_sigil: 0.5, blood_smear: 0.4, cobweb_sw: 0.6, cobweb_se: 0.6,
          },
        },
        byZone: { junction: { wick_sigil: 3, black_candle_stub: 2, wax_drips: 2 } },
      },
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.06 },
        kinds: { default: { bones: 2, bone_fragments: 2, ribs: 1, skull: 1, dust_footprints: 1, rat_droppings: 1 } },
      },
    ],
  },
  // L3, The Hollow: faceted `mine-stone` caves, packed earth and bone in the shrine, skulls half-buried in the dirt,
  // the miners' rails and stubs, glowing mushrooms, wax pooled before the Hollow Saint.
  'the-hollow': {
    seedSalt: 0xF1D4,
    zones: { shrine: { 'ossuary-dirt': 1 }, 'shrine-rim': { 'packed-dirt': 1 } },
    fallback: 'mine-stone',
    variants: { default: [0.34, 0.2, 0.18, 0.16, 0.12] },
    stamps: [{ sheet: 'haunted-depths-decals', zones: { default: { shrine: 1 } }, kinds: { default: { ritual_circle: 1 } } }],
    decals: [
      {
        sheet: 'mine-floor-decals',
        chance: { default: 0.08 },
        kinds: { default: { rock_chips: 3, gravel_scatter: 2, drip_puddle: 1.5, rockfall: 1, broken_sleeper: 0.8, candle_stub: 1, mineral_seep: 0.8, boot_prints: 0.4 } },
      },
      {
        sheet: 'haunted-depths-decals',
        chance: { default: 0.07 },
        kinds: { default: { skulls_small: 2, skull_cracked: 1, bones_scattered: 1.5, mushrooms_tiny: 2, rail_fragment: 0.8, wax_drips: 0.6, wax_pool: 0.2, skull_wick: 0.2, black_candle_stub: 0.3 } },
        byZone: { shrine: { wax_drips: 6, skull_wick: 4, black_candle_stub: 4, mushrooms_tiny: 0.2 }, 'shrine-rim': { skulls_small: 3, wax_pool: 2 } },
      },
    ],
  },
};
