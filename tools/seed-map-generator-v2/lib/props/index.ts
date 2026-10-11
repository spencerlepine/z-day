// Step 5 — biome props: trees, bushes, rocks, logs and ground cover scattered over each biome's land,
// blending across biome borders (place.ts), tables in lib/config/biomes/<id>.ts. Stamped into `objects`
// (blocking) and `ground-decor` (walk-through); keeps off roads, ledges, stairs and water.
import { materialsOf, buildWalk } from '../roads/walk.ts';
import { getLayer, addTileset } from '../world.ts';
import { placeProps } from './place.ts';
import type { Depth, Grid, Roads } from '../types.ts';

function buildProps(source: Grid, depth: Depth, roads: Roads): { props: { stats: Record<string, unknown> }; grid: Grid } {
  const grid = structuredClone(source);
  const objects = getLayer(grid, 'objects')!.data;
  const decor = getLayer(grid, 'ground-decor')!.data;
  const materials = materialsOf(grid);
  const walk = buildWalk(grid, depth, materials);
  const placed = placeProps({ grid, walk, materials, objects: [...objects], decor: [...decor], reserved: roads.reserved });

  const byBiome: Record<string, number> = {};
  const bySheet: Record<string, number> = {};
  let crossed = 0;
  let farthestCross = 0;
  for (const { obj, x, y, biome, crossed: c, borderDist } of placed) {
    const layer = obj.blocking ? objects : decor;
    for (const { dx, dy, gid } of obj.cells) layer[(y + dy) * grid.width + x + dx] = gid;
    addTileset(grid, obj.sheet);
    byBiome[biome] = (byBiome[biome] ?? 0) + 1;
    bySheet[obj.sheet] = (bySheet[obj.sheet] ?? 0) + 1;
    if (c) {
      crossed++;
      farthestCross = Math.max(farthestCross, borderDist);
    }
  }
  return { props: { stats: { total: placed.length, crossed, farthestCross: +farthestCross.toFixed(2), byBiome, bySheet } }, grid };
}

export { buildProps };
