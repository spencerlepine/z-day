#!/usr/bin/env node
/**
 * Checks the V2 ground invariants on every generated map. Run after
 * generate-maps.mjs; exits non-zero if anything is violated.
 *
 *  1. `ground-base` is either the grass center tile or empty, and is never empty
 *     under a tile of any layer above it — no transparent gaps where it matters.
 *     (The base layer is a shell now, so the map corners are legitimately empty.)
 *  2. Every `ground-overlay` gid belongs to a known material sheet.
 *  3. No two DIFFERENT overlay materials are ever adjacent. This is the invariant
 *     that makes two ground layers sufficient (see MapSystem's layer docblock), so
 *     it is worth asserting rather than trusting.
 *  4. Nothing is stranded in water. Water is solid, so an interactable standing in it
 *     is unreachable and a spawn point in it wedges the player inside a collider.
 *
 * Usage: node verify-maps.mjs
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const MAPS_DIR = join(import.meta.dirname, '..', '..', 'src', 'assets', 'maps');

const MATERIAL_FIRSTGID = { grass: 4001, dirt: 4021, gravel: 4041, water: 4061 };
const TILES_PER_SHEET = 15;
const GRASS_CENTER_GID = 4007;

function materialOf(gid) {
  for (const [material, first] of Object.entries(MATERIAL_FIRSTGID)) {
    if (gid >= first && gid < first + TILES_PER_SHEET) return material;
  }
  return null;
}

let problems = 0;

for (const file of readdirSync(MAPS_DIR).filter((f) => /^overworld_\d+\.json$/.test(f))) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));

  const base = layers['ground-base'];
  const overlay = layers['ground-overlay'];
  if (!base || !overlay) {
    console.log(`${file}: missing a ground layer`);
    problems++;
    continue;
  }

  const wrongTile = base.filter((gid) => gid !== 0 && gid !== GRASS_CENTER_GID).length;
  if (wrongTile > 0) {
    console.log(`${file}: ${wrongTile} ground-base cells are neither grass center nor empty`);
    problems++;
  }

  // A tile on any layer above the base must have grass under it, or it floats over
  // the transparent background.
  let floating = 0;
  for (const layer of map.layers) {
    if (layer.name === 'ground-base') continue;
    for (let i = 0; i < base.length; i++) {
      if (layer.data[i] && !base[i]) floating++;
    }
  }
  if (floating > 0) {
    console.log(`${file}: ${floating} tiles sit above an empty ground-base cell`);
    problems++;
  }

  let adjacencies = 0;
  let unknown = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const gid = overlay[y * map.width + x];
      if (!gid) continue;
      const material = materialOf(gid);
      if (!material) { unknown++; continue; }

      // East and south only — every pair is then visited exactly once.
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= map.width || ny >= map.height) continue;
        const other = materialOf(overlay[ny * map.width + nx]);
        if (other && other !== material) adjacencies++;
      }
    }
  }

  if (adjacencies > 0) {
    console.log(`${file}: ${adjacencies} material-vs-material adjacencies`);
    problems++;
  }
  if (unknown > 0) {
    console.log(`${file}: ${unknown} overlay tiles with an unrecognized gid`);
    problems++;
  }

  const inWater = (x, y) => materialOf(overlay[y * map.width + x]) === 'water';

  if (inWater(map.spawnX, map.spawnY)) {
    console.log(`${file}: spawn point (${map.spawnX}, ${map.spawnY}) is in water`);
    problems++;
  }

  const drowned = (map.interactables ?? []).filter((it) => inWater(it.x, it.y));
  if (drowned.length > 0) {
    console.log(`${file}: ${drowned.length} interactables in water, e.g. ${drowned[0].id} (${drowned[0].type})`);
    problems++;
  }
}

if (problems > 0) {
  console.log(`\n${problems} problem(s) found.`);
  process.exit(1);
}
console.log('All maps pass the V2 ground invariants.');

/**
 * Reachability — every interactable must be walkable-to from the spawn point.
 *
 * Making water solid introduced a new way for a map to break: a large enough blob,
 * or one lapping against the perimeter, can cut a room into pieces and strand loot
 * or a door behind it. Blocked = water, or any non-zero `structures` tile.
 * Deliberately conservative: walk-behind wall runs have only a 6px base collider but
 * are counted as fully blocking, so this over-reports rather than under-reports.
 */
function checkReachability(file, map) {
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
  const overlay = layers['ground-overlay'];
  const structures = layers['structures'];
  const { width, height } = map;

  const blocked = (i) => structures[i] !== 0 || materialOf(overlay[i]) === 'water';

  const seen = new Uint8Array(width * height);
  const start = map.spawnY * width + map.spawnX;
  if (blocked(start)) return 0;

  const queue = [start];
  seen[start] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (seen[ni] || blocked(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  // Doors sit IN the perimeter wall, so they are expected to be unreachable by this
  // conservative walk; only their approach tile matters, and that is covered by the
  // rest of the region being reachable.
  const stranded = (map.interactables ?? []).filter(
    (it) => !it.destination && !seen[it.y * width + it.x]
  );
  if (stranded.length > 0) {
    console.log(`${file}: ${stranded.length} unreachable interactables, e.g. ${stranded[0].id} (${stranded[0].type}) at ${stranded[0].x},${stranded[0].y}`);
  }
  return stranded.length;
}

let unreachable = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => /^overworld_\d+\.json$/.test(f))) {
  unreachable += checkReachability(file, JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8')));
}
if (unreachable > 0) {
  console.log(`\n${unreachable} unreachable interactable(s).`);
  process.exit(1);
}
console.log('All interactables are reachable from their spawn point.');
