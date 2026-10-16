// Walkability inside an area as the layers build it, for the navigability guarantees (walls' gates, the
// props' route check, verify): a tile is walkable when it is on the map, not water, not under tree / ledge /
// cliff art (`objects`), not solid (footprints, walls, fences, blocking props) and holds no interactable
// (a cuttable chain-link segment counts as walkable with the tool). Moves between levels only on a stair.
// The player arrives from the wilderness: the flood starts from the largest walkable piece outside the
// foundations.
import type { Canvas } from './canvas.ts';

function walkableOf(c: Canvas, withTool: boolean): Uint8Array {
  const n = c.area.width * c.area.height;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = !c.water[i] && !c.terrain.floor[i] && !c.objects[i] && !c.solid[i] ? 1 : 0;
  for (const it of c.interactables) if (!(withTool && it.soft)) out[it.y * c.area.width + it.x] = 0;
  return out;
}

// 4-connected flood over `walkable` from `seeds`.
function flood(c: Canvas, walkable: Uint8Array, seeds: number[]): Uint8Array {
  const { width: W, height: H } = c.area;
  const { level, stair } = c.terrain;
  const seen = new Uint8Array(W * H);
  const queue: number[] = [];
  for (const s of seeds) if (walkable[s] && !seen[s]) (seen[s] = 1), queue.push(s);
  for (let k = 0; k < queue.length; k++) {
    const t = queue[k];
    const [x, y] = [t % W, Math.floor(t / W)];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (seen[n] || !walkable[n] || (level[n] !== level[t] && !stair[n] && !stair[t])) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return seen;
}

// The largest walkable piece outside every foundation: where a player walks in from.
function entrances(c: Canvas, walkable: Uint8Array, inFoundation: (i: number) => boolean): number[] {
  const n = c.area.width * c.area.height;
  const outside = Uint8Array.from(walkable, (v, i) => (v && !inFoundation(i) ? 1 : 0));
  const done = new Uint8Array(n);
  let best: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!outside[i] || done[i]) continue;
    const piece = flood(c, outside, [i]);
    const cells: number[] = [];
    for (let k = 0; k < n; k++) if (piece[k]) (done[k] = 1), cells.push(k);
    if (cells.length > best.length) best = cells;
  }
  return best;
}

export { walkableOf, flood, entrances };
