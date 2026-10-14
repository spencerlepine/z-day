#!/usr/bin/env node
/**
 * Draws whole generated maps to PNG, from their layers and the real tileset images — the view of a
 * chunk the game never gives you in one piece. For judging what a chunk reads as (its area type, its
 * groves, river, town); nothing reads the output.
 *
 * Layers are drawn bottom to top as the game stacks them, each cell in row order (an object's crown
 * cells are tiles of their own, so that is its draw order too). Interactables are drawn as marks, not
 * sprites: fences grey, containers orange, signs yellow, doors red, an `area_exit` a magenta frame,
 * the spawn a cyan cross and a boss a red square.
 *
 * Usage: node render-chunk.mjs [mapId ...] [--shrink N] [--out DIR]
 *   mapId     e.g. 001_overworld (default: every *_overworld map)
 *   --shrink  N×N tiles' pixels averaged into one, after drawing at 16 px a tile (default 2)
 *   --out     output directory (default /tmp/z-day-renders)
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { PNG } from 'pngjs';
import { servedFile, SPRITES_DIR } from '../../content/servedPaths.ts';

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');
const ASSETS = join(GAME_ROOT, 'src', 'assets');
const DEFAULT_MAPS_DIR = join(ASSETS, 'maps');
const TILE = 16;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const k = args.indexOf(name);
  if (k < 0) return fallback;
  const value = args[k + 1];
  args.splice(k, 2);
  return value;
};
const shrink = Number(flag('--shrink', '2'));
const outDir = flag('--out', '/tmp/z-day-renders');
// `--maps <dir>`: read the map JSONs from there instead (a network rolled on its own, outside generate-maps).
const MAPS_DIR = flag('--maps', DEFAULT_MAPS_DIR);
const ids = args.length ? args : readdirSync(MAPS_DIR).filter((f) => /_overworld\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).sort();

// gid → { png, sx, sy, w, h }: the ground sheets from tilesets.json, every object sheet from its own JSON.
const images = new Map();
const image = (path) => {
  if (!images.has(path)) images.set(path, PNG.sync.read(readFileSync(join(GAME_ROOT, servedFile(`/${path}`)))));
  return images.get(path);
};
const source = new Map();
for (const ts of JSON.parse(readFileSync(join(GAME_ROOT, SPRITES_DIR, 'tiles', 'ground', 'tilesets.json'), 'utf-8')).tilesets) {
  for (let k = 0; k < ts.columns * ts.rows; k++) {
    source.set(ts.firstgid + k, { image: ts.image, sx: (k % ts.columns) * ts.tileWidth, sy: Math.floor(k / ts.columns) * ts.tileHeight, w: ts.tileWidth, h: ts.tileHeight });
  }
}
const staticDir = join(GAME_ROOT, SPRITES_DIR, 'tiles', 'objects', 'static');
for (const file of readdirSync(staticDir).filter((f) => f.endsWith('.json'))) {
  const sheet = JSON.parse(readFileSync(join(staticDir, file), 'utf-8'));
  if (!sheet.objects) continue;
  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      source.set(tile.gid, { image: sheet.image, sx: tile.position.x, sy: tile.position.y, w: sheet.tileWidth, h: sheet.tileHeight });
    }
  }
}

const MARKS = {
  fence: [150, 150, 160], container: [235, 140, 40], sign: [240, 220, 60], door: [220, 50, 50],
  exit: [230, 60, 220], spawn: [60, 230, 240], boss: [230, 30, 30], gun: [70, 110, 240],
};

mkdirSync(outDir, { recursive: true });
for (const id of ids) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, `${id}.json`), 'utf-8'));
  const W = map.width * TILE;
  const H = map.height * TILE;
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) px.set([24, 22, 30, 255], i * 4);

  const blit = (gid, cx, cy) => {
    const s = source.get(gid);
    if (!s) return;
    const img = image(s.image.replace(/^\//, ''));
    // The 64x64 rocks decor tile is drawn shrunk to a cell.
    const step = s.w / TILE;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const si = ((s.sy + Math.floor(y * step)) * img.width + s.sx + Math.floor(x * step)) * 4;
        const a = img.data[si + 3] / 255;
        if (a === 0) continue;
        const di = ((cy * TILE + y) * W + cx * TILE + x) * 4;
        for (let c = 0; c < 3; c++) px[di + c] = px[di + c] * (1 - a) + img.data[si + c] * a;
      }
    }
  };
  for (const layer of map.layers) {
    for (let i = 0; i < layer.data.length; i++) if (layer.data[i]) blit(layer.data[i], i % map.width, Math.floor(i / map.width));
  }

  const rect = (x0, y0, w, h, rgb, fill) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (!fill && x > x0 + 1 && x < x0 + w - 2 && y > y0 + 1 && y < y0 + h - 2) continue;
        px.set([...rgb, 255], (y * W + x) * 4);
      }
    }
  };
  for (const it of map.interactables ?? []) {
    const x = it.x * TILE;
    const y = it.y * TILE;
    if (it.type === 'area_exit') rect(x, y, it.width * TILE, it.height * TILE, MARKS.exit, false);
    else if (it.type.startsWith('metal_fence')) rect(x + 4, y + 4, 8, 8, MARKS.fence, true);
    else if (/crate|barrel|box/.test(it.type)) rect(x + 3, y + 3, 10, 10, MARKS.container, true);
    else if (it.type === 'wooden_sign') rect(x + 4, y + 4, 8, 8, MARKS.sign, true);
    else if (it.destination) rect(x, y, TILE, TILE, MARKS.door, false);
  }
  for (const gun of map.mountedWeapons ?? []) rect(gun.x * TILE + 2, gun.y * TILE + 2, 12, 12, MARKS.gun, true);
  if (map.boss) rect(map.boss.x * TILE, map.boss.y * TILE, TILE * 2, TILE * 2, MARKS.boss, false);
  rect(map.spawnX * TILE + 6, map.spawnY * TILE - 4, 4, 24, MARKS.spawn, true);
  rect(map.spawnX * TILE - 4, map.spawnY * TILE + 6, 24, 4, MARKS.spawn, true);

  const out = new PNG({ width: Math.floor(W / shrink), height: Math.floor(H / shrink) });
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const sum = [0, 0, 0];
      for (let dy = 0; dy < shrink; dy++) {
        for (let dx = 0; dx < shrink; dx++) {
          const si = ((y * shrink + dy) * W + x * shrink + dx) * 4;
          for (let c = 0; c < 3; c++) sum[c] += px[si + c];
        }
      }
      const di = (y * out.width + x) * 4;
      for (let c = 0; c < 3; c++) out.data[di + c] = sum[c] / (shrink * shrink);
      out.data[di + 3] = 255;
    }
  }
  const path = join(outDir, `${id}.png`);
  writeFileSync(path, PNG.sync.write(out));
  console.log(`${path} — ${map.name}, ${map.width}x${map.height}`);
}
