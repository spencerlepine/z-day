// Indoor floors: per-zone floor materials, rugs and decals from a named `CONFIG.floorSets` entry.

import { GROUND_TILESETS } from '../../../content/servedPaths.ts';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CENTER_VARIANT_TILES, Tile } from './tiles.mjs';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';

/** The ground sheets of tilesets.json by name (.claude/tools/art/world/terrain/ground writes them). */
const groundSheets = new Map(JSON.parse(readFileSync(
  join(GAME_ROOT, GROUND_TILESETS), 'utf-8',
)).tilesets.map((entry) => [entry.name, entry]));

/** Every gid of a `liquid` ground sheet (water, swamp water): floor no one stands on (its tiles carry colliders). */
const LIQUID_GIDS = new Set([...groundSheets.values()].filter((t) => t.liquid)
  .flatMap((t) => Object.keys(t.colliders ?? {}).map(Number)));

/** Whether `gid` is liquid floor (the boathouse's wet slip): nothing is placed, and no one spawns, on it. */
export function isLiquidGid(gid) {
  return LIQUID_GIDS.has(gid);
}

export function groundSheet(name) {
  const sheet = groundSheets.get(name);
  if (!sheet) throw new Error(`floor sheet "${name}" is not in tilesets.json`);
  return sheet;
}

/** A per-skin table's entry for `skin`, else its `default`. */
const bySkin = (table, skin) => table[skin] ?? table.default;

/** 0 for the plain tile, else the centre variant 1-4, by `weights` [plain, 1, 2, 3, 4]. */
function pickVariant(weights, roll) {
  let left = roll * weights.reduce((a, b) => a + b, 0);
  let pick = 0;
  while (pick < weights.length - 1 && left >= weights[pick]) left -= weights[pick++];
  return pick;
}

/** A multi-tile decal's local indices on a decal sheet, [row][col], from its `<kind>_<col>_<row>` names. */
export function stampCells(sheet, kind) {
  const grid = [];
  (sheet.decals ?? []).forEach((name, local) => {
    const m = name.startsWith(`${kind}_`) && /^(\d+)_(\d+)$/.exec(name.slice(kind.length + 1));
    if (m) (grid[Number(m[2])] ??= [])[Number(m[1])] = local;
  });
  return grid;
}

/** The gid of cell (col, row) of the multi-tile decal `kind` on the ground sheet `sheetName`. */
export function stampGid(sheetName, kind, col, row) {
  const sheet = groundSheet(sheetName);
  const local = stampCells(sheet, kind)[row]?.[col];
  if (local === undefined) throw new Error(`stamp "${kind}" has no cell ${col},${row} on ${sheetName}`);
  return sheet.firstgid + local;
}

/** The gid of the one-cell decal `name` on the ground sheet `sheetName` (the bunker wing's wayfinding lines). */
export function decalGid(sheetName, name) {
  const local = (groundSheet(sheetName).decals ?? []).indexOf(name);
  if (local < 0) throw new Error(`decal "${name}" is not on ${sheetName}`);
  return groundSheet(sheetName).firstgid + local;
}

/** A floor or rug sheet's full centre gid, plain (0) or variant 1-4. */
const centreGid = (sheet, variant) => sheet.firstgid + (variant ? CENTER_VARIANT_TILES[variant - 1] : Tile.CENTER);

