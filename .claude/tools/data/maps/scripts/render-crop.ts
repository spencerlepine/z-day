// Renders a crop of the world grid with the real tile art (every layer, bottom up) to
// preview/renders/crop-<name>.png — for checking art up close without the browser preview.
//   node scripts/render-crop.ts <x> <y> [w=64] [h=40]   grid-local tile of the crop's top-left
//   node scripts/render-crop.ts stair|bridge|paved      centred on the first such road tile
//   node scripts/render-crop.ts area <mapId>            an overworld area's foundations (interactables as dots)
// Reads preview/world.json (run `npm run regen:maps` first).
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { assetFile, GROUND_TILESETS, AREAS_DIR } from '../lib/paths.ts';
import { groundMaterialOf, isGroundSheet } from '../lib/tiles.ts';
import { sheetInfo } from '../lib/depth/art.ts';
import type { GameMap, Grid, Roads } from '../lib/types.ts';

interface Sheet {
  name: string;
  image: string;
  firstgid: number;
  columns: number;
  rows: number;
}

const root = path.resolve(import.meta.dirname, '..');
const world = JSON.parse(fs.readFileSync(path.join(root, 'preview/world.json'), 'utf-8')) as { terrain: Grid; roads: Roads; objectSheets: Sheet[] };
const grid = world.terrain;
const sheets: Sheet[] = [...(JSON.parse(fs.readFileSync(GROUND_TILESETS, 'utf-8')).tilesets as Sheet[]), ...world.objectSheets];
// Stamped buildings (lib/areas/stamp.ts) live only in the written area maps, not the world grid: lay each
// overworld map's layers over it, with the sheets they add.
for (const f of fs.readdirSync(AREAS_DIR).filter((f) => f.endsWith('_overworld.json'))) {
  const map = JSON.parse(fs.readFileSync(path.join(AREAS_DIR, f), 'utf-8')) as GameMap;
  for (const sheet of map.tilesets.filter((t) => !isGroundSheet(t) && !sheets.some((s) => s.name === t))) sheets.push(sheetInfo(sheet));
  for (const layer of map.layers) {
    const into = grid.layers.find((l) => l.name === layer.name)!;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const gid = layer.data[y * map.width + x]!;
        if (gid) into.data[(map.globalPosistion.y - grid.y + y) * grid.width + map.globalPosistion.x - grid.x + x] = gid;
      }
    }
  }
}
const images = new Map<string, PNG>();
const imageOf = (s: Sheet) => {
  if (!images.has(s.name)) images.set(s.name, PNG.sync.read(fs.readFileSync(assetFile(s.image))));
  return images.get(s.name)!;
};

// Where to look: explicit, or the first road tile of a kind.
const args = process.argv.slice(2);
let [x0, y0, cw, ch] = [0, 0, 64, 40];
let name = 'crop';
let dots: { x: number; y: number; type: string }[] = [];
if (args[0] === 'area') {
  const map = JSON.parse(fs.readFileSync(path.join(AREAS_DIR, `${args[1]}.json`), 'utf-8')) as GameMap;
  const fs_ = map.foundations ?? [];
  const [ax, ay] = [map.globalPosistion.x - grid.x, map.globalPosistion.y - grid.y];
  const x1 = Math.min(...fs_.map((f) => f.x)) - 2;
  const y1 = Math.min(...fs_.map((f) => f.y)) - 2;
  [x0, y0, cw, ch] = [ax + x1, ay + y1, Math.max(...fs_.map((f) => f.x + f.width)) + 2 - x1, Math.max(...fs_.map((f) => f.y + f.height)) + 2 - y1];
  name = `area-${args[1]}`;
  dots = (map.interactables as { x: number; y: number; type: string }[]).filter((i) => i.type !== 'area_exit').map((i) => ({ x: ax + i.x, y: ay + i.y, type: i.type }));
} else if (args[0] && isNaN(+args[0])) {
  name = args[0];
  const layer = (n: string) => grid.layers.find((l) => l.name === n)!.data;
  const [base, under, over, decor] = ['ground-base', 'ground-underlay', 'ground-overlay', 'ground-decor'].map(layer);
  const mats = (i: number) => [base![i], under![i], over![i]].map((g) => (g ? groundMaterialOf(g) : null));
  const road = (i: number) => mats(i).some((m) => m === 'dirt-path' || m === 'dirt-road' || m === 'paved-road');
  const w = grid.width;
  const found = [...Array(w * grid.height).keys()].find((i) =>
    name === 'stair' ? decor![i] && [i - 1, i + 1, i - w, i + w].some(road)
    : name === 'bridge' ? mats(i).some((m) => m === 'dock-plank' || m === 'sidewalk')
    : name === 'paved' ? mats(i).includes('paved-road') && world.roads.routes.some((r) => r.tier >= 3 && r.path.includes(i))
    : false);
  if (found === undefined) throw new Error(`no ${name} tile`);
  [x0, y0] = [(found % w) - cw / 2, Math.floor(found / w) - ch / 2];
} else if (args.length >= 2) {
  [x0, y0, cw, ch] = [+args[0]!, +args[1]!, +(args[2] ?? 64), +(args[3] ?? 40)];
}
x0 = Math.max(0, Math.min(grid.width - cw, x0));
y0 = Math.max(0, Math.min(grid.height - ch, y0));

