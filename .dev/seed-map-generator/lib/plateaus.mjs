// Plateaus: raised ground up to three levels high, and holes up to two deep, drawn with the `ledges`
// sheet (.claude/tools/art/world/terrain/ledges/outdoor).
//
// The world stays flat; the height is art plus colliders. A placement is a LEVEL MAP — every cell's
// level, 0 for the ground round it, positive for raised ground, negative for a hole, whose floor is
// planned as dirt. Each level sits inside the one below it on all eight sides, so the levels make
// terraces, or, where a level runs on to the row the one below hangs its face from, a stacked cliff
// (`growLevels`, mirroring .claude/tools/art/world/terrain/ledges/outdoor/outline.py `random_level_map`). Every cell
// within one of a raised or sunk cell (and the rows below, where faces hang) is drawn with the piece
// whose `levelKeys` hold that cell's key — its 5×5 window, each cell's level counted from the window's
// lowest — read from the ledge generator's keys file, which also has the old single-level `keys`.
//
// Ledge pieces are solid (rock walls, cliff faces, the north edge); STAIRS are not, and they are the
// only way between two levels: every step between levels gets one, on a straight south, east or west
// run (never north — a stair down away from the camera breaks the illusion). A south stair may climb
// a stacked cliff several levels at once (its lower rows the `-cont` pieces); one leading up to a
// hole's floor is `-to-floor`. Stone in a town, dirt elsewhere.
//
// Planned with the other structures, before Layer 2 (`planStructureGround`): a margin round every
// placement is kept grass, a hole's floor is a dirt floor, the ledge cells and every stair's approach
// and landing are occupied. Tops and hole floors stay free, so the biome's trees and scatter grow on
// them. A placement whose cells include a key the sheet lacks is dropped and the next one tried, so a
// rare shape the enumeration never drew can never ship as a gap. Nothing at runtime knows any of this.

import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { idx, inBounds } from './grid.mjs';
import { createRng } from './rng.mjs';
import { gidFor, isMaterialGid, Material, Tile } from './tiles.mjs';
import { planStructureGround } from './ground-plan.mjs';

