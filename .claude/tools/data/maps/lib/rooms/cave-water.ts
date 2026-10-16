// The `cave` builder's water (phase 6 of the indoor v2 plan, .dev/indoor-v2), by root role: the underground
// river's channel with its fords, or the frozen lake's / cenote's lake in the largest chamber. Only the cells are
// marked LIQUID here; the liquid's art is phase 9 (flooring). Rolls: the builder's stream and hashAt.
import type { Random } from '../random.ts';
import type { CaveKnobs } from '../config/rooms.ts';
import type { CaveGrid } from './cave-shape.ts';
import { hashAt } from '../random.ts';
import { FLOOR, LIQUID, ROCK } from './plan.ts';
import { N4, chambersOf, clearanceOf, components, fitPillars, pillarsOf, thinWalls } from './cave-shape.ts';

// 1D value noise in [0,1) along t (smoothstep between integer knots).
function noise1(salt: number, t: number): number {
  const t0 = Math.floor(t);
  const f = t - t0;
  const s = f * f * (3 - 2 * f);
  return hashAt(salt, t0, 0) * (1 - s) + hashAt(salt, t0 + 1, 0) * s;
}

// The underground river: a channel `width` wide down the map (across its long, east-west axis), swaying with
// noise, LIQUID from the top border to the bottom one, through floor and rock alike (so it splits the cave). Then
// `fords` crossings 2 rows tall turn back to floor, each where the channel has floor both sides, preferring rows
// that join two floor regions, spread down the channel.
function carveRiver(g: CaveGrid, k: CaveKnobs, rng: Random, salt: number): void {
  const water = k.water;
  if (!water || water.kind !== 'river') return;
  const { w, h, cell } = g;
  const width = rng.int(water.width.min, water.width.max);
  const sway = water.wander * width;
  const top = k.border.top;
  const bottom = h - k.border.side - 1;
  const span: [number, number][] = [];
  let prev = -1;
  for (let y = top; y <= bottom; y++) {
    const cx = Math.round(w / 2 - width / 2 + (noise1(salt, y / 9) - 0.5) * 2 * sway);
    const a = prev < 0 ? cx : Math.min(cx, prev);
    const b = (prev < 0 ? cx : Math.max(cx, prev)) + width - 1;
    span[y] = [a, b];
    for (let x = a; x <= b; x++) (cell[y * w + x] = LIQUID), (g.tunnel[y * w + x] = 0);
    prev = cx;
  }
  // Rock the channel left too thin (under 3 rows between it and floor) or in specks turns to floor.
  fitPillars(g, k, true);
  thinWalls(g);
  const fords: number[] = [];
  for (let f = 0; f < water.fords; f++) {
    const regions = components(w, h, (i) => cell[i] === FLOOR);
    const regionOf = new Int32Array(w * h).fill(-1);
    regions.forEach((r, n) => r.forEach((i) => (regionOf[i] = n)));
    let best = -1;
    let bestScore = -Infinity;
    for (let y = top; y < bottom; y++) {
      if (fords.some((o) => Math.abs(o - y) < 4)) continue;
      const rows = [y, y + 1];
      if (!rows.every((r) => span[r] && cell[r * w + span[r][0] - 1] === FLOOR && cell[r * w + span[r][1] + 1] === FLOOR)) continue;
      if (!rows.every((r) => [...Array(span[r][1] - span[r][0] + 1)].some((_, n) => cell[r * w + span[r][0] + n] === LIQUID))) continue;
      const left = regionOf[y * w + span[y][0] - 1];
      const right = regionOf[y * w + span[y][1] + 1];
      const target = top + ((f + 1) * (bottom - top)) / (water.fords + 1);
      const score = (left !== right ? 1000 : 0) - Math.abs(y - target);
      if (score > bestScore) [best, bestScore] = [y, score];
    }
    if (best < 0) break;
    fords.push(best);
    for (const r of [best, best + 1]) for (let x = span[r][0]; x <= span[r][1]; x++) if (cell[r * w + x] === LIQUID) cell[r * w + x] = FLOOR;
  }
  // Floor pockets the channel cut off and no ford reached, under minRegion, fill (a bigger one fails verify).
  const regions = components(w, h, (i) => cell[i] === FLOOR);
  for (const r of regions.slice(1)) if (r.length < k.minRegion) for (const i of r) cell[i] = ROCK;
  thinWalls(g);
}

// The lake (frozen lake, cenote): the lowest `share` of the largest chamber's cells (by y) turns to LIQUID, except
// the `shore` cells of floor kept between it and the rock; opened, its largest blob kept, lone tips pruned.
function carveLake(g: CaveGrid, k: CaveKnobs): void {
  const water = k.water;
  if (!water || water.kind !== 'lake') return;
  const { w, h, cell } = g;
  // Pillars stand in the lake as islands: they don't shrink the chamber or the shore.
  const bare = Uint8Array.from(cell);
  for (const p of pillarsOf(g, k)) for (const i of p) bare[i] = FLOOR;
  const { label, count } = chambersOf(bare, w, h, k);
  if (!count) return;
  const size = new Int32Array(count);
  for (let i = 0; i < w * h; i++) if (label[i] >= 0) size[label[i]]++;
  const big = size.indexOf(Math.max(...size));
  const cells = [...label.keys()].filter((i) => label[i] === big).sort((a, b) => b - a);
  const cut = Math.floor(cells[Math.min(cells.length - 1, Math.floor(water.share * cells.length))] / w);
  const clr = clearanceOf(bare, w, h);
  const want = new Uint8Array(w * h);
  for (const i of cells) if (Math.floor(i / w) >= cut && clr[i] > water.shore && cell[i] === FLOOR) want[i] = 1;
  // Opening (erode, then grow back inside `want`) drops the thin arms, then the largest blob is the lake.
  const inner = Uint8Array.from(want, (v, i) => (v && N4.every(([dx, dy]) => want[i + dy * w + dx]) ? 1 : 0));
  const open = Uint8Array.from(want, (v, i) => (v && (inner[i] || N4.some(([dx, dy]) => inner[i + dy * w + dx])) ? 1 : 0));
  const lake = new Set(components(w, h, (i) => open[i] === 1)[0] ?? []);
  // Lone tips (under 2 lake neighbours) go back to shore.
  for (let pruned = true; pruned; ) {
    pruned = false;
    for (const i of lake) if (N4.filter(([dx, dy]) => lake.has(i + dy * w + dx)).length < 2) pruned = lake.delete(i);
  }
  for (const i of lake) cell[i] = LIQUID;
}

export { carveLake, carveRiver };
