// Building interiors — church, belfry, mausoleum, crypt, catacomb.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Church / chapel interiors (Suburbs): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
// `buildings-churches` sheet's door leads into one (`interiorKind: 'church'`). The same keys as
// `houseInteriors`, plus `northDepth` 1: every wall 2-high (partitions too). A FLAT-suite: the `nave`
// (pews either side of the aisle down from the door, the altar at the far south end), a side `chapel`
// strip (organ, candle stands) through a pier gap, the tiny `vestry` behind it through a partition doorway.
// `desecrated`: smashed glass, blood symbols. Stairs down to the crypt (`levels`, `CONFIG.cryptInteriors`);
// a ladder up to the bell platform (`bunkerTemplates['bell-platform']`).
export const churchInteriors = {
  seedSalt: 0xC4A7,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.35, desecrated: 0.2 },
  walls: {
    nave: { stone: 1 },
    chapel: { stone: 1 },
    vestry: { stone: 0.6, 'wood-panel-dark': 0.4 },
  },
  floorSet: 'church',
  furnitureSet: 'church',
  // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
  levels: [
    { link: 'stairs-down', kind: 'crypt', zone: 'chapel', chance: 0.6, name: 'Crypt', style: 'stone', inheritSkin: true },
    // The bell tower: a ladder up the nave's north (entrance) wall to the bell platform, a ladder hole back down.
    { link: 'ladder-up', template: 'bell-platform', zone: 'nave', chance: 0.9, name: 'Bell Tower' },
  ],
  // Two-cell lancet windows of stained glass (`stained_glass_tall*`, run + the face row under it) and
  // iron candle sconces; the vestry gets no glass. Ransacked / desecrated churches lose their glass.
  decor: {
    chance: 0.45,
    kinds: {
      stained_glass_tall: 0.4, stained_glass_tall_shattered: 0.06, candle_sconce: 0.14, candle_sconce_out: 0.14,
      stain: 0.08, crack: 0.08, blood_symbol: 0.02,
    },
    zones: {
      vestry: { chance: 0.3, kinds: { stained_glass_tall: 0, stained_glass_tall_shattered: 0, candle_sconce: 1.5, candle_sconce_out: 1.5, stain: 2, crack: 2 } },
    },
  },
  skinDecor: {
    abandoned: { blood_symbol: 0, candle_sconce: 0.3, candle_sconce_out: 1.7 },
    ransacked: { stain: 2, crack: 2.5, stained_glass_tall: 0.5, stained_glass_tall_shattered: 6, candle_sconce: 0.2, candle_sconce_out: 1.8 },
    desecrated: { stain: 3, crack: 2, blood_symbol: 10, stained_glass_tall: 0.35, stained_glass_tall_shattered: 7, candle_sconce: 1.6, candle_sconce_out: 0.4 },
  },
  // The money shot pinned on the nave's north run (shattered in a desecrated church), a sconce in the side chapel.
  lore: [
    { decor: 'stained_glass_tall', zone: 'nave', skin: 'abandoned' },
    { decor: 'stained_glass_tall', zone: 'nave', skin: 'ransacked' },
    { decor: 'stained_glass_tall_shattered', zone: 'nave', skin: 'desecrated' },
    { decor: 'candle_sconce_out', zone: 'chapel', skin: 'abandoned' },
    { decor: 'candle_sconce_out', zone: 'chapel', skin: 'ransacked' },
    { decor: 'candle_sconce', zone: 'chapel', skin: 'desecrated' },
  ],
  weathered: { abandoned: 0.3, ransacked: 0.4, desecrated: 0.5 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.22, desecrated: 0.3 },
  doorTrim: { front: 'door_trim', partition: 'arch_trim' },
  // Church stores: wooden crates and cardboard, no metal.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the nave's middle
  // column (the aisle), the side strip east of the pier (`x`), the vestry under the strip's partition.
  floorplans: [
    { name: 'nave', width: 15, height: 13, exitX: 5,
      piers: [{ x: 10, gap: [4, 5] }], partitions: [{ row: 8, from: 'east', to: 12 }],
      zones: { nave: { x: 1, y: 2, w: 9, h: 10 }, chapel: { x: 11, y: 2, w: 3, h: 6 }, vestry: { x: 11, y: 10, w: 3, h: 2 } } },
    { name: 'nave-long', width: 15, height: 15, exitX: 5,
      piers: [{ x: 10, gap: [4, 5] }], partitions: [{ row: 10, from: 'east', to: 12 }],
      zones: { nave: { x: 1, y: 2, w: 9, h: 12 }, chapel: { x: 11, y: 2, w: 3, h: 8 }, vestry: { x: 11, y: 12, w: 3, h: 2 } } },
    { name: 'chapel-small', width: 13, height: 12, exitX: 4,
      piers: [{ x: 8, gap: [4, 5] }], partitions: [{ row: 7, from: 'east', to: 10 }],
      zones: { nave: { x: 1, y: 2, w: 7, h: 9 }, chapel: { x: 9, y: 2, w: 3, h: 5 }, vestry: { x: 9, y: 9, w: 3, h: 2 } } },
  ],
};

