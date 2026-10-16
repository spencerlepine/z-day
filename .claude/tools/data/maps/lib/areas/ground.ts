// Paints the area's planned ground (Canvas.ground: tile -> material — patches, roads, paths) into the
// ground layers and re-autotiles round it, as the world's roads are (lib/roads/paint.ts). A planned material
// replaces whatever the biome laid (a gravel yard is dug into grass, so the grass edges draw over it).
// Runs before anything is stamped on `structures`, so no tile under a fence or prop is skipped.
import { paintGround, removeSlivers } from '../biome/autotile.ts';
import { materialsOf } from '../roads/walk.ts';
import { addSheet } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import type { Grid } from '../types.ts';

function paintPlanned(c: Canvas): number {
  if (!c.ground.size) return 0;
  const { x, y, width: w, height: h } = c.area;
  const grid: Grid = {
    x,
    y,
    width: w,
    height: h,
    tilesets: [],
    layers: [{ name: 'ground-base', data: c.base }, { name: 'ground-underlay', data: c.under }, { name: 'ground-overlay', data: c.over }],
  };
  const m = materialsOf(grid);
  const changed = new Uint8Array(w * h);
  for (const [t, material] of c.ground) {
    if (m[t] === material) continue;
    m[t] = material;
    changed[t] = 1;
  }
  const pad = 1;
  const win = { w: w + 2 * pad, h: h + 2 * pad, pad, m: new Array<string>((w + 2 * pad) * (h + 2 * pad)) };
  for (let j = 0; j < win.h; j++) {
    for (let i = 0; i < win.w; i++) win.m[j * win.w + i] = m[Math.min(h - 1, Math.max(0, j - pad)) * w + Math.min(w - 1, Math.max(0, i - pad))];
  }
  removeSlivers(win);
  const fresh = { base: new Array<number>(w * h).fill(0), underlay: new Array<number>(w * h).fill(0), overlay: new Array<number>(w * h).fill(0) };
  paintGround(grid, win, fresh);
  for (let t = 0; t < w * h; t++) {
    const [tx, ty] = [t % w, Math.floor(t / w)];
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) near = !!changed[Math.min(h - 1, Math.max(0, ty + dy)) * w + Math.min(w - 1, Math.max(0, tx + dx))];
    if (!near || c.objects[t]) continue;
    [c.base[t], c.under[t], c.over[t]] = [fresh.base[t], fresh.underlay[t], fresh.overlay[t]];
  }
  for (const material of new Set(c.ground.values())) addSheet(c, material);
  return c.ground.size;
}

export { paintPlanned };
