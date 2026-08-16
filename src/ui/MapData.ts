/**
 * MapData — data-driven world map manifest, loaded from the build-time generated
 * minimap JSON (see scripts/gen-minimap.mjs).
 *
 * Each room carries its own pixel data so the runtime can selectively render only
 * visited rooms — no composite PNG is served to the client.
 */
import { Difficulty } from '../entities/EnemyTypes';
import { resolveAssetPath } from '../utils/assetPath';

export { Difficulty };

/**
 * Pin color per difficulty tier — a single ramp from the palette's safe green through
 * warm ochre to its danger red, deliberately low-saturation so a map full of pins still
 * reads as one tactical display rather than a set of traffic lights. The two worst tiers
 * push past the standard red instead of leaving the family, since red *is* the danger
 * color here.
 */
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: '#8f9c7d',
  [Difficulty.MODERATE]: '#c3bd94',
  [Difficulty.DANGEROUS]: '#b57d61',
  [Difficulty.HOSTILE]: '#a74743',
  [Difficulty.NIGHTMARE]: '#814539',
  [Difficulty.HELL]: '#5d302d',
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
