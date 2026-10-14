// Step 5 — biome props: trees, bushes, rocks, logs and ground cover scattered over each biome's land,
// blending across biome borders (place.ts), tables in content/data/biomes/*.yaml. Stamped into `objects`
// (blocking) and `ground-decor` (walk-through); keeps off roads, ledges, stairs and water.
import { materialsOf, buildWalk } from '../roads/walk.ts';
import { getLayer, addTileset } from '../world.ts';
import { placeProps } from './place.ts';
import { buildForest } from '../forest/index.ts';
import { FEATURES } from '../config/features.ts';
import type { Depth, Grid, Link, Node, Roads } from '../types.ts';

function buildProps(source: Grid, depth: Depth, roads: Roads, areas: Node[], links: Link[]): { props: { stats: Record<string, unknown>; forest: { density: number[]; stats: Record<string, unknown> } }; grid: Grid } {
  const grid = structuredClone(source);
  // Keep every building foundation clear (lib/areas/place.ts): props there would be under a building.
  const reserved = [...roads.reserved];
  for (const area of areas) {
    for (const f of area.foundations ?? []) {
      for (let y = f.y - grid.y; y < f.y - grid.y + f.height; y++) reserved.fill(1, y * grid.width + f.x - grid.x, y * grid.width + f.x - grid.x + f.width);
    }
  }
  const objects = getLayer(grid, 'objects')!.data;
  const decor = getLayer(grid, 'ground-decor')!.data;
  const materials = materialsOf(grid);
  const walk = buildWalk(grid, depth, materials);
  // Forests first (lib/forest/), so the scatter below fills round them.
  const forest = buildForest({ grid, walk, materials, objects, decor, reserved, routes: roads.routes.map((r) => r.path), areas, links });
  const placed = FEATURES.props ? [...forest.placed, ...placeProps({ grid, walk, materials, objects: [...objects], decor: [...decor], reserved, taken: forest.taken, blocked: forest.blocked })] : [];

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
  return { props: { stats: { total: placed.length, crossed, farthestCross: +farthestCross.toFixed(2), byBiome, bySheet }, forest: { density: Array.from(forest.density), stats: forest.stats } }, grid };
}

export { buildProps };
