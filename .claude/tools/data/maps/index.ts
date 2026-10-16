import fs from 'fs';
import path from 'path';

import { buildWorld } from './lib/build.ts';
import { createCache } from './lib/cache.ts';
import { MAPS_DIR, AREAS_DIR, OVERWORLD_DIR, GRAPH_FILE, MINIMAP_FILE } from './lib/paths.ts';
import { buildOverworld, writeOverworld } from './lib/chunks.ts';
import { isGroundSheet } from './lib/tiles.ts';
import { BIOMES } from './lib/config/biomes/index.ts';
import { sheetInfo } from './lib/depth/art.ts';

const PREVIEW_WORLD = path.join(import.meta.dirname, 'preview/world.json');

const started = Date.now();
console.log('generating world...');
const cache = createCache();
const { grid, depth, roads, props, areas, areaStats, areaMaps, roomMaps, graph } = buildWorld(cache);
cache.prune();

console.log('writing maps...');
// Clear old maps (the minimap is its own script's output, left alone).
for (const dir of [MAPS_DIR, AREAS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== MINIMAP_FILE)) fs.rmSync(path.join(dir, f));
}
// The areas stay whole for the tools that read them; the game gets the world as streamable chunks instead.
for (const [dir, list] of [[AREAS_DIR, areaMaps], [MAPS_DIR, roomMaps]] as const) {
  for (const map of list) {
    fs.writeFileSync(path.join(dir, `${map.id}.json`), JSON.stringify(map) + '\n');
    console.log(`wrote ${map.id}.json  ${map.width}x${map.height} at (${map.globalPosistion.x},${map.globalPosistion.y})`);
  }
}
const overworld = buildOverworld(grid, areaMaps);
writeOverworld(OVERWORLD_DIR, overworld);
console.log(`overworld: ${overworld.chunks.length} chunks of ${overworld.manifest.chunkSize}, spawn (${overworld.manifest.spawnX},${overworld.manifest.spawnY}) = world (${overworld.manifest.spawnX + grid.x},${overworld.manifest.spawnY + grid.y})`);

// The world graph: every map and how they connect (paths, doors, hatches, exits). Read by
// verify-maps.ts, the minimap and the preview; door interactables on the maps will be built from it.
const graphOut = {
  nodes: [...graph.nodes.values()].map((n) => ({ id: n.id, plane: n.plane, ...(n.storey !== undefined ? { storey: n.storey } : {}) })),
  links: graph.links,
};
fs.writeFileSync(path.join(MAPS_DIR, GRAPH_FILE), JSON.stringify(graphOut, null, 2) + '\n');

// Preview only: the world grid (terrain + biome + depth + roads), its depth topology, the road routes,
// and the object sheets it uses (the preview can't glob them the way the game does), for preview/index.html.
// The area maps add sheets the grid lacks (stamped buildings, lib/areas/stamp.ts).
const objectSheets = [...new Set([...grid.tilesets, ...areaMaps.flatMap((m) => m.tilesets)])].filter((t) => !isGroundSheet(t)).map(sheetInfo);
fs.writeFileSync(PREVIEW_WORLD, JSON.stringify({ terrain: grid, depth, roads, objectSheets, areas }));
console.log(`world: ${grid.width}x${grid.height} from (${grid.x},${grid.y}), ${roomMaps.length} indoor rooms`);
const { biomes, river, dropped } = grid.biomeStats!;
const absent = BIOMES.map((b) => b.id).filter((id) => !(id in biomes));
if (absent.length) throw new Error(`biomes missing from the world (coverage failed): ${absent.join(', ')}`);
console.log(`biomes: ${Object.entries(biomes).map(([id, pct]) => `${id} ${pct}%`).join(', ')}; rivers ${river}%${dropped ? ` (${dropped} tiles lost a 3rd ground layer)` : ''}`);
console.log(`depth: ${JSON.stringify(depth.stats)}`);
console.log(`roads: ${JSON.stringify(roads.stats)}`);
console.log(`props: ${JSON.stringify(props.stats)}`);
console.log(`forest: ${JSON.stringify(props.forest.stats)}`);
console.log(`areas: ${JSON.stringify(areaStats)}`);
console.log(`stamped: ${areaMaps.reduce((n, m) => n + Number(m.stats?.buildings ?? 0), 0)} buildings, biome props ${JSON.stringify(props.stats.total)}`);
console.log(['cache:', ...cache.report()].join('\n'));
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
