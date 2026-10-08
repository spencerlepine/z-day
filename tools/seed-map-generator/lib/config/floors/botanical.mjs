// `CONFIG.floorSets` — Hollis Conservatory Gardens' interiors (config/interiors/botanical.mjs): the palm house, the
// glasshouses (curvilinear range, long greenhouse) and the potting shed, from the farm greenhouse's set.

const GLASS_VARIANTS = {
  default: [0.4, 0.2, 0.15, 0.12, 0.13],
  overgrown: [0.3, 0.15, 0.13, 0.14, 0.28],
  shattered: [0.34, 0.16, 0.14, 0.14, 0.22],
};
const GLASS_STAMP_KINDS = { default: { weed_overgrowth: 1 }, shattered: { fallen_pane: 1 } };
const GLASS_DECAL_KINDS = {
  default: {
    dead_leaves: 3, potting_soil: 2, weeds_tuft: 2, pot_shards: 1.5, moss: 0.8, glass_shards: 0.6, glass_glints: 0.6, dandelions: 0.5,
  },
  overgrown: { weeds_tuft: 4, weeds_patch: 3.5, dandelions: 2, moss: 2, dead_leaves: 1.5, potting_soil: 0.8, pot_shards: 0.6 },
  shattered: {
    glass_shards: 4, glass_shards_large: 3, glass_glints: 3, rain_puddle: 1.5, dead_leaves: 1.2, pot_shards: 1, weeds_tuft: 0.8, potting_soil: 0.5,
  },
};
const GLASS_LITTER = {
  sheet: 'floor-litter',
  chance: { default: 0.04 },
  kinds: { default: { straw: 3, grit: 1.5, splinters: 1 }, shattered: { mud_puddle: 2, straw: 2, splinters: 1.5 } },
};

export const BOTANICAL_FLOORS = {
  // Palm house: flagstones under the dome, pea gravel down the wings, packed earth under the staging; weeds, moss and
  // leaf litter (overgrown), fallen panes and glass (shattered).
  'botanical-palm-house': {
    seedSalt: 0xB0F0,
    zones: {
      rotunda: { 'stone-flag': 0.75, 'gravel-floor': 0.25 },
      westWing: { 'gravel-floor': 0.7, 'packed-dirt': 0.3 },
      eastWing: { 'gravel-floor': 0.7, 'packed-dirt': 0.3 },
    },
    fallback: 'gravel-floor',
    variants: GLASS_VARIANTS,
    stamps: {
      sheet: 'greenhouse-floor-decals',
      zones: {
        default: { westWing: 0.15, eastWing: 0.15 },
        overgrown: { rotunda: 0.5, westWing: 0.6, eastWing: 0.6 },
        shattered: { rotunda: 0.6, westWing: 0.5, eastWing: 0.5 },
      },
      kinds: GLASS_STAMP_KINDS,
    },
    decals: [
      {
        sheet: 'greenhouse-floor-decals',
        chance: { default: 0.12, overgrown: 0.24, shattered: 0.26 },
        kinds: GLASS_DECAL_KINDS,
        byZone: { rotunda: { moss: 2, weeds_patch: 1.5, dead_leaves: 1.4 }, westWing: { pot_shards: 1.8, potting_soil: 1.6 }, eastWing: { pot_shards: 1.8, potting_soil: 1.6 } },
      },
      GLASS_LITTER,
    ],
  },
  // The glasshouses: dirt beds, a pea-gravel walk between the staging, gravel or dirt at the potting end.
  'botanical-glasshouse': {
    seedSalt: 0xB0F1,
    zones: {
      beds: { 'packed-dirt': 1 },
      staging: { 'gravel-floor': 0.8, 'concrete-floor': 0.2 },
      potting: { 'gravel-floor': 0.5, 'packed-dirt': 0.5 },
    },
    fallback: 'packed-dirt',
    variants: GLASS_VARIANTS,
    stamps: {
      sheet: 'greenhouse-floor-decals',
      zones: {
        default: { beds: 0.25 },
        overgrown: { beds: 0.85, potting: 0.45, staging: 0.3 },
        shattered: { beds: 0.5, staging: 0.6, potting: 0.5 },
      },
      kinds: GLASS_STAMP_KINDS,
    },
    decals: [
      {
        sheet: 'greenhouse-floor-decals',
        chance: { default: 0.12, overgrown: 0.24, shattered: 0.26 },
        kinds: GLASS_DECAL_KINDS,
        byZone: {
          beds: { weeds_tuft: 1.6, weeds_patch: 2, dandelions: 1.5, potting_soil: 1.5, moss: 1.3 },
          staging: { weeds_patch: 0.4, moss: 0.4, glass_glints: 1.6, dead_leaves: 1.3 },
          potting: { pot_shards: 2.5, potting_soil: 2 },
        },
      },
      { ...GLASS_LITTER, byZone: { beds: { straw: 2 } } },
    ],
  },
  // The potting shed: packed earth and rustic plank; spilt soil, straw, pot shards, the gardener's leavings.
  'botanical-potting-shed': {
    seedSalt: 0xB0F2,
    zones: { shed: { 'packed-dirt': 0.6, 'rustic-plank': 0.4 } },
    fallback: 'packed-dirt',
    variants: { default: [0.4, 0.2, 0.15, 0.12, 0.13], ransacked: [0.3, 0.16, 0.15, 0.16, 0.23] },
    decals: [
      {
        sheet: 'greenhouse-floor-decals',
        chance: { default: 0.14, ransacked: 0.2 },
        kinds: { default: { potting_soil: 3, pot_shards: 2, dead_leaves: 2, weeds_tuft: 1 }, ransacked: { potting_soil: 3, pot_shards: 3, glass_shards: 1.5, dead_leaves: 1.5 } },
      },
      {
        sheet: 'floor-litter',
        chance: { default: 0.08, ransacked: 0.12 },
        kinds: { default: { straw: 3, grit: 2, splinters: 1.5, tin_cans: 1 }, ransacked: { straw: 2, splinters: 2, tin_cans: 2, burnt_paper: 1.5, grit: 1 } },
      },
    ],
  },
};