// Mausoleum / crypt interiors (Suburbs churchyard): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk
// rolls it, the `buildings-mausoleums` sheet's open door leads into one (`interiorKind: 'mausoleum'`). The
// same keys as `houseInteriors`; one FLAT-single stone `crypt` — sarcophagi, burial niches, candles, the
// family's dead. `robbed`: lids prised off, bones scattered; `desecrated`: blood symbols. Stairs down to a
// catacomb gallery (`levels`, `CONFIG.catacombInteriors`).
export const mausoleumInteriors = {
  seedSalt: 0x3A05,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
  walls: { crypt: { stone: 1 } },
  floorSet: 'mausoleum',
  furnitureSet: 'mausoleum',
  // MULTI-LEVEL: stairs down (`CONFIG.interiors.levels`).
  levels: [{ link: 'stairs-down', kind: 'catacomb', zone: 'crypt', chance: 0.7, name: 'Catacomb', style: 'stone', inheritSkin: true }],
  // The named niche (the key / lore spot) is pinned in every skin, its plate left whole.
  lore: [
    { decor: 'crypt_niche', zone: 'crypt' },
    { decor: 'candle_sconce_out', zone: 'crypt', skin: 'abandoned' },
    { decor: 'candle_sconce_out', zone: 'crypt', skin: 'robbed' },
    { decor: 'candle_sconce', zone: 'crypt', skin: 'desecrated' },
  ],
  decor: {
    chance: 0.6,
    kinds: {
      candle_sconce: 0.1, candle_sconce_out: 0.25, stain: 0.2, crack: 0.15, blood_symbol: 0.02,
      crypt_niche: 0.6, crypt_niche_robbed: 0.2, iron_gate: 0.12, cobweb: 0.3,
    },
  },
  skinDecor: {
    abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.25, cobweb: 1.5 },
    robbed: { crack: 2, stain: 1.5, candle_sconce: 0.3, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.8 },
    desecrated: { blood_symbol: 12, candle_sconce: 3, candle_sconce_out: 0.5, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.4 },
  },
  weathered: { abandoned: 0.45, robbed: 0.55, desecrated: 0.55 },
  weatheredFloor: { abandoned: 0.25, robbed: 0.3, desecrated: 0.3 },
  doorTrim: { front: 'arch_trim' },
  // Little to loot: a mourner's crate or two, no metal.
  containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  floorplans: [
    { name: 'crypt', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { crypt: { x: 1, y: 1, w: 7, h: 5 } } },
    { name: 'crypt-deep', width: 8, height: 8, exitX: 3, piers: [], partitions: [],
      zones: { crypt: { x: 1, y: 1, w: 6, h: 6 } } },
  ],
};

