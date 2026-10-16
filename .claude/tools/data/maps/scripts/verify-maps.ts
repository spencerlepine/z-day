// Checks the written maps and world graph, independent of how they were generated. Exits non-zero on
// any failure.
import fs from 'fs';
import path from 'path';

import { findOverlaps } from '../lib/world.ts';
import { homeOf } from '../lib/rooms/load.ts';
import { groundMaterialOf } from '../lib/tiles.ts';
import { LIQUIDS } from '../lib/config/biomes/index.ts';
import { unreachable } from '../lib/reach.ts';

import { MAPS_DIR, GRAPH_FILE, MINIMAP_FILE, OVERWORLD_DIR, readMaps } from '../lib/paths.ts';
import type { AreaExit, GameMap, Link } from '../lib/types.ts';
import { decodeRle, sheetOf } from '../lib/chunks.ts';
import type { Manifest as OverworldManifest, Chunk } from '../lib/chunks.ts';
import type { Manifest, ManifestRoom } from '../lib/minimap/manifest.ts';

const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, f), 'utf-8'));
const maps = readMaps<GameMap>();
const graph = readJson(GRAPH_FILE) as { nodes: { id: string; plane: string }[]; links: Link[] };
const failures = [];

// Only overworld areas share real world tiles. Indoor rooms' x/y is preview-only, so they may overlap.
const overworlds = maps
  .filter((m) => !m.indoor)
  .map((m) => ({ id: m.id, x: m.globalPosistion.x, y: m.globalPosistion.y, width: m.width, height: m.height }));
for (const [a, b] of findOverlaps(overworlds)) failures.push(`overlap: ${a} and ${b}`);

