// Paths inside an area (lib/config/area-content.ts `paths`): a walkway from every building's door to the
// south edge of the foundation holding the door (its gate). Nodes are joined by
// a minimum spanning tree, each edge a shortest walk through the foundations that leaves buildings,
// zones alone and prefers to share an existing path. Foundations that do not touch
// (a split area) are joined gate to gate by a route over the terrain between them, level by level and over
// stairs (lib/roads/walk.ts). The tiles are then painted in the
// spec's ground material and the ground re-autotiled round them, as the world's roads are (lib/roads/paint.ts).
import { paintGround, rankOf, removeSlivers } from '../biome/autotile.ts';
import { buildWalk, findRoute, materialsOf } from '../roads/walk.ts';
import { addSheet, inside, mark } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import type { PathSpec } from '../config/area-content.ts';
import type { Depth, Grid, Point, Rect } from '../types.ts';

// A way out of the area: the tile just inside a gate, and the direction out.
export interface Exit extends Point {
  dx: number;
  dy: number;
}

// A building's doorstep: the tile in front of its door, and the tiles between (the door's clear rows).
export interface Front extends Point {
  stub: Point[];
}

// The ground an area stands on, map-local per tile: its ledge level, 1 where a pond or void is, 1 where a stair is.
export interface Terrain {
  level: number[];
  floor: number[];
  stair: number[];
}

const OUT = 24; // tiles a gate's way out may run to find a road

const TURN = 0.3; // extra cost of turning, so walks run straight
const SHARED = 0.25; // cost multiplier on a tile already on a path
const ROAD = 0.5; // cost of a painted road tile: a link may ride one

// Binary min-heap of [priority, tile].
class Heap {
  private items: [number, number][] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: [number, number]): void {
    const a = this.items;
    a.push(item);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

// The cheapest 4-connected walk from `from` to `to` over `open` tiles (the ends need not be open); null if none.
function walk(c: Canvas, open: Uint8Array, shared: Uint8Array, from: number, to: number): number[] | null {
  const { width, height } = c.area;
  const cost = new Float32Array(width * height).fill(Infinity);
  const prev = new Int32Array(width * height).fill(-1);
  const heap = new Heap();
  cost[from] = 0;
  heap.push([0, from]);
  while (heap.size) {
    const [d, t] = heap.pop();
    if (d > cost[t]) continue;
    if (t === to) {
      const path = [t];
      while (prev[path[0]] >= 0) path.unshift(prev[path[0]]);
      return path;
    }
    const [x, y] = [t % width, Math.floor(t / width)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (!open[n] && n !== to) continue;
      const before = prev[t] >= 0 ? t - prev[t] : 0;
      const turn = before && before !== n - t ? TURN : 0;
      const next = d + (shared[n] ? SHARED : 1) + turn;
      if (next < cost[n]) {
        cost[n] = next;
        prev[n] = t;
        heap.push([next, n]);
      }
    }
  }
  return null;
}

// Paints `spec.material` on the tiles and re-autotiles the ground round them.
function paintTiles(c: Canvas, tiles: Set<number>, material: string): void {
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
  for (const t of tiles) {
    if (rankOf(material) < rankOf(m[t])) continue;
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
    const near = [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => changed[(Math.min(h - 1, Math.max(0, Math.floor(t / w) + dy))) * w + Math.min(w - 1, Math.max(0, (t % w) + dx))]));
    if (!near || c.structures[t] || c.objects[t]) continue;
    [c.base[t], c.under[t], c.over[t]] = [fresh.base[t], fresh.underlay[t], fresh.overlay[t]];
  }
  addSheet(c, material);
}

// From a gate straight out until a painted road: the tiles, or none if no road lies within `OUT` tiles
// (or something stands in the way).
function wayOut(c: Canvas, e: Exit): number[] {
  const { width, height } = c.area;
  const out: number[] = [];
  for (let k = 1; k <= OUT; k++) {
    const [x, y] = [e.x + e.dx * k, e.y + e.dy * k];
    if (x < 0 || y < 0 || x >= width || y >= height) return [];
    const t = y * width + x;
    if (c.water[t] || c.structures[t] || c.objects[t]) return [];
    out.push(t);
    if (c.road[t]) return out;
  }
  return [];
}

