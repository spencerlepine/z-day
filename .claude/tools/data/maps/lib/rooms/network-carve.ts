// The carving half of the `network` builder (lib/rooms/network.ts): v1 carveNetwork and its arena
// (.dev/seed-map-generator/lib/networks.mjs), ported unchanged, plus the lattice types both halves share.
import type { Random } from '../random.ts';
import type { Count, NetworkKnobs } from '../config/rooms.ts';
import { fillThinWalls } from './paint-mass.ts';

type Dir = 'n' | 's' | 'w' | 'e';
const DIRS: Record<Dir, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { n: 's', s: 'n', w: 'e', e: 'w' };
const DIR_KEYS = Object.keys(DIRS) as Dir[];

interface GraphNode {
  i: number;
  j: number;
  entry: Dir | null;
  links: Set<Dir>;
}
interface Graph {
  nodes: Map<number, GraphNode>;
  start: GraphNode;
}
type Point = { x: number; y: number };

// `list` shuffled in place by `rng` (v1 shuffle).
function shuffle<T>(list: T[], rng: Random): T[] {
  for (let k = list.length - 1; k > 0; k--) {
    const r = Math.floor(rng.next() * (k + 1));
    [list[k], list[r]] = [list[r], list[k]];
  }
  return list;
}

const rollRange = (r: Count, rng: Random): number => (typeof r === 'number' ? r : r.min + Math.floor(rng.next() * (r.max - r.min + 1)));
const maxOf = (r: Count): number => (typeof r === 'number' ? r : r.max);

interface Carved {
  width: number;
  height: number;
  floor: Uint8Array; // 1 = carved (channel included)
  zone: (string | null)[];
  corridorWidth: number;
  start: Point; // the start node's top-middle cell
  nodes: number;
}

