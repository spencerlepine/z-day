// Layer 2 — the skeleton the buildings are placed on, blended by urbanity (MAP-V2 area design, Step B):
//   streets  (cluster urbanity ≥ 0.35) grown from each core inside its envelope: east-west streets every
//            `pitchY` rows from the core, north-south every `pitchX` columns; each runs only as far as the
//            envelope run holding the core (+0–2 tiles), shorter than 8 is dropped, east-west ones are split
//            at the crossings into segments that may jog a row, and a trunk runs from the core to the
//            foundation's way in. Mixed areas drop streets with chance 1 − u. Reserved as `lane`.
//   anchors  Poisson-disc points (min distance lerp(10, 4, u)) accepted with the pull P, where the town is
//            sprawled (uLocal < 0.55): the scattered lots of the fringe and of rural areas.
//   vista    the trunk's first 10 + 4u tiles inward from the way in, widened by 2: the arrival view.
import { seeded } from '../random.ts';
import { lerp } from './layout.ts';
import type { LayoutProfile } from './layout.ts';
import type { Envelope } from './envelope.ts';
import type { Legal } from './legal.ts';
import type { Canvas } from './canvas.ts';
import type { Point } from '../types.ts';

export interface Street {
  id: number;
  horizontal: boolean;
  line: number; // first row (horizontal) or column of the band
  a: number; // first and last tile along it, inclusive
  b: number;
  width: number;
  trunk: boolean;
  cluster: number;
}

export interface Skeleton {
  streets: Street[];
  anchors: Point[];
  laneWidth: number;
  arrival: Point | null; // where the main trunk enters the foundation
  vista: Uint8Array;
}

// Sprite sizes the area's slots need, for the street pitch: the 80th percentile.
export interface SlotSizes {
  w: number;
  h: number;
}

function streetCells(s: Street, W: number): number[] {
  const out: number[] = [];
  for (let t = s.a; t <= s.b; t++) for (let k = 0; k < s.width; k++) out.push(s.horizontal ? (s.line + k) * W + t : t * W + s.line + k);
  return out;
}

