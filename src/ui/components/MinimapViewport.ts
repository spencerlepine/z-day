/**
 * MinimapViewport — the minimap HUD's viewport size, shared because the full-screen map's fog of
 * war measures its reveal radius by it (`DISCOVERY_RADIUS_TILES` in `MapDiscovery.ts`). Here
 * rather than in `MinimapHUD.ts` because a surface may not import another surface.
 */

/** How many tiles the viewport spans vertically, edge to edge. */
export const MINIMAP_VIEWPORT_TILES = 20;

/**
 * How many tiles it spans east–west — wider than tall, so it reads as a landscape strip. Widening
 * the panel shows more tiles rather than zooming.
 */
export const MINIMAP_VIEWPORT_TILES_WIDE = 30;

/**
 * One tile's side, in art pixels (`--ui-art`). The panel follows the UI scale through the art pixel,
 * so a tile is always a whole number of screen px and the pixelated scale-up stays crisp: 6px at
 * 1280×720, 9px at 1080p.
 */
export const MINIMAP_TILE_ART = 3;