/**
 * Lays an interior's floors from the floor set `setName` (`CONFIG.floorSets`), zone by zone — the
 * shared pass any interior with named zones calls (houses through `paintHouseFloors`).
 *
 * - **Floor** (`ground-base`): every cell that already carries floor takes its zone's material,
 *   rolled once per zone from `zones[zone]` (the skin's `skinZones[skin][zone]` first; else `fallback`), and per cell a centre variant by the
 *   skin's `variants` weights. A cell outside every zone — the front door's slot in the north wall —
 *   takes the zone of the cell below it. `materialVariants[material]` (per skin) gives one material its own
 *   variant weights (the raised floor's perforated / lifted panels, kept off the carpet beside it).
 * - **Liquid edge** (`ground-overlay`): given `liquidEdge`, every open non-liquid floor cell whose south
 *   neighbour is liquid takes the `<kind>_<col>_0` cells of `liquidEdge.sheet` in turn along the row —
 *   the dock's lip over the boathouse slip. Rugs, lines and stamps keep off it.
 * - **Doormat** (`ground-overlay`): given `start` (the floor cell inside the front door), a set with
 *   `doormat` rolls the skin's `chance` for one multi-tile mat of the skin's `kinds` (`<kind>_<col>_<row>`
 *   on `doormat.sheet`) on `start`'s row (`offsetY` rows further in), its middle on `start.x` (else shifted a cell), on open floor.
 *   Rugs and stamps keep off it.
 * - **Thresholds** (`ground-overlay`): given `doorways` (each partition doorway's cells along its row,
 *   west to east), a set with `thresholds` rolls the skin's `chance` per doorway for a strip across it from
 *   the 3x1 `<kind>_<col>_0` cells of `thresholds.sheet` (west end, middle, east end), a cell `worn` of
 *   the time from `wornKind` — the armory cage door's hazard threshold. Rugs and stamps keep off it.
 * - **Sills** (`ground-overlay`): a set with `sills` rolls the skin's `chance` for a strip of the skin's
 *   `kinds` (3x1 `<kind>_<col>_0` cells on `sills.sheet`: west end, middle, east end) on the first floor row
 *   under each run of `lore` pins whose decor starts with `sills.decor` (the lab's blast door); with no such
 *   pin, `width` cells centred on `sills.zone`'s top row. `links` adds the columns round each north-wall level
 *   slot (`links`: the vestibule's way on to Level 1), `row` the first row searched (under a 2-high wall: 2).
 *   Its cells join the passages; rugs and stamps keep off it.
 * - **Rugs** (`ground-overlay`): a zone in `rugs.zones` rolls its chance for one straight-edged rug
 *   (`rugs.sheets`, the RECTS sheets), the largest that fits on open floor inside the zone rect, off
 *   every passage, nearest the zone's middle. Corner, edge and centre pieces from the 15-tile layout.
 * - **Lines** (`ground-overlay`): a zone in the skin's `lines.zones` rolls its chance for painted
 *   north-south lines (parking stalls) — one down each side of the zone rect and between stalls about
 *   `lines.stall` cells wide, from the 1x3 `<kind>_0_<row>` cells of `lines.sheet` (end, middle, end),
 *   a cell `worn` of the time from `wornKind`; capped wherever a passage, wall or rug cuts the run.
 *   `axis: 'ew'` runs them east-west from 3x1 `<kind>_<col>_0` cells instead; `center` lays just one,
 *   through the middle of the zone rect, over passages (it marks the walkway — a barracks hall).
 *   `first` lays only the first of the stall lines — the zone's north row east-west (a warehouse's dock-door stripe).
 *   A list of such passes draws from several sheets, a later line capped at an earlier one. `wornSheet` takes
 *   `wornKind` from another sheet (the clinic's worn north-south stripe beside the infirmary's plain one).
 * - **Runner** (`ground-overlay`): a zone in the skin's `runner.zones` rolls its chance for one carpet
 *   runner down `start`'s column (the front door's — a church aisle), the zone's top row to its bottom:
 *   the 1x3 `<kind>_0_<row>` cells of `runner.sheet` (end, middle, end), a cell `worn` of the time from
 *   `wornKind` (either may be per skin); over passages (it is the walkway), capped at walls and rugs.
 * - **Stamps** (`ground-overlay`): a zone in the skin's `stamps.zones` rolls its chance for one
 *   multi-tile decal of `stamps.kinds` (a bear-skin rug) — the `<kind>_<col>_<row>` cells of
 *   `stamps.sheet`, laid whole on open floor of that zone, off every passage, rug and liquid.
 *   `keepClear` adds its cells to the passages (the lab's freight-lift deck: no furniture on it).
 *   `center` takes the spot nearest the zone's middle rather than a random one.
 *   A one-cell decal of the sheet is laid as a 1x1 stamp (the boss lair's trap plates).
 *   A list of such passes draws from several sheets, a later stamp off an earlier one.
 * - **Decals** (`ground-decor`): each open floor cell rolls the skin's `decals.chance` for one decal
 *   of the sheet's named `decals` (tilesets.json), by the skin's `kinds` weights times the zone's
 *   `byZone` multipliers — a ransacked house's stains, glass and paper.
 *   A list of such passes draws from several sheets, a later pass over an earlier one.
 *   `clearOverlay` keeps a pass off overlaid cells (the vestibule's drain stamp and blast-door sills).
 *
 * `zoneOf(i)` names the zone of cell i (or null); `zones` are the rects rugs go in. Rolled from the
 * room's own stream, so the shared `rng` draws nothing here. Returns the sheet names drawn from.
 */
