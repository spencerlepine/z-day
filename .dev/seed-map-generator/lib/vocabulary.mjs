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
  /** Residential South's planted border and trees round a near-empty yard: gravel paths, no compounds, pens or signs. */
  GRAVEYARD: 'graveyard',
  /** A mine's surface plant in the hills: bare dirt, gravel and rock, many cliffed plateaus, the mine buildings, a railway. */
  MINES: 'mines',
  /** An airport and military airfield: flat grass verges, an asphalt runway and apron (`rooms[].runway`), hangars and the terminal. */
  AIRFIELD: 'airfield',
  /** A municipal botanical garden: lawns, gravel walks, an iron-fenced glasshouse garden (`CONFIG.districts`), hedges. */
  BOTANICAL: 'botanical',
  /** The dead city past downtown: cracked paved streets and sidewalks, tall blocks along an avenue (`CONFIG.districts`), the supermarket. */
  CITY: 'city',
  /** A radio station on high ground: rocky hilltop grass, cliffed outcrops, a fenced transmitter compound (`CONFIG.districts`), tall towers. */
  BROADCAST: 'broadcast',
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
  /**
   * Open water (any water gid, edge pieces and skins included). Only `ObjectRole.FLOATING` objects
   * and afloat props (a `CONFIG.props` family whose sole footing it is) stand here; it is also told apart from `NONE` so `ObjectRole.SHORE` flora can find the water
   * beside its foot.
   */
  WATER: 'water',
  /**
   * The full CENTER tile of a hard, man-made floor (`PAVED_MATERIALS`: gravel, sidewalk, dirt road,
   * concrete, metal grate). No biome kind takes it — it is what `CONFIG.props` stand on.
   */
  PAVED: 'paved',
  /** Sand, any non-water edge piece — nothing stands here. */
  NONE: 'none',
};

/**
 * The part an object plays in the biome. Each role is its own placement pass on its own grid
 * (`CONFIG.biome.objects.grids`), run in this order — earlier roles win a contested cell.
 */
export const ObjectRole = {
  /** A 2×2-footprint cluster of four trees, or a trio (three, one front slot open — the same box): the bulk of a forest, tiled band behind band. */
  CLUSTER: 'cluster',
  /** A single live tree or a pair of them on one footprint row: a forest's edges and the gaps between clusters, sparse in the open. */
  TREE: 'tree',
  /** A dead tree or a stump — a standalone feature, never in a cluster. */
  DEAD: 'dead',
  /** Bushes, rocks and logs — open-ground scatter. */
  SCATTER: 'scatter',
  /**
   * Water-edge flora — cattails, reeds: walk-through like `GROUND_COVER` (on `ground-decor`, no
   * collider), and only where a footprint cell has open water (`Footing.WATER`) among its eight
   * neighbours. Its own grid and chance, so a shore's reed bed is tuned apart from the grass, and
   * before `GROUND_COVER` so the reeds win the bank.
   */
  SHORE: 'shore',
  /**
   * Floating flora — lily pads: walk-through like `GROUND_COVER` (on `ground-decor`, no collider),
   * but ON the water instead of off it — a kind of this role must take only `Footing.WATER`, and
   * every cell needs water on all eight sides, so it floats in open water, never on a ragged edge
   * piece. The water under it stays solid; the pad is paint.
   */
  FLOATING: 'floating',
  /**
   * Walk-through filler — tall grass, ferns: objects with no collider at all. They go on
   * `ground-decor` (under every entity) instead of `objects`, so they block nothing and need no
   * walkable ring. Last, so they only fill the ground every other role left.
   */
  GROUND_COVER: 'ground_cover',
};