/** The sheet, as the ledge generator wrote it (names and gids), and its keys (kept out of the bundled sheet). */
const SHEET = JSON.parse(readFileSync(join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', 'ledges.json'), 'utf-8'));
const KEYS = oldLayout(JSON.parse(readFileSync(join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'outdoor', 'ledges.keys.json'), 'utf-8')));
/** The keys file's current layout (materials[m] = {sheet, edgeGid, cliffGid}, shared `pieces` / `cliffPieces` with an `index`) as the per-material tile lists read below. */
function oldLayout(K) {
  if (Object.values(K.materials).every(Array.isArray)) return K;
  const sheets = {};
  const materials = {};
  for (const [m, v] of Object.entries(K.materials)) {
    sheets[m] = v.sheet;
    materials[m] = [
      ...K.pieces.map((p) => ({ name: p.name, gid: v.edgeGid + p.index, keys: p.keys ?? [], levelKeys: p.levelKeys ?? [], cliffKeys: [] })),
      ...K.cliffPieces.map((p) => ({ name: p.name, gid: v.cliffGid + p.index, keys: [], levelKeys: [], cliffKeys: p.cliffKeys ?? [] })),
    ];
  }
  return { ...K, sheets, materials };
}
export const LEDGE_TILESET = SHEET.name;
/** Every material's sheet: `ledges`, and the sheet of its own any later material has (keys file `sheets`). */
const SHEETS = new Map([[SHEET.name, SHEET]]);
for (const name of new Set(Object.values(KEYS.sheets ?? {}))) {
  if (!SHEETS.has(name)) SHEETS.set(name, JSON.parse(readFileSync(join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', `${name}.json`), 'utf-8')));
}
const sheetOf = (material) => SHEETS.get(KEYS.sheets?.[material] ?? SHEET.name);
const KEY_R = (KEYS.keyWindow - 1) / 2;
const EMPTY_KEYS = new Set(KEYS.emptyKeys);
const EMPTY_LEVEL_KEYS = new Set(KEYS.emptyLevelKeys);
const EMPTY_CLIFF_KEYS = new Set(KEYS.emptyCliffKeys ?? []);
/** A cliff key's window: rows from CLIFF_UP above the cell to KEY_R below (outline.py `cliff_window`). */
const CLIFF_UP = KEYS.cliffWindow?.up ?? 4;
/** The most rows a vertical cliff's face hangs (outline.py MAX_CLIFF). */
const MAX_CLIFF = CLIFF_UP - 1;
/** The most levels a placement rises (and sinks) — the sheet's enumeration covered no more. */
const MAX_RAISE = 3;
const MAX_DEPTH = 2;

/** Per material (an object of the sheet): key → gid, level key → gid, cliff key → gid, and piece name → gid. */
function materialTable(material) {
  const object = sheetOf(material)?.objects[material];
  if (!object || !KEYS.materials[material]) throw new Error(`ledges.json has no material "${material}"`);
  const byKey = new Map();
  const byLevelKey = new Map();
  const byCliffKey = new Map();
  const byName = new Map();
  for (const tile of Object.values(object.tiles)) byName.set(tile.name, tile.gid);
  for (const tile of KEYS.materials[material]) {
    for (const k of tile.keys) byKey.set(k, tile.gid);
    for (const k of tile.levelKeys) byLevelKey.set(k, tile.gid);
    for (const k of tile.cliffKeys ?? []) byCliffKey.set(k, tile.gid);
  }
  return { byKey, byLevelKey, byCliffKey, byName };
}


// ─────────────────────────────────────────────────────────────────────────────
// Shape: rules, family, keys — mirrors outline.py; change both together
// ─────────────────────────────────────────────────────────────────────────────

const key = (x, y) => `${x},${y}`;

/** Why a top mask can't be drawn (empty if it can): outline.py `problems`. */
export function shapeProblems(R) {
  const has = (x, y) => R.has(key(x, y));
  const out = [];
  const cells = [...R].map((k) => k.split(',').map(Number));
  for (const [x, y] of cells) {
    const inBlock = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) =>
      has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1));
    if (!inBlock) out.push(`one-cell arm at ${x},${y}`);
    if (!has(x, y + 1) && has(x, y + 2)) out.push(`face sandwiched at ${x},${y + 1}`);
    const bottom = (cx) => has(cx, y) && !has(cx, y + 1);
    if (bottom(x) && !bottom(x - 1) && !bottom(x + 1)) out.push(`one-cell face at ${x},${y + 1}`);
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

/** The 25-bit key of cell (x, y) for the mask `inR(x, y)`: outline.py `cell_key`, row-major from (x-2, y-2). */
export function cellKey(inR, x, y) {
  let k = 0;
  let bit = 0;
  for (let dy = -KEY_R; dy <= KEY_R; dy++) {
    for (let dx = -KEY_R; dx <= KEY_R; dx++) {
      if (inR(x + dx, y + dy)) k += 2 ** bit;
      bit++;
    }
  }
  return k;
}

/**
 * The level key of cell (x, y): outline.py `level_key` — its 5x5 window row-major, each cell a letter
 * for its level counted from the window's lowest, upper case for grass, lower case for a hole's floor.
 */
export function levelKey(at, x, y) {
  const window = [];
  for (let dy = -KEY_R; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) window.push(at(x + dx, y + dy));
  const low = Math.min(...window);
  return window.map((v) => String.fromCharCode((v < 0 ? 97 : 65) + v - low)).join('');
}

/**
 * The cells a level map draws into: within one of any raised or sunk cell, and up to MAX_RAISE + 1
 * rows below (where stacked faces hang) — outline.py `level_keyed_cells`.
 */
export function keyedCells(levels) {
  const near = new Set();
  // Faces hang a row below each level they drop: as many rows as the placement rises (outline.py
  // reserves MAX_RAISE + 1 for any map, which covers this; cells past what a map can reach draw nothing).
  const rise = Math.max(0, ...levels.values());
  for (const [k, v] of levels) {
    if (!v) continue;
    const [x, y] = k.split(',').map(Number);
    for (let dy = -1; dy <= rise + 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(key(x + dx, y + dy));
  }
  return [...near].map((k) => k.split(',').map(Number));
}

function rect(R, x0, y0, x1, y1) {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) R.add(key(x, y));
}

/** Remove a stair-stepped corner: outline.py `stair_cut` (south corners step 2 cells at a time). */
function stairCut(R, corner, size, x0, y0, x1, y1) {
  const tread = corner === 'nw' || corner === 'ne' ? 1 : 2;
  for (let i = 0; i < size * tread; i++) {
    for (let j = 0; j < size - Math.floor(i / tread); j++) {
      const x = corner === 'nw' || corner === 'sw' ? x0 + i : x1 - i;
      const y = corner === 'nw' || corner === 'ne' ? y0 + j : y1 - j;
      R.delete(key(x, y));
    }
  }
}

/** One plateau of the family: up to `parts` rectangles of `size`, stair-cut corners, maybe a notch. */
export function randomShape(rnd, { size, parts, cutChance }) {
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const R = new Set();
  const n = int(parts.min, parts.max);
  for (let p = 0; p < n; p++) {
    const w = int(size.w.min, size.w.max);
    const h = int(size.h.min, size.h.max);
    let x0 = 0;
    let y0 = 0;
    if (R.size) {
      const all = [...R];
      const [bx, by] = all[Math.floor(rnd() * all.length)].split(',').map(Number);
      x0 = bx - int(0, w - 1);
      y0 = by - int(0, h - 1);
    }
    const part = new Set();
    rect(part, x0, y0, x0 + w - 1, y0 + h - 1);
    for (const corner of ['nw', 'ne', 'sw', 'se']) {
      if (rnd() < cutChance) stairCut(part, corner, int(1, Math.min(w, h) - 1), x0, y0, x0 + w - 1, y0 + h - 1);
    }
    for (const k of part) R.add(k);
  }
  return R;
}

/** The cells of R with all eight neighbours in R — where the next level may stand. */
function inner(R) {
  const out = new Set();
  for (const k of R) {
    const [x, y] = k.split(',').map(Number);
    let all = true;
    for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) all = R.has(key(x + dx, y + dy));
    if (all) out.add(k);
  }
  return out;
}

/** Pare a mask down until `shapeProblems` has nothing to say: outline.py `clean`. */
function clean(R) {
  R = new Set(R);
  for (let pass = 0; pass < 200; pass++) {
    const has = (x, y) => R.has(key(x, y));
    const bad = new Set();
    for (const k of R) {
      const [x, y] = k.split(',').map(Number);
      const inBlock = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) =>
        has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1));
      if (!inBlock) bad.add(k);
      if (!has(x, y + 1) && has(x, y + 2)) bad.add(key(x, y + 2));
      const bottom = (cx) => has(cx, y) && !has(cx, y + 1);
      if (bottom(x) && !bottom(x - 1) && !bottom(x + 1)) bad.add(k);
      for (const dx of [-1, 1]) if (has(x + dx, y + 1) && !has(x + dx, y) && !has(x, y + 1)) bad.add(k);
    }
    if (!bad.size) return R;
    for (const k of bad) R.delete(k);
  }
  return R;
}

