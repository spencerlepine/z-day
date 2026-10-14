// `CONFIG.floorSets` — Hollis Old City's supermarket (`CONFIG.citySupermarketInteriors`). No new floor material.

export const CITY_FLOORS = {
  // Hollis Food King: commercial vinyl on the sales floor with a mat inside the doors, frosted freezer plate down the
  // freezer side, bare concrete in the storeroom. Receipts, wrappers, spilt stock and boot prints out front; cardboard,
  // shrink wrap and pallet boards in back; broken glass and blood once it's been looted.
  'city-supermarket': {
    seedSalt: 0xC1F1,
    zones: {
      front: { 'vinyl-checker': 0.6, 'vinyl-plain': 0.4 },
      produce: { 'vinyl-checker': 0.6, 'vinyl-plain': 0.4 },
      aisles: { 'vinyl-checker': 0.6, 'vinyl-plain': 0.4 },
      deli: { 'vinyl-plain': 0.7, 'kitchen-tile-greasy': 0.3 },
      freezer: { 'freezer-floor': 0.85, 'vinyl-plain': 0.15 },
      storeroom: { 'concrete-floor': 1 },
    },
    fallback: 'vinyl-plain',
    variants: { default: [0.42, 0.2, 0.15, 0.11, 0.12], looted: [0.3, 0.17, 0.17, 0.14, 0.22] },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.85, looted: 0.7 },
      kinds: { default: { doormat_worn: 0.5, doormat_red: 0.3, doormat: 0.2 } },
    },
    // The black rubber mat along the row in front of each checkout lane (`paintFrontingMats`).
    fronting: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.7 },
      kind: 'counter_mat',
      wornKind: 'counter_mat_worn',
      worn: { default: 0.3, looted: 0.6 },
      objects: { 'grocery-props': ['deli-counter-horizontal', 'deli-counter-smashed-horizontal'] },
    },
    decals: [
      {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.08, looted: 0.15 },
        kinds: {
          default: { receipts: 3, wrappers: 2.5, scuff_marks: 2, boot_prints: 2, grime: 2, water_stain: 1.5, flyers: 1, cardboard: 0.8, grit: 0.8 },
          looted: { wrappers: 3, receipts: 2.5, bottle_glass: 2.5, boot_prints: 2.5, cardboard: 2, grime: 2, liquor_spill: 1, scuff_marks: 1.5, grit: 1.5, shell_casings: 0.4 },
        },
        byZone: {
          freezer: { water_stain: 4, grime: 1.5, receipts: 0.4, flyers: 0 },
          storeroom: { cardboard: 6, grit: 4, wrappers: 2, water_stain: 2, scuff_marks: 0.4, receipts: 0.3, flyers: 0, bottle_glass: 0.5 },
        },
      },
      {
        sheet: 'warehouse-floor-decals',
        chance: { default: 0.07, looted: 0.1 },
        kinds: {
          default: { pallet_shadow: 3, forklift_tracks: 2, shrink_wrap: 2, pallet_boards: 1 },
          looted: { pallet_shadow: 2, forklift_tracks: 1.5, shrink_wrap: 3, pallet_boards: 2.5 },
        },
        byZone: {
          front: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0, pallet_boards: 0 },
          produce: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0, pallet_boards: 0 },
          aisles: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0, pallet_boards: 0 },
          deli: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0, pallet_boards: 0 },
          freezer: { pallet_shadow: 0, forklift_tracks: 0, shrink_wrap: 0, pallet_boards: 0 },
        },
      },
      {
        sheet: 'floor-stains',
        chance: { default: 0.02, looted: 0.05 },
        kinds: { default: { blood: 1, grime: 2, glass: 1 }, looted: { blood: 2, grime: 2, glass: 2.5 } },
      },
    ],
  },
};