/** The family an object belongs to: a tree species, or a kind of scatter. Region specs weight these. */
export const Flora = {
  FIR: 'fir',
  HEMLOCK: 'hemlock',
  OAK: 'oak',
  PRUNUS: 'prunus',
  STUMP: 'stump',
  /** A dead swamp tree hung with grey-green moss (dark or bleached trunk) — the swamp's own dead tree. */
  SWAMP_TREE: 'swamp-tree',
  BUSH: 'bush',
  /** A dead, brown bush — leafless twigs; decay in the swamp and the town edges. */
  DEAD_BUSH: 'dead-bush',
  /** A thorny bramble tangle. */
  BRAMBLE: 'bramble',
  ROCK: 'rock',
  /** A rock capped with olive forest moss — the woods. */
  MOSSY_ROCK: 'mossy-rock',
  /** A dark rock under wet grey-green moss — the swamp. */
  SWAMP_ROCK: 'swamp-rock',
  LOG: 'log',
  /** Green tall grass and fern clumps — forest floor filler (`ObjectRole.GROUND_COVER`). */
  TALL_GRASS: 'tall-grass',
  FERN: 'fern',
  /** Faded straw-brown tall grass — the town edges and the swamp. */
  DRY_GRASS: 'dry-grass',
  /** A 1×1 cluster of brown or buff mushrooms — forest-floor clutter (`ObjectRole.GROUND_COVER`). */
  MUSHROOM: 'mushroom',
  /** The sickly dull-yellow swamp mushroom cluster. */
  SWAMP_MUSHROOM: 'swamp-mushroom',
  /** A rain puddle, single (small / medium / large) or a small + medium pair — walk-through ground clutter (`ObjectRole.GROUND_COVER`). */
  PUDDLE: 'puddle',
  /** A black oil spill, same shapes as the rain puddles — walk-through ground clutter (`ObjectRole.GROUND_COVER`). */
  OIL_PUDDLE: 'oil-puddle',
  /** Cattails and reeds — `ObjectRole.SHORE` flora on the land cells beside a lake, river or swamp water. */
  CATTAIL: 'cattail',
  REED: 'reed',
  /** Dead, straw-brown cattails and reeds — the swamp's and the town's water edges. */
  DRY_REED: 'dry-reed',
  /** Lily pads, single and clustered, some in bloom — `ObjectRole.FLOATING` flora on open water. */
  LILY_PAD: 'lily-pad',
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
  AMMO_CRATE_STACK: 'ammo_crate_stack',
  SUPPLY_CRATE_STACK: 'supply_crate_stack',
  TOOLBOX: 'toolbox',
  FIRST_AID_KIT: 'first_aid_kit',
  CARDBOARD_BOX_PILE: 'cardboard_box_pile',
  WOODEN_CHEST: 'wooden_chest',
  /** 1x2, standing only against a wall to its north (`CONFIG.containers.northWallTypes`). */
  WOODEN_TALL_CABINET: 'wooden_tall_cabinet',
  METAL_TALL_CABINET: 'metal_tall_cabinet',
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

/**
 * Where a man-made prop (`CONFIG.props`) is put — each one an existing structure record or ground
 * fact, turned into candidate cells with a `normal` pointing away from what the prop stands against.
 * A wall anchor puts the prop's footprint FLUSH against that wall (every footprint cell on the wall
 * side touches it); an open anchor wants clear ground all round. See `lib/props.mjs`.
 */
export const PropAnchor = {
  /** Outside a building (`placeBuildings`), against its east or west wall, from its second row down. */
  BUILDING_SIDE: 'building_side',
  /** Outside a building, against its south wall, off the door's approach. Never the north wall. */
  BUILDING_SOUTH: 'building_south',
  /** Inside a walled compound's courtyard (`placeWallCompounds`), against the wall, off its gates. */
  COMPOUND: 'compound',
  /** Beside a painted path or a forest trail, never on it, with clear ground all round. */
  PATH: 'path',
  /** Open ground anywhere inside the ring, with clear ground all round. */
  OPEN: 'open',
  /**
   * Beside a prop one of the family's `kin` families (listed earlier) placed in this chunk, one free
   * tile between — a tire pile by the loose tires. Only `kin` groups may stand nearer than `spacing`.
   */
  KIN: 'kin',
  /**
   * Beside a painted path in the strip just south of a building (its width plus a tile each side,
   * up to `PROP_FRONT_DEPTH` rows below its south wall) — a mailbox at the end of a house's walk.
   */
  BUILDING_PATH: 'building_path',
  /** Open ground anywhere in that same strip south of a building, with clear ground all round. */
  BUILDING_FRONT: 'building_front',
  /**
   * The shore, open water standing in for the wall: a dry family's footprint flush against water (a
   * beached boat), or an afloat family's (`footings: [Footing.WATER]`) flush against reached dry land.
   */
  WATER_EDGE: 'water_edge',
  /**
   * A fenced front yard: a run of the family's `yard.style` pieces (`FencePiece`) from beside a
   * building's south-west corner, south, east along a row past its door approach and back north to
   * its south-east corner, with a walkable gate in line with the door. A family with this anchor
   * takes a `yard` block and no other anchor. See `placeChunkProps`.
   */
  YARD: 'yard',
};

/**
 * The pieces of a tiling fence style, by object-name suffix: `<style>-<piece>` (`picket-fence-
 * corner-east-north`). Every piece is 1x1 and shares one origin, so they join into runs; a corner is
 * named for the two arms it has. The `BROKEN_*` gaps have no collider — walk-through props, drawn on
 * `ground-decor`.
 */
export const FencePiece = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
  CORNER_EAST_SOUTH: 'corner-east-south',
  CORNER_WEST_SOUTH: 'corner-west-south',
  CORNER_EAST_NORTH: 'corner-east-north',
  CORNER_WEST_NORTH: 'corner-west-north',
  BROKEN_HORIZONTAL: 'broken-horizontal',
  BROKEN_VERTICAL: 'broken-vertical',
};

