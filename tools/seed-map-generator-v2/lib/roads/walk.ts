// Where a road may go over the finished terrain, and the router. A tile is land, water (a river or lake,
// at ground level) or blocked (ledge / cliff / pond art, a pond or hole floor). A step keeps to one level,
// except onto or off a stair; a diagonal step needs both tiles beside it open on the same level, so a
// route never squeezes between two blocked corners.
import { getLayer } from '../world.ts';
import { groundMaterialOf } from '../tiles.ts';
import { LIQUIDS, MATERIAL_ORDER } from '../config/biomes/index.ts';
import { distOut, and, erode } from '../depth/morph.ts';
import { ROADS } from '../config/roads.ts';
import type { Depth, Grid } from '../types.ts';

export const KIND = { blocked: 0, land: 1, water: 2 } as const;

export interface Walk {
  w: number;
  h: number;
  kind: Uint8Array;
  level: Int8Array;
  stair: Uint8Array;
  comp: Int32Array; // walkable component per tile (-1 blocked); water counts as walkable
  main: number; // the largest component
  open: Float32Array; // tiles to the nearest blocked tile
  shore: Float32Array; // 0 … 1 on land: how deep into a water body's margin (ROADS.shore) the tile lies
  lake: Uint8Array; // open water (over ROADS.shore.largeWidth across): never forded or bridged
}

const rank = new Map(MATERIAL_ORDER.map((m, i) => [m, i + 1]));

// Each tile's own material: the highest-ranked ground among its layers (the autotiler draws a tile's
// own material on top), dirt if none.
function materialsOf(grid: Grid): string[] {
  const layers = ['ground-base', 'ground-underlay', 'ground-overlay'].map((n) => getLayer(grid, n)!.data);
  const out: string[] = new Array(grid.width * grid.height);
  for (let i = 0; i < out.length; i++) {
    let best = 'dirt';
    for (const data of layers) {
      const m = data[i] ? groundMaterialOf(data[i]!) : null;
      if (m && (rank.get(m) ?? 0) > (rank.get(best) ?? 0)) best = m;
    }
    out[i] = best;
  }
  return out;
}

function buildWalk(grid: Grid, depth: Depth, materials: string[]): Walk {
  const { width: w, height: h } = grid;
  const objects = getLayer(grid, 'objects')!.data;
  const decor = getLayer(grid, 'ground-decor')!.data;
  const n = w * h;
  const kind = new Uint8Array(n);
  const stair = new Uint8Array(n);
  const level = Int8Array.from(depth.level);
  for (let i = 0; i < n; i++) {
    stair[i] = decor[i] ? 1 : 0;
    if (depth.floor[i] || (objects[i] && !stair[i])) kind[i] = KIND.blocked;
    else kind[i] = LIQUIDS.includes(materials[i]!) ? KIND.water : KIND.land;
  }
  const walk: Walk = { w, h, kind, level, stair, comp: new Int32Array(n).fill(-1), main: -1, open: distOut(kind.map((k) => (k ? 1 : 0)), w, h), ...shoreOf(kind, depth, w, h) };

  // Components over the step rule, largest = main.
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (!kind[s] || walk.comp[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    walk.comp[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      for (const j of sides(walk, i)) {
        if (walk.comp[j] < 0 && canStep(walk, i, j)) {
          walk.comp[j] = id;
          stack.push(j);
        }
      }
    }
    sizes.push(size);
  }
  walk.main = sizes.indexOf(Math.max(...sizes));
  return walk;
}

// Per land tile, how far into the margin round water it lies (and which water is open water): 1 at the water's edge, fading to 0 at the
// margin's width — `small` round streams and ponds, `large` round open water over `largeWidth` tiles
// across (so a river running out of a lake keeps the small margin).
function shoreOf(kind: Uint8Array, depth: Depth, w: number, h: number) {
  const { small, large, largeWidth } = ROADS.shore;
  const water = Uint8Array.from(kind, (k, i) => (k === KIND.water || depth.floor[i] === 1 ? 1 : 0));
  const r = largeWidth / 2;
  const big = and(grow(erode(water, w, h, r), w, h, r + 1), water);
  const dSmall = distTo(water, w, h);
  const dLarge = distTo(big, w, h);
  const fall = (d: number, m: number) => (d > 0 && d <= m ? ((m - d + 1) / m) ** 1.5 : 0);
  const shore = Float32Array.from(water, (v, i) => (v ? 0 : Math.max(fall(dSmall[i]!, small), fall(dLarge[i]!, large))));
  return { shore, lake: big };
}

// Per cell, its distance to the nearest cell of `mask` (0 inside it; past the grid is never in it, unlike
// morph.ts's `distOut`, which would make the grid's edge read as near). Two-pass chamfer.
function distTo(mask: Uint8Array, w: number, h: number): Float32Array {
  const d = Float32Array.from(mask, (v) => (v ? 0 : Infinity));
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? Infinity : d[y * w + x]!);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + Math.SQRT2, at(x + 1, y - 1) + Math.SQRT2);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + Math.SQRT2, at(x - 1, y + 1) + Math.SQRT2);
    }
  }
  return d;
}

