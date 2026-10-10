// Routing paved roads: only along the grid's axes (never diagonal), with `turn` added at every change of
// direction, so they come out as long straight runs and few corners. Stairs are never used. A* over
// (tile, heading) states; no U-turns.
import type { Walk } from './walk.ts';

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

function findAxisRoute(walk: Walk, cost: Float32Array, from: number, to: number, turn: number, minCost: number): number[] | null {
  const { w, h, kind, level, stair } = walk;
  const n = kind.length;
  const g = new Float64Array(n * 4).fill(Infinity);
  const came = new Int32Array(n * 4).fill(-1);
  const tx = to % w;
  const ty = (to - tx) / w;
  const heuristic = (i: number) => (Math.abs((i % w) - tx) + Math.abs(Math.floor(i / w) - ty)) * minCost;
  // Binary heap of states by priority.
  const items: number[] = [];
  const pri: number[] = [];
  const push = (s: number, p: number) => {
    let k = items.length;
    items.push(s);
    pri.push(p);
    while (k > 0 && pri[(k - 1) >> 1]! > p) {
      const up = (k - 1) >> 1;
      [items[k], pri[k]] = [items[up]!, pri[up]!];
      k = up;
    }
    [items[k], pri[k]] = [s, p];
  };
  const pop = () => {
    const top = items[0]!;
    const [ls, lp] = [items.pop()!, pri.pop()!];
    if (items.length) {
      let k = 0;
      for (let c = 1; c < items.length; c = 2 * k + 1) {
        if (c + 1 < items.length && pri[c + 1]! < pri[c]!) c++;
        if (pri[c]! >= lp) break;
        [items[k], pri[k]] = [items[c]!, pri[c]!];
        k = c;
      }
      [items[k], pri[k]] = [ls, lp];
    }
    return top;
  };

  for (let d = 0; d < 4; d++) {
    g[from * 4 + d] = 0;
    push(from * 4 + d, heuristic(from));
  }
  let goal = -1;
  while (items.length) {
    const s = pop();
    const i = s >> 2;
    const d = s & 3;
    if (i === to) {
      goal = s;
      break;
    }
    const x = i % w;
    const y = (i - x) / w;
    for (let nd = 0; nd < 4; nd++) {
      if (nd === ((d + 2) & 3)) continue;
      const nx = x + DIRS[nd]![0];
      const ny = y + DIRS[nd]![1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!kind[j] || stair[j] || level[j] !== level[i] || !(cost[j]! < Infinity)) continue;
      const c = g[s]! + cost[j]! + (nd === d ? 0 : turn);
      const t = j * 4 + nd;
      if (c < g[t]!) {
        g[t] = c;
        came[t] = s;
        push(t, c + heuristic(j));
      }
    }
  }
  if (goal < 0) return null;
  const path: number[] = [];
  for (let s = goal; s >= 0; s = came[s]!) path.push(s >> 2);
  return path.reverse();
}

export { findAxisRoute };
