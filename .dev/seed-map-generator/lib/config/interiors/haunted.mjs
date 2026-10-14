// Building interiors — the haunted gothic church's side rooms, off its L0 halls (`CONFIG.networks['haunted-church'].rooms`).

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';
import { CHURCH_AMBIENCE } from '../haunted.mjs';

// The Vesper rooms: house kinds sharing this block (`kindFloorplans`), each behind a door in an L0 hall's north wall.
// Peeling violet damask over an ebony wainscot (`haunted-wallpaper`), every wall 2-high. The portrait gallery (the
// Vesper ancestors), the library, the parlour, the dining hall (the rotten last supper) and Father Crane's vestry —
// its trapdoor a second way down into the crypt (`levels`, `shared`).
export const hauntedRoomInteriors = {
  seedSalt: 0xC4D5,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { haunted: 1 },
  walls: {
    gallery: { 'haunted-wallpaper': 1 }, library: { 'haunted-wallpaper': 1 }, parlour: { 'haunted-wallpaper': 1 },
    dining: { 'haunted-wallpaper': 1 }, vestry: { 'gothic-stone': 1 },
  },
  floorSet: 'haunted-house',
  ambience: CHURCH_AMBIENCE,
  furnitureSet: 'haunted-house',
  decor: {
    chance: 0.45,
    kinds: {
      portrait_haunted: 0.35, portrait_haunted_slashed: 0.15, mirror_cracked: 0.1, wallpaper_torn: 0.2, candle_sconce: 0.2,
      candle_sconce_out: 0.1, wax_drip_wall: 0.08, cobweb: 0.1, bat_roost: 0.05, stain: 0.05, crack: 0.05,
    },
    zones: { vestry: { kinds: { wick_sigil: 1, inverted_cross: 0.6, portrait_haunted: 0.2, wallpaper_torn: 0, mirror_cracked: 0 } } },
  },
  skinDecor: { haunted: {} },
  weathered: { haunted: 0.35 },
  weatheredFloor: { haunted: 0.2 },
  doorTrim: { front: 'arch_trim' },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CHEST]: 1, [ContainerType.WOODEN_TALL_CABINET]: 0.6, [ContainerType.WOODEN_CRATE]: 0.3,
      [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2; the door on `exitX`.
  floorplans: [],
  kindFloorplans: {
    'haunted-gallery': [
      { name: 'gallery-long', width: 19, height: 8, exitX: 3, piers: [], partitions: [], zones: { gallery: { x: 1, y: 2, w: 17, h: 5 } },
        lore: [{ decor: 'portrait_haunted', x: 7 }, { decor: 'portrait_haunted', x: 10 }, { decor: 'portrait_haunted_slashed', x: 13 }] },
    ],
    'haunted-library': [
      { name: 'library', width: 13, height: 11, exitX: 6, piers: [], partitions: [], zones: { library: { x: 1, y: 2, w: 11, h: 8 } } },
    ],
    'haunted-parlour': [
      { name: 'parlour', width: 11, height: 10, exitX: 5, piers: [], partitions: [], zones: { parlour: { x: 1, y: 2, w: 9, h: 7 } },
        lore: [{ decor: 'mirror_cracked', x: 2 }] },
    ],
    'haunted-dining': [
      { name: 'dining-hall', width: 15, height: 10, exitX: 7, piers: [], partitions: [], zones: { dining: { x: 1, y: 2, w: 13, h: 7 } } },
    ],
  },
};

// Father Crane's vestry: the rooms' block with its own plan and a trapdoor down into the crypt (`shared`, landing on
// one of the crypt's `joins` slots), so the church has a second way down.
export const hauntedVestryInteriors = {
  ...hauntedRoomInteriors,
  seedSalt: 0xC4D6,
  levels: [{ link: 'trapdoor', network: 'haunted-crypt', shared: 'haunted-crypt', zone: 'vestry', name: 'Crypt' }],
  kindFloorplans: {},
  floorplans: [
    { name: 'vestry', width: 9, height: 9, exitX: 4, piers: [], partitions: [], zones: { vestry: { x: 1, y: 2, w: 7, h: 6 } },
      lore: [{ decor: 'wick_sigil', x: 2 }] },
  ],
};
