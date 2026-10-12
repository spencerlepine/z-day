// Rough mockups of forest-density approaches on real terrain (the cached world, no pipeline change), to pick one.
// Each window is a real biome area; four approaches fill it with tree objects drawn as crown rectangles over a foot
// cell (S/M/L single, pair, trio, cluster), edge → core. Left to right: A edge-distance falloff, B seed growth,
// C Poisson spacing, D cellular-automaton core. Under each: its density field (dark 0 → bright 1; red = solid core).
// Stats per panel: trees, tiles of forest that are blocked, and the largest walkable share of the window.
// One image per window → preview/renders/forest-mock-<name>.png
//   node scripts/mock-forests.ts
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { buildWorld } from '../lib/build.ts';
import { createCache } from '../lib/cache.ts';
import { hashAt } from '../lib/random.ts';
import { noise } from '../lib/biome/noise.ts';
import { sampleBiome } from '../lib/biome/voronoi.ts';
import { materialsOf } from '../lib/roads/walk.ts';
import { LIQUIDS } from '../lib/config/biomes/index.ts';
import { SOIL } from '../lib/config/props.ts';

const W = 120;
const H = 80;
const PAD = 24; // field computed this far past the window so edge distances are not cut by it
const S = 3; // pixels per tile
const CORE = 0.6; // density from which the forest is solid
const COVER: Record<string, number> = { forest: 0.5, 'dense-forest': 0.75, taiga: 0.4, plains: 0.12, swamp: 0.25 };
const GROUND: Record<string, number[]> = {
  grass: [122, 154, 82], 'forest-floor': [79, 107, 58], dirt: [138, 111, 74], sand: [210, 189, 126], bog: [74, 90, 58],
  'dead-grass': [163, 154, 88], rock: [138, 138, 138], gravel: [160, 154, 138], snow: [225, 230, 235],
};

interface Cls { name: string; w: number; crown: number; fw: number; fh: number; color: number[] }
const CLS: Record<string, Cls> = {
  S: { name: 'S', w: 1, crown: 2, fw: 1, fh: 1, color: [64, 130, 70] },
  M: { name: 'M', w: 1, crown: 3, fw: 1, fh: 1, color: [48, 112, 66] },
  L: { name: 'L', w: 2, crown: 4, fw: 1, fh: 1, color: [36, 92, 58] },
  pair: { name: 'pair', w: 2, crown: 3, fw: 2, fh: 1, color: [54, 124, 84] },
  trio: { name: 'trio', w: 2, crown: 4, fw: 2, fh: 2, color: [40, 94, 76] },
  cluster: { name: 'cluster', w: 2, crown: 5, fw: 2, fh: 2, color: [28, 70, 52] },
};
type Weights = Record<string, number>;
const weightsAt = (d: number): Weights =>
  d >= CORE ? { cluster: 5, trio: 3, L: 3 } : d >= 0.25 ? { trio: 2, pair: 3, M: 3, L: 1 } : { S: 4, M: 2, pair: 1 };

interface Pass { lo: number; hi: number; prob: number; ring: (d: number) => number; weights: (d: number) => Weights }
const FILL: Pass = { lo: CORE, hi: 2, prob: 1, ring: () => 0, weights: () => ({ S: 1, M: 1 }) };
const TIERED: Pass[] = [
  { lo: CORE, hi: 2, prob: 1, ring: () => 0, weights: weightsAt },
  { lo: 0.25, hi: CORE, prob: 0.35, ring: () => 0, weights: weightsAt },
  { lo: 0.02, hi: 0.25, prob: 0.12, ring: () => 1, weights: weightsAt },
  FILL,
];
const POISSON: Pass[] = [
  { lo: 0.02, hi: 2, prob: 1, ring: (d) => (d >= CORE ? 0 : Math.ceil(4 * (1 - d / CORE))), weights: weightsAt },
  FILL,
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));

