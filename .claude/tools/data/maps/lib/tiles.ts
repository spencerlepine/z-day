import groundTilesets from '../../../../../content/art/world/tilesets.json' with { type: 'json' };
// Layer names — must match MapLayerName in src/systems/world/MapSystem.ts.
const LAYER_NAMES = [
  'ground-base',
  'ground-underlay',
  'ground-overlay',
  'ground-decor',
  'objects',
  'structures',
];
// An indoor room map's layers: the above plus the wall layers MapSystem draws. `wall-decor` is a wall's decal,
// drawn over the `structures` tile in the same cell; `wall-spill*` is what a shaped wall paints on the floor
// beside it (lib/rooms/skin.ts, the `mass` painter of indoor v2 phase 4).
const ROOM_LAYER_NAMES = [...LAYER_NAMES, 'wall-decor', 'wall-spill', 'wall-spill-w', 'wall-spill-e'];

// Ground material sheet (.claude/tools/art/world/terrain/ground), 5 columns. Rows 0-2 are the 15-piece edge set —
// only CENTER is fully opaque, every other piece has ragged transparent edges so the layer beneath
// shows through — and row 3 holds the center again with four texture variants.
const SHEET_COLUMNS = 5;
const at = (col: number, row: number): number => row * SHEET_COLUMNS + col;
const Piece = {
  // Edges and outer corners, named for the side(s) the material is missing on.
  CORNER_NW: at(0, 0),
  EDGE_N: at(1, 0),
  CORNER_NE: at(2, 0),
  EDGE_W: at(0, 1),
  CENTER: at(1, 1),
  EDGE_E: at(2, 1),
  CORNER_SW: at(0, 2),
  EDGE_S: at(1, 2),
  CORNER_SE: at(2, 2),
  // Inner (concave) corners, named for the diagonal that is cut away (verified against the sheets' alpha).
  INNER_SE: at(3, 0),
  INNER_SW: at(4, 0),
  INNER_NE: at(3, 1),
  INNER_NW: at(4, 1),
  // Two opposite diagonal notches at once.
  BACK_SLASH: at(3, 2), // cut at NE and SW
  FORWARD_SLASH: at(4, 2), // cut at NW and SE
};
const CENTER_VARIANTS = [at(0, 3), at(1, 3), at(2, 3), at(3, 3)];

// firstgid per ground material, read from the game's own registry — never hardcoded.
const GROUND_SHEETS = groundTilesets.tilesets;
const GROUND_FIRSTGID = Object.fromEntries(GROUND_SHEETS.map((ts) => [ts.name, ts.firstgid]));

// The ground material a gid belongs to, or null if it is not a ground sheet's.
function groundMaterialOf(gid: number): string | null {
  const sheet = GROUND_SHEETS.find((ts) => gid >= ts.firstgid && gid < ts.firstgid + ts.columns * ts.rows);
  return sheet ? sheet.name : null;
}

function groundGid(material: string, piece: number): number {
  if (!(material in GROUND_FIRSTGID)) throw new Error(`tiles: no ground sheet '${material}' in tilesets.json`);
  return GROUND_FIRSTGID[material] + piece;
}

const groundCenterGid = (material: string): number => groundGid(material, Piece.CENTER);

// True if `name` is a ground material's sheet (tilesets.json), not an object sheet.
const isGroundSheet = (name: string): boolean => name in GROUND_FIRSTGID;

export { LAYER_NAMES, ROOM_LAYER_NAMES, Piece, CENTER_VARIANTS, groundGid, groundCenterGid, groundMaterialOf, isGroundSheet };
