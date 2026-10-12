// Step 6b — transitions: invisible `area_exit` zones on both ends of every overworld link (shapes and
// tunables in lib/config/transitions.ts). A land link leaves by a tide — an arc round the area's middle,
// deepest facing the neighbour (the line between the two middles, as the graph draws it); a road link by a
// cove where its drawn route crosses the border. A cove outranks a tide, and every two exits keep a gap
// of angle between them; the gaps and each road's last stretch come back as `wall`, which lib/seal.ts raises
// with the rest of the border. A destination whose zone the area's main region cannot walk to gets a pocket
// at the main tiles nearest its arc. Zones are written as rects (the game's trigger is a rect); one rect per
// link end carries the `arrival` the partner map lands players on. Positions are map-local; ids are given
// by lib/area.ts.
import { TRANSITIONS as T } from './config/transitions.ts';
import type { TransitionSize } from './config/transitions.ts';
import { ROADS } from './config/roads.ts';
import type { Depth, Grid, Link, Node, Point, Rect, Roads } from './types.ts';
import { getLayer } from './world.ts';
import { LIQUIDS } from './config/biomes/index.ts';
import { groundMaterialOf } from './tiles.ts';
import { valueNoise } from './biome/noise.ts';
import { saltId } from './random.ts';

export type Facing = 'up' | 'down' | 'left' | 'right';

export interface Transition extends Rect {
  destination: string;
  arrival?: Point; // on the rect holding it only: where a player arriving from `destination` stands
  arrivalFacing?: Facing;
  size: TransitionSize;
}

// One area's exits as tiles (area-local, row by row): `zone` the destination each tile leads to, `wall` 1
// where lib/seal.ts must raise a headland or a road's shoulder.
export interface Shape {
  zone: (string | null)[];
  wall: Uint8Array;
}

const DEG = Math.PI / 180;
const inRect = (r: Rect, p: Point): boolean => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const angDiff = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
// A world tile in the area's own stretched polar coordinates: its angle from the middle, and a radius 0 in the
// middle, 1 at the middle of a side, ~1.15 in a corner (square and round blended, so a constant radius is a
// rounded square, concave from inside).
const polar = (a: Rect, wx: number, wy: number) => {
  const [nx, ny] = [(wx + 0.5 - a.x - a.width / 2) / (a.width / 2), (wy + 0.5 - a.y - a.height / 2) / (a.height / 2)];
  const [dx, dy] = [Math.abs(nx), Math.abs(ny)];
  return { theta: Math.atan2(ny, nx), r: Math.max(dx, dy) * 0.65 + Math.hypot(dx, dy) * 0.35 };
};
// Slow noise round a circle (wraps cleanly at 360°), `waves` bumps per turn.
const ring = (id: number, theta: number, waves: number) => valueNoise(id, Math.cos(theta) * waves + 9, Math.sin(theta) * waves + 9);

interface Claim {
  other: string;
  size: TransitionSize;
  kind: 'tide' | 'cove';
  theta: number;
  half: number;
  inner: (d: number, theta: number) => number; // the radius the zone starts at, `d` off the claim's middle
  road: Point[] | null; // a cove's route, world tiles, from inside the area to where it leaves
  tier: number;
}

