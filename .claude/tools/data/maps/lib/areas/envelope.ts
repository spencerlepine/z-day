// Layers 2a/A — clusters and the settlement envelope. A town grows from a point, it does not fill its
// square: the foundation stays the legality bound (lib/areas/legal.ts), and per cluster a warped distance
// field E decides where the town actually is (E < 1 inside, rising outward), so the core is gridded and
// dense, the edge scattered, and the outline organic.
//   attractors  k ∈ layout.clusters cores: the first near (not at) the largest foundation's centre, the rest
//               at the centres of the foundations without one, then farthest-point over their inner halves
//   E(c)        domain-warped, ragged distance to the nearest core over its radius R, stretched toward the
//               foundation's way in (towns grow along their road), never < 1.01 within 2 tiles of a
//               foundation's side
//   P(c)        pull: exp(−(d/R)²) to the nearest core
//   uLocal(c)   urbanity at the tile: full in the core, down to 0.2 × urbanity at the fringe
import { seeded } from '../random.ts';
import { noise } from '../biome/noise.ts';
import { clamp } from './layout.ts';
import type { LayoutProfile } from './layout.ts';
import type { Legal } from './legal.ts';
import type { Canvas } from './canvas.ts';
import type { Point, Rect } from '../types.ts';

export interface Attractor extends Point {
  R: number;
  foundation: number; // index into the canvas foundations
}

// A foundation's way in: the edge tile toward the area's middle (south when it sits in the middle), and
// the direction out.
export interface Gate extends Point {
  foundation: number;
  dx: number;
  dy: number;
}

export interface Envelope {
  attractors: Attractor[];
  gates: Gate[];
  E: Float32Array; // Infinity off the foundations
  P: Float32Array;
  cluster: Int8Array; // nearest attractor per tile, -1 off the foundations
  u: number;
  uLocal: (i: number) => number;
  env: (threshold: number) => Uint8Array;
}

// The way in of each foundation (lib/areas/envelope.ts Gate).
function gatesOf(c: Canvas): Gate[] {
  const { width: W, height: H } = c.area;
  return c.foundations.map((f, k) => {
    const [fx, fy] = [f.x + f.width / 2, f.y + f.height / 2];
    const [vx, vy] = [W / 2 - fx, H / 2 - fy];
    let [dx, dy] = [0, 1];
    if (Math.hypot(vx, vy) > Math.min(f.width, f.height) / 4) [dx, dy] = Math.abs(vx) > Math.abs(vy) ? [Math.sign(vx), 0] : [0, Math.sign(vy)];
    const x = dx > 0 ? f.x + f.width - 1 : dx < 0 ? f.x : f.x + (f.width >> 1);
    const y = dy > 0 ? f.y + f.height - 1 : dy < 0 ? f.y : f.y + (f.height >> 1);
    return { x, y, dx, dy, foundation: k };
  });
}

function nearestBuildable(L: Legal, f: Rect, x: number, y: number): Point | null {
  for (let r = 0; r < Math.max(f.width, f.height); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const [px, py] = [x + dx, y + dy];
        if (px < f.x + 3 || py < f.y + 3 || px >= f.x + f.width - 3 || py >= f.y + f.height - 3) continue;
        if (L.buildable[py * L.w + px]) return { x: px, y: py };
      }
    }
  }
  return null;
}

