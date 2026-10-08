// `CONFIG.floorSets` — Hollis County Airport's interiors (config/interiors/airport.mjs): terminal, tower, hangars, gatehouse.

const VARIANTS = { default: [0.46, 0.16, 0.14, 0.12, 0.12], ransacked: [0.28, 0.15, 0.17, 0.18, 0.22] };

export const AIRPORT_FLOORS = {
  // Terminal: vinyl and tile in the halls, carpet in the departure lounge; receipts, flyers and boarding-pass
  // litter, glass and blood where it was ransacked.
  'airport-terminal': {
    seedSalt: 0xA1E0,
    zones: {
      checkin: { 'vinyl-plain': 0.5, 'medical-tile': 0.3, linoleum: 0.2 },
      baggage: { 'vinyl-plain': 0.5, 'concrete-floor': 0.5 },
      security: { 'medical-tile': 0.6, 'vinyl-plain': 0.4 },
      lounge: { 'carpet-thin': 0.7, 'vinyl-plain': 0.3 },
    },
    fallback: 'vinyl-plain',
    variants: VARIANTS,
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.8, ransacked: 0.6 },
      kinds: { default: { doormat_worn: 0.5, doormat: 0.3, doormat_red: 0.2 } },
    },
    decals: [
      {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.05, ransacked: 0.1 },
        kinds: {
          default: { receipts: 2, flyers: 2, boot_prints: 1.5, scuff_marks: 2, grime: 1, wrappers: 1, cardboard: 0.5 },
          ransacked: { receipts: 3, flyers: 3, boot_prints: 2, scuff_marks: 1.5, grime: 1.5, wrappers: 2, cardboard: 1.5, bottle_glass: 1 },
        },
        byZone: { baggage: { cardboard: 3, receipts: 0.5 } },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.02, ransacked: 0.06 },
        kinds: { default: { paper: 2, water_stain: 1, grime: 1 }, ransacked: { paper: 2, glass: 2, blood: 1.5, grime: 1, boot_prints: 1 } },
      },
    ],
  },
  // Tower: olive linoleum and thin carpet; paperwork and cable runs.
  'airport-tower': {
    seedSalt: 0xA1E1,
    zones: { ops: { 'linoleum-olive': 0.6, 'carpet-thin': 0.4 }, cab: { 'carpet-thin': 0.6, 'linoleum-olive': 0.4 } },
    fallback: 'linoleum-olive',
    variants: VARIANTS,
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.05, ransacked: 0.1 },
      kinds: {
        default: { paperwork: 3, boot_prints: 2, scuff_marks: 2, dust: 2, cigarette_butts: 1 },
        ransacked: { paperwork: 4, boot_prints: 2, glass: 2, shell_casings: 1, blood: 1, dust: 1 },
      },
    }],
  },
  // Hangars: bare concrete, a hazard stripe along the back wall, oil and tyre marks; the shelter shelled concrete.
  'airport-hangar': {
    seedSalt: 0xA1E2,
    zones: {
      bay: { 'concrete-floor': 0.7, 'concrete-military': 0.3 },
      stores: { 'concrete-military': 1 },
      shelter: { 'concrete-military': 0.6, 'concrete-shelled': 0.4 },
    },
    fallback: 'concrete-floor',
    variants: VARIANTS,
    lines: [{
      sheet: 'warehouse-floor-decals', kind: 'hazard_stripe_ew', wornKind: 'hazard_stripe_ew_worn', axis: 'ew', first: true, stall: 1,
      zones: { default: { bay: 0.7, shelter: 0.5 } },
      worn: { abandoned: 0.3, ransacked: 0.55 },
    }],
    stamps: [
      { sheet: 'factory-floor-decals', zones: { default: { bay: 0.5 } }, kinds: { default: { keep_clear: 1 } } },
      { sheet: 'floor-garage', zones: { default: { bay: 0.4, shelter: 0.3 } }, kinds: { default: { oil_slick: 1 } } },
    ],
    decals: [
      {
        sheet: 'floor-garage',
        chance: { default: 0.05, ransacked: 0.08 },
        kinds: { default: { oil_stain: 2, oil_drip: 2, tire_marks: 3, grime: 2, drain_grate: 0.4 }, ransacked: { oil_stain: 2, oil_drip: 2, tire_marks: 2, grime: 3, bolts: 1.5 } },
      },
      {
        sheet: 'military-floor-decals',
        chance: { default: 0.03, ransacked: 0.08 },
        kinds: { default: { boot_prints: 2, dust: 2, mre_wrapper: 1, paperwork: 0.5 }, ransacked: { boot_prints: 2, shell_casings: 3, blood: 1, blood_drag: 0.6, mre_wrapper: 1.5 } },
        byZone: { shelter: { dust: 3, shell_casings: 2 } },
      },
    ],
  },
  // Gatehouse: olive linoleum at the post, bare concrete in the cell; boot prints, the gate log's loose pages.
  'airport-gatehouse': {
    seedSalt: 0xA1E3,
    zones: { post: { 'linoleum-olive': 0.7, 'concrete-military': 0.3 }, cell: { 'concrete-military': 1 } },
    fallback: 'concrete-military',
    variants: VARIANTS,
    decals: [{
      sheet: 'military-floor-decals',
      chance: { default: 0.06, ransacked: 0.12 },
      kinds: {
        default: { boot_prints: 3, scuff_marks: 2, dust: 2, paperwork: 2, cigarette_butts: 1 },
        ransacked: { boot_prints: 3, shell_casings: 3, paperwork: 2, blood: 1.5, blood_drag: 1, glass: 1 },
      },
      byZone: { cell: { paperwork: 0.2, dust: 3 } },
    }],
  },
};
