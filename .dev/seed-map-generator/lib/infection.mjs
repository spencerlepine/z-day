// The tentacle-infection reskin (`CONFIG.infection`): biomass floors, tentacles through walls, growths and pustules
// over lab / bunker interiors, at an intensity (0-3) rolled per map from a network's / interior kind's `infection`.

import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { decalGid, groundSheet, isLiquidGid, stampCells } from './floors.mjs';
import { CENTER_VARIANT_TILES, Tile } from './tiles.mjs';
import { furnitureSheet } from './furniture.mjs';

/** The map's infection level (0-3) from an `infection` knob (level | { <level>: weight } | either per skin). */
export function rollInfection(mapId, knob, skin = 'default') {
  if (knob == null) return 0;
  if (typeof knob === 'number') return knob;
  const pick = knob[skin] ?? knob.default ?? knob;
  if (typeof pick === 'number') return pick;
  if (Object.keys(pick).some((k) => Number.isNaN(Number(k)))) return 0;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.infection.seedSalt);
  return Number(weightedKey(pick, Object.keys(pick), roll()) ?? 0);
}

// The biomass flesh's 15-tile pieces by which cardinal neighbours are flesh (or wall / off-map): lib/ground-overlay.mjs's table.
const FN = 1, FE = 2, FS = 4, FW = 8;
const FLESH_EDGES = {
  [FN | FE | FS | FW]: Tile.CENTER, [FE | FS | FW]: Tile.EDGE_N, [FN | FS | FW]: Tile.EDGE_E, [FN | FE | FW]: Tile.EDGE_S,
  [FN | FE | FS]: Tile.EDGE_W, [FS | FW]: Tile.CORNER_NE, [FS | FE]: Tile.CORNER_NW, [FN | FW]: Tile.CORNER_SE, [FN | FE]: Tile.CORNER_SW,
};
const FLESH_NOTCHES = [[-1, -1, Tile.INNER_NW], [1, -1, Tile.INNER_NE], [-1, 1, Tile.INNER_SW], [1, 1, Tile.INNER_SE]];

/**
 * Lays the infection's floor at `level` (`CONFIG.infection.floor[level]`) over a room's finished floor set, on open
 * floor off liquid and off the level links / interactables:
 * - **Flesh** (`ground-overlay`): `biomass-flesh` grown from `seeds` random blobs to `coverage` of the floor it may cover
 *   (bare overlay, or an `over` sheet's), its pits filled and 1-wide spurs pared off, then edged from the 15-tile layout
 *   against the bare floor round it (walls count as flesh: it runs up to them); a full cell eats its decal `swallow` of the time.
 * - **Stamps** (`ground-decor`): one multi-tile `<kind>_<col>_<row>` decal per `per` open cells, off passages.
 * - **Veins** (`ground-decor`): one straight vein run per `per` open cells, `length` cells N-S or E-W on bare floor.
 * - **Decals** (`ground-decor`): passes like a floor set's, on empty decor cells, `where` 'flesh' / 'floor' to one side.
 * Rolled from the map's own stream. Returns the sheet names drawn from.
 */