// Cells within `r` of `mask`.
const grow = (mask: Uint8Array, w: number, h: number, r: number): Uint8Array => Uint8Array.from(distTo(mask, w, h), (d) => (d <= r ? 1 : 0));

function sides(walk: Walk, i: number): number[] {
  const { w, h } = walk;
  const x = i % w;
  const y = (i - x) / w;
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < w - 1) out.push(i + 1);
  if (y > 0) out.push(i - w);
  if (y < h - 1) out.push(i + w);
  return out;
}

const canStep = (walk: Walk, i: number, j: number): boolean =>
  walk.kind[j]! > 0 && (walk.level[i] === walk.level[j] || walk.stair[i] === 1 || walk.stair[j] === 1);

function canDiagonal(walk: Walk, i: number, j: number, a: number, b: number): boolean {
  const { kind, level, stair } = walk;
  if (stair[i] || stair[j] || !kind[j] || !kind[a] || !kind[b]) return false;
  return level[i] === level[j] && level[a] === level[i] && level[b] === level[i];
}

// A binary min-heap of tile indices by priority.
function createHeap() {
  const items: number[] = [];
  const pri: number[] = [];
  const push = (item: number, p: number) => {
    let k = items.length;
    items.push(item);
    pri.push(p);
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (pri[up]! <= p) break;
      [items[k], pri[k]] = [items[up]!, pri[up]!];
      k = up;
    }
    items[k] = item;
    pri[k] = p;
  };
  const pop = (): number => {
    const top = items[0]!;
    const lastItem = items.pop()!;
    const lastPri = pri.pop()!;
    if (items.length) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= items.length) break;
        if (c + 1 < items.length && pri[c + 1]! < pri[c]!) c++;
        if (pri[c]! >= lastPri) break;
        [items[k], pri[k]] = [items[c]!, pri[c]!];
        k = c;
      }
      items[k] = lastItem;
      pri[k] = lastPri;
    }
    return top;
  };
  return { push, pop, size: () => items.length };
}

const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

