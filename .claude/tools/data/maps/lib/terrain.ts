import type { Grid } from './types.ts';
import { TERRAIN } from './config/terrain.ts';
import { getLayer, addTileset } from './world.ts';
import { groundCenterGid } from './tiles.ts';

// Step 1 — flat ground terrain. Fills the world's `ground-base` with the material's center tile.
function paintTerrain(grid: Grid): void {
  getLayer(grid, 'ground-base')!.data.fill(groundCenterGid(TERRAIN.material));
  addTileset(grid, TERRAIN.material);
}

export { paintTerrain };
