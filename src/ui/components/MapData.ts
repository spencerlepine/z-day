/**
 * MapData — data-driven world map manifest, loaded from the build-time generated
 * minimap JSON (see tools/map-generation/gen-minimap.mjs).
 *
 * Each room carries its own pixel data so the runtime can selectively render only
 * visited rooms — no composite PNG is served to the client.
 */
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { resolveAssetPath } from '../../utils/assetPath';
import { UI_THEME } from '../styles/SharedStyles';

export { Difficulty };

/**
 * Pin color per difficulty tier — a single ramp from the palette's safe green through
 * warm ochre to its danger red, deliberately low-saturation so a map full of pins still
 * reads as one tactical display rather than a set of traffic lights. The two worst tiers
 * push past the standard red instead of leaving the family, since red *is* the danger
 * color here. Every step is a `UI_THEME` token (these are JS-side canvas/inline-style
 * values, so the token object — not `var(--ui-*)` — is the right source).
 */
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: UI_THEME.green,
  [Difficulty.MODERATE]: UI_THEME.textAccent,
  [Difficulty.DANGEROUS]: UI_THEME.dangerText,
  [Difficulty.HOSTILE]: UI_THEME.rift,
  [Difficulty.NIGHTMARE]: UI_THEME.red,
  [Difficulty.HELL]: UI_THEME.redDark,
};

export interface MinimapRoom {
  mapId: string;
  name: string;
  difficulty: string;
  pinX: number;
  pinY: number;
  rect: { x: number; y: number; w: number; h: number };
  pixels: string;
  /**
   * Solid building footprint as horizontal runs `[x, y, w]`, in this room's own pixels (not the
   * world image's). Generated from the `structures` layer; the minimap HUD greys these out.
   */
  blocked: [number, number, number][];
}

/** An indoor room's entry: a `MinimapRoom` that also knows where in the world it is entered. */
export interface MinimapInterior extends MinimapRoom {
  /**
   * The overworld door this room's building is entered by, in WORLD-image pixels (the door tile's
   * centre). Nested rooms share their building's. Derived offline from the map-id tree — see
   * `overworldEntrance` in gen-minimap.mjs — so it needs no runtime tracking and survives a reload.
   */
  entrance: { x: number; y: number };
}

export interface MinimapManifest {
  imageWidth: number;
  imageHeight: number;
  tilesPerPixel: number;
  worldOrigin: { x: number; y: number };
  /** The outdoor chunks, laid out on the world image by `rect`. */
  rooms: MinimapRoom[];
  /**
   * The indoor rooms — same shape, but not part of the world image: each `rect` is at 0,0.
   * Kept out of `rooms` so nothing compositing the world can paint an interior over a chunk.
   */
  interiors: MinimapInterior[];
}

let cachedManifest: MinimapManifest | null = null;

export async function loadMinimapManifest(): Promise<MinimapManifest> {
  if (cachedManifest) return cachedManifest;
  const response = await fetch(resolveAssetPath('/maps/world-minimap.json'));
  cachedManifest = await response.json();
  return cachedManifest!;
}

/** The entry for `mapId`, whether it is an outdoor chunk or an indoor room. */
export function findMinimapRoom(manifest: MinimapManifest, mapId: string): MinimapRoom | null {
  return manifest.rooms.find((r) => r.mapId === mapId)
    ?? manifest.interiors.find((r) => r.mapId === mapId)
    ?? null;
}

/**
 * Decodes a room's hex pixels into `ctx` at the given offset — `.` is a transparent pixel,
 * anything else six hex chars `RRGGBB`. The one decoder: the full-screen map and the minimap HUD
 * both draw through it.
 */
export function decodeRoomPixels(room: MinimapRoom, ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number) {
  const { rect, pixels } = room;
  const imgData = ctx.createImageData(rect.w, rect.h);
  let pixelIdx = 0;
  let strIdx = 0;

  while (strIdx < pixels.length && pixelIdx < rect.w * rect.h) {
    if (pixels[strIdx] === '.') {
      // Transparent pixel
      const base = pixelIdx * 4;
      imgData.data[base] = 0;
      imgData.data[base + 1] = 0;
      imgData.data[base + 2] = 0;
      imgData.data[base + 3] = 0;
      strIdx += 1;
    } else {
      // 6-char hex RRGGBB
      const r = parseInt(pixels.slice(strIdx, strIdx + 2), 16);
      const g = parseInt(pixels.slice(strIdx + 2, strIdx + 4), 16);
      const b = parseInt(pixels.slice(strIdx + 4, strIdx + 6), 16);
      const base = pixelIdx * 4;
      imgData.data[base] = r;
      imgData.data[base + 1] = g;
      imgData.data[base + 2] = b;
      imgData.data[base + 3] = 255;
      strIdx += 6;
    }
    pixelIdx++;
  }

  ctx.putImageData(imgData, offsetX, offsetY);
}
