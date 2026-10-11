import type { Cache } from './cache.ts';
import { AREAS, LAYOUT, PADDING } from './config/areas.ts';
import { CONTENT, FILL } from './config/area-content.ts';
import { seeded } from './random.ts';
import { ROOMS } from './config/indoors.ts';
import { assertNoOverlap, createGrid, sliceLayers } from './world.ts';
import { layoutIndoor } from './layout.ts';
import { placeAreas } from './areas/place.ts';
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
// grid, every map in the game's JSON contract, and the graph. TERRAIN FIRST (MAP-V2-AREAS-DESIGN.md):
// the world square is sized from the areas' demand, the terrain is generated over it, and only then are
// the areas placed — each claiming clear markers (open same-level squares) as its building foundations.
// Each step is cached on its code and inputs (lib/cache.ts):
//   grid     world bounds + terrain/biome code
//   depth    the grid's key + the depth code + the contents of every ledge / water / void sheet and keys
//            file it reads; its output is the grid painted with the depth
//   layout   the depth's key + the placement code + the area/content config: the placed areas, their
//            foundations and the MST links between them
//   rooms    the placed areas + the indoor layout code + the room config
//   roads    the depth's key + the roads code + the areas and their links; its output is the grid painted
//            with the roads, and the keep-clear mask
//   props    the roads' key + the props code + the contents of every prop sheet; its output is the grid
//            painted with the trees, bushes, rocks … (keeps off roads and foundations)
//   area     one per area: its slice of the grid + the area/spawn code — a biome edit reruns only
//            the areas whose slice changed
//   room     one per room: its config + the indoor code
function buildWorld(cache: Cache) {
  // 1. bounds: a square round the origin the areas fill ~FILL of, plus seeded padding each side.
  const rng = seeded('world:padding');
  const [n, e, s, w] = [0, 0, 0, 0].map(() => rng.int(PADDING.min, PADDING.max));
  const side = Math.ceil(Math.sqrt(AREAS.reduce((sum, a) => sum + a.width * a.height, 0) / FILL));
  const bounds = { x: -(side >> 1) - w, y: -(side >> 1) - n, width: side + w + e, height: side + n + s };
  ensureBiomeCoverage(bounds, []); // every biome at least once, before any step samples
  const gridKey = hash(codeHash(import.meta.resolve('./terrain.ts')), codeHash(import.meta.resolve('./biome/index.ts')), bounds);
  const grid = cache.step('grid', gridKey, () => {
    const g = createGrid(bounds);
    paintTerrain(g); // 1. terrain
    g.biomeStats = paintBiome(g); // 2. biome
    return g;
  });
  const depthKey = hash(codeHash(import.meta.resolve('./depth/index.ts')), gridKey, contentHash(artFiles()));
  const { depth, grid: deep } = cache.step('depth', depthKey, () => buildDepth(grid)); // 3. depth

  // 4. areas claim clear markers on the finished terrain, then the indoor rooms hang off them.
  const placeKey = hash(codeHash(import.meta.resolve('./areas/place.ts')), depthKey, AREAS, CONTENT);
  const { areas, links: placedLinks, stats: areaStats } = cache.step('layout', placeKey, () => placeAreas(deep, depth, AREAS, CONTENT));
  assertNoOverlap(areas); // indoor rooms may overlap: their x/y is preview-only
  const roomsKey = hash(codeHash(import.meta.resolve('./layout.ts')), areas, ROOMS, LAYOUT);
  const { rooms, links } = cache.step('rooms', roomsKey, () => layoutIndoor(areas, placedLinks, ROOMS, LAYOUT));
  const graph = createGraph();
  [...areas, ...rooms].forEach((node) => addNode(graph, node));
  links.forEach((l) => addLink(graph, l.from, l.to));

  const areaLinks = placedLinks.map((l): [string, string] => [l.from, l.to]);
  const roadsKey = hash(codeHash(import.meta.resolve('./roads/index.ts')), depthKey, areas, areaLinks);
  const { roads, grid: painted } = cache.step('roads', roadsKey, () => buildRoads(deep, depth, areas, areaLinks)); // 5. roads

  const propsKey = hash(codeHash(import.meta.resolve('./props/index.ts')), roadsKey, contentHash(propFiles()));
  const { props, grid: planted } = cache.step('props', propsKey, () => buildProps(painted, depth, roads, areas)); // 6. props

  const areaMaps = areas.map((area) => {
    const layers = sliceLayers(planted, area);
    const flat = sliceLevels(depth, area);
    const key = hash(codeHash(import.meta.resolve('./area.ts')), codeHash(import.meta.resolve('./spawn.ts')), area, planted.tilesets, layers, flat);
    return cache.step('area', key, () => buildArea(area, spawnFor(area, layers, flat), layers, planted.tilesets)); // 7. areas
  });
  const roomMaps = rooms.map((room) => cache.step('room', hash(codeHash(import.meta.resolve('./indoor.ts')), room), () => buildRoom(room))); // 8. indoor
  return { grid: planted, depth, roads, props, areas, areaStats, areaMaps, roomMaps, graph };
}

// 1 where an area's tile is on land (any level — plateau tops and valley floors are playable; areas
// may sit on ledges), 0 in a pond or void, row by row.
function sliceLevels(depth: Depth, rect: Rect): number[] {
  const out: number[] = [];
  for (let y = rect.y - depth.y; y < rect.y - depth.y + rect.height; y++) {
    for (let x = rect.x - depth.x; x < rect.x - depth.x + rect.width; x++) out.push(depth.floor[y * depth.width + x] ? 0 : 1);
  }
  return out;
}

export { buildWorld };
