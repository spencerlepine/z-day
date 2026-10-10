// The keep-clear mask: every tile within reach of a route, drawn or not, that later steps (buildings,
// props) must leave empty, so every way the network offers stays walkable. A route reserves its tier's
// half width plus its tier's `clear` either side; an undrawn stretch reserves as tier 0. Every painted
// road tile (`painted`, which edge bumps and wobble can push past the band) is reserved too.
import { ROADS } from '../config/roads.ts';
import { grow } from './walk.ts';
import type { Walk } from './walk.ts';
import type { RoadRoute } from '../types.ts';

function reserve(walk: Walk, routes: RoadRoute[], painted: Uint8Array): Uint8Array {
  const n = walk.kind.length;
  const byRadius = new Map<number, Uint8Array>();
  for (const r of routes) {
    r.path.forEach((t, k) => {
      const tier = ROADS.tiers[k >= r.span[0] && k <= r.span[1] ? r.tier : 0]!;
      const radius = tier.width / 2 + tier.clear;
      if (!byRadius.has(radius)) byRadius.set(radius, new Uint8Array(n));
      byRadius.get(radius)![t] = 1;
    });
  }
  const out = Uint8Array.from(painted);
  for (const [radius, mask] of byRadius) {
    const band = grow(mask, walk.w, walk.h, radius);
    for (let i = 0; i < n; i++) if (band[i] && walk.kind[i]) out[i] = 1;
  }
  return out;
}

export { reserve };
