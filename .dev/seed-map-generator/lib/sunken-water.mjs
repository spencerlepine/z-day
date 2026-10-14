// Sunken water: a pond whose surface lies below the ground round it, behind a visible bank, drawn with
// the `water-ledges` sheet (.claude/tools/art/world/terrain/ledges/outdoor/sunken.py).
//
// A pond is still `Material.WATER` — every water rule (occupancy, fords, skins, floating flora) sees it
// as any other — and only its look changes: every one of its cells gets the FULL water tile (never a
// ragged edge, which would show under the bank), and every cell it draws into gets the piece whose
// `keys` hold its key — the pond's kind (`b` a half-height bank, `B2` / `B3` a vertical cliff two or
// three rows tall with rocks at the waterline), ':', then '~' / '.' per cell of its window (water /
// shore; 5×5 for a bank, a cliff's taller window for a cliff), mirroring sunken.py `water_key`.
// Pieces leave the water open, so its animated tiles show through.
//
// Runs once the ground is final (after the underlay, before the water is marked occupied), on the
// chunk's own ponds only: the world's lakes and rivers stay in the margins and run on across the
// world map's gaps, which draw them flat. A pond is sunk only if it is big enough (`minCells`), keeps
// the shape rules as it is (`waterProblems`, sunken.py `water_problems`), has one shore ground all
// round (grass, sand or forest floor: a palette each), nothing else in or beside it, and the sheet has
// every key it needs — else it stays flat. A cliff that doesn't fit falls back to a lower one, then to
// the bank.

import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { idx, inBounds } from './grid.mjs';
import { createRng } from './rng.mjs';
import { gidFor, GRASS_CENTER_GID, isMaterialGid, Material, Tile } from './tiles.mjs';

const SHEET = JSON.parse(readFileSync(join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', 'water-ledges.json'), 'utf-8'));
const KEYS = JSON.parse(readFileSync(join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'outdoor', 'water-ledges.keys.json'), 'utf-8'));
export const SUNKEN_TILESET = SHEET.name;
const KEY_R = (KEYS.keyWindow - 1) / 2;
const CLIFF_UP = KEYS.cliffWindow.up;
const EMPTY = new Set(KEYS.emptyKeys);
/** Per shore ground: key → gid. */
const BY_KEY = Object.fromEntries(Object.entries(KEYS.shores).map(([shore, tiles]) =>
  [shore, new Map(tiles.flatMap((t) => t.keys.map((k) => [k, t.gid])))]));
/** The shore grounds, by the underlay gid a shore cell holds (0: none, the grass base shows). */
const SHORE_OF_UNDERLAY = new Map([[0, 'grass'], [gidFor(Material.SAND, Tile.CENTER), 'sand'],
  [gidFor(Material.FOREST_FLOOR, Tile.CENTER), 'forest-floor']]);
const WATER_FULL = gidFor(Material.WATER, Tile.CENTER);

const key = (x, y) => `${x},${y}`;
const rowsOf = (kind) => KEYS.kinds[kind].rows;

/** The pond's window round (x, y): sunken.py `window`. */
function windowCells(kind, x, y) {
  const out = [];
  const up = rowsOf(kind) ? CLIFF_UP : KEY_R;
  for (let dy = -up; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) out.push([x + dx, y + dy]);
  return out;
}

/** The water key of cell (x, y): sunken.py `water_key`. */
export function waterKey(water, kind, x, y) {
  return `${kind}:${windowCells(kind, x, y).map(([wx, wy]) => (water.has(key(wx, wy)) ? '~' : '.')).join('')}`;
}

/** The cells a pond draws into: its own and every cell within one of it (sunken.py `keyed_cells`). */
export function sunkenKeyedCells(water) {
  const near = new Set();
  for (const k of water) {
    const [x, y] = k.split(',').map(Number);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(key(x + dx, y + dy));
  }
  return [...near].map((k) => k.split(',').map(Number));
}

/** Water cells of a column run too short for a cliff `n` rows tall (sunken.py `short_runs`). */
function shortRuns(water, n) {
  const bad = [];
  for (const k of water) {
    const [x, y] = k.split(',').map(Number);
    if (water.has(key(x, y - 1))) continue;
    let run = 0;
    while (water.has(key(x, y + run))) run++;
    if (run < n + 1) bad.push(k);
  }
  return bad;
}

/** The rules any mask keeps, water or shore: sunken.py `mask_problems` — no one-cell arms, no diagonal touches. */
function maskProblems(R) {
  const has = (x, y) => R.has(key(x, y));
  const out = [];
  const cells = [...R].map((k) => k.split(',').map(Number));
  for (const [x, y] of cells) {
    const inBlock = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) =>
      has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1));
    if (!inBlock) out.push(`one-cell arm at ${x},${y}`);
  }
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  for (let x = Math.min(...xs) - 1; x <= Math.max(...xs); x++) {
    for (let y = Math.min(...ys) - 1; y <= Math.max(...ys); y++) {
      const a = has(x, y); const b = has(x + 1, y); const c = has(x, y + 1); const d = has(x + 1, y + 1);
      if ((a && d && !b && !c) || (b && c && !a && !d)) out.push(`cells touching only diagonally at ${x},${y}`);
    }
  }
  return out;
}

