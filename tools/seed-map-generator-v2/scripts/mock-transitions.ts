// Quick mockups of transition-zone SHAPES on bare squares (no terrain, no map algorithm), to compare ideas fast.
// Five variants × three area sizes → preview/renders/transition-mock-<n>.png, one image per variant.
//   node scripts/mock-transitions.ts
// The idea they all share is fog of war: the middle of an area is clear (and holds the buildings), and the
// likelihood of a zone rises toward the border. Every zone touches the border (no gap behind it).
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { hashAt } from '../lib/random.ts';

const S = 4; // pixels per tile
const AREAS = [
  { w: 100, h: 100 },
  { w: 140, h: 140 },
  { w: 160, h: 120 },
];

type Mask = Uint8Array;
interface Area {
  w: number;
  h: number;
  seed: string;
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 0 in the middle, 1 at the border (a blend of square and round distance, so corners fog up a bit sooner).
function radius(a: Area, x: number, y: number): number {
  const [dx, dy] = [Math.abs(x + 0.5 - a.w / 2) / (a.w / 2), Math.abs(y + 0.5 - a.h / 2) / (a.h / 2)];
  return Math.min(1, Math.max(dx, dy) * 0.65 + Math.hypot(dx, dy) * 0.35);
}

// The fog: how likely the border-ward part of the area is to be a zone.
const fog = (r: number): number => smooth(0.3, 1, r) ** 1.35;

function vnoise(seed: string, x: number, y: number, scale: number): number {
  const [fx, fy] = [x / scale, y / scale];
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const [tx, ty] = [smooth(0, 1, fx - x0), smooth(0, 1, fy - y0)];
  const [a, b, c, d] = [hashAt(seed, x0, y0), hashAt(seed, x0 + 1, y0), hashAt(seed, x0, y0 + 1), hashAt(seed, x0 + 1, y0 + 1)];
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * ty;
}

// Keeps only the zone tiles that connect to the border, and drops pieces under `min` tiles.
function anchored(a: Area, mask: Mask, min = 40): Mask {
  const out = new Uint8Array(mask.length);
  const seen = new Uint8Array(mask.length);
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const piece = [s];
    seen[s] = 1;
    let touches = false;
    for (let i = 0; i < piece.length; i++) {
      const t = piece[i]!;
      const [x, y] = [t % a.w, Math.floor(t / a.w)];
      if (x === 0 || y === 0 || x === a.w - 1 || y === a.h - 1) touches = true;
      for (const n of [x > 0 ? t - 1 : -1, x < a.w - 1 ? t + 1 : -1, y > 0 ? t - a.w : -1, y < a.h - 1 ? t + a.w : -1]) {
        if (n >= 0 && mask[n] && !seen[n]) {
          seen[n] = 1;
          piece.push(n);
        }
      }
    }
    if (touches && piece.length >= min) for (const t of piece) out[t] = 1;
  }
  return out;
}

const each = (a: Area, fn: (x: number, y: number, i: number) => void) => {
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) fn(x, y, y * a.w + x);
};

// 1 — fog noise: soft noise against the fog level. Ragged, organic coastlines that thicken outward.
function fogNoise(a: Area): Mask {
  const m = new Uint8Array(a.w * a.h);
  each(a, (x, y, i) => {
    const n = 0.65 * vnoise(`${a.seed}:n1`, x, y, 13) + 0.35 * vnoise(`${a.seed}:n2`, x, y, 5);
    const v = Math.min(1, Math.max(0, (n - 0.5) * 1.7 + 0.5));
    m[i] = v < fog(radius(a, x, y)) ? 1 : 0;
  });
  return anchored(a, m);
}

// 2 — Voronoi fog: seed points scattered with density rising toward the border (big sparse cells in the clear
// middle, small crowded ones at the rim); each cell is a zone with the fog's odds at its seed. Chunky,
// faceted shapes that always end flush on the border, since the rim cells are tiny and nearly all zone.
function voronoi(a: Area): Mask {
  const want = Math.round((a.w * a.h) / 110);
  const seeds: { x: number; y: number; zone: boolean }[] = [];
  for (let t = 0; t < 4000 && seeds.length < want; t++) {
    const [x, y] = [hashAt(`${a.seed}:vx`, t, 0) * a.w, hashAt(`${a.seed}:vy`, t, 0) * a.h];
    const r = radius(a, x, y);
    if (hashAt(`${a.seed}:va`, t, 0) < 0.08 + 0.92 * r ** 2.2) seeds.push({ x, y, zone: hashAt(`${a.seed}:vz`, t, 0) < fog(r) * 1.1 });
  }
  const m = new Uint8Array(a.w * a.h);
  each(a, (x, y, i) => {
    let best = Infinity;
    let zone = false;
    for (const sd of seeds) {
      const d = (x + 0.5 - sd.x) ** 2 + (y + 0.5 - sd.y) ** 2;
      if (d < best) [best, zone] = [d, sd.zone];
    }
    m[i] = zone ? 1 : 0;
  });
  return anchored(a, m, 20);
}

