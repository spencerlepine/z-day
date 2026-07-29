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

export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: '#44cc44',
  [Difficulty.MODERATE]: '#ccaa22',
  [Difficulty.DANGEROUS]: '#cc6622',
  [Difficulty.HOSTILE]: '#cc3333',
  [Difficulty.NIGHTMARE]: '#aa11aa',
  [Difficulty.HELL]: '#ff0000',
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