// Each area's claims: one per link end.
function claimsOf(areas: Node[], links: Link[], roads: Roads): Map<string, Claim[]> {
  const byId = new Map(areas.map((a) => [a.id, a]));
  const out = new Map<string, Claim[]>(areas.map((a) => [a.id, []]));
  const world = (t: number): Point => ({ x: roads.x + (t % roads.width), y: roads.y + Math.floor(t / roads.width) });
  for (const { from, to } of links) {
    const [A, B] = [byId.get(from), byId.get(to)];
    if (!A || !B) continue;
    const route = roads.routes.find((r) => r.kind === 'area' && ((r.from === from && r.to === to) || (r.from === to && r.to === from)));
    const size = route ? T.tierSize[route.tier]! : 'large';
    for (const [area, other] of [[A, B], [B, A]] as const) {
      const { tide, cove } = T;
      if (route && route.tier > 0) {
        const pts = (route.from === area.id ? route.path : [...route.path].reverse()).map(world);
        const k = pts.findIndex((p) => !inRect(area, p));
        const inside = pts.slice(0, Math.max(1, k));
        const leaves = inside.at(-1)!;
        const half = Math.max(cove.min * DEG, ((ROADS.tiers[route.tier]!.width + cove.margin) / 2 / (Math.min(area.width, area.height) / 2)) * 0.9);
        out.get(area.id)!.push({ other: other.id, size, kind: 'cove', theta: polar(area, leaves.x, leaves.y).theta, half, inner: (d) => cove.depth + 0.5 * smooth(half * cove.close, half, d), road: inside, tier: route.tier });
      } else {
        const theta = Math.atan2((other.y + other.height / 2 - area.y - area.height / 2) / (area.height / 2), (other.x + other.width / 2 - area.x - area.width / 2) / (area.width / 2));
        const id = saltId(`transition:tide:${area.id}`);
        const inner = (d: number, th: number) => 1 - tide.depth * (1 - smooth(tide.close * DEG, tide.half * DEG, d)) + (ring(id, th, tide.waves) - 0.5) * tide.wobble;
        out.get(area.id)!.push({ other: other.id, size, kind: 'tide', theta, half: tide.half * DEG, inner, road: null, tier: route?.tier ?? 0 });
      }
    }
  }
  return out;
}

// Tiles (area-local indexes) as rects: each row's runs, a run merged down into the rows below while they
// run over the same columns.
function toRects(area: Rect, tiles: Set<number>): Rect[] {
  const { width } = area;
  const rows = new Map<number, [number, number][]>();
  for (const t of [...tiles].sort((a, b) => a - b)) {
    const [x, y] = [t % width, Math.floor(t / width)];
    const runs = rows.get(y) ?? rows.set(y, []).get(y)!;
    const last = runs.at(-1);
    if (last && last[1] === x - 1) last[1] = x;
    else runs.push([x, x]);
  }
  const open: Rect[] = [];
  const done: Rect[] = [];
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    const runs = rows.get(y)!;
    for (const r of open.splice(0)) {
      const i = runs.findIndex(([a, b]) => a === r.x && b === r.x + r.width - 1);
      if (i >= 0 && r.y + r.height === y) {
        r.height++;
        open.push(r);
        runs.splice(i, 1);
      } else done.push(r);
    }
    for (const [a, b] of runs) open.push({ x: a, y, width: b - a + 1, height: 1 });
  }
  return [...done, ...open].map((r) => ({ ...r, x: r.x + area.x, y: r.y + area.y }));
}

// Every area's exit tiles, by area id. Foundations (and `T.pad` round them) take no zone.
function exitShapes(areas: Node[], links: Link[], roads: Roads): Map<string, Shape> {
  const claims = claimsOf(areas, links, roads);
  const out = new Map<string, Shape>();
  for (const area of areas) {
    const list = claims.get(area.id)!;
    const { width: W, height: H } = area;
    const zone: (string | null)[] = new Array(W * H).fill(null);
    const wall = new Uint8Array(W * H);
    const pads = (area.foundations ?? []).map((f) => ({ x: f.x - T.pad, y: f.y - T.pad, width: f.width + 2 * T.pad, height: f.height + 2 * T.pad }));
    const rank = (c: Claim) => (c.kind === 'cove' ? 1 : 0);
    // A claim gives way where a rival — a cove over a tide, or the earlier of two alike — holds the angle, gap included.
    const yields = (c: Claim, theta: number) => list.some((o) => o !== c && (rank(o) > rank(c) || (rank(o) === rank(c) && list.indexOf(o) < list.indexOf(c))) && angDiff(theta, o.theta) < o.half + T.gap * DEG);
    const order = [...list].sort((p, q) => rank(q) - rank(p));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [wx, wy] = [area.x + x, area.y + y];
        const { theta, r } = polar(area, wx, wy);
        let gap = false;
        for (const c of order) {
          const d = angDiff(theta, c.theta);
          if (d >= c.half) continue;
          if (yields(c, theta)) {
            gap = true;
            continue;
          }
          if (r >= c.inner(d, theta) && !pads.some((f) => inRect(f, { x: wx, y: wy }))) zone[y * W + x] = c.other;
          break;
        }
        if (!zone[y * W + x] && gap && r >= T.headland) wall[y * W + x] = 1;
      }
    }
    // Shoulders: a cove's road walled both sides over its last stretch, drawing back as it nears the cove.
    const { shoulder: sh } = T;
    for (const c of list) {
      if (!c.road) continue;
      const pts = c.road.filter((_, i) => i % 2 === 0);
      const half = ROADS.tiers[c.tier]!.width / 2;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const { theta, r } = polar(area, area.x + x, area.y + y);
          if (r < sh.from || zone[y * W + x] || angDiff(theta, c.theta) > sh.arc * DEG) continue;
          const off = half + sh.offset + sh.flare * smooth(sh.from, sh.from + 0.27, r);
          let d = Infinity;
          for (const p of pts) d = Math.min(d, Math.hypot(p.x - area.x - x, p.y - area.y - y));
          if (d >= off && d < off + sh.thick) wall[y * W + x] = 1;
        }
      }
    }
    out.set(area.id, { zone, wall });
  }
  return out;
}

