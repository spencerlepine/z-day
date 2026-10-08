// Building interiors — Hollis Old City (`.dev/features/ABANDONED-CITY-DESIGN.md`): the house kinds behind the
// `buildings-city-grocery` / `buildings-city-blocks` doors (`CONFIG.buildings.sheets[*].interiorKinds`), none rolled by a
// chunk. No new wall or floor material: drywall-commercial / clinical over vinyl and freezer floor on the sales floor,
// corrugated / cinderblock over concrete in the storeroom. The walk-ups, the shelled block and the corner shop reuse the
// `house`, `ruin` and `storefront` kinds; the office stub is the storefront's office on its own (`city-office`).

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';
import { storefrontInteriors } from './commercial.mjs';

const STORE = { 'drywall-commercial': 1 };

// Hollis Food King: the checkout lanes along the front by the doors, the produce bins down one side wall, two rows of
// aisle gondolas, the deli counter and the bakery racks against the storeroom wall, the freezers down the other side;
// the back storeroom (pallet racks, the baler, U-boat carts, crates of stock) through the partition's doorway — the
// manager's crew's note pinned up inside it, the Guard's evacuation notice by the front doors.
export const citySupermarketInteriors = {
  seedSalt: 0xC17A,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.35, looted: 0.65 },
  walls: {
    front: STORE, produce: STORE, aisles: STORE, deli: { 'drywall-commercial': 0.6, clinical: 0.4 },
    freezer: { 'drywall-commercial': 0.5, clinical: 0.5 }, storeroom: { corrugated: 0.7, cinderblock: 0.3 },
  },
  floorSet: 'city-supermarket',
  furnitureSet: 'city-supermarket',
  lore: [
    { decor: 'evacuation_notice', zone: 'front', skin: 'abandoned' },
    { decor: 'evacuation_notice_torn', zone: 'front', skin: 'looted' },
    { decor: 'scrawled_notes', zone: 'storeroom', wall: 'partition' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      window_storefront: 0.45, window_storefront_boarded: 0.25, poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.03,
      lotto_sign: 0.04, ice_cold_sign: 0.06, wall_clock: 0.03, vent: 0.06, extinguisher: 0.03,
    },
    zones: {
      front: { chance: 0.6 },
      storeroom: {
        chance: 0.2,
        kinds: { window_storefront: 0, window_storefront_boarded: 0, lotto_sign: 0, ice_cold_sign: 0, wall_clock: 0, poster: 1, stain: 3, crack: 3 },
      },
    },
    runs: [{ kinds: ['window_storefront', 'window_storefront_boarded'], extend: 0.8 }],
  },
  skinDecor: {
    abandoned: {},
    looted: { window_storefront: 0.4, window_storefront_boarded: 4, stain: 3, crack: 3, blood_symbol: 1.5 },
  },
  weathered: { abandoned: 0.25, looted: 0.4 },
  weatheredFloor: { abandoned: 0.12, looted: 0.25 },
  doorTrim: { front: 'door_trim', partition: 'employees_only' },
  // Stock, not junk: cartons and steel boxes, the Guard's supply crates; the storeroom holds most of it.
  containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.4, [ContainerType.METAL_BOX]: 0.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.4,
      [ContainerType.WOODEN_CRATE]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  containerZones: { storeroom: 5, produce: 0.4, freezer: 0.4, front: 0.2, aisles: 0.2, deli: 0.4 },
  // The storeroom across the back, through the doorway at the partition's east end (under the freezers). Each zone that
  // stands against the partition takes the row above it; the storeroom's rect starts on the partition row.
  floorplans: [
    {
      name: 'supermarket', width: 28, height: 20, exitX: 13,
      piers: [],
      partitions: [{ row: 14, from: 'west', to: 21 }],
      zones: {
        front: { x: 1, y: 1, w: 26, h: 4 },
        produce: { x: 1, y: 5, w: 5, h: 9 }, aisles: { x: 6, y: 5, w: 15, h: 6 }, deli: { x: 6, y: 11, w: 15, h: 3 },
        freezer: { x: 21, y: 5, w: 6, h: 9 },
        storeroom: { x: 1, y: 14, w: 26, h: 5 },
      },
    },
    {
      name: 'supermarket-wide', width: 31, height: 20, exitX: 15,
      piers: [],
      partitions: [{ row: 14, from: 'west', to: 24 }],
      zones: {
        front: { x: 1, y: 1, w: 29, h: 4 },
        produce: { x: 1, y: 5, w: 5, h: 9 }, aisles: { x: 6, y: 5, w: 18, h: 6 }, deli: { x: 6, y: 11, w: 18, h: 3 },
        freezer: { x: 24, y: 5, w: 6, h: 9 },
        storeroom: { x: 1, y: 14, w: 29, h: 5 },
      },
    },
  ],
};

// The office tower stub: the storefront's office skin on its own (reception, bullpen desks, cubicles, filing; the records
// room behind) — the same floor and furniture sets.
export const cityOfficeInteriors = {
  ...storefrontInteriors,
  seedSalt: 0xC17B,
  rooms: [],
  skins: { office: 1 },
  weathered: { office: 0.3 },
  weatheredFloor: { office: 0.15 },
};
