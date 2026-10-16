// Routing inside an area, for the area roads (lib/areas/roads.ts): `walk`, a cheapest 4-connected walk over
// open tiles that turns rarely and prefers tiles already on a path.
import type { Canvas } from './canvas.ts';

const TURN = 0.3; // extra cost of turning, so walks run straight
const SHARED = 0.25; // cost multiplier on a tile already on a path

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

// The cheapest 4-connected walk from `from` to `to` (a tile, or a mask of tiles: the nearest wins) over `open`
// tiles (the ends need not be open), level to level only over a stair; `step` is a per-tile cost (default 1).
// Null if none.
function walk(c: Canvas, open: Uint8Array, shared: Uint8Array, from: number, to: number | Uint8Array, step?: Float32Array): number[] | null {
  const { width, height } = c.area;
  const { level, stair } = c.terrain;
  const isEnd = typeof to === 'number' ? (n: number) => n === to : (n: number) => to[n] === 1;
  const cost = new Float32Array(width * height).fill(Infinity);
  const prev = new Int32Array(width * height).fill(-1);
  const heap = new Heap();
  cost[from] = 0;
  heap.push([0, from]);
  while (heap.size) {
    const [d, t] = heap.pop();
    if (d > cost[t]) continue;
    if (isEnd(t)) {
      const path = [t];
      while (prev[path[0]] >= 0) path.unshift(prev[path[0]]);
      return path;
    }
    const [x, y] = [t % width, Math.floor(t / width)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (!open[n] && !isEnd(n)) continue;
      if (level[n] !== level[t] && !stair[n] && !stair[t]) continue;
      const before = prev[t] >= 0 ? t - prev[t] : 0;
      const turn = before && before !== n - t ? TURN : 0;
      const next = d + (shared[n] ? SHARED : (step?.[n] ?? 1)) + turn;
      if (next < cost[n]) {
        cost[n] = next;
        prev[n] = t;
        heap.push([next, n]);
      }
    }
  }
  return null;
}

export { walk };
