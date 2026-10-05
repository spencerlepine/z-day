// `CONFIG.containers` — lootable containers.

import { ContainerSite, ContainerType } from '../vocabulary.mjs';

// Containers (crates, barrels, boxes) — placed where something would have put them: against the
// walls of the structures a chunk or a room actually has, never scattered at random. See
// `lib/containers.mjs`. So the count FOLLOWS the structures: a chunk with none gets only the `TRAIL`
// and `OPEN` allowance.
//
// Per `ContainerSite`: `chance` a structure gets any at all; `groups` per structure (a trail is one
// for `TRAIL`; the chunk is one for `OPEN`); `groupSize`, containers in a row along the wall; `lane`, tiles of walkable
// ground that must stay open straight out from the wall past a container (0 for the open sites,
// which need clear ground all round instead); `types`, weights per `ContainerType`. Metal ones need
// the crowbar the player starts with, and carry the guns (`metal_box` a Glock, `metal_crate` a
// shotgun) — so the metal share is highest where the yard is industrial, and lowest by a farm pen.
export const containers = {
  // Its own seeded stream, per chunk and per room, so retuning containers re-rolls nothing else.
  seedSalt: 0xc0a7e5,
  // A door's approach: `halfWidth` columns either side of it, `depth` rows below it (a building door's
  // apron is 3x2 below it). An opening's trigger and arrival, a compound's gate, a pen's gap and a
  // room's pier gaps keep `clearance` tiles (Chebyshev) of container-free ground round them.
  doorApproach: { halfWidth: 2, depth: 3 },
  clearance: 2,
  // Free tiles kept between two groups, any direction, so two groups never read as one long row.
  groupSpacing: 2,
  // Tiles from a trail cell a `TRAIL` container may stand.
  trailReach: 3,
  // Types that stand only against a wall to their NORTH, in an indoor room: 1x2 pieces whose top half
  // is drawn over the wall face (the tall cabinets; later a bookshelf). A cell against any other
  // wall, and every overworld site, rolls the site's weights without them.
  northWallTypes: [ContainerType.WOODEN_TALL_CABINET, ContainerType.METAL_TALL_CABINET],
  sites: {
    [ContainerSite.PEN]: {
      chance: 0.9, groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, lane: 1,
      types: { [ContainerType.WOODEN_CRATE]: 0.35, [ContainerType.WOODEN_BARREL]: 0.35, [ContainerType.METAL_BOX]: 0.15, [ContainerType.METAL_CRATE]: 0.15 },
    },
    [ContainerSite.COMPOUND]: {
      chance: 1, groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 3 }, lane: 2,
      types: { [ContainerType.METAL_CRATE]: 0.25, [ContainerType.WOODEN_CRATE]: 0.25, [ContainerType.METAL_BARREL]: 0.2, [ContainerType.WOODEN_BARREL]: 0.15, [ContainerType.METAL_BOX]: 0.15, [ContainerType.TOOLBOX]: 0.1 },
    },
    [ContainerSite.BUILDING_SIDE]: {
      chance: 0.7, groups: { min: 1, max: 2 }, groupSize: { min: 1, max: 2 }, lane: 2,
      types: { [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.METAL_BARREL]: 0.25, [ContainerType.WOODEN_CRATE]: 0.35, [ContainerType.TOOLBOX]: 0.08, [ContainerType.CARDBOARD_BOX_PILE]: 0.1 },
    },
    [ContainerSite.BUILDING_SOUTH]: {
      chance: 0.5, groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, lane: 2,
      types: { [ContainerType.WOODEN_CRATE]: 0.4, [ContainerType.WOODEN_BARREL]: 0.35, [ContainerType.METAL_BOX]: 0.25, [ContainerType.CARDBOARD_BOX_PILE]: 0.15 },
    },
    [ContainerSite.INTERIOR_WALL]: {
      chance: 1, groups: { min: 2, max: 4 }, groupSize: { min: 1, max: 2 }, lane: 2,
      types: { [ContainerType.WOODEN_CRATE]: 0.3, [ContainerType.METAL_BOX]: 0.25, [ContainerType.WOODEN_BARREL]: 0.2, [ContainerType.METAL_CRATE]: 0.15, [ContainerType.METAL_BARREL]: 0.1, [ContainerType.TOOLBOX]: 0.12, [ContainerType.CARDBOARD_BOX_PILE]: 0.18,
        [ContainerType.WOODEN_TALL_CABINET]: 0.12, [ContainerType.METAL_TALL_CABINET]: 0.08 },
    },
    [ContainerSite.TRAIL]: {
      chance: 0.6, groups: { min: 1, max: 1 }, groupSize: { min: 1, max: 2 }, lane: 0,
      types: { [ContainerType.WOODEN_CRATE]: 0.5, [ContainerType.WOODEN_BARREL]: 0.5 },
    },
    [ContainerSite.OPEN]: {
      chance: 1, groups: { min: 1, max: 3 }, groupSize: { min: 1, max: 1 }, lane: 0,
      types: { [ContainerType.WOODEN_CRATE]: 0.4, [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.METAL_BARREL]: 0.2 },
    },
  },
};
