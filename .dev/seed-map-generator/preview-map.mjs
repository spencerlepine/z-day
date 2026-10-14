#!/usr/bin/env node
/**
 * Serves a browser view of the whole generated world, in two modes:
 *
 *   overworld  every `indoor: false` map placed at its `globalPosistion`, over the biome terrain that
 *              fills the gaps between chunks out to the world's edge (`biomeTerrain(planWorld().biome)`,
 *              the same replay gen-minimap draws).
 *   indoor     the `indoor` rooms, one depth at a time: layer 1 is every room behind an overworld door,
 *              layer 2 the rooms behind THEIR doors (cellars, sewers' lower lines), and so on.
 *
 * Rooms are generated at (0, 0); the preview places each one so its exit back to its parent sits on
 * the parent's door into it (`placeRooms`), which lines every floor up under the building above it.
 * Pan with the arrows, WASD or a mouse drag, zoom with the wheel or +/-. Nothing reads the output.
 *
 * Tiles resolve the way TilesetSystem does — the ground sheets in tilesets.json plus every object sheet
 * (an `objects` + `firstgid` JSON anywhere under tiles/objects/), local = gid - firstgid sliced
 * arithmetically from the sheet's columns/rows — and each cell is drawn at one tile, layers bottom to
 * top. Colliders, depth sorting and tile animation are not modelled; a cell shows its layers stacked.
 *
 * Everything is discovered from disk on each request: a map is any JSON in maps/ with `layers`, a sheet
 * any JSON with `firstgid`. A file that fails to parse or has the wrong shape is skipped and listed in
 * `warnings` rather than failing the page. The terrain replay takes about a minute, so it runs in a
 * child process and is cached in the OS temp dir, keyed by the generator's sources and the maps.
 *
 * Usage: node preview-map.mjs [--port N]   (default 5180)
 */

import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync, renameSync, statSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { extname, join, normalize, resolve } from 'path';
import { servedFile, SPRITES_DIR } from '../../content/servedPaths.ts';

const TOOL_DIR = import.meta.dirname;
const GAME_ROOT = resolve(TOOL_DIR, '..', '..');
const ASSETS = join(GAME_ROOT, 'src', 'assets');
const MAPS_DIR = join(ASSETS, 'maps');
const GROUND_SHEETS = join(GAME_ROOT, SPRITES_DIR, 'tiles', 'ground', 'tilesets.json');
const OBJECTS_DIR = join(GAME_ROOT, SPRITES_DIR, 'tiles', 'objects');
const PAGE = join(TOOL_DIR, 'preview-map.html');
const TERRAIN_CACHE = join(tmpdir(), 'z-day-preview-terrain.json');

const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const port = portArg >= 0 ? Number(args[portArg + 1]) : 5180;

const MIME = { '.png': 'image/png', '.json': 'application/json', '.html': 'text/html' };

function readJson(file, warnings) {
  try {
    return JSON.parse(readFileSync(file, 'utf-8'));
  } catch (err) {
    warnings.push(`${file.slice(GAME_ROOT.length + 1)}: ${err.message}`);
    return null;
  }
}

function* walk(dir, ext) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path, ext);
    else if (entry.name.endsWith(ext)) yield path;
  }
}

function sheets(warnings) {
  const out = [];
  for (const ts of readJson(GROUND_SHEETS, warnings)?.tilesets ?? []) {
    if (typeof ts?.firstgid === 'number' && ts.columns > 0 && ts.rows > 0) {
      out.push({ name: ts.name, image: ts.image, columns: ts.columns, rows: ts.rows, firstgid: ts.firstgid });
    }
  }
  for (const file of walk(OBJECTS_DIR, '.json')) {
    const sheet = readJson(file, warnings);
    if (typeof sheet?.firstgid !== 'number' || !sheet.objects || !sheet.image) continue;
    const columns = sheet.size?.x ?? sheet.columns, rows = sheet.size?.y ?? sheet.rows;
    if (!(columns > 0 && rows > 0)) { warnings.push(`${file.slice(GAME_ROOT.length + 1)}: no sheet size`); continue; }
    out.push({ name: sheet.name, image: sheet.image, columns, rows, firstgid: sheet.firstgid });
  }
  return out;
}

// `003-004-001_room` → ['003', '004', '001']: the world tree the ids encode, root chunk first.
const idPath = (id) => (/^(\d+(?:-\d+)*)_/.exec(id)?.[1] ?? '').split('-').filter(Boolean);