export function paintZoneFloors({ setName, skin, mapId, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, zoneOf, zones, start, doorways = [], lore = [], links = [] }) {
  const set = CONFIG.floorSets[setName];
  if (!set) throw new Error(`${mapId}: no floor set "${setName}" in CONFIG.floorSets`);
  const roll = createRng(rngSeed ^ hashString(mapId) ^ set.seedSalt);
  const sheets = new Set();
  const blocked = new Set(passages);
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0;

  const zoneMaterial = new Map();
  const materialOf = (zone) => {
    if (!zoneMaterial.has(zone)) {
      const pool = set.skinZones?.[skin]?.[zone] ?? set.zones[zone];
      zoneMaterial.set(zone, (pool && weightedKey(pool, Object.keys(pool), roll())) ?? set.fallback);
    }
    return zoneMaterial.get(zone);
  };

  const variants = bySkin(set.variants, skin);
  for (let i = 0; i < baseLayer.length; i++) {
    if (baseLayer[i] === 0) continue;
    const zone = zoneOf(i) ?? (i + width < baseLayer.length ? zoneOf(i + width) : null);
    const sheet = groundSheet(materialOf(zone));
    // A zone of a `liquid` sheet (indoor water) takes its full centre tiles by `liquidVariants`, and its
    // cells join the passages: no rug, decal, furniture or container lands on the water.
    const liquid = sheet.liquid && open(i);
    // `materialVariants[material]` (per skin) overrides `variants` on that material's cells (the raised floor's panels).
    const own = set.materialVariants?.[sheet.name];
    baseLayer[i] = centreGid(sheet, liquid ? pickVariant(set.liquidVariants ?? [1, 0, 0, 0, 0], roll())
      : open(i) ? pickVariant(own ? bySkin(own, skin) : variants, roll()) : 0);
    if (liquid) { blocked.add(i); passages.push(i); }
    sheets.add(sheet.name);
  }

  const { liquidEdge } = set;
  if (liquidEdge) {
    const sheet = groundSheet(liquidEdge.sheet);
    const [row] = stampCells(sheet, liquidEdge.kind);
    if (!row) throw new Error(`${mapId}: liquid edge "${liquidEdge.kind}" has no cells on ${sheet.name}`);
    for (let i = 0; i + width < baseLayer.length; i++) {
      if (!open(i) || isLiquidGid(baseLayer[i]) || !isLiquidGid(baseLayer[i + width])) continue;
      overlayLayer[i] = sheet.firstgid + row[(i % width) % row.length];
      blocked.add(i);
      sheets.add(sheet.name);
    }
  }

  const { doormat } = set;
  if (doormat && start && roll() < bySkin(doormat.chance, skin)) {
    const sheet = groundSheet(doormat.sheet);
    const kinds = bySkin(doormat.kinds, skin);
    const kind = weightedKey(kinds, Object.keys(kinds), roll());
    const grid = stampCells(sheet, kind);
    if (!grid.length) throw new Error(`${mapId}: doormat "${kind}" has no cells on ${sheet.name}`);
    const h = grid.length;
    const w = grid[0].length;
    // `offsetY` rows further in (under a tall north wall the cell inside the door is the wall's face row).
    const y0 = start.y + (doormat.offsetY ?? 0);
    const mid = start.x - Math.floor((w - 1) / 2);
    const fits = (x0) => x0 >= 0 && x0 + w <= width && y0 + h <= height
      && grid.every((row, dy) => row.every((_, dx) => open((y0 + dy) * width + x0 + dx)));
    const x0 = [mid, mid + 1, mid - 1].find(fits);
    if (x0 !== undefined) {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const i = (y0 + dy) * width + x0 + dx;
          overlayLayer[i] = sheet.firstgid + grid[dy][dx];
          blocked.add(i);
        }
      }
      sheets.add(sheet.name);
    }
  }

  const { thresholds } = set;
  for (const doorway of thresholds ? doorways : []) {
    if (roll() >= bySkin(thresholds.chance, skin)) continue;
    const sheet = groundSheet(thresholds.sheet);
    const [plain] = stampCells(sheet, thresholds.kind);
    const [scuffed] = thresholds.wornKind ? stampCells(sheet, thresholds.wornKind) : [plain];
    if (plain?.length !== 3 || scuffed?.length !== 3) throw new Error(`${mapId}: threshold "${thresholds.kind}" needs 3 cells on ${sheet.name}`);
    const worn = bySkin(thresholds.worn ?? {}, skin) ?? 0;
    const run = doorway.filter((i) => open(i) && overlayLayer[i] === 0);
    if (run.length < 2 || run.length !== doorway.length) continue;
    run.forEach((i, k) => {
      const piece = k === 0 ? 0 : k === run.length - 1 ? 2 : 1;
      overlayLayer[i] = sheet.firstgid + (roll() < worn ? scuffed : plain)[piece];
      blocked.add(i);
    });
    sheets.add(sheet.name);
  }

  const { sills } = set;
  if (sills && roll() < bySkin(sills.chance, skin)) {
    const sheet = groundSheet(sills.sheet);
    const kinds = bySkin(sills.kinds, skin);
    const [cells] = stampCells(sheet, weightedKey(kinds, Object.keys(kinds), roll()));
    if (cells?.length !== 3) throw new Error(`${mapId}: sill needs 3 cells on ${sheet.name}`);
    const xs = [...new Set([...lore.filter((p) => p.decor.startsWith(sills.decor)).map((p) => p.x),
      ...(sills.links ? links.flatMap((x) => [x - 1, x, x + 1]) : [])])].sort((a, b) => a - b);
    const rect = zones?.[sills.zone];
    if (!xs.length && rect) {
      const w = Math.min(sills.width ?? 3, rect.w);
      xs.push(...Array.from({ length: w }, (_, k) => rect.x + Math.floor((rect.w - w) / 2) + k));
    }
    // The first open floor cell down each pinned column, in runs of adjacent columns.
    const runs = [];
    for (const x of xs) {
      let y = sills.row ?? 0;
      while (y < height && !open(y * width + x)) y++;
      const last = runs.at(-1)?.at(-1);
      const i = y * width + x;
      if (y >= height || overlayLayer[i] !== 0) continue;
      if (last !== undefined && last === i - 1) runs.at(-1).push(i);
      else runs.push([i]);
    }
    for (const run of runs.filter((r) => r.length >= 2)) {
      run.forEach((i, k) => {
        overlayLayer[i] = sheet.firstgid + cells[k === 0 ? 0 : k === run.length - 1 ? 2 : 1];
        blocked.add(i);
        passages.push(i);
      });
      sheets.add(sheet.name);
    }
  }

  const { rugs } = set;
  for (const [zone, rect] of Object.entries(zones ?? {})) {
    if (!rugs || roll() >= (rugs.zones[zone] ?? 0)) continue;
    const sheet = groundSheet(weightedKey(rugs.sheets, Object.keys(rugs.sheets), roll()));
    const fits = (x0, y0, w, h) => {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) if (!open(y * width + x) || blocked.has(y * width + x)) return false;
      }
      return true;
    };
    let best = null;
    for (let w = Math.min(rugs.width.max, rect.w); w >= rugs.width.min && !best; w--) {
      for (let h = Math.min(rugs.height.max, rect.h); h >= rugs.height.min && !best; h--) {
        const spots = [];
        for (let y0 = rect.y; y0 + h <= rect.y + rect.h; y0++) {
          for (let x0 = rect.x; x0 + w <= rect.x + rect.w; x0++) if (fits(x0, y0, w, h)) spots.push({ x0, y0, w, h });
        }
        if (!spots.length) continue;
        const off = (s) => Math.abs(2 * s.x0 + s.w - (2 * rect.x + rect.w)) + Math.abs(2 * s.y0 + s.h - (2 * rect.y + rect.h));
        const nearest = Math.min(...spots.map(off));
        const closest = spots.filter((s) => off(s) === nearest);
        best = closest[Math.floor(roll() * closest.length)];
      }
    }
    if (!best) continue;
    const rugVariants = bySkin(rugs.variants, skin);
    for (let dy = 0; dy < best.h; dy++) {
      for (let dx = 0; dx < best.w; dx++) {
        const col = dx === 0 ? 0 : dx === best.w - 1 ? 2 : 1;
        const row = dy === 0 ? 0 : dy === best.h - 1 ? 2 : 1;
        overlayLayer[(best.y0 + dy) * width + best.x0 + dx] = col === 1 && row === 1
          ? centreGid(sheet, pickVariant(rugVariants, roll()))
          : sheet.firstgid + row * 5 + col;
      }
    }
    sheets.add(sheet.name);
  }

  // `lines` may be a list of passes, each its own sheet (the motor pool's trench drain, then its stall lines).
  for (const lines of [set.lines ?? []].flat()) for (const [zone, rect] of Object.entries(zones ?? {})) {
    if (roll() >= (bySkin(lines.zones, skin)[zone] ?? 0)) continue;
    const sheet = groundSheet(lines.sheet);
    const ew = lines.axis === 'ew';
    // A north-south line's cells are [row][0]; an east-west one's [0][col].
    const cells = (kind, from = sheet) => {
      const grid = stampCells(from, kind);
      return ew ? grid[0] ?? [] : grid.map((row) => row[0]);
    };
    const wornSheet = lines.wornSheet ? groundSheet(lines.wornSheet) : sheet;
    const plain = cells(lines.kind);
    const scuffed = lines.wornKind ? cells(lines.wornKind, wornSheet) : plain;
    if (plain.length !== 3 || scuffed.length !== 3) throw new Error(`${mapId}: line "${lines.kind}" needs 3 cells on ${sheet.name}`);
    const worn = bySkin(lines.worn ?? {}, skin) ?? 0;
    // `a` runs across the lines (x for north-south ones), `t` along them.
    const [a0, t0, across, along] = ew ? [rect.y, rect.x, rect.h, rect.w] : [rect.x, rect.y, rect.w, rect.h];
    const cellAt = (a, t) => (ew ? a * width + t : t * width + a);
    const stalls = lines.center ? 0 : Math.max(1, Math.round((across - 1) / lines.stall));
    for (let k = 0; k <= (lines.first ? 0 : stalls); k++) {
      const a = lines.center ? a0 + Math.floor((across - 1) / 2) : a0 + Math.round((k * (across - 1)) / stalls);
      const run = new Set();
      for (let t = t0; t < t0 + along; t++) {
        const i = cellAt(a, t);
        if (open(i) && (lines.center || !blocked.has(i)) && overlayLayer[i] === 0) run.add(t);
      }
      for (let t = t0; t < t0 + along; t++) {
        if (!run.has(t) || (!run.has(t - 1) && !run.has(t + 1))) continue;
        const piece = !run.has(t - 1) ? 0 : !run.has(t + 1) ? 2 : 1;
        const scuff = roll() < worn;
        const from = scuff ? wornSheet : sheet;
        overlayLayer[cellAt(a, t)] = from.firstgid + (scuff ? scuffed : plain)[piece];
        sheets.add(from.name);
      }
    }
  }

  const { runner } = set;
  for (const [zone, rect] of Object.entries(zones ?? {})) {
    if (!runner || !start || roll() >= (bySkin(runner.zones, skin)?.[zone] ?? 0)) continue;
    const x = start.x;
    if (x < rect.x || x >= rect.x + rect.w) continue;
    const sheet = groundSheet(runner.sheet);
    const kindOf = (v) => (typeof v === 'string' ? v : bySkin(v, skin));
    const plain = stampCells(sheet, kindOf(runner.kind));
    const scuffed = runner.wornKind ? stampCells(sheet, kindOf(runner.wornKind)) : plain;
    if (plain.length !== 3 || scuffed.length !== 3) throw new Error(`${mapId}: runner "${kindOf(runner.kind)}" needs 3 cells on ${sheet.name}`);
    const worn = bySkin(runner.worn ?? {}, skin) ?? 0;
    const run = new Set();
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      const i = y * width + x;
      if (open(i) && zoneOf(i) === zone && overlayLayer[i] === 0) run.add(y);
    }
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      if (!run.has(y) || (!run.has(y - 1) && !run.has(y + 1))) continue;
      const piece = !run.has(y - 1) ? 0 : !run.has(y + 1) ? 2 : 1;
      overlayLayer[y * width + x] = sheet.firstgid + (roll() < worn ? scuffed : plain)[piece][0];
      blocked.add(y * width + x);
      sheets.add(sheet.name);
    }
  }

  // `stamps` may be a list of passes, each its own sheet (the auto shop's service pit, then its oil slick).
  for (const stamps of [set.stamps ?? []].flat()) {
    for (const [zone, rect] of Object.entries(zones ?? {})) {
      if (roll() >= (bySkin(stamps.zones, skin)[zone] ?? 0)) continue;
      const sheet = groundSheet(stamps.sheet);
      const kinds = bySkin(stamps.kinds, skin);
      const kind = weightedKey(kinds, Object.keys(kinds), roll());
      const grid = stampCells(sheet, kind);
      // A one-cell decal is laid as a 1x1 stamp (the boss lair's trap plates).
      if (!grid.length && sheet.decals?.includes(kind)) grid.push([sheet.decals.indexOf(kind)]);
      if (!grid.length) throw new Error(`${mapId}: stamp "${kind}" has no cells on ${sheet.name}`);
      const h = grid.length;
      const w = grid[0].length;
      const spots = [];
      for (let y0 = rect.y; y0 + h <= rect.y + rect.h; y0++) {
        for (let x0 = rect.x; x0 + w <= rect.x + rect.w; x0++) {
          let ok = true;
          for (let dy = 0; dy < h && ok; dy++) {
            for (let dx = 0; dx < w && ok; dx++) {
              const i = (y0 + dy) * width + x0 + dx;
              ok = open(i) && zoneOf(i) === zone && !isLiquidGid(baseLayer[i]) && !blocked.has(i) && overlayLayer[i] === 0;
            }
          }
          if (ok) spots.push({ x0, y0 });
        }
      }
      if (!spots.length) continue;
      // `center`: the spot nearest the zone's middle instead of a random one (the haunted church's crossing medallion).
      const off = (s) => Math.abs(2 * s.x0 + w - (2 * rect.x + rect.w)) + Math.abs(2 * s.y0 + h - (2 * rect.y + rect.h));
      const nearest = stamps.center ? Math.min(...spots.map(off)) : 0;
      const pool = stamps.center ? spots.filter((s) => off(s) === nearest) : spots;
      const { x0, y0 } = pool[Math.floor(roll() * pool.length)];
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const i = (y0 + dy) * width + x0 + dx;
          overlayLayer[i] = sheet.firstgid + grid[dy][dx];
          if (stamps.keepClear) { blocked.add(i); passages.push(i); }
        }
      }
      sheets.add(sheet.name);
    }
  }

  // `decals` may be a list of passes, each its own sheet (the farmhouse's stains, then its mud).
  for (const decals of [set.decals ?? []].flat()) {
    const sheet = groundSheet(decals.sheet);
    const chance = bySkin(decals.chance, skin);
    const kinds = bySkin(decals.kinds, skin);
    for (let i = 0; i < baseLayer.length; i++) {
      if (!open(i) || isLiquidGid(baseLayer[i]) || (decals.clearOverlay && overlayLayer[i] !== 0) || roll() >= chance) continue;
      const boost = decals.byZone?.[zoneOf(i)] ?? {};
      const weights = Object.fromEntries(Object.entries(kinds).map(([k, w]) => [k, w * (boost[k] ?? 1)]));
      const kind = weightedKey(weights, Object.keys(weights), roll());
      // A zone whose `byZone` zeroes every kind keeps this pass off its floor (the fire station's oil stays in the bay).
      if (kind === null) continue;
      const local = sheet.decals.indexOf(kind);
      if (local < 0) throw new Error(`${mapId}: decal "${kind}" is not on ${sheet.name}`);
      decorLayer[i] = sheet.firstgid + local;
      sheets.add(sheet.name);
    }
  }
  return [...sheets];
}

