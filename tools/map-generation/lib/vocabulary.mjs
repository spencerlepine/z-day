// Map ids, world regions and the enums `CONFIG` is written in (footing, object roles, flora,
// borders, sides and facings).


// ─────────────────────────────────────────────────────────────────────────────
// MAP IDS
// ─────────────────────────────────────────────────────────────────────────────
/**
 * A map id states its place in the world tree, so a plain listing of `src/assets/maps/`
 * sorts into that tree instead of scattering every interior away from its chunk:
 *
 *   001_overworld          chunk 1
 *   001-001_room           first interior off chunk 1
 *   001-002_room           second interior off chunk 1
 *   001-002-001_room       the back room behind that one
 *   002_overworld          chunk 2
 *
 * Every segment is a 1-based, zero-padded 3-digit index, and a child's id is its parent's
 * number path plus one more segment. That is what lets `childMapId` treat a chunk and a
 * nested room identically — the depth is carried entirely by the id, not by the caller.
 */
const mapSegment = (index) => String(index + 1).padStart(3, '0');
export const overworldMapId = (index) => `${mapSegment(index)}_overworld`;
/** The dashed number path of a map id, i.e. everything before the `_<kind>` suffix. */
const mapNumber = (mapId) => mapId.split('_')[0];
export const childMapId = (parentId, childIndex) => `${mapNumber(parentId)}-${mapSegment(childIndex)}_room`;
/** Matches every file this generator owns — and therefore deletes before regenerating. */
export const GENERATED_MAP_PATTERN = /^\d{3}(-\d{3})*_(overworld|room)\.json$/;

// ─────────────────────────────────────────────────────────────────────────────
// World regions — the groups chunks are laid out in on the world map (`CONFIG.world`).
// Placeholder names: no world design exists yet, they only show the range of sizes.
// ─────────────────────────────────────────────────────────────────────────────
export const Region = {
  FOREST: 'forest',
  DOWNTOWN: 'downtown',
  SWAMP: 'swamp',
};

// ─────────────────────────────────────────────────────────────────────────────
// Area types — what a chunk IS, as content: each room's `area`, read through its profile in
// `CONFIG.areaTypes` (border, ground, objects, structures, containers). The region says where a chunk
// sits and which species grow there; the area type says what is in it. No code switches on one — a
// pass reads the profile's numbers, so a new type is a new profile.
// ─────────────────────────────────────────────────────────────────────────────
export const AreaType = {
  /** Mostly bare forest floor, with dense uncrossable groves of clusters (`objects.groves`). */
  FOREST: 'forest',
  /** Open grass with scattered trees, bushes, dead trees and rocks; a farm pen or two. */
  FIELD: 'field',
  /** Buildings of one to three storeys, walled compounds and pens, gravel paths, a few trees. */
  TOWN: 'town',
  /** A sand floor (`ground.desert` anchors a world desert on the chunk), gravel patches, structures on gravel. */
  DESERT: 'desert',
  /** A wide river across the chunk (`river`) that only one ford crosses. */
  RIVER: 'river',
  /** Dense forest with a narrow trail (`trail`) joining the openings through a small clearing. */
  FOREST_PATH: 'forest_path',
};

/**
 * What a chunk's playable area is floored with on `ground-underlay`, per area type
 * (`CONFIG.areaTypes[type].ground.floor`). Outside the ring the world biome always decides.
 */
export const InteriorFloor = {
  /** Whatever the world biome says — forest floor where a world forest blob covers the tile. */
  BIOME: 'biome',
  /** Grass throughout, even under a world forest blob (a field or a town cut out of the woods). */
  GRASS: 'grass',
  /** Forest floor throughout (a desert's sand still wins). */
  FOREST_FLOOR: 'forest_floor',
};

// ─────────────────────────────────────────────────────────────────────────────
// Biome object vocabulary — what `CONFIG.biome.objects` is written in. See "Biome objects" below.
// ─────────────────────────────────────────────────────────────────────────────

/** What the ground under an object's footprint is — the one thing that decides what may stand there. */
export const Footing = {
  /** Plain grass, or a full tile of forest floor: no overlay piece at all, not even a dirt or water edge. */
  FULL_GRASS: 'full_grass',
  /** The dirt sheet's CENTER tile: dirt on every side, no ragged edge. */
  FULL_DIRT: 'full_dirt',
  /** Gravel, water, sand, any edge piece — nothing stands here. */
  NONE: 'none',
};

/**
 * The part an object plays in the biome. Each role is its own placement pass on its own grid
 * (`CONFIG.biome.objects.grids`), run in this order — earlier roles win a contested cell.
 */
export const ObjectRole = {
  /** A 2×2-footprint cluster of four trees: the bulk of a forest, tiled band behind band. */
  CLUSTER: 'cluster',
  /** A single live tree: a forest's edges and the gaps between clusters, sparse in the open. */
  TREE: 'tree',
  /** A dead tree or a stump — a standalone feature, never in a cluster. */
  DEAD: 'dead',
  /** Bushes, rocks and logs — open-ground scatter. */
  SCATTER: 'scatter',
};

