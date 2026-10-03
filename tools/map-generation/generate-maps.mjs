#!/usr/bin/env node
/**
 * World Map Generator for Z-Day — V2 layered ground system.
 *
 * Generates 10 interconnected map chunks with organic circular shapes, scattered
 * across the world like towns rather than a grid, plus the indoor `*_room` maps behind their
 * building doors (see the "Indoor rooms" section).
 *
 * ── Each chunk is closed in by a BORDER ──────────────────────────────────────
 * A noisy ring marks the playable area's edge (`generateBaseAndPerimeter`, `computeInterior`). A
 * FOREST chunk — the default — clears it and packs the band outside with tree clusters on a sealing
 * lattice (`placeForestBorder`), checked shut against a player-sized box (`borderLeakTest`); a WALL
 * chunk draws the ring itself with the `walls` autotile (`resolveWallGids`). `CONFIG.border` picks,
 * per chunk. Either way the only way out is a connection: a forest chunk's OPENINGS, a wall chunk's
 * doors.
 *
 * ── A forest chunk is left by a trail ───────────────────────────────────────
 * Each link of a FOREST chunk is an opening on the side facing the neighbour (`planOpenings`): a
 * corridor cut through the band, a dirt trail down it, and an invisible `area_exit` rectangle across
 * it a few tiles out, which hands the player on the moment they touch it. They arrive on the
 * neighbour's trail back (`arrival`, read off the door back by the game).
 *
 * ── Doors face SOUTH, so they need FLOOR BELOW them ─────────────────────────
 * There is one door sprite and it is drawn face-on from the south, so the player stands on the
 * cell BELOW a doorway to face it. Every DOOR placement follows from that: a wall ring's NORTH arc
 * (`doorwayRingCells`, floor below is the room) or a building's SOUTH wall run (`placeBuildings`,
 * floor below is the open ground outside). Nothing places a door anywhere else. An opening has no
 * art to face anywhere, which is why only it may take any side.
 *
 * ── V2 layer model ──────────────────────────────────────────────────────────
 * Ground is TWO layers rather than one:
 *
 *   ground-base     grass center tile, filled out to `CONFIG.groundBase.outerMargin`
 *                   tiles past the ring and empty beyond that. Guarantees
 *                   the player can never see through the ground anywhere they can
 *                   stand, while leaving the map corners transparent so a room's
 *                   minimap footprint is its silhouette rather than a green square.
 *   ground-underlay sand, and only sand — patches, the odd beach, a desert's whole floor
 *                   (`generateGroundUnderlay`). Beneath the overlay, so every overlay edge
 *                   drawn over it shows sand rather than grass: that is how a beach meets
 *                   water, and gravel lies on a desert, with no grass seam between them.
 *   ground-overlay  dirt / gravel / water blobs and paths, drawn with the 15-tile
 *                   edge schema. Those tiles have transparent, deliberately ragged
 *                   border pixels, so the grass beneath shows through and the
 *                   transition reads as organic instead of as a stair-step.
 *
 * This replaces V1's single `ground` layer plus `applyGroundTransitions`, which
 * needed one hand-painted OPAQUE sheet per material *pair* (grass+dirt,
 * dirt+gravel, …) — O(n²) art, with a blocky fallback for every pair nobody had
 * painted yet. Each V2 material is self-contained on its own transparent sheet, so
 * any material blends over any other with O(n) art.
 *
 * The generator enforces a >= 1 tile grass gap between dirt, gravel and water
 * (see `separateMaterials`). That means the only transition that ever occurs is
 * material-over-grass (or over sand), so the layer beneath any overlay edge tile is
 * always the grass fill or the sand underlay. Sand is the one material that has to
 * TOUCH the others, which is why it has a layer of its own rather than a slot in the
 * overlay. There is deliberately no general n-layer blending engine here.
 *
 * Usage: node generate-maps.mjs
 * Output: ../../src/assets/maps/NNN_overworld.json (10 files) plus their NNN-NNN_room.json interiors
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');

// ─────────────────────────────────────────────────────────────────────────────
// Layer names — must match MapLayerName in src/systems/MapSystem.ts, which is
// what routes each layer to its render container.
// ─────────────────────────────────────────────────────────────────────────────
const LayerName = {
  GROUND_BASE: 'ground-base',
  GROUND_UNDERLAY: 'ground-underlay',
  GROUND_OVERLAY: 'ground-overlay',
  GROUND_DECOR: 'ground-decor',
  OBJECTS: 'objects',
  STRUCTURES: 'structures',
};

// ─────────────────────────────────────────────────────────────────────────────
// V2 tilesheet schema
//
// Each ground material is one 80×48 PNG: 5 columns × 3 rows of 16×16 tiles.
// Only the center tile is fully opaque; every other tile has transparent,
// ragged border pixels so the layer beneath shows through.
//
//   Group 1 — edges (cols 0-2, rows 0-2), a standard 3×3 block
//   Group 2 — inner (concave) corners (cols 3-4, rows 0-1)
//   Group 3 — diagonals (cols 3-4, row 2): back slash, forward slash
//
// NOTE ON GROUP 2: the sheet spec names these tiles by the corner the *material*
// occupies; this generator keys them by the corner that is CUT AWAY, which is
// what the neighbour test actually produces. Verified against the sheets' alpha:
// tile (3,0) is opaque in NW/NE/SW and ~48% in SE, i.e. its bottom-right corner
// is the transparent one, so it is the tile for a notch to the SOUTH-EAST.
// ─────────────────────────────────────────────────────────────────────────────
const SHEET_COLUMNS = 5;

/** Local tile index within a material sheet, from its grid position. */
function sheetTile(col, row) {
  return row * SHEET_COLUMNS + col;
}

const Tile = {
  // Group 1 — edges. Named for the side(s) the background lies on.
  CORNER_NW: sheetTile(0, 0),
  EDGE_N: sheetTile(1, 0),
  CORNER_NE: sheetTile(2, 0),
  EDGE_W: sheetTile(0, 1),
  CENTER: sheetTile(1, 1),
  EDGE_E: sheetTile(2, 1),
  CORNER_SW: sheetTile(0, 2),
  EDGE_S: sheetTile(1, 2),
  CORNER_SE: sheetTile(2, 2),

  // Group 2 — inner/concave corners, named for the notched diagonal.
  INNER_SE: sheetTile(3, 0),
  INNER_SW: sheetTile(4, 0),
  INNER_NE: sheetTile(3, 1),
  INNER_NW: sheetTile(4, 1),

  // Group 3 — diagonals, for two opposite diagonal notches at once.
  BACK_SLASH: sheetTile(3, 2),     // ╲ — cut at NE and SW
  FORWARD_SLASH: sheetTile(4, 2),  // ╱ — cut at NW and SE
};

// ─────────────────────────────────────────────────────────────────────────────
// GID allocation. Contiguous per sheet; must match tilesets.json.
//
// Ground terrain owns the block 1001-3000: one 20-gid sheet per material, in order, so a new
// material takes the next free multiple of 20 (+1) — room for 100. Nothing else may allocate there.
//
//   grass  1001-1020    dirt  1021-1040    gravel 1041-1060   water 1061-1080
//   sand   1081-1100    forest-floor 1101-1120   (Layer 1b, `ground-underlay` — never overlay materials)
//   rocks  3205  (V1 sheet, retained for ground-decor)
// ─────────────────────────────────────────────────────────────────────────────
const Material = {
  GRASS: 'grass',
  DIRT: 'dirt',
  GRAVEL: 'gravel',
  WATER: 'water',
  SAND: 'sand',
  FOREST_FLOOR: 'forest-floor',
};

const MATERIAL_FIRSTGID = {
  [Material.GRASS]: 1001,
  [Material.DIRT]: 1021,
  [Material.GRAVEL]: 1041,
  [Material.WATER]: 1061,
  [Material.SAND]: 1081,
  [Material.FOREST_FLOOR]: 1101,
};

/** Resolve a material + local sheet tile to a global tile id. */
function gidFor(material, tile) {
  return MATERIAL_FIRSTGID[material] + tile;
}

const GRASS_CENTER_GID = gidFor(Material.GRASS, Tile.CENTER);

/**
 * Water is IMPASSABLE — every tile of the water sheet has a `colliders` entry in
 * tilesets.json, so the player, enemies and dogs are all blocked by it.
 *
 * It is the one exception to "ground layers don't collide", and it works because
 * collision is a property of the tile ID rather than of the layer (MapSystem walks
 * every layer). Each of the 8 ragged edge tiles narrows its box to the half of the
 * cell the water actually covers; the center and the mostly-water group 2/3 tiles
 * block their whole footprint.
 *
 * Everything the generator places must therefore avoid water, or it lands somewhere
 * the player can never reach. `markWaterOccupied` is what enforces that.
 */
const WATER_FIRSTGID = MATERIAL_FIRSTGID[Material.WATER];
const TILES_PER_SHEET = SHEET_COLUMNS * 3;
/**
 * Gids reserved per ground sheet — the firstgids in tilesets.json are 20 apart. The 15-tile edge
 * sheet takes the first 15; every ground sheet but rocks uses four more for the
 * variants of their full centre tile (sheet row 3), so a gid's MATERIAL is read across all 20.
 */
const GIDS_PER_SHEET = 20;
/** Local tile indices of the centre variants: sheet row 3, columns 0-3. See `applyCenterVariants`. */
const CENTER_VARIANT_TILES = [sheetTile(0, 3), sheetTile(1, 3), sheetTile(2, 3), sheetTile(3, 3)];

function isWaterGid(gid) {
  return gid >= WATER_FIRSTGID && gid < WATER_FIRSTGID + GIDS_PER_SHEET;
}

// Overlay materials, i.e. everything that is painted ON grass. Grass itself is
// never an overlay — it is the base layer, so it never needs an edge tile. Sand is
// not one either: it has a layer of its own beneath the overlay (`generateGroundUnderlay`).
const OVERLAY_MATERIALS = [Material.DIRT, Material.GRAVEL, Material.WATER];

/** The overlay material a gid draws, or null for an empty cell. */
function overlayMaterialOf(gid) {
  for (const material of OVERLAY_MATERIALS) {
    const first = MATERIAL_FIRSTGID[material];
    if (gid >= first && gid < first + GIDS_PER_SHEET) return material;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Nine-slice structure sheets
//
//   walls              4181-4196   4×4 autotile: 3×3 ring + 4 step pieces
//   building-and-door  4161-4172   3×3 shell, then door (4170) and sign (4171)
//
// Both are self-describing object sheets in world/objects/, auto-discovered by
// TilesetSystem, so they need no tilesets.json entry — only a name in the map's
// `tilesets` array. Each declares its own collision per tile: the top runs draw
// above entities with a 6px collider at their base, and the side runs block a 5px
// vertical strip rather than a whole cell, so a one-tile-thick wall reads as thin.
// ─────────────────────────────────────────────────────────────────────────────

/** The 9 gids of a 3-column nine-slice block, keyed by position. */
function nineSlice(firstgid) {
  return {
    TL: firstgid, T: firstgid + 1, TR: firstgid + 2,
    L: firstgid + 3, CENTER: firstgid + 4, R: firstgid + 5,
    BL: firstgid + 6, B: firstgid + 7, BR: firstgid + 8,
  };
}

/**
 * The wall sheet is a 4x4 AUTOTILE, not a nine-slice: the ring occupies rows 0-2 and row 3
 * holds four step pieces. Four columns, so the gid stride is 4.
 *
 * Row 3 exists because a nine-slice cannot draw a stepped wall. The art is handed — every
 * left-handed piece draws its cream stroke at x9-11 and every right-handed one at x5-7 — and
 * a step turns twice in a row, so both turns must be the same handedness. The nine-slice has
 * only one corner per turn direction, so the second turn came out 4px off-column with an
 * uncapped band end. STEP_* are those four missing turns.
 */
const WALL = {
  TL: 4181, T: 4182, TR: 4183,
  L: 4185, CENTER: 4186, R: 4187,
  BL: 4189, B: 4190, BR: 4191,
  // Band arrives from one side and turns; the suffix is the arm's handedness.
  STEP_W_TO_S: 4193, STEP_W_TO_N: 4194,
  STEP_E_TO_S: 4195, STEP_E_TO_N: 4196,
  // A band's vertical edges carry no outline, because a band is drawn to continue. A run that
  // stops needs these, or its end cells show raw fill against the world.
  BAND_END_W: 4184, BAND_END_E: 4188,
};

const BUILDING = { ...nineSlice(4161), DOOR: 4170 };

/**
 * A door's frame override (`MapInteractable.sprites`) for the bottom row of a two-storey building:
 * the same door with plain wall where the standard art draws the roof-edge strip. Keyed by
 * `MapObjectState` ('intact' / 'damaged'). The highlight is replaced too, because the sheet's
 * highlight frame is the standard door.
 */
const DOOR_LOWER_STOREY_SPRITES = {
  intact: 'door-south-closed-lower-storey',
  damaged: 'door-south-open-lower-storey',
  highlight: 'door-south-closed-lower-storey',
};

/**
 * Interior floor — `floor_plain_b` of the `indoor-rooms` sheet (4201-4300), at sheet row 6 /
 * column 6. A room's whole rectangle is filled with it, but ONLY where floor is meant to show:
 * the perimeter pieces are deliberately part-transparent (a west wall is a 7px stripe with 9px
 * of nothing beside it), so floor laid under one leaks out past the room's edge.
 */
const INDOOR_FLOOR_GID = 4256;
const INDOOR_TILESET = 'indoor-rooms';

/**
 * The interior perimeter's eight pieces, from `16x16-indoor-rooms.json`.
 *
 * That sheet draws a wall's TOP surface in white and its SOUTH-FACING SIDE in sage, and the two
 * shapes everything is built from are a 6px horizontal cap band and a 7px vertical stripe. Which
 * side of its cell a stripe hugs is the handedness: at x9-15 it has floor to its east and so is a
 * WEST wall, at x0-6 it is an EAST wall. Mixing the two in one run makes the wall jump 9px
 * mid-length — the same failure `WALLS` documents outdoors.
 *
 * Only the north run carries a sage side, and it carries it INSIDE its own cell (cap at y0-5,
 * face at y6-15), which is what lets a one-cell-thick ring still read as a wall with height. The
 * south run is a bare cap band: its side would face away from the camera, into the void beyond
 * the room, so there is nothing to draw. That asymmetry is the art, not an omission.
 *
 * The corner pieces are the vertical stripes' own end caps rather than dedicated corner art — a
 * stripe closed at the top is a north corner, one closed at the bottom is a south corner — which
 * is why there are eight pieces here and not nine.
 */
const INDOOR_WALLS = {
  CORNER_NW: 4211, RUN_N: 4212, CORNER_NE: 4213,
  RUN_W: 4221, RUN_E: 4223,
  CORNER_SW: 4231, RUN_S: 4232, CORNER_SE: 4233,

  // The north run closed on one vertical edge, for where the band STOPS mid-run — either side of a
  // doorway. Without these the band shows raw sage at its cut end. `_E` closes the east edge.
  RUN_N_END_E: 4208, RUN_N_END_W: 4228,

  // Shading variants of the two side runs — same 7px stripe, ~70 of 256 pixels different. Rolled
  // per cell so a long side wall does not read as one extruded strip.
  RUN_W_ALT: 4265, RUN_E_ALT: 4266,
};

/**
 * The INTERIOR wall family — free-standing walls that subdivide a room, as opposed to the ring
 * around it. Where a perimeter side wall is a 7px stripe, a pier is a FULL-CELL wall, which is what
 * makes it read as something standing in the room rather than as its boundary.
 *
 * A pier is assembled top to bottom and each end has one correct piece. Hanging from a horizontal
 * band it starts with TEE_FROM_BAND, which replaces the band cell it hangs from. Ending in open
 * floor it turns to show its side across TWO cells — FACE_START, then FACE_END whose outline at y15
 * is the wall meeting the floor. Rising from the floor it starts with NORTH_CAP, and meeting the
 * south wall it ends with SOUTH_TEE, the one band piece whose top row is open so a wall can merge
 * into it instead of butting against a line.
 *
 * WHAT IS NOT HERE, and it bounds what this generator can draw: there is no piece for a band that
 * turns NORTH, and no equivalent of the outdoor sheet's four `step_*` tiles (see `WALLS`). Every
 * turn in this family goes south. So a wall can hang down and it can rise to meet the south wall,
 * but a horizontal interior wall cannot corner into a vertical one, and the perimeter cannot jog
 * mid-run — both need art that does not exist yet.
 */
const INDOOR_PIERS = {
  TEE_FROM_BAND: 4249,
  RUN: 4269,
  NORTH_CAP: 4259,
  FACE_START: 4279, FACE_END: 4289,
  SOUTH_TEE: 4277,
};

/**
 * A free-standing COLUMN — one tile wide, two tall. HEAD is the sheet's duplicate cap, repurposed so
 * it can carry a narrow 10x10 collider without changing the pier that shares its pixels; BASE is the
 * pier's face end, which keeps its whole-cell box. So a column blocks one tile at its foot and lets
 * the player brush past its head, which is also drawn walk-behind.
 */
const INDOOR_COLUMN = { HEAD: 4267, BASE: 4289 };

/**
 * The pieces that open a passage THROUGH the perimeter, for a mini hallway ending in a doorway
 * threshold. Two orientations, and the sheet has the jambs for both.
 *
 * South wall: the opening's two sides are the jamb pair, each a cap band that drops a stripe down the
 * side of the gap. West/east wall: the stripe run simply stops above the gap and restarts below it, so
 * the pieces are the same end caps the ring's corners already use — a stripe closed at the bottom
 * above, one closed at the top below.
 */
const INDOOR_OPENINGS = {
  SOUTH_JAMB_W: 4285, SOUTH_JAMB_E: 4286,

  // A SIDE opening is framed by HORIZONTAL band pieces, not by the stripe's end caps, and that is the
  // whole trick to it. Where a corridor punches through, the room's boundary stops being a vertical
  // stripe for that stretch and becomes a horizontal wall — so the cells above the opening are a band
  // whose SAGE SIDE hangs down into the corridor, which is what makes you see the wall's thickness
  // instead of a hole. Below the opening the jamb piece supplies the corridor's lower edge and carries
  // the stripe back down in one cell.
  //
  // ONE cell above, not two. The band holds its cap at y0-5 and its sage at y6-15 inside that single
  // cell, so one row is already a complete wall showing its side — the same reason every other wall
  // here is one tile. The sage then meets the corridor floor with no line across it, exactly as the
  // north perimeter run does. (The reference room stacks a `face_end` under its band to draw that line,
  // which is a two-cell wall; matching it would break the one-tile rule everywhere else follows.)
  //
  // Each is closed on the edge that faces INTO the room, so the band does not spill across the
  // interior. Below the opening the jamb supplies the corridor's lower edge and carries the stripe back
  // down, and its stripe column already aligns with the side run above.
  ABOVE_W: 4208, BELOW_W: 4285,
  ABOVE_E: 4228, BELOW_E: 4286,
};

/**
 * The interior floor. `PLAIN` is the clean tile and `SCUFF` carries a grey wear mark in its upper
 * left — it is a detail tile, not a second material, so it is sprinkled sparsely rather than
 * alternated. At anything near half the cells the mark lands in a checker and reads as pattern
 * instead of wear, which is why `scuffChance` is low.
 */
const INDOOR_FLOOR = { PLAIN: INDOOR_FLOOR_GID, SCUFF: 4247 };

/**
 * Sentinel written into the structures layer while the perimeter ring is being
 * built, and replaced with a real nine-slice gid by `resolveWallGids` once the
 * interior is known — which piece a cell needs depends on which side the room is
 * on, and that is not known until the ring is closed and flood-filled.
 *
 * Deliberately not a valid gid: anything left unresolved throws rather than
 * shipping as a wrong or invisible tile.
 */
const PERIMETER_MARK = -1;

/** Which column a vertical cream stroke sits in. Left is x9-11, right is x5-7. */
const HAND_LEFT = 'left';
const HAND_RIGHT = 'right';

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
const overworldMapId = (index) => `${mapSegment(index)}_overworld`;
/** The dashed number path of a map id, i.e. everything before the `_<kind>` suffix. */
const mapNumber = (mapId) => mapId.split('_')[0];
const childMapId = (parentId, childIndex) => `${mapNumber(parentId)}-${mapSegment(childIndex)}_room`;
/** Matches every file this generator owns — and therefore deletes before regenerating. */
const GENERATED_MAP_PATTERN = /^\d{3}(-\d{3})*_(overworld|room)\.json$/;

// ─────────────────────────────────────────────────────────────────────────────
// World regions — the groups chunks are laid out in on the world map (`CONFIG.world`).
// Placeholder names: no world design exists yet, they only show the range of sizes.
// ─────────────────────────────────────────────────────────────────────────────
const Region = {
  FOREST: 'forest',
  DOWNTOWN: 'downtown',
  SWAMP: 'swamp',
};

// ─────────────────────────────────────────────────────────────────────────────
// Biome object vocabulary — what `CONFIG.biome.objects` is written in. See "Biome objects" below.
// ─────────────────────────────────────────────────────────────────────────────

/** What the ground under an object's footprint is — the one thing that decides what may stand there. */
const Footing = {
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
const ObjectRole = {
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
const Flora = {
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
const TreeSize = {
  SMALL: 'small',
  MEDIUM: 'medium',
  LARGE: 'large',
};

/**
 * What closes a chunk in — the edge of its playable area. Picked per chunk (`CONFIG.border`, a room's
 * own `border`); either way the player cannot leave except through a connection.
 */
const BorderKind = {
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
const Side = {
  NORTH: 'north',
  EAST: 'east',
  SOUTH: 'south',
  WEST: 'west',
};

/**
 * A facing, spelled as `Direction` in src/entities/Direction.ts — what a door's `arrivalFacing` holds:
 * the way a player arriving through it faces, into the map and away from the door.
 */
const Facing = {
  UP: 'up',
  DOWN: 'down',
  LEFT: 'left',
  RIGHT: 'right',
};

/** Per `Side`, the facing into the playable area from an opening on it. */
const INWARD_FACING = {
  [Side.NORTH]: Facing.DOWN,
  [Side.SOUTH]: Facing.UP,
  [Side.EAST]: Facing.LEFT,
  [Side.WEST]: Facing.RIGHT,
};

/** Per `Side`: a cell's `{ lane, u }` from its (x, y), and back. See `Side`. */
const SIDE_AXES = {
  [Side.NORTH]: { toCell: (lane, u) => ({ x: lane, y: -u }), toAxes: (x, y) => ({ lane: x, u: -y }) },
  [Side.SOUTH]: { toCell: (lane, u) => ({ x: lane, y: u }), toAxes: (x, y) => ({ lane: x, u: y }) },
  [Side.EAST]: { toCell: (lane, u) => ({ x: u, y: lane }), toAxes: (x, y) => ({ lane: y, u: x }) },
  [Side.WEST]: { toCell: (lane, u) => ({ x: -u, y: lane }), toAxes: (x, y) => ({ lane: y, u: -x }) },
};

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — tweak these to control generation
// ─────────────────────────────────────────────────────────────────────────────
const CONFIG = {
  outputDir: join(GAME_ROOT, 'src', 'assets', 'maps'),

  // The overworld chunks, one map each. Index order IS the map id (`001_overworld` is index 0), and
  // `bosses` / `cutscenes` below are keyed by that index — reorder this list and move them with it.
  // `region` places the chunk on the world map; see `world` below. `border` (a `BorderKind`) overrides
  // `border.default` for that chunk.
  rooms: [
    { name: 'Outskirts West', difficulty: 'nightmare', region: Region.FOREST },
    { name: 'Outskirts East', difficulty: 'moderate', region: Region.FOREST },
    { name: 'Industrial Zone', difficulty: 'dangerous', region: Region.DOWNTOWN },
    { name: 'Suburban West', difficulty: 'moderate', region: Region.FOREST },
    // Walled rather than wooded: a desert town (`biome.deserts.anchors`) — nothing grows on sand —
    // and the one chunk that keeps the wall-ring pipeline exercised and verified.
    { name: 'Town Center', difficulty: 'dangerous', region: Region.DOWNTOWN, border: BorderKind.WALL },
    { name: 'Factory Grounds', difficulty: 'hostile', region: Region.DOWNTOWN },
    { name: 'Southern Fields', difficulty: 'safe', region: Region.SWAMP },
    { name: 'Residential South', difficulty: 'moderate', region: Region.FOREST },
    { name: 'Warehouse District', difficulty: 'dangerous', region: Region.DOWNTOWN },
    { name: 'The Dead Zone', difficulty: 'nightmare', region: Region.SWAMP },
  ],

  // World layout — where each chunk sits on the world map, and how big it is. Layout only: none of
  // this changes what is inside a chunk, and nothing at runtime reads it except through
  // `globalPosistion` (the world map) and the connection doors it decides.
  //
  // Coordinates are WORLD TILES, origin top-left, y down — the same space as `globalPosistion`. The
  // world map crops to the chunks' bounding box, so the origin itself never shows.
  //
  // Redesigning the world is an edit here and nothing else: move a region's `center`, give it more
  // `radius` or bigger `chunkSize`, retag rooms into it, or draw a barrier between two regions.
  // Anything that cannot be satisfied (a region too small for its chunks, a barrier that walls a
  // region off completely) throws and names what to change.
  world: {
    // A region is a group of chunks that sit close together. Its chunks start at random spots
    // within `radius` of `center` and are then pulled in toward `center` until they pack — so the
    // radius is room to start in, not the size of the cluster, which is set by how many chunks it
    // holds and how big they roll. `chunkSize` is that w/h range, and is what makes a region read
    // as big or small on the map. Keep a region's disc on its own side of every barrier.
    regions: {
      [Region.FOREST]: { name: 'Forest', center: { x: 115, y: 110 }, radius: 170, chunkSize: { min: 72, max: 86 } },
      [Region.DOWNTOWN]: { name: 'Downtown', center: { x: 295, y: 110 }, radius: 190, chunkSize: { min: 90, max: 104 } },
      [Region.SWAMP]: { name: 'Swamp', center: { x: 205, y: 300 }, radius: 120, chunkSize: { min: 60, max: 66 } },
    },

    // A barrier is a polyline band of world space, `width` tiles across, that no chunk may sit in
    // and no connection may cross — so the two sides only meet by going around it, through some
    // other region. Purely layout: nothing is drawn in it yet, it reads as open ground on the map.
    barriers: [
      // Forest and Downtown face each other across it; the way between them is south, via the Swamp.
      { name: 'Ridge Mountains', width: 20, points: [{ x: 202, y: -40 }, { x: 205, y: 95 }, { x: 201, y: 215 }] },
    ],

    // Empty tiles kept between two chunks' footprints — the WHOLE footprint, grass margin included.
    // At least 1, or two chunks touch on the map. The inter-region gap is what makes regions read
    // as separate groups rather than one sprawl.
    intraRegionGap: 3,
    interRegionGap: 24,

    // Starting spots sampled per chunk before its region is declared too crowded to fit it.
    placementAttempts: 1500,

    // Fewest links a chunk must hold (`chunkShape`'s `doorCapacity`); sizes below it are re-rolled.
    // At least 2, so a chunk on the spanning tree can always link onward.
    minDoorCapacity: 2,
  },

  // World biome — terrain that spans the whole world rather than one chunk: lakes, rivers that run
  // into them, and forests. Planned once from the seed (`planBiome`) and then QUERIED per world tile,
  // so a chunk and the world map ask the same question about the same tile and get the same answer.
  //
  // Where a feature overlaps a chunk, the chunk takes the tiles that fall in its footprint — water
  // into `ground-overlay`, trees onto `objects` — margin included, so the view past the wall carries
  // the world on. Everywhere else it is only ever pixels on the world map (`gen-minimap.mjs`, which
  // replays this plan), the ground the player can see but never reach. Purely additive scaffolding:
  // a new feature kind is a block here plus one branch in `biomeCellAt`.
  biome: {
    // World tiles of terrain drawn past the outermost chunks, so the map has a rim of land instead
    // of stopping at the last chunk's grass.
    margin: 16,
    // Ground outside the chunks' rings — the world-map gaps AND each chunk's grass margin, so the two
    // meet without a seam — is grass with these patches over it, sampled in world coordinates. Same
    // shape as `groundOverlay.patches`, but sparser: a chunk's patches go through clean-up passes
    // that erase much of what it paints, and these are used raw. Water is left out on purpose — out
    // here it comes from lakes and rivers.
    gapPatches: [
      { material: Material.DIRT, frequency: 0.05, threshold: 0.3, noiseOffset: 4100 },
      { material: Material.GRAVEL, frequency: 0.07, threshold: 0.25, noiseOffset: 4700 },
    ],

    // A lake is a noisy disc. `shapeNoise` is how far its radius wanders (0 = a circle). Its widest
    // possible shore keeps `ringClearance` tiles outside every chunk's border (`borderReach`: the ring,
    // and a forest's band), so a lake can lap into a chunk's grass margin but never reaches the
    // border, let alone across it.
    lakes: { count: 3, radius: { min: 10, max: 18 }, shapeNoise: 0.45, ringClearance: 4, attempts: 400 },

    // A river is a meandering band from a point on the world's rim into a lake — every river ends in
    // one, round-robin over `lakes`. It NEVER crosses a chunk's border: its course is a
    // shortest path (`routeRiver`) over world tiles with every border (`borderReach`), grown by `ringClearance` tiles
    // of bank past the river's own half-width, walled off — so it goes around a town, through the
    // gaps between them, and at most runs past one in its grass margin. That path is only the
    // backbone: a shortest path on a tile grid is long straight and 45° runs, so `snake` (below)
    // is what makes it wind. `meander` is how much a noise cost field (sampled at
    // `meanderFrequency`) bends the backbone itself; `controlSpacing` is the tiles between the
    // points it is thinned to before it is smoothed into a curve.
    //
    // `fordWidth` is for the water still inside a chunk — its own patches, and a lake lapping in —
    // which is forded until the chunk's floor is one piece.
    rivers: {
      count: 2,
      // At least 5, so no river can be waded or jumped: it is a hard edge of the world, not a hazard.
      width: { min: 5, max: 6 },
      ringClearance: 3,
      meander: 1.5,
      meanderFrequency: 0.05,
      controlSpacing: 6,
      // The snaking laid over the routed course (`snakeRiver`): a sideways swing of up to
      // `amplitude` tiles, whose wavelength drifts by ±`wavelengthNoise` of `wavelength` so no two
      // bends match, eased in and out over `taper` tiles at each end so the river still leaves the
      // rim and meets its lake head-on. Near a town the swing shrinks so the bank keeps its clearance.
      snake: { amplitude: 11, wavelength: 46, wavelengthNoise: 0.5, taper: 24 },
      fordWidth: 4,
    },

    // A forest is a blob: a disc whose edge is pushed in and out by noise, `edgeNoise` of its radius
    // either way, which makes it concave as often as convex. One is centred on each `anchors` region
    // (jittered), plus `extra` anywhere in the world. What grows in it is `objects` below.
    forests: {
      anchors: [Region.FOREST],
      extra: 2,
      radius: { min: 35, max: 70 },
      edgeNoise: 0.6,
      noiseFrequency: 0.045,
      // A forest's ground, on `ground-underlay` like a desert's sand: the whole blob, under the water
      // and the dirt and gravel too. A full tile of it holds a tree exactly as full grass does. Null
      // leaves forests on grass. A desert wins where the two overlap, and sand keeps a grass gap
      // from it, since two materials on one layer cannot touch.
      floor: Material.FOREST_FLOOR,
    },

    // The biome's objects — trees, stumps, bushes, rocks, logs — on the `objects` layer. All of it is
    // data: the catalogue is read from the sheet JSONs, these rules sort it, and `flora` says what
    // grows where. Adding art is a sheet in `sheets` (plus a `kinds` rule if its names are new);
    // changing a region's look is an edit to `flora`. See "Biome objects" in the biome section.
    objects: {
      // Object sheets in `tiles/objects/static/` the catalogue is built from (their `name`s, which
      // are also the `tilesets` entries a chunk lists when it places one of their objects).
      sheets: ['trees', 'prunus-trees', 'oak-trees', 'hemlock-trees', 'fir-trees', 'shrubs', 'boulders', 'logs'],

      // How each object NAME in those sheets is classified: the first rule whose `match` fits wins,
      // and a name no rule fits throws. `family` and `size` come from the named groups unless the
      // rule fixes them. `footings` is the ground every footprint cell must have.
      kinds: [
        { match: /^(?<family>[a-z]+)-tree-cluster-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.CLUSTER, footings: [Footing.FULL_GRASS] },
        { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.TREE, footings: [Footing.FULL_GRASS] },
        { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-dead$/, role: ObjectRole.DEAD, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?:dead_trunk(?:_small)?|prunus-stump-small)$/, family: Flora.STUMP, size: TreeSize.SMALL, role: ObjectRole.DEAD, footings: [Footing.FULL_DIRT] },
        { match: /^(?<family>bush)-low-small$/, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS] },
        { match: /^(?<family>rock)-(?<size>[a-z0-9-]+)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
        { match: /^(?<family>log)-(?<size>horizontal|vertical|small)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      ],

      // One placement grid per role. The world is cut into rows of `bands` (heights, repeating) and
      // each row into blocks `w` wide; `stagger` shifts every other row one tile, brick-fashion. A
      // block holds at most one object, its foot hashed among the block's `spot.cols` left columns
      // and `spot.rows` bottom rows (the others tried in turn where the ground there holds nothing),
      // and the object must fit inside the block less `gutter` tiles on its right and top — so two
      // objects of one role never touch, and with `gutter: 0` they tile.
      // `exactHeight` takes only objects as tall as their band; `forestInset` requires a forest
      // round the object's footprint that many tiles deep (so clusters stop short of a forest's edge
      // and the singles take it); `clearance` keeps that many tiles round the object free of every
      // other object. Inside a chunk's wall ring a candidate is also thinned to `interiorDensity`.
      grids: {
        [ObjectRole.CLUSTER]: { w: 2, bands: [4, 5, 3, 4, 5, 4, 3, 5], stagger: true, spot: { cols: 1, rows: 1 }, gutter: 0, exactHeight: true, forestInset: 1, clearance: 0, interiorDensity: 0.75 },
        [ObjectRole.TREE]: { w: 3, bands: [4, 5], stagger: false, spot: { cols: 2, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
        [ObjectRole.DEAD]: { w: 5, bands: [6], stagger: true, spot: { cols: 3, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
        [ObjectRole.SCATTER]: { w: 4, bands: [4], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
      },

      // What grows in each region (a tile's region is its nearest chunk's), per role: the chance a
      // block gets one, `forest` where its foot is inside a forest blob and `open` elsewhere, and
      // `families` weights (`sizes` weights too, for trees; uniform when absent). A role a region
      // leaves out never appears there. Variations are chosen so no two neighbouring blocks repeat.
      flora: {
        [Region.FOREST]: {
          [ObjectRole.CLUSTER]: { forest: 0.94, open: 0, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 } },
          [ObjectRole.TREE]: { forest: 0.85, open: 0.07, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 }, sizes: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 2 } },
          [ObjectRole.DEAD]: { forest: 0.12, open: 0.05, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.3, open: 0.14, families: { [Flora.BUSH]: 3, [Flora.ROCK]: 2, [Flora.LOG]: 1 } },
        },
        [Region.DOWNTOWN]: {
          [ObjectRole.TREE]: { forest: 0.5, open: 0.06, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1 }, sizes: { [TreeSize.SMALL]: 3, [TreeSize.MEDIUM]: 2, [TreeSize.LARGE]: 1 } },
          [ObjectRole.DEAD]: { forest: 0.05, open: 0.03, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.2, open: 0.08, families: { [Flora.BUSH]: 2, [Flora.ROCK]: 3 } },
        },
        [Region.SWAMP]: {
          [ObjectRole.DEAD]: { forest: 0.9, open: 0.75, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.PRUNUS]: 1, [Flora.STUMP]: 2 } },
          [ObjectRole.SCATTER]: { forest: 0.6, open: 0.5, families: { [Flora.LOG]: 4, [Flora.BUSH]: 2, [Flora.ROCK]: 1 } },
        },
      },
    },

    // Sand — the one material on `ground-underlay`, BENEATH the overlay, so dirt, gravel and water
    // drawn over it show sand through their ragged edges instead of grass. Three sources, all
    // sampled in WORLD tiles so a chunk's margin and the world-map gaps around it agree:
    //
    //  - `patches`: small sparse blobs on grass, which may run under a dirt patch (the dirt draws
    //    over it) but never near gravel — `gravelGap` tiles of grass are kept between the two —
    //    and never within `patchWaterClearance` of water, so a pond stays grass-bordered.
    //  - `beaches`: a stretch of shore where the noise fires gets sand `width` tiles deep, and sand
    //    under the water there too, so the water's ragged edge shows sand and the beach meets it
    //    with no grass seam. Sparse on purpose — most water stays bordered by grass.
    //  - a desert (below) is sand everywhere.
    sand: {
      patches: { frequency: 0.09, threshold: 0.24, noiseOffset: 6100 },
      patchWaterClearance: 2,
      gravelGap: 1,
      beaches: {
        frequency: 0.05, threshold: 0.32, noiseOffset: 6500,
        width: { min: 1, max: 3 }, widthFrequency: 0.15, widthOffset: 6900,
      },
    },

    // A desert is a blob like a forest, centred on each chunk in `anchors` (indices into `rooms`,
    // like `bosses`) plus `extra` anywhere, whose floor is sand outright. On top of it the chunk's
    // own patches are replaced by `patches` — gravel only, so the layering stays sand + gravel: no
    // dirt patches, dirt paths or ponds inside one, and every structure floor in it is gravel. A
    // lake or river the world runs through it still shows, over sand, as an oasis. Nothing grows on
    // sand, so a desert has no trees.
    deserts: {
      anchors: [4],
      extra: 0,
      radius: { min: 62, max: 72 },
      edgeNoise: 0.3,
      noiseFrequency: 0.04,
      patches: [
        { material: Material.GRAVEL, frequency: 0.09, threshold: 0.38, noiseOffset: 7300 },
      ],
    },
  },

  // Seed for reproducibility. Set to a number for byte-identical reruns;
  // null picks a random seed and logs it.
  seed: 1337,

  // Layer 1 — the grass shell around the room.
  //
  // The base fill is NOT the whole rectangle. It is the wall ring plus a noisy
  // band of grass `outerMargin` tiles wide outside it; everything past that is
  // left empty (gid 0). Filling the rectangle made every room read as a solid
  // green square on the world minimap, so neighbouring rooms whose bounding
  // boxes overlap painted over each other. An outlined shell keeps the corners
  // transparent, so only the actual room silhouettes can ever overlap.
  //
  // The margin still has to be wide enough that the player, standing against the
  // inside of the wall with the camera looking past it, never sees the edge of the
  // fill — that is what the unconditional rectangle fill used to guarantee. Keep
  // `outerMargin` above roughly half a viewport in tiles.
  groundBase: {
    // Tiles of grass kept outside the ring, at least — `chunkShellMargin` grows it to what the
    // largest view needs (`border.forest.view`).
    outerMargin: 10,
    // Ragged outer edge of that band, so the shell is not a clean circle.
    noiseAmplitude: 3,
    noiseFrequency: 0.09,
    noiseOffset: 2300,
  },

  // Circular perimeter — organic rounded boundary, drawn with real nine-slice wall
  // pieces (see `resolveWallGids`). The gid per cell is derived, not configured.
  perimeter: {
    noiseAmplitude: 3,
    noiseFrequency: 0.12,
    radiusShrink: 0.42,
    // Thickness of the wall ring, in tiles. ONE tile now that the ring is drawn with
    // real wall art: each piece already blocks only the strip its rail covers (5px on
    // the sides, 6px at the base of a top run), so a single course is impassable while
    // reading as a wall rather than as a 3-deep block of stone.
    thickness: 1,
  },

  // What closes each chunk in: `BorderKind.FOREST` (the default) or `BorderKind.WALL`, overridden per
  // room by its own `border`. Either way the ring above is the playable area's edge — `computeInterior`
  // reads it — and only what is drawn along it differs:
  //
  //  - WALL draws the ring itself, one course of the `walls` autotile, at `perimeter.radiusShrink`.
  //  - FOREST clears the ring and packs tree clusters into the band outside it (`placeForestBorder`),
  //    so the ground and the trees run on past the playable edge instead of stopping at a wall.
  //
  // Walled compounds INSIDE a town (`wallCompounds`) are a separate thing and stay whatever this says.
  border: {
    default: BorderKind.FOREST,
    forest: {
      // Tiles of band outside the ring that a FOOTPRINT may stand in (1 = the ring's own cells).
      // Crowns may hang past it, or over the playable edge. About 5 already seals — a whole cluster in
      // every lattice column, on every side, over the ring's staircase; 8 makes it read as a forest.
      depth: 8,
      // Tiles of ground every REACHABLE cell must have around it, so the camera never shows the void
      // past the map: half the largest view `ViewportSystem` allows (32×18 tiles — `capVisible` holds
      // it on any canvas up to its MAX_SCALE) plus one for the cell the player stands part-way into,
      // the camera's 4 px lag and its 3 px shake. The camera does not clamp to the map. Every
      // chunk's map, a wall chunk's too, is sized from its ring to hold this (`chunkMapSize`) and its grass shell grown to
      // match (`chunkShellMargin`); `verify-maps.mjs` asserts it on every reachable cell.
      view: { x: 17, y: 10 },
      // Tiles past the ring a reachable pocket of the band can reach (a crown gap open to the
      // playable side), counted on top of `view`.
      pocketSlack: 3,
      // The player's collider, in px. Two side-by-side clusters must leave a slot NARROWER than `w`
      // between their boxes, or the band has a seam you can walk through (see `BORDER_LATTICE`), and
      // the closure check (`borderLeakTest`) floods with a box this size.
      player: { w: 12, h: 14 },
      // The sealing lattice: columns `columnWidth` tiles wide (a cluster's width), each a stack of
      // clusters cut by `bands` (heights, repeating down the column, each holding a cluster exactly
      // that tall), every odd column shifted `shift` rows down. Per region, with the `families` that
      // grow in it. Bands of 3 and 4 only: a 5-tall cluster's three crown rows leave a gap no
      // neighbour can bridge. `shift` must put a neighbour's box beside every gap in a column — 1 or
      // 2 for `[3]`, 2 for `[3, 4]`.
      //
      // The lattice's phase is the world's, not the ring's, so where a band would put a footprint on
      // the playable side the cluster is dropped and the forest's inner edge is left ragged. `edge`
      // dresses those cells: single trees and bushes (`ObjectRole.TREE` and bushes from
      // `SCATTER`) of those family weights, at `edgeChance` per free band cell, sized by `edgeSizes`.
      // Not part of the seal — the lattice is shut without them.
      columnWidth: 2,
      regions: {
        // Fir has no cluster narrow enough for the tight columns, and hemlock no medium one, so the
        // forest's border is small clusters only — see "Forest borders" in the README.
        [Region.FOREST]: {
          bands: [3], shift: 1, families: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 1 },
          edge: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 2, [Flora.BUSH]: 1 },
        },
        [Region.DOWNTOWN]: {
          bands: [3, 4], shift: 2, families: { [Flora.OAK]: 1, [Flora.PRUNUS]: 1 },
          edge: { [Flora.OAK]: 2, [Flora.PRUNUS]: 2, [Flora.BUSH]: 1 },
        },
        [Region.SWAMP]: {
          bands: [3, 4], shift: 2, families: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1 },
          edge: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.BUSH]: 2 },
        },
      },
      edgeChance: 0.7,
      edgeSizes: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 2 },
      // Inside the ring, tiles of bare ground (no dirt, gravel or water) kept along the forest's edge,
      // so no pond can touch the forest floor the clusters stand on.
      clearInside: 2,
      // A link is an OPENING (`planOpenings`): a straight corridor `width` tiles across (3-5), cut through
      // the band from the playable edge out to the map's edge on the side facing the neighbour, with a
      // trail down it, and an invisible `type` rectangle across it — the transition.
      opening: {
        type: 'area_exit',
        width: 4,
        // Tiles of forest kept between two openings' corridors, anywhere along them.
        spacing: 6,
        // Bearings tried, in degrees off the one straight at the neighbour, until one fits (clear of the
        // other openings and of water, and leaving the border shut). A bearing picks the side — the
        // nearest of the four — and where along it the corridor runs.
        sweep: [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 75, -75, 90, -90],
        // The trigger: `depth` tiles thick, `inset` tiles out past the corridor's mouth (its first row
        // clear of the playable area in every lane). It spans the corridor, plus up to `flank` tiles
        // into the trees either side — the first of these that leaves the border shut, since a cut
        // through the lattice can leave a crown pocket running alongside it. Overlapping a tree is
        // harmless; the player only ever touches the part they can stand in.
        trigger: { inset: 2, depth: 2, flank: [0, 1, 2, 3] },
        // Tiles inside the playable edge, down the corridor's middle, that a player coming in lands on.
        arrival: 2,
        // The trail: `width` lanes down the corridor's middle, from `inward` tiles inside the playable
        // edge out to the end of the ground (never over water). Gravel where dirt can't go (a desert).
        path: { width: 2, inward: 7, material: Material.DIRT, desertMaterial: Material.GRAVEL },
        // The flanks' dressing (`dressOpenings`): trees and bushes on every free cell within `reach`
        // tiles of a corridor, so the cut reads `width` wide however many lattice clusters it took out.
        dressing: { reach: 4 },
      },
    },
  },

  // Texture for the full ground tiles. Each material sheet carries four variants of its CENTER tile
  // (row 3, drawn by tools/generate-ground-tiles), and every CENTER cell on a chunk's ground layers is
  // swapped for one of them — or left plain — by `weights`: [plain, variant 1, 2, 3, 4]. Chosen by a
  // hash of the world tile at build time, never at runtime, and LAST of all the passes, so nothing
  // that reads a tile as "full dirt" or "full grass" ever sees a variant. Edges are never varied.
  groundVariants: {
    // Water's variants #3 and #4 ANIMATE — their frames ship on a separate sheet, played at runtime
    // by TileCullingSystem; the map only stores the frame-0 gid, the same as for a still variant.
    materials: [Material.GRASS, Material.DIRT, Material.GRAVEL, Material.SAND, Material.FOREST_FLOOR, Material.WATER],
    weights: [0.20, 0.30, 0.166, 0.20, 0.134],
    salt: 8800,
  },

  // Layer 2 — dirt / gravel / water blobs and paths.
  groundOverlay: {
    // Organic blotches, per material. `frequency` is the noise scale (smaller =
    // larger, smoother patches) and `threshold` the fraction of the noise range
    // that becomes material (higher = more coverage).
    patches: [
      // Thresholds are calibrated for the TWO-octave `groundNoise`, whose values
      // cluster nearer 0.5 than a single octave's — retune them if the octave
      // weighting changes, or coverage collapses.
      { material: Material.DIRT, frequency: 0.10, threshold: 0.44, noiseOffset: 300 },
      { material: Material.GRAVEL, frequency: 0.12, threshold: 0.36, noiseOffset: 700 },
      { material: Material.WATER, frequency: 0.05, threshold: 0.31, noiseOffset: 1100 },
    ],
    // Blobs smaller than this are erased rather than drawn. A 1-2 tile speckle
    // reads as noise, not as terrain, and rounding it produces mush.
    minFeatureSize: 6,
    // Narrowest a patch or path may be, in tiles. Must be >= 2: a 1-tile-wide
    // run is a "peninsula" that needs ragged edges on two OPPOSITE sides at once,
    // which no tile in the 15-tile sheet has, so it can only be drawn with a hard
    // seam down one bank. `enforceMinThickness` erases anything narrower.
    minThickness: 2,
    // Boundary roughening. Long axis-aligned edges are the tell-tale of a noise
    // threshold on a square grid (and of the square path brush); this perturbs the
    // outline with a high-frequency noise so it wobbles instead. Higher amplitude =
    // more wobble; frequency is the noise scale, and should stay high so the
    // wobble is per-tile rather than a slow bulge.
    edgeJitter: { amplitude: 0.5, frequency: 0.65, noiseOffset: 1900 },
    // Passes of the round/thicken cleanup. Each pass shaves protruding knobs and
    // fills single-tile notches, so more passes = rounder but smaller blobs.
    smoothPasses: 3,
    // Curvature smoothing (a 3×3 majority filter) — the main roundness control.
    // Each pass chamfers convex corners and fills concave dents while leaving
    // straight edges put, so more passes = rounder outlines at roughly constant
    // area. `threshold` is how many of the 9 neighbours must be material for a cell
    // to stay: 5 rounds aggressively, 6 is gentler.
    curvaturePasses: 4,
    curvatureThreshold: 5,
    // Tiles of grass kept between any two different overlay materials. Must be
    // >= 1: it is what guarantees every transition is material-over-grass, which
    // is what makes two ground layers sufficient.
    materialGap: 1,
    // The building block of every body of water: a `waterMinWidth`² square with its four corner
    // tiles cut off (`roundedStamp`). Every water cell must lie inside a fully-water stamp
    // (`enforceWaterMinWidth`), so a lake is a union of them. That rules out the 1-2 tile spikes and
    // channels a per-axis test lets through — and, because the stamp itself is chamfered, it rules
    // out a SQUARE corner too: at every convex corner one arm steps after a single tile, which the
    // corner and inner-corner tiles draw as a round. A plain square stamp left a right angle
    // wherever two straight shores met. The matching closing (`fillWaterNotches`) uses the same
    // stamp on the grass, so a notch into a lake is rounded the same way. Must be >= 4: at 3 the
    // stamp is a plus sign, whose 1-wide arms the tile sheet cannot draw.
    waterMinWidth: 4,
    // Smallest body of water a chunk keeps, as the side of a square: a pond survives only if it
    // holds one full `waterMinCore`² block of water (`eraseWaterWithoutCore`). Everything smaller
    // — the puddles a noise threshold scatters — goes back to grass, so a town has a few real
    // ponds rather than many specks. Must be >= `waterMinWidth`.
    waterMinCore: 5,
  },

  // Paths — walkable routes across the room.
  paths: {
    count: { min: 2, max: 4 },
    // Must stay >= groundOverlay.minThickness. A 1-wide path cannot be ragged on
    // BOTH banks — that needs a tile with two opposite transparent edges, which the
    // 15-tile sheet does not contain — so it would draw with a hard seam down one
    // side. Painting one anyway just gets it erased by enforceMinThickness.
    width: { min: 2, max: 3 },
    material: [Material.DIRT, Material.GRAVEL],
    curveStrength: 0.3,
    curveSegments: 10,
  },

  // Layer 2, inside the town — the ground a STRUCTURE lays for itself.
  //
  // The patches and paths above are noise that knows nothing about the town, and that used to be
  // visible: a blob would floor half a compound's courtyard, run straight out through its wall and
  // keep going into the field or the next compound. A walled yard only reads as a yard if its
  // surface is ITS OWN, so every enclosure is now surfaced from its own footprint and the free-form
  // paint is clipped out of that footprint and a band around it. See `planStructureGround`.
  structureGround: {
    // ONE material per enclosure, never two — a second would put a material boundary INSIDE a
    // courtyard, where there is no room for the grass gap it would need. Gravel is the common case
    // because a walled lot is a paved lot; dirt reads as a pen or a yard nobody surfaced.
    floorMaterials: [Material.GRAVEL, Material.DIRT],
    floorWeights: [0.65, 0.35],

    // Tiles of bare grass kept around a floored footprint, and the entire proof that the grass-gap
    // invariant still holds: inside the band every cell is floor or grass, so a FOREIGN material can
    // only exist outside it, at least `apron + 1` tiles from the nearest floor cell against a
    // `groundOverlay.materialGap` of 1. Must stay >= that gap. 2 matches `wallCompounds.spacing`, so
    // the clean band is exactly the clearance a compound already keeps around itself.
    apron: 2,
    // A pen gets the 1-tile ring it already reserves instead. A pen is 4-6 tiles across, and a
    // 2-tile apron round one would scrub a bigger hole in the ground than the pen covers.
    fenceApron: 1,

    // Worn edge. A courtyard floored to a perfect rectangle reads as a stamp, so cells within
    // `depth` of the footprint's edge are nibbled away wherever a high-frequency noise falls below
    // `chance` — ragged along the inside of the wall, untouched in the middle.
    //
    // Noise rather than `rng()`, so wear is a property of the PLACE: re-rolling one compound's size
    // does not re-roll every other compound's edges with it.
    //
    // Compounds only. A 4-6 tile pen and a 3x2 door apron are at `groundOverlay.minFeatureSize`
    // already, so nibbling one just gets the whole thing erased by the clean-up.
    edgeWear: { chance: 0.33, depth: 2, frequency: 0.6, noiseOffset: 5300 },

    // Chance a building's door gets a patch of ground in front of it — the ground worn by people
    // using the door. Buildings have solid roofs and need no floor of their own; this is the only
    // ground they lay. Skipped where there is floor already (a building in a courtyard needs no
    // apron of its own), and never worn, since 3x2 is exactly `minFeatureSize`.
    doorApronChance: 0.5,
    doorApron: { w: 3, h: 2 },

    // Tiles of margin around the water the structural passes must keep out of. Layer 2 does not
    // exist when a compound picks its spot, so "is this water?" is answered from the biome plan and
    // the patch noise — both pure functions of position — and this is the slack covering the tile or
    // two the clean-up chain moves a water edge. Correctness does not rest on it: a floor forces any
    // water that still lands under a structure back to grass. What it buys is that a lake or a river
    // is never the thing that gets scrubbed.
    //
    // 1, not 2, and the pass itself explains why: the pre-image already covers far more than the
    // finished water does, and each structure keeps its own `spacing` clear of it on top — so the real
    // margin is 3 tiles. At 2 the reserved area grew enough to cost a fifth of the compounds and a
    // third of the buildings their spot.
    waterClearance: 1,
  },

  // Interactables
  interactables: {
    containersPerRoom: { min: 40, max: 60 },
    containerTypes: ['wooden_barrel', 'metal_barrel', 'wooden_crate', 'metal_crate', 'metal_box'],
    containerWeights: [0.3, 0.15, 0.3, 0.15, 0.1],
    signsPerRoom: { min: 2, max: 4 },
    fenceEnclosures: { min: 3, max: 5 },
  },

  // Buildings — square shells stamped from the `building-and-door` nine-slice.
  //
  // Square and at least 3×3 because that is the smallest footprint the nine-slice can
  // draw: every cell of a 3×3 is a corner or an edge, and anything larger just repeats
  // the middle row and column. There are no interiors yet, so the roof fill is solid
  // and a door is decoration — the tile that marks where an entrance will go.
  buildings: {
    perRoom: { min: 2, max: 5 },
    size: { min: 3, max: 7 },
    // Free tiles kept around a building, so two never share a wall and the player can
    // always walk round one.
    spacing: 2,
    doorChance: 0.65,
    // Chance a building gets a second storey: one extra row of facade below the roof. See
    // `placeBuildings` for why that row is the south-wall piece repeated.
    twoStoreyChance: 0.35,
  },

  // Walled compounds — large rectangular enclosures of the `walls` autotile: a parking
  // lot, a yard fenced off in concrete, the alley between two of them.
  //
  // These replaced the free-floating horizontal wall runs that used to be scattered here.
  // A lone straight strand in the middle of a field reads as a generator artefact, because
  // nothing in a real town builds a wall that encloses nothing; a wall is only ever there
  // to keep something in or out. So the unit of generation is an ENCLOSURE, and every wall
  // tile belongs to one.
  //
  // Rectangles only, and never a circle or a blob — a poured-concrete boundary follows a
  // property line. The deviation is a CORNER CUT (`cornerCutChance`), the one irregularity
  // that stays rectilinear, and the autotile already has the step pieces to draw it since
  // the map perimeter descends in the same staircase.
  wallCompounds: {
    perRoom: { min: 3, max: 6 },
    // Large, so the inside is usable space rather than a box. Squarish: `aspectSkew` is the
    // most either side may deviate from the other, in tiles.
    size: { min: 10, max: 20 },
    aspectSkew: 4,
    // Entrances. Long walls, small openings — so a few short gaps per compound, never one
    // wide enough to read as a missing wall. Kept `cornerClearance` tiles clear of the
    // corners, or the enclosure loses its shape.
    //
    // Weighted rather than a uniform range: one or two ways in is what a yard has, and a
    // third opening starts to read as a wall with pieces missing, so it stays rare.
    gapCounts: [1, 2, 3],
    gapCountWeights: [0.45, 0.45, 0.1],
    gapLength: { min: 2, max: 4 },
    cornerClearance: 3,
    // How much of one corner is squared off, in tiles, when a compound takes the cut.
    cornerCutChance: 0.35,
    cornerCut: { min: 3, max: 6 },
    // Per-corner chance of a shallow staircase instead of a square turn, and how deep it
    // goes. Shallow on purpose — this is a rounded-off corner, not a chamfer.
    cornerRounding: { chance: 0.4, depth: { min: 1, max: 2 } },
    // Free tiles kept around a compound, so two never share a wall — the gap between a
    // pair of them is what makes an alley.
    spacing: 2,
  },

  // Mounted guns (`MountedWeaponSystem` in the game), written to a map's `mountedWeapons`. Meant for
  // military bases; until the generator has those, a walled compound's courtyard stands in — the
  // closest thing to a fortified yard. Rare on purpose: each compound rolls `chancePerCompound`, and
  // a chunk holds at most `maxPerRoom`. `type` is a `MountedWeaponId`. The gun needs a clear
  // (2 * `clearance` + 1)-square of open ground (its base, the gunner, room to step off) and keeps
  // `keepClearRadius` from the spawn, the boss, doors and crates; trees then keep clear of it.
  // Rolled from its own seeded stream (`seedSalt`), so turning this on or retuning it re-rolls
  // nothing else on the map.
  mountedWeapons: {
    type: 'mounted_50cal',
    chancePerCompound: 0.06,
    maxPerRoom: 1,
    clearance: 1,
    keepClearRadius: 3,
    seedSalt: 0x50ca1,
  },

  // Layer 3 — non-collider cosmetics. Only rocks exist as V2-era art so far.
  decor: {
    rockGid: 3205,
    density: 0.04,
    clusterChance: 0.4,
    clusterSize: { min: 2, max: 4 },
  },

  // The links between chunks. `doorType`, `minSeparation` and `minDoorGap` are a WALL
  // chunk's doors: every door faces SOUTH — that is the only door art there is — and so needs floor
  // below it, which puts all of a wall chunk's links on the ring's NORTH arc (`doorwayRingCells`). A
  // forest chunk's links are openings on any side (`border.forest.opening`), with no key.
  connections: {
    // KEYLESS, like a forest trail: a link between chunks is the way back as well as the way on, and
    // nothing places a key in the world — a keyed door here let a player in by a trail and never out.
    // A wooden door is smashed open by hand, and draws the same south-facing door art.
    // `verify-maps.mjs` asserts no link between chunks needs a key.
    doorType: 'wooden_door',
    // An extra (loop) link, on top of the spanning tree, is considered only between chunks whose
    // footprints are at most this many empty tiles apart — so loops close within a region, and a
    // second road between two regions never appears.
    maxLoopGap: 10,
    // Columns kept between two doors on the same arc, so a room with three links reads as three
    // gates rather than as one long hole. A PREFERENCE — relaxed when the arc is too short for it,
    // since losing a connection is worse than crowding one.
    minSeparation: 6,
    // Columns between two doors on the SAME ROW, as a hard floor. Below 3, the run pieces
    // `squareDoorwayFlanks` writes would land on a neighbouring door and bury it under solid wall.
    // Unlike `minSeparation` this is never relaxed — a dropped link is recoverable, a door silently
    // replaced by wall is not.
    minDoorGap: 3,
  },

  // Indoor rooms — the interiors behind building doors.
  //
  // A room is a floor rectangle inside a closed wall perimeter, with a door back to its parent and
  // sometimes one deeper in, so the graph of overworld chunk -> building -> room -> nested room is
  // exercised end to end. The perimeter is uniform and there is no interior subdivision yet.
  interiors: {
    size: { min: 10, max: 16 },

    // The wall perimeter — see `paintRoomPerimeter` and `INDOOR_WALLS`.
    perimeter: {
      // Floor tiles that must survive INSIDE the ring. The ring eats the outermost row and column
      // on all four sides, so a rolled size of N leaves an N-2 interior — and that interior still
      // has to hold two doors `doorSpacing` apart on the north run plus a spawn point clear of
      // them. 6 is that floor with a tile to spare; below it a room can roll small enough that a
      // door lands on a corner piece, where a wall tile would bury it.
      minInteriorSpan: 6,

      // EVERY WALL IS ONE TILE. A wall's sage side lives INSIDE its own cell (cap at y0-5, face at
      // y6-15), so one row is a complete wall with height — stacking extra face rows under it just
      // makes one enormous slab, which is not what the art is for.
      //
      // So the perimeter carries no depth variation, and there is deliberately none to add: the only
      // variation the ring can take is the per-cell shading roll on its side runs. A JOGGED
      // perimeter would need a band that turns north and the equivalent of the outdoor sheet's four
      // `step_*` pieces, and this sheet has neither — see `INDOOR_PIERS`. Room-to-room variety comes
      // from the interior layout below instead.
      sideRunAltChance: 0.5,
    },

    // INTERIOR LAYOUT — a hallway and the rooms either side of it.
    //
    // Built entirely from vertical PIERS, which is the one interior structure this sheet can express
    // cleanly and is exactly what the reference room does: a full-height wall broken by a gap, so
    // the two sides stay connected through it. Two piers give a corridor down the middle with a room
    // on each side; one gives a single partition.
    layout: {
      // Rooms narrow enough that a corridor plus a room either side would leave slivers get one
      // partition instead. Two piers need: floor, pier, corridor, pier, floor.
      minWidthForHallway: 13,
      corridorWidth: { min: 2, max: 3 },
      // Floor columns that must survive between a pier and the side wall, so a partition never
      // fences off a one-tile-wide strip.
      minSideRoomWidth: 3,
      // The passage through a pier. 2 is comfortable for a 12px-wide player; 1 would be a gap the
      // width of a single tile with wall either side, which snags.
      gapSize: { min: 2, max: 3 },
      // Rows the partitioned side room may be deep. Kept shallow so it reads as a room off the main
      // floor rather than as the room being halved — see `paintSideRoom`.
      sideRoomDepth: { min: 2, max: 3 },
    },

    // Free-standing columns — see `paintColumns`.
    columns: {
      count: { min: 0, max: 3 },
      // Open floor tiles that must surround a column on every side. 1 rather than 0 because a column
      // flush against a wall reads as a lump in it, and 1 rather than 2 because at 2 a typical room
      // has almost no qualifying cell left. Also what guarantees two columns are never adjacent, so
      // no pair can fence off a strip between them.
      clearance: 1,
    },

    // The DOORWAY threshold — the floor tile at the mouth of a passage through the perimeter, which is
    // how a room links to the one deeper in. It replaces what used to be a second south-facing door on
    // row 0: a threshold has no facing, so the passage can leave through the south wall OR either side
    // wall, and an east-west corridor can lead somewhere. See `openPerimeterPassage`.
    doorwayType: 'doorway',

    // Floor detail. 12% puts a wear mark on roughly one tile in eight, which reads as scattered
    // scuffing; at half the cells the marks land in a checker and read as a pattern instead.
    scuffChance: 0.12,
    // Total rooms across the whole world, counting nested ones. Building doors left over once it
    // is spent are sealed back up — see `attachBuildingInteriors`.
    maxTotal: 12,
    // Interiors any ONE chunk may claim. This is what makes the global cap fair: chunks are
    // generated in order and drain the same budget, so without a per-map limit the first few
    // chunks took all of it — the last three got nothing and, because every depth-1 room is
    // queued before any nested one is processed, NO nested room was ever reached. Capping per
    // chunk leaves headroom for the deeper rooms.
    maxPerMap: 1,
    // Chance a room also holds a door to a DEEPER room, and how deep the chain may go.
    // Depth 1 is a room off the street; depth 2 is the back room behind it.
    nestedChance: 0.45,
    maxDepth: 2,
    // Doors are smash-to-open rather than key-locked: a locked building would need a key drop
    // wired up to be enterable at all, and there is none yet.
    doorType: 'wooden_door',
    // Columns between the door back out and the door deeper in, so the two never touch.
    doorSpacing: 4,
  },

  // ───────────────────────────────────────────────────────────────────────────
  // BOSSES — authored placements, keyed by chunk index (0-based; chunk 0 is `001_overworld`).
  //
  // A boss is hand-assigned, not rolled: at most one per map, on a chosen tile, and it must
  // live HERE rather than in the map JSON, because the generator deletes and rewrites every
  // generated map file. Editing a placement into a generated file loses it on the
  // next run — this config is the only durable home for one.
  //
  // `type` is an `EnemyType` whose definition carries a `boss` block (see EnemyTypes.ts).
  // `offsetX` / `offsetY` are tiles from the map's own spawn point, so a boss sits a fixed
  // distance from where the player arrives however the terrain scattered this seed. The
  // generator searches outward from that tile for a valid one, and warns if it finds none.
  // ───────────────────────────────────────────────────────────────────────────
  bosses: {
    // TODO-DEV-TESTING: the Brute is pinned to the starting chunk so the fight is reachable
    // without crossing the map. Move or remove this once boss rooms are placed properly.
    0: { type: 'brute', offsetX: 8, offsetY: -6 },
  },

  // Optional cutscenes keyed by overworld map index. The scene plays once when that map is
  // entered, before its location card appears.
  cutscenes: {
    0: 'intro',
  },

  // Rings (in tiles) searched outward from a boss's requested tile for a valid placement.
  bossPlacementSearchRadius: 12,

  // Ambient
  ambientMusic: '/sfx/ambient/music/outdoor-night.mp3',
  ambientSounds: ['/sfx/ambient/oneshots/eerie-1.wav', '/sfx/ambient/oneshots/eerie-2.wav'],
};

// ─────────────────────────────────────────────────────────────────────────────
// DEFERRED — code kept for revival, not run in this pass
//
// Vehicles / military props are still out of scope for V2 because no V2 art exists
// for them yet. Rather than delete the working generation code, it is parked here.
// Buildings and the map border are LIVE again — see `placeBuildings` and
// `resolveWallGids`, both fed by the nine-slice sheets.
//
// VEHICLES / MILITARY PROPS — the multi-tile object sheets in
//    world/objects/*.json (humvee, tank, helicopter, shipping
//    container, sandbag wall, lmtv). Their placement pass is retained below as
//    the commented-out `placeVehicles`. They would be self-describing sheets with
//    their own firstgids, so they need no tilesets.json entry — only a name in the
//    map's `tilesets` array and a call from generateRoom. Read their objects the
//    way the biome does (`loadObjectCatalogue`): every cell carries its own
//    collider and depth, so there is no walk-behind row to special-case.
//
// (The map border is no longer deferred: a forest chunk's is its band of trees
// (`placeForestBorder`), a wall chunk's the ring drawn with real nine-slice wall pieces, one
// tile thick, picked per cell by `resolveWallGids`.)
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Seeded PRNG (mulberry32)
// ─────────────────────────────────────────────────────────────────────────────
function createRng(seed) {
  let s = seed | 0;
  return function () {
    s |= 0; s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const rngSeed = CONFIG.seed ?? Math.floor(Math.random() * 0xFFFFFFFF);
const rng = createRng(rngSeed);

function randInt(min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function randFloat(min, max) {
  return rng() * (max - min) + min;
}

function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function weightedPick(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

// ─────────────────────────────────────────────────────────────────────────────
// Value noise
// ─────────────────────────────────────────────────────────────────────────────
function createNoise2D() {
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  function hash(x, y) {
    return perm[(perm[((x % 256) + 256) % 256] + ((y % 256) + 256) % 256) & 255] / 255;
  }

  function lerp(a, b, t) {
    const s = t * t * (3 - 2 * t);
    return a + (b - a) * s;
  }

  return function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const v00 = hash(ix, iy);
    const v10 = hash(ix + 1, iy);
    const v01 = hash(ix, iy + 1);
    const v11 = hash(ix + 1, iy + 1);
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };
}

const noise = createNoise2D();

// Rotation applied before sampling noise for ground materials. Value noise is built
// on an integer lattice, so its iso-contours — and therefore every blob outline
// traced from a threshold — tend to run along the X and Y axes, which is what makes
// untreated patches look square. Sampling in a rotated frame tilts those contours
// off-grid so no long edge lines up with the tile grid. The angle is deliberately
// irrational-ish (not 30/45/60°) so the contours never re-align with the axes.
const NOISE_ROTATION = 0.4014; // ~23°
const NOISE_COS = Math.cos(NOISE_ROTATION);
const NOISE_SIN = Math.sin(NOISE_ROTATION);

/**
 * Two-octave rotated value noise in [0,1].
 *
 * The second octave, at double frequency and half weight, adds fine wobble to the
 * outline so a boundary never follows a single smooth contour for long. Combined
 * with the rotation above, this is what breaks up long straight edges — a single
 * octave of axis-aligned noise produces exactly the blocky, squared-off blobs this
 * replaces.
 */
function groundNoise(x, y, frequency, offset) {
  const rx = (x * NOISE_COS - y * NOISE_SIN) * frequency + offset;
  const ry = (x * NOISE_SIN + y * NOISE_COS) * frequency + offset;
  return noise(rx, ry) * (2 / 3) + noise(rx * 2 + 13.7, ry * 2 + 7.3) * (1 / 3);
}

// ─────────────────────────────────────────────────────────────────────────────
// World layout — chunk sizes, positions and links (`CONFIG.world`)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * What the layout needs to know about a `w`×`h` chunk, which its size alone decides: the wall ring
 * and the grass shell are built from map-local noise and nothing else, so this builds them exactly
 * as `generateRoom` will and reads off
 *
 * - `doorCapacity` — how many links it can hold. WALL: how many doors its north arc can always
 *   hold. A placed door rules out its own cell and every cell within `minDoorGap - 1` of it on that
 *   row, so per row at least `ceil(n / (2·gap - 1))` doors fit however `placeConnectionDoor` chooses
 *   them: a guarantee, not an estimate. FOREST: openings take any side, so per side as many corridors
 *   as fit `width + spacing` apart along the ring's radius — the straight middle of the side; past it
 *   `planOpenings` turns the corner onto the next side.
 * - `rows` / `rowAt` — the footprint, i.e. the non-empty `ground-base` cells: per row, the span
 *   `{ y, l, r }` from its first filled cell to its last (`rowAt` is the same, indexed by local y).
 *   A span is a superset of its row, so keeping spans apart keeps the real grass apart too.
 */
const chunkShapeCache = new Map();
function chunkShape(w, h, border) {
  const key = `${w}x${h}:${border}`;
  if (chunkShapeCache.has(key)) return chunkShapeCache.get(key);
  const baseLayer = createLayer(w, h, 0);
  const structureLayer = createLayer(w, h, 0);
  generateBaseAndPerimeter(baseLayer, structureLayer, w, h, border);

  let doorCapacity = 0;
  if (border === BorderKind.WALL) {
    const cells = doorwayRingCells(structureLayer, computeInterior(structureLayer, w, h), w, h);
    const perRow = new Map();
    for (const { y } of cells) perRow.set(y, (perRow.get(y) || 0) + 1);
    const blockedPerDoor = 2 * CONFIG.connections.minDoorGap - 1;
    for (const n of perRow.values()) doorCapacity += Math.ceil(n / blockedPerDoor);
  } else {
    const { width, spacing } = CONFIG.border.forest.opening;
    doorCapacity = Object.keys(SIDE_AXES).length * Math.max(1, Math.floor(ringBaseRadius(w, h) / (width + spacing)));
  }

  const rows = [];
  const rowAt = new Array(h).fill(null);
  for (let y = 0; y < h; y++) {
    let l = -1;
    let r = -1;
    for (let x = 0; x < w; x++) {
      if (baseLayer[idx(x, y, w)] === 0) continue;
      if (l < 0) l = x;
      r = x;
    }
    if (l < 0) continue;
    rowAt[y] = { y, l, r };
    rows.push(rowAt[y]);
  }

  const shape = { doorCapacity, rows, rowAt };
  chunkShapeCache.set(key, shape);
  return shape;
}

/** Rolls tried for a size before a region's `chunkSize` range is declared unusable. */
const SIZE_ROLL_LIMIT = 200;

/** A map size for a chunk rolled in `range` (grown by `chunkMapSize`) that holds at least `CONFIG.world.minDoorCapacity` links (`chunkShape`). */
function rollRoomSize(range, regionName, border) {
  for (let roll = 0; roll < SIZE_ROLL_LIMIT; roll++) {
    const rolled = { w: randInt(range.min, range.max), h: randInt(range.min, range.max) };
    const { w, h } = chunkMapSize(rolled.w, rolled.h);
    if (chunkShape(w, h, border).doorCapacity >= CONFIG.world.minDoorCapacity) return { w, h };
  }
  throw new Error(`region ${regionName}: no chunkSize in ${range.min}..${range.max} fits `
    + `${CONFIG.world.minDoorCapacity} links — widen or raise the range`);
}

/**
 * Whether two placed chunks' footprints keep at least `gap` empty tiles between them. Measured as
 * Chebyshev distance, so diagonal contact counts as touching. Only rows within `gap` of each other
 * can be too close, which keeps this cheap enough to run per placement candidate.
 */
function footprintsApart(a, b, gap) {
  // The bounding boxes alone already far enough apart: the common case, and free.
  const boxDx = Math.max(b.gx - (a.gx + a.w - 1), a.gx - (b.gx + b.w - 1));
  const boxDy = Math.max(b.gy - (a.gy + a.h - 1), a.gy - (b.gy + b.h - 1));
  if (Math.max(boxDx, boxDy) - 1 >= gap) return true;

  for (const ra of a.shape.rows) {
    const ya = a.gy + ra.y;
    for (let yb = ya - gap; yb <= ya + gap; yb++) {
      const rb = b.shape.rowAt[yb - b.gy];
      if (!rb) continue;
      const dx = Math.max(0, b.gx + rb.l - (a.gx + ra.r), a.gx + ra.l - (b.gx + rb.r));
      if (dx <= gap) return false;
    }
  }
  return true;
}

/** Empty tiles between two placed chunks' footprints, by the same measure; negative is overlap. */
function footprintGap(a, b) {
  let best = Infinity;
  for (const ra of a.shape.rows) {
    const ya = a.gy + ra.y;
    for (const rb of b.shape.rows) {
      const dy = Math.abs(b.gy + rb.y - ya);
      if (dy >= best) continue;
      const dx = Math.max(0, b.gx + rb.l - (a.gx + ra.r), a.gx + ra.l - (b.gx + rb.r));
      best = Math.min(best, Math.max(dx, dy));
    }
  }
  return best - 1;
}

function pointSegmentDistance(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSq));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/** Shortest distance between segments p1–p2 and q1–q2: zero when they cross. */
function segmentDistance(p1, p2, q1, q2) {
  const side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const crosses = side(p1, p2, q1) * side(p1, p2, q2) < 0 && side(q1, q2, p1) * side(q1, q2, p2) < 0;
  if (crosses) return 0;
  return Math.min(
    pointSegmentDistance(p1, q1, q2), pointSegmentDistance(p2, q1, q2),
    pointSegmentDistance(q1, p1, p2), pointSegmentDistance(q2, p1, p2));
}

/** Closest approach of segment p1–p2 to a barrier's centreline. */
function distanceToBarrier(p1, p2, barrier) {
  let distance = Infinity;
  for (let i = 1; i < barrier.points.length; i++) {
    distance = Math.min(distance, segmentDistance(p1, p2, barrier.points[i - 1], barrier.points[i]));
  }
  return distance;
}

/**
 * Whether a straight link between two world points passes through any barrier's band. A link is
 * judged as the line between the two chunks' centres — the line the world map implies — so a link
 * may round a barrier's end but never cut through it. Exported for `verify-maps.mjs`, which holds
 * the generated door graph to the same rule.
 */
export function linkCrossesBarrier(a, b, barriers = CONFIG.world.barriers) {
  return barriers.some((barrier) => distanceToBarrier(a, b, barrier) < barrier.width / 2);
}

/**
 * Whether any of a placed chunk's footprint reaches into a barrier's band. Spans are tested by
 * their cell centres with a tile of clearance, so no cell's square — even its corner — reaches in.
 */
function footprintInBarrier(chunk, barriers) {
  return barriers.some((barrier) => chunk.shape.rows.some(({ y, l, r }) => {
    const cy = chunk.gy + y + 0.5;
    const span = distanceToBarrier({ x: chunk.gx + l + 0.5, y: cy }, { x: chunk.gx + r + 0.5, y: cy }, barrier);
    return span < barrier.width / 2 + 1;
  }));
}

/** The 8 one-tile steps a chunk can take while compacting. */
const COMPACTION_STEPS = [
  { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 },
  { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
  { dx: -1, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1, dy: 1 },
];

/**
 * Steps every chunk one tile at a time toward its region's centre, all of them in turn, until none
 * can get closer without breaking `isValid`. Each move strictly shrinks one distance, so it ends.
 */
function compactTowardRegions(placed, distanceToCentreSq, isValid) {
  for (let moved = true; moved;) {
    moved = false;
    for (const chunk of placed) {
      const from = { gx: chunk.gx, gy: chunk.gy };
      let best = { ...from, distanceSq: distanceToCentreSq(chunk) };
      for (const { dx, dy } of COMPACTION_STEPS) {
        chunk.gx = from.gx + dx;
        chunk.gy = from.gy + dy;
        const d = distanceToCentreSq(chunk);
        if (d < best.distanceSq && isValid(chunk, placed)) best = { gx: chunk.gx, gy: chunk.gy, distanceSq: d };
      }
      chunk.gx = best.gx;
      chunk.gy = best.gy;
      if (best.gx !== from.gx || best.gy !== from.gy) moved = true;
    }
  }
}

/**
 * Lays the chunks out on the world map (`CONFIG.world`), in two stages per chunk.
 *
 * 1. **Sample.** In `CONFIG.rooms` order, each chunk rolls a size from its region's `chunkSize` and
 *    takes the first valid spot sampled from the region's disc whose straight line back to the
 *    region's centre crosses no barrier — so a chunk never starts on the wrong side of one.
 * 2. **Compact.** Then every chunk placed so far is pulled in toward its region's centre
 *    (`compactTowardRegions`), so the next one samples into open space rather than around
 *    scattered starting spots. Placing each chunk at the best spot as it came would put the first
 *    dead centre and ring the rest around it, a cluster three chunks wide; pulling them in
 *    together lets them meet in the middle instead. No `rng()` here, so it stays deterministic.
 *
 * Valid, at both stages, means the WHOLE footprint, grass margin included, keeps `intraRegionGap`
 * empty tiles from every chunk of its own region and `interRegionGap` from every other, and stays
 * out of every barrier's band. Those are hard rules: nothing is ever placed or moved unchecked, and
 * a chunk with no valid starting spot throws rather than landing somewhere arbitrary.
 */
function scatterRoomPositions(rooms) {
  const { regions, barriers, intraRegionGap, interRegionGap, placementAttempts } = CONFIG.world;
  const placed = [];
  const distanceSq = (chunk, center) => (chunk.gx + chunk.w / 2 - center.x) ** 2 + (chunk.gy + chunk.h / 2 - center.y) ** 2;
  const isValid = (chunk, others) => others.every((p) => p === chunk || footprintsApart(chunk, p,
    p.region === chunk.region ? intraRegionGap : interRegionGap)) && !footprintInBarrier(chunk, barriers);

  for (const [i, room] of rooms.entries()) {
    const region = regions[room.region];
    if (!region) throw new Error(`rooms[${i}] (${room.name}): unknown region "${room.region}"`);
    const border = borderKindOf(room);
    const { w, h } = rollRoomSize(region.chunkSize, region.name, border);
    const chunk = { region: room.region, gx: 0, gy: 0, w, h, shape: chunkShape(w, h, border) };

    let found = false;
    for (let attempt = 0; attempt < placementAttempts && !found; attempt++) {
      // Uniform over the disc: the square root keeps samples from bunching at the centre.
      const angle = rng() * Math.PI * 2;
      const radius = region.radius * Math.sqrt(rng());
      const centre = { x: region.center.x + Math.cos(angle) * radius, y: region.center.y + Math.sin(angle) * radius };
      chunk.gx = Math.round(centre.x - w / 2);
      chunk.gy = Math.round(centre.y - h / 2);
      found = !linkCrossesBarrier(centre, region.center, barriers) && isValid(chunk, placed);
    }
    if (!found) {
      throw new Error(`rooms[${i}] (${room.name}): no spot in region ${region.name} keeps its gaps — `
        + 'raise the region\'s radius, shrink its chunkSize, or move it away from its neighbours');
    }
    placed.push(chunk);
    compactTowardRegions(placed, (c) => distanceSq(c, regions[c.region].center), isValid);
  }

  // A region's disc reaching deep into a neighbour's can start a chunk on the far side of it, where
  // compaction strands it among the wrong cluster. Cheap to detect, and only the config can fix it.
  for (const [i, chunk] of placed.entries()) {
    const own = distanceSq(chunk, regions[chunk.region].center);
    const nearer = Object.entries(regions).find(([id, r]) => id !== chunk.region && distanceSq(chunk, r.center) < own);
    if (nearer) {
      throw new Error(`rooms[${i}] (${rooms[i].name}) ended up nearer ${nearer[1].name} than its own region `
        + `${regions[chunk.region].name} — shrink ${regions[chunk.region].name}'s radius or move the two apart`);
    }
  }

  return placed.map((p, i) => ({
    ...rooms[i],
    width: p.w,
    height: p.h,
    globalX: p.gx,
    globalY: p.gy,
    centerX: p.gx + p.w / 2,
    centerY: p.gy + p.h / 2,
    footprint: p,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Find connections — connect nearby rooms with doors (spanning tree + extra loops)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Links the chunks with doors. First a spanning tree, grown from chunk 0 by always adding the
 * outside chunk with the smallest footprint gap to one already in — so every chunk is reachable,
 * links stay inside a region wherever they can, and the one link joining two regions is their
 * closest pair. Then a few loops, only between chunks at most `maxLoopGap` apart.
 *
 * No link is ever drawn through a barrier (`linkCrossesBarrier`), which is what makes its two sides
 * meet only by going around. And no chunk gets more links than its `doorCapacity`: a link one side
 * can't place would be a one-way door, or for a tree edge a chunk cut off entirely.
 */
function findConnections(placedRooms) {
  const { maxLoopGap } = CONFIG.connections;
  const count = placedRooms.length;
  const connections = [];
  const degree = new Array(count).fill(0);
  const hasRoom = (i) => degree[i] < placedRooms[i].footprint.shape.doorCapacity;
  const link = (a, b) => {
    connections.push([a, b]);
    degree[a]++;
    degree[b]++;
  };

  const centre = (i) => ({ x: placedRooms[i].centerX, y: placedRooms[i].centerY });
  const gap = placedRooms.map((a) => placedRooms.map((b) => (a === b ? 0 : footprintGap(a.footprint, b.footprint))));
  const open = placedRooms.map((_, a) => placedRooms.map((_, b) => !linkCrossesBarrier(centre(a), centre(b))));

  const connected = new Set([0]);
  const remaining = new Set(placedRooms.map((_, i) => i).slice(1));

  while (remaining.size > 0) {
    let bestGap = Infinity;
    let bestFrom = -1, bestTo = -1;

    for (const from of connected) {
      if (!hasRoom(from)) continue;
      for (const to of remaining) {
        if (open[from][to] && gap[from][to] < bestGap) {
          bestGap = gap[from][to];
          bestFrom = from;
          bestTo = to;
        }
      }
    }

    if (bestTo < 0) {
      const cutOff = [...remaining].map((i) => placedRooms[i].name).join(', ');
      throw new Error(`findConnections: ${cutOff} can't be reached — every route in is blocked by a `
        + 'barrier or a chunk with no free door; shorten a barrier or move a region');
    }
    link(bestFrom, bestTo);
    connected.add(bestTo);
    remaining.delete(bestTo);
  }

  // Add extra connections for loops
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (gap[i][j] <= maxLoopGap && rng() < 0.3 && open[i][j] && hasRoom(i) && hasRoom(j)) {
        const exists = connections.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
        if (!exists) link(i, j);
      }
    }
  }

  return connections;
}

// ─────────────────────────────────────────────────────────────────────────────
// World biome — lakes, rivers and forests that span chunks (`CONFIG.biome`)
//
// `planBiome` is the only part that draws from `rng()`: it fixes where each feature is. Everything
// after it is a pure function of a world tile — `biomeCellAt` — built from noise and `cellHash`, so
// the answer for a tile never depends on who asks or in what order. That is what lets a chunk take
// exactly the slice of a lake that the world map draws around it, with no seam to reconcile.
// ─────────────────────────────────────────────────────────────────────────────

// ── Biome objects ─────────────────────────────────────────────────────────────
//
// Every tree, stump, bush, rock and log comes from the object sheets in `tiles/objects/static/`,
// read at start-up into OBJECT_CATALOGUE — no gid is written down here. An object is a w×h rectangle
// of cells, one gid each, all on the single `objects` layer, so two objects can never share a cell
// and an object is placed whole or not at all. Its FOOTPRINT is the cells its collider covers (a
// tree's trunk foot, a cluster's bottom 2×2, a log's whole length); every other cell is crown,
// which the player walks under — each cell carries the foot's box in its own coordinates, so a
// crown sorts and collides at its trunk with nothing added here. An object's FOOT is the
// bottom-left footprint cell, and its cells are offsets (`dx`, `dy`) from it.
//
// Placement is one pass per `ObjectRole` over that role's grid (`CONFIG.biome.objects.grids`): a
// block's candidate — whether there is one, where its foot is, which object — is hashed from the
// block and judged on world-tile facts only (region, forest, the caller's footing), so a chunk and
// the world-map gaps draw the same candidates (`biomeObjectCandidates`). Each caller then keeps a
// candidate only if its whole rectangle is free on the ground it has; earlier roles win.

/** Pixel size of a map cell — object sheets are cut at the same size. */
const CELL_PX = 16;
const OBJECT_SHEET_DIR = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');

/** Whether a tile's `solid` (true, a box, or a list of boxes) blocks part of its OWN cell. */
function solidCoversCell(solid) {
  if (solid === true) return true;
  if (!solid) return false;
  return [solid].flat().some((b) => b.x < CELL_PX && b.x + b.width > 0 && b.y < CELL_PX && b.y + b.height > 0);
}

/** A tile's `solid` (true, a box, or a list of boxes) as a list of `{ x, y, width, height }` boxes in its cell's pixels. */
function colliderBoxes(solid) {
  if (solid === true) return [{ x: 0, y: 0, width: CELL_PX, height: CELL_PX }];
  return solid ? [solid].flat() : [];
}

/**
 * Gid → collider boxes for every self-describing object sheet in `tiles/objects/static/` — the
 * biome's, `walls`, `building-and-door` — exactly as the engine reads them (a tile's `solid`, in its
 * own cell's pixels). What the forest border's closure is checked against (`borderLeakTest`).
 */
const OBJECT_TILE_COLLIDERS = new Map();
for (const file of readdirSync(OBJECT_SHEET_DIR).filter((f) => f.endsWith('.json'))) {
  const sheet = JSON.parse(readFileSync(join(OBJECT_SHEET_DIR, file), 'utf-8'));
  if (!sheet.objects || !sheet.firstgid) continue;
  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      const boxes = colliderBoxes(tile.solid);
      if (boxes.length > 0) OBJECT_TILE_COLLIDERS.set(tile.gid, boxes);
    }
  }
}

/**
 * Reads every object of the `CONFIG.biome.objects.sheets` sheets and classifies it by `kinds`.
 * Each entry: `name`, `sheet`, `role`, `family`, `size`, `footings`, `w`/`h` in cells, `cells` —
 * `{ dx, dy, gid, blocks }` from the foot, `blocks` true on footprint cells — and `boxes`, its
 * collider boxes in pixels from the foot cell's top-left corner. Throws on a name no
 * kind matches, an unknown family, a hole in an object's rectangle, or an object with no footprint,
 * so new art can't be half-wired.
 */
export function loadObjectCatalogue() {
  const { sheets, kinds } = CONFIG.biome.objects;
  const families = new Set(Object.values(Flora));
  const catalogue = [];
  for (const sheetName of sheets) {
    const sheet = JSON.parse(readFileSync(join(OBJECT_SHEET_DIR, `${sheetName}.json`), 'utf-8'));
    if (sheet.name !== sheetName) throw new Error(`${sheetName}.json is named "${sheet.name}" — the tilesets entry must match the file`);
    for (const [name, object] of Object.entries(sheet.objects)) {
      const kind = kinds.find((k) => k.match.test(name));
      if (!kind) throw new Error(`${sheetName}: no CONFIG.biome.objects.kinds rule matches object "${name}"`);
      const groups = name.match(kind.match).groups ?? {};
      const family = kind.family ?? groups.family;
      if (!families.has(family)) throw new Error(`${sheetName}: "${name}" is family "${family}", not a Flora value`);
      const raw = Object.values(object.tiles).map((t) => ({
        cx: t.position.x / sheet.tileWidth - object.position.x,
        cy: t.position.y / sheet.tileHeight - object.position.y,
        gid: t.gid,
        blocks: solidCoversCell(t.solid),
        solid: t.solid,
      }));
      const { x: w, y: h } = object.size;
      const seen = new Set(raw.map((c) => c.cy * w + c.cx));
      if (raw.length !== w * h || seen.size !== w * h || raw.some((c) => c.cx < 0 || c.cy < 0 || c.cx >= w || c.cy >= h)) {
        throw new Error(`${sheetName}: "${name}" does not fill its ${w}x${h} cells exactly once`);
      }
      const footprint = raw.filter((c) => c.blocks);
      if (footprint.length === 0) throw new Error(`${sheetName}: "${name}" has no cell its collider covers`);
      const footY = Math.max(...footprint.map((c) => c.cy));
      const footX = Math.min(...footprint.filter((c) => c.cy === footY).map((c) => c.cx));
      const cells = raw.map((c) => ({ dx: c.cx - footX, dy: c.cy - footY, gid: c.gid, blocks: c.blocks }));
      // Every cell carries the same boxes in its own pixels, so the foot cell's are the object's,
      // measured from the foot cell's top-left corner.
      const boxes = colliderBoxes(raw.find((c) => c.cx === footX && c.cy === footY).solid);
      catalogue.push({
        name, sheet: sheetName, role: kind.role, family, size: kind.size ?? groups.size ?? null,
        footings: kind.footings, w, h, cells, boxes,
        minDx: -footX, maxDx: w - 1 - footX, minDy: -footY, maxDy: h - 1 - footY,
      });
    }
  }
  return catalogue;
}

/** Every biome object, from the sheets. Also read by `verify-maps.mjs`, which checks maps against it. */
export const OBJECT_CATALOGUE = loadObjectCatalogue();
const OBJECTS_BY_ROLE = Object.fromEntries(Object.values(ObjectRole).map((role) => [role, OBJECT_CATALOGUE.filter((o) => o.role === role)]));
/** Tallest object in the catalogue, in cells — how far below an area a foot can still reach into it. */
const MAX_OBJECT_H = Math.max(...OBJECT_CATALOGUE.map((o) => o.h));
/** Widest, likewise for feet left of an area. */
const MAX_OBJECT_W = Math.max(...OBJECT_CATALOGUE.map((o) => o.w));

/** Each role's grid with its band cycle's prefix sums, so a band's rows are a lookup. */
const OBJECT_GRIDS = Object.fromEntries(Object.values(ObjectRole).map((role, n) => {
  const grid = CONFIG.biome.objects.grids[role];
  const starts = [0];
  for (const h of grid.bands) starts.push(starts[starts.length - 1] + h);
  // A salt per role, so two grids' rolls are independent.
  return [role, { ...grid, starts, period: starts[grid.bands.length], salt: 16 + n * 8 }];
}));

/**
 * Px between the left / right edge of an object's footprint cells and its collider boxes — the
 * half-slot it leaves beside it when another object stands in the next column.
 */
function sideInsets(object) {
  const feet = object.cells.filter((c) => c.blocks);
  const x0 = Math.min(...object.boxes.map((b) => b.x));
  const x1 = Math.max(...object.boxes.map((b) => b.x + b.width));
  return {
    left: x0 - Math.min(...feet.map((c) => c.dx)) * CELL_PX,
    right: (Math.max(...feet.map((c) => c.dx)) + 1) * CELL_PX - x1,
  };
}

/**
 * Each region's forest-border lattice (`CONFIG.border.forest.regions`) with its band cycle's prefix
 * sums, like `OBJECT_GRIDS`, and its cluster POOLS: `pools[parity][height]`, the clusters a column of
 * that parity may stand in a band of that height.
 *
 * Two clusters side by side seal only if the slot between their boxes — one's right inset plus the
 * other's left — is narrower than the player. The sheets' boxes are each four trunks' bounding box,
 * so their insets are 5-6 px and two 6s make a 12 px slot, exactly a player. So the columns
 * alternate: odd columns are TIGHT (both insets ≤ ⌊slot / 2⌋) and even ones WIDE (≤ the rest), and
 * any neighbouring pair sums to at most `player.w - 1`. Read from the boxes, so a re-cut sheet
 * changes who qualifies with no edit here; a region whose families leave a pool empty throws.
 */
const BORDER_LATTICE = Object.fromEntries(Object.entries(CONFIG.border.forest.regions).map(([region, spec], n) => {
  const { player, columnWidth } = CONFIG.border.forest;
  const starts = [0];
  for (const h of spec.bands) starts.push(starts[starts.length - 1] + h);
  const slot = player.w - 1;
  const tight = Math.floor(slot / 2);
  const limits = [slot - tight, tight];
  const pools = limits.map((limit, parity) => Object.fromEntries(spec.bands.map((h) => {
    const pool = OBJECTS_BY_ROLE[ObjectRole.CLUSTER].filter((o) => o.h === h && o.w === columnWidth
      && (spec.families[o.family] ?? 0) > 0 && Math.max(sideInsets(o).left, sideInsets(o).right) <= limit);
    if (pool.length === 0) {
      throw new Error(`border.forest.regions.${region}: no ${Object.keys(spec.families).join('/')} cluster ${h} tall `
        + `has both side insets ≤ ${limit}px for the ${parity ? 'tight' : 'wide'} columns — add a family or drop that band height`);
    }
    return [h, pool];
  })));
  if (!(spec.shift > 0 && spec.shift < starts[spec.bands.length])) throw new Error(`border.forest.regions.${region}: shift must be inside one band cycle`);
  const edgePool = OBJECT_CATALOGUE.filter((o) => (o.role === ObjectRole.TREE || (o.role === ObjectRole.SCATTER && o.family === Flora.BUSH))
    && (spec.edge[o.family] ?? 0) > 0);
  if (edgePool.length === 0) throw new Error(`border.forest.regions.${region}.edge: no single tree or bush of those families`);
  return [region, { ...spec, starts, period: starts[spec.bands.length], pools, edgePool, salt: 101 + n * 8 }];
}));

/** Band `index` of `grid`: its top tile row and height. Bands repeat `grid.bands` down the world. */
function gridBand(grid, index) {
  const n = grid.bands.length;
  const cycle = Math.floor(index / n);
  const j = index - cycle * n;
  return { top: cycle * grid.period + grid.starts[j], h: grid.bands[j] };
}

/** The index of `grid`'s band holding tile row `y`. */
function gridBandAt(grid, y) {
  const cycle = Math.floor(y / grid.period);
  const r = y - cycle * grid.period;
  let j = 0;
  while (grid.starts[j + 1] <= r) j++;
  return cycle * grid.bands.length + j;
}

/** A key of `weights` (an object of key → weight) among `keys`, by `roll` in [0, 1); null if none weigh. */
function weightedKey(weights, keys, roll) {
  const total = keys.reduce((sum, k) => sum + (weights[k] ?? 0), 0);
  if (total <= 0) return null;
  let left = roll * total;
  for (const k of keys) {
    left -= weights[k] ?? 0;
    if (left < 0) return k;
  }
  return keys[keys.length - 1];
}

/** The region whose chunk centre is nearest world tile (x, y) — whose `flora` grows there. */
function regionAt(biome, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const seed of biome.regionSeeds) {
    const d = (seed.x - x - 0.5) ** 2 + (seed.y - y - 0.5) ** 2;
    if (d < bestD) { bestD = d; best = seed.region; }
  }
  return best;
}

function inAnyForest(biome, x, y) {
  return biome.forests.some((f) => isForest(f, x, y));
}

/**
 * The candidate object of block `bx` in band `band` of `role`'s grid, or null: `{ role, object,
 * x, y }` with (x, y) the foot's world tile. Pure in the block and `footingAt(x, y)` — the caller's
 * ground, since only it knows what its tiles hold — so the same block gives the same answer to
 * every caller that sees the same ground. Footing is checked here (it narrows which objects can
 * stand at the spot); everything about OTHER objects is the caller's.
 *
 * The variation index is `(bx + 2·(band & 1)) mod n`: it steps by one along a band, and by two
 * between neighbouring bands — which, with every other band staggered a tile, differs from both
 * blocks a staggered band overlaps. So for n ≥ 3 no block repeats its four neighbours' variation.
 */
function blockCandidate(biome, role, bx, band, footingAt) {
  const grid = OBJECT_GRIDS[role];
  const { top, h } = gridBand(grid, band);
  const left = bx * grid.w + (grid.stagger && (band & 1) ? 1 : 0);
  const salt = biome.treeSalt + grid.salt;
  // The chance roll, region and forest are the block's, read at its first hashed spot; if the
  // ground there holds nothing of this role, the block's other spots are tried in a fixed order.
  const spots = grid.spot.cols * grid.spot.rows;
  const first = Math.floor(cellHash(bx, band, salt + 1) * spots);
  const spotAt = (k) => {
    const s = (first + k) % spots;
    return { x: left + (s % grid.spot.cols), y: top + h - 1 - Math.floor(s / grid.spot.cols) };
  };
  const spec = CONFIG.biome.objects.flora[regionAt(biome, spotAt(0).x, spotAt(0).y)]?.[role];
  if (!spec) return null;
  const forest = inAnyForest(biome, spotAt(0).x, spotAt(0).y);
  if (cellHash(bx, band, salt) >= (forest ? spec.forest : spec.open)) return null;

  let x = 0;
  let y = 0;
  let pool = [];
  for (let k = 0; k < spots && pool.length === 0; k++) {
    ({ x, y } = spotAt(k));
    pool = OBJECTS_BY_ROLE[role].filter((o) => (spec.families[o.family] ?? 0) > 0
      && (!grid.exactHeight || o.h === h)
      && x + o.minDx >= left && x + o.maxDx <= left + grid.w - 1 - grid.gutter
      && y + o.minDy >= top + grid.gutter && y + o.maxDy <= top + h - 1
      && o.cells.every((c) => !c.blocks || o.footings.includes(footingAt(x + c.dx, y + c.dy))));
  }
  if (pool.length === 0) return null;

  const family = weightedKey(spec.families, [...new Set(pool.map((o) => o.family))], cellHash(bx, band, salt + 3));
  const ofFamily = pool.filter((o) => o.family === family);
  const sizes = [...new Set(ofFamily.map((o) => o.size))];
  const size = spec.sizes
    ? weightedKey(spec.sizes, sizes, cellHash(bx, band, salt + 4))
    : sizes[Math.floor(cellHash(bx, band, salt + 4) * sizes.length)];
  if (size === null) return null;
  const variants = ofFamily.filter((o) => o.size === size);
  const n = variants.length;
  const object = variants[(((bx + 2 * (band & 1)) % n) + n) % n];

  if (grid.forestInset > 0) {
    const fp = object.cells.filter((c) => c.blocks);
    const d = grid.forestInset;
    for (let ty = y + Math.min(object.minDy, ...fp.map((c) => c.dy)) - d; ty <= y + object.maxDy + d; ty++) {
      for (let tx = x + Math.min(...fp.map((c) => c.dx)) - d; tx <= x + Math.max(...fp.map((c) => c.dx)) + d; tx++) {
        if (!inAnyForest(biome, tx, ty)) return null;
      }
    }
  }
  return { role, object, x, y };
}

/**
 * Every biome candidate that could put a cell in the world-tile rectangle [minX, maxX]×[minY, maxY],
 * role by role in `ObjectRole` order and row-major within a role — the order callers must keep them
 * in, so that where two candidates contest a cell the same one wins everywhere.
 */
function* biomeObjectCandidates(biome, minX, minY, maxX, maxY, footingAt) {
  for (const role of Object.values(ObjectRole)) {
    const grid = OBJECT_GRIDS[role];
    const lastBand = gridBandAt(grid, maxY + MAX_OBJECT_H - 1);
    for (let band = gridBandAt(grid, minY); band <= lastBand; band++) {
      const lastBx = Math.floor(maxX / grid.w);
      for (let bx = Math.floor((minX - MAX_OBJECT_W) / grid.w) - 1; bx <= lastBx; bx++) {
        const candidate = blockCandidate(biome, role, bx, band, footingAt);
        if (candidate) yield candidate;
      }
    }
  }
}

/**
 * Whether no cell within `clearance` tiles of `candidate`'s rectangle (its own cells excepted) is
 * `taken` — the role's `clearance`, which keeps a standalone object standalone.
 */
function clearOfOthers(candidate, taken) {
  const d = OBJECT_GRIDS[candidate.role].clearance;
  if (d <= 0) return true;
  const { object: o, x, y } = candidate;
  for (let ty = y + o.minDy - d; ty <= y + o.maxDy + d; ty++) {
    for (let tx = x + o.minDx - d; tx <= x + o.maxDx + d; tx++) {
      const own = tx >= x + o.minDx && tx <= x + o.maxDx && ty >= y + o.minDy && ty <= y + o.maxDy;
      if (!own && taken(tx, ty)) return false;
    }
  }
  return true;
}

/** A fixed pseudo-random value in [0, 1) for an integer tile and salt — `rng()` with no state. */
function cellHash(x, y, salt) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Fixes every biome feature in world tiles, from the laid-out chunks. Returns the plan that
 * `biomeCellAt` reads: the world `bounds` the terrain covers, and each lake, river and forest.
 * Must run after `findConnections` and before any chunk is generated, in that order in every
 * process that calls it — `gen-minimap.mjs` replays it through `planWorld` and gets the same plan
 * only because the `rng()` stream is in the same state.
 */
function planBiome(placedRooms) {
  const { margin, lakes: lakeCfg, rivers: riverCfg, forests: forestCfg } = CONFIG.biome;
  const bounds = {
    minX: Math.min(...placedRooms.map((r) => r.globalX)) - margin,
    minY: Math.min(...placedRooms.map((r) => r.globalY)) - margin,
    maxX: Math.max(...placedRooms.map((r) => r.globalX + r.width)) + margin,
    maxY: Math.max(...placedRooms.map((r) => r.globalY + r.height)) + margin,
  };
  const ringRadius = (r) => borderReach(r);
  const anywhere = () => ({ x: randFloat(bounds.minX, bounds.maxX), y: randFloat(bounds.minY, bounds.maxY) });

  const lakes = [];
  for (let n = 0; n < lakeCfg.count; n++) {
    const radius = randFloat(lakeCfg.radius.min, lakeCfg.radius.max);
    for (let attempt = 0; attempt < lakeCfg.attempts; attempt++) {
      const c = anywhere();
      // The lake's farthest possible shore, not its centre, keeps `ringClearance` off every wall ring.
      const reach = radius * (1 + lakeCfg.shapeNoise);
      const clearOfRings = placedRooms.every((r) => Math.hypot(c.x - r.centerX, c.y - r.centerY) >= ringRadius(r) + reach + lakeCfg.ringClearance);
      const clearOfLakes = lakes.every((l) => Math.hypot(c.x - l.x, c.y - l.y) >= l.radius + radius + 4);
      if (!clearOfRings || !clearOfLakes) continue;
      lakes.push({ x: c.x, y: c.y, radius, noiseOffset: randFloat(0, 1000) });
      break;
    }
  }
  if (lakes.length < lakeCfg.count) console.warn(`  biome: only ${lakes.length}/${lakeCfg.count} lakes found room`);
  if (riverCfg.count > 0 && lakes.length === 0) throw new Error('biome: rivers need a lake to run into, and none was placed');

  // A river starts on the world's rim and runs into its lake, routed around every wall ring.
  const rings = placedRooms.map((r) => ({ x: r.centerX, y: r.centerY, radius: ringRadius(r) }));
  const rivers = [];
  for (let n = 0; n < riverCfg.count; n++) {
    const lake = lakes[n % lakes.length];
    const t = rng();
    const side = randInt(0, 3);
    const start = [
      { x: bounds.minX + t * (bounds.maxX - bounds.minX), y: bounds.minY },
      { x: bounds.maxX, y: bounds.minY + t * (bounds.maxY - bounds.minY) },
      { x: bounds.minX + t * (bounds.maxX - bounds.minX), y: bounds.maxY },
      { x: bounds.minX, y: bounds.minY + t * (bounds.maxY - bounds.minY) },
    ][side];
    const noiseOffset = randFloat(0, 1000);
    const width = randInt(riverCfg.width.min, riverCfg.width.max);
    const points = routeRiver(bounds, rings, start, lake, width, noiseOffset);
    if (!points) {
      console.warn(`  biome: river ${n} found no course to its lake that keeps clear of every wall ring — dropped`);
      continue;
    }
    rivers.push({ points, width, lake, box: polylineBox(points, width / 2) });
  }

  const forests = [];
  const addForest = (centre) => forests.push({
    x: centre.x,
    y: centre.y,
    radius: randFloat(forestCfg.radius.min, forestCfg.radius.max),
    noiseOffset: randFloat(0, 1000),
  });
  for (const region of forestCfg.anchors) {
    const { center } = CONFIG.world.regions[region];
    addForest({ x: center.x + randFloat(-20, 20), y: center.y + randFloat(-20, 20) });
  }
  for (let n = 0; n < forestCfg.extra; n++) addForest(anywhere());
  const treeSalt = Math.floor(rng() * 0x7fffffff);

  // Drawn after everything above, so adding deserts moved no lake, river, forest or tree.
  const desertCfg = CONFIG.biome.deserts;
  const deserts = [];
  const addDesert = (centre) => deserts.push({
    x: centre.x,
    y: centre.y,
    radius: randFloat(desertCfg.radius.min, desertCfg.radius.max),
    noiseOffset: randFloat(0, 1000),
  });
  for (const roomIdx of desertCfg.anchors) {
    const room = placedRooms[roomIdx];
    if (!room) throw new Error(`biome: desert anchor ${roomIdx} is not a room index`);
    addDesert({ x: room.centerX, y: room.centerY });
  }
  for (let n = 0; n < desertCfg.extra; n++) addDesert(anywhere());

  // Not drawn from `rng()`: which region's flora grows on a tile is its nearest chunk's (`regionAt`).
  const regionSeeds = placedRooms.map((r) => ({ x: r.centerX, y: r.centerY, region: r.region }));

  return { bounds, lakes, rivers, forests, deserts, treeSalt, regionSeeds };
}

function isLakeWater(lake, x, y) {
  const dx = x + 0.5 - lake.x;
  const dy = y + 0.5 - lake.y;
  const reach = lake.radius * (1 + CONFIG.biome.lakes.shapeNoise);
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return false;
  const angle = Math.atan2(dy, dx);
  const wobble = noise(Math.cos(angle) * 2 + lake.noiseOffset, Math.sin(angle) * 2 + lake.noiseOffset) - 0.5;
  return Math.hypot(dx, dy) < lake.radius * (1 + wobble * 2 * CONFIG.biome.lakes.shapeNoise);
}

/** Bounding box of a polyline, grown by `pad` on every side. */
function polylineBox(points, pad) {
  return {
    minX: Math.min(...points.map((p) => p.x)) - pad,
    minY: Math.min(...points.map((p) => p.y)) - pad,
    maxX: Math.max(...points.map((p) => p.x)) + pad,
    maxY: Math.max(...points.map((p) => p.y)) + pad,
  };
}

/** Whether no point of the polyline comes within `keepOut(ring)` of a ring's centre. */
function polylineClearOfRings(points, rings, keepOut) {
  for (let i = 1; i < points.length; i++) {
    for (const ring of rings) {
      if (pointSegmentDistance(ring, points[i - 1], points[i]) < keepOut(ring)) return false;
    }
  }
  return true;
}

/** One round of Chaikin corner-cutting, ends pinned. */
function chaikin(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  out.push(points[points.length - 1]);
  return out;
}

const ROUTE_STEPS = [
  { dx: 1, dy: 0, cost: 1 }, { dx: -1, dy: 0, cost: 1 }, { dx: 0, dy: 1, cost: 1 }, { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: Math.SQRT2 }, { dx: 1, dy: -1, cost: Math.SQRT2 },
  { dx: -1, dy: 1, cost: Math.SQRT2 }, { dx: -1, dy: -1, cost: Math.SQRT2 },
];

/**
 * A river's course from `start` on the world's rim into `lake`, as a smooth polyline in world tiles,
 * that keeps the whole band — `width` wide — at least `ringClearance` tiles outside every wall ring.
 * Null if the lake cannot be reached that way.
 *
 * A* over world tiles, 8-connected, with every tile inside a ring's keep-out disc impassable — so the
 * river goes around a town rather than through its wall, and squeezes between two only where the gap
 * really holds it. Each step costs its length times `1 + meander · noise`, so the cheapest course
 * wanders instead of hugging the straight line. The goal is any lake tile outside every keep-out
 * disc: the river joins the lake where it meets it, which may not be the side facing the rim.
 *
 * The tile path is thinned to every `controlSpacing`-th tile and rounded with Chaikin's corner-cutting.
 * Smoothing only ever pulls a curve inside its control polygon, so it can cut a corner into a disc it
 * was skirting; the smoothed curve is therefore re-checked, and if it fails, the raw tile path — clear
 * by construction — is used instead. That backbone is then snaked (`snakeRiver`).
 */
function routeRiver(bounds, rings, start, lake, width, noiseOffset) {
  const { ringClearance, meander, meanderFrequency, controlSpacing } = CONFIG.biome.rivers;
  const keepOut = (ring) => ring.radius + width / 2 + ringClearance;
  const ox = Math.floor(bounds.minX);
  const oy = Math.floor(bounds.minY);
  const w = Math.ceil(bounds.maxX) - ox;
  const h = Math.ceil(bounds.maxY) - oy;
  const count = w * h;
  const centre = (i) => ({ x: ox + (i % w) + 0.5, y: oy + Math.floor(i / w) + 0.5 });

  const blocked = new Uint8Array(count);
  for (const ring of rings) {
    const r = keepOut(ring);
    for (let y = Math.max(0, Math.floor(ring.y - r - oy)); y <= Math.min(h - 1, Math.ceil(ring.y + r - oy)); y++) {
      for (let x = Math.max(0, Math.floor(ring.x - r - ox)); x <= Math.min(w - 1, Math.ceil(ring.x + r - ox)); x++) {
        if (Math.hypot(ox + x + 0.5 - ring.x, oy + y + 0.5 - ring.y) < r) blocked[y * w + x] = 1;
      }
    }
  }

  const clampX = (v) => Math.max(0, Math.min(w - 1, Math.floor(v - ox)));
  const clampY = (v) => Math.max(0, Math.min(h - 1, Math.floor(v - oy)));
  const startIdx = clampY(start.y) * w + clampX(start.x);
  if (blocked[startIdx]) return null;

  // Keep off the world's own edge, bar a mouth around the start: the open strip along the border
  // is otherwise the cheapest road anywhere, and a river drawn along it is half cut off.
  const edge = Math.ceil(width / 2 + CONFIG.biome.rivers.snake.amplitude);
  const mouth = edge * 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= edge && y >= edge && x < w - edge && y < h - edge) continue;
      const c = centre(y * w + x);
      if (Math.hypot(c.x - start.x, c.y - start.y) > mouth) blocked[y * w + x] = 1;
    }
  }
  const isGoal = (i) => isLakeWater(lake, ox + (i % w), oy + Math.floor(i / w));

  // A* — the heuristic is the straight-line distance to the lake's edge, admissible since no step
  // costs less than its length.
  const heuristic = (i) => {
    const c = centre(i);
    return Math.max(0, Math.hypot(c.x - lake.x, c.y - lake.y) - lake.radius * (1 + CONFIG.biome.lakes.shapeNoise));
  };
  const cost = new Float64Array(count).fill(Infinity);
  const from = new Int32Array(count).fill(-1);
  const closed = new Uint8Array(count);
  const heap = [];
  const push = (i, f) => {
    heap.push({ i, f });
    let k = heap.length - 1;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (heap[parent].f <= heap[k].f) break;
      [heap[parent], heap[k]] = [heap[k], heap[parent]];
      k = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };

  cost[startIdx] = 0;
  push(startIdx, heuristic(startIdx));
  let goal = -1;
  while (heap.length > 0) {
    const { i } = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (isGoal(i)) { goal = i; break; }
    const x = i % w;
    const y = (i - x) / w;
    for (const step of ROUTE_STEPS) {
      const nx = x + step.dx;
      const ny = y + step.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (blocked[ni] || closed[ni]) continue;
      const wander = 1 + meander * groundNoise(ox + nx, oy + ny, meanderFrequency, noiseOffset);
      const next = cost[i] + step.cost * wander;
      if (next < cost[ni]) {
        cost[ni] = next;
        from[ni] = i;
        push(ni, next + heuristic(ni));
      }
    }
  }
  if (goal < 0) return null;

  const tiles = [];
  for (let i = goal; i >= 0; i = from[i]) tiles.push(centre(i));
  tiles.reverse();
  // The rim point itself, so the river runs off the edge of the world rather than stopping short.
  const raw = [start, ...tiles];

  const control = raw.filter((_, k) => k % controlSpacing === 0 || k === raw.length - 1);
  const smooth = chaikin(chaikin(chaikin(control)));
  const spine = polylineClearOfRings(smooth, rings, keepOut) ? smooth : raw;
  return snakeRiver(spine, rings, keepOut, noiseOffset);
}

/** Tiles between the points a river's backbone is resampled to before it is snaked. */
const SNAKE_STEP = 2;

/**
 * Winds a river's backbone — clear of every ring, but long and nearly straight — into a snaking
 * course, by pushing each point sideways along the backbone's normal by a sine whose wavelength and
 * height both drift with noise (`CONFIG.biome.rivers.snake`), eased to nothing at both ends.
 *
 * Clearance is kept, not hoped for. Each point takes the largest share of its swing (1, ¾, ½, ¼, 0)
 * that keeps it `keepOut + 1` off every ring; that share is spread to its neighbours (a running
 * minimum) and then averaged, so a bend flattens smoothly as the river passes a town instead of
 * kinking — and since every neighbour's minimum already counts this point, the average can never
 * exceed what this point allows. The finished curve is re-checked segment by segment; if a corner
 * still clips a disc the whole swing is halved and retried, and the backbone is the last resort.
 */
function snakeRiver(spine, rings, keepOut, noiseOffset) {
  const { amplitude, wavelength, wavelengthNoise, taper } = CONFIG.biome.rivers.snake;

  // Resample by arc length, so the wave is measured in tiles rather than in control points.
  const pts = [spine[0]];
  let carry = 0;
  for (let i = 1; i < spine.length; i++) {
    const a = spine[i - 1];
    const b = spine[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let t = SNAKE_STEP - carry;
    while (t <= len) {
      pts.push({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len });
      t += SNAKE_STEP;
    }
    carry = len - (t - SNAKE_STEP);
  }
  pts.push(spine[spine.length - 1]);
  const n = pts.length;
  const total = (n - 1) * SNAKE_STEP;

  // The wave: phase advances by a wavelength that drifts with noise, and the height drifts too.
  const offset = new Float64Array(n);
  let phase = noise(noiseOffset, noiseOffset * 0.5) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const s = i * SNAKE_STEP;
    const drift = 1 + (noise(s * 0.015 + noiseOffset, noiseOffset + 31) - 0.5) * 2 * wavelengthNoise;
    phase += (Math.PI * 2 * SNAKE_STEP) / (wavelength * drift);
    const height = 0.55 + 0.45 * noise(s * 0.02 + noiseOffset + 77, noiseOffset + 53);
    const ease = Math.min(1, s / taper, (total - s) / taper);
    offset[i] = amplitude * height * Math.max(0, ease) * Math.sin(phase);
  }

  const normalAt = (i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  };
  const normals = pts.map((_, i) => normalAt(i));
  const pointClear = (p) => rings.every((ring) => Math.hypot(p.x - ring.x, p.y - ring.y) >= keepOut(ring) + 1);

  // Each point's allowed share of its swing, then spread and softened over `window` points.
  const window = Math.ceil(taper / SNAKE_STEP);
  const shares = [1, 0.75, 0.5, 0.25, 0];
  const allowed = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // No share at all where the backbone itself is inside the +1 margin — it is already clear of
    // the keep-out disc proper, so it stays where it is.
    allowed[i] = shares.find((f) => pointClear({
      x: pts[i].x + normals[i].x * offset[i] * f,
      y: pts[i].y + normals[i].y * offset[i] * f,
    })) ?? 0;
  }
  const spread = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 1;
    for (let j = Math.max(0, i - window); j <= Math.min(n - 1, i + window); j++) m = Math.min(m, allowed[j]);
    spread[i] = m;
  }
  const scale = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - window); j <= Math.min(n - 1, i + window); j++) { sum += spread[j]; count++; }
    scale[i] = sum / count;
  }

  for (let factor = 1; factor >= 0.25; factor /= 2) {
    const course = pts.map((p, i) => ({
      x: p.x + normals[i].x * offset[i] * scale[i] * factor,
      y: p.y + normals[i].y * offset[i] * scale[i] * factor,
    }));
    if (polylineClearOfRings(course, rings, keepOut)) return course;
  }
  return spine;
}

/**
 * Whether world tile (x, y)'s centre lies within half the river's width of its course. Answered from
 * a tile mask of the river's `box`, rasterised on first use — a snaked river has hundreds of
 * segments, and this is asked several times for every tile of the world.
 */
export function isRiverWater(river, x, y) {
  const { box } = river;
  if (x + 0.5 < box.minX || x + 0.5 > box.maxX || y + 0.5 < box.minY || y + 0.5 > box.maxY) return false;
  if (!river.mask) river.mask = rasteriseRiver(river);
  const { mask, ox, oy, w } = river.mask;
  return mask[(y - oy) * w + (x - ox)] === 1;
}

function rasteriseRiver(river) {
  const { box, points, width } = river;
  const ox = Math.floor(box.minX);
  const oy = Math.floor(box.minY);
  const w = Math.ceil(box.maxX) - ox + 1;
  const h = Math.ceil(box.maxY) - oy + 1;
  const mask = new Uint8Array(w * h);
  const half = width / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    for (let ty = Math.floor(Math.min(a.y, b.y) - half); ty <= Math.ceil(Math.max(a.y, b.y) + half); ty++) {
      for (let tx = Math.floor(Math.min(a.x, b.x) - half); tx <= Math.ceil(Math.max(a.x, b.x) + half); tx++) {
        if (tx < ox || ty < oy || tx >= ox + w || ty >= oy + h) continue;
        if (pointSegmentDistance({ x: tx + 0.5, y: ty + 0.5 }, a, b) < half) mask[(ty - oy) * w + (tx - ox)] = 1;
      }
    }
  }
  return { mask, ox, oy, w };
}

function isForest(forest, x, y) {
  const { edgeNoise, noiseFrequency } = CONFIG.biome.forests;
  return inNoisyBlob(forest, x, y, edgeNoise, noiseFrequency);
}

/** A blob of `radius`, its edge pushed in and out by `edgeNoise` of it — the forest/desert shape. */
function inNoisyBlob(blob, x, y, edgeNoise, noiseFrequency) {
  const d = Math.hypot(x + 0.5 - blob.x, y + 0.5 - blob.y) / blob.radius;
  if (d > 1 + edgeNoise) return false;
  const edge = (noise(x * noiseFrequency + blob.noiseOffset, y * noiseFrequency + blob.noiseOffset) - 0.5) * 2 * edgeNoise;
  return d < 1 + edge;
}

function isDesert(biome, x, y) {
  const { edgeNoise, noiseFrequency } = CONFIG.biome.deserts;
  return biome.deserts.some((d) => inNoisyBlob(d, x, y, edgeNoise, noiseFrequency));
}

/**
 * How deep a beach is at world tile (x, y), or 0 where this stretch of shore has none. Noise of the
 * place, so the same shore gets the same beach whichever chunk — or the world map — asks.
 */
function beachWidthAt(x, y) {
  const { frequency, threshold, noiseOffset, width, widthFrequency, widthOffset } = CONFIG.biome.sand.beaches;
  if (groundNoise(x, y, frequency, noiseOffset) >= threshold) return 0;
  const span = width.max - width.min + 1;
  return width.min + Math.min(span - 1, Math.floor(groundNoise(x, y, widthFrequency, widthOffset) * span));
}

/** Farthest `underlayWanted` ever looks for water — past it, `waterDist` may as well be infinite. */
const SAND_WATER_REACH = Math.max(CONFIG.biome.sand.beaches.width.max, CONFIG.biome.sand.patchWaterClearance);

/** Whether a forest's floor covers world tile (x, y) — any forest blob, outside every desert. */
function isForestFloor(biome, x, y) {
  return CONFIG.biome.forests.floor !== null && !isDesert(biome, x, y) && biome.forests.some((f) => isForest(f, x, y));
}

/** Whether a forest's floor covers (x, y) or any of its eight neighbours — sand keeps off those. */
function nearForestFloor(biome, x, y) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (isForestFloor(biome, x + dx, y + dy)) return true;
  }
  return false;
}

/**
 * The underlay material world tile (x, y) wants, or null for grass, from what the caller knows of the
 * ground around it: `desert` and `forest` (the biome fills), `nearForest` (forest floor in the 3×3),
 * `wet` (water here), `nearGravel` (gravel within `gravelGap`) and `waterDist` (Chebyshev tiles to
 * the nearest water, Infinity past `SAND_WATER_REACH`). The one rule both a chunk and the world-map
 * gaps apply — each answers the questions from its own ground.
 *
 * A biome fill is wanted everywhere it covers, water included. Outside one, sand under water is
 * wanted only on a beach, which is what lets the water's ragged edge show sand there; everywhere
 * else water keeps the grass beneath it, and its border.
 */
function underlayWanted(x, y, { desert, forest, nearForest, wet, nearGravel, waterDist }) {
  if (desert) return Material.SAND;
  if (forest) return CONFIG.biome.forests.floor;
  if (nearGravel || nearForest) return null;
  const beach = beachWidthAt(x, y);
  if (wet) return beach > 0 ? Material.SAND : null;
  if (beach > 0 && waterDist <= beach) return Material.SAND;
  const { patches, patchWaterClearance } = CONFIG.biome.sand;
  return waterDist > patchWaterClearance && groundNoise(x, y, patches.frequency, patches.noiseOffset) < patches.threshold
    ? Material.SAND : null;
}

/** The biome's water rasterised over its `bounds`, memoised on the plan — the gaps' beaches read it. */
function biomeWaterGrid(biome) {
  if (biome.waterGrid) return biome.waterGrid;
  const { minX, minY, maxX, maxY } = biome.bounds;
  const width = Math.ceil(maxX - minX);
  const height = Math.ceil(maxY - minY);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[idx(x, y, width)] = isBiomeWater(biome, minX + x, minY + y) ? 1 : 0;
  }
  biome.waterGrid = { minX, minY, width, height, data };
  return biome.waterGrid;
}

/** The underlay material of the world-map gaps at world tile (x, y), or null for grass. */
function gapUnderlayAt(biome, x, y) {
  const grid = biomeWaterGrid(biome);
  const wetAt = (wx, wy) => {
    const gx = wx - grid.minX;
    const gy = wy - grid.minY;
    if (!inBounds(gx, gy, grid.width, grid.height)) return isBiomeWater(biome, wx, wy);
    return grid.data[idx(gx, gy, grid.width)] === 1;
  };
  const { gravelGap } = CONFIG.biome.sand;
  let nearGravel = false;
  for (let dy = -gravelGap; dy <= gravelGap && !nearGravel; dy++) {
    for (let dx = -gravelGap; dx <= gravelGap && !nearGravel; dx++) {
      nearGravel = !wetAt(x + dx, y + dy) && gapPatchAt(biome, x + dx, y + dy) === Material.GRAVEL;
    }
  }
  let waterDist = Infinity;
  for (let r = 0; r <= SAND_WATER_REACH && waterDist === Infinity; r++) {
    for (let dy = -r; dy <= r && waterDist === Infinity; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && wetAt(x + dx, y + dy)) { waterDist = r; break; }
      }
    }
  }
  return underlayWanted(x, y, {
    desert: isDesert(biome, x, y),
    forest: isForestFloor(biome, x, y),
    nearForest: nearForestFloor(biome, x, y),
    wet: waterDist === 0,
    nearGravel,
    waterDist,
  });
}

/** The ground of the world-map gaps at (x, y), as `biomeCellAt` paints it. */
function gapFooting(biome, x, y) {
  const groundAt = (gx, gy) => gapGroundAt(biome, gx, gy);
  const here = groundAt(x, y);
  if (here === null) return gapUnderlayAt(biome, x, y) === Material.SAND ? Footing.NONE : Footing.FULL_GRASS;
  if (here !== Material.DIRT) return Footing.NONE;
  // Full only with dirt on all eight sides — anything less would be an edge piece in a chunk.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (groundAt(x + dx, y + dy) !== Material.DIRT) return Footing.NONE;
    }
  }
  return Footing.FULL_DIRT;
}

/**
 * The outside ground's overlay at world tile (x, y): water, a dirt or gravel patch, or null for
 * grass. A patch keeps one tile off the water — `separateMaterials` would otherwise open that gap by
 * eroding the WATER side (water yields to dirt and gravel), narrowing a river below its width where
 * it passes a chunk's margin.
 */
function gapGroundAt(biome, x, y) {
  if (isBiomeWater(biome, x, y)) return Material.WATER;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (isBiomeWater(biome, x + dx, y + dy)) return null;
    }
  }
  return gapPatchAt(biome, x, y);
}

/**
 * The outside ground's dirt or gravel patch at (x, y), or null for grass. A desert keeps only its
 * gravel — sand + gravel is the whole of a desert's layering.
 */
function gapPatchAt(biome, x, y) {
  for (const p of CONFIG.biome.gapPatches) {
    if (groundNoise(x, y, p.frequency, p.noiseOffset) >= p.threshold) continue;
    if (p.material !== Material.GRAVEL && isDesert(biome, x, y)) continue;
    return p.material;
  }
  return null;
}

function isBiomeWater(biome, x, y) {
  return biome.lakes.some((l) => isLakeWater(l, x, y)) || biome.rivers.some((r) => isRiverWater(r, x, y));
}

/**
 * Everything the biome puts on one world tile of the gaps' ground. `water` is a feature every chunk
 * takes wherever it falls; `patch` is the outside ground's dirt or gravel, which a chunk takes only
 * in its grass margin — inside the ring it paints its own. Objects are not per tile — an object is a
 * rectangle that must be free as a whole — so they come from `biomeObjectCandidates`: here via
 * `gapObjects`, in a chunk via `placeBiomeObjects`.
 */
function biomeCellAt(biome, x, y) {
  const ground = gapGroundAt(biome, x, y);
  const water = ground === Material.WATER;
  return { water, patch: water ? null : ground };
}

/**
 * The biome's objects over the world-tile rectangle `width`×`height` at (`minX`, `minY`), judged on
 * the gaps' own ground (`gapFooting`) — what the world map shows between the chunks. A candidate is
 * kept when its whole rectangle is inside, free, dry, and clear of others by its role's `clearance`.
 * Returns the gid layer.
 */
function gapObjects(biome, minX, minY, width, height) {
  const objects = createLayer(width, height, 0);
  const taken = (x, y) => inBounds(x - minX, y - minY, width, height) && objects[idx(x - minX, y - minY, width)] !== 0;
  const footing = (x, y) => gapFooting(biome, x, y);
  for (const candidate of biomeObjectCandidates(biome, minX, minY, minX + width - 1, minY + height - 1, footing)) {
    const cells = candidate.object.cells.map((c) => ({ x: candidate.x + c.dx, y: candidate.y + c.dy, gid: c.gid }));
    if (!cells.every((c) => inBounds(c.x - minX, c.y - minY, width, height) && !taken(c.x, c.y) && !isBiomeWater(biome, c.x, c.y))) continue;
    if (!clearOfOthers(candidate, taken)) continue;
    for (const c of cells) objects[idx(c.x - minX, c.y - minY, width)] = c.gid;
  }
  return objects;
}

/**
 * The biome over its whole `bounds` as a map-shaped object — `width`, `height` and gid `layers` in
 * world tiles, origin `bounds.minX/minY` — so `gen-minimap.mjs` colours it with the same per-tile
 * pipeline it runs on every chunk. Overlay cells are each material's CENTER tile: at one pixel per
 * tile an edge piece and a centre average to nearly the same colour, so the gaps skip edge-picking.
 */
export function biomeTerrain(biome) {
  const { minX, minY, maxX, maxY } = biome.bounds;
  const width = Math.ceil(maxX - minX);
  const height = Math.ceil(maxY - minY);
  const base = createLayer(width, height, GRASS_CENTER_GID);
  const underlay = createLayer(width, height, 0);
  const overlay = createLayer(width, height, 0);
  const objects = gapObjects(biome, minX, minY, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = biomeCellAt(biome, minX + x, minY + y);
      const i = idx(x, y, width);
      const under = gapUnderlayAt(biome, minX + x, minY + y);
      if (under) underlay[i] = gidFor(under, Tile.CENTER);
      if (cell.water) overlay[i] = gidFor(Material.WATER, Tile.CENTER);
      else if (cell.patch) overlay[i] = gidFor(cell.patch, Tile.CENTER);
    }
  }
  return {
    x: minX,
    y: minY,
    width,
    height,
    layers: [
      { name: LayerName.GROUND_BASE, data: base },
      { name: LayerName.GROUND_UNDERLAY, data: underlay },
      { name: LayerName.GROUND_OVERLAY, data: overlay },
      { name: LayerName.OBJECTS, data: objects },
    ],
  };
}

/**
 * The whole world plan — chunk layout, links, biome — memoised so one process plans it once.
 * `main` builds every map from it; `gen-minimap.mjs` and `verify-maps.mjs` import it to draw and
 * check the same world. Deterministic only while it is the FIRST thing to draw from `rng()`.
 */
let worldPlan = null;
export function planWorld() {
  if (worldPlan) return worldPlan;
  const placedRooms = scatterRoomPositions(CONFIG.rooms);
  const connections = findConnections(placedRooms);
  const biome = planBiome(placedRooms);
  worldPlan = { placedRooms, connections, biome };
  return worldPlan;
}

// ─────────────────────────────────────────────────────────────────────────────
// Grid helpers
// ─────────────────────────────────────────────────────────────────────────────

function createLayer(width, height, fill = 0) {
  return new Array(width * height).fill(fill);
}

function idx(x, y, width) {
  return y * width + x;
}

function inBounds(x, y, width, height) {
  return x >= 0 && x < width && y >= 0 && y < height;
}

function isPlayable(x, y, width, height, structureLayer) {
  return inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === 0;
}

const CARDINAL_OFFSETS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

/** The four corners of a rectangle, as which side of each axis they sit on. */
const CORNER_SIGNS = [
  { east: false, south: false },
  { east: true, south: false },
  { east: false, south: true },
  { east: true, south: true },
];

// ─────────────────────────────────────────────────────────────────────────────
// Layer 1 — ground base + perimeter wall
// ─────────────────────────────────────────────────────────────────────────────

/** A room's `BorderKind`: its own `border`, else `CONFIG.border.default`. */
function borderKindOf(room) {
  const kind = room.border ?? CONFIG.border.default;
  if (!Object.values(BorderKind).includes(kind)) throw new Error(`${room.name}: border "${kind}" is not a BorderKind`);
  return kind;
}

/**
 * Tiles a chunk's map extends past its ring's base radius (noise and pockets included), per axis. A
 * player walking out down an opening reaches about `trigger.inset + 1` tiles past the ring before the
 * trigger takes them, so that counts as a pocket too.
 */
function chunkMapReach() {
  const { view, pocketSlack, opening } = CONFIG.border.forest;
  const k = CONFIG.perimeter.noiseAmplitude + Math.max(pocketSlack, opening.trigger.inset + 1);
  return { x: k + view.x, y: k + view.y };
}

/**
 * The map size of a chunk rolled at `w`×`h`, whatever its border: its ring's radius is
 * `perimeter.radiusShrink` of the roll, and the map is grown round it until every reachable cell has
 * `border.forest.view` tiles of ground around it — wider than tall, as the view is. (A wall chunk's
 * reachable cells stop at its ring; it keeps the same margin, which its old 10-tile shell lacked.)
 */
function chunkMapSize(w, h) {
  const radius = Math.min(w, h) * CONFIG.perimeter.radiusShrink;
  const reach = chunkMapReach();
  return { w: 2 * Math.ceil(radius + reach.x), h: 2 * Math.ceil(radius + reach.y) };
}

/**
 * Tiles of grass shell a chunk keeps past its ring (`groundBase.outerMargin` is the floor): far enough
 * that the corner of the view from a pocket at the ring's widest is still on the ground, plus the
 * shell's own noise. The map rectangle clips it on the axes; only its corners stay empty.
 */
function chunkShellMargin() {
  const { view, pocketSlack } = CONFIG.border.forest;
  return Math.max(CONFIG.groundBase.outerMargin, Math.ceil(Math.hypot(view.x, view.y)) + pocketSlack + 2 * CONFIG.groundBase.noiseAmplitude);
}

/**
 * The ring's radius before its noise, for a `width`×`height` chunk map (`chunkMapSize`): whatever
 * stays inside `chunkMapReach` of the map's edges on both axes.
 */
function ringBaseRadius(width, height) {
  const reach = chunkMapReach();
  return Math.min(width / 2 - reach.x, height / 2 - reach.y);
}

/**
 * How far from a placed room's centre its border can reach: the ring at its widest, plus — for a
 * forest — the band and the forest floor round it. What world water (`planBiome`) keeps clear of.
 */
function borderReach(room) {
  const border = borderKindOf(room);
  const ring = ringBaseRadius(room.width, room.height) + CONFIG.perimeter.noiseAmplitude;
  return border === BorderKind.WALL ? ring : ring + CONFIG.border.forest.depth + 1;
}

/**
 * Stamps an organic circular ring into `structureLayer` (as `PERIMETER_MARK`), and fills `baseLayer`
 * with grass out to `groundBase.outerMargin` tiles past that ring.
 *
 * The ring is the playable area's edge whatever the border: a WALL chunk draws it (`resolveWallGids`),
 * a FOREST chunk only reads it — `computeInterior` floods inside it — and then clears it for the
 * trees (`placeForestBorder`). Its radius is the border's (`ringBaseRadius`).
 *
 * The fill is a shell, not the whole rectangle: cells beyond the margin stay empty,
 * which is what keeps a room's minimap footprint the shape of the room instead of a
 * solid green square. Inside the ring it is still unconditional, so the player can
 * never see through the ground anywhere they can stand — see the note on
 * `CONFIG.groundBase` for the margin that guarantees it.
 */
function generateBaseAndPerimeter(baseLayer, structureLayer, width, height, border) {
  const { noiseAmplitude, noiseFrequency, thickness } = CONFIG.perimeter;
  const base = CONFIG.groundBase;

  const cx = width / 2;
  const cy = height / 2;
  const baseRadius = ringBaseRadius(width, height);
  const outerMargin = chunkShellMargin();

  function getRadius(x, y) {
    const dx = x - cx;
    const dy = y - cy;
    const angle = Math.atan2(dy, dx);
    const n = noise(
      Math.cos(angle) * 3 + x * noiseFrequency,
      Math.sin(angle) * 3 + y * noiseFrequency
    );
    return baseRadius + (n - 0.5) * noiseAmplitude * 2;
  }

  /** Outer edge of the grass shell: the wall radius plus a noisy margin. */
  function getBaseRadius(x, y) {
    const n = groundNoise(x, y, base.noiseFrequency, base.noiseOffset);
    return getRadius(x, y) + outerMargin + (n - 0.5) * base.noiseAmplitude * 2;
  }

  // The ring is derived from the filled disc rather than stamped as an annulus.
  //
  // An annulus (`dist <= r && dist > r - thickness`) is only watertight if it is thicker
  // than the per-tile jump in the noisy radius, which is why the wall used to be 3 tiles
  // deep. A one-tile ring stamped that way leaks: two adjacent cells can differ by more
  // than a tile of radius, the flood fill escapes through the gap, and the room ends up
  // with no interior at all.
  //
  // Taking the disc's boundary instead — every inside cell with an outside cardinal
  // neighbour — is airtight BY CONSTRUCTION at exactly one tile: any 4-connected path
  // from inside to outside must step through a cell that has an outside neighbour, and
  // every such cell is wall.
  const inside = new Uint8Array(width * height);

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= getBaseRadius(x, y)) {
        baseLayer[idx(x, y, width)] = GRASS_CENTER_GID;
      }
      if (dist <= getRadius(x, y)) inside[idx(x, y, width)] = 1;
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (!inside[i]) continue;

      // Deeper courses for a thickness above 1: the boundary shell, then the shell of
      // what it encloses, and so on. `thickness` is 1, so this runs once.
      let onBoundary = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height) || !inside[idx(nx, ny, width)]) {
          onBoundary = true;
          break;
        }
      }
      if (onBoundary) structureLayer[i] = PERIMETER_MARK;
    }
  }

  fillDiagonalElbows(structureLayer, inside, width, height);

  for (let course = 1; course < thickness; course++) {
    const next = [];
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = idx(x, y, width);
        if (!inside[i] || structureLayer[i] !== 0) continue;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          const nx = x + dx;
          const ny = y + dy;
          if (inBounds(nx, ny, width, height) && structureLayer[idx(nx, ny, width)] === PERIMETER_MARK) {
            next.push(i);
            break;
          }
        }
      }
    }
    for (const i of next) structureLayer[i] = PERIMETER_MARK;
  }

  sealPerimeterGaps(structureLayer, width, height);
  pruneWallStubs(structureLayer, width, height);
  thinWallBlocks(structureLayer, width, height);
  // Thinning can open a diagonal seam, and an undrawable seam costs more than a surviving 2x2.
  // Thinning can open a diagonal seam, and an undrawable seam costs more than a stray 2x2.
  fillDiagonalElbows(structureLayer, inside, width, height);
  // ...but the elbows may have rebuilt a square, which shows up as a CROSS junction: four
  // neighbours, no piece, and the two arms the through-line abandons left hanging. So thin once
  // more, this time refusing any removal that would re-open a seam.
  thinWallBlocks(structureLayer, width, height, true);
  pruneWallStubs(structureLayer, width, height);
  pruneWallBranches(structureLayer, width, height);
  simplifyRing(structureLayer, width, height);
}

/**
 * Fills the elbow at every diagonal step, so the ring is 4-CONNECTED and not merely watertight.
 *
 * The boundary of a disc has one cell per row down its side, and where that row's leftmost cell
 * shifts a column the two cells touch only at their corners. That is airtight for a player
 * moving on four directions — which is why the shell is built this way — but there is no cell
 * between them for a turn to occupy, so the art draws a ladder of disconnected rails no matter
 * which piece is chosen. The elbow gives the turn somewhere to live.
 *
 * The elbow is taken from the INSIDE of the disc, so the wall thickens inward at a step rather
 * than growing out over ground that may not be filled.
 *
 * Runs twice: once when the ring is stamped, and again after `thinWallBlocks`, because removing
 * a corner from a 2x2 can leave a fresh diagonal seam. 4-connectivity has to be the LAST word —
 * a diagonal break is undrawable (two dead-end stubs pointing at each other), while a surviving
 * 2x2 only costs a 1px sliver where a 3-neighbour cell keeps its through-line.
 */
function fillDiagonalElbows(structureLayer, inside, width, height) {
  const DIAGONALS = [
    { dx: 1, dy: 1 }, { dx: -1, dy: 1 }, { dx: 1, dy: -1 }, { dx: -1, dy: -1 },
  ];
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const elbows = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!isMark(x, y)) continue;
      for (const { dx, dy } of DIAGONALS) {
        if (!isMark(x + dx, y + dy)) continue;
        // Already joined through a shared cardinal cell — nothing to add.
        if (isMark(x + dx, y) || isMark(x, y + dy)) continue;

        const horizontalFirst = inBounds(x + dx, y, width, height) && inside[idx(x + dx, y, width)];
        const elbow = horizontalFirst ? idx(x + dx, y, width) : idx(x, y + dy, width);
        if (inBounds(x, y + dy, width, height) || horizontalFirst) elbows.push(elbow);
      }
    }
  }
  for (const i of elbows) structureLayer[i] = PERIMETER_MARK;
  return elbows.length;
}

/**
 * Final simplification: try removing each ring cell SPECULATIVELY, cascade the stub prune, and
 * keep the result only if the ring is still closed and strictly closer to a simple curve.
 *
 * "Closer to a simple curve" means fewer cells whose degree is not 2. That is the property the
 * art needs — every piece connects exactly two sides — so it is the thing worth optimising
 * directly rather than approximating with shape-specific rules.
 *
 * The shape this exists for is a 2-cell bulb hanging off the ring: two cells forming a little
 * loop with the path, which reads as a CROSS junction where it attaches. Neither cell can be
 * removed on its own — drop one and its partner becomes a dead end, so the count gets worse, and
 * every one-cell-at-a-time rule refuses. Removing one and letting the stub prune cascade takes
 * both, which is why the trial has to be speculative: the win only appears after the cascade.
 */
function simplifyRing(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const countIrregular = () => {
    let bad = 0;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (!isMark(x, y)) continue;
        let n = 0;
        for (const { dx, dy } of CARDINAL_OFFSETS) if (isMark(x + dx, y + dy)) n++;
        if (n !== 2) bad++;
      }
    }
    return bad;
  };

  let removed = 0;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const before = countIrregular();
    if (before === 0) break;

    for (let x = 0; x < width && !changed; x++) {
      for (let y = 0; y < height && !changed; y++) {
        if (!isMark(x, y)) continue;

        const snapshot = structureLayer.slice();
        structureLayer[idx(x, y, width)] = 0;
        pruneWallStubs(structureLayer, width, height);

        if (isRingClosed(structureLayer, width, height) && countIrregular() < before) {
          removed++;
          changed = true;
        } else {
          for (let i = 0; i < structureLayer.length; i++) structureLayer[i] = snapshot[i];
        }
      }
    }
    if (!changed) break;
  }
  return removed;
}

/**
 * Removes a cell that hangs off the ring as a BRANCH: it has two neighbours, but both of them
 * are junctions with three or more of their own.
 *
 * Such a cell is drawn connecting to two neighbours that both abandon it — a junction keeps its
 * through-line, so the branch's stroke runs into a tile that has no stroke there, and the wall
 * shows a stub joined to nothing at both ends. It is the last shape `pruneWallStubs` and
 * `thinWallBlocks` leave behind, because it is neither a stub (it has two neighbours) nor part
 * of a 2x2 square.
 *
 * Deleting it is safe by the same test as the other passes: the through-lines carry the ring, so
 * closure survives, and if it does not the cell stays.
 */
function pruneWallBranches(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;
  const degree = (x, y) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) if (isMark(x + dx, y + dy)) n++;
    return n;
  };

  let removed = 0;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!isMark(x, y) || degree(x, y) !== 2) continue;

      let allJunctions = true;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        if (!isMark(x + dx, y + dy)) continue;
        if (degree(x + dx, y + dy) < 3) { allJunctions = false; break; }
      }
      if (!allJunctions) continue;

      const i = idx(x, y, width);
      structureLayer[i] = 0;
      if (isRingClosed(structureLayer, width, height)) removed++;
      else structureLayer[i] = PERIMETER_MARK;
    }
  }
  return removed;
}

/**
 * Removes ring cells with fewer than two ring neighbours, repeatedly, until none are left —
 * but only where the ring stays closed without them.
 *
 * Every piece of the wall art connects exactly two sides, so a cell with one neighbour or none
 * has no piece: it draws as an uncapped tick of rail or a lone floating block. Authoring end
 * caps would cover it, but a perimeter is a simple closed curve, and on a closed curve every
 * cell has exactly two neighbours — these are litter from `sealPerimeterGaps`, which plugs
 * holes without caring whether the plug is load-bearing.
 *
 * Each removal is CHECKED rather than argued for. "A cell with one neighbour cannot be part of
 * a closed curve, so it holds nothing shut" sounds right and is false: watertightness is a
 * property of the blocking SET, not of a curve, so a lone cell can be the only thing capping a
 * one-cell channel into the room. Reasoned through instead of tested, this pass opened the
 * perimeter on 8 of 10 maps.
 *
 * Must run BEFORE the doors are punched — a door leaves two legitimate open ends, and pruning
 * from those would unravel the whole ring one cell per pass.
 */
function pruneWallStubs(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  let removed = 0;
  for (; ;) {
    const doomed = [];
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (!isMark(x, y)) continue;
        let neighbours = 0;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (isMark(x + dx, y + dy)) neighbours++;
        }
        if (neighbours < 2) doomed.push(idx(x, y, width));
      }
    }
    if (doomed.length === 0) return removed;

    let any = false;
    for (const i of doomed) {
      structureLayer[i] = 0;
      if (isRingClosed(structureLayer, width, height)) { removed++; any = true; }
      else structureLayer[i] = PERIMETER_MARK;
    }
    if (!any) return removed;
  }
}

/**
 * True while the map centre cannot be reached from the map border without crossing ring.
 * The gate both cleanup passes check every candidate removal against.
 */
function isRingClosed(structureLayer, width, height) {
  const seen = new Uint8Array(width * height);
  const queue = [];
  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (structureLayer[i] !== PERIMETER_MARK && !seen[i]) { seen[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  const centre = idx(Math.floor(width / 2), Math.floor(height / 2), width);
  if (seen[centre]) return false;

  for (let qi = 0; qi < queue.length; qi += 2) {
    const x = queue[qi];
    const y = queue[qi + 1];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (seen[ni] || structureLayer[ni] === PERIMETER_MARK) continue;
      if (ni === centre) return false;
      seen[ni] = 1;
      queue.push(nx, ny);
    }
  }
  return true;
}

/**
 * Thins the ring wherever it has doubled into a 2x2 block, so every cell keeps exactly two
 * neighbours and the art always has a piece for it.
 *
 * The elbow pass adds a cell at each diagonal step; two steps in a row put those elbows corner
 * to corner and the four cells form a square. A square is not a curve — its cells have three
 * neighbours — and three is the one case runs and turns cannot draw, so it renders as a tick
 * of rail poking out of the wall with nothing to join. That is the last visible artefact on an
 * otherwise continuous ring.
 *
 * A curve only needs an L through the block, so one of the four is redundant. Which one
 * depends on how the ring approaches, so each is tried and the deletion kept only if the ring
 * still encloses the map centre — the property the ring exists for. This pass therefore
 * cannot open the wall, whatever the geometry.
 */
function thinWallBlocks(structureLayer, width, height, requireConnected = false) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  /**
   * Whether a removal left every nearby cell with two neighbours still.
   *
   * Taking a corner out of a 2x2 can leave the cells that met through it touching only
   * DIAGONALLY. That is still watertight — a 4-connected walker cannot cross a diagonal seam,
   * which is the property the ring is built on — so `isRingClosed` accepts it. But the art has
   * no piece for a diagonal seam: both cells become dead ends pointing at each other. Requiring
   * two neighbours rules it out, since a seam is exactly what makes a one-neighbour cell.
   *
   * Only the SECOND thinning pass needs this. The first runs before the elbow fill, which
   * repairs any seam it opens; the second runs after, so it has to leave the ring drawable.
   */
  function keepsRingConnected(rx, ry) {
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = rx + dx;
      const ny = ry + dy;
      if (!isMark(nx, ny)) continue;
      let neighbours = 0;
      for (const step of CARDINAL_OFFSETS) {
        if (isMark(nx + step.dx, ny + step.dy)) neighbours++;
      }
      if (neighbours < 2) return false;
    }
    return true;
  }

  let thinned = 0;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;

    for (let x = 0; x < width - 1; x++) {
      for (let y = 0; y < height - 1; y++) {
        if (!isMark(x, y) || !isMark(x + 1, y) || !isMark(x, y + 1) || !isMark(x + 1, y + 1)) continue;

        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          const i = idx(cx, cy, width);
          structureLayer[i] = 0;
          if (isRingClosed(structureLayer, width, height)
            && (!requireConnected || keepsRingConnected(cx, cy))) {
            thinned++;
            changed = true;
            break;
          }
          structureLayer[i] = PERIMETER_MARK;
        }
      }
    }

    // Thinning can strand a cell that was only held on by the one just deleted.
    if (changed) pruneWallStubs(structureLayer, width, height);
    else break;
  }
  return thinned;
}

/**
 * Flood-fill from all edge tiles inward. Any non-wall tile reachable from the map
 * edge without crossing a wall is outside the room — if it also borders the
 * interior, it is a hole in the ring, so seal it.
 */
function sealPerimeterGaps(structureLayer, width, height) {
  const visited = new Uint8Array(width * height);

  const queue = [];
  for (let x = 0; x < width; x++) {
    if (structureLayer[idx(x, 0, width)] === 0) { queue.push(x, 0); visited[idx(x, 0, width)] = 1; }
    if (structureLayer[idx(x, height - 1, width)] === 0) { queue.push(x, height - 1); visited[idx(x, height - 1, width)] = 1; }
  }
  for (let y = 1; y < height - 1; y++) {
    if (structureLayer[idx(0, y, width)] === 0) { queue.push(0, y); visited[idx(0, y, width)] = 1; }
    if (structureLayer[idx(width - 1, y, width)] === 0) { queue.push(width - 1, y); visited[idx(width - 1, y, width)] = 1; }
  }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (visited[ni] || structureLayer[ni] !== 0) continue;
      visited[ni] = 1;
      queue.push(nx, ny);
    }
  }

  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!visited[i]) continue; // interior tile, fine

      let bordersInterior = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const ni = idx(nx, ny, width);
        if (structureLayer[ni] === 0 && !visited[ni]) {
          bordersInterior = true;
          break;
        }
      }
      if (bordersInterior) structureLayer[i] = PERIMETER_MARK;
    }
  }
}

/**
 * Replaces every `PERIMETER_MARK` cell with the nine-slice wall piece that joins it to
 * its neighbours, so the ring flows around a corner instead of repeating one stone tile.
 *
 * The piece is chosen by WALL CONNECTIVITY — which of the four cardinal neighbours are
 * also ring — and only then disambiguated by which side the interior is on. Getting that
 * order right is the whole job:
 *
 *   Choosing by interior side alone reads plausibly and draws a broken wall. The ring is
 *   an organic circle, so it descends in a staircase, and at every step the run has to
 *   hand off to a run one column over. Which piece does that is a fact about the
 *   NEIGHBOURS, not about where the room is: a cell whose neighbours are south and east
 *   needs the corner whose vertical arm points down and whose face reaches right. Pick by
 *   interior side and you get a corner of the wrong handedness — its 5px rail ends in
 *   mid-air and the next run starts 16px away, which is exactly what a jogging,
 *   disconnected perimeter looks like.
 *
 * The interior side still decides between the two pieces that share a shape, because the
 * art is a 3/4 view and the two are not interchangeable: the north arc is the wall's far
 * face, drawn above entities with its collider at the base so they can pass behind it,
 * while the south arc is the near face, drawn below them.
 *
 * Must run AFTER the doors are punched and the ring sealed, since it reads the final
 * shape, and after `computeInterior`, whose mask it consumes.
 */
function resolveWallGids(structureLayer, interior, width, height) {
  const isInterior = (x, y) =>
    inBounds(x, y, width, height) && interior.mask[idx(x, y, width)] === 1;
  const isRing = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const bounds = { minX: 0, minY: 0, maxX: width - 1, maxY: height - 1 };
  const { resolved, unresolved } = autotileWallCells(bounds, isRing, isInterior, width);

  for (let k = 0; k < resolved.length; k += 2) {
    structureLayer[resolved[k]] = resolved[k + 1];
  }

  return unresolved;
}

/**
 * Picks the wall piece for every wall cell in `bounds` from its wall connectivity, and
 * returns them as a flat `[layerIndex, gid, …]` list rather than writing them, so the
 * caller decides what to do with the result.
 *
 * Shared by the map perimeter and the wall compounds (`placeWallCompounds`): both are
 * rectilinear runs of the same autotile, and only what counts as *wall* and what counts
 * as *inside* differs. Passing those in as predicates is what lets a compound be
 * autotiled against its own courtyard instead of the whole room — the compound's south
 * run has open floor on BOTH sides, so the room-wide interior mask cannot tell which
 * face it should show.
 */
function autotileWallCells(bounds, isRing, isInterior, width) {
  /**
   * Which column a cell's vertical cream stroke sits in: LEFT is x9-11, RIGHT is x5-7. The two
   * are 4px apart, so a vertical stretch of wall must be all one or all the other.
   *
   * For a RAIL the answer is the side the room is on — the stroke hugs the interior. For a TURN
   * it is whatever the vertical stretch the turn joins uses, which is why callers pass the
   * VERTICAL NEIGHBOUR'S coordinates rather than the turn's own: a turn's room side is
   * ambiguous (on a north arc the room is south of both cells of a step) and reading it per
   * cell is what produced a TR stacked directly above a BL — a 4px jog with the cream ending
   * in mid-air at every step down.
   *
   * When the neighbour is itself a turn, the pair IS the whole vertical stretch — a one-cell
   * connector — so either column works as long as both agree. Falling through to the same
   * room-side test for both cells of the pair gives that agreement, since they read the same
   * wider neighbourhood.
   */
  /**
   * Handedness is a property of a whole VERTICAL STRETCH, not of a cell.
   *
   * A left-handed piece draws its cream stroke at x9-11 and a right-handed one at x5-7, 4px
   * apart, so every cell of one vertical stretch must agree or the stroke jogs mid-wall and ends
   * in mid-air. Deciding per cell cannot deliver that: two cells of the same stretch read
   * different room sides (on a north arc the room is south of both cells of a step), and every
   * local rule tried — the cell's own room side, then its vertical partner's — left some pair
   * disagreeing, just in fewer places each time.
   *
   * So the stretches are labelled first: every maximal chain of cells linked north-south gets
   * one id, and one handedness for the whole chain by majority vote of its cells' room sides.
   * A vote rather than any single cell's reading because a stretch usually has a few cells with
   * an ambiguous side (a one-cell step connector has nothing but ambiguous cells, and any
   * consistent answer is correct there).
   */
  const stretchOf = new Map();
  const stretchHand = [];

  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const i = idx(x, y, width);
      if (!isRing(x, y)) continue;
      if (stretchOf.has(i)) continue;
      // Only cells with a vertical link belong to a stretch; a purely horizontal run has no
      // vertical stroke to place.
      if (!isRing(x, y - 1) && !isRing(x, y + 1)) continue;

      const id = stretchHand.length;
      let votesLeft = 0;
      let votesRight = 0;
      const queue = [x, y];
      stretchOf.set(i, id);

      for (let qi = 0; qi < queue.length; qi += 2) {
        const cx = queue[qi];
        const cy = queue[qi + 1];
        const roomEast = isInterior(cx + 1, cy) || isInterior(cx + 1, cy - 1) || isInterior(cx + 1, cy + 1);
        const roomWest = isInterior(cx - 1, cy) || isInterior(cx - 1, cy - 1) || isInterior(cx - 1, cy + 1);
        if (roomEast && !roomWest) votesLeft++;
        else if (roomWest && !roomEast) votesRight++;

        for (const dy of [-1, 1]) {
          const ny = cy + dy;
          if (!isRing(cx, ny)) continue;
          const ni = idx(cx, ny, width);
          if (stretchOf.has(ni)) continue;
          stretchOf.set(ni, id);
          queue.push(cx, ny);
        }
      }

      stretchHand.push(votesRight > votesLeft ? HAND_RIGHT : HAND_LEFT);
    }
  }

  /** The handedness of the vertical stretch this cell belongs to. */
  function handOf(hx, hy) {
    const id = stretchOf.get(idx(hx, hy, width));
    return id === undefined ? HAND_LEFT : stretchHand[id];
  }

  let unresolved = 0;
  const resolved = [];

  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const i = idx(x, y, width);
      if (!isRing(x, y)) continue;

      // Neighbours to connect TO...
      const ringN = isRing(x, y - 1);
      const ringS = isRing(x, y + 1);
      const ringE = isRing(x + 1, y);
      const ringW = isRing(x - 1, y);

      const roomNorth = isInterior(x, y - 1);
      const horizontal = roomNorth ? WALL.B : WALL.T;

      let gid;
      // Straight first, and deliberately NOT gated on the perpendicular sides being clear: a
      // 3-neighbour cell should keep its through-line and leave the odd arm unjoined, rather
      // than be drawn as a turn that abandons one of two collinear neighbours.
      const hand = handOf(x, y);
      if (ringN && ringS) gid = hand === HAND_LEFT ? WALL.L : WALL.R;
      else if (ringE && ringW) gid = horizontal;
      // A turn takes its own stretch's handedness, which is the same value every other cell of
      // that stretch reads.
      else if (ringS && ringE) gid = hand === HAND_LEFT ? WALL.TL : WALL.STEP_E_TO_S;
      else if (ringS && ringW) gid = hand === HAND_LEFT ? WALL.STEP_W_TO_S : WALL.TR;
      else if (ringN && ringE) gid = hand === HAND_LEFT ? WALL.BL : WALL.STEP_E_TO_N;
      else if (ringN && ringW) gid = hand === HAND_LEFT ? WALL.STEP_W_TO_N : WALL.BR;
      // A dead end. Punching a door adds flanking wall AFTER the cleanup passes, so one
      // survives beside every doorway — and an uncapped band there shows raw fill against the
      // ground. The caps close it. A vertical dead end needs nothing: a rail is all stroke and
      // outline, with no fill to expose.
      else if (ringE) gid = WALL.BAND_END_W;
      else if (ringW) gid = WALL.BAND_END_E;
      else if (ringN || ringS) gid = hand === HAND_LEFT ? WALL.L : WALL.R;
      else { gid = horizontal; unresolved++; }

      // Buffered: `isRing` must keep seeing the sentinel while the pass is in flight, or
      // cells resolved early would stop counting as neighbours for the ones after them.
      resolved.push(i, gid);
    }
  }

  return { resolved, unresolved };
}

/**
 * Tiles enclosed by the perimeter wall, plus the interior bounding box so
 * placement sampling can aim inside the ring instead of across the whole map.
 */
function computeInterior(structureLayer, width, height) {
  const outside = new Uint8Array(width * height);
  const queue = [];

  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (structureLayer[i] === 0 && !outside[i]) { outside[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (outside[ni] || structureLayer[ni] !== 0) continue;
      outside[ni] = 1;
      queue.push(nx, ny);
    }
  }

  const mask = new Uint8Array(width * height);
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0 || outside[i]) continue;
      mask[i] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) return { mask, minX: 0, maxX: width - 1, minY: 0, maxY: height - 1 };
  return { mask, minX, maxX, minY, maxY };
}

/** True only if the whole w×h footprint at (x,y) sits inside the perimeter. */
function footprintInside(interior, width, height, x, y, w, h) {
  for (let ix = x; ix < x + w; ix++) {
    for (let iy = y; iy < y + h; iy++) {
      if (!inBounds(ix, iy, width, height)) return false;
      if (!interior.mask[idx(ix, iy, width)]) return false;
    }
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// The forest border (`BorderKind.FOREST`)
//
// The ring stays the playable area's edge (`computeInterior`), but nothing is drawn on it: the band
// outside it — `border.forest.depth` tiles — is packed with tree clusters on a SEALING LATTICE, and
// the ground and the margin's own trees carry on past it.
//
// Why a lattice of its own, not the biome's cluster grid. A cluster's collider is only its bottom
// 2×2 cells, and its crown rows above are walkable, so the biome grid's bands of clusters leave a
// corridor under every band's crowns, running the band's whole length: dense to look at, open to walk
// along, and a border built from it leaks sideways. The lattice is the biome grid TRANSPOSED: columns
// one cluster wide, each a stack of clusters crown-over-foot, every odd column shifted down a row or
// two. Then a crown gap in one column always has a neighbour's box beside it, so the boxes chain
// shut both across the band and along it, and every walkable pocket in it is closed. Only bands 3 and
// 4 tall work — a 5-tall cluster's three crown rows leave a gap no neighbour reaches across. Columns
// are world-aligned and every choice is `cellHash` of the block, so the border is a pure function of
// the world tile like the rest of the biome; only which blocks fit is the chunk's.
//
// Whether it is shut is not argued but CHECKED: `borderLeakTest` floods the chunk with a
// player-sized box against the real collider boxes and throws if it gets past the band.
//
// A link is an OPENING: a straight corridor cut through the band on the side facing the neighbour,
// a trail down it, and an invisible `area_exit` across it a few tiles out — see "Openings" below.
// Cutting the lattice is what can open it, so the cut is checked by the same flood, with the triggers
// standing in for the way out.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Chebyshev distance of every cell from the playable edge, both ways: `distOut` is 0 inside the
 * interior and counts tiles out from it (1 = the ring's own cells), `distIn` is 0 outside it and
 * counts tiles in.
 */
function borderZones(interior, width, height) {
  const count = width * height;
  const bfs = (isSource) => {
    const dist = new Int32Array(count).fill(-1);
    const queue = [];
    for (let i = 0; i < count; i++) if (isSource(i)) { dist[i] = 0; queue.push(i); }
    for (let qi = 0; qi < queue.length; qi++) {
      const i = queue[qi];
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (dist[ni] >= 0) continue;
          dist[ni] = dist[i] + 1;
          queue.push(ni);
        }
      }
    }
    return dist;
  };
  return { distOut: bfs((i) => interior.mask[i] === 1), distIn: bfs((i) => interior.mask[i] !== 1) };
}

/**
 * The lattice's cluster for block `bx` (a column, `columnWidth` tiles wide from world x
 * `bx · columnWidth`) in band `band` of that column: `{ object, x, y }`, the foot's world tile. Pure in
 * the block. The family is hashed; the variation steps by one per band down a column, so no cluster
 * repeats the one above it.
 */
function borderBlockCandidate(lattice, salt, bx, band) {
  const odd = bx & 1;
  const { top, h } = gridBand(lattice, band);
  const pool = lattice.pools[odd][h];
  const family = weightedKey(lattice.families, [...new Set(pool.map((o) => o.family))], cellHash(bx, band, salt));
  const variants = pool.filter((o) => o.family === family);
  const n = variants.length;
  const object = variants[(((band + (bx >> 1)) % n) + n) % n];
  return { object, x: bx * CONFIG.border.forest.columnWidth, y: top + (odd ? lattice.shift : 0) + h - 1 };
}

/**
 * Packs the forest border onto `objectLayer` and returns `{ placed, sheets }` — each `{ object, x, y }`
 * (chunk-local foot) and the sheets they came from. Two passes:
 *
 * 1. The SEAL: every block of the chunk's region's `BORDER_LATTICE`.
 * 2. The EDGE: in band cells the lattice left free, at `edgeChance` per cell, a single tree or a bush
 *    of the region's `edge` families with its foot there — bottom row first, so a tall tree takes a
 *    cell before a bush above it can. Dressing only; the lattice alone is shut.
 *
 * Either way an object is kept whole or not at all, when every cell is on the ground fill, free,
 * outside `keepOut` (the openings' corridors) and 2+ tiles off world water, and every FOOTPRINT cell lies
 * in the band (`1 ≤ distOut ≤ depth`) with ground all round it, so the forest floor laid under it
 * (`planBorderGround`) is a full tile there. Crowns may hang anywhere on the ground, over the playable
 * edge included — the player walks under them. Every choice is `cellHash` of the world block or tile.
 */
function placeForestBorder(biome, roomConfig, layers, occupancy, zones, keepOut, biomeGround) {
  const { width, height, globalX, globalY, region } = roomConfig;
  const { baseLayer, objectLayer } = layers;
  const { depth, columnWidth, edgeChance, edgeSizes } = CONFIG.border.forest;
  const lattice = BORDER_LATTICE[region];
  if (!lattice) throw new Error(`border.forest.regions has no lattice for region "${region}"`);
  const salt = biome.treeSalt + lattice.salt;
  const onBase = (x, y) => inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
  const nearWater = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const groundAround = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (!onBase(x + dx, y + dy)) return false;
    }
    return true;
  };
  const placed = [];
  const sheets = new Set();
  /** Places `object` with its foot at chunk cell (fx, fy) if it fits; whether it did. */
  const tryPlace = (object, fx, fy) => {
    const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
    const fits = cells.every((c) => {
      if (!onBase(c.x, c.y)) return false;
      const i = idx(c.x, c.y, width);
      if (objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i) || nearWater(c.x, c.y)) return false;
      return !c.blocks || (zones.distOut[i] >= 1 && zones.distOut[i] <= depth && groundAround(c.x, c.y));
    });
    if (!fits) return false;
    for (const c of cells) {
      objectLayer[idx(c.x, c.y, width)] = c.gid;
      occupancy[idx(c.x, c.y, width)] = true;
    }
    placed.push({ object, x: fx, y: fy });
    sheets.add(object.sheet);
    return true;
  };

  for (let bx = Math.floor(globalX / columnWidth); bx <= Math.floor((globalX + width - 1) / columnWidth); bx++) {
    const shift = bx & 1 ? lattice.shift : 0;
    const lastBand = gridBandAt(lattice, globalY + height - 1 - shift);
    for (let band = gridBandAt(lattice, globalY - shift); band <= lastBand; band++) {
      const { object, x, y } = borderBlockCandidate(lattice, salt, bx, band);
      tryPlace(object, x - globalX, y - globalY);
    }
  }
  const seal = placed.length;

  const edgeFamilies = [...new Set(lattice.edgePool.map((o) => o.family))];
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (zones.distOut[i] < 1 || zones.distOut[i] > depth || objectLayer[i] !== 0 || occupancy[i] || keepOut.has(i)) continue;
      const wx = globalX + x;
      const wy = globalY + y;
      if (cellHash(wx, wy, salt + 1) >= edgeChance) continue;
      const family = weightedKey(lattice.edge, edgeFamilies, cellHash(wx, wy, salt + 2));
      const ofFamily = lattice.edgePool.filter((o) => o.family === family);
      const sizes = [...new Set(ofFamily.map((o) => o.size))];
      const size = weightedKey(edgeSizes, sizes, cellHash(wx, wy, salt + 3)) ?? sizes[0];
      const variants = ofFamily.filter((o) => o.size === size);
      tryPlace(variants[Math.floor(cellHash(wx, wy, salt + 4) * variants.length)], x, y);
    }
  }
  return { placed, seal, sheets };
}

/** Collider boxes of a gid at cell (x, y), in the chunk's pixels, as `{ x0, y0, x1, y1 }`. */
function cellBoxesPx(gid, x, y) {
  return (OBJECT_TILE_COLLIDERS.get(gid) ?? []).map((b) => ({
    x0: x * CELL_PX + b.x, y0: y * CELL_PX + b.y, x1: x * CELL_PX + b.x + b.width, y1: y * CELL_PX + b.y + b.height,
  }));
}

/** A whole cell's box, in the chunk's pixels. */
function wholeCellPx(x, y) {
  return { x0: x * CELL_PX, y0: y * CELL_PX, x1: (x + 1) * CELL_PX, y1: (y + 1) * CELL_PX };
}

/**
 * The forest border's closure test. Built once over what stands now — every `objects` and
 * `structures` gid's real collider boxes (`OBJECT_TILE_COLLIDERS`), world water as whole tiles — it
 * returns `leak(extra)`, which adds the `extra` boxes and floods the chunk from every interior cell
 * with a `player`-sized box over 2 px steps. Escaping is the box's centre reaching a cell past the
 * band (`distOut > depth`), off the ground fill, or within 2 tiles of the map edge; `leak` returns
 * that cell, or null when the border is shut. `verify-maps.mjs` runs the same flood on the output.
 */
function borderLeakTest(width, height, layers, zones, biomeGround) {
  const { depth, player } = CONFIG.border.forest;
  const pxW = width * CELL_PX;
  const pxH = height * CELL_PX;
  const markInto = (blocked) => (b) => {
    for (let py = Math.max(0, b.y0); py < Math.min(pxH, b.y1); py++) {
      blocked.fill(1, py * pxW + Math.max(0, b.x0), py * pxW + Math.min(pxW, b.x1));
    }
  };
  const standing = new Uint8Array(pxW * pxH);
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    const y = (i - x) / width;
    for (const layer of [layers.objectLayer, layers.structureLayer]) cellBoxesPx(layer[i], x, y).forEach(markInto(standing));
    if (biomeGround[i] === Material.WATER) markInto(standing)(wholeCellPx(x, y));
  }
  const escaped = (cx, cy) => cx < 2 || cy < 2 || cx >= width - 2 || cy >= height - 2
    || layers.baseLayer[idx(cx, cy, width)] === 0 || zones.distOut[idx(cx, cy, width)] > depth;
  const STEP = 2;
  const cols = Math.ceil(pxW / STEP);

  return (extra) => {
    const blocked = standing.slice();
    extra.forEach(markInto(blocked));
    const sumW = pxW + 1;
    const sum = new Int32Array(sumW * (pxH + 1));
    for (let y = 0; y < pxH; y++) {
      let rowSum = 0;
      for (let x = 0; x < pxW; x++) {
        rowSum += blocked[y * pxW + x];
        sum[(y + 1) * sumW + x + 1] = sum[y * sumW + x + 1] + rowSum;
      }
    }
    const clear = (x, y) => x >= 0 && y >= 0 && x + player.w <= pxW && y + player.h <= pxH
      && sum[(y + player.h) * sumW + x + player.w] - sum[y * sumW + x + player.w] - sum[(y + player.h) * sumW + x] + sum[y * sumW + x] === 0;
    const seen = new Uint8Array(cols * Math.ceil(pxH / STEP));
    const queue = [];
    const visit = (x, y) => {
      const k = (y / STEP) * cols + x / STEP;
      if (seen[k] || !clear(x, y)) return;
      seen[k] = 1;
      queue.push(x, y);
    };
    for (let i = 0; i < width * height; i++) {
      if (zones.distOut[i] !== 0) continue;
      const x = i % width;
      visit(x * CELL_PX + 2, ((i - x) / width) * CELL_PX + 2);
    }
    for (let qi = 0; qi < queue.length; qi += 2) {
      const x = queue[qi];
      const y = queue[qi + 1];
      const cx = Math.floor((x + player.w / 2) / CELL_PX);
      const cy = Math.floor((y + player.h / 2) / CELL_PX);
      if (escaped(cx, cy)) return { x: cx, y: cy };
      visit(x + STEP, y);
      visit(x - STEP, y);
      visit(x, y + STEP);
      visit(x, y - STEP);
    }
    return null;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Openings — how a forest chunk is left (`border.forest.opening`)
//
// With no wall there is no door to put a link in. Each link is instead a straight corridor cut
// through the band on the side facing the neighbour, `width` lanes across, from the playable edge out
// to the edge of the map: the trees stop either side of it, a trail runs down it, and an invisible
// `area_exit` rectangle lies across it `trigger.inset` tiles past its mouth. Touching that is the
// transition; the trail and the trees carry on past it, so the player sees a path leading on, and is
// gone before they could reach the void. They come in on the neighbour's own trail back (`arrival`,
// read off that door by the game — see `arrivalTile` in src/entities/world/MapTransition.ts), so the
// two chunks need not touch: a trail out of one meets a trail into the next.
//
// The cut is described in a side's own axes (`Side`, `SIDE_AXES`): `lane` across the corridor, `u`
// outward along it. North and south corridors take whole lattice columns, which leaves the columns
// either side intact — their crown gaps open onto the corridor as dead ends. East and west ones cut
// across the columns, which can leave a pocket under the crowns running alongside the cut; the
// trigger reaches into the trees (`trigger.flank`) until it closes that too. Either way it is not
// argued: `placeForestOpenings` floods the border with every trigger plugged, and moves a corridor
// that leaks to its next bearing.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The opening a link would take at `bearing` (radians from the chunk's centre, y down), or null when a
 * corridor there would miss the playable area. Pure geometry, in chunk cells:
 *
 *   side      the `Side` the bearing faces (the nearest of the four)
 *   lanes     the corridor's lanes, `width` of them, centred where a ray at `bearing` leaves the
 *             interior — whole lattice columns on a north or south side
 *   edges     per lane, `u` of its outermost interior cell; `mouth` is one past the largest, the first
 *             `u` clear of the playable area in every lane
 *   cells     the corridor: every lane's cells past its edge, out to the map's edge (indices)
 *   reach     the corridor's cells up to one past the trigger — what the player can get into
 *   trigger   `(flank)` → the trigger's rectangle `{ x, y, w, h }`, `flank` tiles wider each side
 *   arrival   the cell a player coming in lands on: `arrival` tiles inside the edge, mid-corridor
 *   trail     per trail lane, its cells from `path.inward` inside the edge outward to the map's edge
 */
function openingAt(interior, width, height, globalX, bearing) {
  const { columnWidth, opening } = CONFIG.border.forest;
  const { width: across, trigger, arrival, path } = opening;
  const dx = Math.cos(bearing);
  const dy = Math.sin(bearing);
  const side = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? Side.EAST : Side.WEST) : (dy > 0 ? Side.SOUTH : Side.NORTH);
  const { toCell, toAxes } = SIDE_AXES[side];
  const inMap = (lane, u) => { const c = toCell(lane, u); return inBounds(c.x, c.y, width, height); };
  const at = (lane, u) => { const c = toCell(lane, u); return idx(c.x, c.y, width); };

  let hit = null;
  for (let t = 0; t < width + height; t += 0.5) {
    const x = Math.floor(width / 2 + dx * t);
    const y = Math.floor(height / 2 + dy * t);
    if (!inBounds(x, y, width, height)) break;
    if (interior.mask[idx(x, y, width)]) hit = { x, y };
  }
  if (!hit) return null;
  const centre = toAxes(hit.x, hit.y).lane;
  const first = side === Side.NORTH || side === Side.SOUTH
    ? Math.round((globalX + centre + 0.5 - across / 2) / columnWidth) * columnWidth - globalX
    : centre - Math.floor(across / 2);
  const lanes = Array.from({ length: across }, (_, k) => first + k);

  // Every u a lane has in the map, outward last. The map's u runs over [-size + 1, 0] on a north or
  // west side and [0, size - 1] otherwise.
  const span = side === Side.NORTH || side === Side.SOUTH ? height : width;
  const us = side === Side.NORTH || side === Side.WEST ? Array.from({ length: span }, (_, k) => k - span + 1) : Array.from({ length: span }, (_, k) => k);
  const edges = lanes.map((lane) => {
    let edge = null;
    for (const u of us) if (inMap(lane, u) && interior.mask[at(lane, u)]) edge = u;
    return edge;
  });
  if (edges.some((e) => e === null)) return null;
  const mouth = Math.max(...edges) + 1;

  const cells = new Set();
  const reach = new Set();
  const lastReach = mouth + trigger.inset + trigger.depth;
  lanes.forEach((lane, k) => {
    for (let u = edges[k] + 1; inMap(lane, u); u++) {
      cells.add(at(lane, u));
      if (u <= lastReach) reach.add(at(lane, u));
    }
  });
  if (!inMap(lanes[0], lastReach)) return null;

  const triggerAt = (flank) => {
    const a = toCell(first - flank, mouth + trigger.inset);
    const b = toCell(first + across - 1 + flank, mouth + trigger.inset + trigger.depth - 1);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
  };
  const mid = Math.floor(across / 2);
  const arrivalCell = toCell(lanes[mid], edges[mid] - (arrival - 1));
  if (!inBounds(arrivalCell.x, arrivalCell.y, width, height) || !interior.mask[idx(arrivalCell.x, arrivalCell.y, width)]) return null;

  const firstTrail = Math.floor((across - path.width) / 2);
  const trail = lanes.slice(firstTrail, firstTrail + path.width).map((lane) => {
    const k = lanes.indexOf(lane);
    const run = [];
    for (let u = edges[k] - path.inward + 1; inMap(lane, u); u++) run.push(toCell(lane, u));
    return run;
  });
  return { side, lanes, edges, mouth, cells, reach, triggerAt, arrival: arrivalCell, trail, edgeOf: (cell) => edges[lanes.indexOf(toAxes(cell.x, cell.y).lane)], uOf: (cell) => toAxes(cell.x, cell.y).u };
}

/**
 * Picks every link's opening, in link order: the first bearing of `opening.sweep` (degrees off the
 * neighbour's own bearing) whose corridor is clear of world water up to past its trigger and round its
 * arrival and trail, and keeps `spacing` tiles from every opening already chosen. `skip[k]` sweep steps
 * are passed over for link k — how `placeForestOpenings` moves a corridor that leaks. Throws when a
 * link has nowhere left.
 */
function planOpenings(links, roomConfig, interior, biomeGround, mapId, skip) {
  const { width, height, globalX } = roomConfig;
  const { sweep, spacing } = CONFIG.border.forest.opening;
  const wetNear = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const cellOf = (i) => ({ x: i % width, y: Math.floor(i / width) });
  const taken = new Uint8Array(width * height);
  const claim = (opening) => {
    const claimed = [...opening.cells, ...opening.trail.flat().map((c) => idx(c.x, c.y, width))];
    for (const i of claimed) {
      const { x, y } = cellOf(i);
      for (let dy = -spacing; dy <= spacing; dy++) {
        for (let dx = -spacing; dx <= spacing; dx++) if (inBounds(x + dx, y + dy, width, height)) taken[idx(x + dx, y + dy, width)] = 1;
      }
    }
  };
  return links.map(({ neighbor, destId }, k) => {
    const bearing = Math.atan2(neighbor.centerY - roomConfig.centerY, neighbor.centerX - roomConfig.centerX);
    let passed = 0;
    for (const degrees of sweep) {
      const opening = openingAt(interior, width, height, globalX, bearing + (degrees * Math.PI) / 180);
      if (!opening) continue;
      const trailInside = opening.trail.flat().filter((c) => opening.uOf(c) <= opening.edgeOf(c));
      if ([...opening.reach].some((i) => wetNear(cellOf(i).x, cellOf(i).y, 2))) continue;
      if ([opening.arrival, ...trailInside].some((c) => wetNear(c.x, c.y, 1))) continue;
      if ([...opening.cells, ...opening.trail.flat().map((c) => idx(c.x, c.y, width))].some((i) => taken[i])) continue;
      if (passed++ < skip[k]) continue;
      claim(opening);
      return { ...opening, destId, degrees };
    }
    throw new Error(`${mapId}: no opening toward ${destId} within ±${Math.max(...sweep)}° of its bearing is clear of water `
      + `and ${spacing} tiles from the other openings${skip[k] ? `, and shuts the border (${skip[k]} leaked)` : ''} — widen border.forest.opening.sweep`);
  });
}

/**
 * The forest border and its openings, together: each link's opening (`planOpenings`), the band packed
 * round the corridors (`placeForestBorder`), and the cut CHECKED with `borderLeakTest`, the triggers
 * plugged as the only way out, at the narrowest `trigger.flank` that shuts it. If none does, the
 * corridor the box got out beside moves to its next bearing and the border is packed again; a leak
 * nowhere near a corridor is the lattice's own, and throws.
 *
 * Returns `{ border, openings, flank }` — the border as `placeForestBorder` returns it; per link the
 * opening (see `openingAt`) plus its `destId` and the `degrees` it was turned off its bearing; and the
 * flank its trigger takes. Nothing is written to the plan or the interactables yet. `occupancy` gains
 * every corridor, trail and arrival cell, so nothing later can be placed in them.
 */
function placeForestOpenings(biome, roomConfig, layers, occupancy, interior, zones, biomeGround, links, mapId) {
  const { width, height } = roomConfig;
  const { flank } = CONFIG.border.forest.opening.trigger;
  const occupancyBefore = occupancy.slice();
  const rectPx = (r) => ({ x0: r.x * CELL_PX, y0: r.y * CELL_PX, x1: (r.x + r.w) * CELL_PX, y1: (r.y + r.h) * CELL_PX });
  const skip = links.map(() => 0);

  for (;;) {
    const openings = planOpenings(links, roomConfig, interior, biomeGround, mapId, skip);
    layers.objectLayer.fill(0);
    for (let i = 0; i < occupancy.length; i++) occupancy[i] = occupancyBefore[i];
    const keepOut = new Set(openings.flatMap((o) => [...o.cells]));
    for (const i of keepOut) occupancy[i] = true;
    for (const o of openings) {
      for (const c of o.trail.flat()) occupancy[idx(c.x, c.y, width)] = true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (inBounds(o.arrival.x + dx, o.arrival.y + dy, width, height)) occupancy[idx(o.arrival.x + dx, o.arrival.y + dy, width)] = true;
      }
    }
    const border = placeForestBorder(biome, roomConfig, layers, occupancy, zones, keepOut, biomeGround);
    const leak = borderLeakTest(width, height, layers, zones, biomeGround);

    let escape = null;
    for (const f of flank) {
      escape = leak(openings.map((o) => rectPx(o.triggerAt(f))));
      if (!escape) return { border, openings, flank: f };
    }
    // Blame the corridor the box got out beside. One nowhere near any is the lattice's own leak, which
    // no bearing would fix.
    const distance = (o) => Math.min(...[...o.cells].map((i) => Math.max(Math.abs((i % width) - escape.x), Math.abs(Math.floor(i / width) - escape.y))));
    const culprit = openings.reduce((best, o, k) => (best < 0 || distance(o) < distance(openings[best]) ? k : best), -1);
    if (culprit < 0 || distance(openings[culprit]) > 2 * CONFIG.border.forest.depth) {
      throw new Error(`${mapId}: the forest border leaks — a player-sized box gets out to (${escape.x}, ${escape.y}). `
        + 'Raise border.forest.depth, or check the region\'s lattice (bands / shift) in border.forest.regions');
    }
    console.log(`  ${mapId}: the opening toward ${openings[culprit].destId} at ${openings[culprit].degrees}° leaks past its trigger `
      + `at (${escape.x}, ${escape.y}) — trying the next bearing`);
    skip[culprit]++;
  }
}

/**
 * Dresses both flanks of every opening, right up to the corridor, from the mouth out to the end of
 * the ground — so a trail reads as a gap `width` tiles wide through a forest wall, inside the band and
 * past it. The cut is what needs it: a corridor drops every lattice cluster it touches, and across the
 * columns (an east or west side) that takes whole clusters out on both flanks, leaving a clearing.
 *
 * Every free cell within `opening.dressing.reach` tiles of a corridor is a candidate foot, bottom row
 * first: the first of a cluster of the border's families, a large, medium or small tree, or a bush of
 * its `edge` families (each variant hashed from the world tile) that fits whole is placed — every cell
 * free, on the ground fill, outside every corridor and 2+ tiles off world water, every footprint
 * outside the playable area with ground all round it. Dressing only: it adds colliders and never takes
 * one away, so the seal `placeForestOpenings` proved still holds, and the corridor itself stays clear.
 * Past the band, the ground under it is planned as the band's is (`blocked`, `borderFloor`, a tile
 * round), so every footprint is on a full tile. Returns `{ placed, sheets }`.
 */
function dressOpenings(roomConfig, openings, layers, occupancy, zones, biomeGround, plan) {
  const { width, height, globalX, globalY, region } = roomConfig;
  const { baseLayer, objectLayer } = layers;
  const { reach } = CONFIG.border.forest.opening.dressing;
  const lattice = BORDER_LATTICE[region];
  const salt = lattice.salt + 5;
  const corridor = new Set(openings.flatMap((o) => [...o.cells]));
  const near = new Uint8Array(width * height);
  for (const i of corridor) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) if (inBounds(x + dx, y + dy, width, height)) near[idx(x + dx, y + dy, width)] = 1;
    }
  }
  const onBase = (x, y) => inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
  const wet = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const groundAround = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!onBase(x + dx, y + dy)) return false;
    return true;
  };
  const clusters = OBJECTS_BY_ROLE[ObjectRole.CLUSTER].filter((o) => (lattice.families[o.family] ?? 0) > 0);
  const trees = (size) => lattice.edgePool.filter((o) => o.role === ObjectRole.TREE && o.size === size);
  const pools = [clusters, trees(TreeSize.LARGE), trees(TreeSize.MEDIUM), trees(TreeSize.SMALL),
    lattice.edgePool.filter((o) => o.family === Flora.BUSH)].filter((p) => p.length > 0);

  const placed = [];
  const sheets = new Set();
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!near[i] || corridor.has(i) || objectLayer[i] !== 0 || occupancy[i]) continue;
      for (const [k, pool] of pools.entries()) {
        const object = pool[Math.floor(cellHash(globalX + x, globalY + y, salt + k) * pool.length)];
        const cells = object.cells.map((c) => ({ x: x + c.dx, y: y + c.dy, gid: c.gid, blocks: c.blocks }));
        const fits = cells.every((c) => {
          if (!onBase(c.x, c.y)) return false;
          const ci = idx(c.x, c.y, width);
          if (!near[ci] || corridor.has(ci) || objectLayer[ci] !== 0 || occupancy[ci] || wet(c.x, c.y)) return false;
          return !c.blocks || (zones.distOut[ci] >= 1 && groundAround(c.x, c.y));
        });
        if (!fits) continue;
        for (const c of cells) {
          const ci = idx(c.x, c.y, width);
          objectLayer[ci] = c.gid;
          occupancy[ci] = true;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!onBase(c.x + dx, c.y + dy)) continue;
              const ni = idx(c.x + dx, c.y + dy, width);
              if (plan.floor[ni] === null) plan.blocked[ni] = 1;
              plan.borderFloor[ni] = 1;
            }
          }
        }
        placed.push({ object, x, y });
        sheets.add(object.sheet);
        break;
      }
    }
  }
  return { placed, sheets };
}

/**
 * Lays an opening's trail on the ground plan: `path.material` (or `desertMaterial`, where any of it is
 * desert) down each trail lane, stopping short of world water and at the end of the ground, as a
 * structure FLOOR — so the overlay's shape passes leave it alone, and the band's ban on patches does
 * not apply to it — with every other cell within a tile of it blocked, keeping other ground off it.
 */
function planTrail(plan, opening, biomeGround, baseLayer, width, height) {
  const { material, desertMaterial } = CONFIG.border.forest.opening.path;
  const wet = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const cells = opening.trail.map((run) => {
    const kept = [];
    for (const c of run) {
      if (baseLayer[idx(c.x, c.y, width)] === 0 || wet(c.x, c.y)) {
        if (opening.uOf(c) > opening.edgeOf(c)) break;
        kept.length = 0;
        continue;
      }
      kept.push(c);
    }
    return kept;
  }).flat();
  const chosen = cells.some((c) => plan.desert[idx(c.x, c.y, width)]) ? desertMaterial : material;
  const onTrail = new Set(cells.map((c) => idx(c.x, c.y, width)));
  for (const i of onTrail) {
    plan.floor[i] = chosen;
    plan.blocked[i] = 0;
  }
  for (const c of cells) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(c.x + dx, c.y + dy, width, height)) continue;
        const i = idx(c.x + dx, c.y + dy, width);
        if (!onTrail.has(i) && plan.floor[i] === null) plan.blocked[i] = 1;
      }
    }
  }
  return { material: chosen, cells: onTrail.size };
}

/**
 * Records what the forest border needs of the ground: `blocked` (no dirt, gravel or water) over the
 * band and its crowns' reach, and `clearInside` tiles into the playable area, so no pond or patch can
 * touch a cluster; and `borderFloor`, forest floor over the band plus one tile all round, so every
 * footprint cell is a FULL tile of it (`Footing.FULL_GRASS`) whatever the region — a desert's sand
 * included, which keeps a tile of grass off it (`generateGroundUnderlay`).
 */
function planBorderGround(plan, zones) {
  const { depth, clearInside } = CONFIG.border.forest;
  for (let i = 0; i < plan.blocked.length; i++) {
    const out = zones.distOut[i];
    const inside = zones.distIn[i];
    if ((out >= 1 && out <= depth + 3) || (out === 0 && inside <= clearInside)) plan.blocked[i] = 1;
    if ((out >= 1 && out <= depth + 1) || (out === 0 && inside <= 1)) plan.borderFloor[i] = 1;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Structure ground plans
//
// What the STRUCTURES want from Layer 2, as four per-cell masks over one chunk. The structural
// passes fill one in; `generateGroundOverlay` is the only thing that reads it.
//
// It exists because the overlay and the town are generated in one order and have to be decided in
// the other. A compound must know where the water is before it picks a spot, and the overlay must
// know where the compound is before it paints. So the overlay runs LAST, the structural passes run
// against a cheap pre-image of the water (`markPlannedWaterOccupied`), and everything they want the
// ground to do is RECORDED here rather than done to a layer that does not exist yet.
//
//   floor     an enclosure's own surface: this cell IS this material, and the clean-up's shape
//             passes may not touch it
//   blocked   no overlay material may be painted here at all — the band of bare grass round every
//             floored footprint, and the footprint of anything that wants no floor
//   keepDry   water may not be painted here, but a patch may: a door's approach corridor
//   wearable  this floor cell belongs to a compound, so `wearStructureFloors` may nibble it
//
// The clean-up's INVARIANT passes (`eraseUndersizedBlobs` / `separateMaterials` /
// `enforceMinThickness`) deliberately still run over the floors. They only ever erase, so the worst
// they can do to a courtyard is a cosmetic nibble, and in exchange a floor can never be the thing
// that ships an undrawable tile or a material-vs-material seam.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * An empty plan: no floors, nothing blocked, everything may be water. `desert` marks the cells a
 * world desert covers (`isDesert`) — filled in by `generateRoom`, read by every pass that would
 * otherwise put dirt or water there. `borderFloor` marks where a forest border wants forest floor on
 * `ground-underlay` (`planBorderGround`), read only by `generateGroundUnderlay`.
 */
function createGroundPlan(width, height) {
  const count = width * height;
  return {
    floor: new Array(count).fill(null),
    blocked: new Uint8Array(count),
    keepDry: new Uint8Array(count),
    wearable: new Uint8Array(count),
    desert: new Uint8Array(count),
    borderFloor: new Uint8Array(count),
  };
}

/**
 * A structure's floor material: the one already planned within `apron` of `bounds` if any, else a
 * weighted roll — and gravel outright in a desert, whose only overlay material it is. The roll is
 * made either way, so a desert moving does not shift the `rng()` stream under every later chunk.
 */
function rollFloorMaterial(plan, width, height, bounds, apron) {
  const { floorMaterials, floorWeights } = CONFIG.structureGround;
  const adopted = adoptFloorMaterial(plan, width, height, bounds, apron);
  if (adopted !== null) return adopted;
  const rolled = weightedPick(floorMaterials, floorWeights);
  const cx = Math.max(0, Math.min(width - 1, Math.round((bounds.minX + bounds.maxX) / 2)));
  const cy = Math.max(0, Math.min(height - 1, Math.round((bounds.minY + bounds.maxY) / 2)));
  return plan.desert[idx(cx, cy, width)] ? Material.GRAVEL : rolled;
}

/**
 * Whether the overlay may write `material` (or `null`, to erase) into cell `i`.
 *
 * Every write in the clean-up's shape passes goes through this, which is what keeps a floor from
 * being rounded off and keeps a free-form patch from growing one tile into an apron. Erasing a
 * blocked cell is allowed — it is already supposed to be grass; erasing a FLOOR cell is not, and
 * `wearStructureFloors` is the one pass that deliberately goes round this.
 */
function planAllows(plan, i, material) {
  if (plan.floor[i] !== null) return false;
  if (plan.blocked[i]) return material === null;
  if (material === Material.WATER && plan.keepDry[i]) return false;
  return true;
}

/**
 * The floor material already planned within `apron` tiles of `bounds`, or null if there is none.
 *
 * Callers consult this before rolling their own, so two enclosures that end up a tile or two apart
 * SHARE one surface rather than needing a grass gap between them that there is no room for — a pen
 * pitched beside a compound wall, or a door apron reaching toward one.
 */
function adoptFloorMaterial(plan, width, height, bounds, apron) {
  for (let y = bounds.minY - apron; y <= bounds.maxY + apron; y++) {
    for (let x = bounds.minX - apron; x <= bounds.maxX + apron; x++) {
      if (!inBounds(x, y, width, height)) continue;
      const material = plan.floor[idx(x, y, width)];
      if (material !== null) return material;
    }
  }
  return null;
}

/**
 * Reserves one structure's ground: every cell of `bounds` that `isFloor` accepts takes `material`,
 * and every other cell within `apron` tiles of `bounds` is blocked.
 *
 * The apron band is the whole proof of the grass-gap invariant for structure floors. Inside the band
 * a cell is either floor or forced grass, so a foreign material can only exist OUTSIDE it — at least
 * `apron + 1` tiles from the nearest floor cell, against a `materialGap` of 1. No case analysis per
 * structure kind, and nothing to re-derive when two of them land close together.
 *
 * `material` of null means "no floor, just keep the ground clean here", which is what a building
 * wants: its roof is solid, so the only thing it needs from Layer 2 is that no patch runs under and
 * past it.
 *
 * One rule makes nesting work, since a building or a pen may well land inside a compound's
 * courtyard: **an existing floor is never blocked.** Without it a building stamped in a yard would
 * scrub a 2-tile ring of grass out of the yard around itself, which reads as a hole rather than as a
 * building standing on the yard.
 */
function planStructureGround(plan, width, height, bounds, apron, isFloor, material, wearable = false) {
  for (let y = bounds.minY - apron; y <= bounds.maxY + apron; y++) {
    for (let x = bounds.minX - apron; x <= bounds.maxX + apron; x++) {
      if (!inBounds(x, y, width, height)) continue;
      const i = idx(x, y, width);
      if (material !== null && isFloor(x, y)) {
        plan.floor[i] = material;
        plan.blocked[i] = 0;
        if (wearable) plan.wearable[i] = 1;
        continue;
      }
      if (plan.floor[i] === null) plan.blocked[i] = 1;
    }
  }
}

/**
 * Marks a door's approach corridor as no-water on the plan.
 *
 * A door punched through the perimeter can land on a water blob, and water blocks — the map would
 * look connected while being a dead end. The corridor and one tile either side are covered, so the
 * player cannot be pinched by water lapping against the doorway either.
 *
 * This is a plan entry rather than a scrub of the finished layer because the overlay is now built
 * after the doors are punched. It only forbids WATER, so a dirt patch still runs through a doorway —
 * which is the behaviour the old post-hoc scrub had, and the reason a gate reads as a way in.
 */
function planDryCorridor(plan, width, height, doorX, doorY, inwardX, inwardY) {
  for (let step = -1; step <= 3; step++) {
    const px = doorX + inwardX * step;
    const py = doorY + inwardY * step;
    for (let side = -1; side <= 1; side++) {
      const sx = px + (inwardY === 0 ? 0 : side);
      const sy = py + (inwardX === 0 ? 0 : side);
      if (!inBounds(sx, sy, width, height)) continue;
      plan.keepDry[idx(sx, sy, width)] = 1;
    }
  }
}

/**
 * Nibbles the inside edge of every compound floor, so a courtyard reads as worn ground rather than
 * as a rectangle someone stamped.
 *
 * Only cells within `edgeWear.depth` of the footprint's edge are candidates — the middle of a yard
 * is swept, not worn through — and the noise decides which of them go, so the wear follows the
 * footprint's shape round its corner cuts and steps instead of eroding it evenly.
 *
 * Runs AFTER the shape passes (which would smooth the nibbles straight back out) and BEFORE the
 * invariant passes, so a 1-wide spur it leaves behind is still cleaned up.
 */
function wearStructureFloors(materials, plan, width, height) {
  const { chance, depth, frequency, noiseOffset } = CONFIG.structureGround.edgeWear;
  let worn = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!plan.wearable[i] || materials[i] !== plan.floor[i]) continue;
      if (groundNoise(x, y, frequency, noiseOffset) >= chance) continue;

      // Near the edge = some cell within `depth` is not this same floor. A neighbouring floor of the
      // same material counts as inside, so two enclosures sharing a surface are not worn apart.
      let nearEdge = false;
      for (let dy = -depth; dy <= depth && !nearEdge; dy++) {
        for (let dx = -depth; dx <= depth && !nearEdge; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          if (plan.floor[idx(x + dx, y + dy, width)] !== plan.floor[i]) nearEdge = true;
        }
      }
      if (!nearEdge) continue;

      materials[i] = null;
      worn++;
    }
  }

  return worn;
}

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2 — ground overlay
//
// Built in three stages over a per-cell MATERIAL grid (not GIDs):
//   1. paint   — noise blobs + curved paths write material names
//   2. clean   — erase undersized blobs, then force a grass gap between
//                different materials (separateMaterials)
//   3. resolve — turn the material grid into GIDs by picking an edge tile per
//                cell from its 8-neighbourhood (pickOverlayTile)
//
// Keeping paint and resolve apart is what lets stage 3 assume a clean invariant:
// every neighbour of an overlay cell is either the same material or grass.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The patch material the noise puts at one cell, or null for grass — the FIRST entry in
 * `CONFIG.groundOverlay.patches` whose noise fires, which is what gives that list its precedence.
 *
 * Split out of `paintMaterialPatches` so `markPlannedWaterOccupied` can ask where the water is going
 * to be before Layer 2 is built and get exactly the same answer, rather than a second threshold test
 * that could drift out of step with this one.
 */
function patchMaterialAt(x, y, desert) {
  const patches = desert ? CONFIG.biome.deserts.patches : CONFIG.groundOverlay.patches;
  for (const { material, frequency, threshold, noiseOffset } of patches) {
    if (groundNoise(x, y, frequency, noiseOffset) < threshold) return material;
  }
  return null;
}

/** Scatter organic noise blobs of each overlay material across the interior. */
function paintMaterialPatches(materials, width, height, interior, desert) {
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;
      if (materials[i] !== null) continue;
      materials[i] = patchMaterialAt(x, y, desert[i] === 1);
    }
  }
}

/**
 * Paint one curved path of `material` between two points.
 *
 * Width comes from CONFIG.paths.width. A width of 1 is allowed but cannot be
 * ragged on both banks — see the note on that config field. A dirt path stops at a
 * desert's edge (`desert`), as if the sand had drifted over it.
 */
function paintPath(materials, width, height, interior, desert, material, pathWidth, startX, startY, endX, endY) {
  const { curveStrength, curveSegments } = CONFIG.paths;

  const midX = (startX + endX) / 2 + randFloat(-curveStrength * width * 0.5, curveStrength * width * 0.5);
  const midY = (startY + endY) / 2 + randFloat(-curveStrength * height * 0.5, curveStrength * height * 0.5);

  const points = [];
  for (let i = 0; i <= curveSegments; i++) {
    const t = i / curveSegments;
    const u = 1 - t;
    const px = u * u * startX + 2 * u * t * midX + t * t * endX;
    const py = u * u * startY + 2 * u * t * midY + t * t * endY;
    points.push({ x: Math.round(px), y: Math.round(py) });
  }

  // Offsets covering a pathWidth×pathWidth brush centred on the spine. For even
  // widths the brush is biased one tile up/left, which is arbitrary but stable.
  const lo = -Math.floor((pathWidth - 1) / 2);
  const hi = lo + pathWidth - 1;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const ddx = p1.x - p0.x;
    const ddy = p1.y - p0.y;
    const steps = Math.max(Math.abs(ddx), Math.abs(ddy)) + 1;

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const pcx = Math.round(p0.x + ddx * t);
      const pcy = Math.round(p0.y + ddy * t);

      for (let pw = lo; pw <= hi; pw++) {
        for (let ph = lo; ph <= hi; ph++) {
          const px = pcx + pw;
          const py = pcy + ph;
          if (!inBounds(px, py, width, height)) continue;
          const pi = idx(px, py, width);
          if (!interior.mask[pi]) continue;
          if (material === Material.DIRT && desert[pi]) continue;
          materials[pi] = material;
        }
      }
    }
  }
}

/**
 * Label 4-connected components of each material. Returns per-cell component ids
 * (-1 for grass) and each component's tile count.
 */
function labelMaterialBlobs(materials, width, height) {
  const label = new Int32Array(width * height).fill(-1);
  const sizes = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = idx(x, y, width);
      if (label[start] !== -1) continue;
      const material = materials[start];
      if (material === null) continue;

      const id = sizes.length;
      let size = 0;
      const queue = [x, y];
      label[start] = id;

      let qi = 0;
      while (qi < queue.length) {
        const qx = queue[qi++];
        const qy = queue[qi++];
        size++;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          const nx = qx + dx;
          const ny = qy + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const ni = idx(nx, ny, width);
          if (label[ni] !== -1) continue;
          if (materials[ni] !== material) continue;
          label[ni] = id;
          queue.push(nx, ny);
        }
      }
      sizes.push(size);
    }
  }

  return { label, sizes };
}

/** Erase blobs below `minFeatureSize` back to grass. Returns tiles erased. */
function eraseUndersizedBlobs(materials, width, height, minFeatureSize) {
  const blobs = labelMaterialBlobs(materials, width, height);
  let erased = 0;
  for (let i = 0; i < width * height; i++) {
    const id = blobs.label[i];
    if (id === -1 || blobs.sizes[id] >= minFeatureSize) continue;
    materials[i] = null;
    erased++;
  }
  return erased;
}

/**
 * Force at least `gap` tiles of grass between any two DIFFERENT overlay
 * materials, by erasing cells that sit too close to a foreign material.
 *
 * This is the invariant the whole two-layer design rests on: with no
 * material-vs-material adjacency anywhere, every overlay edge tile is guaranteed
 * to have the `ground-base` grass fill beneath it, so a single overlay layer can
 * express every transition on the map. It also means `pickOverlayTile` only ever
 * has to answer "same material or grass?" about a neighbour.
 *
 * Erasing the higher-indexed material rather than both keeps the result
 * deterministic and stops two adjacent blobs from mutually annihilating.
 */
function separateMaterials(materials, width, height, gap) {
  const priority = new Map(OVERLAY_MATERIALS.map((m, i) => [m, i]));
  const doomed = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;

      let foreignNearby = false;
      for (let dy = -gap; dy <= gap && !foreignNearby; dy++) {
        for (let dx = -gap; dx <= gap && !foreignNearby; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const other = materials[idx(nx, ny, width)];
          if (other === null || other === material) continue;
          // Only the lower-priority material yields, so exactly one side erases.
          if (priority.get(other) < priority.get(material)) foreignNearby = true;
        }
      }
      if (foreignNearby) doomed.push(i);
    }
  }

  for (const i of doomed) materials[i] = null;
  return doomed.length;
}

/**
 * Roughen every material outline with a high-frequency noise, so boundaries wobble
 * per-tile instead of running straight.
 *
 * Without this, edges follow either a noise iso-contour or the square path brush,
 * and both produce long axis-aligned runs that read as machine-made. Only BOUNDARY
 * cells are touched — interiors are left alone, so blobs keep their mass — and a
 * cell is only added where two or more cardinal neighbours already share the
 * material, which keeps additions attached rather than sprouting speckles.
 *
 * Every write goes through `planAllows`, so a patch cannot wobble one tile into a structure's apron
 * and a structure's floor is not roughened — its outline is the footprint, and `wearStructureFloors`
 * is what makes that outline ragged.
 */
function jitterBoundaries(materials, width, height, interior, plan) {
  const { amplitude, frequency, noiseOffset } = CONFIG.groundOverlay.edgeJitter;
  const source = materials.slice();

  const countSame = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Signed offset in [-amplitude/2, +amplitude/2]: positive grows, negative eats.
      const n = (groundNoise(x, y, frequency, noiseOffset) - 0.5) * amplitude;
      const material = source[i];

      if (material !== null) {
        // Erode only where the cell is already on the outline.
        if (n < -0.1 && countSame(x, y, material) < 4 && planAllows(plan, i, null)) materials[i] = null;
        continue;
      }

      // Grow into grass, but only alongside an existing edge, and never into the
      // gap between two materials — separateMaterials reopens those below, and
      // filling one here would only be undone.
      if (n <= 0.1) continue;
      let candidate = null;
      let mixed = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        if (candidate !== null && other !== candidate) mixed = true;
        candidate = other;
      }
      if (candidate === null || mixed) continue;
      if (countSame(x, y, candidate) >= 2 && planAllows(plan, i, candidate)) materials[i] = candidate;
    }
  }
}

/**
 * Curvature smoothing — a majority filter over the 3×3 neighbourhood.
 *
 * Each cell takes whatever most of its nine neighbours are. This is the main
 * roundness lever: on a convex corner only 4 of 9 neighbours are material, so the
 * corner is cut; on a concave dent 6 of 9 are, so the dent fills; along a straight
 * edge it is exactly 6 of 9 either way and nothing moves. Iterating therefore
 * chamfers a square blob toward a circle while leaving overall mass alone — which is
 * why this rounds without eroding the way a plain shave-and-fill pass does.
 *
 * `threshold` is how many of the nine must be material for a cell to be material.
 * 5 = round aggressively, 6 = gentler (a corner needs a clearer majority to survive).
 *
 * Only ONE material is considered per cell — the dominant neighbouring one — and a
 * cell is never filled where two materials compete, so the grass gap is preserved.
 */
function smoothCurvature(materials, width, height, interior, threshold, plan) {
  const source = materials.slice();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Tally the 3×3 block, including the cell itself.
      const tally = new Map();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          // Off-map mirrors the cell itself, so an edge-touching blob is neither
          // eaten nor grown by the map boundary.
          const material = inBounds(nx, ny, width, height) ? source[idx(nx, ny, width)] : source[i];
          if (material === null) continue;
          tally.set(material, (tally.get(material) ?? 0) + 1);
        }
      }

      if (tally.size !== 1) continue; // grass gap, or a tie — leave it alone
      const [[material, count]] = [...tally];
      // A structure's floor is not a blob to be rounded, and its apron is not a dent to be filled.
      const next = count >= threshold ? material : null;
      if (planAllows(plan, i, next)) materials[i] = next;
    }
  }
}

/**
 * Round blobs off: shave protruding knobs, then fill single-tile notches.
 *
 * A cell with at most one same-material cardinal neighbour is a spike or a lone
 * speckle — erasing it is what turns a jagged outline into a curved one. Filling a
 * grass cell that has three or more material neighbours closes the matching concave
 * dent, so rounding does not just eat the blob from outside.
 *
 * Both halves read from a snapshot so the result does not depend on scan order.
 */
function roundBlobs(materials, width, height, interior, plan) {
  const source = materials.slice();

  const sameCount = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      // Off-map counts as same, so a blob touching the edge is not shaved away.
      if (!inBounds(nx, ny, width, height)) { n++; continue; }
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;
      const material = source[i];

      if (material !== null) {
        if (sameCount(x, y, material) <= 1 && planAllows(plan, i, null)) materials[i] = null;
        continue;
      }

      // Concave notch: pick the dominant neighbouring material, and only if it is
      // unambiguous — filling between two materials would break the grass gap.
      const tally = new Map();
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        tally.set(other, (tally.get(other) ?? 0) + 1);
      }
      if (tally.size !== 1) continue;
      const [[material2, count]] = [...tally];
      if (count >= 3 && planAllows(plan, i, material2)) materials[i] = material2;
    }
  }
}

/**
 * Erase anything narrower than `minThickness`, measured per axis.
 *
 * A cell is too thin when it has background on BOTH sides along either axis, which
 * is exactly the geometry the tilesheet cannot draw — a 1-tile peninsula, spur or
 * path. `pickOverlayTile` would fall back to a single edge tile there, leaving one
 * bank hard-seamed against the grass. Iterated to a fixed point, since erasing one
 * cell can expose its neighbour as thin in turn.
 */
function enforceMinThickness(materials, width, height, minThickness) {
  if (minThickness <= 1) return 0;
  let erased = 0;

  for (let pass = 0; pass < width + height; pass++) {
    const doomed = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = idx(x, y, width);
        const material = materials[i];
        if (material === null) continue;

        // Off-map counts as same material — the wall ring hides that boundary, so
        // a blob running off the edge is not actually a thin spur.
        const same = (nx, ny) => {
          if (!inBounds(nx, ny, width, height)) return true;
          return materials[idx(nx, ny, width)] === material;
        };

        const thinHorizontally = !same(x - 1, y) && !same(x + 1, y);
        const thinVertically = !same(x, y - 1) && !same(x, y + 1);
        if (thinHorizontally || thinVertically) doomed.push(i);
      }
    }

    if (doomed.length === 0) break;
    for (const i of doomed) materials[i] = null;
    erased += doomed.length;
  }

  return erased;
}

/**
 * Every top-left (x, y) whose `size`×`size` window satisfies `inside(nx, ny)` at all cells,
 * passed to `visit`. Windows may hang off the map; `inside` decides what off-map means.
 */
function forEachFullWindow(width, height, size, inside, visit) {
  forEachFullStamp(width, height, squareStamp(size), size, inside, visit);
}

/** Every top-left (x, y) whose `stamp` (cell offsets within a `size`² box) is all `inside`. */
function forEachFullStamp(width, height, stamp, size, inside, visit) {
  for (let y = 1 - size; y < height; y++) {
    for (let x = 1 - size; x < width; x++) {
      if (stamp.every(({ dx, dy }) => inside(x + dx, y + dy))) visit(x, y);
    }
  }
}

/** The cells of a `size`×`size` square, as offsets from its top-left. */
function squareStamp(size) {
  const cells = [];
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) cells.push({ dx, dy });
  return cells;
}

/** A `size`×`size` square with its four corner cells removed — water's rounded building block. */
function roundedStamp(size) {
  const last = size - 1;
  return squareStamp(size).filter(({ dx, dy }) => !((dx === 0 || dx === last) && (dy === 0 || dy === last)));
}

/** Marks every cell of every full `stamp` placement in a fresh mask. */
function stampCoverage(width, height, stamp, size, inside) {
  const covered = new Uint8Array(width * height);
  forEachFullStamp(width, height, stamp, size, inside, (wx, wy) => {
    for (const { dx, dy } of stamp) {
      if (inBounds(wx + dx, wy + dy, width, height)) covered[idx(wx + dx, wy + dy, width)] = 1;
    }
  });
  return covered;
}

/**
 * Morphological opening of the water by a rounded `minWidth` stamp (`roundedStamp`): a water cell
 * survives only if some fully-water stamp covers it. What is left is a union of stamps, so no part
 * of a lake or river is thin in ANY direction — diagonals included, which the per-axis
 * `enforceMinThickness` cannot see — every spike, sliver and narrow neck goes back to grass, and no
 * convex corner is square: every corner of the union is a stamp's chamfered corner, and adding
 * water can only fill a step in, never straighten one. Only erases water, and is idempotent.
 * Returns tiles erased.
 *
 * Off-map counts as water, for the same reason it counts as same-material in `enforceMinThickness`:
 * the wall ring hides that boundary, so water running off the edge is not a thin spur. So does a
 * `beyond` cell — one with no `ground-base`, past the edge of the drawn ground: a world river
 * grazing a chunk's margin lands only a sliver on the ground, and that sliver is the edge of a
 * full-width river, not a thin one.
 */
function enforceWaterMinWidth(materials, width, height, minWidth, beyond) {
  if (minWidth <= 1) return 0;
  const isWater = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const keep = stampCoverage(width, height, roundedStamp(minWidth), minWidth, isWater);

  let erased = 0;
  for (let i = 0; i < materials.length; i++) {
    if (materials[i] === Material.WATER && !keep[i]) {
      materials[i] = null;
      erased++;
    }
  }
  return erased;
}

/**
 * The water cell at the inside of every square CONCAVE shore corner: a 2×2 block of dry ground
 * whose two outer sides are straight runs of water, wrapping it in an L. `fillWaterNotches` rounds
 * these by flooding the corner, but only where the plan lets it — a door's dry approach, a floor's
 * apron or the land along the wall ring is never flooded, and those can leave a right angle behind.
 * Off-map and `beyond` cells count as water, as in `enforceWaterMinWidth`.
 */
function squareShoreCorners(materials, width, height, beyond) {
  const wet = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const real = (x, y) => inBounds(x, y, width, height) && materials[idx(x, y, width)] === Material.WATER;
  const corners = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        if (wet(x, y) || wet(x + sx, y) || wet(x, y + sy) || wet(x + sx, y + sy)) continue;
        if (real(x - sx, y) && real(x - sx, y + sy) && real(x, y - sy) && real(x + sx, y - sy) && real(x - sx, y - sy)) {
          corners.push(idx(x - sx, y - sy, width));
        }
      }
    }
  }
  return corners;
}

/**
 * Rounds the square concave corners `fillWaterNotches` was not allowed to, from the WATER side: the
 * cell at the inside of the L goes back to grass, which turns the right angle into a step, and the
 * rounded opening then re-runs so the cut leaves no sliver. A couple of rounds reach a fixed point,
 * since a cut can expose a corner one cell further in. Only erases water. Returns tiles erased.
 */
function chamferSquareShoreCorners(materials, width, height, minWidth, beyond) {
  let erased = 0;
  for (let round = 0; round < 4; round++) {
    const corners = squareShoreCorners(materials, width, height, beyond);
    if (corners.length === 0) break;
    for (const i of corners) materials[i] = null;
    erased += corners.length + enforceWaterMinWidth(materials, width, height, minWidth, beyond);
  }
  return erased;
}

/**
 * Erases every body of water (4-connected) that holds no full `core`×`core` square of water — the
 * size floor for a pond, stricter than `minFeatureSize`, which counts tiles and so keeps a long
 * thin puddle that `enforceWaterMinWidth` has only just made legal. Whole bodies go or stay, so it
 * cannot leave a thin edge behind, and it only erases, so it breaks no invariant.
 *
 * Off-map and `beyond` cells (no `ground-base`) count as water: the only water reaching the edge
 * of the ground is a world lake or river running on past this chunk, and a slice of one must not
 * vanish for being a slice.
 */
function eraseWaterWithoutCore(materials, width, height, core, beyond) {
  const isWater = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const { label } = labelMaterialBlobs(materials, width, height);
  const keep = new Set();
  forEachFullWindow(width, height, core, isWater, (wx, wy) => {
    // Every body of water the window touches — it may straddle the edge of the ground.
    for (let dy = 0; dy < core; dy++) {
      for (let dx = 0; dx < core; dx++) {
        if (!inBounds(wx + dx, wy + dy, width, height)) continue;
        const id = label[idx(wx + dx, wy + dy, width)];
        if (id >= 0) keep.add(id);
      }
    }
  });

  let erased = 0;
  for (let i = 0; i < materials.length; i++) {
    if (materials[i] === Material.WATER && !keep.has(label[i])) {
      materials[i] = null;
      erased++;
    }
  }
  return erased;
}

/**
 * Morphological closing's other half: fills with water every grass cell that no fully-dry rounded
 * `minWidth` stamp covers — the narrow notches and inlets that cut into a lake, the grass seams
 * between two lobes of one, and the square inside corner of an L-shaped shore. The concave
 * counterpart of `enforceWaterMinWidth`, run before it so the opening rounds what this leaves.
 *
 * Deliberately conservative about what it floods: only interior grass the plan allows to be water,
 * and never a cell beside dirt or gravel (separation would only erase it again). Off-map and
 * out-of-interior cells count as DRY, so the strip of land along the wall ring is never closed up.
 */
function fillWaterNotches(materials, width, height, interior, minWidth, plan) {
  if (minWidth <= 1) return 0;
  const isDry = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return !interior.mask[i] || materials[i] !== Material.WATER;
  };
  const dry = stampCoverage(width, height, roundedStamp(minWidth), minWidth, isDry);

  const besideOtherMaterial = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const m = materials[idx(x + dx, y + dy, width)];
        if (m !== null && m !== Material.WATER) return true;
      }
    }
    return false;
  };

  const flooded = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (dry[i] || materials[i] !== null || !interior.mask[i]) continue;
      if (besideOtherMaterial(x, y) || !planAllows(plan, i, Material.WATER)) continue;
      flooded.push(i);
    }
  }
  for (const i of flooded) materials[i] = Material.WATER;
  return flooded.length;
}

// Cardinal bits used by the overlay tile picker. A bit is SET when that
// neighbour is the SAME material (so no edge is needed on that side) and CLEAR
// when it is grass (so the tile must be ragged that way).
const N = 1, E = 2, S = 4, W = 8;

/**
 * BITMASK -> group 1 edge tile, keyed by the 4-bit cardinal mask of same-material
 * neighbours. A cleared bit means grass lies that way, so we want the tile whose
 * ragged side faces it.
 *
 * Two entries are unrepresentable and deliberately absent:
 *   E|W  (grass to N and S)  — a 1-tile-tall horizontal strip
 *   N|S  (grass to E and W)  — a 1-tile-wide vertical strip
 * No tile in the 15-tile sheet has two OPPOSITE transparent edges. Those cells,
 * and the 0-3 bit cases below them, fall through to the single-side fallback in
 * pickOverlayTile.
 */
const CARDINAL_TILE_TABLE = {
  [N | E | S | W]: Tile.CENTER,      // fully surrounded — diagonals decide
  [E | S | W]: Tile.EDGE_N,          // grass north
  [N | S | W]: Tile.EDGE_E,          // grass east
  [N | E | W]: Tile.EDGE_S,          // grass south
  [N | E | S]: Tile.EDGE_W,          // grass west
  [S | W]: Tile.CORNER_NE,           // grass north + east
  [S | E]: Tile.CORNER_NW,           // grass north + west
  [N | W]: Tile.CORNER_SE,           // grass south + east
  [N | E]: Tile.CORNER_SW,           // grass south + west
};

/**
 * When all four cardinals are the same material but a DIAGONAL is grass, the
 * grass pokes in as a concave notch — that is what the group 2 inner corners are
 * for. Two opposite notches at once are covered by the group 3 slashes.
 */
const DIAGONAL_TILES = [
  { dx: -1, dy: -1, key: 'NW', tile: Tile.INNER_NW },
  { dx: 1, dy: -1, key: 'NE', tile: Tile.INNER_NE },
  { dx: -1, dy: 1, key: 'SW', tile: Tile.INNER_SW },
  { dx: 1, dy: 1, key: 'SE', tile: Tile.INNER_SE },
];

/**
 * Pick the sheet tile for one overlay cell from its 8 neighbours.
 *
 * Out-of-bounds and non-interior neighbours count as SAME material, so a blob
 * running into the map edge or the wall ring is not given a pointless ragged
 * edge against something the player cannot see past.
 *
 * `stats.hardEdge` counts cells that fell back to a single-side tile because the
 * geometry needs two opposite ragged edges (1-wide paths and spurs). Those cells
 * are ragged on one side and hard-edged on the other — a known limitation of the
 * art, not a bug. See CONFIG.paths.width.
 */
function pickOverlayTile(materials, width, height, x, y, material, stats, beyond) {
  // Past the edge of the drawn ground counts as same, like off-map: the world past it carries the
  // material on (a desert's sand, a lake), so a ragged edge there would draw a grass seam that isn't.
  const sameAt = (nx, ny) => {
    if (!inBounds(nx, ny, width, height)) return true;
    const i = idx(nx, ny, width);
    return beyond[i] === 1 || materials[i] === material;
  };

  let mask = 0;
  if (sameAt(x, y - 1)) mask |= N;
  if (sameAt(x + 1, y)) mask |= E;
  if (sameAt(x, y + 1)) mask |= S;
  if (sameAt(x - 1, y)) mask |= W;

  const tile = CARDINAL_TILE_TABLE[mask];

  if (tile === Tile.CENTER) {
    // Fully surrounded: only the diagonals can still need cutting.
    const open = DIAGONAL_TILES.filter((d) => !sameAt(x + d.dx, y + d.dy));
    if (open.length === 0) return Tile.CENTER;
    if (open.length === 1) return open[0].tile;

    const keys = new Set(open.map((d) => d.key));
    if (open.length === 2) {
      if (keys.has('NE') && keys.has('SW')) return Tile.BACK_SLASH;
      if (keys.has('NW') && keys.has('SE')) return Tile.FORWARD_SLASH;
    }
    // Three or four open diagonals, or two adjacent ones: no single tile draws
    // it. Cut the first in a fixed order so output stays deterministic.
    stats.ambiguousDiagonals++;
    return open[0].tile;
  }

  if (tile !== undefined) return tile;

  // Unrepresentable: grass on two opposite sides, or on three or four sides.
  // Fall back to the edge tile for one of the open sides, preferring west then
  // north so a 1-wide vertical path is consistently ragged on its west bank and
  // a 1-wide horizontal path on its north bank.
  stats.hardEdge++;
  if (!(mask & W)) return Tile.EDGE_W;
  if (!(mask & N)) return Tile.EDGE_N;
  if (!(mask & E)) return Tile.EDGE_E;
  return Tile.EDGE_S;
}

/**
 * Turn the cleaned material grid into overlay GIDs. Runs after
 * separateMaterials, so every neighbour of an overlay cell is either the same
 * material or grass.
 */
function resolveOverlayGids(materials, overlayLayer, width, height, beyond) {
  const stats = { cells: 0, hardEdge: 0, ambiguousDiagonals: 0 };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;
      const tile = pickOverlayTile(materials, width, height, x, y, material, stats, beyond);
      overlayLayer[i] = gidFor(material, tile);
      stats.cells++;
    }
  }

  return stats;
}

/**
 * Full Layer 2 build: paint blobs and paths, stamp the biome's water, clean up, ford, resolve to
 * GIDs.
 *
 * `biomeGround` is the world biome's material per cell, or null (see `biomeCellAt`): a lake or a
 * river anywhere, the outside ground's patches in the margin. It is stamped over the chunk's own
 * paint and BEFORE the clean-up, so a river is roughened, rounded and given edge tiles exactly like
 * a patch is; water is then forded AFTER the clean-up, because the majority filter could otherwise
 * fill a ford back in.
 *
 * `plan` is what the town already decided it wants from this layer (see `createGroundPlan`), and it
 * is applied LAST of the three paint sources — after the biome, so a lake cannot reach into a
 * courtyard any more than a noise blob can.
 */
function generateGroundOverlay(overlayLayer, width, height, interior, biomeGround, plan, baseLayer) {
  const { minFeatureSize, materialGap } = CONFIG.groundOverlay;
  const materials = new Array(width * height).fill(null);
  // Past the edge of the drawn ground — the water-width rules treat it like off-map.
  const beyond = Uint8Array.from(baseLayer, (gid) => (gid === 0 ? 1 : 0));

  paintMaterialPatches(materials, width, height, interior, plan.desert);

  // Paths go on after the blobs so a route is never chopped up by a patch.
  const pathCount = randInt(CONFIG.paths.count.min, CONFIG.paths.count.max);
  const spanX = Math.floor(width * 0.3);
  const spanY = Math.floor(height * 0.3);
  const mcx = Math.floor(width / 2);
  const mcy = Math.floor(height / 2);

  for (let p = 0; p < pathCount; p++) {
    const pathWidth = randInt(CONFIG.paths.width.min, CONFIG.paths.width.max);
    const material = pick(CONFIG.paths.material);
    const sx = mcx + randInt(-spanX, spanX);
    const sy = mcy + randInt(-spanY, spanY);
    const ex = mcx + randInt(-spanX, spanX);
    const ey = mcy + randInt(-spanY, spanY);
    paintPath(materials, width, height, interior, plan.desert, material, pathWidth, sx, sy, ex, ey);
  }

  for (let i = 0; i < materials.length; i++) {
    if (biomeGround[i]) materials[i] = biomeGround[i];
  }

  // The town's ground, over both. A floored footprint takes its material outright; everything the
  // plan blocks goes back to grass, which is what stops a patch or a path running through a wall.
  let floored = 0;
  let clipped = 0;
  for (let i = 0; i < materials.length; i++) {
    if (plan.floor[i] !== null) {
      materials[i] = plan.floor[i];
      floored++;
    } else if (plan.blocked[i]) {
      if (materials[i] !== null) clipped++;
      materials[i] = null;
    } else if (plan.keepDry[i] && materials[i] === Material.WATER) {
      materials[i] = null;
    }
  }

  // Cleanup. Order matters: roughen the outlines first so the rounding passes have
  // something irregular to round, and run the thickness rule LAST of the shape
  // passes, since jitter and rounding can both leave a 1-tile spur behind.
  jitterBoundaries(materials, width, height, interior, plan);
  for (let pass = 0; pass < CONFIG.groundOverlay.curvaturePasses; pass++) {
    smoothCurvature(materials, width, height, interior, CONFIG.groundOverlay.curvatureThreshold, plan);
  }
  for (let pass = 0; pass < CONFIG.groundOverlay.smoothPasses; pass++) {
    roundBlobs(materials, width, height, interior, plan);
  }
  fillWaterNotches(materials, width, height, interior, CONFIG.groundOverlay.waterMinWidth, plan);

  // After the shape passes, which would smooth the nibbles back out, and before the invariant ones,
  // which clean up any spur it leaves.
  const worn = wearStructureFloors(materials, plan, width, height);

  let erased = eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  let separated = 0;
  let thinned = 0;

  // Separation only erases, which can expose a thin spur; thinning only erases,
  // which can widen a gap but never close one. So a couple of rounds reach a fixed
  // point where both invariants hold at once.
  for (let round = 0; round < 3; round++) {
    const s = separateMaterials(materials, width, height, materialGap);
    const t = enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness)
      + enforceWaterMinWidth(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
    separated += s;
    thinned += t;
    if (s === 0 && t === 0) break;
  }

  const fords = fordAcrossWater(materials, width, height, interior, CONFIG.biome.rivers.fordWidth);

  // Both passes can strand fragments below the size floor — and so can a ford. The water width
  // goes last: it only erases water, so it cannot undo either of the others, and a ford's square
  // cut is exactly what leaves a 1-2 tile sliver of bank behind.
  erased += eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  thinned += enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);
  thinned += enforceWaterMinWidth(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
  thinned += chamferSquareShoreCorners(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
  erased += eraseWaterWithoutCore(materials, width, height, CONFIG.groundOverlay.waterMinCore, beyond);

  const stats = resolveOverlayGids(materials, overlayLayer, width, height, beyond);
  return { ...stats, erased, separated, thinned, fords, floored, clipped, worn };
}

/**
 * Layer 1b — `ground-underlay`: sand and forest floor. Built from the FINISHED overlay, because where
 * they may go depends on where the water and gravel ended up, and the overlay never reads it back:
 * the underlay is beneath every overlay material, so nothing drawn over it has to know it is there.
 *
 * Every cell asks `underlayWanted` — the same rule the world-map gaps use — and the answer is then
 * cleaned up like an overlay material (rounded, undersized blobs and 1-wide spurs erased), since both
 * are drawn with the same 15-tile edge sheet and have the same geometry limits. A biome FILL (a
 * desert's sand, a forest's floor) covers the town's ground too; a sand patch or beach keeps off the
 * plan's floors and aprons like every other patch, and keeps a grass gap from forest floor, since
 * two materials on one layer cannot touch.
 *
 * One rule is what "seamless" means at a shore: **land underlay never touches water that has no
 * underlay of the same material beneath it.** Such water draws grass through its ragged edge, which
 * would leave a hairline of grass between the bank and the water. So a beach either runs under the
 * water it meets or stops a tile short of it.
 */
function generateGroundUnderlay(underlayLayer, overlayLayer, baseLayer, width, height, globalX, globalY, plan, biome) {
  const count = width * height;
  const ground = overlayLayer.map(overlayMaterialOf);
  const wet = (x, y) => inBounds(x, y, width, height) && ground[idx(x, y, width)] === Material.WATER;
  const { gravelGap } = CONFIG.biome.sand;

  const materials = new Array(count).fill(null);
  // Where the clean-up may not grow anything back: off the base shell, and outside a biome fill,
  // every cell `underlayWanted` turned down for a reason other than noise (gravel or forest floor
  // near, the town's ground, water with no beach).
  const underlayPlan = createGroundPlan(width, height);
  let filled = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0) { underlayPlan.blocked[i] = 1; continue; }
      const wx = globalX + x;
      const wy = globalY + y;
      // A forest border's floor wins over everything, a desert included, and keeps a tile of grass
      // round it as a forest blob's does.
      if (plan.borderFloor[i] === 1) {
        materials[i] = Material.FOREST_FLOOR;
        underlayPlan.floor[i] = Material.FOREST_FLOOR;
        filled++;
        continue;
      }
      const nearBorder = nearBorderFloor(plan, x, y, width, height);
      const desert = plan.desert[i] === 1 && !nearBorder;
      const forest = !desert && isForestFloor(biome, wx, wy);
      const nearForest = !forest && (nearBorder || nearForestFloor(biome, wx, wy));

      let nearGravel = false;
      for (let dy = -gravelGap; dy <= gravelGap && !nearGravel; dy++) {
        for (let dx = -gravelGap; dx <= gravelGap && !nearGravel; dx++) {
          nearGravel = inBounds(x + dx, y + dy, width, height) && ground[idx(x + dx, y + dy, width)] === Material.GRAVEL;
        }
      }
      let waterDist = Infinity;
      for (let r = 0; r <= SAND_WATER_REACH && waterDist === Infinity; r++) {
        for (let dy = -r; dy <= r && waterDist === Infinity; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) === r && wet(x + dx, y + dy)) { waterDist = r; break; }
          }
        }
      }

      const fill = desert || forest;
      if (fill) filled++;
      const town = plan.floor[i] !== null || plan.blocked[i] === 1;
      if (!fill && (nearGravel || nearForest || town || (waterDist === 0 && beachWidthAt(wx, wy) === 0))) {
        underlayPlan.blocked[i] = 1;
        continue;
      }
      materials[i] = underlayWanted(wx, wy, { desert, forest, nearForest, wet: waterDist === 0, nearGravel, waterDist });
    }
  }

  const everywhere = { mask: new Uint8Array(count).fill(1) };
  for (let pass = 0; pass < CONFIG.groundOverlay.curvaturePasses; pass++) {
    smoothCurvature(materials, width, height, everywhere, CONFIG.groundOverlay.curvatureThreshold, underlayPlan);
  }
  for (let pass = 0; pass < CONFIG.groundOverlay.smoothPasses; pass++) {
    roundBlobs(materials, width, height, everywhere, underlayPlan);
  }

  // The invariant passes, to a fixed point: each only erases, and each erasure can expose another.
  const at = (x, y) => (inBounds(x, y, width, height) ? materials[idx(x, y, width)] : null);
  let erased = 0;
  for (let round = 0; round < width + height; round++) {
    const seams = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const m = at(x, y);
        if (m === null || wet(x, y)) continue;
        let seam = false;
        for (let dy = -1; dy <= 1 && !seam; dy++) {
          for (let dx = -1; dx <= 1 && !seam; dx++) seam = wet(x + dx, y + dy) && at(x + dx, y + dy) !== m;
        }
        if (seam) seams.push(idx(x, y, width));
      }
    }
    for (const i of seams) materials[i] = null;
    const e = seams.length
      + eraseUndersizedBlobs(materials, width, height, CONFIG.groundOverlay.minFeatureSize)
      + enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);
    erased += e;
    if (e === 0) break;
  }

  const stats = resolveOverlayGids(materials, underlayLayer, width, height, Uint8Array.from(baseLayer, (g) => (g === 0 ? 1 : 0)));
  return { ...stats, erased, filled };
}

/** Whether a forest border's floor (`plan.borderFloor`) covers any of (x, y)'s eight neighbours. */
function nearBorderFloor(plan, x, y, width, height) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (inBounds(x + dx, y + dy, width, height) && plan.borderFloor[idx(x + dx, y + dy, width)] === 1) return true;
    }
  }
  return false;
}

/** Land pockets smaller than this are left cut off — `markUnreachableOccupied` seals them. */
const FORD_MIN_POCKET = 24;

/**
 * Cuts fords through the interior's water until its floor is one piece. Water is solid, so a river
 * across a chunk leaves land on both sides with no way over, and a door or a container on the far
 * bank would be unreachable from the spawn.
 *
 * Each round finds, from the land the spawn region is on (the free cell nearest the centre — the
 * same seed `markUnreachableOccupied` uses), the route to another pocket of at least
 * `FORD_MIN_POCKET` cells that crosses the FEWEST water cells, and clears a `fordWidth` square
 * around every water cell on it. A ford can join several pockets at once, so rounds are recounted
 * rather than planned. Works on the material grid, before GIDs, so the banks get edge tiles.
 */
function fordAcrossWater(materials, width, height, interior, fordWidth) {
  const count = width * height;
  const isLand = (i) => interior.mask[i] === 1 && materials[i] !== Material.WATER;
  let fords = 0;

  for (;;) {
    // Label land pockets, 4-connected, and size them.
    const pocket = new Int32Array(count).fill(-1);
    const sizes = [];
    for (let i = 0; i < count; i++) {
      if (!isLand(i) || pocket[i] >= 0) continue;
      const id = sizes.length;
      const queue = [i];
      pocket[i] = id;
      for (let qi = 0; qi < queue.length; qi++) {
        const x = queue[qi] % width;
        const y = (queue[qi] - x) / width;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (pocket[ni] < 0 && isLand(ni)) { pocket[ni] = id; queue.push(ni); }
        }
      }
      sizes.push(queue.length);
    }

    let start = -1;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      if (!isLand(i)) continue;
      const x = i % width;
      const d = (x - width / 2) ** 2 + ((i - x) / width - height / 2) ** 2;
      if (d < bestDist) { bestDist = d; start = i; }
    }
    if (start < 0) return fords;
    const home = pocket[start];
    if (!sizes.some((size, id) => id !== home && size >= FORD_MIN_POCKET)) return fords;

    // Fewest-water route: a bucketed Dijkstra where entering water costs 1 and land costs 0.
    const cost = new Int32Array(count).fill(-1);
    const prev = new Int32Array(count).fill(-1);
    const buckets = [[]];
    for (let i = 0; i < count; i++) {
      if (pocket[i] === home) { cost[i] = 0; buckets[0].push(i); }
    }
    let goal = -1;
    for (let c = 0; c < buckets.length && goal < 0; c++) {
      for (let bi = 0; bi < buckets[c].length && goal < 0; bi++) {
        const i = buckets[c][bi];
        if (cost[i] !== c) continue;
        if (pocket[i] >= 0 && pocket[i] !== home && sizes[pocket[i]] >= FORD_MIN_POCKET) { goal = i; break; }
        const x = i % width;
        const y = (i - x) / width;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (!interior.mask[ni]) continue;
          const nc = c + (materials[ni] === Material.WATER ? 1 : 0);
          if (cost[ni] >= 0 && cost[ni] <= nc) continue;
          cost[ni] = nc;
          prev[ni] = i;
          (buckets[nc] ??= []).push(ni);
        }
      }
    }
    if (goal < 0) return fords;

    const low = -Math.floor((fordWidth - 1) / 2);
    for (let i = goal; i >= 0 && pocket[i] !== home; i = prev[i]) {
      if (materials[i] !== Material.WATER) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (let oy = low; oy < low + fordWidth; oy++) {
        for (let ox = low; ox < low + fordWidth; ox++) {
          if (!inBounds(x + ox, y + oy, width, height)) continue;
          const ni = idx(x + ox, y + oy, width);
          if (interior.mask[ni] && materials[ni] === Material.WATER) materials[ni] = null;
        }
      }
    }
    fords++;
  }
}

/**
 * Marks water as occupied so nothing is ever placed in it, and reports which cells
 * it covers.
 *
 * Water is solid (see isWaterGid), so a container, sign or rock sitting in it would
 * be unreachable, and a spawn point in it would trap the player. Occupancy is the
 * single gate every placement pass already checks, so flagging water here means none
 * of them need to know about water individually.
 */
function markWaterOccupied(overlayLayer, occupancy) {
  let count = 0;
  for (let i = 0; i < overlayLayer.length; i++) {
    if (!isWaterGid(overlayLayer[i])) continue;
    occupancy[i] = true;
    count++;
  }
  return count;
}

/** True if the cell is free of water — i.e. actually standable. */
function isDryLand(overlayLayer, width, x, y) {
  return !isWaterGid(overlayLayer[idx(x, y, width)]);
}

/**
 * Marks the water the STRUCTURAL passes have to keep out of, before Layer 2 exists.
 *
 * `markWaterOccupied` cannot answer this: it reads resolved gids, and the overlay is now built AFTER
 * the compounds, buildings and pens that must avoid water. Both sources of water are pure functions
 * of position, though — the world biome's lakes and rivers (`biomeGround`) and `patchMaterialAt` for
 * the chunk's own ponds — so the answer is available early, dilated by
 * `structureGround.waterClearance` to cover the tile or two the clean-up chain moves an edge.
 *
 * Deliberately CONSERVATIVE rather than exact, because it is a pre-image of a grid the clean-up then
 * erodes: it reserves more than the finished water covers. Over-reserving costs a compound a
 * placement attempt. Under-reserving would put a lake inside one — and since the compound's floor
 * then forces that water back to grass, the lake would be the thing that lost, which is why this
 * exists at all. See `planStructureGround`.
 */
function markPlannedWaterOccupied(occupancy, width, height, interior, biomeGround, desert) {
  const { waterClearance } = CONFIG.structureGround;
  const count = width * height;
  const wet = new Uint8Array(count);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (biomeGround[i] === Material.WATER) { wet[i] = 1; continue; }
      if (!interior.mask[i]) continue;
      if (patchMaterialAt(x, y, desert[i] === 1) === Material.WATER) wet[i] = 1;
    }
  }

  let reserved = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (occupancy[i]) continue;
      let near = false;
      for (let dy = -waterClearance; dy <= waterClearance && !near; dy++) {
        for (let dx = -waterClearance; dx <= waterClearance && !near; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          if (wet[idx(x + dx, y + dy, width)]) near = true;
        }
      }
      if (!near) continue;
      occupancy[i] = true;
      reserved++;
    }
  }

  return reserved;
}

// ─────────────────────────────────────────────────────────────────────────────
// Layers 3-5 — decor, objects, structures
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Layer 3 — scatter cosmetic rocks. No collision: the player draws on top of
 * these. Only `rocks.png` exists as decor art so far, so this is deliberately
 * thin; pebbles, flower patches and stairs land in the next pass.
 */
function generateDecor(decorLayer, width, height, structureLayer, occupancy, interior) {
  const { rockGid, density, clusterChance, clusterSize } = CONFIG.decor;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!interior.mask[i]) continue;
      if (occupancy[i]) continue;

      if (rng() < density) {
        decorLayer[i] = rockGid;

        if (rng() < clusterChance) {
          const cSize = randInt(clusterSize.min, clusterSize.max);
          for (let c = 0; c < cSize; c++) {
            const ncx = x + randInt(-2, 2);
            const ncy = y + randInt(-2, 2);
            if (!inBounds(ncx, ncy, width, height)) continue;
            const ni = idx(ncx, ncy, width);
            if (structureLayer[ni] !== 0 || !interior.mask[ni] || occupancy[ni]) continue;
            decorLayer[ni] = rockGid;
          }
        }
      }
    }
  }
}

/**
 * Marks every interior cell the player cannot walk to as occupied, so no later pass
 * places anything there.
 *
 * Water is solid and buildings are solid, so between them they can pinch off a pocket
 * of floor — a few tiles of grass with water on two sides and a wall run on the third.
 * A container dropped in one is loot nobody can ever reach. Rather than have each
 * placement pass reason about reachability, the unreachable region is folded into the
 * occupancy grid, which they all already respect; the spawn search reads it too.
 *
 * Conservative in the same way `verify-maps.mjs` is: a walk-behind run only blocks a 6px
 * strip in the real collision world, but is counted here as blocking its whole cell. That
 * can only over-report, which costs a little placement area and never strands anything.
 *
 * Must run after every solid-placing pass (buildings, wall runs, doors) and before the
 * first pass that places loot.
 */
function markUnreachableOccupied(structureLayer, overlayLayer, occupancy, width, height, interior) {
  const free = (i) => interior.mask[i] === 1 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i]);

  // Seed from the free interior cell nearest the map center — the same place the spawn
  // search starts, so the region kept is the one the player actually wakes up in.
  let start = -1;
  let bestDist = Infinity;
  for (let x = interior.minX; x <= interior.maxX; x++) {
    for (let y = interior.minY; y <= interior.maxY; y++) {
      const i = idx(x, y, width);
      if (!free(i) || occupancy[i]) continue;
      const dx = x - width / 2;
      const dy = y - height / 2;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) { bestDist = dist; start = i; }
    }
  }
  if (start < 0) return 0;

  const seen = new Uint8Array(width * height);
  const queue = [start];
  seen[start] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (seen[ni] || !free(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  let stranded = 0;
  for (let i = 0; i < width * height; i++) {
    if (!free(i) || seen[i] || occupancy[i]) continue;
    occupancy[i] = true;
    stranded++;
  }
  return stranded;
}

/**
 * Mounted guns for one chunk — see `CONFIG.mountedWeapons`. Each walled compound rolls once; one
 * that wins gets a gun on a random courtyard tile whose whole clearance square passes the spawn
 * predicate (open, dry, unoccupied) and that is clear of every `keepClear` entry. A compound with
 * no such tile is skipped rather than retried elsewhere, which only makes guns rarer.
 */
function placeMountedWeapons(mapId, roomIdx, compoundRects, keepClear, isOpen) {
  const cfg = CONFIG.mountedWeapons;
  const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x9E3779B1) ^ cfg.seedSalt);
  const placed = [];
  for (const rect of compoundRects) {
    if (placed.length >= cfg.maxPerRoom) break;
    if (roll() >= cfg.chancePerCompound) continue;
    // Inset past the wall ring and its corner cuts, so the gun sits in the yard, not in a gap.
    const inset = 2 + cfg.clearance;
    const tiles = [];
    for (let x = rect.x + inset; x < rect.x + rect.width - inset; x++) {
      for (let y = rect.y + inset; y < rect.y + rect.height - inset; y++) tiles.push({ x, y });
    }
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const spot = tiles.find(({ x, y }) => {
      for (let dx = -cfg.clearance; dx <= cfg.clearance; dx++) {
        for (let dy = -cfg.clearance; dy <= cfg.clearance; dy++) {
          if (!isOpen(x + dx, y + dy)) return false;
        }
      }
      return keepClear.every((k) => Math.max(Math.abs(k.x - x), Math.abs(k.y - y)) > k.r + cfg.keepClearRadius - 1);
    });
    if (!spot) continue;
    placed.push({ id: `${mapId}_mounted_${String(placed.length + 1).padStart(2, '0')}`, type: cfg.type, x: spot.x, y: spot.y });
  }
  return placed;
}

/**
 * Layer 5 — walled compounds: large rectangular enclosures of the `walls` autotile, the
 * parking lots and fenced-off yards of the town. See `CONFIG.wallCompounds` for why the
 * unit of generation is an enclosure rather than a wall segment.
 *
 * Wall tiles go on the structures layer like any other solid tile; the engine derives both
 * the above-player draw order and the sub-tile base collider from the tile's tileset, so
 * nothing here is special-cased.
 *
 * The COURTYARD is left as free floor and is not marked occupied, so the later container,
 * sign and enemy passes fill it exactly as they fill open ground — a compound reads as
 * somewhere with stuff in it, for free.
 */
function placeWallCompounds(structureLayer, width, height, occupancy, interior, plan, placedRects = []) {
  const { perRoom, size, aspectSkew, spacing } = CONFIG.wallCompounds;
  const count = randInt(perRoom.min, perRoom.max);
  let placed = 0;

  for (let c = 0; c < count; c++) {
    const cw = randInt(size.min, size.max);
    // Squarish: the second side is drawn independently, then pulled back to within
    // `aspectSkew` of the first, so a compound is never a long thin corridor.
    const ch = Math.min(cw + aspectSkew, Math.max(cw - aspectSkew, randInt(size.min, size.max)));

    for (let attempt = 0; attempt < 80; attempt++) {
      const ox = randInt(interior.minX, Math.max(interior.minX, interior.maxX - cw));
      const oy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - ch));

      // The footprint plus its spacing ring must all be free interior floor, so a compound
      // can never overlap a building, sit in water, or share a wall with another compound.
      if (!footprintInside(interior, width, height, ox - spacing, oy - spacing,
        cw + spacing * 2, ch + spacing * 2)) continue;

      let fits = true;
      for (let x = ox - spacing; x < ox + cw + spacing && fits; x++) {
        for (let y = oy - spacing; y < oy + ch + spacing && fits; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i]) fits = false;
        }
      }
      if (!fits) continue;

      stampWallCompound(structureLayer, width, height, occupancy, plan, ox, oy, cw, ch);
      placedRects.push({ x: ox, y: oy, width: cw, height: ch });
      placed++;
      break;
    }
  }

  return placed;
}

/**
 * Stamps one compound: derives its wall ring from a rectilinear footprint, punches the
 * entrance gaps, and hands the survivors to `autotileWallCells` to be drawn.
 *
 * The ring is derived rather than written corner-by-corner because of the corner cut: once
 * the footprint is not a plain rectangle, "which piece goes here" is a question about
 * neighbours and step handedness, and that answer already exists in the autotiler that
 * draws the map perimeter. So this function's only job is the SHAPE — which cells are wall
 * and which are courtyard — and the art follows.
 *
 * It also records the compound's FLOOR on the ground plan, from that same footprint, which is what
 * makes a courtyard's surface follow its corner cut and its stepped corners instead of being a
 * rectangle laid under a non-rectangular wall. See `planStructureGround`.
 */
function stampWallCompound(structureLayer, width, height, occupancy, plan, ox, oy, cw, ch) {
  const { gapCounts, gapCountWeights, gapLength, cornerClearance,
    cornerCutChance, cornerCut, cornerRounding } = CONFIG.wallCompounds;

  // 1. Footprint. A full rectangle, optionally with one corner squared off — the only large
  //    irregularity allowed, since a property boundary stays rectilinear.
  const inFootprint = new Uint8Array(cw * ch).fill(1);

  /** Removes a `notchW`×`notchH` block from one corner of the footprint. */
  const notchCorner = (notchW, notchH, east, south) => {
    if (notchW <= 0 || notchH <= 0) return;
    for (let lx = 0; lx < notchW; lx++) {
      for (let ly = 0; ly < notchH; ly++) {
        const fx = east ? cw - 1 - lx : lx;
        const fy = south ? ch - 1 - ly : ly;
        inFootprint[fy * cw + fx] = 0;
      }
    }
  };

  const cutEast = rng() < 0.5;
  const cutSouth = rng() < 0.5;
  if (rng() < cornerCutChance) {
    // Bounded so the cut can never eat a whole side and leave an L of wall.
    notchCorner(Math.min(randInt(cornerCut.min, cornerCut.max), cw - cornerClearance - 2),
      Math.min(randInt(cornerCut.min, cornerCut.max), ch - cornerClearance - 2),
      cutEast, cutSouth);
  }

  // Corner rounding. Four perfectly square corners on every compound looks stamped, so a
  // corner sometimes loses a 1–2 tile block instead, which the autotile draws as a short
  // staircase — the wall bends round the corner rather than turning on a dime. Kept shallow
  // and rectilinear: a wall is poured, so it steps, it never curves.
  for (const corner of CORNER_SIGNS) {
    if (rng() >= cornerRounding.chance) continue;
    // Never the corner the big cut already took — it has no square corner left to round.
    if (corner.east === cutEast && corner.south === cutSouth) continue;
    const depth = randInt(cornerRounding.depth.min, cornerRounding.depth.max);
    notchCorner(depth, depth, corner.east, corner.south);
  }

  const has = (lx, ly) => lx >= 0 && ly >= 0 && lx < cw && ly < ch && inFootprint[ly * cw + lx] === 1;

  // 2. The wall is the footprint's edge; everything it encloses is courtyard.
  const wall = new Set();
  const yard = new Set();
  for (let lx = 0; lx < cw; lx++) {
    for (let ly = 0; ly < ch; ly++) {
      if (!has(lx, ly)) continue;
      const edge = CARDINAL_OFFSETS.some(({ dx, dy }) => !has(lx + dx, ly + dy));
      (edge ? wall : yard).add(idx(ox + lx, oy + ly, width));
    }
  }

  const isWall = (x, y) => wall.has(idx(x, y, width));
  const isYard = (x, y) => yard.has(idx(x, y, width));

  // Any notched corner leaves the two arms of the wall touching only at their corners, and
  // the autotile has no piece that joins a diagonal: each arm ends capped, 16px from the
  // other, which is the same ladder-of-disconnected-rails the map perimeter used to draw.
  // The elbow cell is taken from the COURTYARD, so the wall thickens inward at the step
  // rather than out over open ground. Same fix as `fillDiagonalElbows`, on a local mask.
  for (const i of [...wall]) {
    const x = i % width;
    const y = (i - x) / width;
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        if (!isWall(x + dx, y + dy)) continue;
        if (isWall(x + dx, y) || isWall(x, y + dy)) continue;
        const elbow = isYard(x + dx, y) ? idx(x + dx, y, width)
          : isYard(x, y + dy) ? idx(x, y + dy, width) : -1;
        if (elbow < 0) continue;
        yard.delete(elbow);
        wall.add(elbow);
      }
    }
  }

  // 3. Entrances. Cut only from the middle of a STRAIGHT run — a chain of wall cells with
  //    no turn in it — so a gap never eats a corner or a step and the enclosure keeps its
  //    shape. Long walls, short openings: that is what reads as a gate rather than as a
  //    wall the generator forgot to finish.
  const runs = straightWallRuns(wall, isWall, width);
  const gapCount = weightedPick(gapCounts, gapCountWeights);
  const gaps = [];
  for (let g = 0; g < gapCount; g++) {
    const length = randInt(gapLength.min, gapLength.max);
    const usable = runs.filter((run) => run.length >= length + cornerClearance * 2);
    if (usable.length === 0) break;
    const run = pick(usable);
    const start = randInt(cornerClearance, run.length - cornerClearance - length);
    for (let k = 0; k < length; k++) {
      wall.delete(run[start + k]);
      gaps.push(run[start + k]);
    }
    // One opening per run, so two gaps never merge into a missing side.
    runs.splice(runs.indexOf(run), 1);
  }

  // 4. Art. Autotiled against the COURTYARD, not the room: the south run has open floor on
  //    both sides, and only the yard says which side is inside.
  const bounds = { minX: ox, minY: oy, maxX: ox + cw - 1, maxY: oy + ch - 1 };
  const { resolved } = autotileWallCells(bounds, isWall, isYard, width);
  for (let k = 0; k < resolved.length; k += 2) {
    structureLayer[resolved[k]] = resolved[k + 1];
    occupancy[resolved[k]] = true;
  }

  // 5. The courtyard's surface, from the same footprint — courtyard, wall cells and entrance gaps
  //    alike. UNDER the wall too, deliberately: the wall art is a 3/4 view and its tile is part
  //    transparent, so leaving its cell grass would draw a stripe of grass hugging every wall, which
  //    is exactly the artefact this pass exists to remove. It also makes the floor's outline
  //    literally the compound's footprint, so a corner cut shows in the ground.
  const { apron } = CONFIG.structureGround;
  const material = rollFloorMaterial(plan, width, height, bounds, apron);
  planStructureGround(plan, width, height, bounds, apron, (x, y) => has(x - ox, y - oy), material, true);

  // The gate mouths are the one part of the floor that is never worn. Everywhere else the floor's
  // edge is under a wall tile, so a nibble there is a speck of grass at the wall's base; at an
  // entrance it is the one place the floor's edge is open ground the player walks over, and bare
  // grass across it is what makes a gap read as a hole in the wall rather than as a way in. The
  // neighbours go with it, or the floor could still be cut off a tile inside the opening.
  for (const i of gaps) {
    const gx = i % width;
    const gy = (i - gx) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(gx + dx, gy + dy, width, height)) continue;
        plan.wearable[idx(gx + dx, gy + dy, width)] = 0;
      }
    }
  }
}

/**
 * Groups a compound's wall cells into maximal straight runs — horizontal or vertical
 * chains containing no turn — as ordered arrays of layer indices. Turn cells (a corner or
 * a step) belong to no run, which is what makes them uncuttable by the gap pass.
 */
function straightWallRuns(wall, isWall, width) {
  const straightDir = (i) => {
    const x = i % width;
    const y = (i - x) / width;
    const horizontal = isWall(x - 1, y) || isWall(x + 1, y);
    const vertical = isWall(x, y - 1) || isWall(x, y + 1);
    if (horizontal === vertical) return null; // a turn, or an isolated cell
    return horizontal ? { dx: 1, dy: 0 } : { dx: 0, dy: 1 };
  };

  const runs = [];
  const seen = new Set();

  for (const i of wall) {
    if (seen.has(i)) continue;
    const dir = straightDir(i);
    if (!dir) continue;

    const x = i % width;
    const y = (i - x) / width;
    // Walk back to the run's head first, so the run comes out in order and the gap pass can
    // measure `cornerClearance` from either end.
    let hx = x;
    let hy = y;
    while (isWall(hx - dir.dx, hy - dir.dy) && straightDir(idx(hx - dir.dx, hy - dir.dy, width))) {
      hx -= dir.dx;
      hy -= dir.dy;
    }

    const run = [];
    for (let cx = hx, cy = hy; isWall(cx, cy) && straightDir(idx(cx, cy, width)); cx += dir.dx, cy += dir.dy) {
      const ri = idx(cx, cy, width);
      run.push(ri);
      seen.add(ri);
    }
    runs.push(run);
  }

  return runs;
}

/**
 * Stamps square buildings from the `building-and-door` nine-slice.
 *
 * Square, and at least 3×3, because that is what the art can draw: every cell of a 3×3
 * is a corner or an edge piece, and a larger building is the same ring with the middle
 * row and column repeated. A non-square footprint would need no new art, but a 2-wide
 * one has no middle row at all, so the shell would be corners only.
 *
 * A TWO-STOREY building is the same roof with one more row of facade under it. That row is
 * `BUILDING.CENTER` across the full width, corners included. The roof fill is the same plain grey
 * as the 12px of facade under the roof's south edge, so it continues the wall seamlessly. (Repeating
 * `BUILDING.B` instead would draw its roof-edge strip a second time, mid-wall.) The door goes in the
 * lowest row as on every other building. Because the standard door art carries the roof-edge strip
 * in its top 4px, such a door is flagged `lowerStorey`, and `attachBuildingInteriors` gives it the
 * plain-topped `DOOR_LOWER_STOREY_SPRITES` instead.
 *
 * A building's door goes in its BOTTOM (south) wall run and nowhere else, because that is the
 * only face the door art is drawn for — the same rule the perimeter follows. It is no longer a
 * decorative tile: the cell is left EMPTY on the structures layer and a real door interactable
 * is placed on it by the caller, which is what lets the door open, block while closed, and carry
 * a `destination` into an interior room. The building's own `BUILDING.DOOR` tile survives in the
 * sheet only as the source of the `door-south-closed` frame the interactable draws.
 *
 * Returns the cells that want a door, in placement order, so `generateRoom` can decide which
 * ones get an interior wired up.
 *
 * A building asks the ground plan only to stay CLEAN — its roof is solid, so it needs no floor of
 * its own, and the one thing it wants from Layer 2 is that no patch runs under it and out the other
 * side. The ground in front of a surviving door is laid separately by `planDoorApron`, once
 * `attachBuildingInteriors` has decided which doors are real.
 */
function placeBuildings(structureLayer, width, height, occupancy, interior, plan) {
  const { perRoom, size, spacing, doorChance, twoStoreyChance } = CONFIG.buildings;
  const count = randInt(perRoom.min, perRoom.max);
  const doorCells = [];

  for (let b = 0; b < count; b++) {
    const side = randInt(size.min, size.max);
    // Footprint depth: the square roof, plus the second storey's facade row if it has one.
    const depth = side + (rng() < twoStoreyChance ? 1 : 0);

    for (let attempt = 0; attempt < 60; attempt++) {
      const bx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - side));
      const by = randInt(interior.minY, Math.max(interior.minY, interior.maxY - depth));

      // The footprint plus its spacing ring must all be free interior floor, so a
      // building can never seal a corridor, overlap water or swallow a container.
      if (!footprintInside(interior, width, height, bx - spacing, by - spacing,
        side + spacing * 2, depth + spacing * 2)) continue;

      let fits = true;
      for (let x = bx - spacing; x < bx + side + spacing && fits; x++) {
        for (let y = by - spacing; y < by + depth + spacing && fits; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i]) fits = false;
        }
      }
      if (!fits) continue;

      // One bottom-run cell becomes the door. Chosen before the stamp so the loop can
      // just look the gid up per cell rather than overwriting afterwards.
      const doorX = rng() < doorChance ? randInt(bx + 1, bx + side - 2) : -1;
      const doorY = by + depth - 1;

      for (let x = bx; x < bx + side; x++) {
        for (let y = by; y < by + depth; y++) {
          // The second storey's facade row, below the roof's south edge.
          if (y >= by + side) {
            structureLayer[idx(x, y, width)] = x === doorX ? 0 : BUILDING.CENTER;
            continue;
          }
          const north = y === by;
          const south = y === by + side - 1;
          const west = x === bx;
          const east = x === bx + side - 1;

          let gid;
          if (north && west) gid = BUILDING.TL;
          else if (north && east) gid = BUILDING.TR;
          else if (south && west) gid = BUILDING.BL;
          else if (south && east) gid = BUILDING.BR;
          else if (north) gid = BUILDING.T;
          // The door cell stays EMPTY. A door is an interactable, so its collider is dynamic and
          // clears when it opens; a tile here would block forever behind it.
          else if (south) gid = x === doorX && y === doorY ? 0 : BUILDING.B;
          else if (west) gid = BUILDING.L;
          else if (east) gid = BUILDING.R;
          else gid = BUILDING.CENTER;

          structureLayer[idx(x, y, width)] = gid;
        }
      }

      // Reserve the spacing ring too, so the next building keeps its distance.
      for (let x = bx - spacing; x < bx + side + spacing; x++) {
        for (let y = by - spacing; y < by + depth + spacing; y++) {
          if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
        }
      }

      // Nothing on the ground under or beside the shell. `planStructureGround` leaves any floor
      // already planned here alone, so a building stamped in a compound's courtyard stands ON the
      // yard rather than punching a ring of grass out of it.
      planStructureGround(plan, width, height,
        { minX: bx, minY: by, maxX: bx + side - 1, maxY: by + depth - 1 },
        CONFIG.structureGround.apron, () => false, null);

      // Reported after the occupancy sweep, which marks the whole footprint including the
      // doorway — nothing else may spawn on a door cell and block the entrance.
      if (doorX >= 0) doorCells.push({ x: doorX, y: doorY, lowerStorey: depth > side });
      break;
    }
  }

  return doorCells;
}

/**
 * Lays a patch of ground immediately in front of a building's door — the ground worn by people using
 * it, and the only floor a building ever gets.
 *
 * `doorApron.h` rows directly SOUTH of the door cell, centred on its column, because south is the
 * only face a door has (see `doorwayRingCells`) and therefore the only side anyone approaches from.
 * Sized at exactly `groundOverlay.minFeatureSize`, which is why it is never worn — one nibble and the
 * clean-up would erase the lot.
 *
 * The material is adopted where there is floor in reach, so a building standing in a compound's
 * courtyard simply keeps the yard's surface and this becomes a no-op, rather than laying a second
 * material inside a yard where there is no room for a grass gap between the two.
 */
function planDoorApron(plan, width, height, doorX, doorY) {
  const { apron, doorApron } = CONFIG.structureGround;
  const halfW = Math.floor((doorApron.w - 1) / 2);
  const bounds = {
    minX: doorX - halfW,
    minY: doorY + 1,
    maxX: doorX - halfW + doorApron.w - 1,
    maxY: doorY + doorApron.h,
  };
  const material = rollFloorMaterial(plan, width, height, bounds, apron);

  planStructureGround(plan, width, height, bounds, apron,
    (x, y) => x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY,
    material);
}

/**
 * DEFERRED (see the note above) — places multi-tile vehicle / military props from
 * the object sheets. Uncalled in this pass; no V2 art for these yet. Revive by
 * loading their objects (see `loadObjectCatalogue`), passing them here, and adding
 * their sheet names to the map's `tilesets` array.
 *
 * function placeVehicles(structureLayer, decorLayer, width, height, occupancy, interior, defs) {
 *   if (defs.length === 0) return;
 *   const { perRoom, spacing } = CONFIG.misc;
 *   const count = randInt(perRoom.min, perRoom.max);
 *
 *   for (let v = 0; v < count; v++) {
 *     const vehicle = defs[randInt(0, defs.length - 1)];
 *     const vw = vehicle.width;
 *     const vh = vehicle.height;
 *
 *     for (let attempt = 0; attempt < 80; attempt++) {
 *       const px = randInt(interior.minX, Math.max(interior.minX, interior.maxX - vw));
 *       const py = randInt(interior.minY, Math.max(interior.minY, interior.maxY - vh));
 *       if (!footprintInside(interior, width, height, px - spacing, py - spacing,
 *                            vw + spacing * 2, vh + spacing * 2)) continue;
 *
 *       let fits = true;
 *       for (let x = px - spacing; x < px + vw + spacing && fits; x++) {
 *         for (let y = py - spacing; y < py + vh + spacing && fits; y++) {
 *           if (!inBounds(x, y, width, height)) { fits = false; break; }
 *           if (structureLayer[idx(x, y, width)] !== 0) { fits = false; break; }
 *           if (occupancy[idx(x, y, width)]) { fits = false; break; }
 *         }
 *       }
 *       if (!fits) continue;
 *
 *       for (const tile of vehicle.tiles) {
 *         const i = idx(px + tile.col, py + tile.row, width);
 *         // Walk-behind tiles go on STRUCTURES alongside solid ones: the engine
 *         // reparents them to the overhead container so they draw above entities.
 *         // On GROUND_DECOR they would render UNDER the player instead.
 *         if (tile.solid || tile.walkBehind) structureLayer[i] = tile.gid;
 *         else decorLayer[i] = tile.gid;
 *       }
 *       for (let x = px - spacing; x < px + vw + spacing; x++) {
 *         for (let y = py - spacing; y < py + vh + spacing; y++) {
 *           if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
 *         }
 *       }
 *       break;
 *     }
 *   }
 * }
 */

// ─────────────────────────────────────────────────────────────────────────────
// Interactables
//
// Chests, doors, fences and every other destructible stay in `interactables[]`,
// NOT on a tile layer. Their colliders are dynamic — smashing a fence clears its
// collider at runtime — whereas tile colliders are cached as static geometry in
// MapSystem. Moving a destructible onto Layer 4 would break smash-to-clear.
// Layer 4 (`objects`) is reserved for non-destructible tile colliders.
// ─────────────────────────────────────────────────────────────────────────────

function placeContainers(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior) {
  const { containersPerRoom, containerTypes, containerWeights } = CONFIG.interactables;
  const count = randInt(containersPerRoom.min, containersPerRoom.max);

  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);

      if (!isPlayable(x, y, width, height, structureLayer)) continue;
      if (!interior.mask[idx(x, y, width)]) continue;
      if (occupancy[idx(x, y, width)]) continue;

      const type = weightedPick(containerTypes, containerWeights);
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type, x, y,
      });
      occupancy[idx(x, y, width)] = true;
      break;
    }
  }
}

function placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior, plan) {
  const fenceW = randInt(3, 5);
  const fenceH = randInt(3, 5);

  for (let attempt = 0; attempt < 40; attempt++) {
    const fx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - fenceW));
    const fy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - fenceH));

    if (!footprintInside(interior, width, height, fx - 1, fy - 1, fenceW + 3, fenceH + 3)) continue;

    let fits = true;
    for (let x = fx - 1; x <= fx + fenceW + 1 && fits; x++) {
      for (let y = fy - 1; y <= fy + fenceH + 1 && fits; y++) {
        if (!isPlayable(x, y, width, height, structureLayer) || occupancy[idx(x, y, width)]) {
          fits = false;
        }
      }
    }
    if (!fits) continue;

    // The pen's floor, over the WHOLE footprint including the cells the posts stand on — a fence is
    // an interactable sitting on the ground rather than a tile replacing it, and a 4-6 tile pen whose
    // floor stopped at the posts would be a 2-tile square, below `groundOverlay.minFeatureSize`. The
    // apron is the pen's own 1-tile clearance ring, which is already `materialGap` wide.
    const { fenceApron } = CONFIG.structureGround;
    const bounds = { minX: fx, minY: fy, maxX: fx + fenceW, maxY: fy + fenceH };
    const floorMaterial = rollFloorMaterial(plan, width, height, bounds, fenceApron);
    planStructureGround(plan, width, height, bounds, fenceApron,
      (x, y) => x >= fx && x <= fx + fenceW && y >= fy && y <= fy + fenceH, floorMaterial);

    for (let x = fx; x <= fx + fenceW; x++) {
      for (let y = fy; y <= fy + fenceH; y++) {
        const isTop = y === fy;
        const isBot = y === fy + fenceH;
        const isLeft = x === fx;
        const isRight = x === fx + fenceW;

        if (!isTop && !isBot && !isLeft && !isRight) continue;

        let type;
        if (isTop && isLeft) type = 'metal_fence_tl';
        else if (isTop && isRight) type = 'metal_fence_tr';
        else if (isBot && isLeft) type = 'metal_fence_bl';
        else if (isBot && isRight) type = 'metal_fence_br';
        else if (isTop) type = 'metal_fence_t';
        else if (isBot) type = 'metal_fence_b';
        else if (isLeft) type = 'metal_fence_l';
        else if (isRight) type = 'metal_fence_r';

        // The middle of the south run is the way in, and it is left as an OPEN GAP rather
        // than a gate. There is no grayscale gate art and no open/close behaviour yet, so a
        // `fence_gate` here would draw as a section of fence that merely looks cuttable —
        // worse than an obvious doorway. Restore the line below once both exist:
        //
        //   if (isBot && x === fx + Math.floor(fenceW / 2)) type = 'fence_gate';
        //
        // The cell is still marked occupied so nothing spawns in the doorway and blocks it.
        if (isBot && x === fx + Math.floor(fenceW / 2)) {
          occupancy[idx(x, y, width)] = true;
          continue;
        }

        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type, x, y,
        });
        occupancy[idx(x, y, width)] = true;
      }
    }

    const innerX = fx + Math.floor(fenceW / 2);
    const innerY = fy + Math.floor(fenceH / 2);
    if (!occupancy[idx(innerX, innerY, width)]) {
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: pick(['metal_crate', 'metal_box']),
        x: innerX, y: innerY,
      });
      occupancy[idx(innerX, innerY, width)] = true;
    }
    return true;
  }
  return false;
}

/**
 * Every cell of a WALL chunk's perimeter ring a door may be punched through, in map order. (A forest
 * chunk's links are openings, which have no art and so may take any side — `planOpenings`.)
 *
 * ── THE RULE: a door needs WALKABLE FLOOR DIRECTLY BELOW IT ──────────────────
 * There is one door sprite and it is drawn face-on, from the south. The player therefore has to
 * stand SOUTH of it to be looking at its face — so the cell below a doorway must be floor the
 * player can occupy. That single requirement decides every placement in the generator:
 *
 *   map perimeter, NORTH arc    floor below is the room interior          ✓ doors go here
 *   map perimeter, SOUTH arc    below is the world outside the wall       ✗
 *   building, SOUTH wall run    floor below is the open ground outside    ✓ doors go here
 *
 * The two that work look like opposite faces but they are the same thing: in both, the wall has
 * the space the player stands in on its south side. A door on the ring's south arc is the case
 * that reads wrong — you approach it from inside, so you only ever see its back, and there is no
 * standing room on the face it presents.
 *
 * ── ...AND A FLAT THREE-CELL RUN ─────────────────────────────────────────────
 * The door must also sit in the middle of a FLAT horizontal stretch of top run: three ring cells
 * side by side, all three with interior below and no ring above any of them.
 *
 * "Both my flanks are wall" is not enough, and was the bug. The ring is a noisy circle, so it
 * descends in STAIRCASES — at a step, a cell's left and right neighbours are both wall, but they
 * belong to VERTICAL arms of the staircase. The autotiler then correctly resolves them to vertical
 * side-run pieces (`middle_left_wall_edge` / `middle_right_wall_edge`), whose cream stroke is a
 * thin vertical line, and butting that against the doorway's horizontal band is the visible
 * mismatch: a vertical stroke meeting a horizontal one at the wrong offset. Requiring no ring
 * ABOVE the three cells is what excludes a rising arm and guarantees the flanks are genuine top
 * run — which is in turn what lets `squareDoorwayFlanks` carry the run straight through.
 *
 * Computed from PERIMETER_MARK, before `resolveWallGids` runs — at door-punching time the ring
 * has no real gids yet, so "which arc is this" has to come from the geometry, which is the same
 * thing the autotiler reads later.
 */
function doorwayRingCells(structureLayer, interior, width, height) {
  const isRing = (x, y) => inBounds(x, y, width, height)
    && structureLayer[idx(x, y, width)] === PERIMETER_MARK;
  const isInterior = (x, y) => inBounds(x, y, width, height)
    && interior.mask[idx(x, y, width)] === 1;

  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Three ring cells in a row, the door in the middle.
      if (!isRing(x - 1, y) || !isRing(x, y) || !isRing(x + 1, y)) continue;
      // Interior BELOW all three — the tiles the player stands on to face the door. This is what
      // restricts doors to the ring's north arc.
      if (!isInterior(x - 1, y + 1) || !isInterior(x, y + 1) || !isInterior(x + 1, y + 1)) continue;
      // No ring ABOVE any of them: no vertical staircase arm rising out of the run, and no pinch
      // between two lobes of interior.
      if (isRing(x - 1, y - 1) || isRing(x, y - 1) || isRing(x + 1, y - 1)) continue;
      if (isInterior(x, y - 1)) continue;
      cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Forces the two cells flanking each doorway to the FULL `top_middle_wall_edge` piece, so the wall
 * run carries straight on through the opening.
 *
 * A door is a full-height segment set INTO a wall run, not a gap between two things. So its
 * neighbours must be the same full-height run piece it interrupts — then the door's mass lines up
 * with the wall's mass and the horizontal band reads as continuous, with a doorway in it.
 *
 * Left to itself the autotiler gives the flanks something else, because it sees the punched cell as
 * a place the run STOPS: a band-end cap, or a vertical side-run piece. Band ends exist for a run
 * that genuinely stops in open ground, and neither lines up with a door.
 *
 * Corner pieces were tried here and rejected — they turn the wall down on each side into a jamb,
 * which is a different (and louder) idea than a run with a door in it.
 *
 * Must run AFTER `resolveWallGids`, which would otherwise overwrite these with its own choice.
 */
function squareDoorwayFlanks(structureLayer, doors, width, height) {
  // `CONFIG.connections.minDoorGap` should already keep doors far enough apart for this never to
  // matter, but a wall tile written over a door cell would silently replace a map link with solid
  // wall — cheap enough to make impossible here rather than only unlikely upstream.
  const doorCells = new Set(doors.map((d) => idx(d.x, d.y, width)));

  for (const door of doors) {
    for (const dx of [-1, 1]) {
      if (!inBounds(door.x + dx, door.y, width, height)) continue;
      const i = idx(door.x + dx, door.y, width);
      if (doorCells.has(i)) continue;
      structureLayer[i] = WALL.T;
    }
  }
}

/**
 * Which north-arc cell (`doorwayRingCells`) the link to `neighbor` takes, or null when none is left.
 * The candidate nearest the neighbour's bearing wins, among those that keep the HARD spacing from
 * the doors in `used` — `connections.minDoorGap` on the same row (closer, and one door's flanking run
 * piece lands on the other) — preferring those also `connections.minSeparation` apart.
 */
function chooseDoorCell(width, room, neighbor, candidates, used) {
  // The neighbour's bearing in this map's tile space. Rooms sit far apart in world tiles, so
  // this routinely lands outside the map — clamped, it just means "as far that way as the arc
  // goes", which is the intent.
  const aimX = Math.max(0, Math.min(width - 1,
    Math.round(width / 2 + (neighbor.centerX - room.centerX))));

  const farEnough = (cell) => used.every((u) => Math.abs(u.x - cell.x) >= CONFIG.connections.minSeparation);

  const free = candidates.filter((c) => !used.some((u) => u.x === c.x && u.y === c.y));

  const gapSafe = free.filter((c) => used.every((u) => u.y !== c.y || Math.abs(u.x - c.x) >= CONFIG.connections.minDoorGap));
  if (gapSafe.length === 0) return null;

  // Then prefer a well-spaced cell, falling back to merely gap-safe rather than dropping the
  // link — a small room's north arc can be shorter than the spacing wants.
  const spaced = gapSafe.filter(farEnough);
  const pool = spaced.length > 0 ? spaced : gapSafe;

  let door = pool[0];
  for (const cell of pool) {
    if (Math.abs(cell.x - aimX) < Math.abs(door.x - aimX)) door = cell;
  }
  return door;
}

/**
 * Punch a door through the ring's north arc, linking this room to `neighbor`. WALL border only — a
 * forest chunk's links are openings instead (`placeForestOpenings`).
 *
 * Which SIDE is no longer a choice — a door needs floor below it, which only the north arc offers
 * (see `doorwayRingCells`) — so the only decision left is where along that arc. The candidate
 * nearest the neighbour's bearing wins, which keeps a link leaning toward the room it leads to
 * even though they all share one face. `used` carries the doors already placed on this map so two
 * links can neither land on the same cell nor crowd into one another.
 *
 * Returns true when a door was placed. False means the room had no usable south run left, which
 * is a dead connection and is reported by the caller.
 */
function placeConnectionDoor(interactables, structureLayer, plan, width, height, room, neighbor, destId, mapId, idCounter, candidates, used) {
  const door = chooseDoorCell(width, room, neighbor, candidates, used);
  if (!door) return false;

  // Inward is SOUTH, always: the room is below a north-arc wall. No direction to derive now that
  // the arc is fixed.
  const inwardX = 0;
  const inwardY = 1;

  structureLayer[idx(door.x, door.y, width)] = 0;
  for (let step = 1; step <= 2; step++) {
    const py = door.y + inwardY * step;
    if (inBounds(door.x, py, width, height)) structureLayer[idx(door.x, py, width)] = 0;
  }

  // Water is solid, so a blob lapping over the doorway would make the connection a
  // dead end while still looking connected. Recorded on the ground plan rather than scrubbed out of
  // the layer, which does not exist yet — see `planDryCorridor`.
  planDryCorridor(plan, width, height, door.x, door.y, inwardX, inwardY);

  // No flanking wall is added. It made sense when the ring was three courses deep and clearing
  // the door left a ragged mouth; on a one-course ring the door already sits IN the wall, so a
  // flank is a spur hanging off the ring — and a spur is a dead end, which the art cannot cap
  // vertically. `verify-maps.mjs` proves the doorway still contains the player.

  interactables.push({
    id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
    type: CONFIG.connections.doorType,
    x: door.x,
    y: door.y,
    destination: destId,
    // A player coming in from `destId` lands two tiles below the door — the cells punched clear above —
    // off the door's own tile, so an opened door does not hand them straight back.
    arrival: { x: door.x, y: door.y + 2 },
    arrivalFacing: Facing.DOWN,
  });
  used.push(door);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Indoor rooms
//
// The map graph has three kinds of edge, and all of them are the same mechanism — an interactable
// carrying a `destination` map id:
//
//   001_overworld      ->  002_overworld      a forest opening's `area_exit`, or a wall ring's north-arc door
//   001_overworld      ->  001-001_room       building door, in a building's south wall run
//   001-001_room       ->  001-001-001_room   a door deeper in
//   <any>_room         ->  its parent         the door back out
//
// Nothing in the engine distinguishes them: `TransitionSystem` takes a map id, and MapSystem
// fetches `/maps/<id>.json`. So a room needs no new runtime support — only a map file.
//
// Every door declares where a player coming in through it lands (`arrival`, off the door's own tile)
// and which way they face (`arrivalFacing`): the game looks it up on the destination's door back
// (`arrivalTile`), so walking out of a room arrives on the building's doorstep, not at the spawn.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Turns a building's cleared door cell into either a real door into a fresh interior, or back
 * into plain wall.
 *
 * `placeBuildings` clears every door cell it picks but does not know the interior budget, so the
 * decision lands here. A door with no interior behind it is worse than no door: it opens onto the
 * building's solid roof fill, so the player smashes it and walks into a wall. Those cells are
 * therefore SEALED with the south wall run piece rather than left as a hole.
 *
 * It is also where a door's ground apron is laid, since this is the pass that knows which doors are
 * real — worn ground in front of a sealed-up stretch of wall would advertise an entrance that is not
 * there.
 *
 * Returns the specs for the rooms that now need generating.
 */
function attachBuildingInteriors(interactables, structureLayer, width, height, plan, doorCells, mapId, roomIdx, difficulty, name, idCounter, budget) {
  const specs = [];

  for (const cell of doorCells) {
    if (budget.remaining <= 0 || specs.length >= CONFIG.interiors.maxPerMap) {
      structureLayer[idx(cell.x, cell.y, width)] = cell.lowerStorey ? BUILDING.CENTER : BUILDING.B;
      budget.sealed++;
      continue;
    }
    budget.remaining--;
    if (rng() < CONFIG.structureGround.doorApronChance) planDoorApron(plan, width, height, cell.x, cell.y);

    const destId = childMapId(mapId, specs.length);
    interactables.push({
      id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
      type: CONFIG.interiors.doorType,
      x: cell.x,
      y: cell.y,
      destination: destId,
      // Stepping back out of the building: on the floor below its door, facing away from it.
      arrival: { x: cell.x, y: cell.y + 1 },
      arrivalFacing: Facing.DOWN,
      ...(cell.lowerStorey ? { sprites: DOOR_LOWER_STOREY_SPRITES } : {}),
    });
    specs.push({
      id: destId,
      parentId: mapId,
      depth: 1,
      difficulty,
      name: `${name} — Interior ${specs.length + 1}`,
      // Rooms are not on the world minimap (gen-minimap.mjs skips anything `indoor`), but the
      // field is part of the map format, so it inherits the parent's slot rather than defaulting
      // to a meaningless (0, 0).
      globalX: 0,
      globalY: 0,
    });
  }

  return specs;
}

/**
 * Draws a room: a one-tile wall ring, the floor inside it, and a pier layout subdividing that floor.
 *
 * EVERY WALL IS ONE TILE. The north run's sage side sits inside its own cell, so a single row is a
 * complete wall with visible height; there is no stacking, and the ring is exactly the outermost row
 * and column on each side.
 *
 * FLOOR IS LAID ONLY WHERE IT SHOULD SHOW, which is the one thing this differs from outdoors on. A
 * chunk fills `ground-base` under everything, margin included, so a transparent gap is impossible.
 * Here the ring's pieces are deliberately PART-transparent — a side run is a 7px stripe with 9px of
 * nothing beside it, the south run a 6px band with 10px of nothing below it — so floor laid under one
 * shows through that gap and draws interior floor OUTSIDE the room. The floor is therefore the
 * interior rectangle plus each doorway cell, and nothing else.
 *
 * `doorXs` are columns on row 0 left empty on `structures`. A door draws its own sprite and owns a
 * dynamic collider that clears when it opens, so a tile on its cell would both hide it and block the
 * doorway permanently. `checkDoorOrientation` in verify-maps.mjs asserts this on rooms.
 */
function paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs) {
  const { perimeter, scuffChance } = CONFIG.interiors;
  const doorSet = new Set(doorXs);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };
  const last = { x: width - 1, y: height - 1 };

  // Corners first, so no run can overwrite one.
  wall(0, 0, INDOOR_WALLS.CORNER_NW);
  wall(last.x, 0, INDOOR_WALLS.CORNER_NE);
  wall(0, last.y, INDOOR_WALLS.CORNER_SW);
  wall(last.x, last.y, INDOOR_WALLS.CORNER_SE);

  for (let y = 1; y < last.y; y++) {
    const alt = rng() < perimeter.sideRunAltChance;
    wall(0, y, alt ? INDOOR_WALLS.RUN_W_ALT : INDOOR_WALLS.RUN_W);
    wall(last.x, y, alt ? INDOOR_WALLS.RUN_E_ALT : INDOOR_WALLS.RUN_E);
  }

  for (let x = 1; x < last.x; x++) {
    wall(x, last.y, INDOOR_WALLS.RUN_S);
    if (doorSet.has(x)) continue;
    // A cell beside a doorway needs the band closed on that edge, or the run shows raw sage where it
    // was cut. A neighbour that is a corner closes the band itself, so only doorways matter here.
    const cutE = doorSet.has(x + 1);
    const cutW = doorSet.has(x - 1);
    wall(x, 0, cutE ? INDOOR_WALLS.RUN_N_END_E : cutW ? INDOOR_WALLS.RUN_N_END_W : INDOOR_WALLS.RUN_N);
  }

  for (let y = 1; y < last.y; y++) {
    for (let x = 1; x < last.x; x++) {
      baseLayer[y * width + x] = rng() < scuffChance ? INDOOR_FLOOR.SCUFF : INDOOR_FLOOR.PLAIN;
    }
  }
  // A doorway is a hole in the north run, so it needs its own floor to stand on.
  for (const x of doorSet) baseLayer[x] = INDOOR_FLOOR.PLAIN;
}

/**
 * Subdivides a room's floor with vertical piers — two for a corridor with a room either side, one for
 * a plain partition — each broken by a gap so every region stays reachable.
 *
 * A pier is the only interior structure this sheet can draw without inventing art (see
 * `INDOOR_PIERS`), and it is what the reference room uses. Each one runs the full height of the room
 * in two segments: the upper hangs off the north wall and ends in open floor showing its side, the
 * lower rises from the south wall. The gap between them is the doorway, and because it is a GAP
 * rather than a door interactable it needs no wiring and can never be locked shut.
 *
 * A pier column may never be a door column: the pier would occupy the cell directly below the door,
 * which is the tile the player has to stand on to face it.
 */
function paintRoomInterior(baseLayer, structureLayer, width, height, doorXs) {
  const { layout } = CONFIG.interiors;
  const doorSet = new Set(doorXs);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };

  const columns = pierColumns(width, doorSet);
  for (const x of columns) {
    // Split the height into upper segment, gap, lower segment. The upper needs 3 rows minimum (the
    // tee it hangs from, then the two cells its side face takes) and the lower needs 2 (a cap and the
    // tee into the south wall), so the gap is placed inside what is left.
    const gap = randInt(layout.gapSize.min, layout.gapSize.max);
    const slack = height - 3 - gap - 2;
    if (slack < 0) continue;
    const upperEnd = 2 + randInt(0, slack);      // last row of the upper segment
    const lowerStart = upperEnd + gap + 1;       // first row of the lower segment

    wall(x, 0, INDOOR_PIERS.TEE_FROM_BAND);
    for (let y = 1; y < upperEnd - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, upperEnd - 1, INDOOR_PIERS.FACE_START);
    wall(x, upperEnd, INDOOR_PIERS.FACE_END);

    wall(x, lowerStart, INDOOR_PIERS.NORTH_CAP);
    for (let y = lowerStart + 1; y < height - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, height - 1, INDOOR_PIERS.SOUTH_TEE);
  }

  if (columns.length) paintSideRoom(structureLayer, width, height, columns[0], doorSet);
  return columns;
}

/**
 * Partitions off a small room in the region west of the first pier, using one horizontal wall segment.
 *
 * The segment runs east from the west wall and STOPS SHORT of the pier, and that shortfall is the
 * room's doorway. Leaving a gap rather than meeting the pier is not a shortcut — it is the only way
 * this is expressible. A horizontal wall cornering into a vertical one needs a band that turns north,
 * and the sheet has none (see `INDOOR_PIERS`), so a wall that ran all the way to the pier would have
 * to fake its junction. The gap sidesteps that and doubles as the way in.
 *
 * Its west end needs no cap: the west wall's own stripe carries an outline down x15, which is the same
 * thing that joins the perimeter's north run to the corner.
 */
function paintSideRoom(structureLayer, width, height, pierX, doorSet) {
  const { layout } = CONFIG.interiors;
  const doorway = randInt(layout.gapSize.min, layout.gapSize.max);
  // Last column of the wall. Everything from here to the pier is the doorway.
  const endX = pierX - doorway - 1;
  if (endX < 2) return;

  // Row 1 would sit directly under the north wall and could seal a doorway's approach tile, so the
  // partition starts at row 2. Kept in the top few rows so the room it encloses reads as a side room
  // rather than as the room being cut in half.
  const maxRow = Math.min(height - 4, 2 + layout.sideRoomDepth.max - 1);
  if (maxRow < 2) return;
  const row = randInt(2, maxRow);
  for (let x = 1; x <= endX; x++) {
    if (doorSet.has(x) && row === 1) return;
    structureLayer[row * width + x] = x === endX ? INDOOR_WALLS.RUN_N_END_E : INDOOR_WALLS.RUN_N;
  }
}

/**
 * Picks the pier columns: two `corridorWidth` apart when the room is wide enough for a corridor plus
 * a room on each side, otherwise one near the middle. Door columns are excluded, and
 * `minSideRoomWidth` keeps a pier off the side walls so it can never fence off a one-tile strip.
 */
function pierColumns(width, doorSet) {
  const { layout } = CONFIG.interiors;
  const lo = layout.minSideRoomWidth;
  const hi = width - 1 - layout.minSideRoomWidth;
  // A pier may not sit ON a door column — it would occupy the tile the player stands on to face the
  // door — nor NEXT to one. The tee a pier hangs from carries white to both its cell edges with no
  // outline, so beside a doorway it leaves the cap band's cut edge raw instead of closed.
  const usable = (x) => x >= lo && x <= hi
    && !doorSet.has(x) && !doorSet.has(x - 1) && !doorSet.has(x + 1);

  if (width >= layout.minWidthForHallway) {
    const corridor = randInt(layout.corridorWidth.min, layout.corridorWidth.max);
    // Every left-hand column whose partner across the corridor is also usable.
    const starts = [];
    for (let x = lo; x <= hi; x++) if (usable(x) && usable(x + corridor + 1)) starts.push(x);
    if (starts.length) {
      const left = starts[randInt(0, starts.length - 1)];
      return [left, left + corridor + 1];
    }
  }
  const singles = [];
  for (let x = lo; x <= hi; x++) if (usable(x)) singles.push(x);
  return singles.length ? [singles[Math.floor(singles.length / 2)]] : [];
}

/**
 * Scatters free-standing columns across the open floor.
 *
 * A column is two cells — `INDOOR_COLUMN.HEAD` over `BASE` — so it needs a clear cell and a clear cell
 * below it, and it must not touch anything already standing. `clearance` is what keeps one off a wall
 * or a pier: a column flush against a wall reads as a lump in it rather than as a pillar, and a column
 * one tile from a wall leaves a slot too narrow for a 12px player to enter, which is worse than either.
 *
 * Only the base blocks a whole tile; the head takes a narrow box and is walk-behind. Columns are never
 * placed adjacent to each other, so no pair can fence off a strip between them — which is what keeps
 * this from ever stranding floor. The reachability assertion in `generateInteriorRoom` is the backstop.
 */
function paintColumns(baseLayer, structureLayer, width, height) {
  const { columns } = CONFIG.interiors;
  const occupied = new Set();
  const free = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0;

  // A cell qualifies only if it and everything within `clearance` of it — plus the cell its base will
  // take — is open floor and unclaimed.
  const usable = (x, y) => {
    if (!free(x, y) || !free(x, y + 1)) return false;
    for (let dy = -columns.clearance; dy <= columns.clearance + 1; dy++) {
      for (let dx = -columns.clearance; dx <= columns.clearance; dx++) {
        if (!free(x + dx, y + dy) || occupied.has(`${x + dx},${y + dy}`)) return false;
      }
    }
    return true;
  };

  const spots = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) if (usable(x, y)) spots.push({ x, y });

  const wanted = randInt(columns.count.min, columns.count.max);
  let placed = 0;
  while (placed < wanted && spots.length > 0) {
    const pick = spots.splice(randInt(0, spots.length - 1), 1)[0];
    if (!usable(pick.x, pick.y)) continue;
    structureLayer[pick.y * width + pick.x] = INDOOR_COLUMN.HEAD;
    structureLayer[(pick.y + 1) * width + pick.x] = INDOOR_COLUMN.BASE;
    for (let dy = -columns.clearance; dy <= columns.clearance + 1; dy++) {
      for (let dx = -columns.clearance; dx <= columns.clearance; dx++) occupied.add(`${pick.x + dx},${pick.y + dy}`);
    }
    placed++;
  }
  return placed;
}

/**
 * Opens a one-tile passage through the perimeter and returns the floor cell at its mouth, for a
 * DOORWAY threshold to sit on — with the step back `inward` from it and the `facing` into the room.
 * Returns null if no orientation fits.
 *
 * The threshold is the last floor tile before the map ends, so the passage reads as a corridor leading
 * out of the room into somewhere not drawn. Which is the point of a threshold over a door: it has no
 * facing, so the player can walk onto it heading south OR heading west, and an east-west corridor can
 * lead somewhere at all — a south-facing door sprite could never sit at the end of one.
 *
 * Both orientations reuse pieces the ring already uses. The south opening takes the jamb pair. The side
 * opening just stops the stripe run above the gap and restarts it below, with the same end caps the
 * corners are made of.
 */
function openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols) {
  const doorSet = new Set(doorXs);
  const piers = new Set(pierCols);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };
  const last = { x: width - 1, y: height - 1 };

  // SOUTH: needs a column clear of the corners, of every door column (their approach tiles are on the
  // opposite side of the room but the jambs would land on a neighbouring pier), and of the piers, whose
  // SOUTH_TEE already occupies the south wall where they meet it.
  const southCols = [];
  for (let x = 2; x <= last.x - 2; x++) {
    if (doorSet.has(x) || piers.has(x) || piers.has(x - 1) || piers.has(x + 1)) continue;
    southCols.push(x);
  }

  // SIDE: the opening needs one cell of wall above it and one below, so it cannot sit against either
  // corner, and open floor inward on both sides — a side room's partition (`paintSideRoom`) runs from
  // the west wall, and a column may stand one tile in. West or east, chosen by coin flip.
  const sideRows = [];
  for (let y = 2; y <= last.y - 2; y++) {
    if (structureLayer[y * width + 1] === 0 && structureLayer[y * width + last.x - 1] === 0) sideRows.push(y);
  }

  const wantSouth = southCols.length > 0 && (sideRows.length === 0 || rng() < 0.5);
  if (wantSouth) {
    const x = southCols[randInt(0, southCols.length - 1)];
    wall(x, last.y, 0);
    wall(x - 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_W);
    wall(x + 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_E);
    baseLayer[last.y * width + x] = INDOOR_FLOOR.PLAIN;
    return { x, y: last.y, inward: { x: 0, y: -1 }, facing: Facing.UP };
  }
  if (sideRows.length === 0) return null;

  const y = sideRows[randInt(0, sideRows.length - 1)];
  const west = rng() < 0.5;
  const x = west ? 0 : last.x;
  wall(x, y, 0);
  wall(x, y - 1, west ? INDOOR_OPENINGS.ABOVE_W : INDOOR_OPENINGS.ABOVE_E);
  wall(x, y + 1, west ? INDOOR_OPENINGS.BELOW_W : INDOOR_OPENINGS.BELOW_E);
  baseLayer[y * width + x] = INDOOR_FLOOR.PLAIN;
  return { x, y, inward: { x: west ? 1 : -1, y: 0 }, facing: west ? Facing.RIGHT : Facing.LEFT };
}
/**
 * Finds a spawn tile by spiralling out from the room's middle to the nearest cell that has floor and
 * nothing on `structures`. Read off the painted layers rather than computed, because a pier can land
 * on the midpoint and a spawn inside a collider wedges the player.
 */
function findRoomSpawn(baseLayer, structureLayer, width, height, mapId) {
  const clear = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  for (let r = 0; r < Math.max(width, height); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (clear(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
      }
    }
  }
  throw new Error(`${mapId}: no clear floor tile to spawn on — the interior layout filled the room.`);
}

/**
 * Asserts every floor tile is reachable from the spawn, and every door has a reachable tile below it.
 *
 * A room's own generator is the only thing that checks this: verify-maps.mjs flood-fills overworld
 * chunks only. Conservative in the same way it is — any non-zero `structures` cell counts as blocking,
 * even the part-cell ring pieces — so it over-reports rather than letting a stranded region through.
 */
function assertRoomConnected(baseLayer, structureLayer, width, height, spawnX, spawnY, interactables, mapId) {
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0;
  const seen = new Uint8Array(width * height);
  const queue = [spawnY * width + spawnX];
  seen[queue[0]] = 1;

  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (seen[ni] || !open(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  const stranded = [];
  for (let i = 0; i < width * height; i++) if (open(i) && !seen[i]) stranded.push(i);
  if (stranded.length > 0) {
    const x = stranded[0] % width;
    throw new Error(`${mapId}: ${stranded.length} floor tile(s) are cut off from the spawn, e.g. `
      + `(${x}, ${(stranded[0] - x) / width}). A pier gap is not lining up.`);
  }

  // A door SPRITE faces south, so it is used from the tile below it and that is the tile that has to be
  // reachable. A THRESHOLD has no facing and is walked onto directly, so for one the cell that matters
  // is its own — and its own cell is floor, which the fill above already walked.
  for (const door of interactables) {
    if (!door.destination) continue;
    const threshold = door.type === CONFIG.interiors.doorwayType;
    const target = threshold ? door.y * width + door.x : (door.y + 1) * width + door.x;
    if (!seen[target]) {
      throw new Error(`${mapId}: ${threshold ? 'threshold' : 'door'} ${door.id} at (${door.x}, `
        + `${door.y}) cannot be reached from the spawn.`);
    }
  }
}
/**
 * Builds one interior room: a floor rectangle inside a closed wall perimeter, with a door back to
 * its parent and, sometimes, a door deeper in.
 *
 * The floor goes on GROUND_BASE and the walls on STRUCTURES, both written by
 * `paintRoomPerimeter`. The other three layers are emitted empty to honour the five-layer contract
 * (`MapLayerName` in MapSystem.ts), not because anything is expected to fill them yet.
 *
 * Both doors sit on the room's NORTH edge row — row 0, which is the perimeter's north run —
 * because a door needs walkable floor DIRECTLY BELOW it for the player to stand on and face it,
 * exactly as outdoors (see `doorwayRingCells`). Row 1 is interior floor; the bottom row is the
 * south wall, so a door there would present its face to the void.
 *
 * The doors are chosen BEFORE the perimeter is painted and their columns handed to the painter to
 * skip, which is what keeps the north run from burying them. They sit between columns 1 and
 * width-2, so a door can never land on a corner piece.
 *
 * Returns the map plus the specs for any deeper room it just linked to.
 */
function generateInteriorRoom(spec, budget) {
  const { size, nestedChance, maxDepth, doorType, doorSpacing, perimeter } = CONFIG.interiors;
  // The ring eats the outermost row and column on every side, so a rolled size is floor PLUS wall.
  // Raise a small roll rather than let the interior shrink below what the doors need. Height needs
  // more headroom than width, because the north wall can be several rows deep and eats them off the
  // top — so it is bounded by the deepest that wall can get plus the floor rows that must survive.
  const minWidth = perimeter.minInteriorSpan + 2;
  // Height is bounded by what a pier needs to split into two segments with a gap between them: three
  // rows for the upper, two for the lower, and the widest gap on top of that.
  const minHeight = Math.max(minWidth, 3 + CONFIG.interiors.layout.gapSize.max + 2);
  const width = Math.max(minWidth, randInt(size.min, size.max));
  const height = Math.max(minHeight, randInt(size.min, size.max));

  // Both start empty: `paintRoomPerimeter` lays the floor as well as the walls, because which cells
  // may carry floor depends on where the part-transparent wall pieces land.
  const baseLayer = createLayer(width, height, 0);
  const interactables = [];
  const idCounter = [1];
  const childSpecs = [];

  // Row 0 is the north wall run. Floor below it is what makes the door usable.
  const doorY = 0;
  const centerX = Math.floor(width / 2);

  // The way back out. Always present — a room with no exit is a trap.
  const exitX = Math.max(1, centerX - Math.floor(doorSpacing / 2));
  interactables.push({
    id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
    type: doorType,
    x: exitX,
    y: doorY,
    destination: spec.parentId,
    // Coming in from outside: the floor below this north-wall door, facing into the room (south).
    arrival: { x: exitX, y: doorY + 1 },
    arrivalFacing: Facing.DOWN,
  });

  // Is there a room deeper in? Decided BEFORE anything is painted, because the passage to it is cut
  // through the perimeter and the walls have to be drawn around it.
  const wantsChild = spec.depth < maxDepth && budget.remaining > 0 && rng() < nestedChance;
  let childId = null;
  if (wantsChild) {
    budget.remaining--;
    childId = childMapId(spec.id, 0);
  }

  // Painted last, so every door column on row 0 is known and can be left open.
  const structureLayer = createLayer(width, height, 0);
  const doorXs = interactables.map((it) => it.x);
  paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs);
  const pierCols = paintRoomInterior(baseLayer, structureLayer, width, height, doorXs);
  paintColumns(baseLayer, structureLayer, width, height);

  // The room deeper in is reached through a passage cut in the perimeter, with a DOORWAY threshold on
  // the floor tile at its mouth. A threshold rather than a second south-facing door, so the passage can
  // leave through a side wall as readily as through the south one.
  if (childId) {
    const mouth = openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols);
    if (mouth) {
      interactables.push({
        id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: CONFIG.interiors.doorwayType,
        x: mouth.x,
        y: mouth.y,
        destination: childId,
        // Coming back from the room beyond: one tile in from the threshold, facing into this room.
        arrival: { x: mouth.x + mouth.inward.x, y: mouth.y + mouth.inward.y },
        arrivalFacing: mouth.facing,
      });
      childSpecs.push({
        id: childId,
        parentId: spec.id,
        depth: spec.depth + 1,
        difficulty: spec.difficulty,
        name: `${spec.name} — Back Room`,
        globalX: spec.globalX,
        globalY: spec.globalY,
      });
    } else {
      // No orientation fitted, so the child is never generated — hand its budget back rather than
      // leaving a threshold pointing at a map that will not exist.
      budget.remaining++;
    }
  }

  // The spawn is READ BACK off the painted layers rather than computed as the room's midpoint,
  // because a pier can land on that midpoint. Walk out from the middle to the nearest clear floor.
  const { x: spawnX, y: spawnY } = findRoomSpawn(baseLayer, structureLayer, width, height, spec.id);

  // Reachability is an invariant, and nothing downstream checks it for a room: verify-maps.mjs runs
  // its flood fill on overworld chunks only. So the room asserts it here — every floor tile reachable
  // from the spawn, and every door approachable from it — which is what stops a pier gap that failed
  // to line up from shipping as a sealed-off half of a room.
  assertRoomConnected(baseLayer, structureLayer, width, height, spawnX, spawnY, interactables, spec.id);

  const map = {
    id: spec.id,
    globalPosistion: { x: spec.globalX, y: spec.globalY },
    name: spec.name,
    width,
    height,
    tileSize: 16,
    difficulty: spec.difficulty,
    // The flag that makes this a room rather than a chunk. MapOverlay opens an indoor map in
    // MapView.ROOM and refuses to escalate to WORLD view, and gen-minimap.mjs skips it, so a
    // room never appears as a green square on the world map.
    indoor: true,
    spawnX,
    spawnY,
    tilesets: [INDOOR_TILESET],
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_OVERLAY, data: createLayer(width, height, 0) },
      { name: LayerName.GROUND_DECOR, data: createLayer(width, height, 0) },
      { name: LayerName.OBJECTS, data: createLayer(width, height, 0) },
      { name: LayerName.STRUCTURES, data: structureLayer },
    ],
    interactables,
    // TODO-HUMAN-ADD-SFX: reusing the outdoor night bed until an interior ambience exists.
    ambientMusic: CONFIG.ambientMusic,
    ambientSounds: CONFIG.ambientSounds,
  };

  return { map, childSpecs };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main generation
// ─────────────────────────────────────────────────────────────────────────────

function generateRoom(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome) {
  const { width, height, difficulty, name, globalX, globalY } = roomConfig;
  const mapId = overworldMapId(roomIdx);

  const baseLayer = createLayer(width, height, 0);
  const underlayLayer = createLayer(width, height, 0);
  const overlayLayer = createLayer(width, height, 0);
  const decorLayer = createLayer(width, height, 0);
  const objectLayer = createLayer(width, height, 0);
  const structureLayer = createLayer(width, height, 0);
  const occupancy = new Array(width * height).fill(false);
  const interactables = [];
  const idCounter = [1];
  // What the structural passes below want from Layer 2. Layer 2 is built from it, after them.
  const plan = createGroundPlan(width, height);

  // 1. Layer 1 — grass base fill, and the ring that is the playable area's edge (on Layer 5 while
  // the interior, and for a wall chunk the north arc, are read off it).
  const border = borderKindOf(roomConfig);
  generateBaseAndPerimeter(baseLayer, structureLayer, width, height, border);

  // Interior mask — every object and interactable is placed against this so
  // nothing lands on or outside the ring. Computed before doors are punched,
  // since an open door would let the outside flood-fill leak into the room.
  const interior = computeInterior(structureLayer, width, height);

  // WALL: door candidates are enumerated ONCE, from the intact ring, before any door is punched.
  // Punching clears ring cells, so re-deriving the arc per door would let the second door see the
  // first one's opening as a gap and disqualify the cells beside it. A forest chunk instead clears the
  // ring: its edge is drawn by trees, outside it.
  const doorArc = border === BorderKind.WALL ? doorwayRingCells(structureLayer, interior, width, height) : [];
  if (border === BorderKind.FOREST) {
    for (let i = 0; i < width * height; i++) if (structureLayer[i] === PERIMETER_MARK) structureLayer[i] = 0;
  }

  // 2. The world biome's ground, where it falls in this chunk's footprint: lakes and rivers anywhere,
  // the outside ground's dirt and gravel in the grass margin only — so the view past the border
  // continues the world, and the world map shows no ring of bare grass around a chunk. Never where
  // `ground-base` is empty.
  const biomeGround = new Array(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0) continue;
      const cell = biomeCellAt(biome, globalX + x, globalY + y);
      if (isDesert(biome, globalX + x, globalY + y)) plan.desert[i] = 1;
      if (cell.water) biomeGround[i] = Material.WATER;
      else if (!interior.mask[i] && structureLayer[i] === 0) biomeGround[i] = cell.patch;
    }
  }

  // Walls are occupied ground for placement purposes.
  for (let i = 0; i < width * height; i++) {
    if (structureLayer[i] !== 0) occupancy[i] = true;
  }

  const placedDoors = [];
  const myConnections = connections.filter(([a, b]) => a === roomIdx || b === roomIdx);
  const linkOf = ([a, b]) => {
    const neighborIdx = a === roomIdx ? b : a;
    return { neighbor: allRooms[neighborIdx], destId: overworldMapId(neighborIdx) };
  };

  // 2b. FOREST: the border, its openings and its ground — before anything else claims a cell, since
  // its crowns may hang over the playable edge. Each link is an opening on the side facing its
  // neighbour, a trail down it and an `area_exit` across it; the cut is CHECKED shut, against the real
  // colliders, with the triggers as the only way out. See "Openings".
  let forestBorder = null;
  if (border === BorderKind.FOREST) {
    const zones = borderZones(interior, width, height);
    const { opening } = CONFIG.border.forest;
    const placed = placeForestOpenings(biome, roomConfig, { baseLayer, objectLayer, structureLayer }, occupancy, interior,
      zones, biomeGround, myConnections.map(linkOf), mapId);
    forestBorder = placed.border;
    planBorderGround(plan, zones);
    const trails = [];
    for (const o of placed.openings) {
      const rect = o.triggerAt(placed.flank);
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: opening.type, x: rect.x, y: rect.y, width: rect.w, height: rect.h,
        destination: o.destId, arrival: { x: o.arrival.x, y: o.arrival.y }, arrivalFacing: INWARD_FACING[o.side],
      });
      trails.push(planTrail(plan, o, biomeGround, baseLayer, width, height));
    }
    // After the trails, so their floors are planned before the dressing's ground keeps patches off.
    const dressing = dressOpenings(roomConfig, placed.openings, { baseLayer, objectLayer }, occupancy, zones, biomeGround, plan);
    for (const sheet of dressing.sheets) forestBorder.sheets.add(sheet);
    console.log(`  ${mapId}: forest border — ${forestBorder.seal} clusters + ${forestBorder.placed.length - forestBorder.seal} edge trees and bushes, `
      + `shut against a ${CONFIG.border.forest.player.w}x${CONFIG.border.forest.player.h} box with ${placed.openings.length} opening(s): `
      + placed.openings.map((o, k) => `${o.side} toward ${o.destId} (${o.degrees}° off, ${trails[k].cells}-cell ${trails[k].material} trail)`).join(', ')
      + (placed.openings.length ? `; triggers flank ${placed.flank}, ${dressing.placed.length} trees and bushes dressing their flanks` : ''));
  }

  // 3. The water the structural passes have to keep out of. A pre-image, because Layer 2 is now
  // built AFTER them — see `markPlannedWaterOccupied` for why that inversion is necessary and what
  // it costs.
  const plannedWater = markPlannedWaterOccupied(occupancy, width, height, interior, biomeGround, plan.desert);
  console.log(`  ${mapId}: ${plannedWater} cells reserved around planned water`);

  // 4. WALL: connection doors (interactables, punched through the ring's NORTH arc only — a door needs
  // floor below it, see `doorwayRingCells`). A forest chunk's links are its openings, above.
  if (border === BorderKind.WALL) {
    for (const link of myConnections) {
      const { neighbor, destId } = linkOf(link);
      const ok = placeConnectionDoor(interactables, structureLayer, plan, width, height,
        roomConfig, neighbor, destId, mapId, idCounter, doorArc, placedDoors);
      if (!ok) {
        // `findConnections` caps every chunk at its `doorCapacity`, so this is a bug, not bad luck —
        // and the neighbour may already have placed its half, which would ship as a one-way door.
        throw new Error(`${mapId}: no usable north-arc wall run left for the link to ${destId}`);
      }
    }

    // Punching a door clears its cell plus two inward and can leave a one-cell fragment of
    // ring stranded beside it, which draws as a lone floating block. Only fully isolated cells
    // go — a door legitimately leaves TWO open ends, and pruning those would unravel the ring.
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = idx(x, y, width);
        if (structureLayer[i] !== PERIMETER_MARK) continue;
        const attached = CARDINAL_OFFSETS.some(({ dx, dy }) =>
          inBounds(x + dx, y + dy, width, height)
          && structureLayer[idx(x + dx, y + dy, width)] === PERIMETER_MARK);
        if (!attached) structureLayer[i] = 0;
      }
    }
    console.log(`  ${mapId}: ${placedDoors.length}/${myConnections.length} connection doors on a ${doorArc.length}-cell north arc`);
  }

  // 5. Walled compounds. First of the structural passes, since they are the largest thing
  // placed and the least able to find a gap once the room is busy — a compound is several
  // times a building's footprint, so going second left most rooms with one or none.
  const compoundRects = [];
  const compoundCount = placeWallCompounds(structureLayer, width, height, occupancy, interior, plan, compoundRects);
  console.log(`  ${mapId}: ${compoundCount} wall compounds`);

  // 6. Buildings. After the compounds and before containers: still structural, but small
  // enough to find a spot in what is left — including inside a compound's courtyard, which
  // is what turns one into a walled yard rather than an empty lot.
  const buildingDoorCells = placeBuildings(structureLayer, width, height, occupancy, interior, plan);

  // 6b. Interiors behind those doors. Runs here, immediately after the buildings, because a
  // sealed-up door cell has to go back to being wall BEFORE `resolveWallGids` and the
  // reachability sweep read the final structure layer.
  const interiorSpecs = attachBuildingInteriors(interactables, structureLayer, width, height, plan,
    buildingDoorCells, mapId, roomIdx, difficulty, name, idCounter, interiorBudget);
  console.log(`  ${mapId}: ${buildingDoorCells.length} building doors — ${interiorSpecs.length} lead to interiors, `
    + `${buildingDoorCells.length - interiorSpecs.length} sealed`);

  // 7. Fence enclosures. Last of the structural passes, and the last thing to write to the ground
  // plan — a pen is the only one small enough to pitch inside a compound's courtyard AND outside
  // every wall, so it is also the one most likely to want to adopt a surface rather than lay one.
  const fenceCount = randInt(CONFIG.interactables.fenceEnclosures.min, CONFIG.interactables.fenceEnclosures.max);
  for (let f = 0; f < fenceCount; f++) {
    placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior, plan);
  }

  // 8. Layer 2 — dirt / gravel / water blobs and paths, LAST of the ground passes.
  //
  // It used to be step 2, which was the whole bug: the patches were finished and resolved to gids
  // before a single wall existed, so a blob ran straight through a compound and out the far side,
  // and a courtyard's surface was whatever noise happened to fall there. Now every structure has
  // already said what it wants of the ground (`plan`), so the free-form paint is clipped out of the
  // town and each enclosure is surfaced from its own footprint.
  const overlay = generateGroundOverlay(overlayLayer, width, height, interior, biomeGround, plan, baseLayer);
  console.log(`  ${mapId}: overlay — ${overlay.cells} cells, ${overlay.floored} structure floor, `
    + `${overlay.clipped} clipped by structures, ${overlay.worn} worn, ${overlay.erased} erased (undersized), `
    + `${overlay.separated} erased (material gap), ${overlay.thinned} erased (too thin), `
    + `${overlay.hardEdge} single-side fallback, ${overlay.ambiguousDiagonals} ambiguous diagonals, `
    + `${overlay.fords} fords`);

  // 8b. Layer 1b — sand and forest floor, from the finished overlay. Nothing below reads it but the
  // biome objects (nothing grows on sand), so where it lands moves no door, container or spawn.
  const underlay = generateGroundUnderlay(underlayLayer, overlayLayer, baseLayer, width, height, globalX, globalY, plan, biome);
  console.log(`  ${mapId}: underlay — ${underlay.cells} cells (${underlay.filled} desert/forest fill), `
    + `${underlay.erased} erased in clean-up, ${underlay.hardEdge} single-side fallback`);

  // 9. Water blocks movement, so treat the FINISHED water as occupied — nothing below may be placed
  // in it, or it would be unreachable. The pre-image at step 3 covered the structural passes; this is
  // the real thing, and it is what the containers, signs, spawn point and boss are held to.
  const waterCells = markWaterOccupied(overlayLayer, occupancy);
  console.log(`  ${mapId}: ${waterCells} impassable water cells`);

  // Every arrival must be dry ground: water is solid, and a player landed in it is wedged.
  for (const it of interactables) {
    if (it.arrival && !isDryLand(overlayLayer, width, it.arrival.x, it.arrival.y)) {
      throw new Error(`${mapId}: the arrival (${it.arrival.x}, ${it.arrival.y}) from ${it.destination} ended up in water`);
    }
  }

  // 10. Seal off any floor the player cannot reach, so nothing below is placed there.
  const strandedCells = markUnreachableOccupied(structureLayer, overlayLayer, occupancy, width, height, interior);
  if (strandedCells > 0) console.log(`  ${mapId}: ${strandedCells} unreachable floor cells sealed`);

  // 11. Containers
  placeContainers(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior);

  // 12. Signs
  const signCount = randInt(CONFIG.interactables.signsPerRoom.min, CONFIG.interactables.signsPerRoom.max);
  for (let s = 0; s < signCount; s++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);
      if (isPlayable(x, y, width, height, structureLayer) && interior.mask[idx(x, y, width)] && !occupancy[idx(x, y, width)]) {
        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type: 'wooden_sign',
          x, y,
          dialog: { pages: [`You are in ${name}. Difficulty: ${difficulty}.`] },
        });
        occupancy[idx(x, y, width)] = true;
        break;
      }
    }
  }

  if (border === BorderKind.WALL) {
    // 13. Perimeter wall art. Last of the structure passes: the piece each ring cell
    // needs depends on the final shape, after doors are punched and gaps sealed.
    const unresolvedWalls = resolveWallGids(structureLayer, interior, width, height);
    if (unresolvedWalls > 0) {
      console.log(`  ${mapId}: ${unresolvedWalls} wall cells with no drawable piece`);
    }

    // 13b. Squares up each doorway's neighbours. After the autotiler, which treats the punched cell
    // as a place the run stops and caps it — see `squareDoorwayFlanks`.
    squareDoorwayFlanks(structureLayer, placedDoors, width, height);
  }

  // 14. Layer 3 — cosmetic decor.
  // generateDecor(decorLayer, width, height, structureLayer, occupancy, interior); // disabled: rocks/pebbles look bad

  // 15. Spawn point. Must be dry land AND unoccupied — water is solid, so spawning in
  // it would wedge the player inside a collider on a fresh game.
  const isValidSpawn = (x, y) =>
    isPlayable(x, y, width, height, structureLayer)
    && !occupancy[idx(x, y, width)]
    && isDryLand(overlayLayer, width, x, y);

  let spawnX = Math.floor(width / 2);
  let spawnY = Math.floor(height / 2);
  let spawnFound = false;

  for (let r = 0; r < 10 && !spawnFound; r++) {
    const tx = spawnX + randInt(-r, r);
    const ty = spawnY + randInt(-r, r);
    if (!isValidSpawn(tx, ty)) continue;
    spawnX = tx;
    spawnY = ty;
    spawnFound = true;
  }

  // Fallback: the random probes above can all miss on a crowded map, and the map
  // center itself may be water or a container. Sweep the interior for the valid tile
  // nearest the center rather than shipping a spawn point inside a collider.
  if (!spawnFound) {
    let bestDist = Infinity;
    for (let y = interior.minY; y <= interior.maxY; y++) {
      for (let x = interior.minX; x <= interior.maxX; x++) {
        if (!isValidSpawn(x, y)) continue;
        const dx = x - width / 2;
        const dy = y - height / 2;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { bestDist = dist; spawnX = x; spawnY = y; spawnFound = true; }
      }
    }
  }
  if (!spawnFound) console.warn(`  ${mapId}: WARNING no valid spawn tile found`);

  // The authored boss for this chunk, if CONFIG.bosses names one. Placed against the same
  // `isValidSpawn` predicate the player's arrival tile uses — a boss dropped into a collider
  // or a river wedges permanently, and its hitbox is the largest in the game.
  const boss = placeBoss(mapId, roomIdx, spawnX, spawnY, isValidSpawn);

  // The biome's objects, LAST — every door, container, spawn and boss is fixed by now, so each one
  // only has to keep clear of what is already here, never of something placed after it. `r` is the
  // Chebyshev distance kept: 2 round the spawn, the boss and a door and its approach; 1 (not touching)
  // round a crate, sign or fence piece — the footprint ring already keeps those reachable, and a
  // fenced town at 2 tiles would leave no ground for a tree.
  const keepClear = [{ x: spawnX, y: spawnY, r: 2 }, ...(boss ? [{ x: boss.x, y: boss.y, r: 2 }] : [])];
  // An opening's corridor, trail and arrival are already occupied, so its trigger needs nothing here.
  for (const it of interactables) {
    if (it.width) continue;
    keepClear.push({ x: it.x, y: it.y, r: it.destination ? 2 : 1 });
    if (it.destination) keepClear.push({ x: it.x, y: it.y + 2, r: 2 });
  }
  // Mounted guns, now that everything they must keep clear of is fixed, and before the biome's
  // trees, which then keep clear of them in turn.
  const mountedWeapons = placeMountedWeapons(mapId, roomIdx, compoundRects, keepClear, isValidSpawn);
  for (const gun of mountedWeapons) keepClear.push({ x: gun.x, y: gun.y, r: CONFIG.mountedWeapons.clearance + 1 });
  if (mountedWeapons.length) console.log(`  ${mapId}: ${mountedWeapons.length} mounted weapon(s)`);
  const biomeObjects = placeBiomeObjects(biome, roomConfig, { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer },
    occupancy, interior, keepClear);
  console.log(`  ${mapId}: biome objects — ${Object.entries(biomeObjects.placed).map(([kind, n]) => `${n} ${kind}`).join(', ') || 'none'}`);

  // Texture, LAST: every pass above reads a full tile as the plain CENTER gid, and none of them
  // needs to know variants exist. A salt per layer, so the grass under a dirt patch does not vary
  // in lockstep with it (only the top one shows, but the minimap averages all of them).
  const { salt } = CONFIG.groundVariants;
  const varied = applyCenterVariants(baseLayer, width, height, globalX, globalY, salt)
    + applyCenterVariants(underlayLayer, width, height, globalX, globalY, salt + 1)
    + applyCenterVariants(overlayLayer, width, height, globalX, globalY, salt + 2);
  console.log(`  ${mapId}: ${varied} full ground tiles given a texture variant`);

  return {
    interiorSpecs,
    id: mapId,
    globalPosistion: { x: globalX, y: globalY },
    name,
    width,
    height,
    tileSize: 16,
    difficulty,
    // Always false here — this is an outdoor chunk. The interior rooms generated by
    // `generateInteriorRoom` set it true, which keeps them off the world minimap and opens them
    // in ROOM view (see MapOverlay.ts).
    indoor: false,
    spawnX,
    spawnY,
    tilesets: [
      Material.GRASS,
      Material.DIRT,
      Material.GRAVEL,
      Material.WATER,
      Material.SAND,
      Material.FOREST_FLOOR,
      'rocks',
      // Nine-slice structure sheets. `walls` draws a wall chunk's ring and the compounds; `building-and-door` draws the buildings. Both are object
      // sheets, so they carry their own per-tile collision and overhead flags.
      'walls',
      'building-and-door',
      // The biome object sheets this chunk actually placed from — a chunk loads only what it lists.
      ...CONFIG.biome.objects.sheets.filter((sheet) => biomeObjects.sheets.has(sheet) || forestBorder?.sheets.has(sheet)),
    ],
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_UNDERLAY, data: underlayLayer },
      { name: LayerName.GROUND_OVERLAY, data: overlayLayer },
      { name: LayerName.GROUND_DECOR, data: decorLayer },
      { name: LayerName.OBJECTS, data: objectLayer },
      { name: LayerName.STRUCTURES, data: structureLayer },
    ],
    interactables,
    // Omitted entirely on the maps with no boss, so the field's absence stays the default —
    // the same sparse convention the persisted world-object state follows.
    ...(boss ? { boss } : {}),
    // Sparse like `boss`: only the few maps that rolled a gun carry the field.
    ...(mountedWeapons.length ? { mountedWeapons } : {}),
    ...(CONFIG.cutscenes[roomIdx] ? { cutscene: CONFIG.cutscenes[roomIdx] } : {}),
    ambientMusic: CONFIG.ambientMusic,
    ambientSounds: CONFIG.ambientSounds,
  };
}

/**
 * Swaps each plain CENTER tile of a `groundVariants` material in `layer` for that material's plain
 * centre or one of its `CENTER_VARIANT_TILES`, by `groundVariants.weights`, and returns how many
 * cells got a variant. The roll is `cellHash` of the WORLD tile, so it is fixed by the place: a
 * rerun, or a change to some other chunk, picks the same tile here.
 */
function applyCenterVariants(layer, width, height, globalX, globalY, salt) {
  const { materials, weights } = CONFIG.groundVariants;
  if (weights.length !== CENTER_VARIANT_TILES.length + 1) {
    throw new Error(`groundVariants.weights needs ${CENTER_VARIANT_TILES.length + 1} entries (plain + each variant)`);
  }
  const total = weights.reduce((a, b) => a + b, 0);
  const centres = new Map(materials.map((m) => [gidFor(m, Tile.CENTER), m]));
  let varied = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = centres.get(layer[i]);
      if (material === undefined) continue;
      let roll = cellHash(globalX + x, globalY + y, salt) * total;
      let pick = 0;
      while (pick < weights.length - 1 && roll >= weights[pick]) roll -= weights[pick++];
      if (pick === 0) continue;
      layer[i] = gidFor(material, CENTER_VARIANT_TILES[pick - 1]);
      varied++;
    }
  }
  return varied;
}

/**
 * Takes the biome's objects (`biomeObjectCandidates`) that fall in this chunk, onto `objects`, and
 * returns `{ placed, sheets }`: how many of each family and role it kept, and the sheets they came
 * from (the chunk lists those in `tilesets`). Footing is read from this chunk's FINISHED ground — no
 * overlay over grass or a full forest-floor tile counts as full grass, the dirt CENTER tile is full
 * dirt, anything else (gravel, water, sand, every edge piece) holds nothing — and every footprint
 * cell of an object must have a footing its kind allows. Every cell, crown included, must be on the
 * ground fill, off water and walls, free of other objects, clear of anything already placed (a
 * door's own cell in the ring included), and more than `r` tiles from everything in `keepClear` (spawn,
 * boss, interactables, each door's approach). A candidate that can't be placed is dropped rather
 * than moved.
 *
 * - **Inside the ring** (any cell on the interior) an object is thinned to its role's
 *   `interiorDensity`, and its FOOTPRINT must keep a full
 *   ring of walkable interior floor — no wall, water, other object's footprint or anything placed;
 *   another object's crown is fine, the player walks under it. Removing an obstacle-free rectangle
 *   from open floor can't disconnect it, and the ring is 16px of clearance beside a foot box for a
 *   12px-wide player — so however dense the forest, it can't strand a door, a crate, the spawn or a
 *   boss. This is why clusters inside the ring come out as groves with alleys, not walls.
 * - **Outside it**, in the grass margin, an object is scenery the player only sees past the wall: it
 *   needs nothing more than the above and its role's `clearance`.
 */
function placeBiomeObjects(biome, roomConfig, layers, occupancy, interior, keepClear) {
  const { width, height, globalX, globalY } = roomConfig;
  const { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer } = layers;
  const fullDirt = gidFor(Material.DIRT, Tile.CENTER);
  const fullForestFloor = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
  // What was here before any object — the ring test's "anything placed".
  const placedBefore = occupancy.slice();
  const footprint = new Uint8Array(width * height);
  const onGround = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return baseLayer[i] !== 0 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i]);
  };
  const walkable = (x, y) => onGround(x, y) && interior.mask[idx(x, y, width)] === 1
    && !placedBefore[idx(x, y, width)] && !footprint[idx(x, y, width)];
  const footingAt = (wx, wy) => {
    const x = wx - globalX;
    const y = wy - globalY;
    if (!inBounds(x, y, width, height)) return Footing.NONE;
    const i = idx(x, y, width);
    if (baseLayer[i] === 0) return Footing.NONE;
    if (overlayLayer[i] !== 0) return overlayLayer[i] === fullDirt ? Footing.FULL_DIRT : Footing.NONE;
    return underlayLayer[i] === 0 || underlayLayer[i] === fullForestFloor ? Footing.FULL_GRASS : Footing.NONE;
  };
  const taken = (wx, wy) => inBounds(wx - globalX, wy - globalY, width, height) && objectLayer[idx(wx - globalX, wy - globalY, width)] !== 0;
  const nearKept = (x, y) => keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= p.r);

  const placed = {};
  const sheets = new Set();
  for (const candidate of biomeObjectCandidates(biome, globalX, globalY, globalX + width - 1, globalY + height - 1, footingAt)) {
    const { object, role } = candidate;
    const fx = candidate.x - globalX;
    const fy = candidate.y - globalY;
    const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
    if (!cells.every((c) => onGround(c.x, c.y) && objectLayer[idx(c.x, c.y, width)] === 0)) continue;
    if (cells.some((c) => placedBefore[idx(c.x, c.y, width)] || nearKept(c.x, c.y))) continue;
    if (!clearOfOthers(candidate, taken)) continue;

    if (cells.some((c) => interior.mask[idx(c.x, c.y, width)])) {
      if (cellHash(candidate.x, candidate.y, biome.treeSalt + OBJECT_GRIDS[role].salt + 5) >= OBJECT_GRIDS[role].interiorDensity) continue;
      const feet = cells.filter((c) => c.blocks);
      const minX = Math.min(...feet.map((c) => c.x));
      const maxX = Math.max(...feet.map((c) => c.x));
      const minY = Math.min(...feet.map((c) => c.y));
      const maxY = Math.max(...feet.map((c) => c.y));
      let ringClear = true;
      for (let ry = minY - 1; ringClear && ry <= maxY + 1; ry++) {
        for (let rx = minX - 1; ringClear && rx <= maxX + 1; rx++) {
          if (rx >= minX && rx <= maxX && ry >= minY && ry <= maxY) continue;
          ringClear = walkable(rx, ry);
        }
      }
      if (!ringClear) continue;
    }

    for (const c of cells) {
      const i = idx(c.x, c.y, width);
      objectLayer[i] = c.gid;
      decorLayer[i] = 0;
      occupancy[i] = true;
      if (c.blocks) footprint[i] = 1;
    }
    const key = `${object.family} ${role}`;
    placed[key] = (placed[key] ?? 0) + 1;
    sheets.add(object.sheet);
  }
  return { placed, sheets };
}

/**
 * Resolves this chunk's authored boss placement into a concrete tile, or returns null when
 * CONFIG.bosses assigns none.
 *
 * The requested tile is `CONFIG.bosses[index]`'s offset from the map's spawn point. Terrain
 * varies per seed, so that tile can land in a wall or a river — hence the outward ring search
 * for the nearest valid one rather than trusting the offset. Returning null with a warning is
 * the right failure: a map with no boss still plays.
 */
function placeBoss(mapId, roomIdx, spawnX, spawnY, isValidSpawn) {
  const spec = CONFIG.bosses[roomIdx];
  if (!spec) return null;

  const wantX = spawnX + spec.offsetX;
  const wantY = spawnY + spec.offsetY;

  for (let r = 0; r <= CONFIG.bossPlacementSearchRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // Ring only — the interior of this square was covered by a smaller r, so the first
        // hit is the nearest valid tile rather than merely a valid one.
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = wantX + dx;
        const y = wantY + dy;
        if (!isValidSpawn(x, y)) continue;
        if (r > 0) {
          console.log(`  ${mapId}: boss nudged ${r} tile(s) from (${wantX},${wantY}) to (${x},${y})`);
        }
        // The id must be unique across every map, since it keys the defeated-forever flag and
        // the persisted health — deriving it from the map id guarantees that.
        return { id: `${mapId}_boss`, type: spec.type, x, y };
      }
    }
  }

  console.warn(`  ${mapId}: WARNING no valid boss tile within ${CONFIG.bossPlacementSearchRadius} of (${wantX},${wantY}) — no boss placed`);
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Execute
//
// Only when run as a script: `verify-maps.mjs` imports `CONFIG` and `linkCrossesBarrier` from this
// module to check the output against the same world layout, and must not regenerate the maps.
// ─────────────────────────────────────────────────────────────────────────────

export { CONFIG, Footing };

function main() {
  console.log(`Using seed: ${rngSeed}`);
  console.log(`Generating ${CONFIG.rooms.length} maps...`);
  console.log(`Output directory: ${CONFIG.outputDir}`);

  const { placedRooms, connections, biome } = planWorld();

  console.log(`\nRoom positions (scattered):`);
  placedRooms.forEach((r, i) => {
    console.log(`  [${i}] ${r.name} (${CONFIG.world.regions[r.region].name}): ${r.width}x${r.height} at global (${r.globalX}, ${r.globalY})`);
  });
  console.log(`\nConnections: ${connections.map(([a, b]) => `${a}<>${b}`).join(', ')}`);
  console.log(`Biome: ${biome.lakes.length} lakes, ${biome.rivers.length} rivers, ${biome.forests.length} forests`);

  // Every file is built in memory first and written only once generation has finished, so a run
  // that throws partway — an unplaceable chunk, an unreachable region — leaves the previous maps in
  // place rather than an empty folder the game can't load.
  const outputs = [];
  const generatedMaps = [];

  // Shared across every chunk, so `maxTotal` is a world-wide ceiling rather than a per-chunk one.
  const interiorBudget = { remaining: CONFIG.interiors.maxTotal, sealed: 0 };
  const interiorQueue = [];

  for (let i = 0; i < placedRooms.length; i++) {
    const roomConfig = placedRooms[i];
    const { interiorSpecs, ...mapData } = generateRoom(roomConfig, placedRooms, i, connections, interiorBudget, biome);
    generatedMaps.push(mapData);
    interiorQueue.push(...interiorSpecs);
    outputs.push(mapData);
  }

  // Interiors, breadth-first. A room can queue a deeper room, so this drains rather than iterates
  // a fixed list; `interiorBudget` is what terminates it.
  console.log(`\nGenerating interior rooms (budget ${CONFIG.interiors.maxTotal})...`);
  const generatedRooms = [];
  while (interiorQueue.length > 0) {
    const spec = interiorQueue.shift();
    const { map, childSpecs } = generateInteriorRoom(spec, interiorBudget);
    generatedRooms.push(map);
    interiorQueue.push(...childSpecs);
    outputs.push(map);
  }

  if (interiorBudget.sealed > 0) {
    console.log(`\n${interiorBudget.sealed} building door(s) sealed back into wall — capped by `
      + `CONFIG.interiors.maxPerMap (${CONFIG.interiors.maxPerMap}) or maxTotal `
      + `(${CONFIG.interiors.maxTotal}). Raise either for more interiors.`);
  }

  // Delete existing generated map files before writing. Rooms are matched too — their count and ids
  // depend on where buildings land, so a stale room from a previous seed would linger as an orphan
  // that no door points at.
  readdirSync(CONFIG.outputDir)
    .filter((f) => GENERATED_MAP_PATTERN.test(f))
    .forEach((f) => rmSync(join(CONFIG.outputDir, f)));
  for (const map of outputs) writeFileSync(join(CONFIG.outputDir, `${map.id}.json`), JSON.stringify(map));

  console.log(`\nDone! Wrote ${outputs.length} map files:`);
  generatedMaps.forEach(m => {
    console.log(`  ${m.id} — "${m.name}" at global (${m.globalPosistion.x}, ${m.globalPosistion.y}), size ${m.width}x${m.height}`);
  });
  generatedRooms.forEach(m => {
    console.log(`  ${m.id} — "${m.name}" (indoor), size ${m.width}x${m.height}`);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