/** The gids of the named objects on static object sheets, `{ sheet: [object, ...] }`. */
function objectGids(objects) {
  const gids = new Set();
  for (const [sheetName, names] of Object.entries(objects)) {
    const sheet = JSON.parse(readFileSync(join(GAME_ROOT, 'content', 'art-v1', 'tiles', 'objects', 'static', `${sheetName}.json`), 'utf-8'));
    for (const name of names) for (const tile of Object.values(sheet.objects[name]?.tiles ?? {})) gids.add(tile.gid);
  }
  return gids;
}

/**
 * Lays a floor set's `fronting` mats once the furniture is in (`objectLayer`): with the skin's `chance`,
 * the open row in front of (south of) every piece of `fronting.objects` (`{ sheet: [object, ...] }` — a
 * gun shop's counter against the wall) takes a 1-high strip of the 3x1 `<kind>_<col>_0` cells of
 * `fronting.sheet` (west end, middle, east end), a cell `worn` of the time from `wornKind`. Runs of
 * one cell, and cells already overlaid (the doormat), are skipped. Its own stream. Returns the sheet names drawn from.
 */
export function paintFrontingMats({ setName, skin, mapId, width, baseLayer, overlayLayer, structureLayer, objectLayer }) {
  const set = CONFIG.floorSets[setName];
  const fronting = set?.fronting;
  if (!fronting) return [];
  const roll = createRng(rngSeed ^ hashString(mapId) ^ set.seedSalt ^ 0x3A7);
  if (roll() >= bySkin(fronting.chance, skin)) return [];
  const sheet = groundSheet(fronting.sheet);
  const [plain] = stampCells(sheet, fronting.kind);
  const [scuffed] = fronting.wornKind ? stampCells(sheet, fronting.wornKind) : [plain];
  if (plain?.length !== 3 || scuffed?.length !== 3) throw new Error(`${mapId}: mat "${fronting.kind}" needs 3 cells on ${sheet.name}`);
  const worn = bySkin(fronting.worn ?? {}, skin) ?? 0;
  const gids = objectGids(fronting.objects);
  // South of the counter, else (a counter flush with a wall below it) north of it.
  let drawn = false;
  for (const d of [width, -width]) {
    const lays = (i) => i >= 0 && i < baseLayer.length && gids.has(objectLayer[i - d]) && !gids.has(objectLayer[i])
      && baseLayer[i] !== 0 && !isLiquidGid(baseLayer[i]) && structureLayer[i] === 0 && objectLayer[i] === 0 && overlayLayer[i] === 0;
    for (let i = 0; i < baseLayer.length; i++) {
      if (!lays(i) || (i % width && lays(i - 1))) continue;
      let end = i;
      while ((end + 1) % width && lays(end + 1)) end++;
      if (end === i) continue;
      for (let j = i; j <= end; j++) {
        const piece = j === i ? 0 : j === end ? 2 : 1;
        overlayLayer[j] = sheet.firstgid + (roll() < worn ? scuffed : plain)[piece];
      }
      drawn = true;
    }
    if (drawn) break;
  }
  return drawn ? [sheet.name] : [];
}

