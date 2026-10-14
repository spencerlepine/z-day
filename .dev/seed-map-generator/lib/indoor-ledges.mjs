// Indoor half-height ledges: raised platforms, indents, liquid pools and tall drops in interior rooms, drawn with
// the `indoor-ledges-<material>` sheets (.claude/tools/art/world/terrain/ledges/indoor). The interior counterpart of plateaus.mjs.
//
// The room stays flat; the height is art plus colliders. A placement is a LEVEL MAP — every cell's level, 0 for the
// room's floor, one level 8 px — with a `liquid` set (a pool's cells: the liquid ground tile goes under them) and a
// `cliffs` map (a tall drop's cells: 'c' a pit to a lower floor, 'v' a bottomless void, 'u' a raised block). Every
// cell a placement draws into takes the piece whose key holds that cell's key — its 5x5 window as level letters
// (upper case floor, lower case liquid), or near a cliff the taller cliff window — read from the generator's keys
// file. A key the sheets lack drops the placement; nothing is forced.
//
// Ledge pieces are solid (faces, edges); STAIRS are not, and are the only way between levels: south, east or west,
// never north. Pools and voids get none. A tall drop may take its safety railing (the pieces' railed twins). Placed conservatively — one or two per eligible room, after furniture and
// floor links, before the spawn and containers — and only where the room's floor stays one connected region.
// The rules, keys and windows mirror .claude/tools/art/world/terrain/ledges/indoor/outline.py: change both together.

import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { groundSheet, isLiquidGid } from './floors.mjs';
import { Tile } from './tiles.mjs';

const TOOL = join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'indoor');
const STATIC = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');
const KEYS = JSON.parse(readFileSync(join(TOOL, 'indoor-ledges.keys.json'), 'utf-8'));
const KEY_R = (KEYS.keyWindow - 1) / 2;
const CLIFF_UP = KEYS.cliffWindow.up;
const MAX_CLIFF = CLIFF_UP - 1;
const SPAN = KEYS.halfBlock + KEYS.cliffBlock;
const EMPTY_LEVEL = new Set(KEYS.emptyLevelKeys);
const EMPTY_CLIFF = new Set(KEYS.emptyCliffKeys);
const BY_LEVEL = new Map();
const BY_CLIFF = new Map();
for (const p of KEYS.pieces) {
  for (const k of p.levelKeys) BY_LEVEL.set(k, p);
  for (const k of p.cliffKeys) BY_CLIFF.set(k, p);
}

const key = (x, y) => `${x},${y}`;
const parse = (k) => k.split(',').map(Number);

/** The material's sheet: its name, the gid of a piece in a style, and which gids are solid. Cached. */
const tables = new Map();
function sheetOf(material) {
  if (tables.has(material)) return tables.get(material);
  const entry = KEYS.sheets[material];
  if (!entry) return null;
  const data = JSON.parse(readFileSync(join(STATIC, `${entry.sheet}.json`), 'utf-8'));
  const solid = new Set();
  for (const obj of Object.values(data.objects)) for (const t of Object.values(obj.tiles)) if (t.solid) solid.add(t.gid);
  const gid = (style, piece) => entry.firstgid + entry.styles.indexOf(style) * SPAN + (piece.cliff ? KEYS.halfBlock : 0) + piece.slot;
  const stairGid = (style, name) => entry.firstgid + entry.styles.indexOf(style) * SPAN + KEYS.stairs[name];
  // A cliff piece's twin with a safety railing along its drop edges (same collider), in the railed blocks after every style's span.
  const railedGid = (style, piece) => entry.firstgid + entry.styles.length * SPAN + entry.styles.indexOf(style) * KEYS.cliffBlock + piece.slot;
  const out = { name: entry.sheet, styles: entry.styles, gid, stairGid, railedGid, solid };
  tables.set(material, out);
  return out;
}


// ─────────────────────────────────────────────────────────────────────────────
// Keys and rules — outline.py
// ─────────────────────────────────────────────────────────────────────────────

