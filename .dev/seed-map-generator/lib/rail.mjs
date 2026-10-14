// A railway across a chunk (`rooms[].rail`, `CONFIG.rail`): one L-shaped line from one side of the
// playable area to a neighbouring side, a `CONFIG.rail.width`-wide ballast bed with a single 90° turn,
// which the path dressing lays track along (lib/path-dressing.mjs) — straight runs and, round the
// bed's inside corner, the wide turn. Planned onto the ground plan like a trail, so the clean-up's
// shape passes keep the bed ruler-straight and every structure plans round it.

import { CONFIG } from './config.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { Material } from './tiles.mjs';

/**
 * Plans the chunk's railway, if its room has one, and returns `{ cells, turn }` (or null): the bed's
 * cells, and the turn's corner as `{ x, y, toward }` (the two sides the line runs off to). Picked
 * by `cellHash` of the chunk's world position, not the rng, so adding a railway shifts nothing else.
 * An arm stops at the first cross-section that is not free (water, a trail's floor or band, anything
 * occupied); null if the corner itself isn't.
 */
export function planRail(roomConfig, plan, occupancy, interior, biomeGround) {
  if (!roomConfig.rail) return null;
  const { width, height, globalX, globalY } = roomConfig;
  const { width: bed, inset, salt } = CONFIG.rail;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let i = 0; i < width * height; i++) {
    if (!interior.mask[i]) continue;
    const x = i % width, y = (i - x) / width;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const roll = (k, lo, hi) => lo + Math.floor(cellHash(globalX, globalY, salt + k) * (hi - lo + 1));
  // The corner, kept `inset` tiles in from the playable area's edge, and the sides the arms run to.
  const turn = { x: roll(0, minX + inset, maxX - inset), y: roll(1, minY + inset, maxY - inset),
    toward: [roll(2, 0, 1) ? 'N' : 'S', roll(3, 0, 1) ? 'E' : 'W'] };
  const half = Math.floor(bed / 2);
  const free = (x, y) => inBounds(x, y, width, height) && (() => {
    const i = idx(x, y, width);
    return interior.mask[i] && !occupancy[i] && plan.floor[i] === null && !plan.blocked[i] && biomeGround[i] !== Material.WATER;
  })();
  // Each arm runs out from the corner a whole cross-section at a time, and stops at the first one
  // that isn't free all the way across — so the line ends square, never ragged or with a gap.
  const across = (x, y, horizontal) => [...Array(bed).keys()].map((k) => (horizontal ? [x, y - half + k] : [x - half + k, y]));
  const cells = [];
  const corner = [];
  for (let y = turn.y - half; y <= turn.y + half; y++) for (let x = turn.x - half; x <= turn.x + half; x++) corner.push([x, y]);
  if (!corner.every(([x, y]) => free(x, y))) return null;
  cells.push(...corner);
  const [ns, ew] = turn.toward;
  for (const [dx, dy] of [[0, ns === 'N' ? -1 : 1], [ew === 'W' ? -1 : 1, 0]]) {
    for (let step = half + 1; ; step++) {
      const slice = across(turn.x + dx * step, turn.y + dy * step, dx !== 0);
      if (!slice.every(([x, y]) => free(x, y))) break;
      cells.push(...slice);
    }
  }
  const bedCells = cells.map(([x, y]) => idx(x, y, width));
  const onBed = new Set(bedCells);
  for (const i of bedCells) {
    plan.floor[i] = Material.RAIL_ROAD;
    occupancy[i] = true;
  }
  for (const i of bedCells) {
    const x = i % width, y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (!onBed.has(n) && plan.floor[n] === null) plan.blocked[n] = 1;
      }
    }
  }
  return { cells: bedCells, turn };
}