/**
 * A level map grown on a base shape to `roll` (`rollLevels`): levels inside levels, each the level
 * below's inner room or a stair-cut rectangle of it, cleaned; a hole if the roll says so.
 * outline.py `random_level_map`. Map key -> level, with `wanted`, the height (depth) it was rolled for.
 */
/** Roll what a placement should be: { hole, top } — a hole or not (`spec.holeChance`), and how many levels. */
export function rollLevels(rnd, spec) {
  const pickWeighted = (weights) => {
    const entries = Object.entries(weights).map(([k, w]) => [Number(k), w]);
    let r = rnd() * entries.reduce((t, [, w]) => t + w, 0);
    for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
    return entries[entries.length - 1][0];
  };
  const hole = rnd() < (spec.holeChance ?? 0);
  return { hole, top: Math.min(hole ? pickWeighted(spec.holeDepth ?? { 1: 1 }) : pickWeighted(spec.levels ?? { 1: 1 }), hole ? MAX_DEPTH : MAX_RAISE) };
}

export function growLevels(rnd, base, spec, roll = rollLevels(rnd, spec)) {
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const { hole, top } = roll;
  const levels = new Map([...base].map((k) => [k, 1]));
  let current = base;
  for (let k = 2; k <= top; k++) {
    const room = inner(current);
    if (!room.size) break;
    let part;
    if (rnd() < 0.6) {
      const cells = [...room].map((c) => c.split(',').map(Number));
      const xs = cells.map(([x]) => x);
      const ys = cells.map(([, y]) => y);
      const spanX = Math.max(...xs) - Math.min(...xs) + 1;
      const spanY = Math.max(...ys) - Math.min(...ys) + 1;
      // At least 60% of the room each way, so a level leaves room for the next.
      const w = int(Math.min(spanX, Math.max(3, Math.ceil(spanX * 0.6))), spanX);
      const h = int(Math.min(spanY, Math.max(3, Math.ceil(spanY * 0.6))), spanY);
      const x0 = int(Math.min(...xs), Math.max(...xs) - w + 1);
      const y0 = int(Math.min(...ys), Math.max(...ys) - h + 1);
      part = new Set();
      rect(part, x0, y0, x0 + w - 1, y0 + h - 1);
      for (const corner of ['nw', 'ne', 'sw', 'se']) {
        if (rnd() < 0.4) stairCut(part, corner, int(1, Math.max(1, Math.min(w, h) - 1)), x0, y0, x0 + w - 1, y0 + h - 1);
      }
      for (const c of [...part]) if (!room.has(c)) part.delete(c);
    } else {
      part = new Set(room);
    }
    part = clean(part);
    if (part.size < 6 || shapeProblems(part).length) break;
    for (const c of part) levels.set(c, k);
    current = part;
  }
  if (hole) for (const [c, v] of levels) levels.set(c, -v);
  levels.wanted = top;
  return levels;
}

/** Why a level map can't be drawn (empty if it can): outline.py `level_problems`. */
export function levelProblems(levels) {
  const at = (c) => levels.get(c) ?? 0;
  const values = [0, ...levels.values()];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const out = [];
  if (hi > MAX_RAISE || -lo > MAX_DEPTH) out.push(`levels ${lo}..${hi} out of range`);
  const check = (R, below, what) => {
    const p = shapeProblems(R);
    if (p.length) out.push(`${what}: ${p[0]}`);
    if (below) {
      for (const c of R) {
        const [x, y] = c.split(',').map(Number);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!below.has(key(x + dx, y + dy))) { out.push(`${what} at ${c} not inside the level below`); return; }
      }
    }
  };
  for (let k = 1; k <= hi; k++) check(new Set([...levels.keys()].filter((c) => at(c) >= k)), k > 1 ? new Set([...levels.keys()].filter((c) => at(c) >= k - 1)) : null, `level ${k}`);
  for (let k = 1; k <= -lo; k++) check(new Set([...levels.keys()].filter((c) => at(c) <= -k)), k > 1 ? new Set([...levels.keys()].filter((c) => at(c) <= -(k - 1))) : null, `depth ${k}`);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Cliffs — mirrors outline.py's cliff section; change both together
// ─────────────────────────────────────────────────────────────────────────────
//
// A VERTICAL CLIFF rises several levels at once: a sheer wall whose south face hangs as many rows as
// it rises. `cliffs` (map key -> bump) marks every cell standing on one — its top and any slope terrace
// on it; `bump` is the heap of rocks along the face's foot. Cells with a cliff in their window are keyed
// by `cliffKey`, a window taller upward (the face hangs past a 5x5 window); all others as before.

/** The cliffs of a level map: [{ cells, base, top, bump }] per 4-connected group — outline.py `cliff_groups`. */
export function cliffGroups(levels, cliffs) {
  const at = (k) => levels.get(k) ?? 0;
  const out = [];
  const seen = new Set();
  for (const start of [...cliffs.keys()].sort()) {
    if (seen.has(start)) continue;
    const cells = new Set();
    const todo = [start];
    while (todo.length) {
      const k = todo.pop();
      if (cells.has(k) || !cliffs.has(k)) continue;
      cells.add(k);
      const [x, y] = k.split(',').map(Number);
      todo.push(key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1));
    }
    for (const k of cells) seen.add(k);
    const ring = new Set();
    for (const k of cells) {
      const [x, y] = k.split(',').map(Number);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!cells.has(key(x + dx, y + dy))) ring.add(key(x + dx, y + dy));
    }
    out.push({ cells, base: Math.min(...[...ring].map(at)), top: Math.min(...[...cells].map(at)), bump: [...cells].some((k) => cliffs.get(k)) });
  }
  return out;
}

/** Whether cell (x, y) is keyed by `cliffKey`: a cliff cell in its window — outline.py `near_cliff`. */
export function nearCliff(cliffs, x, y) {
  for (let dy = -CLIFF_UP; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) if (cliffs.has(key(x + dx, y + dy))) return true;
  return false;
}