/**
 * Why a pond can't be drawn as `kind` (empty if it can): sunken.py `water_problems`. Ponds are round, so
 * both shores may step by single cells; a cliff's face needs water under it.
 */
export function waterProblems(water, kind) {
  const cells = [...water].map((k) => k.split(',').map(Number));
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const shore = new Set();
  for (let x = Math.min(...xs) - 3; x <= Math.max(...xs) + 3; x++) {
    for (let y = Math.min(...ys) - 3; y <= Math.max(...ys) + 3; y++) if (!water.has(key(x, y))) shore.add(key(x, y));
  }
  const out = [...maskProblems(water).map((p) => `water: ${p}`), ...maskProblems(shore).map((p) => `shore: ${p}`)];
  if (rowsOf(kind) && shortRuns(water, rowsOf(kind)).length) out.push(`too short below a shore for a ${rowsOf(kind)}-row cliff`);
  return out;
}

function pick(weights, rnd) {
  const entries = Object.entries(weights);
  let r = rnd() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) if ((r -= w) < 0) return k;
  return entries[entries.length - 1][0];
}

/**
 * Sink the chunk's ponds (`CONFIG.sunkenWater`): their cells to the full water tile, the bank pieces on
 * `objects`, every cell drawn into occupied (and out of `waterReserve`, so nothing walk-through grows
 * on a bank). Returns { placed: [{ cells, kind, shore }], sheets }.
 */
