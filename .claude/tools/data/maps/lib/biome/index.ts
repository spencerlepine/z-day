// Step 2 — biome: the world's natural ground, painted over the whole world grid (areas are cut from it
// afterwards). Every tile is a pure function of (WORLD_SEED, x, y) — biome configs in lib/config/biomes/.
import { sampleBiome } from './voronoi.ts';
import { groundAt } from './recipe.ts';
import { riverAt } from './rivers.ts';
import { RIVERS, LIQUIDS } from '../config/biomes/index.ts';
import { removeSlivers, paintGround, DIRT } from './autotile.ts';
import { getLayer, addTileset } from '../world.ts';
import type { BiomeStats, Grid } from '../types.ts';

const PAD = 3; // tiles sampled past the grid on every side, so edge pieces at the crop line are right

// 1. biome + material per tile, over the grid plus a margin, slivers removed — the window the ground is
// painted from (and the depth step reads).
function materialWindow(grid: Grid) {
  const w = grid.width + 2 * PAD;
  const h = grid.height + 2 * PAD;
  const m: string[] = new Array(w * h);
  const share = new Map<string, number>();
  let riverTiles = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const { biome, borderDist, wx, wy } = sampleBiome(grid.x + x - PAD, grid.y + y - PAD);
      // A river only overrides the ground: the biome (and its banks either side) are unchanged. A sandy
      // bank only lands on land.
      const { river, bank } = riverAt(wx, wy);
      const ground = groundAt(biome, grid.x + x - PAD, grid.y + y - PAD, borderDist) ?? DIRT;
      m[y * w + x] = river ? RIVERS.material : bank && !LIQUIDS.includes(ground) ? RIVERS.banks.material : ground;
      if (x >= PAD && y >= PAD && x < w - PAD && y < h - PAD) {
        share.set(biome.id, (share.get(biome.id) ?? 0) + 1);
        if (river) riverTiles++;
      }
    }
  }
  const win = { w, h, m, pad: PAD };
  removeSlivers(win);
  return { win, share, riverTiles };
}

function paintBiome(grid: Grid): BiomeStats {
  const { win, share, riverTiles } = materialWindow(grid);
  const { m } = win;

  // 2. edges
  const layers = {
    base: getLayer(grid, 'ground-base')!.data,
    underlay: getLayer(grid, 'ground-underlay')!.data,
    overlay: getLayer(grid, 'ground-overlay')!.data,
  };
  const dropped = paintGround(grid, win, layers);
  for (const mat of new Set(m)) addTileset(grid, mat);

  const total = grid.width * grid.height;
  return {
    biomes: Object.fromEntries([...share].sort((a, b) => b[1] - a[1]).map(([id, n]) => [id, +((n / total) * 100).toFixed(1)])),
    river: +((riverTiles / total) * 100).toFixed(1),
    dropped,
  };
}

export { materialWindow, paintBiome, PAD };