/**
 * The cliff key of cell (x, y): outline.py `cliff_key` — the window 5 wide from CLIFF_UP rows above to
 * KEY_R below, row-major, as `levelKey` letters, ':', then per cell '.', 'c' (a cliff) or 'b' (with the bump).
 */
export function cliffKey(at, cliffs, x, y) {
  const cells = [];
  for (let dy = -CLIFF_UP; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) cells.push([x + dx, y + dy]);
  const window = cells.map(([cx, cy]) => at(cx, cy));
  const low = Math.min(...window);
  return window.map((v) => String.fromCharCode((v < 0 ? 97 : 65) + v - low)).join('') + ':'
    + cells.map(([cx, cy]) => { const k = key(cx, cy); return !cliffs.has(k) ? '.' : cliffs.get(k) ? 'b' : 'c'; }).join('');
}

/** Why a level map with cliffs can't be drawn (empty if it can): outline.py `cliff_problems`. */
export function cliffProblems(levels, cliffs) {
  const at = (k) => levels.get(k) ?? 0;
  const out = [];
  const flat = new Map(levels);
  for (const { cells, base, top, bump } of cliffGroups(levels, cliffs)) {
    const n = top - base;
    const where = [...cells][0];
    if (n < 1 || n > MAX_CLIFF) out.push(`cliff at ${where} rises ${n} levels`);
    if (base < 0) out.push(`cliff at ${where} stands in a hole`);
    if (bump && n < 2) out.push(`cliff at ${where} has a bump but is one row tall`);
    const p = shapeProblems(cells);
    if (p.length) out.push(`cliff at ${where}: ${p[0]}`);
    for (const k of cells) {
      const [x, y] = k.split(',').map(Number);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const r = key(x + dx, y + dy);
          if (!cells.has(r) && (at(r) !== base || cliffs.has(r))) out.push(`cliff at ${where}: the ground round it is not all one level`);
        }
      }
      if (cells.has(key(x, y + 1))) continue;
      for (let k2 = 1; k2 <= n; k2++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = key(x + dx, y + k2);
          if (cells.has(c)) { if (dx === 0) out.push(`cliff at ${where}: face sandwiched at ${c}`); }
          else if (at(c) !== base || cliffs.has(c)) out.push(`cliff at ${where}: its face at ${c} is not on its base`);
        }
      }
      if (cells.has(key(x, y + n + 1))) out.push(`cliff at ${where}: face sandwiched at ${x},${y + n}`);
    }
    for (const k of cells) flat.set(k, levels.get(k) - (n - 1));
  }
  return [...out, ...levelProblems(flat)];
}

/**
 * A cliff placement grown on a base shape — outline.py `random_cliff_map`, its three kinds: a cliff
 * `rows` high on the ground; one on a slope hill (the base shape), inside it with room for its face;
 * one with a slope terrace on its top. Returns { levels, cliffs } (cliffs: key -> bump) or null.
 */
export function growCliff(rnd, base, spec) {
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const c = spec.cliffs;
  const pick = (weights) => {
    const entries = Object.entries(weights);
    let r = rnd() * entries.reduce((t, [, w]) => t + w, 0);
    for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
    return entries[entries.length - 1][0];
  };
  const kind = pick(c.kinds);
  let rows = Number(pick(c.rows));
  if (kind !== 'plain') rows = Math.min(rows, MAX_RAISE - 1);
  const bump = rows >= 2 && rnd() < c.bumpChance;
  const levels = new Map();
  let cells = base;
  let floor = 0;
  if (kind === 'on-slope') {
    for (const k of base) levels.set(k, 1);
    floor = 1;
    const hill = inner(base);
    const room = new Set([...hill].filter((k) => {
      const [x, y] = k.split(',').map(Number);
      for (let r = 0; r <= rows; r++) for (let dx = -1; dx <= 1; dx++) if (!hill.has(key(x + dx, y + r))) return false;
      return true;
    }));
    if (!room.size) return null;
    const xy = [...room].map((k) => k.split(',').map(Number));
    const xs = xy.map(([x]) => x);
    const ys = xy.map(([, y]) => y);
    const spanX = Math.max(...xs) - Math.min(...xs) + 1;
    const spanY = Math.max(...ys) - Math.min(...ys) + 1;
    const w = int(Math.min(4, spanX), spanX);
    const h = int(Math.min(3, spanY), spanY);
    const x0 = int(Math.min(...xs), Math.max(...xs) - w + 1);
    const y0 = int(Math.min(...ys), Math.max(...ys) - h + 1);
    const part = new Set();
    rect(part, x0, y0, x0 + w - 1, y0 + h - 1);
    for (const corner of ['nw', 'ne', 'sw', 'se']) {
      if (rnd() < 0.4) stairCut(part, corner, int(1, Math.max(1, Math.min(w, h) - 1)), x0, y0, x0 + w - 1, y0 + h - 1);
    }
    cells = clean(new Set([...part].filter((k) => room.has(k))));
  }
  if (cells.size < 6 || shapeProblems(cells).length) return null;
  for (const k of cells) levels.set(k, floor + rows);
  if (kind === 'terrace') {
    const room = inner(cells);
    if (room.size < 6) return null;
    const minY = Math.min(...[...room].map((k) => Number(k.split(',')[1])));
    const cut = minY + int(2, 4);
    const part = clean(rnd() < 0.5 ? room : new Set([...room].filter((k) => Number(k.split(',')[1]) <= cut)));
    if (part.size < 6 || shapeProblems(part).length) return null;
    for (const k of part) levels.set(k, floor + rows + 1);
  }
  const cliffs = new Map([...cells].map((k) => [k, bump]));
  if (cliffProblems(levels, cliffs).length) return null;
  return { levels, cliffs, rows, bump, kind };
}

