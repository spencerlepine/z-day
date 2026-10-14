// Pixel collision for the generator: the real collider boxes of every gid a chunk's layers hold, and a
// flood of a player-sized box over them that returns the route it found. What `sealRiver` proves a
// river's banks apart with.

import { GROUND_TILESETS } from '../../../content/servedPaths.ts';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GAME_ROOT, CONFIG } from './config.mjs';
import { CELL_PX, OBJECT_TILE_COLLIDERS } from './biome-objects.mjs';

/**
 * Gid → collider boxes of the ground sheets (`tilesets.json`'s `colliders`: water's), in the cell's own
 * pixels — the same rule TilesetSystem reads: `true` is the whole cell, a box (or list) is part of it.
 */
const GROUND_TILE_COLLIDERS = new Map();
for (const ts of JSON.parse(readFileSync(join(GAME_ROOT, GROUND_TILESETS), 'utf-8')).tilesets) {
  for (const [gid, rule] of Object.entries(ts.colliders ?? {})) {
    GROUND_TILE_COLLIDERS.set(Number(gid), rule === true ? [{ x: 0, y: 0, width: CELL_PX, height: CELL_PX }] : [rule].flat());
  }
}

/** Positions the flood samples, in px — the gaps that matter are 8+ px. */
const STEP = 2;

/**
 * A pixel world over a `width`×`height`-cell chunk. `blockLayer(layer)` blocks every gid's real boxes
 * (ground and object sheets alike), `blockCells(x, y, w, h)` a rectangle of whole cells; `flood(seeds,
 * isGoal)` then floods a `border.forest.player`-sized box from every seed cell (its box centred in it)
 * over `STEP` px steps and returns the cells its centre crossed, seed first, on the way to the first
 * cell `isGoal(x, y)` accepts — or null when none is reached.
 */
export function createPixelWorld(width, height) {
  const { player } = CONFIG.border.forest;
  const pxW = width * CELL_PX;
  const pxH = height * CELL_PX;
  const blocked = new Uint8Array(pxW * pxH);
  const mark = (x0, y0, x1, y1) => {
    for (let py = Math.max(0, y0); py < Math.min(pxH, y1); py++) {
      blocked.fill(1, py * pxW + Math.max(0, x0), py * pxW + Math.min(pxW, x1));
    }
  };
  const blockLayer = (layer) => {
    for (let i = 0; i < layer.length; i++) {
      const boxes = OBJECT_TILE_COLLIDERS.get(layer[i]) ?? GROUND_TILE_COLLIDERS.get(layer[i]);
      if (!boxes) continue;
      const x = (i % width) * CELL_PX;
      const y = Math.floor(i / width) * CELL_PX;
      for (const b of boxes) mark(x + b.x, y + b.y, x + b.x + b.width, y + b.y + b.height);
    }
  };
  const blockCells = (x, y, w = 1, h = 1) => mark(x * CELL_PX, y * CELL_PX, (x + w) * CELL_PX, (y + h) * CELL_PX);

  const flood = (seeds, isGoal) => {
    const sumW = pxW + 1;
    const sum = new Int32Array(sumW * (pxH + 1));
    for (let y = 0; y < pxH; y++) {
      let rowSum = 0;
      for (let x = 0; x < pxW; x++) {
        rowSum += blocked[y * pxW + x];
        sum[(y + 1) * sumW + x + 1] = sum[y * sumW + x + 1] + rowSum;
      }
    }
    const clear = (x, y) => x >= 0 && y >= 0 && x + player.w <= pxW && y + player.h <= pxH
      && sum[(y + player.h) * sumW + x + player.w] - sum[y * sumW + x + player.w] - sum[(y + player.h) * sumW + x] + sum[y * sumW + x] === 0;
    const cols = Math.ceil(pxW / STEP);
    const parent = new Int32Array(cols * Math.ceil(pxH / STEP)).fill(-2);
    const queue = [];
    const cellOf = (k) => {
      const x = (k % cols) * STEP;
      const y = Math.floor(k / cols) * STEP;
      return { x: Math.floor((x + player.w / 2) / CELL_PX), y: Math.floor((y + player.h / 2) / CELL_PX) };
    };
    const visit = (x, y, from) => {
      const k = (y / STEP) * cols + x / STEP;
      if (parent[k] !== -2 || !clear(x, y)) return;
      parent[k] = from;
      queue.push(k);
    };
    for (const s of seeds) {
      const x = s.x * CELL_PX + (CELL_PX - player.w) / 2;
      const y = s.y * CELL_PX + (CELL_PX - player.h) / 2;
      visit(x - (x % STEP), y - (y % STEP), -1);
    }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      const c = cellOf(k);
      if (isGoal(c.x, c.y)) {
        const route = [];
        for (let j = k; j >= 0; j = parent[j]) {
          const cell = cellOf(j);
          if (!route.length || route[route.length - 1].x !== cell.x || route[route.length - 1].y !== cell.y) route.push(cell);
        }
        return route.reverse();
      }
      const x = (k % cols) * STEP;
      const y = Math.floor(k / cols) * STEP;
      visit(x + STEP, y, k);
      visit(x - STEP, y, k);
      visit(x, y + STEP, k);
      visit(x, y - STEP, k);
    }
    return null;
  };

  return { blockLayer, blockCells, flood };
}