export function placeSunkenWater({ mapId, roomIdx, room, width, height, interior, occupancy, waterReserve, interactables,
  baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer, skinned }) {
  const cfg = CONFIG.sunkenWater;
  const area = cfg.areas[room.area];
  const none = { placed: [], sheets: new Set() };
  if (!area || skinned) return none;
  const rnd = createRng((CONFIG.seed ?? 0) + cfg.seedSalt + roomIdx * 7919);
  const isWater = (x, y) => inBounds(x, y, width, height) && isMaterialGid(overlayLayer[idx(x, y, width)], Material.WATER);
  const taken = new Set((interactables ?? []).flatMap((it) => {
    const out = [];
    for (let dx = 0; dx < (it.width ?? 1); dx++) for (let dy = 0; dy < (it.height ?? 1); dy++) out.push(key(it.x + dx, it.y + dy));
    return out;
  }));
  // The chunk's ponds: 4-connected water, all of it inside the ring.
  const seen = new Set();
  const ponds = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWater(x, y) || seen.has(key(x, y))) continue;
      const cells = new Set();
      const todo = [[x, y]];
      seen.add(key(x, y));
      while (todo.length) {
        const [cx, cy] = todo.pop();
        cells.add(key(cx, cy));
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (isWater(nx, ny) && !seen.has(key(nx, ny))) { seen.add(key(nx, ny)); todo.push([nx, ny]); }
        }
      }
      ponds.push(cells);
    }
  }
  const placed = [];
  const skipped = {};
  const skip = (why) => { skipped[why] = (skipped[why] ?? 0) + 1; };
  for (const water of ponds) {
    const roll = rnd();
    if (water.size < cfg.minCells) { skip('small'); continue; }
    if (roll >= area.chance) { skip('rolled flat'); continue; }
    const cells = [...water].map((k) => k.split(',').map(Number));
    // In the ring, clear of the border: every cell the pond's windows see is inside it.
    const reach = Math.max(CLIFF_UP, KEY_R) + 1;
    const inside = (x, y) => inBounds(x, y, width, height) && interior.mask[idx(x, y, width)] === 1;
    if (!cells.every(([x, y]) => inside(x - reach, y - reach) && inside(x + reach, y + reach) && inside(x - reach, y + reach) && inside(x + reach, y - reach))) {
      skip('near the border'); continue;
    }
    // One shore ground all round (the cells it draws into), and no other water its windows see.
    const ring = sunkenKeyedCells(water);
    const shores = new Set();
    let blocked = false;
    for (const [x, y] of ring) {
      if (water.has(key(x, y))) continue;
      const i = idx(x, y, width);
      if (overlayLayer[i] || baseLayer[i] !== GRASS_CENTER_GID) { blocked = true; continue; }
      const shore = SHORE_OF_UNDERLAY.get(underlayLayer[i]);
      if (shore) shores.add(shore);
      else blocked = true;
    }
    if (ring.some(([x, y]) => windowCells('B3', x, y).some(([wx, wy]) => isWater(wx, wy) && !water.has(key(wx, wy))))) {
      skip('another pond near'); continue;
    }
    if (blocked || shores.size !== 1) { skip('shore'); continue; }
    if (ring.some(([x, y]) => {
      const i = idx(x, y, width);
      return objectLayer[i] || structureLayer[i] || decorLayer[i] || taken.has(key(x, y));
    })) { skip('crowded'); continue; }
    const [shore] = shores;
    const table = BY_KEY[shore];
    // The rolled kind, else the lower ones: a cliff wants more water below its face than a bank.
    const order = Object.keys(KEYS.kinds).sort((a, b) => rowsOf(b) - rowsOf(a));
    const rolled = pick(area.kinds, rnd);
    let done = null;
    for (const kind of order.slice(order.indexOf(rolled))) {
      if (waterProblems(water, kind).length) continue;
      const pieces = [];
      let ok = true;
      for (const [x, y] of ring) {
        const k = waterKey(water, kind, x, y);
        if (EMPTY.has(k)) continue;
        const gid = table.get(k);
        if (gid === undefined) { ok = false; break; }
        pieces.push([idx(x, y, width), gid]);
      }
      if (ok) { done = { kind, pieces }; break; }
    }
    if (!done) { skip('shape'); continue; }
    for (const [x, y] of cells) overlayLayer[idx(x, y, width)] = WATER_FULL;
    for (const [i, gid] of done.pieces) objectLayer[i] = gid;
    for (const [x, y] of ring) {
      const i = idx(x, y, width);
      occupancy[i] = true;
      waterReserve[i] = false;
    }
    placed.push({ cells, kind: done.kind, shore });
  }
  const what = placed.map((p) => `${p.cells.length}-cell ${p.kind === 'b' ? 'bank' : `${rowsOf(p.kind)}-row cliff`} on ${p.shore}`);
  const why = Object.entries(skipped).map(([k, n]) => `${n} ${k}`).join(', ');
  if (ponds.length) console.log(`  ${mapId}: sunken water — ${placed.length}/${ponds.length} pond(s)${what.length ? `: ${what.join('; ')}` : ''}${why ? ` (flat: ${why})` : ''}`);
  return { placed, sheets: placed.length ? new Set([SUNKEN_TILESET]) : new Set() };
}