// Every spawn is inside its map and never on (or at the edge of) a liquid, or on void.
for (const m of maps) {
  if (!(m.spawnX >= 0 && m.spawnX < m.width && m.spawnY >= 0 && m.spawnY < m.height)) {
    failures.push(`spawn: ${m.id} spawn (${m.spawnX},${m.spawnY}) is outside the map`);
    continue;
  }
  const i = m.spawnY * m.width + m.spawnX;
  const liquid = m.layers.map((l) => groundMaterialOf(l.data[i])).find((mat) => LIQUIDS.includes(mat));
  if (liquid) failures.push(`spawn: ${m.id} spawns on ${liquid} at (${m.spawnX},${m.spawnY})`);
  if (!m.layers.some((l) => l.name.startsWith('ground') && l.data[i])) failures.push(`spawn: ${m.id} spawns on void at (${m.spawnX},${m.spawnY})`);
  const stood = m.layers.find((l) => ['objects', 'structures'].includes(l.name) && l.data[i]);
  if (!m.indoor && stood) failures.push(`spawn: ${m.id} spawns on a ${stood.name} tile at (${m.spawnX},${m.spawnY})`);
  // Nor on building art (blocking cells go to structures, the rest to ground-decor), in a building lot, or on a door.
  const decor = m.layers.find((l) => l.name === 'ground-decor' && l.data[i]);
  if (!m.indoor && decor) failures.push(`spawn: ${m.id} spawns on a ground-decor tile at (${m.spawnX},${m.spawnY})`);
  const lot = (m.foundations ?? []).find((f) => m.spawnX >= f.x && m.spawnX < f.x + f.width && m.spawnY >= f.y && m.spawnY < f.y + f.height);
  if (lot) failures.push(`spawn: ${m.id} spawns inside a building lot at (${m.spawnX},${m.spawnY})`);
  const door = m.interactables.find((d) => d.type === 'door' && d.x === m.spawnX && d.y === m.spawnY);
  if (door) failures.push(`spawn: ${m.id} spawns on a door at (${m.spawnX},${m.spawnY})`);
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

// Transitions: each overworld link has `area_exit` bands at both ends, every rect inside its map, exactly
// one rect per destination holding the arrival — on free ground, outside every transition — and the two
// ends the same size or one apart (small ↔ small | medium, medium ↔ medium, large ↔ large).
const PAIRS = new Set(['small-small', 'medium-small', 'medium-medium', 'large-large']);
const exitsOf = (m: GameMap) => m.interactables.filter((i) => i.type === 'area_exit') as unknown as AreaExit[];
const overworldMaps = new Map(maps.filter((m) => !m.indoor).map((m) => [m.id, m]));
for (const m of overworldMaps.values()) {
  const all = exitsOf(m);
  const inAny = (p: { x: number; y: number }) => all.some((r) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height);
  const byDest = new Map<string, AreaExit[]>();
  for (const e of all) {
    if (e.x < 0 || e.y < 0 || e.x + e.width > m.width || e.y + e.height > m.height) failures.push(`transitions: ${m.id} ${e.id} lies outside the map`);
    byDest.set(e.destination, [...(byDest.get(e.destination) ?? []), e]);
  }
  for (const [dest, group] of byDest) {
    const where = `transitions: ${m.id} → ${dest}`;
    const primary = group.filter((e) => e.arrival);
    if (primary.length !== 1) {
      failures.push(`${where} has ${primary.length} arrivals, needs exactly 1`);
      continue;
    }
    const e = primary[0]!;
    const a = e.arrival!;
    if (a.x < 0 || a.y < 0 || a.x >= m.width || a.y >= m.height) failures.push(`${where} arrives outside the map`);
    else {
      if (inAny(a)) failures.push(`${where} arrives inside a transition`);
      if (m.layers.some((l) => ['objects', 'structures'].includes(l.name) && l.data[a.y * m.width + a.x])) failures.push(`${where} arrives on a blocked tile`);
    }
    // A land link's tide faces its neighbour: its weight centre lies on the neighbour's side of this map's middle.
    // (A road link's cove sits where its road leaves, which a wandering road may do from any side.)
    const other = overworldMaps.get(dest);
    if (other && e.size === 'large') {
      let [cx, cy, n] = [0, 0, 0];
      for (const r of group) {
        cx += (r.x + r.width / 2) * r.width * r.height;
        cy += (r.y + r.height / 2) * r.width * r.height;
        n += r.width * r.height;
      }
      // In the map's own stretched coordinates, as the tides are laid (a 200×60 strip is as wide as it is tall).
      const [zx, zy] = [(cx / n - m.width / 2) / (m.width / 2), (cy / n - m.height / 2) / (m.height / 2)];
      const [nx, ny] = [(other.globalPosistion.x + other.width / 2 - (m.globalPosistion.x + m.width / 2)) / (m.width / 2), (other.globalPosistion.y + other.height / 2 - (m.globalPosistion.y + m.height / 2)) / (m.height / 2)];
      if (zx * nx + zy * ny <= 0) failures.push(`${where} lies on the far side of the map from ${dest}`);
    }
    const back = other && exitsOf(other).find((b) => b.destination === m.id && b.arrival);
    if (!back) failures.push(`${where} has no exit back`);
    else if (!PAIRS.has([e.size, back.size].sort().join('-'))) failures.push(`${where} (${e.size}) ↔ ${back.size} is not an allowed pair`);
  }
}
// Disabled with the transitions step (lib/build.ts 6b): no map has exits.
// for (const { from, to } of graph.links) {
//   if (overworldMaps.has(from) && overworldMaps.has(to) && !exitsOf(overworldMaps.get(from)!).some((e) => e.destination === to)) failures.push(`transitions: ${from} has no exit to ${to}`);
// }

// Reachability (lib/reach.ts): from its spawn, a player can walk to every one of an overworld map's transitions.
for (const m of maps.filter((m) => !m.indoor)) {
  for (const d of unreachable(m as Parameters<typeof unreachable>[0])) failures.push(`reach: ${m.id} cannot reach its transition to ${d} from the spawn`);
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

// The streamed overworld: every chunk decodes, lists the sheets its gids come from, and together they are
// exactly the area maps pasted over the world (an area's tiles equal the same rect of the chunks).
const ow = JSON.parse(fs.readFileSync(path.join(OVERWORLD_DIR, 'manifest.json'), 'utf-8')) as OverworldManifest;
const world = new Map(ow.layers.map((name) => [name, new Array<number>(ow.width * ow.height).fill(0)]));
for (const entry of ow.chunks) {
  const c = JSON.parse(fs.readFileSync(path.join(OVERWORLD_DIR, `${entry.cx}_${entry.cy}.json`), 'utf-8')) as Chunk;
  const sheets = new Set(entry.tilesets);
  for (const layer of c.layers) {
    const data = decodeRle(layer.rle, c.width * c.height);
    for (const gid of data) if (gid && !sheets.has(sheetOf(gid))) failures.push(`overworld: chunk ${entry.cx},${entry.cy} uses ${sheetOf(gid)}, not in its tilesets`);
    for (let i = 0; i < data.length; i++) {
      world.get(layer.name)![((c.cy * ow.chunkSize + Math.floor(i / c.width)) * ow.width) + c.cx * ow.chunkSize + (i % c.width)] = data[i];
    }
  }
}
// Doors (a door, hatch or ladder: any transition but an `area_exit`): every one's destination is a map the
// game can load — the streamed overworld or an indoor room, never an area (areas only exist inside the
// overworld) — and that map has a door back, so the player lands beside it (the game's arrivalTile, from its
// pinned arrival or its facing) instead of on the spawn. A pinned arrival must be off the door's own tile (which
// would carry them straight back) and inside the map; a facing must have its front tile inside the map.
const loadable = new Map<string, { id: string; width: number; height: number; interactables: GameMap['interactables'] }>([
  [ow.id, { id: ow.id, width: ow.width, height: ow.height, interactables: ow.interactables }],
  ...maps.filter((m) => m.indoor).map((m): [string, GameMap] => [m.id, m]),
]);
const doorsOf = (m: { interactables: GameMap['interactables'] }) =>
  m.interactables.filter((i) => i.type !== 'area_exit' && i.destination) as unknown as { id: string; x: number; y: number; destination: string; arrival?: { x: number; y: number }; facing?: string }[];
const FRONT: Record<string, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
for (const m of loadable.values()) {
  for (const d of doorsOf(m)) {
    const where = `doors: ${m.id} ${d.id} → ${d.destination}`;
    if (d.arrival && d.arrival.x === d.x && d.arrival.y === d.y) failures.push(`${where} arrives on its own tile`);
    if (d.arrival && !(d.arrival.x >= 0 && d.arrival.y >= 0 && d.arrival.x < m.width && d.arrival.y < m.height)) failures.push(`${where} arrives outside the map`);
    if (d.facing) {
      const step = FRONT[d.facing];
      if (!step) failures.push(`${where} has an unknown facing ${d.facing}`);
      else if (!(d.x + step[0] >= 0 && d.y + step[1] >= 0 && d.x + step[0] < m.width && d.y + step[1] < m.height)) failures.push(`${where} faces off the map`);
    }
    const other = loadable.get(d.destination);
    if (!other) {
      failures.push(`${where} is not a map the game can load`);
      continue;
    }
    if (!doorsOf(other).some((b) => b.destination === m.id)) failures.push(`${where} has no door back`);
  }
}

for (const m of maps.filter((m) => !m.indoor)) {
  const ax = m.globalPosistion.x - ow.origin.x;
  const ay = m.globalPosistion.y - ow.origin.y;
  for (const layer of m.layers) {
    const w = world.get(layer.name)!;
    for (let i = 0; i < layer.data.length; i++) {
      if (w[(ay + Math.floor(i / m.width)) * ow.width + ax + (i % m.width)] !== layer.data[i]) {
        failures.push(`overworld: ${m.id} ${layer.name} differs from the chunks at tile ${i}`);
        break;
      }
    }
  }
}
{
  const i = ow.spawnY * ow.width + ow.spawnX;
  if (!world.get('ground-base')![i]) failures.push('overworld: spawn is on void');
  for (const n of ['objects', 'structures']) if (world.get(n)![i]) failures.push(`overworld: spawn is on a ${n} tile`);
}

// Static enemies (lib/static-enemies.ts): every one has a unique id, a mob type, stands on water the chunks hold (the game refuses a
// submerged mob anywhere else) with nothing on top of it, and outside every area.
{
  const seen = new Set<string>();
  for (const e of ow.placedEnemies) {
    const where = `static enemy ${e.id}`;
    if (seen.has(e.id)) failures.push(`${where} is not unique`);
    seen.add(e.id);
    const i = e.y * ow.width + e.x;
    const liquid = ow.layers.some((n) => LIQUIDS.includes(groundMaterialOf(world.get(n)![i])));
    if (!liquid) failures.push(`${where} at (${e.x},${e.y}) is not on water`);
    for (const n of ['objects', 'structures']) if (world.get(n)![i]) failures.push(`${where} stands on a ${n} tile`);
    const r = ow.areas.find((a) => e.x >= a.rect.x && e.y >= a.rect.y && e.x < a.rect.x + a.rect.width && e.y < a.rect.y + a.rect.height);
    if (r) failures.push(`${where} is inside area ${r.id}`);
  }
}

// Bosses (content/data/maps/overworld.yaml `boss`): at most one per area by construction; its zone lies inside its area and holds
// open land a boss can stand on, and the start area has none.
for (const a of ow.areas) {
  if (!a.boss) continue;
  const { x, y, radius } = a.boss.zone;
  const where = `boss ${a.boss.id}`;
  if (a.id === '001_overworld') failures.push(`${where} is on the start area`);
  if (x - radius < a.rect.x || y - radius < a.rect.y || x + radius >= a.rect.x + a.rect.width || y + radius >= a.rect.y + a.rect.height)
    failures.push(`${where}: its zone leaves the area`);
  let open = 0;
  for (let ty = y - radius; ty <= y + radius; ty++)
    for (let tx = x - radius; tx <= x + radius; tx++) {
      if ((tx - x) ** 2 + (ty - y) ** 2 > radius * radius) continue;
      const i = ty * ow.width + tx;
      const land = world.get('ground-base')![i] && !ow.layers.some((n) => LIQUIDS.includes(groundMaterialOf(world.get(n)![i])));
      if (land && !world.get('objects')![i] && !world.get('structures')![i]) open++;
    }
  if (open < 9) failures.push(`${where}: only ${open} open land tiles in its zone`);
}

// What each area's own verify layer proved (lib/areas/verify.ts): its violations fail the run, its warnings
// (unplaced slots, clutter on the roads, a square-filling town) are content to tune in the area YAML.
const warnings: string[] = [];
for (const m of maps.filter((x) => !x.indoor)) {
  for (const v of (m.stats?.violations as string[] | undefined) ?? []) failures.push(`area: ${m.id} ${v}`);
  for (const w of (m.stats?.warnings as string[] | undefined) ?? []) warnings.push(`area: ${m.id} ${w}`);
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
if (warnings.length) console.warn(warnings.join('\n'));
const placed = maps.reduce((n, m) => n + Number(m.stats?.buildings ?? 0), 0);
console.log(`verified ${maps.length} maps, ${graph.links.length} links, ${placed} buildings, ${ow.placedEnemies.length} static enemies, minimap: no overlaps, spawns on land, all links local, all reachable, areas sound (${warnings.length} warnings)`);