// All transitions, by area id.
function buildTransitions(areas: Node[], links: Link[], roads: Roads, depth: Depth, grid: Grid): Record<string, Transition[]> {
  const out: Record<string, Transition[]> = Object.fromEntries(areas.map((a) => [a.id, []]));
  const pads = areas.flatMap((a) => a.foundations ?? []).map((f) => ({ x: f.x - T.pad, y: f.y - T.pad, width: f.width + 2 * T.pad, height: f.height + 2 * T.pad }));
  const at = (p: Point) => (p.x - depth.x) + (p.y - depth.y) * depth.width;
  const objects = getLayer(grid, 'objects')!.data;
  const atGrid = (p: Point) => (p.x - grid.x) + (p.y - grid.y) * grid.width;
  const ground = (p: Point) => p.x >= depth.x && p.y >= depth.y && p.x < depth.x + depth.width && p.y < depth.y + depth.height && depth.floor[at(p)] === 0;
  const wet = ['ground-base', 'ground-underlay', 'ground-overlay'].map((n) => getLayer(grid, n)!.data);
  const water = (p: Point) => wet.some((l) => l[atGrid(p)] && LIQUIDS.includes(groundMaterialOf(l[atGrid(p)]!) ?? ''));
  const land = (p: Point) => ground(p) && !objects[atGrid(p)] && !water(p); // where a player may stand

  // The area's main region (area-local, 1 per tile): the largest 4-connected piece of standable ground —
  // where the spawn goes (lib/area.ts). A zone a player there cannot walk to is no way out.
  const mainOf = (area: Node): Uint8Array => {
    const { width: W, height: H } = area;
    const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && land({ x: area.x + x, y: area.y + y });
    const comp = new Int32Array(W * H).fill(-1);
    let best = -1;
    let bestSize = 0;
    for (let s0 = 0, id = 0; s0 < W * H; s0++) {
      if (comp[s0]! >= 0 || !ok(s0 % W, Math.floor(s0 / W))) continue;
      const q = [s0];
      comp[s0] = id;
      for (let k = 0; k < q.length; k++) {
        const t = q[k]!;
        const [x, y] = [t % W, Math.floor(t / W)];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const n = ny * W + nx;
          if (ok(nx, ny) && comp[n]! < 0) {
            comp[n] = id;
            q.push(n);
          }
        }
      }
      if (q.length > bestSize) [best, bestSize] = [id, q.length];
      id++;
    }
    return Uint8Array.from(comp, (c) => (c === best ? 1 : 0));
  };
  const mains = new Map<string, Uint8Array>();
  const mainFor = (area: Node) => mains.get(area.id) ?? mains.set(area.id, mainOf(area)).get(area.id)!;

  interface Laid {
    area: Node;
    t: Transition;
  }
  const laid: Laid[] = [];
  const shapes = exitShapes(areas, links, roads);
  const claims = claimsOf(areas, links, roads);

  for (const area of areas) {
    const { width: W, height: H } = area;
    const { zone } = shapes.get(area.id)!;
    const main = mainFor(area);
    for (const c of claims.get(area.id)!) {
      const tiles = new Set<number>();
      zone.forEach((z, i) => z === c.other && tiles.add(i));
      // Cut off from the main region (a ledge, water, the gap ate it): a pocket of the main tiles nearest the
      // middle of its arc at the border.
      const near = (i: number) => {
        const [x, y] = [i % W, Math.floor(i / W)];
        return main[i] === 1 || (x > 0 && main[i - 1] === 1) || (x < W - 1 && main[i + 1] === 1) || (y > 0 && main[i - W] === 1) || (y < H - 1 && main[i + W] === 1);
      };
      if (![...tiles].some(near)) {
        const k = Math.min(W / 2 / Math.max(Math.abs(Math.cos(c.theta)), 1e-6), H / 2 / Math.max(Math.abs(Math.sin(c.theta)), 1e-6));
        const [bx, by] = [W / 2 + Math.cos(c.theta) * Math.min(k, W / 2), H / 2 + Math.sin(c.theta) * Math.min(k, H / 2)];
        let seed = -1;
        let best = Infinity;
        for (let i = 0; i < main.length; i++) {
          const d = Math.hypot((i % W) + 0.5 - bx, Math.floor(i / W) + 0.5 - by);
          if (main[i] && !zone[i] && d < best) [seed, best] = [i, d];
        }
        for (let i = 0; seed >= 0 && i < main.length; i++) {
          if (main[i] && !zone[i] && Math.hypot((i % W) - (seed % W), Math.floor(i / W) - Math.floor(seed / W)) <= T.lane / 2) tiles.add(i);
        }
      }
      for (const r of toRects(area, tiles)) {
        const t: Transition = { ...r, x: r.x - area.x, y: r.y - area.y, destination: c.other, size: c.size };
        out[area.id]!.push(t);
        laid.push({ area, t });
      }
    }
  }

  // Arrivals last, once every strip is down: per (area, destination), from the middle of its largest rect the
  // nearest standable tile `landing` clear of every strip — or a player arriving would bounce straight back out.
  const best = new Map<string, Laid>();
  for (const l of laid) {
    const key = `${l.area.id}:${l.t.destination}`;
    const size = (t: Transition) => t.width * t.height;
    if (!best.has(key) || size(l.t) > size(best.get(key)!.t)) best.set(key, l);
  }
  for (const { area, t } of best.values()) {
    const [sx, sy] = [area.x + t.x + (t.width - 1) / 2, area.y + t.y + (t.height - 1) / 2];
    const [mx, my] = [area.x + (area.width - 1) / 2, area.y + (area.height - 1) / 2];
    const main = mainFor(area);
    const zones = out[area.id]!.map((z) => ({ x: area.x + z.x - T.landing, y: area.y + z.y - T.landing, width: z.width + 2 * T.landing, height: z.height + 2 * T.landing }));
    const free = (q: Point, margin: boolean) => inRect(area, q) && land(q) && !(margin && zones.some((z) => inRect(z, q))) && !pads.some((f) => inRect(f, q)) && main[(q.y - area.y) * area.width + q.x - area.x] === 1;
    let p: Point | null = null;
    for (const margin of [true, false]) {
      for (let r = 0; !p && r < Math.max(area.width, area.height); r++) {
        for (let dy = -r; dy <= r && !p; dy++) {
          for (let dx = -r; dx <= r && !p; dx++) {
            const q = { x: Math.round(sx) + dx, y: Math.round(sy) + dy };
            if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(q, margin)) p = q;
          }
        }
      }
    }
    p ??= { x: Math.round(mx), y: Math.round(my) };
    t.arrival = { x: p.x - area.x, y: p.y - area.y };
    const [fx, fy] = [p.x - sx, p.y - sy];
    t.arrivalFacing = Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? 'right' : 'left') : fy >= 0 ? 'down' : 'up';
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.destination < b.destination ? -1 : a.destination > b.destination ? 1 : a.y - b.y || a.x - b.x));
  return out;
}

export { buildTransitions, exitShapes, polar };