function loadMaps(warnings) {
  const maps = [];
  for (const f of readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const map = readJson(join(MAPS_DIR, f), warnings);
    if (!map || !Array.isArray(map.layers) || !(map.width > 0 && map.height > 0)) continue;
    const id = map.id ?? f.replace(/\.json$/, '');
    const cells = map.width * map.height;
    const layers = map.layers.filter((l) => {
      if (Array.isArray(l?.data) && l.data.length === cells) return true;
      warnings.push(`${id}: layer ${l?.name ?? '?'} skipped, ${l?.data?.length ?? 0} cells for ${map.width}x${map.height}`);
      return false;
    }).map((l) => ({ name: l.name ?? '?', data: l.data }));
    const indoor = map.indoor ?? /_room$/.test(id);
    const path = idPath(id);
    maps.push({
      id, name: map.name ?? id, difficulty: map.difficulty, indoor,
      depth: indoor ? Math.max(1, path.length - 1) : 0, path,
      x: map.globalPosistion?.x ?? 0, y: map.globalPosistion?.y ?? 0, width: map.width, height: map.height,
      layers, interactables: Array.isArray(map.interactables) ? map.interactables : [],
      mountedWeapons: Array.isArray(map.mountedWeapons) ? map.mountedWeapons : [],
      boss: map.boss ?? null, spawnX: map.spawnX, spawnY: map.spawnY,
    });
  }
  return maps;
}

/**
 * Gives every room a world position. The parent is the id tree's (`003-004-001` under `003-004`, a
 * first level under `003_overworld`), falling back to any map with a door into it — a shared level's
 * hatches all lead into one room. The room goes where its door back to that parent lines up with the
 * parent's door in, or is centred on the door if it has no way back. A room nothing leads into is
 * parked in a row under the world. A room the generator did position (non-zero) is left alone.
 *
 * Rooms are bigger than the buildings they sit under, so a layer's rooms would pile on each other at
 * their doors. Each is moved to the free spot nearest its door instead (`nearestFree`), `ROOM_GAP`
 * tiles clear of the rest of its layer: a collage that stays roughly where the building is. Biggest
 * first, so the small rooms fill in around the large ones; a deeper room anchors to its moved parent.
 */
const ROOM_GAP = 2;

function nearestFree(room, taken) {
  const clear = (x, y) => taken.every((r) => x + room.width + ROOM_GAP <= r.x || r.x + r.width + ROOM_GAP <= x
    || y + room.height + ROOM_GAP <= r.y || r.y + r.height + ROOM_GAP <= y);
  for (let ring = 0; ring < 2000; ring++) {
    let best = null;
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx += Math.abs(dy) === ring ? 1 : 2 * ring) {
        if (clear(room.x + dx, room.y + dy) && (!best || dx * dx + dy * dy < best[0] * best[0] + best[1] * best[1])) best = [dx, dy];
      }
    }
    if (best) return { x: room.x + best[0], y: room.y + best[1] };
  }
  return { x: room.x, y: room.y };
}

function placeRooms(maps, warnings) {
  const byId = new Map(maps.map((m) => [m.id, m]));
  const placed = new Set(maps.filter((m) => !m.indoor || m.x || m.y).map((m) => m.id));
  const doorInto = (from, id) => from.interactables.find((it) => it.destination === id && typeof it.x === 'number');
  const rooms = maps.filter((m) => !placed.has(m.id)).sort((a, b) => a.depth - b.depth || b.width * b.height - a.width * a.height);
  const orphans = [];
  const layers = new Map(); // depth → rooms placed on it
  for (const room of rooms) {
    const treeParent = room.path.length > 1
      ? byId.get(`${room.path.slice(0, -1).join('-')}_room`) ?? byId.get(`${room.path.slice(0, -1).join('-')}_overworld`)
      : null;
    const rootChunk = byId.get(`${room.path[0]}_overworld`);
    const candidates = [treeParent, room.depth === 1 ? rootChunk : null, ...maps].filter((m) => m && m !== room && placed.has(m.id));
    const parent = candidates.find((m) => doorInto(m, room.id));
    if (!parent) { orphans.push(room); continue; }
    const door = doorInto(parent, room.id);
    const back = doorInto(room, parent.id);
    room.x = parent.x + door.x - (back ? back.x : Math.floor(room.width / 2));
    room.y = parent.y + door.y - (back ? back.y : Math.floor(room.height / 2));
    room.parent = parent.id;
    if (!layers.has(room.depth)) layers.set(room.depth, []);
    Object.assign(room, nearestFree(room, layers.get(room.depth)));
    layers.get(room.depth).push(room);
    placed.add(room.id);
  }
  if (orphans.length) {
    warnings.push(`no door leads into ${orphans.map((m) => m.id).join(', ')} — parked below the world`);
    const bottom = Math.max(...maps.filter((m) => placed.has(m.id)).map((m) => m.y + m.height), 0) + 8;
    let x = Math.min(...maps.filter((m) => !m.indoor).map((m) => m.x), 0);
    for (const room of orphans) { room.x = x; room.y = bottom; x += room.width + 4; }
  }
}

