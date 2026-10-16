import type { Cache } from './cache.ts';
import { AREAS, LAYOUT, PADDING } from './config/areas.ts';
import { BUILDING_SLOTS, CONTENT, DIFFICULTY_OF, ENTRY_OF, FILL } from './config/area-content.ts';
import { seeded } from './random.ts';
import { ROOM_MAPS, ROOM_MAP_BY_ID, entranceOf } from './rooms/load.ts';
import { BIOMES } from './config/biomes/index.ts';
import { assertNoOverlap, createGrid, getLayer, sliceLayers } from './world.ts';
import { layoutIndoor } from './layout.ts';
import { placeAreas } from './areas/place.ts';
import { createGraph, addNode, addLink } from './graph.ts';
import { paintTerrain } from './terrain.ts';
import { paintBiome } from './biome/index.ts';
import { ensureBiomeCoverage } from './biome/voronoi.ts';
import { buildArea } from './area.ts';
import { buildRoom, type RoomLink } from './indoor.ts';
import { OVERWORLD_ID } from './chunks.ts';
import { buildDepth } from './depth/index.ts';
import { buildRoads } from './roads/index.ts';
import { buildProps } from './props/index.ts';
// import { buildTransitions } from './transitions.ts';
import type { Transition } from './transitions.ts';
import { propFiles } from './props/catalog.ts';
import { planSheets } from './areas/stamp.ts';
import { balanceFiles } from './config/balance.ts';
import type { Depth, Door, Rect } from './types.ts';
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
//   rooms    the placed areas + the indoor layout code + the room maps (lib/rooms/load.ts)
//   roads    the depth's key + the roads code + the areas and their links; its output is the grid painted
//            with the roads, and the keep-clear mask
//   props    the roads' key + the props code + the contents of every prop sheet; its output is the grid
//            painted with the trees, bushes, rocks … (keeps off roads and foundations)
//   area     one per area: its slice of the grid + the area/spawn code — a biome edit reruns only
//            the areas whose slice changed
//   room     one per room map: its node + the indoor code + its way back and its links deeper in
function buildWorld(cache: Cache) {
  const STAGES = 8;
  let stageNo = 0;
  const stage = (label: string) => console.log(`[${++stageNo}/${STAGES}] ${label}`);
  // "  area 12/45" rewritten in place on a terminal; a plain log has just the stage line.
  const tick = (what: string, i: number, total: number) => {
    if (process.stdout.isTTY) process.stdout.write(`\r  ${what} ${i}/${total}${i === total ? '\n' : ''}`);
  };
  // 1. bounds: a square round the origin the areas fill ~FILL of, plus seeded padding each side.
  const rng = seeded('world:padding');
  const [n, e, s, w] = [0, 0, 0, 0].map(() => rng.int(PADDING.min, PADDING.max));
  const side = Math.ceil(Math.sqrt(AREAS.reduce((sum, a) => sum + a.width * a.height, 0) / FILL));
  const bounds = { x: -(side >> 1) - w, y: -(side >> 1) - n, width: side + w + e, height: side + n + s };
  ensureBiomeCoverage(bounds, []); // every biome at least once, before any step samples
  // BIOMES is content (content/data/biomes/*.yaml), not code: hashed by value so a YAML edit rebuilds.
  const gridKey = hash(codeHash(import.meta.resolve('./terrain.ts')), codeHash(import.meta.resolve('./biome/index.ts')), bounds, BIOMES);
  stage('terrain + biome');
  const grid = cache.step('grid', gridKey, () => {
    const g = createGrid(bounds);
    paintTerrain(g); // 1. terrain
    g.biomeStats = paintBiome(g); // 2. biome
    return g;
  });
  const depthKey = hash(codeHash(import.meta.resolve('./depth/index.ts')), gridKey, contentHash(artFiles()));
  stage('depth');
  const { depth, grid: deep } = cache.step('depth', depthKey, () => buildDepth(grid)); // 3. depth

  // 4. areas claim clear markers on the finished terrain, then the indoor rooms hang off them.
  const placeKey = hash(codeHash(import.meta.resolve('./areas/place.ts')), depthKey, AREAS, CONTENT);
  stage('placing areas + indoor layout');
  const { areas, links: placedLinks, stats: areaStats } = cache.step('layout', placeKey, () => placeAreas(deep, depth, AREAS, CONTENT));
  assertNoOverlap(areas); // indoor rooms may overlap: their x/y is preview-only
  const roomsKey = hash(codeHash(import.meta.resolve('./layout.ts')), areas, ROOM_MAPS, LAYOUT);
  const { rooms, links } = cache.step('rooms', roomsKey, () => layoutIndoor(areas, placedLinks, ROOM_MAPS, LAYOUT));
  const graph = createGraph();
  [...areas, ...rooms].forEach((node) => addNode(graph, node));
  links.forEach((l) => addLink(graph, l.from, l.to));

  const areaLinks = placedLinks.map((l): [string, string] => [l.from, l.to]);
  const roadsKey = hash(codeHash(import.meta.resolve('./roads/index.ts')), depthKey, areas, areaLinks);
  stage('roads');
  const { roads, grid: painted } = cache.step('roads', roadsKey, () => buildRoads(deep, depth, areas, areaLinks)); // 5. roads

  const propsKey = hash(codeHash(import.meta.resolve('./props/index.ts')), roadsKey, contentHash(propFiles()));
  stage('props');
  const { props, grid: planted } = cache.step('props', propsKey, () => buildProps(painted, depth, roads, areas, placedLinks)); // 6. props

  // 6b. transitions: disabled, no `area_exit` zones are laid.
  // const exitsKey = hash(codeHash(import.meta.resolve('./transitions.ts')), propsKey, areas, placedLinks);
  // const exits = cache.step('transitions', exitsKey, () => buildTransitions(areas, placedLinks, roads, depth, planted)); // 6b. transitions
  const exits: Record<string, Transition[]> = {};

  stage('building area maps');
  const areaMaps = areas.map((area, i) => {
    tick('area', i + 1, areas.length);
    const layers = sliceLayers(planted, area);
    const flat = sliceLevels(depth, area);
    const keep = sliceMask(planted, roads.reserved, area);
    const transitions = exits[area.id] ?? [];
    for (const t of transitions) {
      for (let y = t.y; y < t.y + t.height; y++) keep.fill(1, y * area.width + t.x, y * area.width + t.x + t.width);
      // The landing tile and its ring stay clear too, so nothing is stamped where arriving players stand.
      if (t.arrival) {
        for (let y = Math.max(0, t.arrival.y - 1); y <= Math.min(area.height - 1, t.arrival.y + 1); y++) {
          keep.fill(1, y * area.width + Math.max(0, t.arrival.x - 1), y * area.width + Math.min(area.width - 1, t.arrival.x + 1) + 1);
        }
      }
    }
    // Ledge levels and stairs (the stairs are the ground-decor before props added walk-through ones), for the area's own paths.
    const terrain = { level: sliceMask(depth, depth.level, area), floor: sliceMask(depth, depth.floor, area), stair: sliceMask(painted, getLayer(painted, 'ground-decor')!.data, area) };
    const content = { content: CONTENT[area.id], entry: ENTRY_OF[area.id], slots: BUILDING_SLOTS[area.id], difficulty: DIFFICULTY_OF[area.id] };
    const sheets = contentHash([...planSheets(content.entry, content.slots ?? []), ...balanceFiles()]);
    // The area's entry is content (content/data/world/areas/*.yaml), not code: hashed by value so a YAML edit rebuilds.
    const entrance = entranceOf(area.id);
    const key = hash(codeHash(import.meta.resolve('./area.ts')), area, content, planted.tilesets, layers, flat, keep, terrain, transitions, sheets, entrance ?? null);
    return cache.step('area', key, () => buildArea(area, layers, planted.tilesets, flat, keep, terrain, transitions, entrance)); // 7. areas
  });
  // Each indoor map's way back (lib/rooms/links.ts `back`) leads to the map it is entered from. A map entered
  // through a stamped building door goes back to OVERWORLD_ID: the game never loads an area by its id, as
  // every area is pasted into the one streamed overworld map (lib/chunks.ts), and it lands the player by the
  // overworld's door into the map. Each map entered from this one (and each join from it) is a link deeper
  // in (`link`). The other ways in off the overworld are placed in phase 8 of the indoor v2 plan.
  const entered = new Set(areaMaps.flatMap((m) => (m.interactables as Door[]).filter((d) => d.type === 'door').map((d) => d.destination)));
  const deeper = new Map<string, RoomLink[]>();
  const addDeeper = (from: string, link: RoomLink) => deeper.set(from, [...(deeper.get(from) ?? []), link]);
  for (const map of ROOM_MAPS) {
    if (map.parent) addDeeper(map.parent, { type: map.link.link, to: map.id });
    for (const join of map.joins) if (join.from) addDeeper(join.from, { type: join.link.link, to: map.id });
  }
  stage('building indoor rooms');
  const roomMaps = rooms.map((room, i) => {
    tick('room', i + 1, rooms.length);
    const map = ROOM_MAP_BY_ID.get(room.id)!;
    const from = map.parent ?? (entered.has(map.id) ? OVERWORLD_ID : null);
    const back: RoomLink | null = from ? { type: map.link.back, to: from } : null;
    const links = deeper.get(room.id) ?? [];
    return cache.step('room', hash(codeHash(import.meta.resolve('./indoor.ts')), room, map, back, links), () => buildRoom(room, map, back, links)); // 8. indoor
  });
  return { grid: planted, depth, roads, props, areas, areaStats, areaMaps, roomMaps, graph };
}

// `mask` (per grid tile) cut down to `rect`, row by row.
function sliceMask(grid: Rect, mask: number[], rect: Rect): number[] {
  const out: number[] = [];
  for (let y = rect.y - grid.y; y < rect.y - grid.y + rect.height; y++) {
    const start = y * grid.width + rect.x - grid.x;
    out.push(...mask.slice(start, start + rect.width));
  }
  return out;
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