export function paintInfectionFloor({ level, mapId, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages = [], interactables = [], linkCells = [] }) {
  const cfg = CONFIG.infection.floor[level];
  if (!cfg) return [];
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.infection.seedSalt ^ 0xF1E5);
  const sheets = new Set();
  const n = width * height;
  const links = new Set([...linkCells, ...interactables.map((it) => it.y * width + it.x)]);
  const usable = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0 && !isLiquidGid(baseLayer[i]) && !links.has(i);
  const open = [];
  for (let i = 0; i < n; i++) if (usable(i)) open.push(i);
  if (!open.length) return [];
  const flesh = new Set();
  // Visible floor not under flesh (liquid and links included): what the flesh edges against.
  const bareAt = (x, y) => x >= 0 && y >= 0 && x < width && y < height
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0 && !flesh.has(y * width + x);

  if (cfg.flesh) {
    const f = cfg.flesh;
    const sheet = groundSheet(f.sheet);
    const over = (f.over ?? []).map(groundSheet);
    const coverable = (i) => usable(i) && (overlayLayer[i] === 0
      || over.some((s) => overlayLayer[i] >= s.firstgid && overlayLayer[i] < s.firstgid + s.columns * s.rows));
    const cand = open.filter(coverable);
    const target = Math.round(cand.length * f.coverage);
    const frontier = [];
    for (let k = Math.max(1, Math.round(cand.length * f.seeds)); k > 0 && cand.length; k--) frontier.push(cand[Math.floor(roll() * cand.length)]);
    while (flesh.size < target && frontier.length) {
      const k = Math.floor(roll() * frontier.length);
      const i = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      if (flesh.has(i)) continue;
      flesh.add(i);
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < n && !flesh.has(j) && coverable(j)) frontier.push(j);
      }
    }
    const bareSides = (i) => {
      const x = i % width;
      const y = (i - x) / width;
      return [bareAt(x, y - 1), bareAt(x + 1, y), bareAt(x, y + 1), bareAt(x - 1, y)];
    };
    for (const i of cand) if (!flesh.has(i) && flesh.size && bareSides(i).filter(Boolean).length <= 1) flesh.add(i);
    for (let changed = true; changed;) {
      changed = false;
      for (const i of flesh) {
        const [bn, be, bs, bw] = bareSides(i);
        if ((bn && bs) || (be && bw)) { flesh.delete(i); changed = true; }
      }
    }
    const variants = f.variants ?? [1, 0, 0, 0, 0];
    const total = variants.reduce((a, b) => a + b, 0);
    for (const i of flesh) {
      const x = i % width;
      const y = (i - x) / width;
      const [bn, be, bs, bw] = bareSides(i);
      let tile = FLESH_EDGES[(bn ? 0 : FN) | (be ? 0 : FE) | (bs ? 0 : FS) | (bw ? 0 : FW)] ?? Tile.CENTER;
      if (tile === Tile.CENTER) {
        const notches = FLESH_NOTCHES.filter(([dx, dy]) => bareAt(x + dx, y + dy));
        if (notches.length === 2 && notches[0][0] === -notches[1][0] && notches[0][1] === -notches[1][1]) {
          tile = notches[0][0] === notches[0][1] ? Tile.FORWARD_SLASH : Tile.BACK_SLASH;
        } else if (notches.length) tile = notches[0][2];
      }
      if (tile === Tile.CENTER) {
        let left = roll() * total;
        let v = 0;
        while (v < variants.length - 1 && left >= variants[v]) left -= variants[v++];
        overlayLayer[i] = sheet.firstgid + (v ? CENTER_VARIANT_TILES[v - 1] : Tile.CENTER);
        if (roll() < (f.swallow ?? 0)) decorLayer[i] = 0;
      } else overlayLayer[i] = sheet.firstgid + tile;
    }
    if (flesh.size) sheets.add(sheet.name);
  }

  const free = (i) => usable(i) && decorLayer[i] === 0;
  const blocked = new Set(passages);
  if (cfg.stamps) {
    const s = cfg.stamps;
    const sheet = groundSheet(s.sheet);
    for (let k = Math.round(open.length / s.per); k > 0; k--) {
      const kind = weightedKey(s.kinds, Object.keys(s.kinds), roll());
      const grid = stampCells(sheet, kind);
      if (!grid.length) throw new Error(`${mapId}: infection stamp "${kind}" has no cells on ${sheet.name}`);
      for (let tries = 0; tries < 30; tries++) {
        const i0 = open[Math.floor(roll() * open.length)];
        const x0 = i0 % width;
        const y0 = (i0 - x0) / width;
        if (x0 + grid[0].length > width || y0 + grid.length > height) continue;
        const cells = grid.flatMap((row, dy) => row.map((local, dx) => [(y0 + dy) * width + x0 + dx, local]));
        if (!cells.every(([i]) => free(i) && !blocked.has(i))) continue;
        for (const [i, local] of cells) decorLayer[i] = sheet.firstgid + local;
        sheets.add(sheet.name);
        break;
      }
    }
  }

  if (cfg.veins) {
    const v = cfg.veins;
    const bareFloor = (x, y) => x >= 0 && y >= 0 && x < width && y < height && free(y * width + x) && !flesh.has(y * width + x);
    for (let k = Math.round(open.length / v.per); k > 0; k--) {
      for (let tries = 0; tries < 20; tries++) {
        const i0 = open[Math.floor(roll() * open.length)];
        const x0 = i0 % width;
        const y0 = (i0 - x0) / width;
        const ew = roll() < 0.5;
        const len = v.length.min + Math.floor(roll() * (v.length.max - v.length.min + 1));
        const [dx, dy] = ew ? [1, 0] : [0, 1];
        if (!bareFloor(x0, y0)) continue;
        let a = 0;
        let b = 0;
        while (b - a + 1 < len && bareFloor(x0 + (b + 1) * dx, y0 + (b + 1) * dy)) b++;
        while (b - a + 1 < len && bareFloor(x0 + (a - 1) * dx, y0 + (a - 1) * dy)) a--;
        if (b - a + 1 < v.length.min) continue;
        for (let t = a; t <= b; t++) {
          const part = t === a ? (ew ? 'tip_w' : 'tip_n') : t === b ? (ew ? 'tip_e' : 'tip_s') : (ew ? 'ew' : 'ns');
          decorLayer[(y0 + t * dy) * width + x0 + t * dx] = decalGid(v.sheet, `${v.kind}_${part}`);
        }
        sheets.add(v.sheet);
        break;
      }
    }
  }

  for (const pass of [cfg.decals ?? []].flat()) {
    for (const i of open) {
      if (decorLayer[i] !== 0 || (pass.where === 'flesh' && !flesh.has(i)) || (pass.where === 'floor' && flesh.has(i))) continue;
      if (roll() >= pass.chance) continue;
      const kind = weightedKey(pass.kinds, Object.keys(pass.kinds), roll());
      decorLayer[i] = decalGid(pass.sheet, kind);
      sheets.add(pass.sheet);
    }
  }
  return [...sheets];
}

