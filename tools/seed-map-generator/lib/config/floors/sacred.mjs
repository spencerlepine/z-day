// `CONFIG.floorSets` — church, belfry, mausoleum, crypt, catacomb.

export const SACRED_FLOORS = {
  // The church (`CONFIG.churchInteriors` nave / chapel / vestry): `stone-flag` nave and side chapel, a
  // plank vestry, the red carpet `runner` down the aisle from the door (worn / torn by skin), wax and
  // hymnal pages, stained-glass shards under the windows, the desecrated skin's blood and blood circle.
  church: {
    seedSalt: 0xF1C4,
    zones: {
      nave: { 'stone-flag': 1 },
      chapel: { 'stone-flag': 1 },
      vestry: { 'wood-plank': 0.5, 'rustic-plank': 0.3, 'stone-flag': 0.2 },
    },
    fallback: 'stone-flag',
    variants: {
      default: [0.42, 0.22, 0.14, 0.12, 0.1],
      ransacked: [0.3, 0.18, 0.22, 0.14, 0.16],
      desecrated: [0.26, 0.14, 0.22, 0.14, 0.24],
    },
    runner: {
      sheet: 'church-floor-decals',
      kind: 'runner',
      wornKind: { default: 'runner_worn', desecrated: 'runner_torn' },
      worn: { default: 0.25, ransacked: 0.55, desecrated: 0.45 },
      zones: { default: { nave: 0.9 }, ransacked: { nave: 0.75 }, desecrated: { nave: 0.7 } },
    },
    stamps: {
      sheet: 'church-floor-decals',
      zones: { default: {}, desecrated: { nave: 0.6 } },
      kinds: { default: { blood_circle: 1 } },
    },
    decals: [
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.07, ransacked: 0.14, desecrated: 0.16 },
        kinds: {
          default: { dust: 3, candle_wax: 2, hymnal_pages: 1, stained_glass: 0.5 },
          ransacked: { hymnal_pages: 3, stained_glass: 2, splinters: 2, candle_wax: 1.5, dust: 1 },
          desecrated: { stained_glass: 2.5, blood: 2, blood_drag: 1, hymnal_pages: 2, splinters: 1.5, candle_wax: 1 },
        },
        byZone: {
          chapel: { candle_wax: 3, splinters: 0.5 },
          vestry: { hymnal_pages: 2, stained_glass: 0, dust: 1.5 },
        },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.03, ransacked: 0.06, desecrated: 0.07 },
        kinds: {
          default: { water_stain: 2, water_stain_large: 1, grime: 1.5, plaster: 1 },
          ransacked: { boot_prints: 2, grime: 1.5, plaster: 1.5, water_stain: 1, soot: 1 },
          desecrated: { soot: 2, boot_prints: 1.5, grime: 1.5, plaster: 1, water_stain: 1 },
        },
      },
    ],
  },
  // The church's crypt (`CONFIG.cryptInteriors`, down the church's stairs): the nave's `stone-flag` in the
  // `vault` and side `ossuary`, the mausoleum's cobwebs, dust and bones, coins and a rosary left with the
  // dead, ground water seeping up; robbed bone piles and torch stubs, the desecrated skin's blood circle.
  crypt: {
    seedSalt: 0xF1C7,
    zones: { vault: { 'stone-flag': 1 }, ossuary: { 'stone-flag': 1 } },
    fallback: 'stone-flag',
    variants: {
      default: [0.34, 0.2, 0.2, 0.14, 0.12],
      robbed: [0.28, 0.16, 0.24, 0.14, 0.18],
      desecrated: [0.24, 0.14, 0.22, 0.14, 0.26],
    },
    stamps: [
      {
        sheet: 'church-floor-decals',
        zones: { default: {}, desecrated: { vault: 0.6 } },
        kinds: { default: { blood_circle: 1 } },
      },
      {
        sheet: 'crypt-floor-decals',
        zones: { default: { ossuary: 0.2 }, robbed: { vault: 0.45, ossuary: 0.5 }, desecrated: { vault: 0.25, ossuary: 0.4 } },
        kinds: { default: { bone_pile: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.1, robbed: 0.12, desecrated: 0.15 },
        kinds: {
          default: { dust: 5, candle_wax: 1.5 },
          robbed: { dust: 3, splinters: 1.5, candle_wax: 1 },
          desecrated: { dust: 2, blood: 2, blood_drag: 1, candle_wax: 1.5 },
        },
      },
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.09, robbed: 0.14, desecrated: 0.12 },
        kinds: {
          default: {
            dust_drift: 3, cobweb_nw: 2, cobweb_ne: 2, cobweb: 1.5, cobweb_torn: 1.5, rat_droppings: 1.5, dried_flowers: 1,
            bone_fragments: 0.5, wilted_wreath: 0.5,
          },
          robbed: {
            bones: 3, stone_chips: 2.5, dust_footprints: 2.5, bone_fragments: 2, coffin_splinters: 2, ribs: 1.5,
            rubble: 1.5, skull: 1, cobweb_torn: 1, rat_droppings: 0.8,
          },
          desecrated: {
            bones: 2.5, bone_fragments: 2, ribs: 1.5, dust_footprints: 1.5, skull: 1.2, stone_chips: 1,
            coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 0.6,
          },
        },
        byZone: { ossuary: { bones: 2, skull: 2, ribs: 2, bone_fragments: 2, dried_flowers: 0.3, wilted_wreath: 0 } },
      },
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.04, robbed: 0.06, desecrated: 0.06 },
        kinds: {
          default: { bone_dust: 2, damp_puddle: 1.5, offering_coins: 1.5, torch_stub: 0.8, rosary: 0.6 },
          robbed: { bone_dust: 2.5, torch_stub: 2, damp_puddle: 1, offering_coins: 0.4, rosary: 0.4 },
          desecrated: { torch_stub: 2.5, bone_dust: 2, damp_puddle: 1, rosary: 0.8, offering_coins: 0.3 },
        },
        byZone: { ossuary: { bone_dust: 3, offering_coins: 0.5 } },
      },
    ],
  },
  // The mausoleum / crypt (`CONFIG.mausoleumInteriors`): the church's `stone-flag`, dust drifted thick,
  // candle wax; bones and blood once it's been robbed or desecrated. `crypt-floor-decals` adds cobwebs,
  // dried flowers and a wreath while it's left alone; bones, a skull, lid chips and the `bone_pile` once robbed.
  mausoleum: {
    seedSalt: 0xF1A5,
    zones: { crypt: { 'stone-flag': 1 } },
    fallback: 'stone-flag',
    variants: {
      default: [0.36, 0.2, 0.18, 0.14, 0.12],
      robbed: [0.3, 0.16, 0.24, 0.14, 0.16],
      desecrated: [0.26, 0.14, 0.22, 0.14, 0.24],
    },
    stamps: [
      {
        sheet: 'church-floor-decals',
        zones: { default: {}, desecrated: { crypt: 0.5 } },
        kinds: { default: { blood_circle: 1 } },
      },
      {
        sheet: 'crypt-floor-decals',
        zones: { default: {}, robbed: { crypt: 0.55 }, desecrated: { crypt: 0.3 } },
        kinds: { default: { bone_pile: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.12, robbed: 0.14, desecrated: 0.16 },
        kinds: {
          default: { dust: 5, candle_wax: 1.5 },
          robbed: { dust: 3, splinters: 1.5, candle_wax: 1 },
          desecrated: { dust: 2, blood: 2, blood_drag: 1, candle_wax: 1.5 },
        },
      },
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.1, robbed: 0.15, desecrated: 0.13 },
        kinds: {
          default: {
            dust_drift: 3, cobweb_nw: 2, cobweb_ne: 2, cobweb: 1.5, cobweb_torn: 1.5, dried_flowers: 1.5,
            rat_droppings: 1.5, wilted_wreath: 0.8, bone_fragments: 0.3,
          },
          robbed: {
            bones: 3, stone_chips: 2.5, dust_footprints: 2.5, bone_fragments: 2, coffin_splinters: 2, ribs: 1.5,
            rubble: 1.5, skull: 1, cobweb_torn: 1, rat_droppings: 0.8, dried_flowers: 0.5,
          },
          desecrated: {
            bones: 2.5, bone_fragments: 2, ribs: 1.5, dust_footprints: 1.5, skull: 1.2, stone_chips: 1,
            coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 0.6, wilted_wreath: 0.5,
          },
        },
      },
    ],
  },
  // The mausoleum's catacomb (`CONFIG.catacombInteriors`, down the mausoleum's stairs): a long `stone-flag`
  // gallery (now and then packed dirt), the end `chamber` flagged; cobwebs, dust and seeps while it's left
  // alone, bones sifted out of the niches, the `bone_pile` and torch stubs once robbed, blood when desecrated.
  catacomb: {
    seedSalt: 0xF1CA,
    zones: { gallery: { 'stone-flag': 0.8, 'packed-dirt': 0.2 }, chamber: { 'stone-flag': 1 } },
    fallback: 'stone-flag',
    variants: {
      default: [0.32, 0.2, 0.2, 0.14, 0.14],
      robbed: [0.28, 0.16, 0.24, 0.14, 0.18],
      desecrated: [0.24, 0.14, 0.22, 0.14, 0.26],
    },
    stamps: [
      {
        sheet: 'church-floor-decals',
        zones: { default: {}, desecrated: { chamber: 0.6, gallery: 0.25 } },
        kinds: { default: { blood_circle: 1 } },
      },
      {
        sheet: 'crypt-floor-decals',
        zones: { default: { gallery: 0.15 }, robbed: { gallery: 0.6, chamber: 0.4 }, desecrated: { gallery: 0.35, chamber: 0.3 } },
        kinds: { default: { bone_pile: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'crypt-floor-decals',
        chance: { default: 0.11, robbed: 0.16, desecrated: 0.14 },
        kinds: {
          default: {
            dust_drift: 3, cobweb_nw: 1.5, cobweb_ne: 1.5, cobweb: 2, cobweb_torn: 1.5, rat_droppings: 2, bone_fragments: 1,
            bones: 0.5, dried_flowers: 0.5,
          },
          robbed: {
            bones: 3, bone_fragments: 2.5, dust_footprints: 2.5, ribs: 2, skull: 1.2, stone_chips: 1.5, rubble: 1,
            coffin_splinters: 1, cobweb_torn: 1, rat_droppings: 1,
          },
          desecrated: {
            bones: 2.5, bone_fragments: 2, ribs: 1.5, skull: 1.5, dust_footprints: 1.5, stone_chips: 1, cobweb_torn: 1,
            rat_droppings: 0.8,
          },
        },
        byZone: { chamber: { dried_flowers: 2, cobweb: 0.5 } },
      },
      {
        sheet: 'lower-level-floor-decals',
        chance: { default: 0.05, robbed: 0.06, desecrated: 0.07 },
        kinds: {
          default: { bone_dust: 3, damp_puddle: 2, offering_coins: 0.8, torch_stub: 0.6, rosary: 0.3 },
          robbed: { bone_dust: 3, torch_stub: 2, damp_puddle: 1.5, offering_coins: 0.3, rosary: 0.3 },
          desecrated: { torch_stub: 2.5, bone_dust: 2.5, damp_puddle: 1.2, rosary: 0.6 },
        },
        byZone: { chamber: { offering_coins: 2.5, rosary: 2 } },
      },
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.03, robbed: 0.04, desecrated: 0.08 },
        kinds: {
          default: { dust: 3, candle_wax: 1 },
          robbed: { dust: 2, splinters: 1, candle_wax: 1 },
          desecrated: { blood: 2.5, blood_drag: 1.5, candle_wax: 1.5, dust: 1 },
        },
      },
    ],
  },
  // The church's bell platform (`bunkerTemplates['bell-platform']`): weathered planks white with pigeon
  // droppings, feathers and nests, frayed rope and the bell rope's hole down to the nave.
  belfry: {
    seedSalt: 0xBE11,
    zones: { floor: { 'rustic-plank': 1 } },
    fallback: 'rustic-plank',
    variants: { default: [0.3, 0.18, 0.18, 0.16, 0.18] },
    decals: [
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.3 },
        kinds: { default: { pigeon_droppings: 4, grey_feathers: 2.5, bird_nest: 1, plank_gap: 1, rope_frayed: 0.8, bell_rope_hole: 0.4 } },
      },
      {
        sheet: 'church-floor-decals',
        chance: { default: 0.08 },
        kinds: { default: { dust: 3, splinters: 2 } },
      },
    ],
  },
};