// Church crypt (under the church, MULTI-LEVEL): a house kind reached only down the church's stairs
// (`churchInteriors.levels`). wh1 stone vault: the parish dead in tombs and sarcophagi, a side `ossuary`
// through a pier gap in the larger plan. Skins as the mausoleum's.
export const cryptInteriors = {
  seedSalt: 0xC4B7,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
  walls: { vault: { stone: 1 }, ossuary: { stone: 1 } },
  floorSet: 'crypt',
  furnitureSet: 'crypt',
  lore: [
    { decor: 'crypt_niche', zone: 'vault' },
    { decor: 'candle_sconce_out', zone: 'vault', skin: 'abandoned' },
    { decor: 'candle_sconce_out', zone: 'vault', skin: 'robbed' },
    { decor: 'candle_sconce', zone: 'vault', skin: 'desecrated' },
    { decor: 'iron_gate', zone: 'ossuary' },
    { decor: 'ossuary_wall', zone: 'ossuary' },
  ],
  decor: {
    chance: 0.6,
    kinds: {
      candle_sconce: 0.1, candle_sconce_out: 0.25, stain: 0.2, crack: 0.15, blood_symbol: 0.02,
      crypt_niche: 0.6, crypt_niche_robbed: 0.2, iron_gate: 0.06, cobweb: 0.3, ossuary_wall: 0.04, ossuary_wall_collapsed: 0.02,
    },
    zones: { ossuary: { chance: 0.8, kinds: { crypt_niche: 0.3, crypt_niche_robbed: 0.3, ossuary_wall: 1, ossuary_wall_collapsed: 1 } } },
  },
  skinDecor: {
    abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.25, cobweb: 1.5, ossuary_wall_collapsed: 0.3 },
    robbed: { crack: 2, stain: 1.5, candle_sconce: 0.3, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.8 },
    desecrated: { blood_symbol: 12, candle_sconce: 3, candle_sconce_out: 0.5, crypt_niche: 0.3, crypt_niche_robbed: 4, cobweb: 0.4 },
  },
  weathered: { abandoned: 0.5, robbed: 0.55, desecrated: 0.6 },
  weatheredFloor: { abandoned: 0.3, robbed: 0.3, desecrated: 0.35 },
  doorTrim: { front: 'arch_trim' },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.2, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // The stairs come down in the north wall (`exitX`).
  floorplans: [
    { name: 'crypt-hall', width: 11, height: 8, exitX: 5, piers: [], partitions: [],
      zones: { vault: { x: 1, y: 1, w: 9, h: 6 } } },
    { name: 'crypt-vault', width: 13, height: 8, exitX: 4, piers: [{ x: 8, gap: [3, 4] }], partitions: [],
      zones: { vault: { x: 1, y: 1, w: 7, h: 6 }, ossuary: { x: 9, y: 1, w: 3, h: 6 } } },
  ],
};

// Catacomb (under the mausoleum, MULTI-LEVEL): a house kind reached only down the mausoleum's stairs
// (`mausoleumInteriors.levels`). A long thin wh1 E-W stone `gallery`: burial niches along the north run,
// bone shelves (loculi) along the south wall; the `catacomb-chamber` plan ends in a small ossuary
// `chamber` through a pier gap — the key / lore spot.
export const catacombInteriors = {
  seedSalt: 0xCA7A,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, robbed: 0.35, desecrated: 0.2 },
  walls: { gallery: { stone: 1 }, chamber: { stone: 1 } },
  floorSet: 'catacomb',
  furnitureSet: 'catacomb',
  lore: [
    { decor: 'crypt_niche', zone: 'gallery' },
    { decor: 'crypt_niche', zone: 'chamber' },
    { decor: 'ossuary_wall', zone: 'chamber' },
    { decor: 'candle_sconce', zone: 'chamber', skin: 'desecrated' },
  ],
  decor: {
    chance: 0.85,
    kinds: {
      crypt_niche: 0.7, crypt_niche_robbed: 0.3, cobweb: 0.2, candle_sconce_out: 0.1, candle_sconce: 0.03,
      stain: 0.12, crack: 0.12, iron_gate: 0.04, blood_symbol: 0.01, ossuary_wall: 0.35, ossuary_wall_collapsed: 0.08,
    },
    zones: { chamber: { chance: 0.6, kinds: { iron_gate: 3, candle_sconce_out: 2, ossuary_wall: 2 } } },
  },
  skinDecor: {
    abandoned: { blood_symbol: 0, crypt_niche_robbed: 0.3, cobweb: 1.6 },
    robbed: { crypt_niche: 0.35, crypt_niche_robbed: 4, crack: 2, cobweb: 0.8, candle_sconce: 0, ossuary_wall_collapsed: 4 },
    desecrated: { blood_symbol: 14, crypt_niche: 0.35, crypt_niche_robbed: 4, candle_sconce: 4, cobweb: 0.4 },
  },
  weathered: { abandoned: 0.6, robbed: 0.65, desecrated: 0.65 },
  weatheredFloor: { abandoned: 0.35, robbed: 0.4, desecrated: 0.4 },
  doorTrim: { front: 'arch_trim' },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.1, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // The stairs come down at the gallery's west end (`exitX`, mirrored half the time).
  floorplans: [
    { name: 'catacomb', width: 18, height: 5, exitX: 2, piers: [], partitions: [],
      zones: { gallery: { x: 1, y: 1, w: 16, h: 3 } } },
    { name: 'catacomb-long', width: 21, height: 5, exitX: 2, piers: [], partitions: [],
      zones: { gallery: { x: 1, y: 1, w: 19, h: 3 } } },
    { name: 'catacomb-chamber', width: 22, height: 6, exitX: 2, piers: [{ x: 15, gap: [3, 3] }], partitions: [],
      zones: { gallery: { x: 1, y: 1, w: 14, h: 4 }, chamber: { x: 16, y: 1, w: 5, h: 4 } } },
  ],
};