/**
 * The infection's objects at `level` (`CONFIG.infection.objects[level]`), on `objectLayer` after a room's furniture and
 * before its containers: `swallowFurniture`, then `placeInfectionGrowths`. `sheets` are the sheet names the furniture
 * drew from. Rolled from the map's own stream. Returns the sheet names drawn from.
 */
export function placeInfectionObjects(ctx) {
  const cfg = CONFIG.infection.objects[ctx.level];
  if (!cfg) return [];
  const roll = createRng(rngSeed ^ hashString(ctx.mapId) ^ CONFIG.infection.seedSalt ^ 0x0B1EC7);
  const swallowed = swallowFurniture({ ...ctx, chance: cfg.swallow ?? 0, roll });
  const grown = placeInfectionGrowths({ ...ctx, growths: cfg.growths, roll });
  return swallowed || grown ? [CONFIG.infection.objects.sheet] : [];
}

/**
 * Swaps placed furniture for its half-swallowed twin (`CONFIG.infection.objects.swallowed`, object -> twin on the
 * infection sheet, same cells), each piece found whole on `objectLayer` from the `sheets` it was drawn from and swapped
 * `chance` of the time. Returns how many were swapped.
 */
export function swallowFurniture({ mapId, width, height, objectLayer, sheets = [], chance, roll }) {
  if (!chance) return 0;
  const { sheet: infSheet, swallowed } = CONFIG.infection.objects;
  const twins = furnitureSheet(infSheet).cellsOf;
  const byAnchor = new Map();
  for (const name of sheets) {
    if (name === infSheet) continue;
    const { cellsOf } = furnitureSheet(name);
    for (const [object, twin] of Object.entries(swallowed)) {
      const cells = cellsOf.get(object);
      if (!cells) continue;
      const to = twins.get(twin);
      if (!to) throw new Error(`${mapId}: swallowed twin "${twin}" is not an object in ${infSheet}.json`);
      const gidAt = new Map(to.map((c) => [`${c.dx},${c.dy}`, c.gid]));
      if (to.length !== cells.length || cells.some((c) => !gidAt.has(`${c.dx},${c.dy}`))) {
        throw new Error(`${mapId}: swallowed twin "${twin}" does not share the cells of ${name} "${object}"`);
      }
      byAnchor.set(cells[0].gid, cells.map((c) => ({ ...c, to: gidAt.get(`${c.dx},${c.dy}`) })));
    }
  }
  let count = 0;
  for (let i = 0; i < width * height; i++) {
    const cells = byAnchor.get(objectLayer[i]);
    if (!cells) continue;
    const x0 = (i % width) - cells[0].dx;
    const y0 = Math.floor(i / width) - cells[0].dy;
    const at = cells.map((c) => (y0 + c.dy) * width + x0 + c.dx);
    if (x0 < 0 || y0 < 0 || cells.some((c, k) => x0 + c.dx >= width || y0 + c.dy >= height || objectLayer[at[k]] !== c.gid)) continue;
    if (roll() >= chance) continue;
    cells.forEach((c, k) => { objectLayer[at[k]] = c.to; });
    count++;
  }
  return count;
}

