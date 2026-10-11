import type { Cache } from './cache.ts';
import { AREAS, LAYOUT, PADDING } from './config/areas.ts';
import { seeded } from './random.ts';
import { ROOMS } from './config/indoors.ts';
import { worldBounds, assertNoOverlap, createGrid, sliceLayers } from './world.ts';
import { layoutWorld } from './layout.ts';
import { createGraph, addNode, addLink } from './graph.ts';
import { paintTerrain } from './terrain.ts';
import { paintBiome } from './biome/index.ts';
import { ensureBiomeCoverage } from './biome/voronoi.ts';
import { buildArea } from './area.ts';
import { buildRoom } from './indoor.ts';
import { buildDepth } from './depth/index.ts';
import { buildRoads } from './roads/index.ts';
import { buildProps } from './props/index.ts';
import { propFiles } from './props/catalog.ts';
import { spawnFor } from './spawn.ts';
import type { Depth, Rect } from './types.ts';
import { hash, codeHash, contentHash } from './cache.ts';
import { artFiles } from './depth/art.ts';

// The whole pipeline, no file IO except the cache: same config + seed, same world. Returns the world
// grid (terrain + biome, under every area and the gaps between), every map in the game's JSON
// contract, and the graph. Each step is cached on its code and inputs (lib/cache.ts):
//   layout   config + layout code
//   grid     world bounds + terrain/biome code
//   depth    the grid's key + the depth code + the contents of every ledge / water / void sheet and keys
//            file it reads; its output is the grid painted with the depth
//   roads    the depth's key + the roads code + the areas and their links; its output is the grid painted
//            with the roads, and the keep-clear mask
//   props    the roads' key + the props code + the contents of every prop sheet; its output is the grid
//            painted with the trees, bushes, rocks … (and the roads' keep-clear mask respected)
//   area     one per area: its slice of the grid + the area/spawn code — a biome edit reruns only
//            the areas whose slice changed
//   room     one per room: its config + the indoor code
function buildWorld(cache: Cache) {
  const layout = cache.step('layout', hash(codeHash(import.meta.resolve('./layout.ts')), AREAS, ROOMS, LAYOUT), () => {
    const { areas, rooms, graph } = layoutWorld(AREAS, ROOMS, LAYOUT);
    return { areas, rooms, links: graph.links };
  });
  const { areas, rooms } = layout;
  assertNoOverlap(areas); // indoor rooms may overlap: their x/y is preview-only
  const graph = createGraph();
  [...areas, ...rooms].forEach((n) => addNode(graph, n));
  layout.links.forEach((l) => addLink(graph, l.from, l.to));

  const rng = seeded('world:padding');
  const [n, e, s, w] = [0, 0, 0, 0].map(() => rng.int(PADDING.min, PADDING.max));
  const bounds = worldBounds(areas, { n, e, s, w });
  ensureBiomeCoverage(bounds, areas); // every biome at least once, before any step samples
  const gridKey = hash(codeHash(import.meta.resolve('./terrain.ts')), codeHash(import.meta.resolve('./biome/index.ts')), bounds, areas);
  const grid = cache.step('grid', gridKey, () => {
    const g = createGrid(bounds);
    paintTerrain(g); // 1. terrain
    g.biomeStats = paintBiome(g); // 2. biome
    return g;
  });
  const depthKey = hash(codeHash(import.meta.resolve('./depth/index.ts')), gridKey, contentHash(artFiles()));
  const { depth, grid: deep } = cache.step('depth', depthKey, () => buildDepth(grid)); // 3. depth
  const ids = new Set(areas.map((a) => a.id));
  const areaLinks = layout.links.filter((l) => ids.has(l.from) && ids.has(l.to)).map((l): [string, string] => [l.from, l.to]);
  const roadsKey = hash(codeHash(import.meta.resolve('./roads/index.ts')), depthKey, areas, areaLinks);
  const { roads, grid: painted } = cache.step('roads', roadsKey, () => buildRoads(deep, depth, areas, areaLinks)); // 4. roads

  const propsKey = hash(codeHash(import.meta.resolve('./props/index.ts')), roadsKey, contentHash(propFiles()));
  const { props, grid: planted } = cache.step('props', propsKey, () => buildProps(painted, depth, roads)); // 5. props

  const areaMaps = areas.map((area) => {
    const layers = sliceLayers(planted, area);
    const flat = sliceLevels(depth, area);
    const key = hash(codeHash(import.meta.resolve('./area.ts')), codeHash(import.meta.resolve('./spawn.ts')), area, planted.tilesets, layers, flat);
    return cache.step('area', key, () => buildArea(area, spawnFor(area, layers, flat), layers, planted.tilesets)); // 6. areas
  });
  const roomMaps = rooms.map((room) => cache.step('room', hash(codeHash(import.meta.resolve('./indoor.ts')), room), () => buildRoom(room))); // 7. indoor
  return { grid: planted, depth, roads, props, areaMaps, roomMaps, graph };
}

// 1 where an area's tile is on level ground (not raised, sunk or in a pond), else 0, row by row.
function sliceLevels(depth: Depth, rect: Rect): number[] {
  const out: number[] = [];
  for (let y = rect.y - depth.y; y < rect.y - depth.y + rect.height; y++) {
    for (let x = rect.x - depth.x; x < rect.x - depth.x + rect.width; x++) out.push(depth.level[y * depth.width + x] === 0 && !depth.floor[y * depth.width + x] ? 1 : 0);
  }
  return out;
}

export { buildWorld };