function buildSkeleton(c: Canvas, L: Legal, env: Envelope, profile: LayoutProfile, sizes: SlotSizes, gap: number): Skeleton {
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const u = profile.urbanity;
  const rng = seeded(`${id}:skeleton`);
  const laneWidth = u >= 0.7 ? 3 : 2;
  const streets: Street[] = [];
  const inEnv = env.env(1);
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && L.buildable[y * W + x] === 1;
  const bandOk = (horizontal: boolean, line: number, t: number, envToo: boolean) => {
    for (let k = 0; k < laneWidth; k++) {
      const [x, y] = horizontal ? [t, line + k] : [line + k, t];
      if (!ok(x, y) || (envToo && !inEnv[y * W + x])) return false;
    }
    return true;
  };
  // The run along a band (row or column) through `t0` of tiles in the envelope, plus a 0–2 tile overshoot.
  const runAt = (horizontal: boolean, line: number, t0: number, lo: number, hi: number): [number, number] | null => {
    let t = -1;
    for (let r = 0; r <= hi - lo && t < 0; r++) for (const s of [t0 - r, t0 + r]) if (t < 0 && s >= lo && s <= hi && bandOk(horizontal, line, s, true)) t = s;
    if (t < 0) return null;
    let [a, b] = [t, t];
    while (a - 1 >= lo && bandOk(horizontal, line, a - 1, true)) a--;
    while (b + 1 <= hi && bandOk(horizontal, line, b + 1, true)) b++;
    for (let n = rng.int(0, 2); n > 0 && a - 1 >= lo && bandOk(horizontal, line, a - 1, false); n--) a--;
    for (let n = rng.int(0, 2); n > 0 && b + 1 <= hi && bandOk(horizontal, line, b + 1, false); n--) b++;
    return b - a + 1 >= 8 ? [a, b] : null;
  };

  let arrival: Point | null = null;
  const vista = new Uint8Array(W * H);
  env.attractors.forEach((at, n) => {
    if (u < 0.35) return;
    const f = c.foundations[at.foundation];
    const pitchY = Math.max(8, sizes.h + 4 + laneWidth);
    const pitchX = Math.max(10, 2 * (sizes.w + gap) + laneWidth);
    const keep = (k: number) => k === 0 || rng.next() >= (u >= 0.7 ? 0.1 : 1 - u);
    const rows: Street[] = [];
    const cols: Street[] = [];
    const baseY = at.y + Math.ceil(sizes.h / 2) + 2;
    for (let k = -8; k <= 8; k++) {
      const line = baseY + k * pitchY;
      if (line < f.y + 2 || line + laneWidth > f.y + f.height - 2 || !keep(k)) continue;
      const run = runAt(true, line, at.x, f.x, f.x + f.width - 1);
      if (run) rows.push({ id: 0, horizontal: true, line, a: run[0], b: run[1], width: laneWidth, trunk: false, cluster: n });
    }
    const baseX = at.x + rng.int(-1, 1);
    for (let k = -8; k <= 8; k++) {
      const line = baseX + k * pitchX;
      if (line < f.x + 2 || line + laneWidth > f.x + f.width - 2 || !keep(k)) continue;
      const run = runAt(false, line, at.y, f.y, f.y + f.height - 1);
      if (run) cols.push({ id: 0, horizontal: false, line, a: run[0], b: run[1], width: laneWidth, trunk: false, cluster: n });
    }
    // East-west streets split at the north-south crossings; each piece may jog a row (an old town's stagger).
    for (const row of rows) {
      const cuts = cols.filter((col) => col.line > row.a && col.line + laneWidth - 1 < row.b && col.a <= row.line && col.b >= row.line + laneWidth - 1).map((col) => col.line);
      const edges = [row.a, ...cuts.flatMap((x) => [x, x + laneWidth - 1]), row.b];
      for (let p = 0; p + 1 < edges.length; p += 2) {
        let seg: Street = { ...row, a: edges[p], b: edges[p + 1] };
        if (u < 0.92 && rng.next() < 0.35) {
          const jog: Street = { ...seg, line: seg.line + (rng.next() < 0.5 ? -1 : 1) };
          if (streetCells(jog, W).every((i) => L.buildable[i])) seg = jog;
        }
        streets.push(seg);
      }
    }
    streets.push(...cols);
    // The trunk: from the core out to the foundation's way in.
    const g = env.gates[at.foundation];
    const vertical = g.dy !== 0;
    const lines = (vertical ? cols : rows).map((st) => st.line);
    const core = vertical ? at.x : at.y;
    const near = lines.sort((p, q) => Math.abs(p - core) - Math.abs(q - core))[0];
    const line = near !== undefined && Math.abs(near - core) <= (vertical ? pitchX : pitchY) / 2 ? near : core - (laneWidth >> 1);
    const step = vertical ? g.dy : g.dx;
    const [t0, end] = vertical ? [at.y, step > 0 ? f.y + f.height - 1 : f.y] : [at.x, step > 0 ? f.x + f.width - 1 : f.x];
    let t = t0;
    while ((step > 0 ? t <= end : t >= end) && bandOk(!vertical, line, t, false)) t += step;
    const [lo, hi] = step > 0 ? [t0, t - 1] : [t + 1, t0];
    if (hi - lo >= 3) streets.push({ id: 0, horizontal: !vertical, line, a: lo, b: hi, width: laneWidth, trunk: true, cluster: n });
    const trunk = streets.at(-1);
    if (n === 0 && trunk?.trunk) {
      // The arrival view: the trunk's way-in end, inward 10 + 4u tiles, widened by 2.
      const inward = Math.round(10 + 4 * u);
      const outEnd = trunk.horizontal ? (g.dx > 0 ? trunk.b : trunk.a) : g.dy > 0 ? trunk.b : trunk.a;
      const dir = trunk.horizontal ? -Math.sign(g.dx) : -Math.sign(g.dy);
      arrival = trunk.horizontal ? { x: outEnd, y: trunk.line + (laneWidth >> 1) } : { x: trunk.line + (laneWidth >> 1), y: outEnd };
      for (let s = 0; s < inward; s++) {
        const t = outEnd + dir * s;
        if (t < trunk.a || t > trunk.b) break;
        for (let k = -2; k < laneWidth + 2; k++) {
          const [x, y] = trunk.horizontal ? [t, trunk.line + k] : [trunk.line + k, t];
          if (x >= 0 && y >= 0 && x < W && y < H) vista[y * W + x] = 1;
        }
      }
    }
  });
  streets.forEach((s, k) => {
    s.id = k;
    for (const i of streetCells(s, W)) if (L.buildable[i]) c.lane[i] = 1;
  });

  // Poisson-disc anchors over the sprawled part (dart throwing on a grid of d/√2 cells).
  const dmin = lerp(10, 4, u);
  const prng = seeded(`${id}:skeleton:poisson`);
  const anchors: Point[] = [];
  const cell = dmin / Math.SQRT2;
  const gw = Math.ceil(W / cell);
  const grid = new Int32Array(gw * Math.ceil(H / cell)).fill(-1);
  const area = c.foundations.reduce((s, f) => s + f.width * f.height, 0);
  const tries = Math.ceil((area / (dmin * dmin)) * 25);
  for (let t = 0; t < tries && c.foundations.length; t++) {
    let r = prng.next() * area;
    const f = c.foundations.find((q) => (r -= q.width * q.height) < 0) ?? c.foundations[0];
    const x = f.x + Math.floor(prng.next() * f.width);
    const y = f.y + Math.floor(prng.next() * f.height);
    const roll = prng.next();
    const i = y * W + x;
    if (!L.buildable[i] || c.lane[i] || env.E[i] >= 1.5 || env.uLocal(i) >= 0.55 || roll >= Math.max(env.P[i], 0.1)) continue;
    const [gx, gy] = [Math.floor(x / cell), Math.floor(y / cell)];
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) {
      for (let dx = -2; dx <= 2 && !near; dx++) {
        const k = grid[(gy + dy) * gw + gx + dx];
        if (gx + dx >= 0 && gy + dy >= 0 && gx + dx < gw && k >= 0 && Math.hypot(anchors[k].x - x, anchors[k].y - y) < dmin) near = true;
      }
    }
    if (near) continue;
    grid[gy * gw + gx] = anchors.length;
    anchors.push({ x, y });
  }
  return { streets, anchors, laneWidth, arrival, vista };
}