/**
 * The pieces of a tiling wall style that joins by its neighbours, by object-name suffix:
 * `<style>-<piece>` (`sandbag-wall-corner-ne`). Every piece is 1x1 and shares one origin; which one a
 * cell of a run gets follows from the run cells beside it — a corner is named for its two arms, an
 * end cap for the end it closes (`end-west`: the run continues east). See `placeChunkProps`.
 */
export const WallPiece = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
  CORNER_NE: 'corner-ne',
  CORNER_NW: 'corner-nw',
  CORNER_SE: 'corner-se',
  CORNER_SW: 'corner-sw',
  END_WEST: 'end-west',
  END_EAST: 'end-east',
  END_NORTH: 'end-north',
  END_SOUTH: 'end-south',
};

/**
 * A walk-through opening in a `WallPiece` run (`<style>-gap-horizontal`: the gap in an east-west
 * run). No collider — drawn on `ground-decor`. Only a style whose family sets `gapChance` needs them.
 */
export const WallGapPiece = {
  HORIZONTAL: 'gap-horizontal',
  VERTICAL: 'gap-vertical',
};

/**
 * The pieces of a tiling dock style (a `CONFIG.props` family's `deck` block), by object-name suffix:
 * `<style>-<piece>` (`dock-planks-end-north`: the north tip of a north-south run; a corner is named for
 * its two arms, as a `WallPiece`'s). Every piece is 1x1,
 * shares one origin, has no collider and is a `deck` tile — the game walks the water under it.
 */
export const DeckPiece = {
  VERTICAL: 'vertical',
  HORIZONTAL: 'horizontal',
  END_NORTH: 'end-north',
  END_SOUTH: 'end-south',
  END_EAST: 'end-east',
  END_WEST: 'end-west',
  CORNER_NE: 'corner-ne',
  CORNER_NW: 'corner-nw',
  CORNER_SE: 'corner-se',
  CORNER_SW: 'corner-sw',
  BROKEN_VERTICAL: 'broken-vertical',
  BROKEN_HORIZONTAL: 'broken-horizontal',
};

/**
 * The outline of an emplacement (a `CONFIG.props` family's `emplacement` block), built of
 * `WallPiece`s: always a front run facing what it guards (the path beside it), plus flanks back
 * from its ends. The side away from the front stays open, so it is always walked into.
 */
export const EmplacementShape = {
  /** The front run alone: an end cap, straights, an end cap. */
  LINE: 'line',
  /** The front run and one flank, at a random end. */
  L: 'l',
  /** The front run and both flanks. */
  U: 'u',
};

/**
 * A map-placed ambient effect (`CONFIG.worldEffects`), written to a map's sparse `effects` array.
 * Purely visual — no collider, not an interactable, never saved. Mirrored by `WorldEffectType` in
 * `src/entities/world/WorldEffectRegistry.ts`, which maps each to its VFX sheet.
 */
export const WorldEffect = Object.freeze({
  SMOLDER_SMALL: 'smolder_small',
  /** `SMOLDER_SMALL`'s fire with a tall smoke column — the same object, the other variant. */
  SMOLDER_TALL: 'smolder_tall',
  STEAM: 'steam',
});
