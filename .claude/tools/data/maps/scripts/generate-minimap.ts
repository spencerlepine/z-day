// Writes the minimap manifest the game loads (`world-minimap.json`, next to the maps) and a scaled
// PNG of the world image for eyeballing (preview/renders, not shipped).
//
// Areas and rooms are read from the written map files; the world grid under them (terrain + biome,
// gaps between areas included) is not in any map file, so it is rebuilt from the same config + seed.
import fs from 'fs';
import path from 'path';

import { buildWorld } from '../lib/build.ts';
import { createCache } from '../lib/cache.ts';
import { MAPS_DIR, GRAPH_FILE, MINIMAP_FILE, MINIMAP_PNG } from '../lib/paths.ts';
import { createTileColors } from '../lib/minimap/colors.ts';
import { buildManifest } from '../lib/minimap/manifest.ts';
import { renderWorldPng } from '../lib/minimap/png.ts';

const TILES_PER_PIXEL = 1; // tiles merged into one minimap pixel
const PNG_SCALE = 2; // debug PNG upscale

const maps = fs
  .readdirSync(MAPS_DIR)
  .filter((f) => f.endsWith('.json') && f !== GRAPH_FILE && f !== MINIMAP_FILE)
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, f), 'utf-8')));

const started = Date.now();
const cache = createCache();
const { grid } = buildWorld(cache);
const manifest = buildManifest(
  { grid, areaMaps: maps.filter((m) => !m.indoor), roomMaps: maps.filter((m) => m.indoor) },
  createTileColors(),
  TILES_PER_PIXEL,
  cache,
);
cache.prune();

fs.writeFileSync(path.join(MAPS_DIR, MINIMAP_FILE), JSON.stringify(manifest));
fs.mkdirSync(path.dirname(MINIMAP_PNG), { recursive: true });
fs.writeFileSync(MINIMAP_PNG, renderWorldPng(manifest, PNG_SCALE));

console.log(`wrote ${MINIMAP_FILE}  ${manifest.imageWidth}x${manifest.imageHeight}px, worldId ${manifest.worldId}`);
console.log(`  ${manifest.rooms.length} areas, ${manifest.interiors.length} interiors, ${manifest.terrain.palette.length} terrain colours`);
console.log(`wrote ${path.relative(process.cwd(), MINIMAP_PNG)} (debug only)`);
console.log(['cache:', ...cache.report()].join('\n'));
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