function letters(at, liquid, cells) {
  const window = cells.map(([x, y]) => at(x, y));
  const low = Math.min(...window);
  return cells.map(([x, y], i) => String.fromCharCode((liquid.has(key(x, y)) ? 97 : 65) + window[i] - low)).join('');
}

const window5 = (x, y) => {
  const out = [];
  for (let dy = -KEY_R; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) out.push([x + dx, y + dy]);
  return out;
};
const cliffWindow = (x, y) => {
  const out = [];
  for (let dy = -CLIFF_UP; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) out.push([x + dx, y + dy]);
  return out;
};

/** outline.py `level_key`. */
export function levelKey(at, liquid, x, y) {
  return letters(at, liquid, window5(x, y));
}

/** outline.py `cliff_key`. */
export function cliffKey(at, liquid, cliffs, x, y) {
  const cells = cliffWindow(x, y);
  return `${letters(at, liquid, cells)}:${cells.map(([cx, cy]) => cliffs.get(key(cx, cy)) ?? '.').join('')}`;
}

export const nearCliff = (cliffs, x, y) => cliffWindow(x, y).some(([cx, cy]) => cliffs.has(key(cx, cy)));

/** outline.py `keyed_cells`: within one of any raised or sunk cell, and the rows below a cliff's wall. */
export function keyedCells(levels, cliffs) {
  const near = new Set();
  const down = cliffs.size ? MAX_CLIFF + 1 : 1;
  for (const [k, v] of levels) {
    if (!v) continue;
    const [x, y] = parse(k);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= down; dy++) near.add(key(x + dx, y + dy));
  }
  return [...near].map(parse);
}

/** outline.py `mask_problems`: every cell in a 2x2 block, no cells touching only diagonally. */
function maskProblems(R) {
  const has = (x, y) => R.has(key(x, y));
  for (const k of R) {
    const [x, y] = parse(k);
    const inBlock = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) =>
      has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1));
    if (!inBlock) return `one-cell arm at ${k}`;
    if ((has(x + 1, y + 1) && !has(x + 1, y) && !has(x, y + 1)) || (has(x - 1, y + 1) && !has(x - 1, y) && !has(x, y + 1))) {
      return `cells touching only diagonally at ${k}`;
    }
  }
  return null;
}

/** outline.py `problems`, for the placements made here (symmetric masks, nesting, liquid, cliffs). */
export function problems(levels, liquid, cliffs) {
  const at = (x, y) => levels.get(key(x, y)) ?? 0;
  const cells = [...levels.keys()].map(parse);
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const frame = [];
  for (let x = Math.min(...xs) - 3; x <= Math.max(...xs) + 3; x++) for (let y = Math.min(...ys) - 3; y <= Math.max(...ys) + 3; y++) frame.push([x, y]);
  const values = [...new Set(frame.map(([x, y]) => at(x, y)))].sort((a, b) => a - b);
  for (const t of values.slice(1)) {
    const hi = new Set(frame.filter(([x, y]) => at(x, y) >= t).map(([x, y]) => key(x, y)));
    const lo = new Set(frame.filter(([x, y]) => at(x, y) < t).map(([x, y]) => key(x, y)));
    const p = maskProblems(hi) ?? maskProblems(lo);
    if (p) return [p];
  }
  if (!cliffs.size) {
    for (const [x, y] of cells) {
      const v = at(x, y);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (Math.abs(at(x + dx, y + dy) - v) > 1) return [`level ${v} at ${x},${y} not nested`];
      }
    }
  }
  for (const k of liquid) {
    const [x, y] = parse(k);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const c = key(x + dx, y + dy);
      if (!liquid.has(c) && at(x + dx, y + dy) !== at(x, y) + 1) return [`liquid at ${k}: its rim is not one level up`];
    }
  }
  return [];
}


// ─────────────────────────────────────────────────────────────────────────────
// Placement shapes (rooms are small: rectangles, a stair-cut corner)
// ─────────────────────────────────────────────────────────────────────────────

const int = (rnd, [a, b]) => a + Math.floor(rnd() * (b - a + 1));

function rectCells(x0, y0, x1, y1) {
  const out = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(key(x, y));
  return out;
}