/**
 * Scatters the infection's growths (`growths`: { per, max, wall, pieces }) over the open floor: one piece per `per`
 * open cells, at most `max`, each on open floor (not liquid, nothing on it, off `passages`, `closed` and the solid
 * `interactables`, clear of `start` and the cells round it), `wall` of them with a cell against a wall. A piece that
 * would leave the open floor not one region reached from `start` is taken back up; a placed one's cells join
 * `passages`, so containers keep off them. Returns how many were placed.
 */
export function placeInfectionGrowths({ mapId, width, height, baseLayer, structureLayer, objectLayer, passages, start, closed = null, interactables = [], growths, roll }) {
  if (!growths) return 0;
  const { cellsOf } = furnitureSheet(CONFIG.infection.objects.sheet);
  const solid = new Set(interactables.filter((it) => !it.destination).map((it) => it.y * width + it.x));
  const blocked = new Set([...passages, ...solid, ...(closed ?? [])]);
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) blocked.add((start.y + dy) * width + start.x + dx);
  const inMap = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1;
  const floor = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0 && objectLayer[i] === 0 && !isLiquidGid(baseLayer[i])
    && !solid.has(i) && !closed?.has(i);
  const isWall = (x, y) => x >= 0 && y >= 0 && x < width && y < height && structureLayer[y * width + x] !== 0;
  let open = 0;
  for (let i = 0; i < width * height; i++) if (floor(i)) open++;
  const target = Math.min(growths.max ?? Infinity, Math.round(open / growths.per));
  const names = Object.keys(growths.pieces);
  let count = 0;
  for (let k = 0; k < target; k++) {
    const object = weightedKey(growths.pieces, names, roll());
    const cells = cellsOf.get(object);
    if (!cells) throw new Error(`${mapId}: infection growth "${object}" is not an object in ${CONFIG.infection.objects.sheet}.json`);
    const spots = [];
    const hugging = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (!cells.every((c) => inMap(x + c.dx, y + c.dy) && floor((y + c.dy) * width + x + c.dx) && !blocked.has((y + c.dy) * width + x + c.dx))) continue;
        spots.push({ x, y });
        if (cells.some((c) => [[0, -1], [1, 0], [-1, 0], [0, 1]].some(([dx, dy]) => isWall(x + c.dx + dx, y + c.dy + dy)))) hugging.push({ x, y });
      }
    }
    const pool = hugging.length && roll() < (growths.wall ?? 0) ? hugging : spots;
    for (let tries = 0; tries < 24 && pool.length; tries++) {
      const { x, y } = pool.splice(Math.floor(roll() * pool.length), 1)[0];
      const at = cells.map((c) => (y + c.dy) * width + x + c.dx);
      if (at.some((i) => objectLayer[i] !== 0)) continue;
      cells.forEach((c, n) => { objectLayer[at[n]] = c.gid; });
      if (!openConnected(floor, width, height, start)) {
        for (const i of at) objectLayer[i] = 0;
        continue;
      }
      for (const i of at) { blocked.add(i); passages.push(i); }
      count++;
      break;
    }
  }
  return count;
}