// ─────────────────────────────────────────────────────────────────────────────
// Stairs
// ─────────────────────────────────────────────────────────────────────────────

/** A stair's step direction (downhill) by facing. */
const STEP = { s: [0, 1], e: [1, 0], w: [-1, 0] };
/** Cells of plain straight run kept either side of a stair, so it never sits on a corner's curve. */
const CLEAR = 2;

/**
 * Candidate stairs of `facing` and `length` on level map `at`: [{ top, rows, cells }] — `top` the
 * level it climbs to, `rows` how many levels it descends (a south stair may take a stacked cliff
 * in one; a side stair one). A stair's column (or row) must read, from uphill: two cells of its top,
 * then one cell per level down (the faces), then two cells of the bottom; and every cell beside it,
 * CLEAR past each end, must read the same — a straight run. Longest runs first, middle first.
 */
function stairCandidates(at, cells, facing, length, maxRows, cliffBase = () => null) {
  const [sx, sy] = STEP[facing];
  const ax = facing === 's' ? 1 : 0;      // along the run
  const ay = facing === 's' ? 0 : 1;
  // Each cell's profile down the stair's axis, or null where no stair of up to maxRows fits.
  const profile = (x, y) => {
    const t = at(x - sx, y - sy);
    if (at(x - 2 * sx, y - 2 * sy) !== t) return null;
    // Below a vertical cliff the face rows are all its base's ground: a south stair takes the whole
    // face (as many rows as the cliff rises), then two cells of that ground.
    const b = facing === 's' ? cliffBase(x - sx, y - sy) : null;
    if (b !== null && t - b > 1) {
      for (let i = 0; i < t - b + 2; i++) if (at(x, y + i) !== b) return null;
      return t - b <= maxRows ? `${t}/${t - b}` : null;
    }
    for (let rows = 1; rows <= maxRows; rows++) {
      let ok = true;
      for (let i = 0; i < rows && ok; i++) ok = at(x + sx * i, y + sy * i) === t - 1 - i;
      if (!ok) break;
      const bottom = t - rows;
      if (at(x + sx * rows, y + sy * rows) === bottom && at(x + sx * (rows + 1), y + sy * (rows + 1)) === bottom) {
        // A side stair only climbs one level, and only where its column IS the higher level's wall.
        if (facing !== 's' && (rows !== 1 || at(x, y) !== t)) return null;
        return `${t}/${rows}`;
      }
    }
    return null;
  };
  const sideProfile = (x, y) => (facing === 's' ? profile(x, y) : (at(x, y) === at(x - sx, y - sy) && at(x + sx, y + sy) === at(x, y) - 1
    && at(x + 2 * sx, y + 2 * sy) === at(x, y) - 1 && at(x - 2 * sx, y - 2 * sy) === at(x, y) ? `${at(x, y)}/1` : null));
  const lines = new Map();
  for (const [x, y] of cells) {
    const p = sideProfile(x, y);
    if (!p) continue;
    const line = `${facing === 's' ? y : x}:${p}`;
    if (!lines.has(line)) lines.set(line, []);
    lines.get(line).push(facing === 's' ? x : y);
  }
  const out = [];
  for (const [line, along] of lines) {
    const [fixed, prof] = line.split(':');
    const [top, rows] = prof.split('/').map(Number);
    along.sort((a, b) => a - b);
    const runs = [];
    let run = [along[0]];
    for (const v of along.slice(1)) {
      if (v === run[run.length - 1] + 1) run.push(v);
      else { runs.push(run); run = [v]; }
    }
    runs.push(run);
    for (const r of runs) {
      if (r.length < length + 2 * CLEAR) continue;
      const mid = Math.floor((r.length - length) / 2);
      const offsets = [];
      for (let o = CLEAR; o <= r.length - length - CLEAR; o++) offsets.push(o);
      offsets.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      for (const o of offsets) {
        const stairCells = r.slice(o, o + length).map((v) => (ax ? [v, Number(fixed)] : [Number(fixed), v]));
        out.push({ top, rows, cells: stairCells, len: r.length });
      }
    }
  }
  return out.sort((a, b) => b.len - a.len);
}

/** A stair's cells (every row), its approach (downhill) and landing (uphill), `depth` cells each, and `front`: the row just below it. */
function stairFootprint(facing, st, depth) {
  const [sx, sy] = STEP[facing];
  const cells = [];
  const approach = [];
  const landing = [];
  const front = [];
  for (const [x, y] of st.cells) {
    for (let r = 0; r < st.rows; r++) cells.push([x + sx * r, y + sy * r]);
    front.push([x + sx * st.rows, y + sy * st.rows]);
    for (let d = 1; d <= depth; d++) {
      approach.push([x + sx * (st.rows - 1 + d), y + sy * (st.rows - 1 + d)]);
      landing.push([x - sx * d, y - sy * d]);
    }
  }
  return { cells, approach, landing, front };
}

// ─────────────────────────────────────────────────────────────────────────────
// Placement
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Plans and draws this chunk's plateaus and holes (`CONFIG.plateaus.areas[room.area]`). Writes ledge
 * gids to `objectLayer` and stair gids to `decorLayer`, plans the ground (grass round them, dirt on a
 * hole's floor), occupies the ledge cells and the stairs' approaches and landings. Returns
 * { placed: [{ levels, stairs }], sheets }.
 *
 * `pin` (a ledge link, lib/link-ledge.mjs) places one plateau of its own `spec` instead, on a stream of its own
 * (`salt`): each try's offset from `place(xs, ys, k)` (the shape's cells, the try's index among a shape's
 * `positions`; null skips it), and a placement kept only if `accept({ at, gids, stairs, levels })` returns its link.
 */