/** One placement of `kind` (elevation, indent, pool, pit, bay, block; a `step` is `placeStep`) at the origin: { levels, liquid, cliffs, steps } — `steps` the level changes stairs must cover. */
function rollShape(rnd, kind, spec) {
  const [w, h] = [int(rnd, spec.size.w), int(rnd, spec.size.h)];
  const base = new Set(rectCells(0, 0, w - 1, h - 1));
  if (w >= 5 && h >= 4 && rnd() < (spec.cutChance ?? 0.3)) {
    // A stair-cut corner: a diagonal edge of 2-cell steps.
    const corner = ['nw', 'ne', 'sw', 'se'][Math.floor(rnd() * 4)];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2 - i; j++) {
      base.delete(key(corner.includes('w') ? i : w - 1 - i, corner.includes('n') ? j : h - 1 - j));
    }
  }
  const levels = new Map();
  const liquid = new Set();
  const cliffs = new Map();
  const steps = [];
  if (kind === 'elevation' || kind === 'indent') {
    const sign = kind === 'elevation' ? 1 : -1;
    for (const k of base) levels.set(k, sign);
    steps.push(sign > 0 ? [0, 1] : [-1, 0]);
    if (w >= 6 && h >= 6 && rnd() < (spec.twoLevelChance ?? 0)) {
      // A second ring, two rows clear of the first's south edge so its stair lands on open top.
      for (const k of rectCells(1, 1, w - 2, h - 3)) if (base.has(k)) levels.set(k, 2 * sign);
      steps.push(sign > 0 ? [1, 2] : [-2, -1]);
    }
  } else if (kind === 'pool') {
    for (const k of base) { levels.set(k, -1); liquid.add(k); }
  } else if (kind === 'pit' || kind === 'bay') {
    const rows = int(rnd, spec.rows ?? [1, 1]);
    const tall = new Set(rectCells(0, 0, w - 1, Math.max(h, rows + 2) - 1));
    for (const k of tall) { levels.set(k, -2 * rows); cliffs.set(k, kind === 'pit' ? 'v' : 'c'); }
    if (kind === 'bay') steps.push([-2 * rows, 0]);
  } else if (kind === 'block') {
    // A raised cliff block (a mezzanine, a loading dock): its wall hangs `rows` rows over the floor south of it.
    const rows = int(rnd, spec.rows ?? [1, 1]);
    for (const k of base) { levels.set(k, 2 * rows); cliffs.set(k, 'u'); }
    steps.push([0, 2 * rows]);
  }
  return { levels, liquid, cliffs, steps };
}


// ─────────────────────────────────────────────────────────────────────────────
// Stairs: on a straight run of the step, a plain cell either side, open floor to land on
// ─────────────────────────────────────────────────────────────────────────────

function stairCandidates(at, facing, lo, hi, length, open) {
  const out = [];
  const step = facing === 's' ? [1, 0] : [0, 1];
  const drop = facing === 's' ? [0, 1] : facing === 'e' ? [1, 0] : [-1, 0];
  const plain = (x, y) => at(x, y) === hi && at(x + drop[0], y + drop[1]) === lo
    && at(x - drop[0], y - drop[1]) === hi && (facing === 's' || (at(x, y - 1) === hi && at(x, y + 1) === hi));
  const xs = [];
  const ys = [];
  open.forEach((k) => { const [x, y] = parse(k); xs.push(x); ys.push(y); });
  const rows = facing === 's' ? (hi - lo) / 2 : 0;
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      const cells = [];
      for (let i = -1; i <= length; i++) cells.push([x + step[0] * i, y + step[1] * i]);
      if (!cells.every(([cx, cy]) => plain(cx, cy))) continue;
      const run = cells.slice(1, -1);
      // Where it lands: the lower floor past its foot, two cells of it (an N-row cliff's foot is N rows down).
      const reach = facing === 's' ? Math.max(1, Math.floor(rows)) : 1;
      const land = run.flatMap(([cx, cy]) => [0, 1].map((d) => [cx + drop[0] * (reach + d), cy + drop[1] * (reach + d)]));
      if (!land.every(([lx, ly]) => at(lx, ly) === lo && open.has(key(lx, ly)))) continue;
      out.push(run);
    }
  }
  return out;
}


