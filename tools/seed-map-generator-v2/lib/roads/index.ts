// Step 4 — roads: natural paths, footpaths, tracks, paved roads and highways over the finished terrain
// (biome + depth), obeying it (./walk.ts). Tunables in lib/config/roads.ts.
//   1. walk      where a road may go: one level at a time, levels joined by stairs (walk.ts)
//   2. network   the routes, biome cell to biome cell and area to area (network.ts, areas.ts)
//   3. paint     the drawn routes into the ground layers (paint.ts)
//   4. reserve   the keep-clear mask round every route, drawn or not (reserve.ts)
import { materialsOf, buildWalk } from './walk.ts';
import { buildNetwork } from './network.ts';
import { paintRoads } from './paint.ts';
import { reserve } from './reserve.ts';
import type { Depth, Grid, Node, Roads } from '../types.ts';

// `areas`: the overworld areas; `links`: the overworld links between them, each to get a route.
function buildRoads(source: Grid, depth: Depth, areas: Node[], links: [string, string][]): { roads: Roads; grid: Grid } {
  const grid = structuredClone(source);
  const materials = materialsOf(grid);
  const walk = buildWalk(grid, depth, materials);
  const local = areas.map((a) => ({ id: a.id, x: a.x - grid.x, y: a.y - grid.y, width: a.width, height: a.height }));
  const { cells, links: cellLinks, routes, dropped, areas: areaStats } = buildNetwork(grid, walk, local, links);
  const { tiles, bridges, painted } = paintRoads(grid, walk, materials, routes);
  const reserved = reserve(walk, routes, painted);
  const pct = (n: number) => +((n / (grid.width * grid.height)) * 100).toFixed(2);
  const byTier = routes.reduce<Record<number, number>>((acc, r) => ({ ...acc, [r.tier]: (acc[r.tier] ?? 0) + 1 }), {});
  const roads: Roads = {
    x: grid.x,
    y: grid.y,
    width: grid.width,
    height: grid.height,
    cells: cells.map((c) => ({ key: c.key, biome: c.biome, x: Math.round(c.x), y: Math.round(c.y) })),
    links: cellLinks,
    routes: routes.map(({ tier, kind, from, to, path, span, material }) => ({ tier, kind, from, to, path, span, material })),
    reserved: Array.from(reserved),
    stats: {
      cells: cells.length,
      links: cellLinks.length,
      routes: routes.length,
      byTier,
      dropped,
      tiles,
      bridges,
      share: pct(tiles),
      reserved: pct(reserved.reduce((sum, v) => sum + v, 0)),
      areas: areaStats,
    },
  };
  return { roads, grid };
}

// Whether world tile (x, y) must be kept clear of buildings and props (off the grid: no).
function isReserved(roads: Roads, x: number, y: number): boolean {
  const gx = x - roads.x;
  const gy = y - roads.y;
  return gx >= 0 && gy >= 0 && gx < roads.width && gy < roads.height && roads.reserved[gy * roads.width + gx] === 1;
}

export { buildRoads, isReserved };
