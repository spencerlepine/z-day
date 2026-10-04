// Tile vocabulary: layer names, the V2 sheet schema, materials and GID allocation, the nine-slice
// wall/building/indoor gid tables, and the perimeter/hand marks.


// ─────────────────────────────────────────────────────────────────────────────
// Layer names — must match MapLayerName in src/systems/MapSystem.ts, which is
// what routes each layer to its render container.
// ─────────────────────────────────────────────────────────────────────────────
export const LayerName = {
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

export const Tile = {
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
//   sidewalk 1121-1140    dirt-road 1141-1160    dead-grass 1161-1180
//   bog 1181-1200    swamp-water 1201-1220  (a water skin — see `WATER_SKINS`)
//   concrete-floor 1221-1240
//   rocks  3205  (V1 sheet, retained for ground-decor)
// ─────────────────────────────────────────────────────────────────────────────
export const Material = {
  GRASS: 'grass',
  DIRT: 'dirt',
  GRAVEL: 'gravel',
  WATER: 'water',
  SAND: 'sand',
  FOREST_FLOOR: 'forest-floor',
  SIDEWALK: 'sidewalk',
  DIRT_ROAD: 'dirt-road',
  DEAD_GRASS: 'dead-grass',
  BOG: 'bog',
  SWAMP_WATER: 'swamp-water',
  CONCRETE_FLOOR: 'concrete-floor',
  METAL_GRATE: 'metal-grate',
};

const MATERIAL_FIRSTGID = {
  [Material.GRASS]: 1001,
  [Material.DIRT]: 1021,
  [Material.GRAVEL]: 1041,
  [Material.WATER]: 1061,
  [Material.SAND]: 1081,
  [Material.FOREST_FLOOR]: 1101,
  [Material.SIDEWALK]: 1121,
  [Material.DIRT_ROAD]: 1141,
  [Material.DEAD_GRASS]: 1161,
  [Material.BOG]: 1181,
  [Material.SWAMP_WATER]: 1201,
  [Material.CONCRETE_FLOOR]: 1221,
  [Material.METAL_GRATE]: 1241,
};

/** Resolve a material + local sheet tile to a global tile id. */
export function gidFor(material, tile) {
  return MATERIAL_FIRSTGID[material] + tile;
}

export const GRASS_CENTER_GID = gidFor(Material.GRASS, Tile.CENTER);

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
export const CENTER_VARIANT_TILES = [sheetTile(0, 3), sheetTile(1, 3), sheetTile(2, 3), sheetTile(3, 3)];

/**
 * Sheets that draw WATER in another look — same 15-tile layout, same colliders (`liquid` in
 * tilesets.json). Every pass works on `Material.WATER`; `applyWaterSkin` swaps the finished gids for
 * a skin's last of all, so a skin changes pixels and nothing else.
 */
export const WATER_SKINS = [Material.SWAMP_WATER];

export function isWaterGid(gid) {
  return [WATER_FIRSTGID, ...WATER_SKINS.map((m) => MATERIAL_FIRSTGID[m])]
    .some((first) => gid >= first && gid < first + GIDS_PER_SHEET);
}

/**
 * Redraws every water gid in `layer` with the `skin` sheet (a `WATER_SKINS` material), tile for
 * tile; returns how many it changed. Run before `applyCenterVariants`, which then varies the skin.
 */
export function applyWaterSkin(layer, skin) {
  if (!WATER_SKINS.includes(skin)) throw new Error(`"${skin}" is not a WATER_SKINS material`);
  const offset = MATERIAL_FIRSTGID[skin] - WATER_FIRSTGID;
  let changed = 0;
  for (let i = 0; i < layer.length; i++) {
    if (layer[i] >= WATER_FIRSTGID && layer[i] < WATER_FIRSTGID + GIDS_PER_SHEET) { layer[i] += offset; changed++; }
  }
  return changed;
}

// Overlay materials, i.e. everything that is painted ON grass. Grass itself is
// never an overlay — it is the base layer, so it never needs an edge tile. Sand is
// not one either: it has a layer of its own beneath the overlay (`generateGroundUnderlay`).
export const OVERLAY_MATERIALS = [Material.DIRT, Material.GRAVEL, Material.WATER, Material.SIDEWALK, Material.DIRT_ROAD, Material.DEAD_GRASS, Material.BOG, Material.SWAMP_WATER, Material.CONCRETE_FLOOR, Material.METAL_GRATE];

/** The hard, man-made floors whose full CENTER tile is `Footing.PAVED` — what man-made props stand on. */
export const PAVED_MATERIALS = [Material.GRAVEL, Material.SIDEWALK, Material.DIRT_ROAD, Material.CONCRETE_FLOOR, Material.METAL_GRATE];

/** Whether `gid` is any tile of `material`'s sheet — edges and centre variants included. */
export function isMaterialGid(gid, material) {
  const first = MATERIAL_FIRSTGID[material];
  return gid >= first && gid < first + GIDS_PER_SHEET;
}

/** The overlay material a gid draws, or null for an empty cell. */
export function overlayMaterialOf(gid) {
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
export const WALL = {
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

export const BUILDING = { ...nineSlice(4161), DOOR: 4170 };

/**
 * A door's frame override (`MapInteractable.sprites`) for the bottom row of a two-storey building:
 * the same door with plain wall where the standard art draws the roof-edge strip. Keyed by
 * `MapObjectState` ('intact' / 'damaged'). The highlight is replaced too, because the sheet's
 * highlight frame is the standard door.
 */
export const DOOR_LOWER_STOREY_SPRITES = {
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
export const INDOOR_TILESET = 'indoor-rooms';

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
export const INDOOR_WALLS = {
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
export const INDOOR_PIERS = {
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
export const INDOOR_COLUMN = { HEAD: 4267, BASE: 4289 };

/**
 * The pieces that open a passage THROUGH the perimeter, for a mini hallway ending in a doorway
 * threshold. Two orientations, and the sheet has the jambs for both.
 *
 * South wall: the opening's two sides are the jamb pair, each a cap band that drops a stripe down the
 * side of the gap. West/east wall: the stripe run simply stops above the gap and restarts below it, so
 * the pieces are the same end caps the ring's corners already use — a stripe closed at the bottom
 * above, one closed at the top below.
 */
export const INDOOR_OPENINGS = {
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
export const INDOOR_FLOOR = { PLAIN: INDOOR_FLOOR_GID, SCUFF: 4247 };

/**
 * Sentinel written into the structures layer while the perimeter ring is being
 * built, and replaced with a real nine-slice gid by `resolveWallGids` once the
 * interior is known — which piece a cell needs depends on which side the room is
 * on, and that is not known until the ring is closed and flood-filled.
 *
 * Deliberately not a valid gid: anything left unresolved throws rather than
 * shipping as a wrong or invisible tile.
 */
export const PERIMETER_MARK = -1;

/** Which column a vertical cream stroke sits in. Left is x9-11, right is x5-7. */
export const HAND_LEFT = 'left';
export const HAND_RIGHT = 'right';
