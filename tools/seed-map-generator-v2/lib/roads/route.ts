// Routing helpers shared by every kind of route (./network.ts, ./areas.ts): per-tile walking costs, and
// walking a route through waypoints.
import type { Random } from '../random.ts';
import { noise } from '../biome/noise.ts';
import { ROADS } from '../config/roads.ts';
import { KIND, findRoute, straighten, nearestOpen, distTo, grow } from './walk.ts';
import type { Walk } from './walk.ts';
import type { Grid } from '../types.ts';

const range = (rng: Random, [a, b]: readonly number[]): number => a + (b - a) * rng.next();
function weighted(rng: Random, weights: readonly number[]): number {
  let r = rng.next() * weights.reduce((s, v) => s + v, 0);
  for (const [i, v] of weights.entries()) if ((r -= v) < 0) return i;
  return weights.length - 1;
}

// Per-tile walking cost (Infinity on blocked ground and open water): 1 + `wander` × noise + the shore
// margin on land, `water` on streams and rivers, + `edge` beside blocked ground; × `foundation` on
// `buildable` tiles (an area's foundations, which routes go round rather than through).
function baseCost(grid: Grid, walk: Walk, buildable: Uint8Array, salt: string, wander: number, water: number, edge: number): Float32Array {
  const field = noise(salt);
  const { scale, edgeDist } = ROADS.cost;
  const cost = new Float32Array(walk.kind.length);
  for (let i = 0; i < cost.length; i++) {
    const k = walk.kind[i];
    if (k === KIND.blocked || walk.lake[i]) {
      cost[i] = Infinity;
      continue;
    }
    const x = i % walk.w;
    const y = (i - x) / walk.w;
    const step = (k === KIND.water ? water : 1 + wander * field.field(grid.x + x, grid.y + y, scale) + ROADS.shore.cost * walk.shore[i]!) + (walk.open[i]! <= edgeDist ? edge : 0);
    cost[i] = buildable[i] ? step * ROADS.cost.foundation : step;
  }
  return cost;
}

// Cost for one route: the base, times `reuse` on any road so far and `near` just beside one (so routes
// share a road or keep clear of it, never run alongside), and `avoid` within `avoidDist` of `avoidSet`.
function routeCost(walk: Walk, base: Float32Array, onRoad: Uint8Array, avoidSet: Set<number>) {
  const cost = Float32Array.from(base);
  const { reuse, near, nearDist } = ROADS.cost;
  const away = distTo(onRoad, walk.w, walk.h);
  for (let i = 0; i < cost.length; i++) cost[i] = cost[i]! * (onRoad[i] ? reuse : away[i]! <= nearDist ? near : 1);
  if (avoidSet.size) {
    const mask = new Uint8Array(cost.length);
    for (const i of avoidSet) mask[i] = 1;
    const band = grow(mask, walk.w, walk.h, ROADS.cost.avoidDist);
    for (let i = 0; i < cost.length; i++) if (band[i]) cost[i] = cost[i]! * ROADS.cost.avoid;
  }
  // Smoothing may not pull a route into the strip beside a road.
  const allow = (t: number) => onRoad[t] === 1 || away[t]! > nearDist;
  return { cost, allow };
}

// A waypoint between tiles a and b: somewhere along the middle of the line, pushed off it to one side by
// a share of its length, so a route bows instead of running straight. Null if nothing walkable is near.
function bend(rng: Random, walk: Walk, a: number, b: number): number | null {
  const { at, amp } = ROADS.bends;
  const [ax, ay, bx, by] = [a % walk.w, Math.floor(a / walk.w), b % walk.w, Math.floor(b / walk.w)];
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 24) return null;
  const t = range(rng, at);
  const off = (rng.next() < 0.5 ? -1 : 1) * range(rng, amp) * len;
  return nearestOpen(walk, ax + (bx - ax) * t - ((by - ay) / len) * off, ay + (by - ay) * t + ((bx - ax) / len) * off, 20);
}

// The cheapest route through each waypoint in turn (nulls skipped), its grid steps pulled into short
// straight chords over tiles `allow` passes. Null if any leg cannot be walked.
function through(walk: Walk, { cost, allow }: ReturnType<typeof routeCost>, points: (number | null)[], minCost: number): number[] | null {
  const stops = points.filter((p): p is number => p !== null);
  const path = [stops[0]!];
  for (let k = 1; k < stops.length; k++) {
    const leg = findRoute(walk, cost, path.at(-1)!, stops[k]!, minCost);
    if (!leg) return null;
    path.push(...leg.slice(1));
  }
  return straighten(walk, path, cost, ROADS.bends.chord, allow);
}

export { range, weighted, baseCost, routeCost, bend, through };
