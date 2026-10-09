// A trail's lead-in: how an opening's trail carries on inside the ring, past the straight `path.inward` tiles
// the corridor gives it — a dirt or gravel trail wanders, a road or railway runs on straight.

import { CONFIG } from './config.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { Material } from './tiles.mjs';

/**
 * Lays `opening`'s lead-in on the plan, from the inner end of its trail (`opening.trail`) inward: `lead.length`
 * tiles, wandering `amplitude` tiles either side on a sine of `period` tiles when the style curves, the three
 * lanes' width throughout. Stops short of anything that is not free ground inside the ring — water, an occupied
 * cell, another floor. The cells are floored in `material`, occupied, and ringed with blocked cells as
 * `planTrail`'s are. Hashed from the chunk's world position and the opening's inner end, never `rng()`.
 * Returns the lead-in's cell indices.
 */
export function planLeadIn(roomConfig, opening, style, material, plan, occupancy, interior, biomeGround) {
  const { width, height, globalX, globalY } = roomConfig;
  const { lead, path } = CONFIG.border.forest.opening;
  const inner = opening.trail.map((run) => run.filter((c) => opening.uOf(c) <= opening.edgeOf(c))).filter((run) => run.length > 1);
  if (inner.length === 0) return [];
  const mid = inner[Math.floor(inner.length / 2)];
  const step = { x: mid[0].x - mid[1].x, y: mid[0].y - mid[1].y };
  const start = { x: mid[0].x, y: mid[0].y };
  const roll = (k, lo, hi) => lo + cellHash(globalX + start.x, globalY + start.y, lead.salt + k) * (hi - lo);
  const length = Math.round(roll(0, lead.length.min, lead.length.max));
  const amplitude = style.curve ? roll(1, lead.amplitude.min, lead.amplitude.max) : 0;
  const period = roll(2, lead.period.min, lead.period.max);
  const phase = roll(3, 0, 2 * Math.PI);
  const sway = (s) => amplitude * Math.sin((2 * Math.PI * s) / period + phase) * Math.min(1, s / lead.ramp);

  const own = new Set(opening.trail.flat().map((c) => idx(c.x, c.y, width)));
  const free = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return own.has(i) || (interior.mask[i] === 1 && !occupancy[i] && plan.floor[i] === null && biomeGround[i] !== Material.WATER);
  };
  const half = Math.floor(path.width / 2);
  const cells = new Set();
  for (let s = 1; s <= length * 2; s++) {
    const along = s / 2;
    const lateral = sway(along);
    const cx = Math.round(start.x + step.x * along - step.y * lateral);
    const cy = Math.round(start.y + step.y * along + step.x * lateral);
    const stamp = [];
    for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) stamp.push([cx + dx, cy + dy]);
    if (!stamp.every(([x, y]) => free(x, y))) break;
    for (const [x, y] of stamp) if (!own.has(idx(x, y, width))) cells.add(idx(x, y, width));
  }
  for (const i of cells) {
    plan.floor[i] = material;
    plan.blocked[i] = 0;
    occupancy[i] = true;
  }
  for (const i of cells) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (plan.floor[n] === null) plan.blocked[n] = 1;
      }
    }
  }
  return [...cells];
}