/**
 * Where a STEP fits (a network tunnel's section raised or sunk one level across its full width, a stair at each
 * end): runs of a horizontal tunnel 2-3 cells wide, wall right above and below, at least `minLen` long.
 */
function stepRuns(width, height, usable, wallAt, minLen) {
  const out = [];
  for (let y = 1; y < height - 1; y++) {
    for (const h of [2, 3]) {
      let run = [];
      const flush = () => { if (run.length >= minLen) out.push({ x0: run[0], x1: run[run.length - 1], y, h }); run = []; };
      for (let x = 0; x < width; x++) {
        let ok = wallAt(x, y - 1) && wallAt(x, y + h);
        for (let r = 0; r < h && ok; r++) ok = usable(x, y + r);
        if (ok) run.push(x); else flush();
      }
      flush();
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Placing
// ─────────────────────────────────────────────────────────────────────────────

function weighted(weights, rnd) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  let r = rnd() * entries.reduce((t, [, w]) => t + w, 0);
  for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
  return entries[entries.length - 1][0];
}

/** The ledge config for a room: its network's or house kind's, else the large-room one for its material, else null. */
function roomConfig(spec, material, openCount) {
  const cfg = CONFIG.interiorLedges;
  if (spec.network) return cfg.networks[spec.network] ?? null;
  const kind = spec.house?.kind;
  if (kind && cfg.kinds[kind]) return cfg.kinds[kind];
  if (!spec.house && cfg.large.materials.includes(material) && openCount >= cfg.large.minFloorCells) return cfg.large;
  return null;
}

/**
 * Places a room's ledges, if it rolls any. `blocked` is every cell index something else already claims (passages,
 * floor links, door slots, furniture), `hard` the part of it a tunnel step must keep off too (default all of it); the
 * cells a placement takes are added to `blocked`. A network level (sewers, mines,
 * bunker wings) passes its `material`, rolled after its layout. Returns { placed, sheets }.
 */
export function placeIndoorLedges({ spec, width, height, baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer, blocked, hard = blocked, start, material: wallMaterial = null }) {
  const cfg = CONFIG.interiorLedges;
  // A network level rolls its wall material late, and passes it in; any other room's is on its spec.
  const material = wallMaterial ?? spec.material ?? cfg.defaultMaterial;
  const sheet = sheetOf(material);
  const placed = [];
  const sheets = new Set();
  if (!sheet) return { placed, sheets };
  const inRoom = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const floorAt = (i) => structureLayer[i] === 0 && baseLayer[i] !== 0 && !isLiquidGid(baseLayer[i]);
  const usable = (x, y) => {
    if (!inRoom(x, y)) return false;
    const i = y * width + x;
    return floorAt(i) && objectLayer[i] === 0 && !blocked.has(i);
  };
  // A step keeps the way it crosses walkable (its stairs), so only `hard` cells (links, doors, spawns) stop it.
  const usableStep = (x, y) => inRoom(x, y) && floorAt(y * width + x) && objectLayer[y * width + x] === 0 && !hard.has(y * width + x);
  let openCount = 0;
  for (let i = 0; i < width * height; i++) if (floorAt(i)) openCount++;
  const room = roomConfig(spec, material, openCount);
  if (!room) return { placed, sheets };
  const rnd = createRng(rngSeed ^ hashString(spec.id) ^ cfg.seedSalt);
  if (rnd() >= room.chance) return { placed, sheets };
  const count = int(rnd, [room.count.min, room.count.max]);
  // A cell solid after placing: a wall, a ledge piece with a collider, a liquid or void.
  const solidCells = new Set();
  for (let i = 0; i < width * height; i++) if (structureLayer[i] !== 0) solidCells.add(i);
  const styles = Object.fromEntries(Object.entries(cfg.styles).filter(([s]) => sheet.styles.includes(s)));

  for (let n = 0; n < count; n++) {
    const kind = weighted(room.placements, rnd);
    const spec_ = cfg.shapes[kind];
    let done = null;
    const dropped = { shape: 0, ground: 0, key: 0, stair: 0, flood: 0 };
    for (let attempt = 0; attempt < cfg.attempts && !done; attempt++) {
      if (kind === 'step') {
        const step = placeStep(rnd, spec_, width, height, usableStep, structureLayer, sheet, styles);
        if (!step) { dropped.ground++; continue; }
        if (step.unknown) { dropped.key++; continue; }
        if (!connected(width, height, floorAt, solidCells, step.solidHere, start)) { dropped.flood++; continue; }
        done = step;
        continue;
      }
      const shape = rollShape(rnd, kind, spec_);
      const cells = [...shape.levels.keys()].map(parse);
      const w = Math.max(...cells.map(([x]) => x)) + 1;
      const h = Math.max(...cells.map(([, y]) => y)) + 1;
      const ox = 1 + Math.floor(rnd() * Math.max(1, width - w - 1));
      const oy = 1 + Math.floor(rnd() * Math.max(1, height - h - 1));
      const shift = (m) => new Map([...m].map(([k, v]) => { const [x, y] = parse(k); return [key(x + ox, y + oy), v]; }));
      const levels = shift(shape.levels);
      const liquid = new Set([...shape.liquid].map((k) => { const [x, y] = parse(k); return key(x + ox, y + oy); }));
      const cliffs = shift(shape.cliffs);
      if (problems(levels, liquid, cliffs).length) { dropped.shape++; continue; }
      const at = (x, y) => levels.get(key(x, y)) ?? 0;
      const drawn = keyedCells(levels, cliffs);
      // Everything it draws into, and `margin` round it, open floor no one else claims.
      const reserve = new Set();
      for (const [x, y] of drawn) {
        for (let dy = -cfg.margin; dy <= cfg.margin; dy++) for (let dx = -cfg.margin; dx <= cfg.margin; dx++) reserve.add(key(x + dx, y + dy));
      }
      if (![...reserve].every((k) => usable(...parse(k)))) { dropped.ground++; continue; }
      const style = weighted(styles, rnd);
      // A tall drop may take the safety railing along its edges (`railChance`): every railed piece's twin.
      const railed = cliffs.size > 0 && rnd() < (room.railChance ?? cfg.railChance);
      const gids = new Map();
      let unknown = false;
      for (const [x, y] of drawn) {
        let piece;
        if (cliffs.size && nearCliff(cliffs, x, y)) {
          const k = cliffKey(at, liquid, cliffs, x, y);
          if (EMPTY_CLIFF.has(k)) continue;
          piece = BY_CLIFF.get(k);
        } else {
          const k = levelKey(at, liquid, x, y);
          if (EMPTY_LEVEL.has(k)) continue;
          piece = BY_LEVEL.get(k);
        }
        if (!piece) { unknown = true; break; }
        gids.set(key(x, y), { gid: railed && piece.railed ? sheet.railedGid(style, piece) : sheet.gid(style, piece), name: piece.name });
      }
      if (unknown) { dropped.key++; continue; }
      // Stairs: every step gets one, on a run the open floor reaches.
      const open = new Set([...reserve].filter((k) => usable(...parse(k))));
      for (const k of levels.keys()) open.add(k);
      const stairs = [];
      let ok = true;
      for (const [lo, hi] of shape.steps) {
        let found = null;
        for (const facing of [...cfg.facings].sort(() => rnd() - 0.5)) {
          if (facing !== 's' && hi - lo !== 1) continue;
          const length = int(rnd, cfg.stairLength);
          const runs = stairCandidates(at, facing, lo, hi, length, open);
          if (runs.length) { found = { facing, run: runs[Math.floor(rnd() * runs.length)], drop: hi - lo }; break; }
        }
        if (!found) { ok = false; break; }
        stairs.push(found);
      }
      if (!ok) { dropped.stair++; continue; }
      // The stairs' cells, the cells their pieces replace, and the shadow cleared at a foot.
      const stairCells = new Map();
      for (const { facing, run, drop } of stairs) {
        run.forEach(([x, y], i) => {
          if (facing === 's') {
            const part = i === 0 ? 'w' : i === run.length - 1 ? 'e' : 'mid';
            stairCells.set(key(x, y), `stair-s-${part}`);
            const rows = drop / 2;
            for (let r = 1; r <= Math.floor(rows); r++) {
              const pit = cliffs.get(key(x, y + r)) === 'c';
              stairCells.set(key(x, y + r), `stair-s-${part}-${r === rows ? (pit ? 'foot-pit' : 'foot') : 'cont'}`);
            }
            if (drop === 1 && gids.get(key(x, y + 1))?.name === 'shadow-s') stairCells.set(key(x, y + 1), null);
          } else {
            const part = i === 0 ? 'n' : i === run.length - 1 ? 's' : 'mid';
            stairCells.set(key(x, y), `stair-${facing}-${part}`);
            const front = key(x + (facing === 'e' ? 1 : -1), y);
            if (gids.get(front)?.name === 'shadow-e') stairCells.set(front, null);
          }
        });
      }
      // The floor stays one region: walls, solid ledge pieces, liquids and voids block; stairs don't.
      const solidHere = new Set(solidCells);
      for (const [k, { gid }] of gids) {
        if (sheet.solid.has(gid) && !stairCells.has(k)) { const [x, y] = parse(k); solidHere.add(y * width + x); }
      }
      for (const k of liquid) { const [x, y] = parse(k); solidHere.add(y * width + x); }
      for (const [k, m] of cliffs) if (m === 'v') { const [x, y] = parse(k); solidHere.add(y * width + x); }
      if (!connected(width, height, floorAt, solidCells, solidHere, start)) { dropped.flood++; continue; }
      done = { levels, liquid, cliffs, gids, stairCells, style, reserve, solidHere, railed };
    }
    if (!done) {
      console.log(`  ${spec.id}: indoor ledge ${n + 1}/${count} (${kind}) found no room (attempts dropped: ${dropped.shape} undrawable shape, `
        + `${dropped.ground} no open floor, ${dropped.key} a key the sheets lack, ${dropped.stair} no stair run, ${dropped.flood} would cut the floor)`);
      continue;
    }
    const { levels, liquid, cliffs, gids, stairCells, style, reserve, solidHere, railed } = done;
    for (const [k, { gid }] of gids) {
      const [x, y] = parse(k);
      if (structureLayer[y * width + x] !== 0) continue;   // a step's edge under its tunnel's wall: hidden anyway
      objectLayer[y * width + x] = stairCells.has(k) ? 0 : gid;
    }
    for (const [k, name] of stairCells) {
      const [x, y] = parse(k);
      objectLayer[y * width + x] = 0;
      if (name) decorLayer[y * width + x] = sheet.stairGid(style, name);
    }
    if (liquid.size) {
      const fluid = groundSheet(weighted(room.liquid ?? cfg.liquid, rnd));
      for (const k of liquid) {
        const [x, y] = parse(k);
        const i = y * width + x;
        baseLayer[i] = fluid.firstgid + Tile.CENTER;
        overlayLayer[i] = 0;
        decorLayer[i] = 0;
      }
      sheets.add(fluid.name);
    }
    for (const k of reserve) { const [x, y] = parse(k); blocked.add(y * width + x); }
    for (const i of solidHere) solidCells.add(i);
    sheets.add(sheet.name);
    const lv = [...levels.values()];
    placed.push({ kind, style, railed, cells: levels.size, lo: Math.min(0, ...lv), hi: Math.max(0, ...lv), stairs: stairCells.size, liquid: liquid.size, cliff: cliffs.size ? [...cliffs.values()][0] : null });
  }
  if (placed.length) {
    console.log(`  ${spec.id}: ${placed.length} indoor ledge(s) — ${placed.map((p) => `${p.kind} (${p.cells} cells, ${p.lo}..${p.hi}, ${p.style}${p.railed ? ', railed' : ''}${p.stairs ? `, ${p.stairs} stair cells` : ''})`).join('; ')}`);
  }
  return { placed, sheets };
}

/**
 * A STEP across a horizontal network tunnel: its section x..x+len-1 raised (or sunk) one level wall to wall, an east
 * and a west stair the tunnel's full width at its ends, so the way through stays open. Null where no run fits.
 */
function placeStep(rnd, spec, width, height, usable, structureLayer, sheet, styles) {
  const wallAt = (x, y) => x >= 0 && y >= 0 && x < width && y < height && structureLayer[y * width + x] !== 0;
  const len = int(rnd, spec.length);
  const runs = stepRuns(width, height, usable, wallAt, len + 4);
  if (!runs.length) return null;
  const { x0, x1, y, h } = runs[Math.floor(rnd() * runs.length)];
  const xs = x0 + 2 + Math.floor(rnd() * (x1 - x0 - 3 - len + 1));
  const xe = xs + len - 1;
  const sign = rnd() < (spec.raiseChance ?? 0.5) ? 1 : -1;
  const levels = new Map();
  for (let x = xs; x <= xe; x++) for (let r = 0; r < h; r++) levels.set(key(x, y + r), sign);
  const liquid = new Set();
  const cliffs = new Map();
  if (problems(levels, liquid, cliffs).length) return null;
  const at = (x, yy) => levels.get(key(x, yy)) ?? 0;
  const drawn = keyedCells(levels, cliffs);
  if (!drawn.every(([x, yy]) => wallAt(x, yy) || usable(x, yy))) return null;
  const style = weighted(styles, rnd);
  const gids = new Map();
  for (const [x, yy] of drawn) {
    const k = levelKey(at, liquid, x, yy);
    if (EMPTY_LEVEL.has(k)) continue;
    const piece = BY_LEVEL.get(k);
    if (!piece) return { unknown: true };
    gids.set(key(x, yy), { gid: sheet.gid(style, piece), name: piece.name });
  }
  // The stairs, in the higher cells of each end: a raised step's own end columns, a sunk one's floor beside it.
  const ends = sign > 0 ? [[xs, 'w'], [xe, 'e']] : [[xs - 1, 'e'], [xe + 1, 'w']];
  const stairCells = new Map();
  for (const [x, facing] of ends) {
    for (let r = 0; r < h; r++) {
      stairCells.set(key(x, y + r), `stair-${facing}-${r === 0 ? 'n' : r === h - 1 ? 's' : 'mid'}`);
      const front = key(x + (facing === 'e' ? 1 : -1), y + r);
      if (gids.has(front) && !sheet.solid.has(gids.get(front).gid)) stairCells.set(front, null);
    }
  }
  const solidHere = new Set();
  for (let i = 0; i < width * height; i++) if (structureLayer[i] !== 0) solidHere.add(i);
  for (const [k, { gid }] of gids) if (sheet.solid.has(gid) && !stairCells.has(k)) { const [x, yy] = parse(k); solidHere.add(yy * width + x); }
  const reserve = new Set(drawn.filter(([x, yy]) => !wallAt(x, yy)).map(([x, yy]) => key(x, yy)));
  return { levels, liquid, cliffs, gids, stairCells, style, reserve, solidHere, railed: false };
}

/** Whether every floor cell reachable from `start` before (`before` solid) is still reachable (`after` solid), less the newly solid. */
function connected(width, height, floorAt, before, after, start) {
  if (!start) return true;
  const flood = (solid) => {
    const seen = new Set();
    const s = start.y * width + start.x;
    if (solid.has(s) || !floorAt(s)) return seen;
    const todo = [s];
    seen.add(s);
    while (todo.length) {
      const i = todo.pop();
      const x = i % width;
      const y = Math.floor(i / width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (seen.has(j) || solid.has(j) || !floorAt(j)) continue;
        seen.add(j);
        todo.push(j);
      }
    }
    return seen;
  };
  const was = flood(before);
  const now = flood(after);
  for (const i of was) if (!after.has(i) && !now.has(i)) return false;
  return now.size > 0;
}
