// Area connections: the areas obey the terrain, and the roads guarantee the areas a way through it.
// Every overworld link between two areas gets a route from somewhere inside one to somewhere inside the
// other — never their centers — walked like a natural route, so it runs along existing roads wherever
// they already lead that way and strikes out on its own only where none does. Most stay invisible (the
// player just runs across open ground); some are drawn. A route that cannot be found is reported in the
// stats, never forced through the terrain.
import { seeded } from '../random.ts';
import type { Random } from '../random.ts';
import { ROADS } from '../config/roads.ts';
import { KIND, nearestOpen, longestWater } from './walk.ts';
import type { Walk } from './walk.ts';
import { range, weighted, routeCost, bend, through } from './route.ts';
import type { Rect, RoadRoute } from '../types.ts';

export interface AreaRect extends Rect {
  id: string; // grid-local x / y
}

const inside = (walk: Walk, r: Rect, t: number) => {
  const x = t % walk.w;
  const y = (t - x) / walk.w;
  return x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
};

// A walkable tile inside `area`, off its `buildable` foundations: near a random point of its inner part
// (`inset` of it trimmed off each side), else the walkable tile of it nearest its middle. Null if none of it is
// walkable.
function endIn(rng: Random, walk: Walk, area: AreaRect, buildable: Uint8Array): number | null {
  const { inset, tries } = ROADS.areas;
  for (let k = 0; k < tries; k++) {
    const x = area.x + area.width * range(rng, [inset, 1 - inset]);
    const y = area.y + area.height * range(rng, [inset, 1 - inset]);
    const t = nearestOpen(walk, x, y, Math.min(area.width, area.height) / 2);
    if (t !== null && inside(walk, area, t) && !buildable[t]) return t;
  }
  let best: number | null = null;
  let bestD = Infinity;
  for (let y = Math.max(0, area.y); y < Math.min(walk.h, area.y + area.height); y++) {
    for (let x = Math.max(0, area.x); x < Math.min(walk.w, area.x + area.width); x++) {
      const t = y * walk.w + x;
      if (walk.comp[t] !== walk.main || walk.kind[t] !== KIND.land || walk.stair[t]) continue;
      const d = (x - area.x - area.width / 2) ** 2 + (y - area.y - area.height / 2) ** 2;
      if (d < bestD) [best, bestD] = [t, d];
    }
  }
  return best;
}

// One route per linked pair of areas, added to `routes` (and `onRoad`, so later ones share it).
function connectAreas(walk: Walk, natural: Float32Array, bridged: Float32Array, areas: AreaRect[], links: [string, string][], routes: RoadRoute[], onRoad: Uint8Array, buildable: Uint8Array) {
  const rng = seeded('roads:areas');
  const byId = new Map(areas.map((a) => [a.id, a]));
  const failed: string[] = [];
  let reused = 0;
  for (const [from, to] of links) {
    const A = byId.get(from)!;
    const B = byId.get(to)!;
    const start = endIn(rng, walk, A, buildable);
    const end = endIn(rng, walk, B, buildable);
    if (start === null || end === null) {
      failed.push(`${from}→${to}: no walkable ground`);
      continue;
    }
    const waypoints = [start, bend(rng, walk, start, end), end];
    // A ford first; if the way needs more water than that, a bridge.
    let path = through(walk, routeCost(walk, natural, onRoad, new Set()), waypoints, ROADS.cost.reuse);
    if (!path || longestWater(walk, path) > ROADS.cost.maxFord) path = through(walk, routeCost(walk, bridged, onRoad, new Set()), waypoints, ROADS.cost.reuse);
    if (!path || longestWater(walk, path) > ROADS.paved.maxBridge) {
      failed.push(`${from}→${to}: no way through the terrain`);
      continue;
    }
    if (path.every((t) => onRoad[t])) reused++;
    const tier = weighted(rng, ROADS.areas.tiers);
    routes.push({ tier, kind: 'area', from, to, path, span: [0, path.length - 1], material: tier ? rng.pick(ROADS.tiers[tier]!.materials) : undefined });
    path.forEach((t) => (onRoad[t] = 1));
  }
  return { links: links.length, routed: links.length - failed.length, reused, failed };
}

export { connectAreas };