/** The family an object belongs to: a tree species, or a kind of scatter. Region specs weight these. */
export const Flora = {
  FIR: 'fir',
  HEMLOCK: 'hemlock',
  OAK: 'oak',
  PRUNUS: 'prunus',
  STUMP: 'stump',
  BUSH: 'bush',
  ROCK: 'rock',
  LOG: 'log',
};

/** A tree's size class (the sheet names' `small|medium|large`). Fixed cells per class, every species. */
export const TreeSize = {
  SMALL: 'small',
  MEDIUM: 'medium',
  LARGE: 'large',
};

/**
 * What closes a chunk in — the edge of its playable area. Picked per chunk (`CONFIG.border`, a room's
 * own `border`); either way the player cannot leave except through a connection.
 */
export const BorderKind = {
  /** Bands of tree clusters packed on a sealing lattice (`placeForestBorder`); links are openings in it (`planOpenings`). */
  FOREST: 'forest',
  /** The one-tile `walls` autotile ring (`generateBaseAndPerimeter` → `resolveWallGids`), doors in its north arc. */
  WALL: 'wall',
};

/**
 * A side of a chunk's playable area — which way a forest opening runs out (`planOpenings`). `u` is
 * the outward axis: a cell's coordinate along it is `x` or `y`, negated for north and west, so
 * "further out" is always a larger `u`, and `lane` is the other coordinate.
 */
export const Side = {
  NORTH: 'north',
  EAST: 'east',
  SOUTH: 'south',
  WEST: 'west',
};

/**
 * A facing, spelled as `Direction` in src/entities/Direction.ts — what a door's `arrivalFacing` holds:
 * the way a player arriving through it faces, into the map and away from the door.
 */
export const Facing = {
  UP: 'up',
  DOWN: 'down',
  LEFT: 'left',
  RIGHT: 'right',
};

/** Per `Side`, the facing into the playable area from an opening on it. */
export const INWARD_FACING = {
  [Side.NORTH]: Facing.DOWN,
  [Side.SOUTH]: Facing.UP,
  [Side.EAST]: Facing.LEFT,
  [Side.WEST]: Facing.RIGHT,
};

/** Per `Side`: a cell's `{ lane, u }` from its (x, y), and back. See `Side`. */
export const SIDE_AXES = {
  [Side.NORTH]: { toCell: (lane, u) => ({ x: lane, y: -u }), toAxes: (x, y) => ({ lane: x, u: -y }) },
  [Side.SOUTH]: { toCell: (lane, u) => ({ x: lane, y: u }), toAxes: (x, y) => ({ lane: x, u: y }) },
  [Side.EAST]: { toCell: (lane, u) => ({ x: u, y: lane }), toAxes: (x, y) => ({ lane: y, u: x }) },
  [Side.WEST]: { toCell: (lane, u) => ({ x: -u, y: lane }), toAxes: (x, y) => ({ lane: y, u: -x }) },
};

// ─────────────────────────────────────────────────────────────────────────────
// Containers — what `CONFIG.containers` is written in. See `lib/containers.mjs`.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The lootable containers, spelled as `InteractableType` in src/entities/world/InteractableRegistry.ts
 * (whose defs hold the loot tables). Every one is solid: its frame's `solid` box covers all but 1 px a
 * side of its cell, so a container is a one-tile wall to a 12 px player.
 */
export const ContainerType = {
  WOODEN_CRATE: 'wooden_crate',
  WOODEN_BARREL: 'wooden_barrel',
  METAL_CRATE: 'metal_crate',
  METAL_BARREL: 'metal_barrel',
  METAL_BOX: 'metal_box',
};

/**
 * Where a container stands. Each site reads one kind of structure record and offers the cells against
 * its wall (`containerSites`); `CONFIG.containers.sites` says how many groups each structure gets, how
 * long a group runs along the wall, and which types. Placed in this order, so a structural site claims
 * its wall before the open-ground allowance looks for a spot.
 */
export const ContainerSite = {
  /** Inside a fenced pen (`placeFenceEnclosure`), against the fence, off its gap. */
  PEN: 'pen',
  /** Inside a walled compound's courtyard (`placeWallCompounds`), against the wall, off its gates. */
  COMPOUND: 'compound',
  /** Outside a building (`placeBuildings`), against its east or west wall. */
  BUILDING_SIDE: 'building_side',
  /** Outside a building, against its south wall, off the door's approach and apron. Never the north wall. */
  BUILDING_SOUTH: 'building_south',
  /** Inside an indoor room (`generateInteriorRoom`), against the perimeter, a pier or a partition. */
  INTERIOR_WALL: 'interior_wall',
  /** Open ground beside a forest opening's trail, inside the playable area. */
  TRAIL: 'trail',
  /** Open ground anywhere, with clear ground all round — the small allowance a chunk gets regardless. */
  OPEN: 'open',
};
