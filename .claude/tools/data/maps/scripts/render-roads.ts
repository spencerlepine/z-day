// Debug render of the road network over the world's topology: preview/renders/roads.png, 3 px a tile.
// Reads preview/world.json (run `npm run regen:maps` first).
//   ground   grey by level (lighter = higher), blue water, black blocked art / pond floors
//   routes   tier 0 natural white dots, 1 path orange, 2 track yellow, 3 road light grey, 4 highway red;
//            branches pink, area-to-area green (dotted while undrawn); a partial route's undrawn stretch
//            as natural; the keep-clear band washed magenta
//   cells    a small cross at each biome cell's centroid
//   areas    each overworld area outlined white
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { getLayer } from '../lib/world.ts';
import { groundMaterialOf } from '../lib/tiles.ts';
import { LIQUIDS } from '../lib/config/biomes/index.ts';
import { AREAS_DIR } from '../lib/paths.ts';
import type { Depth, Grid, Roads } from '../lib/types.ts';

const S = 3;
const root = path.resolve(import.meta.dirname, '..');
const world = JSON.parse(fs.readFileSync(path.join(root, 'preview/world.json'), 'utf-8')) as { terrain: Grid; depth: Depth; roads: Roads };
const { terrain: grid, depth, roads } = world;
const { width: w, height: h } = grid;
const png = new PNG({ width: w * S, height: h * S });

const set = (px: number, py: number, [r, g, b]: number[]) => {
  if (px < 0 || py < 0 || px >= w * S || py >= h * S) return;
  const k = (py * w * S + px) * 4;
  png.data[k] = r!;
  png.data[k + 1] = g!;
  png.data[k + 2] = b!;
  png.data[k + 3] = 255;
};
const tile = (i: number, color: number[], inset = 0) => {
  const x = i % w;
  const y = (i - x) / w;
  for (let dy = inset; dy < S - inset; dy++) for (let dx = inset; dx < S - inset; dx++) set(x * S + dx, y * S + dy, color);
};

const base = getLayer(grid, 'ground-base')!.data;
const overlay = getLayer(grid, 'ground-overlay')!.data;
const underlay = getLayer(grid, 'ground-underlay')!.data;
const objects = getLayer(grid, 'objects')!.data;
const decor = getLayer(grid, 'ground-decor')!.data;
const ROAD_TINT: Record<string, number[]> = { 'dirt-path': [196, 140, 80], 'dirt-road': [214, 190, 90], 'paved-road': [215, 215, 220], sidewalk: [140, 200, 230], 'dock-plank': [150, 90, 50] };
for (let i = 0; i < w * h; i++) {
  const mats = [overlay[i], underlay[i], base[i]].map((g) => (g ? groundMaterialOf(g) : null));
  const top = mats.find((m) => m && ROAD_TINT[m]);
  const lv = depth.level[i]!;
  let c = [70 + lv * 28, 76 + lv * 28, 70 + lv * 26];
  if (mats.some((m) => LIQUIDS.includes(m)) && !top) c = [50, 90, 150];
  if (depth.floor[i] || (objects[i] && !decor[i])) c = [20, 18, 24];
  if (decor[i]) c = [255, 230, 0];
  if (roads.reserved[i]) c = c.map((v, k) => Math.round(v * 0.7 + [255, 60, 200][k]! * 0.3));
  tile(i, c);
}

const TIER = [[255, 255, 255], [255, 140, 40], [255, 225, 60], [230, 230, 235], [255, 50, 50]];
for (const r of [...roads.routes].sort((a, b) => a.tier - b.tier)) {
  r.path.forEach((t, k) => {
    const drawn = r.tier > 0 && k >= r.span[0] && k <= r.span[1];
    if (!drawn) {
      if (k % 3 === 0) tile(t, r.kind === 'area' ? [125, 255, 154] : TIER[0]!, 1);
      return;
    }
    tile(t, r.kind === 'area' ? [125, 255, 154] : r.kind === 'branch' ? [255, 120, 200] : TIER[r.tier]!, 0);
  });
}
for (const c of roads.cells) {
  for (let d = -6; d <= 6; d++) {
    set(c.x * S + d, c.y * S, [0, 255, 255]);
    set(c.x * S, c.y * S + d, [0, 255, 255]);
  }
}

for (const f of fs.readdirSync(AREAS_DIR).filter((f) => f.endsWith('_overworld.json'))) {
  const m = JSON.parse(fs.readFileSync(path.join(AREAS_DIR, f), 'utf-8'));
  const [x0, y0] = [(m.globalPosistion.x - grid.x) * S, (m.globalPosistion.y - grid.y) * S];
  for (let d = 0; d < m.width * S; d++) [y0, y0 + m.height * S - 1].forEach((y) => set(x0 + d, y, [255, 255, 255]));
  for (let d = 0; d < m.height * S; d++) [x0, x0 + m.width * S - 1].forEach((x) => set(x, y0 + d, [255, 255, 255]));
}

const out = path.join(root, 'preview/renders/roads.png');
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`wrote ${out}  ${JSON.stringify(roads.stats)}`);
