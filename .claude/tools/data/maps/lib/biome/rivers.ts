// Rivers: each cell of a `riverSource` biome sends 1-3 meandering polylines out from its feature point,
// in warped space (so a river always starts inside its lake and wobbles like the biome borders). A tile
// is river if it is within half the local width of a segment, plus a little bank noise.
//
// Still a pure function of (WORLD_SEED, x, y): rivers are built per source cell from positional hashes,
// lazily, into a bucket index — querying tiles in any order gives the same rivers.
import { hashAt, saltId } from '../random.ts';
import { valueNoise, noise } from './noise.ts';
import { cellAt } from './voronoi.ts';
import { WORLD, RIVERS } from '../config/biomes/index.ts';

type Params = typeof RIVERS;
interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  wa: number;
  wb: number;
}
interface Point {
  x: number;
  y: number;
  w: number;
  theta?: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const range = ([a, b]: readonly number[] | number[], t: number): number => lerp(a, b, t);
const TURN = saltId('river:turn');
const BANK = saltId('river:bank');

// Most any river can reach from its source, for the generation radius and the bucket padding.
const MAX_LEN = RIVERS.reach + RIVERS.length[1] * (1 + RIVERS.branchLenScale);
const MAX_HALF_WIDTH = RIVERS.wideWidth[1] / 2;
const PAD = MAX_HALF_WIDTH + RIVERS.bankAmp + 1;
const GEN_RADIUS = Math.ceil((1.25 * MAX_LEN) / WORLD.cellSize) + 1;

const buckets = new Map<string, Segment[]>(); // "bx,by" → segments that can cover a point in that bucket
const generated = new Set<string>(); // source cells already built
const ensured = new Set<string>(); // buckets whose nearby source cells are all built

const bucketKey = (bx: number, by: number): string => `${bx},${by}`;

function insert(seg: Segment): void {
  const s = RIVERS.bucketSize;
  const x0 = Math.floor((Math.min(seg.ax, seg.bx) - PAD) / s);
  const x1 = Math.floor((Math.max(seg.ax, seg.bx) + PAD) / s);
  const y0 = Math.floor((Math.min(seg.ay, seg.by) - PAD) / s);
  const y1 = Math.floor((Math.max(seg.ay, seg.by) + PAD) / s);
  for (let by = y0; by <= y1; by++) {
    for (let bx = x0; bx <= x1; bx++) {
      const k = bucketKey(bx, by);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(seg);
    }
  }
}

// One river: a walk of `lead + steps` from (x, y), heading `angle0` ± a noise-driven deviation. The first
// `lead` steps (through its source, to about the shore) keep `baseW`; the next `steps` taper from it.
// May fork (up to maxBranchDepth) into a narrower, shorter branch.
function walk(p: Params, x: number, y: number, angle0: number, baseW: number, lead: number, steps: number, depth: number, key: number): void {
  let theta = angle0;
  const points: Point[] = [{ x, y, w: baseW }];
  for (let i = 1; i <= lead + steps; i++) {
    theta = angle0 + (valueNoise(TURN, i * p.turnFreq, key & 0xffff) - 0.5) * 2 * p.maxDev;
    x += p.stepLen * Math.cos(theta);
    y += p.stepLen * Math.sin(theta);
    const t = Math.max(0, i - lead) / steps;
    points.push({ x, y, w: Math.max(p.minWidth, baseW * (1 - p.taper * t)), theta });
  }
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    insert({ ax: a.x, ay: a.y, bx: b.x, by: b.y, wa: a.w, wb: b.w });
  }

  if (depth < p.maxBranchDepth && hashAt('river:branch', key & 0xffff, key >>> 16) < p.branchChance) {
    const at = lead + Math.round(steps * lerp(0.3, 0.7, hashAt('river:branch-at', key & 0xffff, key >>> 16)));
    const side = hashAt('river:branch-side', key & 0xffff, key >>> 16) < 0.5 ? -1 : 1;
    const from = points[at]!;
    const angle = from.theta! + side * range(p.branchAngle, hashAt('river:branch-angle', key & 0xffff, key >>> 16));
    const childKey = Math.floor(hashAt('river:branch-key', key & 0xffff, key >>> 16) * 4294967296);
    const childSteps = Math.round((lead + steps - at) * p.branchLenScale);
    if (childSteps > 0) walk(p, from.x, from.y, angle, Math.max(p.minWidth, from.w * p.branchWidthScale), 0, childSteps, depth + 1, childKey);
  }
}

