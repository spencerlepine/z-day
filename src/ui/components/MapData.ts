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
}

export interface MinimapManifest {
  imageWidth: number;
  imageHeight: number;
  tilesPerPixel: number;
  worldOrigin: { x: number; y: number };
  rooms: MinimapRoom[];
}

let cachedManifest: MinimapManifest | null = null;

export async function loadMinimapManifest(): Promise<MinimapManifest> {
  if (cachedManifest) return cachedManifest;
  const response = await fetch(resolveAssetPath('/maps/world-minimap.json'));
  cachedManifest = await response.json();
  return cachedManifest!;
}
