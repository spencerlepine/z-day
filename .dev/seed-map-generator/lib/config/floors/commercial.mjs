// `CONFIG.floorSets` — garage, auto shop, motor pool, storefront, motel, kiosk, gun shop, diner.

export const COMMERCIAL_FLOORS = {
  // The diner (`CONFIG.dinerInteriors` dining / kitchen / freezer): black-and-white checker dining room
  // with a mat inside the door, greasy quarry tile kitchen (variant #3 is the floor drain — kept rare),
  // frosted diamond-plate walk-in. Spills and crockery out front, grease on the line, frost and blood in back.
  diner: {
    seedSalt: 0xF1D1,
    zones: {
      dining: { 'diner-checker': 0.85, 'vinyl-checker': 0.15 },
      kitchen: { 'kitchen-tile-greasy': 0.85, linoleum: 0.15 },
      freezer: { 'freezer-floor': 0.8, 'concrete-floor': 0.2 },
    },
    fallback: 'diner-checker',
    variants: { default: [0.46, 0.2, 0.16, 0.05, 0.13], ransacked: [0.34, 0.18, 0.2, 0.06, 0.22] },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.75, ransacked: 0.6 },
      kinds: { default: { doormat_red: 0.45, doormat_worn: 0.35, doormat: 0.2 } },
    },
    decals: {
      sheet: 'diner-floor-decals',
      chance: { default: 0.08, ransacked: 0.16 },
      kinds: {
        default: {
          grime: 2, boot_prints: 2, napkins: 2, coffee_spill: 1.5, water_stain: 1.5, sugar_spill: 1, grease_spill: 1,
          food_scraps: 1, frost_patch: 1, ice_puddle: 0.6, broken_plates: 0.5, cutlery: 0.5, ketchup: 0.4,
          blood: 0.2, blood_drag: 0.15,
        },
        ransacked: {
          broken_plates: 3, food_scraps: 2.5, napkins: 2, glass: 2, boot_prints: 2, grime: 2, cutlery: 1.5,
          coffee_spill: 1.5, grease_spill: 1.5, ketchup: 1.5, sugar_spill: 1, frost_patch: 1, ice_puddle: 0.6,
          blood: 1, blood_drag: 0.6, water_stain: 0.5,
        },
      },
      byZone: {
        dining: { frost_patch: 0, ice_puddle: 0, grease_spill: 0.4, blood_drag: 0.3 },
        kitchen: {
          grease_spill: 5, food_scraps: 2, ketchup: 1.5, frost_patch: 0, ice_puddle: 0, napkins: 0.3, sugar_spill: 0.3,
          coffee_spill: 0.5,
        },
        freezer: {
          frost_patch: 10, ice_puddle: 6, blood: 4, blood_drag: 5, food_scraps: 2, boot_prints: 0.5, broken_plates: 0.2,
          napkins: 0, sugar_spill: 0, coffee_spill: 0, ketchup: 0, cutlery: 0, grease_spill: 0, glass: 0.3,
        },
      },
    },
  },
  // The gun shop (`CONFIG.gunShopInteriors`): the storefront's commercial vinyl showroom with a mat
  // inside the door, the back cage on bare concrete.
  'gun-shop': {
    seedSalt: 0x6F1B,
    zones: { showroom: { 'vinyl-checker': 0.4, 'vinyl-plain': 0.6 }, cage: { 'concrete-floor': 1 } },
    fallback: 'vinyl-plain',
    variants: { default: [0.42, 0.2, 0.15, 0.11, 0.12], looted: [0.32, 0.17, 0.17, 0.14, 0.2] },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.8 },
      kinds: { default: { doormat_worn: 0.5, doormat: 0.35, doormat_red: 0.15 } },
    },
    // The black rubber mat along the row in front of the sales counter (`paintFrontingMats`).
    fronting: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.9 },
      kind: 'counter_mat',
      wornKind: 'counter_mat_worn',
      worn: { default: 0.3, looted: 0.6 },
      objects: {
        'retail-props': [
          'checkout-counter-horizontal', 'checkout-counter-looted-horizontal', 'gun-counter-horizontal', 'gun-counter-smashed-horizontal',
        ],
      },
    },
    decals: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.07, looted: 0.13 },
      kinds: {
        default: {
          boot_prints: 3, grime: 2, scuff_marks: 2, receipts: 1.5, water_stain: 1.5, grit: 1.5, flyers: 0.5, cardboard: 0.5,
          loose_ammo: 0.4, ammo_box: 0.3,
        },
        looted: {
          boot_prints: 3, shell_casings: 2.5, bottle_glass: 2, cardboard: 2, scuff_marks: 2, grime: 2, loose_ammo: 2,
          ammo_box: 1.5, receipts: 1.5, grit: 1.5, shotgun_shells: 1.5, water_stain: 1,
        },
      },
      byZone: { cage: { cardboard: 4, grit: 4, water_stain: 2, ammo_box: 3, loose_ammo: 1.5, receipts: 0.3, flyers: 0 } },
    },
  },
  // The gas station kiosk (`CONFIG.kioskInteriors`): the storefront's commercial vinyl with a grimy
  // mat inside the door, a concrete closet. Mud, receipts and wrappers tracked in from the pumps.
  kiosk: {
    seedSalt: 0xF1B6,
    zones: { shop: { 'vinyl-checker': 0.45, 'vinyl-plain': 0.55 }, closet: { 'concrete-floor': 1 } },
    fallback: 'vinyl-plain',
    variants: { default: [0.42, 0.2, 0.15, 0.11, 0.12], ransacked: [0.32, 0.17, 0.17, 0.14, 0.2] },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.85 },
      kinds: { default: { doormat_worn: 0.6, doormat: 0.25, doormat_red: 0.15 } },
    },
    decals: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.08, ransacked: 0.14 },
      kinds: {
        default: {
          boot_prints: 3, grime: 2.5, receipts: 2, wrappers: 2, scuff_marks: 2, water_stain: 1.5, grit: 1.5,
          flyers: 0.5, cardboard: 0.4,
        },
        ransacked: {
          wrappers: 3, receipts: 2.5, bottle_glass: 2, boot_prints: 2, grime: 2, liquor_spill: 1,
          scuff_marks: 1.5, grit: 1.5, water_stain: 1, cardboard: 0.6,
        },
      },
      byZone: { closet: { cardboard: 6, grit: 4, water_stain: 2, receipts: 0.3, scuff_marks: 0.4 } },
    },
  },
  // The motel (`CONFIG.motelInteriors` room + bath, `CONFIG.motelOfficeInteriors` lobby + back).
  // Wall-to-wall patterned motel carpet (two colourways, cigarette burns in variant #2), a bath-tile
  // nook; the office lobby is carpet or vinyl, the manager's back room thin carpet. No rugs.
  motel: {
    seedSalt: 0x3F1A,
    zones: {
      room: { 'carpet-motel-burgundy': 0.5, 'carpet-motel-brown': 0.5 },
      bath: { 'bath-tile': 1 },
      lobby: { 'carpet-motel-brown': 0.4, 'vinyl-plain': 0.35, linoleum: 0.25 },
      back: { 'carpet-thin': 0.6, 'carpet-motel-brown': 0.25, linoleum: 0.15 },
    },
    fallback: 'carpet-motel-burgundy',
    variants: {
      default: [0.45, 0.2, 0.15, 0.1, 0.1],
      ransacked: [0.3, 0.15, 0.2, 0.15, 0.2],
      trashed: [0.22, 0.12, 0.22, 0.16, 0.28],
    },
    decals: {
      sheet: 'floor-stains',
      chance: { default: 0.04, ransacked: 0.14, trashed: 0.22 },
      kinds: {
        default: { water_stain: 3, water_stain_large: 1, grime: 1, plaster: 1, crumbs: 0.5 },
        ransacked: {
          paper: 3, glass: 2, grime: 2, boot_prints: 2, water_stain: 1.5, water_stain_large: 1,
          crumbs: 1.5, blood: 1, plaster: 1,
        },
        trashed: {
          grime: 3, glass: 2.5, blood: 2, paper: 2, boot_prints: 2, soot: 1.5, water_stain_large: 1.5,
          plaster: 1.5, crumbs: 1, water_stain: 1,
        },
      },
      byZone: {
        bath: { grime: 2, water_stain: 2, glass: 1.5, paper: 0.4, boot_prints: 0.5, crumbs: 0.3 },
        lobby: { paper: 2, boot_prints: 1.5 },
        back: { paper: 1.5 },
      },
    },
  },
  // The storefront (`CONFIG.storefrontInteriors`): commercial vinyl retail floor with an entry mat
  // inside the front door, bare-concrete stock room. Kiosk, gun shop, diner reuse the vinyl sheets.
  storefront: {
    seedSalt: 0xF1B5,
    zones: { retail: { 'vinyl-checker': 0.5, 'vinyl-plain': 0.5 }, stock: { 'concrete-floor': 1 } },
    skinZones: {
      'video-rental': { retail: { 'vinyl-checker': 0.75, 'vinyl-plain': 0.25 } },
      pharmacy: { retail: { 'vinyl-plain': 0.8, 'vinyl-checker': 0.2 } },
      arcade: { retail: { 'carpet-motel-burgundy': 0.55, 'vinyl-checker': 0.45 } },
      'pawn-shop': { retail: { 'vinyl-plain': 0.6, linoleum: 0.25, 'vinyl-checker': 0.15 } },
      laundromat: { retail: { linoleum: 0.45, 'vinyl-checker': 0.35, 'vinyl-plain': 0.2 } },
      office: { retail: { 'carpet-thin': 0.7, 'vinyl-plain': 0.3 }, stock: { 'vinyl-plain': 0.5, 'concrete-floor': 0.5 } },
    },
    fallback: 'concrete-floor',
    variants: {
      default: [0.45, 0.2, 0.15, 0.1, 0.1], liquor: [0.38, 0.2, 0.16, 0.12, 0.14],
      arcade: [0.45, 0.15, 0.15, 0.15, 0.1], laundromat: [0.4, 0.2, 0.15, 0.1, 0.15], 'pawn-shop': [0.42, 0.2, 0.16, 0.12, 0.1],
    },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.85 },
      kinds: {
        default: { doormat: 0.5, doormat_worn: 0.3, doormat_red: 0.2 },
        pharmacy: { doormat: 0.6, doormat_red: 0.25, doormat_worn: 0.15 },
        liquor: { doormat_worn: 0.5, doormat_red: 0.3, doormat: 0.2 },
        arcade: { doormat_red: 0.5, doormat_worn: 0.3, doormat: 0.2 },
        'pawn-shop': { doormat_worn: 0.45, doormat: 0.4, doormat_red: 0.15 },
        laundromat: { doormat_worn: 0.55, doormat: 0.35, doormat_red: 0.1 },
        office: { doormat: 0.6, doormat_red: 0.3, doormat_worn: 0.1 },
      },
    },
    // The arcade / pawn shop / laundromat / office lay a second pass of their own shop debris over this one.
    decals: [{
      sheet: 'storefront-floor-decals',
      chance: { default: 0.08, liquor: 0.1, arcade: 0.05, 'pawn-shop': 0.05, laundromat: 0.05, office: 0.05 },
      kinds: {
        default: {
          scuff_marks: 3, receipts: 2, flyers: 1.5, grime: 2, water_stain: 1.5, boot_prints: 1.5,
          wrappers: 1, grit: 1, cardboard: 0.5,
        },
        'video-rental': {
          scuff_marks: 3, vhs_ribbon: 3, flyers: 2, receipts: 1.5, wrappers: 1.5, grime: 1.5,
          water_stain: 1, boot_prints: 1, grit: 1, cardboard: 0.5,
        },
        pharmacy: {
          pills: 3, receipts: 2.5, scuff_marks: 2, flyers: 1, grime: 1.5, water_stain: 1,
          boot_prints: 1, wrappers: 1, grit: 1, cardboard: 0.5,
        },
        liquor: {
          bottle_glass: 3, liquor_spill: 2.5, scuff_marks: 2, receipts: 1.5, grime: 2, boot_prints: 1.5,
          water_stain: 1, wrappers: 1, grit: 1, cardboard: 0.5,
        },
        arcade: {
          scuff_marks: 3, wrappers: 2.5, grime: 2, boot_prints: 1.5, flyers: 1, water_stain: 1, grit: 1,
          receipts: 0.5, cardboard: 0.5,
        },
        'pawn-shop': {
          scuff_marks: 2.5, receipts: 2, grime: 2, boot_prints: 1.5, cardboard: 1, water_stain: 1, grit: 1,
          wrappers: 0.5, flyers: 0.5, shell_casings: 0.4,
        },
        laundromat: {
          water_stain: 3, grime: 2, scuff_marks: 2, flyers: 1, receipts: 1, boot_prints: 1, wrappers: 1,
          grit: 0.5, cardboard: 0.5,
        },
        office: {
          flyers: 2.5, scuff_marks: 2, receipts: 1.5, water_stain: 1.5, grime: 1, boot_prints: 1, wrappers: 1,
          grit: 0.5, cardboard: 0.5,
        },
      },
      byZone: {
        retail: { cardboard: 0.2, grit: 0.5 },
        stock: {
          cardboard: 6, grit: 4, wrappers: 2, water_stain: 2, scuff_marks: 0.4, receipts: 0.3, flyers: 0.2,
        },
      },
    }, {
      sheet: 'shop-floor-decals',
      chance: { default: 0, arcade: 0.05, 'pawn-shop': 0.05, laundromat: 0.05, office: 0.05 },
      kinds: {
        default: {},
        arcade: { arcade_tokens: 3, prize_tickets: 2.5, soda_spill: 2, popcorn: 1.5, prize_trinkets: 1 },
        'pawn-shop': { price_tags: 2.5, pawn_tickets: 2, tv_glass: 2, guitar_strings: 1.5, jewelry_spill: 1 },
        laundromat: { lint_clumps: 3, water_puddle: 2, detergent_spill: 2, dropped_socks: 1.5, quarters: 1.5 },
        office: { paper_sheaf: 3, staples_clips: 2, coffee_mug: 1.5, floppy_disks: 1.5, toner_spill: 1 },
      },
      byZone: {
        stock: {
          arcade_tokens: 0.4, prize_tickets: 1.5, prize_trinkets: 2, popcorn: 0.5, soda_spill: 0.5,
          price_tags: 1.5, pawn_tickets: 2, jewelry_spill: 0.4, lint_clumps: 1.5, detergent_spill: 2,
          dropped_socks: 0.4, quarters: 0.5, paper_sheaf: 1.5, toner_spill: 3, coffee_mug: 0.5,
        },
      },
    }],
  },
  // The auto shop's service pit room (`bunkerTemplates['service-pit']`): an oil-soaked concrete trench,
  // its drain, sludge, a dropped socket and a rag.
  'service-pit': {
    seedSalt: 0x5E71,
    zones: { floor: { 'concrete-floor': 1 } },
    fallback: 'concrete-floor',
    variants: { default: [0.3, 0.16, 0.16, 0.18, 0.2] },
    decals: [
      {
        sheet: 'level-floor-decals',
        chance: { default: 0.4 },
        kinds: { default: { oil_pool: 3, sludge_puddle: 2, oily_rag: 1.5, dropped_socket: 1, pit_drain: 1 } },
      },
      {
        sheet: 'floor-garage',
        chance: { default: 0.2 },
        kinds: { default: { oil_drip: 3, oil_stain: 2, bolts: 1, kitty_litter: 0.5 } },
      },
    ],
  },
  // The detached garage (`CONFIG.garageInteriors`): concrete slab, workshop strip + car bay. Its
  // `floor-garage` sheet (oil, tire marks, drain, painted stall lines) is generic — auto repair shop,
  // motor pool, warehouse and fire-station truck bays can reuse it.
  garage: {
    seedSalt: 0xF1A3,
    zones: { workshop: { 'concrete-floor': 1 }, bay: { 'concrete-floor': 1 } },
    fallback: 'concrete-floor',
    variants: { default: [0.45, 0.2, 0.15, 0.1, 0.1], ransacked: [0.3, 0.15, 0.15, 0.2, 0.2] },
    lines: {
      sheet: 'floor-garage',
      kind: 'paint_line',
      wornKind: 'paint_line_worn',
      stall: 3,
      zones: { default: { bay: 0.6 } },
      worn: { default: 0.35, ransacked: 0.6 },
    },
    stamps: {
      sheet: 'floor-garage',
      zones: { default: { bay: 0.55 }, ransacked: { bay: 0.75 } },
      kinds: { default: { oil_slick: 1 } },
    },
    decals: {
      sheet: 'floor-garage',
      chance: { default: 0.08, ransacked: 0.16 },
      kinds: {
        default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1, tire_marks: 1.5, grime: 2, sawdust: 1, bolts: 1, drain_grate: 0.3 },
        ransacked: {
          oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2, grime: 2.5,
          bolts: 2, paint_drips: 1.5, sawdust: 1, drain_grate: 0.3,
        },
      },
      byZone: {
        workshop: { sawdust: 4, bolts: 3, paint_drips: 2, tire_marks: 0, oil_stain_large: 0.3 },
        bay: { oil_stain: 1.5, oil_stain_large: 2, tire_marks: 2, kitty_litter: 1.5, sawdust: 0.3 },
      },
    },
  },
  // The auto repair shop (`CONFIG.autoShopInteriors`): the garage's concrete and `floor-garage` sheet —
  // painted bay outline, the covered service pit (`floor-garage-pit`, visual only) and an oil slick in
  // the bay, a cleaner parts room.
  'auto-shop': {
    seedSalt: 0xA571,
    zones: { bay: { 'concrete-floor': 1 }, parts: { 'concrete-floor': 1 } },
    fallback: 'concrete-floor',
    variants: { default: [0.4, 0.2, 0.15, 0.12, 0.13], ransacked: [0.28, 0.15, 0.15, 0.2, 0.22] },
    lines: {
      sheet: 'floor-garage',
      kind: 'paint_line',
      wornKind: 'paint_line_worn',
      stall: 4,
      zones: { default: { bay: 0.8 } },
      worn: { default: 0.4, ransacked: 0.6 },
    },
    stamps: [
      {
        sheet: 'floor-garage-pit',
        zones: { default: { bay: 0.75 } },
        kinds: { default: { service_pit: 3, service_pit_open: 1 }, ransacked: { service_pit: 1, service_pit_open: 3 } },
      },
      {
        sheet: 'floor-garage',
        zones: { default: { bay: 0.7 }, ransacked: { bay: 0.85 } },
        kinds: { default: { oil_slick: 1 } },
      },
    ],
    decals: {
      sheet: 'floor-garage',
      chance: { default: 0.1, ransacked: 0.18 },
      kinds: {
        default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1.5, tire_marks: 2, grime: 2, bolts: 1.5, drain_grate: 0.4, kitty_litter: 1 },
        ransacked: {
          oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2, grime: 2.5,
          bolts: 2.5, paint_drips: 1, drain_grate: 0.4,
        },
      },
      byZone: {
        bay: { oil_stain_large: 2, tire_marks: 2.5, kitty_litter: 1.5, drain_grate: 1.5 },
        parts: { bolts: 3, grime: 1.5, tire_marks: 0, oil_stain_large: 0.3, drain_grate: 0 },
      },
    },
  },
  // The motor pool garage (`CONFIG.motorPoolInteriors`): the military sealed slab and the garage's
  // concrete under a trench drain and painted bay lines, the auto shop's covered service pit and oil slicks, floor drains,
  // oil and tire marks; the military sheet's boots and brass over it.
  'motor-pool': {
    seedSalt: 0x3B02,
    zones: { bays: { 'concrete-military': 0.6, 'concrete-floor': 0.4 }, tools: { 'concrete-military': 0.7, 'concrete-floor': 0.3 } },
    fallback: 'concrete-military',
    variants: { default: [0.4, 0.2, 0.15, 0.12, 0.13], ransacked: [0.28, 0.15, 0.15, 0.2, 0.22] },
    lines: [
      {
        sheet: 'floor-garage-pit',
        kind: 'trench_drain_ew',
        wornKind: 'trench_drain_ew_clogged',
        axis: 'ew',
        center: true,
        zones: { default: { bays: 0.7 } },
        worn: { default: 0.3, ransacked: 0.6 },
      },
      {
        sheet: 'floor-garage',
        kind: 'paint_line',
        wornKind: 'paint_line_worn',
        stall: 4,
        zones: { default: { bays: 0.85 } },
        worn: { default: 0.45, ransacked: 0.65 },
      },
    ],
    stamps: [
      {
        sheet: 'floor-garage-pit',
        zones: { default: { bays: 0.5 } },
        kinds: { default: { service_pit: 3, service_pit_open: 1 }, ransacked: { service_pit: 1, service_pit_open: 3 } },
      },
      {
        sheet: 'floor-garage',
        zones: { default: { bays: 0.75 }, ransacked: { bays: 0.9 } },
        kinds: { default: { oil_slick: 1 } },
      },
    ],
    decals: [
      {
        sheet: 'floor-garage',
        chance: { default: 0.1, ransacked: 0.16 },
        kinds: {
          default: { oil_stain: 3, oil_drip: 3, oil_stain_large: 1.5, tire_marks: 2.5, grime: 2, bolts: 1.5, drain_grate: 0.6, kitty_litter: 1 },
          ransacked: {
            oil_stain: 3, oil_drip: 2.5, oil_stain_large: 2, kitty_litter: 2, tire_marks: 2.5, grime: 2.5,
            bolts: 2.5, paint_drips: 1, drain_grate: 0.6,
          },
        },
        byZone: {
          bays: { oil_stain_large: 2, tire_marks: 2.5, kitty_litter: 1.5, drain_grate: 0.8 },
          tools: { bolts: 3, grime: 1.5, tire_marks: 0, oil_stain_large: 0.3, drain_grate: 0 },
        },
      },
      {
        sheet: 'military-floor-decals',
        chance: { default: 0.03, ransacked: 0.06 },
        kinds: {
          default: { boot_prints: 3, mud: 2, scuff_marks: 2, cigarette_butts: 1, dust: 1 },
          ransacked: { boot_prints: 3, mud: 2, shell_casings: 2, blood: 1, blood_drag: 0.6, mre_wrapper: 1, cigarette_butts: 1 },
        },
      },
    ],
  },
};