export function placePlateaus({ mapId, roomIdx, room, width, height, interior, occupancy, plan, baseLayer, objectLayer, decorLayer, structureLayer, pin = null }) {
  const cfg = CONFIG.plateaus;
  // The area type's, with the room's own keys over it (`rooms[].plateaus`).
  const spec = pin ? pin.spec : cfg.areas[room.area] && { ...cfg.areas[room.area], ...room.plateaus };
  const placed = [];
  if (!spec) return { placed, sheets: new Set() };
  // Its own stream: a plateau re-rolled moves nothing in any other chunk.
  const stream = (CONFIG.seed ?? 0) + cfg.seedSalt + (pin ? pin.salt : roomIdx * 7919);
  const rnd = createRng(stream);
  // And the look of each one placed (its ground, overgrown) another, so it moves no placement.
  const look = createRng(stream + 1);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const { byKey, byLevelKey, byCliffKey, byName } = materialTable(cfg.material);
  // A style, or weights of styles rolled per plateau (`{ dirt: 1, log: 1 }`: either, now and then).
  const rollStyle = () => (typeof spec.stairStyle === 'string' ? spec.stairStyle : weighted(spec.stairStyle, rnd));
  const sheets = new Set();
  const count = pin ? 1 : int(spec.count.min, spec.count.max);
  const dropped = { shape: 0, ground: 0, key: 0, stair: 0 };

  const usable = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return interior.mask[i] === 1 && !occupancy[i] && baseLayer[i] !== 0 && structureLayer[i] === 0 && objectLayer[i] === 0
      && decorLayer[i] === 0 && plan.floor[i] === null && !plan.borderFloor[i] && (spec.onDesert || !plan.desert[i]) && !plan.path[i];
  };

  for (let n = 0; n < count; n++) {
    let done = null;
    let shape = null;
    // What this one is to be is rolled once, so a tall plateau that is hard to fit is not quietly
    // re-rolled into a short one by every shape that fails to find room.
    const roll = rollLevels(rnd, spec);
    // Or a vertical cliff (`spec.cliffs`), on the ground, on a slope hill, or with a terrace on top.
    const cliffRoll = Boolean(spec.cliffs) && !roll.hole && rnd() < spec.cliffs.chance;
    let shapeCliffs = null;
    for (let attempt = 0; attempt < cfg.attempts && !done; attempt++) {
      // A drawable level map first, then `cfg.positions` places tried for it before rolling another.
      if (attempt % cfg.positions === 0) {
        shape = null;
        for (let t = 0; t < cfg.attempts && !shape; t++) {
          const base = randomShape(rnd, spec);
          if (!base.size || base.size < cfg.minCells || shapeProblems(base).length) { dropped.shape++; continue; }
          if (cliffRoll) {
            const cliff = growCliff(rnd, base, spec);
            if (!cliff) { dropped.shape++; continue; }
            shape = cliff.levels;
            shape.wanted = Math.max(...cliff.levels.values());
            shapeCliffs = cliff;
            continue;
          }
          const grown = growLevels(rnd, base, spec, roll);
          if (levelProblems(grown).length) { dropped.shape++; continue; }
          // Hold out for the height (or depth) it rolled — a map whose upper levels found no room is
          // smaller, so it fits more easily and would otherwise crowd out every tall one — until most
          // of the budget is spent.
          const got = Math.max(...[...grown.values()].map(Math.abs));
          if (got < grown.wanted && attempt < cfg.attempts * 0.7) { dropped.shape++; continue; }
          shape = grown;
        }
        if (!shape) break;
      }
      const cells = [...shape.keys()].map((k) => k.split(',').map(Number));
      const xs = cells.map(([x]) => x);
      const ys = cells.map(([, y]) => y);
      const offset = pin ? pin.place(xs, ys, attempt % cfg.positions) : null;
      if (pin && !offset) { dropped.ground++; continue; }
      const ox = pin ? offset[0] : int(interior.minX, interior.maxX - (Math.max(...xs) - Math.min(...xs))) - Math.min(...xs);
      const oy = pin ? offset[1] : int(interior.minY, interior.maxY - (Math.max(...ys) - Math.min(...ys))) - Math.min(...ys);
      const levels = new Map([...shape].map(([k, v]) => {
        const [x, y] = k.split(',').map(Number);
        return [key(x + ox, y + oy), v];
      }));
      const at = (x, y) => levels.get(key(x, y)) ?? 0;
      const cliffs = new Map(cliffRoll ? [...shapeCliffs.cliffs].map(([k, v]) => {
        const [x, y] = k.split(',').map(Number);
        return [key(x + ox, y + oy), v];
      }) : []);
      const groupsOf = cliffGroups(levels, cliffs);
      const cliffBase = (x, y) => groupsOf.find((g) => g.cells.has(key(x, y)))?.base ?? null;
      const drawn = keyedCells(levels);
      // Everything a placement touches, plus `margin` round it, must be open grass inside the ring.
      const reserve = new Set();
      for (const [x, y] of drawn) {
        for (let dy = -cfg.margin; dy <= cfg.margin; dy++) for (let dx = -cfg.margin; dx <= cfg.margin; dx++) reserve.add(key(x + dx, y + dy));
      }
      if (![...reserve].every((k) => usable(...k.split(',').map(Number)))) { dropped.ground++; continue; }
      // The pieces, by level key (a window of two grass levels may fall back to the single-level key);
      // a key the sheet never drew drops the placement.
      const gids = new Map();
      let unknown = false;
      for (const [x, y] of drawn) {
        if (cliffs.size && nearCliff(cliffs, x, y)) {
          const ck = cliffKey(at, cliffs, x, y);
          if (EMPTY_CLIFF_KEYS.has(ck)) continue;
          const gid = byCliffKey.get(ck);
          if (gid === undefined) { unknown = true; break; }
          gids.set(key(x, y), gid);
          continue;
        }
        const lk = levelKey(at, x, y);
        if (EMPTY_LEVEL_KEYS.has(lk)) continue;
        let gid = byLevelKey.get(lk);
        if (gid === undefined) {
          const lows = new Set(lk);
          const base = Math.min(...[...lk].map((c) => c.charCodeAt(0)));
          if (lows.size === 2 && /^[A-Z]+$/.test(lk) && [...lows].every((c) => c.charCodeAt(0) - base <= 1)) {
            const low = Math.min(...[...Array(25).keys()].map((i) => at(x - KEY_R + (i % 5), y - KEY_R + Math.floor(i / 5))));
            const k = cellKey((cx, cy) => at(cx, cy) > low, x, y);
            if (EMPTY_KEYS.has(k)) continue;
            gid = byKey.get(k);
          }
        }
        if (gid === undefined) { unknown = true; break; }
        gids.set(key(x, y), gid);
      }
      if (unknown) { dropped.key++; continue; }
      // Stairs: every step between two levels gets one — a south stair may climb several at once.
      const values = [0, ...levels.values()];
      const steps = [];
      for (let lv = Math.min(...values) + 1; lv <= Math.max(...values); lv++) steps.push(lv);   // the step up to lv
      const stairs = [];
      const taken = new Set();
      const covered = new Set();
      for (const stepTo of [...steps].sort(() => rnd() - 0.5)) {
        if (covered.has(stepTo)) continue;
        let found = null;
        for (const facing of [...spec.facings].sort(() => rnd() - 0.5)) {
          const length = int(spec.stairs.length.min, spec.stairs.length.max);
          for (const st of stairCandidates(at, drawn, facing, length, facing === 's' ? MAX_RAISE + MAX_DEPTH : 1, cliffBase)) {
            if (!(st.top >= stepTo && st.top - st.rows < stepTo)) continue;
            const fp = stairFootprint(facing, st, cfg.approach);
            if ([...fp.cells, ...fp.approach, ...fp.landing].some(([x, y]) => taken.has(key(x, y)))) continue;
            found = { facing, ...st, cells: st.cells, footprint: fp.cells, approach: fp.approach, landing: fp.landing, front: fp.front };
            break;
          }
          if (found) break;
        }
        if (!found) break;
        stairs.push(found);
        for (const [x, y] of [...found.footprint, ...found.approach, ...found.landing]) taken.add(key(x, y));
        for (let lv = found.top - found.rows + 1; lv <= found.top; lv++) covered.add(lv);
      }
      if (steps.some((lv) => !covered.has(lv))) { dropped.stair++; continue; }
      const link = pin ? pin.accept({ at, gids, stairs, levels }) : null;
      if (pin && !link) { dropped.ground++; continue; }
      done = { levels, at, gids, stairs, drawn, cliff: cliffRoll ? shapeCliffs : null, link };
    }
    if (!done) {
      console.log(`  ${mapId}: plateau ${n + 1}/${count} found no room`);
      continue;
    }
    // Draw: ledges on `objects`; a stair replaces its cells' pieces and clears the sliver of rock a
    // neighbouring wall spills in front of it, so nothing stands across its foot.
    const { levels, at, gids, stairs, drawn, cliff, link } = done;
    // Its look: a ground of its own (`spec.ground`, weights, or one per plateau in turn; grass keeps the ground round it, which
    // `skinPlateaus` follows later), drawn in that ground's material — or, on grass, overgrown.
    const ground = Array.isArray(spec.ground) ? spec.ground[placed.length % spec.ground.length]
      : spec.ground ? weighted(spec.ground, look) : Material.GRASS;
    const overgrown = ground === Material.GRASS && look() < (spec.overgrownChance ?? 0);
    const material = ground !== Material.GRASS ? cfg.grounds[ground] : overgrown ? cfg.overgrown : cfg.material;
    const swap = swapTable(cfg.material, material);
    const put = (gid) => swap.get(gid) ?? gid;
    sheets.add(sheetOf(material).name);
    for (const [k, gid] of gids) objectLayer[idx(...k.split(',').map(Number), width)] = put(gid);
    const style = rollStyle();
    const kind = style === 'stone' ? 'stair' : `${style}-stair`;   // stone, dirt or log
    for (const st of stairs) {
      st.cells.forEach(([x, y], i) => {
        const [sx, sy] = STEP[st.facing];
        const part = i === 0 ? (st.facing === 's' ? 'w' : 'n') : i === st.cells.length - 1 ? (st.facing === 's' ? 'e' : 's') : 'mid';
        for (let r = 0; r < st.rows; r++) {
          const name = st.facing === 's'
            ? `${kind}-s-${part}${r ? '-cont' : st.top < 0 ? '-to-floor' : ''}`
            : `${kind}-${st.facing}-${part}`;
          const gid = byName.get(name);
          if (gid === undefined) throw new Error(`ledges.json has no stair piece "${name}"`);
          objectLayer[idx(x + sx * r, y + sy * r, width)] = 0;
          decorLayer[idx(x + sx * r, y + sy * r, width)] = put(gid);
        }
      });
      for (const [x, y] of st.front) objectLayer[idx(x, y, width)] = 0;
    }
    // Ground: grass round it all, and a hole's floor — with the cells beside it east and west, under
    // its side walls — planned as dirt.
    const dc = drawn;
    const bounds = { minX: Math.min(...dc.map(([x]) => x)), maxX: Math.max(...dc.map(([x]) => x)), minY: Math.min(...dc.map(([, y]) => y)), maxY: Math.max(...dc.map(([, y]) => y)) };
    const sunk = (x, y) => at(x, y) < 0 || ((at(x - 1, y) < 0 || at(x + 1, y) < 0) && at(x, y) <= 0);
    const holes = [...levels.values()].some((v) => v < 0);
    if (ground !== Material.GRASS) {
      // Its own ground under it all and `margin` round its cells (not the bounds' corners), so it
      // stands in a patch of it.
      const cells = new Set([...levels.keys(), ...drawn.map(([x, y]) => key(x, y))]);
      const near = (x, y) => {
        for (let dy = -cfg.margin; dy <= cfg.margin; dy++) for (let dx = -cfg.margin; dx <= cfg.margin; dx++) if (cells.has(key(x + dx, y + dy))) return true;
        return false;
      };
      planStructureGround(plan, width, height, bounds, cfg.margin, (x, y) => near(x, y) && !sunk(x, y), ground);
    }
    planStructureGround(plan, width, height, bounds, cfg.margin, sunk, holes ? Material.DIRT : null);
    for (const k of gids.keys()) occupancy[idx(...k.split(',').map(Number), width)] = true;
    for (const st of stairs) {
      for (const [x, y] of [...st.footprint, ...st.approach, ...st.landing]) {
        if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
      }
    }
    placed.push({
      wanted: shape.wanted,
      style,
      levels: [...levels].map(([k, v]) => [...k.split(',').map(Number), v]),
      stairs: stairs.map(({ facing, cells, rows, top }) => ({ facing, cells, rows, top })),
      cliff: cliff && { rows: cliff.rows, bump: cliff.bump, kind: cliff.kind },
      material,
      ...(link ? { link } : {}),
    });
  }
  if (placed.length || count) {
    const describe = (p) => {
      const vs = p.levels.map(([, , v]) => v);
      const lo = Math.min(0, ...vs);
      const hi = Math.max(0, ...vs);
      const what = (lo < 0 ? `${-lo}-deep hole` : `${hi}-level plateau`) + (Math.max(-lo, hi) < p.wanted ? ` (rolled ${p.wanted})` : '')
        + (p.cliff ? ` with a ${p.cliff.rows}-row cliff${p.cliff.bump ? ' (bump)' : ''}${p.cliff.kind === 'plain' ? '' : ` ${p.cliff.kind}`}` : '');
      return `${what} (${p.levels.length} cells, ${p.material}), ${p.stairs.map((s) => `${s.cells.length}-wide ${s.facing}${s.rows > 1 ? ` ${s.rows}-level` : ''} ${p.style} stair`).join(' + ')}`;
    };
    console.log(`  ${mapId}: ${placed.length}/${count} ${pin ? 'ledge ' : ''}plateau(s) — ${placed.map(describe).join('; ') || 'none'}`
      + ` (attempts dropped: ${dropped.shape} undrawable shape, ${dropped.ground} no open ground, ${dropped.key} a key the sheet lacks, ${dropped.stair} no stair run)`);
  }
  return { placed, sheets };
}