// The foundations grouped by touching: two that touch (or overlap) are one island, as one stretch of building ground.
function islandsOf(c: Canvas): number[][] {
  const group = c.foundations.map((_, k) => k);
  const root = (k: number): number => (group[k] === k ? k : (group[k] = root(group[k])));
  const touch = (a: Rect, b: Rect) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
  c.foundations.forEach((a, i) => c.foundations.forEach((b, j) => j > i && touch(a, b) && (group[root(j)] = root(i))));
  const out = new Map<number, number[]>();
  c.foundations.forEach((_, k) => out.set(root(k), [...(out.get(root(k)) ?? []), k]));
  return [...out.values()];
}

// The area's own ground as a walk (lib/roads/walk.ts): ledges, ponds, stairs and trees decide where it goes.
function areaWalk(c: Canvas, terrain: Terrain) {
  const { x, y, width, height } = c.area;
  const grid: Grid = {
    x,
    y,
    width,
    height,
    tilesets: [],
    layers: [
      { name: 'ground-base', data: c.base },
      { name: 'ground-underlay', data: c.under },
      { name: 'ground-overlay', data: c.over },
      { name: 'objects', data: c.objects },
      { name: 'ground-decor', data: terrain.stair },
    ],
  };
  const depth: Depth = { x, y, width, height, level: terrain.level, floor: terrain.floor, regions: [], stairs: [], unreached: [], stats: {} };
  return buildWalk(grid, depth, materialsOf(grid));
}

// Joins the islands of a split area, nearest gates first (a minimum spanning tree): each link a route over
// the terrain from the tile outside one island's gate to the tile outside another's, plus the way through
// the gate. Returns the tiles and how many links were laid and how many islands no route reached.
function joinIslands(c: Canvas, terrain: Terrain, exits: Exit[], width2: boolean): { tiles: Set<number>; links: number; missed: number } {
  const { width } = c.area;
  const islands = islandsOf(c);
  const tiles = new Set<number>();
  if (islands.length < 2) return { tiles, links: 0, missed: 0 };

  const walk = areaWalk(c, terrain);
  const cost = new Float32Array(walk.kind.length);
  const blocked = (t: number) => walk.kind[t] !== 1 || c.water[t] || c.taken[t] || c.structures[t] || c.objects[t] || c.zone[t];
  for (let t = 0; t < cost.length; t++) cost[t] = blocked(t) ? Infinity : c.road[t] ? ROAD : 1;
  for (const f of c.foundations) {
    for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) cost[y * width + x] = Infinity;
  }

  // Per island, its gates as the three tiles through them (inside, edge, outside); a gate whose far
  // tile is off the map or not free ground has no way out.
  const ports = islands.map((ks) =>
    exits
      .filter((e) => ks.some((k) => inside({ x: e.x, y: e.y, width: 1, height: 1 }, c.foundations[k])))
      .map((e) => ({ x: e.x + e.dx * 2, y: e.y + e.dy * 2, stub: [0, 1, 2].map((n) => (e.y + e.dy * n) * width + e.x + e.dx * n) }))
      .filter((p) => p.x >= 0 && p.y >= 0 && p.x < width && p.y < c.area.height && cost[p.y * width + p.x] < Infinity)
      .map((p) => ({ end: p.y * width + p.x, stub: p.stub })),
  );
  const dist = (a: number, b: number) => Math.max(Math.abs((a % width) - (b % width)), Math.abs(Math.floor(a / width) - Math.floor(b / width)));

  const joined = [0];
  const rest = islands.map((_, i) => i).slice(1);
  let links = 0;
  while (rest.length) {
    // Every gate pair between a joined island and one still apart, closest first; the first that routes wins.
    const pairs = joined.flatMap((a) => rest.flatMap((b) => ports[a].flatMap((p) => ports[b].map((q) => ({ b, p, q, d: dist(p.end, q.end) })))));
    pairs.sort((u, v) => u.d - v.d);
    let hit: (typeof pairs)[number] | null = null;
    let route: number[] | null = null;
    for (const pair of pairs) {
      route = findRoute(walk, cost, pair.p.end, pair.q.end, SHARED);
      if (route) {
        hit = pair;
        break;
      }
    }
    if (!hit || !route) break;
    for (const t of [...route, ...hit.p.stub, ...hit.q.stub]) {
      tiles.add(t);
      if (cost[t] < Infinity) cost[t] = Math.min(cost[t], SHARED);
    }
    links++;
    joined.push(hit.b);
    rest.splice(rest.indexOf(hit.b), 1);
  }

  // Widen the walk as the foundation paths are: east and south neighbours on the same level, not stairs, still free.
  if (width2) {
    for (const t of [...tiles]) {
      for (const n of [t + 1, t + width, t + width + 1]) {
        if (n % width !== 0 && n < cost.length && cost[n] < Infinity && terrain.level[n] === terrain.level[t] && !terrain.stair[n] && !terrain.stair[t]) tiles.add(n);
      }
    }
  }
  return { tiles, links, missed: rest.length };
}