// `demand` is the town's target area in tiles: the slots' footprints over the layout density.
function buildEnvelope(c: Canvas, L: Legal, profile: LayoutProfile, demand: number): Envelope {
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const rng = seeded(`${id}:layout`);
  const gates = gatesOf(c);
  const order = c.foundations.map((_, k) => k).sort((a, b) => c.foundations[b].width * c.foundations[b].height - c.foundations[a].width * c.foundations[a].height || a - b);
  const k = Math.max(1, rng.int(profile.clusters[0], Math.max(profile.clusters[0], profile.clusters[1])));
  const points: { x: number; y: number; foundation: number }[] = [];
  if (order.length) {
    const f = c.foundations[order[0]];
    const jx = Math.round((rng.next() * 2 - 1) * 0.25 * f.width);
    const jy = Math.round((rng.next() * 2 - 1) * 0.25 * f.height);
    const p = nearestBuildable(L, f, f.x + (f.width >> 1) + jx, f.y + (f.height >> 1) + jy);
    if (p) points.push({ ...p, foundation: order[0] });
  }
  // The rest: the centre (jittered ±15%) of the farthest foundation with no core yet, then farthest-point
  // sampling over the inner half of every foundation (never its corners).
  while (points.length && points.length < k) {
    let best: { x: number; y: number; foundation: number } | null = null;
    let bd = 0;
    const free = order.filter((fk) => !points.some((p) => p.foundation === fk));
    for (const fk of free) {
      const f = c.foundations[fk];
      const p = nearestBuildable(L, f, f.x + (f.width >> 1) + Math.round((rng.next() * 2 - 1) * 0.15 * f.width), f.y + (f.height >> 1) + Math.round((rng.next() * 2 - 1) * 0.15 * f.height));
      const d = p ? Math.min(...points.map((q) => Math.hypot(q.x - p.x, q.y - p.y))) : 0;
      if (p && d > bd) [bd, best] = [d, { ...p, foundation: fk }];
    }
    for (let y = 0; y < H && !free.length; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const i = y * W + x;
        if (!L.buildable[i]) continue;
        const fk = L.foundation[i] - 1;
        const f = c.foundations[fk];
        if (Math.abs(x - (f.x + f.width / 2)) > f.width / 4 || Math.abs(y - (f.y + f.height / 2)) > f.height / 4) continue;
        const d = Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)));
        if (d > bd) [bd, best] = [d, { x, y, foundation: fk }];
      }
    }
    if (!best || bd < 12) break; // too close to an existing core to be its own
    points.push(best);
  }
  const fill = profile.envelope.fill;
  const attractors: Attractor[] = points.map((p) => {
    const f = c.foundations[p.foundation];
    const T = demand / points.length / fill;
    return { ...p, R: clamp(Math.sqrt(T / Math.PI), 5, 0.47 * Math.min(f.width, f.height)) };
  });

  const wx = noise(`${id}:env:x`, 3);
  const wy = noise(`${id}:env:y`, 3);
  const rag = noise(`${id}:env:r`, 2);
  const { warp, stretch, ragged } = profile.envelope;
  const E = new Float32Array(W * H).fill(Infinity);
  const P = new Float32Array(W * H);
  const cluster = new Int8Array(W * H).fill(-1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const fk = L.foundation[i] - 1;
      if (fk < 0) continue;
      let e = Infinity;
      let pull = 0;
      let near = -1;
      attractors.forEach((a, n) => {
        const g = gates[a.foundation];
        const px = x + a.R * warp * (wx.fbm(x / 10, y / 10) - 0.5);
        const py = y + a.R * warp * (wy.fbm(x / 10, y / 10) - 0.5);
        let [dx, dy] = [px - a.x, py - a.y];
        const t = dx * g.dx + dy * g.dy; // toward the way in: squeezed, so the town reaches along its road
        if (t > 0) [dx, dy] = [dx - g.dx * t * (1 - stretch), dy - g.dy * t * (1 - stretch)];
        const v = Math.hypot(dx, dy) / a.R + ragged * (rag.fbm(x / 5, y / 5) - 0.5);
        if (v < e) [e, near] = [v, n];
        pull = Math.max(pull, Math.exp(-((Math.hypot(x - a.x, y - a.y) / a.R) ** 2)));
      });
      const f = c.foundations[fk];
      const edge = Math.min(x - f.x, y - f.y, f.x + f.width - 1 - x, f.y + f.height - 1 - y);
      if (edge < 2) e = Math.max(e, 1.01);
      E[i] = e;
      P[i] = pull;
      cluster[i] = near;
    }
  }
  const u = profile.urbanity;
  const masks = new Map<number, Uint8Array>();
  return {
    attractors,
    gates,
    E,
    P,
    cluster,
    u,
    uLocal: (i: number) => u * clamp((1 - E[i]) / 0.5, 0.2, 1),
    env: (threshold: number) => {
      if (!masks.has(threshold)) masks.set(threshold, Uint8Array.from(E, (e) => (e < threshold ? 1 : 0)));
      return masks.get(threshold)!;
    },
  };
}

export { buildEnvelope, gatesOf };