// Tiles to the nearest 0 of `mask` (4-neighbour chamfer), 0 on the 0s.
function distIn(mask: Uint8Array, w: number, h: number): Float32Array {
  const d = Float32Array.from(mask, (m) => (m ? 1e3 : 0));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x) d[i] = Math.min(d[i]!, d[i - 1]! + 1);
    if (y) d[i] = Math.min(d[i]!, d[i - w]! + 1);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (x < w - 1) d[i] = Math.min(d[i]!, d[i + 1]! + 1);
    if (y < h - 1) d[i] = Math.min(d[i]!, d[i + w]! + 1);
  }
  return d;
}

interface Win { name: string; x: number; y: number }
interface Terrain { grid: { x: number; y: number; width: number; height: number }; floor: (x: number, y: number) => number; mat: (x: number, y: number) => string }

// A window per biome, centred where the biome runs deepest from any border; plus a forest border.
function windows(t: Terrain): Win[] {
  const { grid } = t;
  const best = new Map<string, { score: number; x: number; y: number }>();
  let border: Win | null = null;
  for (let y = grid.y + PAD + H; y < grid.y + grid.height - PAD - H; y += 8) {
    for (let x = grid.x + PAD + W; x < grid.x + grid.width - PAD - W; x += 8) {
      const s = sampleBiome(x, y);
      let land = 0;
      for (let k = 0; k < 12; k++) {
        const [sx, sy] = [x + (k % 4) * 30 - 45, y + Math.floor(k / 4) * 20 - 20];
        land += t.floor(sx, sy) === 0 && SOIL.includes(t.mat(sx, sy)) ? 1 : 0;
      }
      if (land < 10) continue; // mostly soil: trees stand on nothing else
      const score = Math.min(s.borderDist, 80);
      if (!best.has(s.biome.id) || best.get(s.biome.id)!.score < score) best.set(s.biome.id, { score, x, y });
      if (!border && s.biome.id === 'forest' && s.neighbor && s.neighbor.id !== 'forest' && s.borderDist < 2) border = { name: 'forest-border', x, y };
    }
  }
  const out = Object.keys(COVER).filter((b) => best.has(b)).map((b) => ({ name: b, x: best.get(b)!.x, y: best.get(b)!.y }));
  return border ? [...out, border] : out;
}

type Field = (x: number, y: number, f: number[], cov: number[], w: number, h: number) => Float32Array;
const FIELDS: { label: string; field: Field; passes: Pass[] }[] = [
  {
    label: 'A edge falloff', passes: TIERED,
    field: (_x, _y, f, cov, w, h) => {
      const inside = Uint8Array.from(f, (v, i) => (v > 1 - cov[i]! ? 1 : 0));
      const dist = distIn(inside, w, h);
      return Float32Array.from(dist, (v, i) => (inside[i] ? clamp(v / 10) : 0));
    },
  },
  {
    label: 'B seed growth', passes: TIERED,
    field: (ox, oy, _f, cov, w, h) => {
      const d = new Float32Array(w * h);
      const G = 16;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const wx = ox + x;
        const wy = oy + y;
        let best = 0;
        for (let gy = Math.floor(wy / G) - 1; gy <= Math.floor(wy / G) + 1; gy++) for (let gx = Math.floor(wx / G) - 1; gx <= Math.floor(wx / G) + 1; gx++) {
          if (hashAt('mockf:seed', gx, gy) >= Math.min(1, cov[y * w + x]! * 1.6)) continue;
          const sx = (gx + hashAt('mockf:sx', gx, gy)) * G;
          const sy = (gy + hashAt('mockf:sy', gx, gy)) * G;
          const r = (6 + hashAt('mockf:r', gx, gy) * 10) * (0.6 + cov[y * w + x]!);
          best = Math.max(best, 1 - Math.hypot(wx - sx, wy - sy) / r);
        }
        d[y * w + x] = clamp(best * (0.8 + 0.4 * noise('mockf:wobble').fbm(wx / 6, wy / 6)));
      }
      return d;
    },
  },
  {
    label: 'C poisson spacing', passes: POISSON,
    field: (_x, _y, f, cov, _w, _h) => Float32Array.from(f, (v, i) => clamp((v - (1 - cov[i]!)) / (cov[i]! * 0.5))),
  },
  {
    label: 'D automaton core', passes: TIERED,
    field: (_x, _y, f, cov, w, h) => {
      let m = Uint8Array.from(f, (v, i) => (v > 1 - cov[i]! ? 1 : 0));
      for (let it = 0; it < 4; it++) {
        const n = new Uint8Array(w * h);
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          let c = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) c += m[(y + dy) * w + x + dx]!;
          n[y * w + x] = m[y * w + x] ? (c >= 4 ? 1 : 0) : c >= 5 ? 1 : 0;
        }
        m = n;
      }
      const inD = distIn(m, w, h);
      const outD = distIn(Uint8Array.from(m, (v) => (v ? 0 : 1)), w, h);
      return Float32Array.from(m, (v, i) => (v ? clamp(inD[i]! / 8) : 0.25 * clamp(1 - outD[i]! / 6)));
    },
  },
];

