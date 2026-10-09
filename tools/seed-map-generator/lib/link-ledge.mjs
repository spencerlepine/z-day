// Ledge links: a link whose way out is up a plateau at the chunk's edge (`opening.kinds.ledge`). The plateau stands
// just inside the ring on the side facing the neighbour, a stair up on the side away from the edge; its top is open
// ground, and the trigger lies across the top's outer end. A player climbs, walks out along the top and is handed on;
// coming back they land on the top. The neighbour's end is a plain gap: up here is already its level.

import { CONFIG } from './config.mjs';
import { idx, inBounds } from './grid.mjs';
import { placePlateaus } from './plateaus.mjs';
import { Material } from './tiles.mjs';
import { Side } from './vocabulary.mjs';

/** Per `Side`: the outward step, and the stair facings that climb away from the edge. */
const SIDE_STEP = {
  [Side.NORTH]: { dx: 0, dy: -1, facings: ['s', 'e', 'w'] },
  [Side.SOUTH]: { dx: 0, dy: 1, facings: ['e', 'w'] },
  [Side.EAST]: { dx: 1, dy: 0, facings: ['w', 's'] },
  [Side.WEST]: { dx: -1, dy: 0, facings: ['e', 's'] },
};
const key = (x, y) => `${x},${y}`;

/**
 * Places the ledge for the link toward `destId` at `bearing` (radians from the chunk's centre, y down): a plateau
 * (`opening.ledge`, `placePlateaus`'s `pin`) at the ring's edge on that side, tried at `sweep` bearings until one
 * fits. Every plateau cell is occupied (its top kept open), so nothing grows or is built on it. Returns
 * `{ side, trigger: { x, y, w, h }, arrival, placed, sheets, cells }` — `cells` every drawn cell and its margin,
 * which the openings keep off — or null when no bearing fits.
 */
export function placeLedgeLink(ctx, destId, bearing) {
  const { width, height, interior, occupancy } = ctx;
  const { ledge, sweep } = CONFIG.border.forest.opening;
  const { margin } = CONFIG.plateaus;
  for (const degrees of sweep) {
    const at = bearing + (degrees * Math.PI) / 180;
    const dirX = Math.cos(at);
    const dirY = Math.sin(at);
    const side = Math.abs(dirX) >= Math.abs(dirY) ? (dirX > 0 ? Side.EAST : Side.WEST) : (dirY > 0 ? Side.SOUTH : Side.NORTH);
    const { dx, dy, facings } = SIDE_STEP[side];
    let edge = null;
    for (let t = 0; t < width + height; t += 0.5) {
      const x = Math.floor(width / 2 + dirX * t);
      const y = Math.floor(height / 2 + dirY * t);
      if (!inBounds(x, y, width, height)) break;
      if (interior.mask[idx(x, y, width)]) edge = { x, y };
    }
    if (!edge) continue;
    let link = null;
    const pin = {
      spec: { ...ledge.plateau, facings },
      salt: ledge.salt + parseInt(destId, 10) * 131 + Math.round(degrees),
      // The shape's box pulled in from the edge along the side's normal until it fits, nudged along the side.
      place: (xs, ys, k) => {
        const minX = Math.min(...xs), minY = Math.min(...ys);
        const w = Math.max(...xs) - minX + 1, h = Math.max(...ys) - minY + 1;
        const pull = (dx ? w : h) / 2 + margin + 1 + Math.floor(k / 3);
        const lateral = [0, -2, 2][k % 3];
        const cx = edge.x - dx * pull - dy * lateral;
        const cy = edge.y - dy * pull + dx * lateral;
        const ox = Math.round(cx - w / 2) - minX, oy = Math.round(cy - h / 2) - minY;
        // Clear of world water (a chunk's river, a lake's shore), which nothing has occupied yet.
        const reach = margin + 1;
        for (let k2 = 0; k2 < xs.length; k2++) {
          for (let ry = -reach; ry <= reach; ry++) {
            for (let rx = -reach; rx <= reach; rx++) {
              const x = xs[k2] + ox + rx, y = ys[k2] + oy + ry;
              if (inBounds(x, y, width, height) && ctx.biomeGround[idx(x, y, width)] === Material.WATER) return null;
            }
          }
        }
        return [ox, oy];
      },
      // The trigger: the 2x2 of open top (top-level cells whose ring of cells is top too, no piece) farthest out;
      // the arrival the open top cell nearest it, a tile clear of it.
      accept: ({ at: levelAt, gids, levels }) => {
        const top = Math.max(...levels.values());
        const open = (x, y) => {
          if (gids.has(key(x, y))) return false;
          for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (levelAt(x + ox, y + oy) !== top) return false;
          return true;
        };
        const cells = [...levels.keys()].map((k) => k.split(',').map(Number)).filter(([x, y]) => open(x, y));
        const out = ([x, y]) => dx * x + dy * y;
        let trigger = null;
        for (const [x, y] of cells) {
          if (!(open(x + 1, y) && open(x, y + 1) && open(x + 1, y + 1))) continue;
          const score = out([x + (dx > 0 ? 1 : 0), y + (dy > 0 ? 1 : 0)]);
          if (!trigger || score > trigger.score) trigger = { x, y, w: 2, h: 2, score };
        }
        if (!trigger) return null;
        const gap = ([x, y]) => Math.max(trigger.x - x, x - (trigger.x + 1), trigger.y - y, y - (trigger.y + 1));
        const landing = cells.filter((c) => gap(c) >= ledge.landing).sort((a, b) => gap(a) - gap(b) || out(a) - out(b))[0];
        if (!landing) return null;
        link = { trigger: { x: trigger.x, y: trigger.y, w: 2, h: 2 }, arrival: { x: landing[0], y: landing[1] } };
        return link;
      },
    };
    const result = placePlateaus({ ...ctx, pin });
    if (!result.placed.length) continue;
    const plateau = result.placed[0];
    const cells = new Set();
    for (const [x, y] of plateau.levels) {
      occupancy[idx(x, y, width)] = true;
      for (let oy = -margin - 1; oy <= margin + 1; oy++) {
        for (let ox = -margin - 1; ox <= margin + 1; ox++) if (inBounds(x + ox, y + oy, width, height)) cells.add(idx(x + ox, y + oy, width));
      }
    }
    return { side, degrees, ...link, placed: result.placed, sheets: result.sheets, cells };
  }
  return null;
}