// 3 — blobs run to the border: round blobs placed with the fog's odds (more near the rim), then each is
// extruded straight to its nearest border so nothing is left behind it. Reads as landmarks with tails.
function blobs(a: Area): Mask {
  const scale = Math.sqrt(a.w * a.h) / 100;
  const balls: { x: number; y: number; r: number }[] = [];
  for (let t = 0; t < 600 && balls.length < Math.round(a.w * a.h / 900); t++) {
    const [x, y] = [hashAt(`${a.seed}:bx`, t, 0) * a.w, hashAt(`${a.seed}:by`, t, 0) * a.h];
    if (hashAt(`${a.seed}:ba`, t, 0) < fog(radius(a, x, y)) * 0.9) balls.push({ x, y, r: (5 + hashAt(`${a.seed}:br`, t, 0) * 9) * scale });
  }
  const m = new Uint8Array(a.w * a.h);
  each(a, (x, y, i) => {
    let f = 0;
    for (const b of balls) {
      const d = Math.hypot(x - b.x, y - b.y) / b.r;
      if (d < 1) f += (1 - d * d) ** 2;
    }
    m[i] = f > 0.25 ? 1 : 0;
  });
  const out = new Uint8Array(m);
  each(a, (x, y, i) => {
    if (!m[i]) return;
    const [dl, dr, dt, db] = [x, a.w - 1 - x, y, a.h - 1 - y];
    const near = Math.min(dl, dr, dt, db);
    if (near === dl) for (let k = 0; k <= x; k++) out[y * a.w + k] = 1;
    else if (near === dr) for (let k = x; k < a.w; k++) out[y * a.w + k] = 1;
    else if (near === dt) for (let k = 0; k <= y; k++) out[k * a.w + x] = 1;
    else for (let k = y; k < a.h; k++) out[k * a.w + x] = 1;
  });
  return anchored(a, out);
}

// 4 — perimeter lobes: a smooth 1D noise walked along each side sets how deep a shelf reaches there. Corners
// get Ls where two sides' shelves meet. Calm, rounded, and the depth swells in places like a tide line.
function lobes(a: Area): Mask {
  const m = new Uint8Array(a.w * a.h);
  const sides = [
    { len: a.w, depth: a.h / 2, at: (x: number, y: number) => ({ u: x, d: y }) },
    { len: a.w, depth: a.h / 2, at: (x: number, y: number) => ({ u: x, d: a.h - 1 - y }) },
    { len: a.h, depth: a.w / 2, at: (x: number, y: number) => ({ u: y, d: x }) },
    { len: a.h, depth: a.w / 2, at: (x: number, y: number) => ({ u: y, d: a.w - 1 - x }) },
  ];
  const reach = sides.map((s, k) => Array.from({ length: s.len }, (_, u) => {
    const n = 0.7 * vnoise(`${a.seed}:l${k}a`, u, 0, 22) + 0.3 * vnoise(`${a.seed}:l${k}b`, u, 0, 7);
    return Math.max(0, (n - 0.38) / 0.62) ** 1.2 * s.depth * 0.9;
  }));
  each(a, (x, y, i) => {
    sides.forEach((s, k) => {
      const { u, d } = s.at(x, y);
      if (d < reach[k]![u]!) m[i] = 1;
    });
  });
  return anchored(a, m);
}

// 5 — funnels: 2–4 gates along the border, each a flared mouth that narrows as it goes in (wide at the
// edge, thin toward the clear middle), some pinched, some flared. The most "path leading in" of the five.
function funnels(a: Area): Mask {
  const m = new Uint8Array(a.w * a.h);
  const count = 2 + Math.floor(hashAt(`${a.seed}:fk`, 0, 0) * 3);
  const gates = Array.from({ length: count }, (_, g) => {
    const side = Math.floor(hashAt(`${a.seed}:fs`, g, 0) * 4);
    const len = side < 2 ? a.w : a.h;
    return {
      side,
      uc: (0.12 + 0.76 * hashAt(`${a.seed}:fu`, g, 0)) * len,
      mouth: (0.07 + 0.1 * hashAt(`${a.seed}:fw`, g, 0)) * len,
      depth: (0.3 + 0.45 * hashAt(`${a.seed}:fd`, g, 0)) * (side < 2 ? a.h : a.w) / 2,
      shape: 0.7 + 1.5 * hashAt(`${a.seed}:fp`, g, 0),
    };
  });
  each(a, (x, y, i) => {
    for (const g of gates) {
      const [uu, dd] = g.side === 0 ? [x, y] : g.side === 1 ? [x, a.h - 1 - y] : g.side === 2 ? [y, x] : [y, a.w - 1 - x];
      if (dd >= g.depth) continue;
      const wobble = (vnoise(`${a.seed}:fn`, uu, dd, 6) - 0.5) * 4;
      if (Math.abs(uu - g.uc) < g.mouth * (1 - dd / g.depth) ** g.shape + wobble + 1.5) m[i] = 1;
    }
  });
  return anchored(a, m, 30);
}