// Random-sequential packing of tree objects: each pass visits tiles in hashed order, drops a weighted class
// whose foot cells are free and ring tiles clear. `d` and `ok` are over the window.
function pack(d: Float32Array, ok: Uint8Array, passes: Pass[], salt: string) {
  const foot = new Uint8Array(W * H);
  const placed: { c: Cls; x: number; y: number }[] = [];
  const order = Array.from({ length: W * H }, (_, i) => i).sort((a, b) => hashAt(`${salt}:o`, a % W, (a / W) | 0) - hashAt(`${salt}:o`, b % W, (b / W) | 0));
  passes.forEach((p, pi) => {
    for (const i of order) {
      const x = i % W;
      const y = (i / W) | 0;
      const dd = d[(y + PAD) * (W + 2 * PAD) + x + PAD]!;
      if (dd < p.lo || dd >= p.hi || hashAt(`${salt}:p${pi}`, x, y) >= p.prob) continue;
      const wt = p.weights(dd);
      const total = Object.values(wt).reduce((a, b) => a + b, 0);
      let roll = hashAt(`${salt}:k${pi}`, x, y) * total;
      const key = Object.keys(wt).find((k) => (roll -= wt[k]!) < 0) ?? Object.keys(wt)[0]!;
      const c = CLS[key]!;
      const ring = p.ring(dd);
      let fits = x + c.fw <= W && y + c.fh <= H;
      for (let fy = -ring; fits && fy < c.fh + ring; fy++) for (let fx = -ring; fits && fx < c.fw + ring; fx++) {
        const tx = x + fx;
        const ty = y + fy;
        const inside = fx >= 0 && fx < c.fw && fy >= 0 && fy < c.fh;
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) { if (inside) fits = false; continue; }
        if (foot[ty * W + tx] || (inside && !ok[ty * W + tx])) fits = false;
      }
      if (!fits) continue;
      for (let fy = 0; fy < c.fh; fy++) for (let fx = 0; fx < c.fw; fx++) foot[(y + fy) * W + x + fx] = 1;
      placed.push({ c, x, y });
    }
  });
  return { placed, foot };
}