function world() {
  const warnings = [];
  const maps = loadMaps(warnings);
  placeRooms(maps, warnings);
  return { tileSize: 16, tilesets: sheets(warnings), maps, warnings };
}

// ---------------------------------------------------------------------------
// Terrain: replayed in a child process, cached on disk
// ---------------------------------------------------------------------------

// Anything the replay reads: the generator's code and config, and the overworld maps it last wrote.
function terrainKey() {
  const hash = createHash('sha1');
  const files = [join(TOOL_DIR, 'generate-maps.mjs'), ...walk(join(TOOL_DIR, 'lib'), '.mjs'),
    ...readdirSync(MAPS_DIR).filter((f) => /_overworld\.json$/.test(f)).map((f) => join(MAPS_DIR, f))];
  for (const f of files.sort()) {
    const s = statSync(f);
    hash.update(`${f}:${s.size}:${s.mtimeMs}\n`);
  }
  return hash.digest('hex');
}

const REPLAY = `
import { writeFileSync } from 'fs';
import { biomeTerrain, planWorld } from './generate-maps.mjs';
const t = biomeTerrain(planWorld().biome);
writeFileSync(process.argv[1], JSON.stringify({ key: process.argv[2], x: t.x, y: t.y, width: t.width, height: t.height,
  layers: t.layers.map((l) => ({ name: l.name, data: Array.from(l.data) })) }));
`;

const terrain = { key: null, body: null, job: null, error: null };

// The cached terrain if it matches the sources, else null and a replay started (one at a time).
function currentTerrain() {
  const key = terrainKey();
  if (terrain.key === key && terrain.body) return terrain.body;
  if (existsSync(TERRAIN_CACHE)) {
    try {
      const body = readFileSync(TERRAIN_CACHE, 'utf-8');
      if (JSON.parse(body).key === key) Object.assign(terrain, { key, body, error: null });
      if (terrain.key === key) return body;
    } catch { /* stale or partial cache: replay */ }
  }
  if (!terrain.job && terrain.error?.key !== key) {
    const out = `${TERRAIN_CACHE}.${process.pid}.tmp`;
    console.log('replaying world terrain (about a minute)…');
    const job = spawn(process.execPath, ['--input-type=module', '-e', REPLAY, out, key], { cwd: TOOL_DIR, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    job.stderr.on('data', (d) => { stderr += d; });
    job.on('close', (code) => {
      terrain.job = null;
      if (code === 0 && existsSync(out)) {
        renameSync(out, TERRAIN_CACHE);
        console.log('world terrain ready');
      } else {
        terrain.error = { key, message: stderr.trim().split('\n').slice(-5).join('\n') || `exit ${code}` };
        console.warn(`terrain replay failed:\n${terrain.error.message}`);
      }
    });
    terrain.job = job;
  }
  return null;
}

createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (url === '/') {
      res.writeHead(200, { 'content-type': MIME['.html'] }).end(readFileSync(PAGE));
      return;
    }
    if (url === '/_debugging-world.json') {
      res.writeHead(200, { 'content-type': MIME['.json'] }).end(JSON.stringify(world()));
      return;
    }
    if (url === '/_debugging-terrain.json') {
      const body = currentTerrain();
      if (body) res.writeHead(200, { 'content-type': MIME['.json'] }).end(body);
      else if (terrain.job) res.writeHead(202).end('replaying');
      else res.writeHead(500).end(terrain.error?.message ?? 'terrain unavailable');
      return;
    }
    // Asset paths in the sheets are root-relative served URLs, as the game serves them (src/assets, plus /sprites/).
    const file = normalize(join(GAME_ROOT, servedFile(url)));
    const roots = [ASSETS, join(GAME_ROOT, SPRITES_DIR)];
    if (!roots.some((root) => file.startsWith(root)) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  } catch (err) {
    res.writeHead(500).end(String(err));
  }
}).listen(port, () => {
  console.log(`map preview: http://localhost:${port}`);
  currentTerrain(); // start the replay now rather than on the first page load
});