// v1 carveNetwork: each node a `w` x `w` square, each link a straight tunnel `w` wide (or an octilinear route for
// jittered squares and `diagonals`), chambers at junctions, a channel down a 3-wide tunnel, dead-end alcoves, an
// arena; `landings` nodes (the start first) get at least a one-cell-larger chamber so a floor link has a cell; each
// `named` zone (a YAML room of the map) takes a chamber at a node farthest from the start. Then fillThinWalls, the
// arena seal, and the crop: 3 rows of wall above the floor (cap, face start, face end), `margin` elsewhere.
function carveNetwork(cfg: NetworkKnobs, rng: Random, { nodes, start }: Graph, landings: number, named: string[]): Carved {
  const cols = cfg.grid.cols;
  const w = Math.max(1, Math.min(3, rollRange(cfg.corridorWidth ?? 2, rng)));
  const S = Math.max(cfg.spacing ?? 8, w + 4);
  const maxExt = Math.max(0, Math.floor((S - w - 3) / 2));
  const deepest = cfg.alcoves ? maxOf(cfg.alcoves.depth ?? 2) : 0;
  const arena = cfg.arena;
  const mask = arena?.mask;
  const arenaMax = mask ? Math.max(mask.length, ...mask.map((r) => r.length)) : arena?.size ? Math.max(maxOf(arena.size.w), maxOf(arena.size.h)) : 0;
  const jit = Math.max(0, Math.min(cfg.jitter ?? 0, Math.floor((S - w - 3) / 2)));
  const pad = Math.max(4 + maxExt + deepest + jit, 4 + Math.ceil(arenaMax / 2));
  const W0 = 2 * pad + (cfg.grid.cols - 1) * S + w;
  const H0 = 2 * pad + (cfg.grid.rows - 1) * S + w;
  const floor = new Uint8Array(W0 * H0);
  const zone: (string | null)[] = new Array(W0 * H0).fill(null);
  const rect = (x: number, y: number, rw: number, rh: number, z: string) => {
    for (let yy = y; yy < y + rh; yy++) {
      for (let xx = x; xx < x + rw; xx++) {
        floor[yy * W0 + xx] = 1;
        zone[yy * W0 + xx] = z;
      }
    }
  };
  const shift = new Map<GraphNode, Point>();
  for (const n of jit ? nodes.values() : []) shift.set(n, { x: Math.floor(rng.next() * (2 * jit + 1)) - jit, y: Math.floor(rng.next() * (2 * jit + 1)) - jit });
  const origin = (n: GraphNode): Point => ({ x: pad + n.i * S + (shift.get(n)?.x ?? 0), y: pad + n.j * S + (shift.get(n)?.y ?? 0) });
  type Segment = { x: number; y: number; w: number; h: number; axis: 'h' | 'v'; a: GraphNode; b: GraphNode };
  const segments: Segment[] = [];
  const routes: { a: Point; b: Point; ends?: GraphNode[]; square?: string }[] = [];
  const linkTo = (n: GraphNode, m: GraphNode) => {
    const a = origin(n);
    const b = origin(m);
    if (a.y === b.y) segments.push({ x: Math.min(a.x, b.x) + w, y: a.y, w: Math.abs(b.x - a.x) - w, h: w, axis: 'h', a: n, b: m });
    else if (a.x === b.x) segments.push({ x: a.x, y: Math.min(a.y, b.y) + w, w, h: Math.abs(b.y - a.y) - w, axis: 'v', a: n, b: m });
    else routes.push({ a, b, ends: [n, m] });
  };
  for (const n of nodes.values()) {
    if (n.links.has('e')) linkTo(n, nodes.get(n.j * cols + n.i + 1)!);
    if (n.links.has('s')) linkTo(n, nodes.get((n.j + 1) * cols + n.i)!);
  }
  for (const n of cfg.diagonals ? nodes.values() : []) {
    for (const di of [-1, 1]) {
      const m = nodes.get((n.j + 1) * cols + n.i + di);
      if (!m || n.i + di < 0 || n.i + di >= cols || rng.next() >= cfg.diagonals || (cfg.startLinks && (n === start || m === start))) continue;
      const square = Math.min(n.i, n.i + di);
      if (routes.some((r) => r.square === `${square},${n.j}`)) continue;
      routes.push({ a: origin(n), b: origin(m), square: `${square},${n.j}` });
    }
  }
  const channel = !!cfg.channel && w === 3;
  const startCells = new Set<number>();
  const mark = (x: number, y: number, on: boolean) => {
    if (on) for (let yy = y; yy < y + w; yy++) for (let xx = x; xx < x + w; xx++) startCells.add(yy * W0 + xx);
  };
  for (const { a, b, ends = [] } of routes) {
    const fromStart = ends.includes(start);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const diag = Math.min(Math.abs(dx), Math.abs(dy));
    const run = Math.abs(dx) > Math.abs(dy) ? [sx, 0] : [0, sy];
    const straight = Math.max(Math.abs(dx), Math.abs(dy)) - diag;
    const first = Math.floor(straight / 2);
    let { x, y } = a;
    rect(x, y, w, w, 'tunnel');
    mark(x, y, fromStart);
    for (let k = 0; k < straight + diag; k++) {
      const [mx, my] = k < first || k >= first + diag ? run : [sx, sy];
      if (w === 1 && mx && my) {
        rect(x + mx, y, 1, 1, 'tunnel');
        mark(x + mx, y, fromStart);
      }
      x += mx;
      y += my;
      rect(x, y, w, w, 'tunnel');
      mark(x, y, fromStart);
    }
  }
  for (const s of segments) {
    if (s.a === start || s.b === start) for (let yy = s.y; yy < s.y + s.h; yy++) for (let xx = s.x; xx < s.x + s.w; xx++) startCells.add(yy * W0 + xx);
  }
  for (const s of segments) {
    rect(s.x, s.y, s.w, s.h, 'tunnel');
    if (channel && rng.next() < (cfg.channel!.chance ?? 1)) {
      if (s.axis === 'h') rect(s.x, s.y + 1, s.w, 1, 'channel');
      else rect(s.x + 1, s.y, 1, s.h, 'channel');
    }
  }
  const chambers = cfg.chambers ?? { chance: 0, size: 0 };
  const landing = new Set([start, ...shuffle([...nodes.values()].filter((n) => n !== start), rng)].slice(0, landings));
  // The map's other YAML rooms: one chamber each, at the nodes farthest from the start (graph distance).
  const dist = new Map<GraphNode, number>([[start, 0]]);
  for (const queue = [start]; queue.length; ) {
    const n = queue.shift()!;
    for (const d of n.links) {
      const m = nodes.get((n.j + DIRS[d][1]) * cols + n.i + DIRS[d][0]);
      if (m && !dist.has(m)) {
        dist.set(m, dist.get(n)! + 1);
        queue.push(m);
      }
    }
  }
  const far = [...nodes.values()].filter((n) => n !== start).sort((a, b) => (dist.get(b) ?? 0) - (dist.get(a) ?? 0) || a.j * cols + a.i - (b.j * cols + b.i));
  const own = new Map<GraphNode, string>();
  named.forEach((id, k) => far[k] && own.set(far[k], id));
  const entry = cfg.entrance?.chamber;
  const entryZone = entry?.zone ?? 'entry';
  for (const n of nodes.values()) {
    const o = origin(n);
    const mine = own.get(n);
    const z = n === start && entry ? entryZone : n.links.size >= 3 ? 'junction' : n.links.size === 1 ? 'alcove' : 'tunnel';
    const size = mine
      ? Math.max(w + 2, rollRange(chambers.size || w + 2, rng))
      : n === start && entry
        ? rollRange(entry.size, rng)
        : z === 'junction' && chambers.size && rng.next() < (chambers.chance ?? 1)
          ? rollRange(chambers.size, rng)
          : 0;
    if (size || landing.has(n)) {
      const e = Math.min(Math.max(0, maxExt - jit), Math.max(landing.has(n) || mine ? 1 : 0, Math.floor((size - w) / 2)));
      const zz = mine ?? (size && z !== entryZone ? 'junction' : z);
      const cut = size ? Math.min(chambers.chamfer ?? 0, e) : 0;
      const side = w + 2 * e;
      for (let yy = 0; yy < side; yy++) {
        for (let xx = 0; xx < side; xx++) {
          if (Math.min(xx, side - 1 - xx) + Math.min(yy, side - 1 - yy) < cut) continue;
          rect(o.x - e + xx, o.y - e + yy, 1, 1, zz);
        }
      }
    } else rect(o.x, o.y, w, w, z);
    const turn = [...n.links];
    if (cfg.bevel && turn.length === 2 && DIRS[turn[0]][0] !== -DIRS[turn[1]][0] && DIRS[turn[0]][1] !== -DIRS[turn[1]][1]) {
      const hx = turn.includes('e') ? 1 : -1;
      const vy = turn.includes('s') ? 1 : -1;
      for (let p = 0; p < cfg.bevel; p++) {
        for (let q = 0; p + q < cfg.bevel; q++) {
          const cx = hx > 0 ? o.x + w + p : o.x - 1 - p;
          const cy = vy > 0 ? o.y + w + q : o.y - 1 - q;
          if (!floor[cy * W0 + cx]) rect(cx, cy, 1, 1, 'tunnel');
        }
      }
    }
  }
  const maskCells = carveArena(cfg, rng, { nodes, start, dist, origin, w, rect, W0 });
  // Stubs: perpendicular dead ends off a tunnel's side, every cell round them (3 rows above and below, 2 columns
  // either side) still rock, so their walls draw like any other.
  const alcoves = cfg.alcoves;
  for (const s of alcoves ? segments : []) {
    if (rng.next() >= (alcoves!.chance ?? 0)) continue;
    const depth = rollRange(alcoves!.depth ?? 2, rng);
    const sw = Math.min(alcoves!.width ?? 2, w);
    const sides = s.axis === 'h' ? ['n', 's'] : ['w', 'e'];
    const side = sides[Math.floor(rng.next() * 2)];
    const along = s.axis === 'h' ? s.w : s.h;
    const spots: number[] = [];
    for (let k = 0; k + sw <= along; k++) spots.push(k);
    for (const k of shuffle(spots, rng)) {
      const r =
        s.axis === 'h'
          ? { x: s.x + k, y: side === 'n' ? s.y - depth : s.y + s.h, w: sw, h: depth }
          : { x: side === 'w' ? s.x - depth : s.x + s.w, y: s.y + k, w: depth, h: sw };
      let ok = true;
      for (let y = r.y - 3; y < r.y + r.h + 3 && ok; y++) {
        for (let x = r.x - 2; x < r.x + r.w + 2 && ok; x++) {
          const inSeg = x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
          ok = x >= 0 && y >= 0 && x < W0 && y < H0 && (inSeg || !floor[y * W0 + x]);
        }
      }
      if (!ok) continue;
      rect(r.x, r.y, r.w, r.h, 'alcove');
      break;
    }
  }
  fillThinWalls(floor, zone, W0, H0);
  // `arena.seal`: rock that many cells deep round a `mask`, but for the start node's own links through it; then
  // any floor cut off from the start goes back to rock.
  const seal = arena?.seal ?? 0;
  if (maskCells.size && seal) {
    for (const i of maskCells) {
      const x = i % W0;
      const y = Math.floor(i / W0);
      for (let dy = -seal; dy <= seal; dy++) {
        for (let dx = -seal; dx <= seal; dx++) {
          const j = (y + dy) * W0 + x + dx;
          if (!maskCells.has(j) && !startCells.has(j)) {
            floor[j] = 0;
            zone[j] = null;
          }
        }
      }
    }
    const so = origin(start);
    const reached = new Set([so.y * W0 + so.x]);
    for (const queue = [so.y * W0 + so.x]; queue.length; ) {
      const i = queue.pop()!;
      for (const j of [i - 1, i + 1, i - W0, i + W0]) {
        if (floor[j] && !reached.has(j)) {
          reached.add(j);
          queue.push(j);
        }
      }
    }
    for (let i = 0; i < W0 * H0; i++) {
      if (floor[i] && !reached.has(i)) {
        floor[i] = 0;
        zone[i] = null;
      }
    }
  }
  // Crop to the floor's bounds: 3 rows of wall above (cap, face start, face end), `margin` elsewhere.
  let x0 = W0;
  let y0 = H0;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < W0 * H0; i++) {
    if (!floor[i]) continue;
    const x = i % W0;
    const y = Math.floor(i / W0);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const margin = cfg.margin ?? 2;
  const cx = x0 - margin;
  const cy = y0 - Math.max(3, margin);
  const width = x1 - cx + 1 + margin;
  const height = y1 - cy + 1 + margin;
  const cropped = new Uint8Array(width * height);
  const zones: (string | null)[] = new Array(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y + cy) * W0 + x + cx;
      cropped[y * width + x] = floor[i];
      zones[y * width + x] = zone[i];
    }
  }
  const so = origin(start);
  return { width, height, floor: cropped, zone: zones, corridorWidth: w, start: { x: so.x - cx + Math.floor(w / 2), y: so.y - cy }, nodes: nodes.size };
}