// Largest walkable component of the window as a share of its open tiles; `blocked` = foot cells + unwalkable.
function largestOpen(blocked: Uint8Array): number {
  const seen = new Uint8Array(W * H);
  let best = 0;
  let open = 0;
  for (let s = 0; s < W * H; s++) {
    if (blocked[s]) continue;
    open++;
    if (seen[s]) continue;
    const stack = [s];
    seen[s] = 1;
    let n = 0;
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= W * H || blocked[j] || seen[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    best = Math.max(best, n);
  }
  return open ? best / open : 0;
}

const { grid, depth } = buildWorld(createCache());
const mats = materialsOf(grid);
const matAt = (x: number, y: number) => mats[(y - grid.y) * grid.width + x - grid.x]!;
const t: Terrain = { grid, floor: (x, y) => depth.floor[(y - depth.y) * depth.width + x - depth.x]!, mat: matAt };

const dir = path.resolve(import.meta.dirname, '../preview/renders');
fs.mkdirSync(dir, { recursive: true });
for (const win of windows(t)) {
  const ox = win.x - W / 2 - PAD;
  const oy = win.y - H / 2 - PAD;
  const fw = W + 2 * PAD;
  const fh = H + 2 * PAD;
  const fn = noise('mockf:forest');
  const f: number[] = [];
  const cov: number[] = [];
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    f.push(fn.field(ox + x, oy + y, 30));
    cov.push(COVER[sampleBiome(ox + x, oy + y).biome.id] ?? 0.1);
  }
  const ok = new Uint8Array(W * H);
  const terrain = new Uint8Array(W * H); // 1 = unwalkable ground (water / void)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wx = ox + PAD + x;
    const wy = oy + PAD + y;
    const bad = t.floor(wx, wy) !== 0 || LIQUIDS.includes(matAt(wx, wy));
    terrain[y * W + x] = bad ? 1 : 0;
    ok[y * W + x] = bad || !SOIL.includes(matAt(wx, wy)) ? 0 : 1; // trees stand on soil only, as the props rules do
  }

  const png = new PNG({ width: 4 * W * S, height: (H + H * 0.6) * S + 8 });
  png.data.fill(20);
  const px = (x: number, y: number, c: number[]) => {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
    const i = (y * png.width + x) * 4;
    png.data[i] = c[0]!; png.data[i + 1] = c[1]!; png.data[i + 2] = c[2]!; png.data[i + 3] = 255;
  };
  const rect = (x0: number, y0: number, w: number, h: number, c: number[]) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) px(x, y, c);
  };
  const stats: string[] = [];
  FIELDS.forEach((a, ai) => {
    const d = a.field(ox, oy, f, cov, fw, fh);
    const { placed, foot } = pack(d, ok, a.passes, `mockf:${win.name}:${a.label}`);
    const bx = ai * W * S;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = ox + PAD + x;
      const wy = oy + PAD + y;
      rect(bx + x * S, y * S, S, S, terrain[y * W + x] ? [58, 110, 165] : (GROUND[matAt(wx, wy)] ?? [136, 136, 136]));
    }
    for (const p of [...placed].sort((a1, b1) => a1.y + a1.c.fh - (b1.y + b1.c.fh))) {
      const bottom = p.y + p.c.fh;
      rect(bx + p.x * S, (bottom - p.c.crown) * S, p.c.w * S, p.c.crown * S, p.c.color);
      rect(bx + p.x * S, p.y * S, p.c.fw * S, p.c.fh * S, p.c.color.map((v) => v * 0.55));
    }
    const hy = H * S + 8;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const v = d[(y + PAD) * fw + x + PAD]!;
      rect(bx + x * S / 2 + (W * S) / 4, hy + (y * S) / 2, S / 2 + 1, S / 2 + 1, v >= CORE ? [200, 60, 50] : [v * 255, v * 255, v * 255]);
    }
    const blocked = Uint8Array.from(terrain, (v, i) => (v || foot[i] ? 1 : 0));
    let forestTiles = 0;
    let forestBlocked = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y + PAD) * fw + x + PAD]! < 0.02 || terrain[y * W + x]) continue;
      forestTiles++;
      forestBlocked += foot[y * W + x]!;
    }
    stats.push(`${a.label}: ${placed.length} trees, ${(100 * forestBlocked / Math.max(1, forestTiles)).toFixed(0)}% of forest blocked, largest walkable ${(100 * largestOpen(blocked)).toFixed(0)}%`);
  });
  const file = path.join(dir, `forest-mock-${win.name}.png`);
  fs.writeFileSync(file, PNG.sync.write(png));
  console.log(`${win.name} @ ${win.x},${win.y} → ${path.relative(process.cwd(), file)}\n  ${stats.join('\n  ')}`);
}