const VARIANTS: [string, (a: Area) => Mask][] = [
  ['fog noise', fogNoise],
  ['voronoi fog', voronoi],
  ['blobs to border', blobs],
  ['perimeter lobes', lobes],
  ['funnels', funnels],
];

// A 3×5 digit, for numbering the images.
const FONT: Record<string, string> = {
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001111001111',
  '4': '101101111001001',
  '5': '111100111001111',
};

function render(variant: number, make: (a: Area) => Mask): string {
  const gap = 24;
  const width = AREAS.reduce((s, a) => s + a.w * S + gap, gap);
  const height = Math.max(...AREAS.map((a) => a.h)) * S + 2 * gap + 12 * S;
  const png = new PNG({ width, height });
  const put = (x: number, y: number, r: number, g: number, b: number, alpha = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const o = (y * width + x) * 4;
    png.data[o] = png.data[o]! * (1 - alpha) + r * alpha;
    png.data[o + 1] = png.data[o + 1]! * (1 - alpha) + g * alpha;
    png.data[o + 2] = png.data[o + 2]! * (1 - alpha) + b * alpha;
    png.data[o + 3] = 255;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, 22, 22, 26);
  const digit = FONT[String(variant)]!;
  for (let i = 0; i < 15; i++) if (digit[i] === '1') for (let py = 0; py < 3 * 4; py++) for (let px = 0; px < 3 * 4; px++) put(gap + (i % 3) * 12 + px, gap / 2 + Math.floor(i / 3) * 12 + py, 255, 255, 255);

  let ox = gap;
  const oy = gap + 12 * S;
  for (const [n, spec] of AREAS.entries()) {
    const a: Area = { ...spec, seed: `mock:${n}` };
    const mask = make(a);
    const inZone = (x: number, y: number) => x >= 0 && y >= 0 && x < a.w && y < a.h && mask[y * a.w + x] === 1;
    // The fog: lighter in the clear middle, darker toward the rim; a few boxes for buildings in the middle.
    each(a, (x, y) => {
      const r = radius(a, x, y);
      const k = 1 - 0.6 * smooth(0.15, 1, r);
      for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) put(ox + x * S + px, oy + y * S + py, 98 * k, 128 * k, 90 * k);
    });
    for (let b = 0; b < 7; b++) {
      const [bw, bh] = [5 + Math.floor(hashAt(`${a.seed}:bw`, b, 0) * 8), 4 + Math.floor(hashAt(`${a.seed}:bh`, b, 0) * 6)];
      const [bx, by] = [Math.floor(a.w * (0.3 + 0.4 * hashAt(`${a.seed}:bx`, b, 1)) - bw / 2), Math.floor(a.h * (0.3 + 0.4 * hashAt(`${a.seed}:by`, b, 1)) - bh / 2)];
      for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) put(ox + x * S + px, oy + y * S + py, 170, 160, 150, 0.8);
    }
    each(a, (x, y) => {
      if (!inZone(x, y)) return;
      for (let py = 0; py < S; py++) {
        for (let px = 0; px < S; px++) {
          const edge = (py === 0 && !inZone(x, y - 1)) || (py === S - 1 && !inZone(x, y + 1)) || (px === 0 && !inZone(x - 1, y)) || (px === S - 1 && !inZone(x + 1, y));
          if (edge) put(ox + x * S + px, oy + y * S + py, 255, 212, 0);
          else put(ox + x * S + px, oy + y * S + py, 255, 212, 0, 0.42);
        }
      }
    });
    for (let x = 0; x < a.w * S; x++) for (const y of [0, a.h * S - 1]) put(ox + x, oy + y, 255, 255, 255, 0.55);
    for (let y = 0; y < a.h * S; y++) for (const x of [0, a.w * S - 1]) put(ox + x, oy + y, 255, 255, 255, 0.55);
    ox += a.w * S + gap;
  }
  const out = path.join(import.meta.dirname, `../preview/renders/transition-mock-${variant}.png`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, PNG.sync.write(png));
  return out;
}

for (const [i, [name, make]] of VARIANTS.entries()) console.log(`${i + 1} ${name}: ${render(i + 1, make)}`);