const T = 16;
const png = new PNG({ width: cw * T, height: ch * T });
for (const layer of grid.layers) {
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const gid = layer.data[(y0 + y) * grid.width + x0 + x]!;
      if (!gid) continue;
      const s = sheets.find((t) => gid >= t.firstgid && gid < t.firstgid + t.columns * t.rows);
      if (!s) continue;
      const img = imageOf(s);
      const idx = gid - s.firstgid;
      const sx = (idx % s.columns) * T;
      const sy = Math.floor(idx / s.columns) * T;
      for (let py = 0; py < T; py++) {
        for (let px = 0; px < T; px++) {
          const k = ((sy + py) * img.width + sx + px) * 4;
          const a = img.data[k + 3]! / 255;
          if (!a) continue;
          const o = ((y * T + py) * cw * T + x * T + px) * 4;
          for (let c = 0; c < 3; c++) png.data[o + c] = img.data[k + c]! * a + png.data[o + c]! * (1 - a);
          png.data[o + 3] = 255;
        }
      }
    }
  }
}
// Transitions (`area_exit`): each chunk's outline (only edges facing a tile of another destination or none, so a zone
// made of many row rects reads as one shape), coloured by the room it leads to.
const zone = new Map<number, number>(); // crop tile -> hue
const hueOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
for (const f of fs.readdirSync(AREAS_DIR).filter((f) => f.endsWith('_overworld.json'))) {
  const map = JSON.parse(fs.readFileSync(path.join(AREAS_DIR, f), 'utf-8')) as GameMap;
  for (const it of map.interactables as { type: string; x: number; y: number; width?: number; height?: number; destination?: string }[]) {
    if (it.type !== 'area_exit') continue;
    for (let y = 0; y < (it.height ?? 1); y++) {
      for (let x = 0; x < (it.width ?? 1); x++) {
        const [cx, cy] = [map.globalPosistion.x - grid.x + it.x + x - x0, map.globalPosistion.y - grid.y + it.y + y - y0];
        if (cx >= 0 && cy >= 0 && cx < cw && cy < ch) zone.set(cy * cw + cx, hueOf(it.destination ?? ''));
      }
    }
  }
}
const rgb = (h: number): [number, number, number] => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = 0.95 * Math.min(0.58, 1 - 0.58);
  const c = (n: number) => 0.58 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(255 * c(0)), Math.round(255 * c(8)), Math.round(255 * c(4))];
};
const sameZone = (x: number, y: number, hue: number) => zone.get(y * cw + x) === hue && x >= 0 && y >= 0 && x < cw && y < ch;
for (const [t, hue] of zone) {
  const [x, y] = [t % cw, Math.floor(t / cw)];
  const [r, g, b] = rgb(hue);
  for (let py = 0; py < T; py++) {
    for (let px = 0; px < T; px++) {
      const edge = (py < 2 && !sameZone(x, y - 1, hue)) || (py >= T - 2 && !sameZone(x, y + 1, hue)) || (px < 2 && !sameZone(x - 1, y, hue)) || (px >= T - 2 && !sameZone(x + 1, y, hue));
      const o = ((y * T + py) * cw * T + x * T + px) * 4;
      if (edge) [png.data[o], png.data[o + 1], png.data[o + 2]] = [r, g, b];
      else for (const [c, v] of [[0, r], [1, g], [2, b]] as const) png.data[o + c] = png.data[o + c]! * 0.7 + v * 0.3;
    }
  }
}
// Interactables (area mode): a 10px square per instance, coloured by type (chain-link grey, doors white).
for (const d of dots) {
  const [x, y] = [d.x - x0, d.y - y0];
  if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
  const [r, g, b] = d.type === 'door' ? [255, 255, 255] : d.type.startsWith('metal_fence') || d.type === 'fence_gate' ? [150, 150, 160] : rgb(hueOf(d.type));
  for (let py = 3; py < T - 3; py++) {
    for (let px = 3; px < T - 3; px++) {
      const o = ((y * T + py) * cw * T + x * T + px) * 4;
      [png.data[o], png.data[o + 1], png.data[o + 2]] = py === 3 || py === T - 4 || px === 3 || px === T - 4 ? [20, 20, 20] : [r, g, b];
    }
  }
}
// A numeric crop is named for its corner, so crops of different places never overwrite each other.
const out = path.join(root, `preview/renders/crop-${name === 'crop' ? `${x0}-${y0}` : name}.png`);
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`wrote ${out}  grid tiles (${x0},${y0}) ${cw}x${ch}`);
