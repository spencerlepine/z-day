/**
 * MinimapViewport — the minimap HUD's viewport size, shared because the full-screen map's fog of
 * war measures its reveal radius by it (`DISCOVERY_RADIUS_TILES` in `MapDiscovery.ts`). Here
 * rather than in `MinimapHUD.ts` because a surface may not import another surface.
 */

/**
 * How many tiles the viewport spans vertically, edge to edge. With `MINIMAP_TILE_PX` this fixes
 * the height; the width is set separately, so widening the panel shows more tiles east–west
 * rather than zooming.
 */
export const MINIMAP_VIEWPORT_TILES = 20;

/** On-screen size of one tile, in CSS px. An integer, so the pixelated scale-up stays crisp. */
export const MINIMAP_TILE_PX = 6;

/** On-screen width of the panel — wider than tall, so it reads as a landscape strip. */
export const MINIMAP_WIDTH_PX = 180;