/**
 * Lays a house kind's `linkDecals` (`{ <interactable type>: [{ dx, dy, sheet, kind, layer? }] }`) round
 * its level links once the furniture is in: for every interactable of that type, the decal `kind` (a
 * name, or per-skin weights `{ <skin> | default: { name: w } }`) on `sheet` at (x + dx, y + dy) when that
 * cell is open floor — the stair's bottom steps in its wall slot, the landing's banister beside the well.
 * `layer` 'decor' (default, ground-decor) or 'overlay'. Its own stream. Returns the sheet names drawn from.
 */
export function paintLinkDecals({ linkDecals, skin, mapId, width, height, interactables, baseLayer, overlayLayer, decorLayer, structureLayer, objectLayer }) {
  if (!linkDecals) return [];
  const roll = createRng(rngSeed ^ hashString(mapId) ^ 0x51A1D);
  const sheets = new Set();
  for (const link of interactables) {
    for (const { dx, dy, sheet: sheetName, kind, layer = 'decor' } of linkDecals[link.type] ?? []) {
      const x = link.x + dx;
      const y = link.y + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      if (baseLayer[i] === 0 || structureLayer[i] !== 0 || objectLayer[i] !== 0 || isLiquidGid(baseLayer[i])) continue;
      const table = typeof kind === 'string' ? null : bySkin(kind, skin);
      const name = table ? weightedKey(table, Object.keys(table), roll()) : kind;
      if (!name) continue;
      const sheet = groundSheet(sheetName);
      const local = (sheet.decals ?? []).indexOf(name);
      if (local < 0) throw new Error(`${mapId}: link decal "${name}" is not on ${sheet.name}`);
      (layer === 'overlay' ? overlayLayer : decorLayer)[i] = sheet.firstgid + local;
      sheets.add(sheet.name);
    }
  }
  return [...sheets];
}
