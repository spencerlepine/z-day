// Checks the written maps and world graph, independent of how they were generated. Exits non-zero on
// any failure.
import fs from 'fs';
import path from 'path';

import { findOverlaps } from '../lib/world.ts';
import { homeOf } from '../lib/graph.ts';
import { groundMaterialOf } from '../lib/tiles.ts';
import { LIQUIDS } from '../lib/config/biomes/index.ts';

import { MAPS_DIR, GRAPH_FILE, MINIMAP_FILE } from '../lib/paths.ts';
import type { GameMap, Link } from '../lib/types.ts';
import type { Manifest, ManifestRoom } from '../lib/minimap/manifest.ts';

const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, f), 'utf-8'));
const maps = fs
  .readdirSync(MAPS_DIR)
  .filter((f) => f.endsWith('.json') && f !== GRAPH_FILE && f !== MINIMAP_FILE)
  .map(readJson) as GameMap[];
const graph = readJson(GRAPH_FILE) as { nodes: { id: string; plane: string }[]; links: Link[] };
const failures = [];

// Only overworld areas share real world tiles. Indoor rooms' x/y is preview-only, so they may overlap.
const overworlds = maps
  .filter((m) => !m.indoor)
  .map((m) => ({ id: m.id, x: m.globalPosistion.x, y: m.globalPosistion.y, width: m.width, height: m.height }));
for (const [a, b] of findOverlaps(overworlds)) failures.push(`overlap: ${a} and ${b}`);

// Every spawn is inside its map and never on (or at the edge of) a liquid.
for (const m of maps) {
  if (!(m.spawnX >= 0 && m.spawnX < m.width && m.spawnY >= 0 && m.spawnY < m.height)) {
    failures.push(`spawn: ${m.id} spawn (${m.spawnX},${m.spawnY}) is outside the map`);
    continue;
  }
  const i = m.spawnY * m.width + m.spawnX;
  const liquid = m.layers.map((l) => groundMaterialOf(l.data[i])).find((mat) => LIQUIDS.includes(mat));
  if (liquid) failures.push(`spawn: ${m.id} spawns on ${liquid} at (${m.spawnX},${m.spawnY})`);
  const stood = m.layers.find((l) => ['objects', 'structures'].includes(l.name) && l.data[i]);
  if (!m.indoor && stood) failures.push(`spawn: ${m.id} spawns on a ${stood.name} tile at (${m.spawnX},${m.spawnY})`);
  // Foundations (building ground, MAP-V2-AREAS-DESIGN.md) sit inside the map and hold no props.
  for (const f of m.foundations ?? []) {
    if (f.x < 0 || f.y < 0 || f.x + f.width > m.width || f.y + f.height > m.height) failures.push(`foundations: ${m.id} has one outside the map`);
    const objLayer = m.layers.find((l) => l.name === 'objects')!;
    for (let y = f.y; y < f.y + f.height; y++) {
      for (let x = f.x; x < f.x + f.width; x++) {
        if (objLayer.data[y * m.width + x]) {
          failures.push(`foundations: ${m.id} has a blocked tile at (${x},${y})`);
          y = f.y + f.height;
          break;
        }
      }
    }
  }
}

// The graph and the map files describe the same maps.
const mapIds = new Set(maps.map((m) => m.id));
const nodeIds = new Set(graph.nodes.map((n) => n.id));
for (const id of mapIds) if (!nodeIds.has(id)) failures.push(`graph: no node for map ${id}`);
for (const id of nodeIds) if (!mapIds.has(id)) failures.push(`graph: node ${id} has no map file`);

const adjacent = new Map([...nodeIds].map((id): [string, Set<string>] => [id, new Set()]));
for (const { from, to } of graph.links) {
  if (!nodeIds.has(from) || !nodeIds.has(to)) {
    failures.push(`graph: link ${from} → ${to} has an unknown end`);
    continue;
  }
  adjacent.get(from)!.add(to);
  adjacent.get(to)!.add(from);
}

// Every link stays local: both ends belong to the same overworld area, or to two linked ones.
const areaLinked = (a: string, b: string) => a === b || adjacent.get(a)?.has(b);
for (const { from, to } of graph.links) {
  if (nodeIds.has(from) && nodeIds.has(to) && !areaLinked(homeOf(from), homeOf(to))) {
    failures.push(`graph: link ${from} → ${to} jumps between unlinked areas ${homeOf(from)} and ${homeOf(to)}`);
  }
}

// Every map can be reached from every other.
const [start] = nodeIds;
const seen = new Set([start]);
for (const id of seen) for (const next of adjacent.get(id) ?? []) seen.add(next);
for (const id of nodeIds) if (!seen.has(id)) failures.push(`graph: ${id} is unreachable from ${start}`);

// The minimap manifest covers exactly these maps and decodes the way the game's MapData.ts reads it.
const minimap = readJson(MINIMAP_FILE) as Manifest;
const sameIds = (entries: ManifestRoom[], list: GameMap[]) =>
  JSON.stringify(entries.map((e) => e.mapId).sort()) === JSON.stringify(list.map((m) => m.id).sort());
if (!sameIds(minimap.rooms, maps.filter((m) => !m.indoor))) failures.push('minimap: rooms ≠ overworld maps');
if (!sameIds(minimap.interiors, maps.filter((m) => m.indoor))) failures.push('minimap: interiors ≠ indoor maps');
const { rect, palette, runs } = minimap.terrain;
let terrainPixels = 0;
for (let i = 0; i < runs.length; i += 2) {
  if (!palette[runs[i]] || !(runs[i + 1] > 0)) failures.push(`minimap: bad terrain run at ${i}`);
  terrainPixels += runs[i + 1];
}
if (terrainPixels !== rect.w * rect.h) failures.push(`minimap: terrain has ${terrainPixels} pixels, rect needs ${rect.w * rect.h}`);
for (const room of [...minimap.rooms, ...minimap.interiors]) {
  let count = 0;
  for (let s = 0; s < room.pixels.length; count++) s += room.pixels[s] === '.' ? 1 : 6;
  if (count !== room.rect.w * room.rect.h) failures.push(`minimap: ${room.mapId} has ${count} pixels for its ${room.rect.w}x${room.rect.h} rect`);
}
for (const { mapId, rect: r } of minimap.rooms) {
  if (r.x < 0 || r.y < 0 || r.x + r.w > minimap.imageWidth || r.y + r.h > minimap.imageHeight) {
    failures.push(`minimap: ${mapId} lies outside the world image`);
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`verified ${maps.length} maps, ${graph.links.length} links, minimap: no overlaps, spawns on land, all links local, all reachable`);