/** Whether every cell `floor(i)` holds for is one 4-connected region reached from `start` ({ x, y }). */
function openConnected(floor, width, height, start) {
  let total = 0;
  for (let i = 0; i < width * height; i++) if (floor(i)) total++;
  const s = start.y * width + start.x;
  if (!floor(s)) return total === 0;
  const seen = new Uint8Array(width * height);
  const queue = [s];
  seen[s] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (j >= 0 && j < width * height && !seen[j] && floor(j)) { seen[j] = 1; queue.push(j); }
    }
  }
  return queue.length === total;
}

/**
 * A room's wall `decor` ({ chance, kinds }) with the infection's at `level` (`CONFIG.infection.walls[level].decor`)
 * merged in: the cell chance grows by the infection's own `chance`, each side's kinds weighted to its share of it, so
 * the room's own decor keeps its rate. Unchanged at level 0 (or with no walls entry).
 */
export function infectDecor(decor, level) {
  const inf = CONFIG.infection.walls[level]?.decor;
  if (!inf) return decor;
  const base = decor ?? { chance: 0, kinds: {} };
  const sum = (kinds) => Object.values(kinds).reduce((a, b) => a + b, 0) || 1;
  const chance = Math.min(0.9, base.chance + inf.chance);
  const kinds = {};
  for (const [k, w] of Object.entries(base.kinds)) kinds[k] = (w / sum(base.kinds)) * (base.chance / chance);
  for (const [k, w] of Object.entries(inf.kinds)) kinds[k] = (kinds[k] ?? 0) + (w / sum(inf.kinds)) * (inf.chance / chance);
  return { ...base, chance, kinds };
}

/**
 * Lore pins growing biomass up the wall corners at `level` (`CONFIG.infection.walls[level].corners`): each of `cells`
 * ([{ x, y?, decor }], a network's face START ends, a house's north-run ends) taken `corners` of the time, as an
 * optional pin (dropped quietly where the cell already has decor). Its own stream; [] at level 0.
 */
export function infectCorners(mapId, level, cells) {
  const chance = CONFIG.infection.walls[level]?.corners;
  if (!chance) return [];
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.infection.seedSalt ^ 0xC0A7);
  return cells.filter(() => roll() < chance).map((c) => ({ ...c, optional: true }));
}

/**
 * The wall material at `level`: `material`, or one of `CONFIG.infection.walls[level].material.to` (`chance` of the
 * time, rolled per `key` — a map, or a map's zone). Unchanged at level 0.
 */
export function infectedMaterial(material, level, key) {
  const swap = CONFIG.infection.walls[level]?.material;
  if (!swap || !material || CONFIG.interiorMaterials.noDecor.includes(material)) return material;
  const roll = createRng(rngSeed ^ hashString(key) ^ CONFIG.infection.seedSalt ^ 0x3A11);
  return roll() < swap.chance ? weightedKey(swap.to, Object.keys(swap.to), roll()) : material;
}