// Every river of source cell (cx, cy), from its biome's `riverSource` over the RIVERS defaults.
function generateCell(cx: number, cy: number): void {
  const k = `${cx},${cy}`;
  if (generated.has(k)) return;
  generated.add(k);
  const cell = cellAt(cx, cy);
  if (!cell.biome.riverSource) return;
  const p = { ...RIVERS, ...cell.biome.riverSource };
  const roll = (salt: string, r = 0): number => hashAt(`river:${salt}:${r}`, cx, cy);

  const [lo, hi] = p.riversPerLake;
  const n = lo + Math.floor(roll('count') * (hi - lo + 1));
  const base = roll('angle') * 2 * Math.PI;
  const slice = (2 * Math.PI) / n;
  for (let r = 0; r < n; r++) {
    const angle0 = base + r * slice + (roll('angle', r + 1) - 0.5) * 0.6 * slice; // spread out round the lake
    const wide = roll('kind', r) < p.wideChance;
    const baseW = range(wide ? p.wideWidth : p.streamWidth, roll('width', r));
    const steps = Math.round(range(p.length, roll('length', r)) / p.stepLen);
    const key = Math.floor(roll('key', r) * 4294967296);
    walk(p, cell.x, cell.y, angle0, baseW, Math.round(p.reach / p.stepLen), steps, 0, key);
  }
}

// Builds every source cell close enough to reach bucket (bx, by).
function ensureBucket(bx: number, by: number): void {
  const k = bucketKey(bx, by);
  if (ensured.has(k)) return;
  ensured.add(k);
  const s = RIVERS.bucketSize;
  const cx = Math.floor(((bx + 0.5) * s) / WORLD.cellSize);
  const cy = Math.floor(((by + 0.5) * s) / WORLD.cellSize);
  for (let dy = -GEN_RADIUS; dy <= GEN_RADIUS; dy++) for (let dx = -GEN_RADIUS; dx <= GEN_RADIUS; dx++) generateCell(cx + dx, cy + dy);
}

// Whether warped point (wx, wy) is river, a sandy `bank` beside one, and how deep into the river (0 at
// the bank … 1 mid-channel of the widest river; reserved for shallow/deep water later).
function riverAt(wx: number, wy: number) {
  const s = RIVERS.bucketSize;
  const bx = Math.floor(wx / s);
  const by = Math.floor(wy / s);
  ensureBucket(bx, by);
  let best = Infinity;
  for (const g of buckets.get(bucketKey(bx, by)) ?? []) {
    const dx = g.bx - g.ax;
    const dy = g.by - g.ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((wx - g.ax) * dx + (wy - g.ay) * dy) / len2)) : 0;
    const d = Math.hypot(wx - (g.ax + t * dx), wy - (g.ay + t * dy)) - lerp(g.wa, g.wb, t) / 2;
    if (d < best) best = d;
  }
  if (best === Infinity) return { river: false, bank: false, depth: 0 };
  best += (valueNoise(BANK, wx * RIVERS.bankFreq, wy * RIVERS.bankFreq) - 0.5) * 2 * RIVERS.bankAmp;
  return { river: best <= 0, bank: best > 0 && best <= bankWidth(wx, wy), depth: Math.max(0, Math.min(1, -best / MAX_HALF_WIDTH)) };
}

// How wide the sandy bank is at warped (wx, wy): 0 along most of a river, fading up to `banks.width`
// where the bank field is in its top `coverage`.
const BANKS = noise('river:banks', 3);
function bankWidth(wx: number, wy: number): number {
  const { coverage, width, scale } = RIVERS.banks;
  const f = BANKS.field(wx, wy, scale) - (1 - coverage);
  return f > 0 ? width[0] + (width[1] - width[0]) * (f / coverage) : 0;
}

export { riverAt };
