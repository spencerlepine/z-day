// Building interiors — Hollis Conservatory Gardens (`.dev/features/BOTANICAL-GARDEN-DESIGN.md`): the house kinds behind
// the `buildings-botanical` doors (`CONFIG.buildings.sheets[*].interiorKinds`), none rolled by a chunk. No new wall or
// floor material: `glass-greenhouse` walls over gravel-floor / stone-flag / packed-dirt in the glasshouses, stud-plywood
// over packed dirt and rustic plank in the potting shed. No mutant plants or lab (deferred).

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// The glasshouses' skins and wall decor, as the farm greenhouse's (`greenhouseInteriors`): misted and cracked panes,
// vines creeping in; `overgrown` the beds ran wild, `shattered` the panes are broken in.
const GLASS_SKINS = { abandoned: 0.35, overgrown: 0.4, shattered: 0.25 };
const GLASS_DECOR_KINDS = { pane_misted: 0.3, pane_cracked: 0.2, pane_shattered: 0.08, vine_creep: 0.15, hose_hanging: 0.04, root_tendrils: 0.03, stain: 0.06 };
const GLASS_SKIN_DECOR = {
  abandoned: { pane_misted: 2, stain: 1.5, pane_shattered: 0.5, vine_creep: 0.6 },
  overgrown: { vine_creep: 5, root_tendrils: 4, pane_misted: 2.5, pane_shattered: 0.6 },
  shattered: { pane_shattered: 8, pane_cracked: 3, pane_misted: 0.2, vine_creep: 0.8, hose_hanging: 0.5 },
};
const GLASS_WEATHERED = { abandoned: 0.3, overgrown: 0.4, shattered: 0.6 };
const GLASS_WEATHERED_FLOOR = { abandoned: 0.15, overgrown: 0.25, shattered: 0.3 };
// Gardeners' stores: wooden crates and cardboard, a barrel or two, no metal.
const GARDEN_CONTAINERS = {
  [ContainerSite.INTERIOR_WALL]: {
    [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.WOODEN_BARREL]: 0.4,
    [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
  },
};
const GLASS = { 'glass-greenhouse': 1 };

// The palm house (northDepth 1, a tall glass hall): the domed rotunda behind the door — the tropical bed and the lily
// pond under the dome, palm tubs and hanging baskets round them — between two wings of staging benches, the heating
// pipes and the coal boiler, through a glass pier's gap each side. The quarantine notice taped up inside the door.
export const botanicalPalmHouseInteriors = {
  seedSalt: 0xB07A,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: GLASS_SKINS,
  walls: { westWing: GLASS, rotunda: GLASS, eastWing: GLASS },
  floorSet: 'botanical-palm-house',
  furnitureSet: 'botanical-palm-house',
  lore: [
    { decor: 'quarantine_notice', zone: 'rotunda', skin: 'abandoned' },
    { decor: 'quarantine_notice', zone: 'rotunda', skin: 'overgrown' },
    { decor: 'quarantine_notice_torn', zone: 'rotunda', skin: 'shattered' },
    { decor: 'hose_hanging', zone: 'westWing' },
  ],
  decor: {
    chance: 0.55,
    kinds: GLASS_DECOR_KINDS,
    zones: { rotunda: { kinds: { hose_hanging: 0, vine_creep: 1.5 } }, westWing: { kinds: { hose_hanging: 2 } } },
  },
  skinDecor: GLASS_SKIN_DECOR,
  weathered: GLASS_WEATHERED,
  weatheredFloor: GLASS_WEATHERED_FLOOR,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: GARDEN_CONTAINERS,
  containerZones: { westWing: 1.5, eastWing: 1.5, rotunda: 0.3 },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The rotunda in the middle with the door.
  floorplans: [
    {
      name: 'palm-house', width: 25, height: 12, exitX: 12,
      piers: [{ x: 8, gap: [6, 7] }, { x: 16, gap: [6, 7] }], partitions: [],
      zones: { westWing: { x: 1, y: 2, w: 7, h: 9 }, rotunda: { x: 9, y: 2, w: 7, h: 9 }, eastWing: { x: 17, y: 2, w: 7, h: 9 } },
    },
    {
      name: 'palm-house-wide', width: 27, height: 12, exitX: 13,
      piers: [{ x: 8, gap: [6, 7] }, { x: 18, gap: [6, 7] }], partitions: [],
      zones: { westWing: { x: 1, y: 2, w: 7, h: 9 }, rotunda: { x: 9, y: 2, w: 9, h: 9 }, eastWing: { x: 19, y: 2, w: 7, h: 9 } },
    },
  ],
};

// The curvilinear range and the long greenhouse: one glass hall, the raised `beds` down one side wall, two aisles of
// staging benches in the middle (`staging`), the potting end down the other (benches, seed racks, compost, sacks).
export const botanicalGlasshouseInteriors = {
  seedSalt: 0xB07B,
  rooms: [],
  mirrorChance: 0.5,
  skins: GLASS_SKINS,
  walls: { beds: GLASS, staging: GLASS, potting: GLASS },
  floorSet: 'botanical-glasshouse',
  furnitureSet: 'botanical-glasshouse',
  lore: [
    { decor: 'hose_hanging', zone: 'potting', skin: 'abandoned' },
    { decor: 'hose_hanging', zone: 'potting', skin: 'overgrown' },
    { decor: 'pane_shattered', zone: 'beds', skin: 'shattered' },
  ],
  decor: {
    chance: 0.5,
    kinds: GLASS_DECOR_KINDS,
    zones: { beds: { kinds: { vine_creep: 1.5, hose_hanging: 0 } }, staging: { kinds: { hose_hanging: 0 } }, potting: { kinds: { hose_hanging: 2 } } },
  },
  skinDecor: GLASS_SKIN_DECOR,
  weathered: GLASS_WEATHERED,
  weatheredFloor: GLASS_WEATHERED_FLOOR,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
  containerTypes: GARDEN_CONTAINERS,
  containerZones: { potting: 2, beds: 0.5, staging: 0.5 },
  floorplans: [
    { name: 'range', width: 16, height: 9, exitX: 7, piers: [], partitions: [],
      zones: { beds: { x: 1, y: 1, w: 3, h: 7 }, staging: { x: 4, y: 1, w: 8, h: 7 }, potting: { x: 12, y: 1, w: 3, h: 7 } } },
    { name: 'range-long', width: 18, height: 9, exitX: 8, piers: [], partitions: [],
      zones: { beds: { x: 1, y: 1, w: 3, h: 7 }, staging: { x: 4, y: 1, w: 9, h: 7 }, potting: { x: 13, y: 1, w: 4, h: 7 } } },
  ],
};

// The potting shed: one plank room — the potting bench and the tool board, soil sacks, compost bins, seed trays, the
// wheelbarrow — and the head gardener's log about "the night shipment for the research wing" pinned up by the door.
export const botanicalPottingShedInteriors = {
  seedSalt: 0xB07C,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  walls: { shed: { 'stud-plywood': 0.7, 'weathered-plank': 0.3 } },
  floorSet: 'botanical-potting-shed',
  furnitureSet: 'botanical-potting-shed',
  lore: [{ decor: 'scrawled_notes', zone: 'shed' }, { decor: 'calendar', zone: 'shed', skin: 'abandoned' }],
  decor: {
    chance: 0.45,
    kinds: { window_boarded: 0.12, window_dark: 0.15, pegboard: 0.12, pegboard_empty: 0.05, hose_hanging: 0.1, stain: 0.15, crack: 0.08, cobweb: 0.08 },
  },
  skinDecor: { abandoned: {}, ransacked: { pegboard: 0.3, pegboard_empty: 5, stain: 2, crack: 2, window_boarded: 2, blood_symbol: 2 } },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1, [ContainerType.TOOLBOX]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
      [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    { name: 'shed', width: 9, height: 7, exitX: 4, piers: [], partitions: [], zones: { shed: { x: 1, y: 1, w: 7, h: 5 } } },
    { name: 'shed-long', width: 10, height: 7, exitX: 4, piers: [], partitions: [], zones: { shed: { x: 1, y: 1, w: 8, h: 5 } } },
  ],
};