// Lays the paths and returns how many tiles they cover, how many links join the islands of a split area
// and how many islands stay apart. `fronts` are the doorsteps, `exits` the gates.
function layPaths(c: Canvas, spec: PathSpec, fronts: Front[], exits: Exit[], terrain: Terrain): { tiles: number; links: number; missed: number } {
  const { width } = c.area;
  const open = new Uint8Array(c.taken.length);
  for (const f of c.foundations) {
    for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) open[y * width + x] = 1;
  }
  for (let i = 0; i < open.length; i++) if (c.taken[i] || c.zone[i]) open[i] = 0;
  const nodes = [...exits, ...fronts].map((p) => p.y * width + p.x);
  if (nodes.length < 2 && islandsOf(c).length < 2) return { tiles: 0, links: 0, missed: 0 };

  const shared = new Uint8Array(open.length);
  const tiles = new Set<number>();
  const joined = nodes.slice(0, 1);
  const rest = nodes.slice(1);
  const dist = (a: number, b: number) => Math.abs((a % width) - (b % width)) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
  while (rest.length) {
    // The closest pair, then the shortest route from the new node to any joined one, nearest first.
    let target = 0;
    let bd = Infinity;
    rest.forEach((b, j) => joined.forEach((a) => dist(a, b) < bd && ((bd = dist(a, b)), (target = j))));
    const b = rest.splice(target, 1)[0];
    for (const a of [...joined].sort((p, q) => dist(p, b) - dist(q, b))) {
      const route = walk(c, open, shared, a, b);
      if (!route) continue;
      for (const t of route) {
        shared[t] = 1;
        tiles.add(t);
      }
      break;
    }
    joined.push(b);
  }
  for (const f of fronts) for (const s of f.stub) tiles.add(s.y * width + s.x);

  // Widen the walk: each centreline tile also takes its east and south neighbours (width 2) when free ground.
  const painted = new Set(tiles);
  if ((spec.width ?? 2) > 1) {
    for (const t of tiles) {
      for (const n of [t + 1, t + width, t + width + 1]) if (open[n] && n % width !== 0) painted.add(n);
    }
  }
  // The gates' ways out to a road beyond the foundation.
  for (const e of exits) {
    const out = wayOut(c, e);
    for (const t of out) {
      painted.add(t);
      if ((spec.width ?? 2) > 1 && !c.water[t + 1] && !c.structures[t + 1] && !c.objects[t + 1] && !c.taken[t + 1]) painted.add(t + 1);
    }
  }
  const between = joinIslands(c, terrain, exits, (spec.width ?? 2) > 1);
  for (const t of between.tiles) painted.add(t);
  for (const t of painted) mark(c, { x: t % width, y: Math.floor(t / width), width: 1, height: 1 });
  paintTiles(c, painted, spec.material);
  return { tiles: painted.size, links: between.links, missed: between.missed };
}

export { layPaths };
