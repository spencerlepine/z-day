// Renders a crop of the world grid with the real tile art (every layer, bottom up) to
// preview/renders/crop-<name>.png — for checking art up close without the browser preview.
//   node scripts/render-crop.ts <x> <y> [w=64] [h=40]   grid-local tile of the crop's top-left
//   node scripts/render-crop.ts stair|bridge|paved      centred on the first such road tile
// Reads preview/world.json (run `npm run regen:maps` first).
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { ASSETS_DIR, GROUND_TILESETS } from '../lib/paths.ts';
import { groundMaterialOf } from '../lib/tiles.ts';
import type { Grid, Roads } from '../lib/types.ts';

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
const images = new Map<string, PNG>();
const imageOf = (s: Sheet) => {
  if (!images.has(s.name)) images.set(s.name, PNG.sync.read(fs.readFileSync(path.join(ASSETS_DIR, s.image))));
  return images.get(s.name)!;
};

// Where to look: explicit, or the first road tile of a kind.
const args = process.argv.slice(2);
let [x0, y0, cw, ch] = [0, 0, 64, 40];
let name = 'crop';
if (args[0] && isNaN(+args[0])) {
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
const out = path.join(root, `preview/renders/crop-${name}.png`);
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`wrote ${out}  grid tiles (${x0},${y0}) ${cw}x${ch}`);