// The cheapest route from tile `from` to tile `to` (A*, 8 directions), entering tile i costing cost[i]
// (× √2 diagonally; Infinity = never). `minCost` is the lowest any tile costs, for the heuristic.
// Null if `to` cannot be reached.
function findRoute(walk: Walk, cost: Float32Array, from: number, to: number, minCost: number): number[] | null {
  const { w } = walk;
  const n = walk.kind.length;
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const tx = to % w;
  const ty = (to - tx) / w;
  const heuristic = (i: number) => {
    const dx = Math.abs((i % w) - tx);
    const dy = Math.abs(Math.floor(i / w) - ty);
    return (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * minCost;
  };
  const heap = createHeap();
  g[from] = 0;
  heap.push(from, heuristic(from));
  while (heap.size()) {
    const i = heap.pop();
    if (i === to) break;
    if (closed[i]) continue;
    closed[i] = 1;
    const relax = (j: number, step: number) => {
      const c = g[i]! + cost[j]! * step;
      if (c < g[j]!) {
        g[j] = c;
        came[j] = i;
        heap.push(j, c + heuristic(j));
      }
    };
    for (const j of sides(walk, i)) if (canStep(walk, i, j) && cost[j]! < Infinity) relax(j, 1);
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of DIAG) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= walk.h) continue;
      const j = ny * w + nx;
      if (cost[j]! < Infinity && canDiagonal(walk, i, j, y * w + nx, ny * w + x)) relax(j, Math.SQRT2);
    }
  }
  if (from !== to && came[to] < 0) return null;
  const path = [to];
  while (path.at(-1) !== from) path.push(came[path.at(-1)!]!);
  return path.reverse();
}

// Tiles of the straight line from a to b, 4-connected (every tile the line passes through).
function lineTiles(walk: Walk, a: number, b: number): number[] {
  const { w } = walk;
  let x = a % w;
  let y = (a - x) / w;
  const x1 = b % w;
  const y1 = (b - x1) / w;
  const dx = Math.abs(x1 - x);
  const dy = Math.abs(y1 - y);
  const sx = x1 > x ? 1 : -1;
  const sy = y1 > y ? 1 : -1;
  const out = [a];
  for (let ix = 0, iy = 0; ix < dx || iy < dy;) {
    if ((0.5 + ix) / dx < (0.5 + iy) / dy || dy === 0) {
      x += sx;
      ix++;
    } else {
      y += sy;
      iy++;
    }
    out.push(y * w + x);
  }
  return out;
}

// The route pulled straight: from each kept point, on to the farthest later point (up to `look` ahead)
// the straight line to which stays on one level, off stairs, on tiles `cost` allows, and on the route
// itself or tiles `allow` passes.
function straighten(walk: Walk, path: number[], cost: Float32Array, look = 160, allow: (t: number) => boolean = () => true): number[] {
  const own = new Set(path);
  const clear = (a: number, b: number) =>
    lineTiles(walk, a, b).every((t) => cost[t]! < Infinity && walk.kind[t] && !walk.stair[t] && walk.level[t] === walk.level[a] && (own.has(t) || allow(t)));
  const out = [path[0]!];
  let k = 0;
  while (k < path.length - 1) {
    let next = k + 1;
    for (let m = Math.min(path.length - 1, k + look); m > k + 1; m--) {
      if (clear(path[k]!, path[m]!)) {
        next = m;
        break;
      }
    }
    const seg = next === k + 1 ? [path[next]!] : lineTiles(walk, path[k]!, path[next]!).slice(1);
    out.push(...seg);
    k = next;
  }
  return out;
}

// The nearest tile to grid point (x, y) on the main component, on land, off stairs, within `max` tiles.
function nearestOpen(walk: Walk, x: number, y: number, max = 40): number | null {
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let r = 0; r <= max; r++) {
    let best: number | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const px = cx + dx;
        const py = cy + dy;
        if (px < 0 || py < 0 || px >= walk.w || py >= walk.h) continue;
        const t = py * walk.w + px;
        if (walk.comp[t] !== walk.main || walk.kind[t] !== KIND.land || walk.stair[t]) continue;
        if (dx * dx + dy * dy < bestD) [best, bestD] = [t, dx * dx + dy * dy];
      }
    }
    if (best !== null) return best;
  }
  return null;
}

// The longest run of consecutive water tiles along a route.
function longestWater(walk: Walk, path: number[]): number {
  let best = 0;
  let run = 0;
  for (const i of path) {
    run = walk.kind[i] === KIND.water ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export { distTo, grow, materialsOf, buildWalk, findRoute, straighten, nearestOpen, longestWater };