// v1's `arena`: one node (the farthest from the start, or the start) blown out into one big room in nested
// rectangular `bands` round a `core` zone, or an authored `mask` floor plan. Returns the mask's cells (for `seal`).
function carveArena(
  cfg: NetworkKnobs,
  rng: Random,
  c: { nodes: Map<number, GraphNode>; start: GraphNode; dist: Map<GraphNode, number>; origin: (n: GraphNode) => Point; w: number; rect: (x: number, y: number, rw: number, rh: number, z: string) => void; W0: number },
): Set<number> {
  const arena = cfg.arena;
  const maskCells = new Set<number>();
  if (!arena) return maskCells;
  const node = arena.node === 'start' ? c.start : [...c.dist.keys()].reduce((a, b) => (c.dist.get(b)! > c.dist.get(a)! ? b : a));
  const o = c.origin(node);
  if (arena.mask) {
    const mw = Math.max(...arena.mask.map((r) => r.length));
    const [axm, aym] = arena.anchor ?? [Math.floor(mw / 2), Math.floor(arena.mask.length / 2)];
    const mx = o.x + Math.floor(c.w / 2) - axm;
    const my = o.y + Math.floor(c.w / 2) - aym;
    arena.mask.forEach((row, yy) =>
      [...row].forEach((ch, xx) => {
        const z = arena.legend?.[ch];
        if (!z) return;
        c.rect(mx + xx, my + yy, 1, 1, z);
        maskCells.add((my + yy) * c.W0 + mx + xx);
      }),
    );
    return maskCells;
  }
  if (!arena.size) return maskCells;
  const aw = rollRange(arena.size.w, rng);
  const ah = rollRange(arena.size.h, rng);
  const ax = o.x + Math.floor(c.w / 2) - Math.floor(aw / 2);
  const ay = o.y + Math.floor(c.w / 2) - Math.floor(ah / 2);
  const bands = arena.bands ?? [];
  const ring = bands.reduce((s, b) => s + b.depth, 0);
  for (let y = ay; y < ay + ah; y++) {
    for (let x = ax; x < ax + aw; x++) {
      const d = Math.min(x - ax, ax + aw - 1 - x, y - ay, ay + ah - 1 - y);
      if (Math.min(x - ax, ax + aw - 1 - x) + Math.min(y - ay, ay + ah - 1 - y) < (arena.chamfer ?? 0)) continue;
      let z = arena.core ?? 'arena';
      for (let k = 0, s = 0; k < bands.length; k++) {
        s += bands[k].depth;
        if (d < s) {
          z = bands[k].zone;
          break;
        }
      }
      const cornerX = x === ax + ring || x === ax + aw - 1 - ring;
      const cornerY = y === ay + ring || y === ay + ah - 1 - ring;
      if (arena.round && bands.length && d >= ring && cornerX && cornerY) z = bands[bands.length - 1].zone;
      c.rect(x, y, 1, 1, z);
    }
  }
  return maskCells;
}

export { DIRS, DIR_KEYS, OPPOSITE, carveNetwork, rollRange, shuffle };
export type { Carved, Dir, Graph, GraphNode, Point };