/** A key of `weights` (`{ key: weight }`), picked by one roll of `rng`. */
function weighted(weights, rng) {
  const entries = Object.entries(weights);
  let r = rng() * entries.reduce((t, [, w]) => t + w, 0);
  for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
  return entries[entries.length - 1][0];
}

/** Gid of each piece of ledge material `from` (edges, stairs and cliffs) -> the same piece of `to`. */
function swapTable(from, to) {
  const byGid = new Map();
  if (from === to) return byGid;
  const a = sheetOf(from);
  const b = sheetOf(to);
  for (const suffix of ['', '-cliffs']) {
    const names = new Map(Object.values(b.objects[to + suffix].tiles).map((t) => [t.name, t.gid]));
    for (const t of Object.values(a.objects[from + suffix].tiles)) if (names.has(t.name)) byGid.set(t.gid, names.get(t.name));
  }
  return byGid;
}

/**
 * Redraws every ledge and stair piece of `cfg.material` standing on a ground `cfg.grounds` names
 * (`{ [Material]: ledge material }`) with that material's same piece, so a plateau's top and rim
 * continue the ground under it (call it once the underlay is final). Adds the sheets it drew from
 * to `sheets`. Returns the count.
 */
export function skinPlateaus(objectLayer, decorLayer, underlayLayer, sheets) {
  const cfg = CONFIG.plateaus;
  let n = 0;
  for (const [ground, material] of Object.entries(cfg.grounds ?? {})) {
    const to = sheetOf(material);
    // An overgrown plateau's pieces too: on another ground it is that ground's.
    const byGid = new Map([...swapTable(cfg.material, material), ...(cfg.overgrown ? swapTable(cfg.overgrown, material) : [])]);
    for (const layer of [objectLayer, decorLayer]) {
      for (let i = 0; i < layer.length; i++) {
        if (!byGid.has(layer[i]) || !isMaterialGid(underlayLayer[i], ground)) continue;
        layer[i] = byGid.get(layer[i]);
        sheets.add(to.name);
        n++;
      }
    }
  }
  return n;
}

/**
 * Gives every hole's floor cell the dirt ground's full tile, over whatever edge tile Layer 2 picked
 * (call it after `generateGroundOverlay`, before the centre variants). The patch's own frayed edge
 * would otherwise show grass inside the hole, and the ledge pieces leave a floor cell's floor
 * unpainted: anything they drew there would sort over a player standing on it. Returns the count.
 */
export function finishHoleFloors(overlayLayer, placed, width) {
  const full = gidFor(Material.DIRT, Tile.CENTER);
  let n = 0;
  for (const { levels } of placed) {
    for (const [x, y, v] of levels) {
      if (v >= 0) continue;
      overlayLayer[idx(x, y, width)] = full;
      n++;
    }
  }
  return n;
}
