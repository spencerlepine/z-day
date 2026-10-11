// Debug view of the area placement (MAP-V2-AREAS-DESIGN.md): the world at 1 px per tile — buildable
// land grey (darker when raised/sunk), water blue, ledge/stair art near-black, area rects outlined red,
// their foundations solid green. Writes preview/renders/areas.png. Reads preview/world.json
// (`npm run regen:maps` first). `--stats` also prints the clear-square supply by size.
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { GROUND_TILESETS } from '../lib/paths.ts';
import type { Grid, Rect } from '../lib/types.ts';

interface Sheet {
  name: string;
  firstgid: number;
  columns: number;
  rows: number;
}
type Area = Rect & { id: string; foundations: Rect[] };

const root = path.resolve(import.meta.dirname, '..');
const world = JSON.parse(fs.readFileSync(path.join(root, 'preview/world.json'), 'utf-8')) as {
  terrain: Grid;
  depth: { level: number[]; floor: number[] };
  areas: Area[];
};
const g = world.terrain;
const { width: w, height: h } = g;
const ground = JSON.parse(fs.readFileSync(GROUND_TILESETS, 'utf-8')).tilesets as (Sheet & { name: string })[];
const liquids = ['water', 'swamp-water'].map((n) => ground.find((t) => t.name === n)!);
const isLiquid = (v: number) => !!v && liquids.some((t) => v >= t.firstgid && v < t.firstgid + t.columns * t.rows);
const layer = (n: string) => g.layers.find((l) => l.name === n)!.data;
const grounds = ['ground-base', 'ground-underlay', 'ground-overlay'].map(layer);
const objects = layer('objects');
const decor = layer('ground-decor');

const png = new PNG({ width: w, height: h });
const put = (x: number, y: number, r: number, gr: number, b: number) => {
  const i = (y * w + x) * 4;
  png.data[i] = r;
  png.data[i + 1] = gr;
  png.data[i + 2] = b;
  png.data[i + 3] = 255;
};
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (world.depth.floor[i] === 1 || grounds.some((d) => isLiquid(d[i]!))) put(x, y, 52, 86, 120);
    else if (world.depth.floor[i] === 2) put(x, y, 20, 20, 24);
    else if (objects[i] || decor[i]) put(x, y, 40, 36, 32); // ledge art, stairs, props
    else {
      const lv = world.depth.level[i]!;
      const shade = 120 + lv * 18;
      put(x, y, shade, shade, shade - 8);
    }
  }
}
for (const area of world.areas) {
  for (const f of area.foundations) {
    for (let y = f.y - g.y; y < f.y - g.y + f.height; y++) for (let x = f.x - g.x; x < f.x - g.x + f.width; x++) put(x, y, 70, 160, 70);
  }
  const [ax, ay] = [area.x - g.x, area.y - g.y];
  for (let x = ax; x < ax + area.width; x++) {
    put(x, ay, 200, 60, 60);
    put(x, ay + area.height - 1, 200, 60, 60);
  }
  for (let y = ay; y < ay + area.height; y++) {
    put(ax, y, 200, 60, 60);
    put(ax + area.width - 1, y, 200, 60, 60);
  }
}
const out = path.join(root, 'preview/renders/areas.png');
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`wrote ${out}  ${w}x${h}, ${world.areas.length} areas, ${world.areas.reduce((n, a) => n + a.foundations.length, 0)} foundations`);

if (process.argv.includes('--stats')) {
  // Clear-square supply: greedy non-overlapping same-level squares, as lib/areas/openings.ts claims them.
  const ok = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ok[i] = !world.depth.floor[i] && !grounds.some((d) => isLiquid(d[i]!)) && !objects[i] && !decor[i] ? 1 : 0;
  for (const size of [64, 48, 32, 24, 16, 12]) {
    const used = new Uint8Array(w * h);
    let count = 0;
    for (let y = 0; y + size <= h; y += 4) {
      for (let x = 0; x + size <= w; x += 4) {
        const lv = world.depth.level[y * w + x];
        let good = true;
        for (let j = 0; j < size && good; j++) {
          for (let i = 0; i < size; i++) {
            const k = (y + j) * w + x + i;
            if (!ok[k] || used[k] || world.depth.level[k] !== lv) {
              good = false;
              break;
            }
          }
        }
        if (!good) continue;
        count++;
        for (let j = 0; j < size; j++) used.fill(1, (y + j) * w + x, (y + j) * w + x + size);
      }
    }
    console.log(`clear ${size}x${size} squares: ${count}`);
  }
}