// After placement: each street cut back to the stretch its buildings front (their footprints within 4 tiles of
// it, +1 tile), dropped when none does; the trunk stays whole (it is the way in). The lane mask follows.
function trimStreets(c: Canvas, sk: Skeleton, footprints: { x: number; y: number; width: number; height: number }[]): void {
  const W = c.area.width;
  sk.streets = sk.streets.filter((s) => {
    if (s.trunk) return true;
    const band = s.horizontal ? { x: s.a, y: s.line - 4, width: s.b - s.a + 1, height: s.width + 8 } : { x: s.line - 4, y: s.a, width: s.width + 8, height: s.b - s.a + 1 };
    const near = footprints.filter((f) => f.x < band.x + band.width && band.x < f.x + f.width && f.y < band.y + band.height && band.y < f.y + f.height);
    if (!near.length) return false;
    const lo = Math.min(...near.map((f) => (s.horizontal ? f.x : f.y))) - 1;
    const hi = Math.max(...near.map((f) => (s.horizontal ? f.x + f.width : f.y + f.height)));
    [s.a, s.b] = [Math.max(s.a, lo), Math.min(s.b, hi)];
    return s.b - s.a + 1 >= 4;
  });
  c.lane.fill(0);
  for (const s of sk.streets) for (const i of streetCells(s, W)) if (i >= 0 && i < c.lane.length) c.lane[i] = 1;
}

export { buildSkeleton, streetCells, trimStreets };
