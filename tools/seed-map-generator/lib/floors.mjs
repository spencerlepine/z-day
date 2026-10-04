// Indoor floors: per-zone floor materials, rugs and decals from a named `CONFIG.floorSets` entry.

import { readFileSync } from 'fs';
import { join } from 'path';
import { CENTER_VARIANT_TILES, Tile } from './tiles.mjs';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';

/** The ground sheets of tilesets.json by name (tools/ground-tile-generator writes them). */
const groundSheets = new Map(JSON.parse(readFileSync(
  join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'ground', 'tilesets.json'), 'utf-8',
)).tilesets.map((entry) => [entry.name, entry]));

function groundSheet(name) {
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
function stampCells(sheet, kind) {
  const grid = [];
  (sheet.decals ?? []).forEach((name, local) => {
    const m = name.startsWith(`${kind}_`) && /^(\d+)_(\d+)$/.exec(name.slice(kind.length + 1));
    if (m) (grid[Number(m[2])] ??= [])[Number(m[1])] = local;
  });
  return grid;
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
 *   takes the zone of the cell below it.
 * - **Doormat** (`ground-overlay`): given `start` (the floor cell inside the front door), a set with
 *   `doormat` rolls the skin's `chance` for one multi-tile mat of the skin's `kinds` (`<kind>_<col>_<row>`
 *   on `doormat.sheet`) on `start`'s row, its middle on `start.x` (else shifted a cell), on open floor.
 *   Rugs and stamps keep off it.
 * - **Rugs** (`ground-overlay`): a zone in `rugs.zones` rolls its chance for one straight-edged rug
 *   (`rugs.sheets`, the RECTS sheets), the largest that fits on open floor inside the zone rect, off
 *   every passage, nearest the zone's middle. Corner, edge and centre pieces from the 15-tile layout.
 * - **Lines** (`ground-overlay`): a zone in the skin's `lines.zones` rolls its chance for painted
 *   north-south lines (parking stalls) — one down each side of the zone rect and between stalls about
 *   `lines.stall` cells wide, from the 1x3 `<kind>_0_<row>` cells of `lines.sheet` (end, middle, end),
 *   a cell `worn` of the time from `wornKind`; capped wherever a passage, wall or rug cuts the run.
 * - **Stamps** (`ground-overlay`): a zone in the skin's `stamps.zones` rolls its chance for one
 *   multi-tile decal of `stamps.kinds` (a bear-skin rug) — the `<kind>_<col>_<row>` cells of
 *   `stamps.sheet`, laid whole on open floor inside the zone rect, off every passage and every rug.
 * - **Decals** (`ground-decor`): each open floor cell rolls the skin's `decals.chance` for one decal
 *   of the sheet's named `decals` (tilesets.json), by the skin's `kinds` weights times the zone's
 *   `byZone` multipliers — a ransacked house's stains, glass and paper.
 *   A list of such passes draws from several sheets, a later pass over an earlier one.
 *
 * `zoneOf(i)` names the zone of cell i (or null); `zones` are the rects rugs go in. Rolled from the
 * room's own stream, so the shared `rng` draws nothing here. Returns the sheet names drawn from.
 */
export function paintZoneFloors({ setName, skin, mapId, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, zoneOf, zones, start }) {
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
    baseLayer[i] = centreGid(sheet, open(i) ? pickVariant(variants, roll()) : 0);
    sheets.add(sheet.name);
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
    const mid = start.x - Math.floor((w - 1) / 2);
    const fits = (x0) => x0 >= 0 && x0 + w <= width && start.y + h <= height
      && grid.every((row, dy) => row.every((_, dx) => open((start.y + dy) * width + x0 + dx)));
    const x0 = [mid, mid + 1, mid - 1].find(fits);
    if (x0 !== undefined) {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const i = (start.y + dy) * width + x0 + dx;
          overlayLayer[i] = sheet.firstgid + grid[dy][dx];
          blocked.add(i);
        }
      }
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

  const { lines } = set;
  for (const [zone, rect] of Object.entries(zones ?? {})) {
    if (!lines || roll() >= (bySkin(lines.zones, skin)[zone] ?? 0)) continue;
    const sheet = groundSheet(lines.sheet);
    const plain = stampCells(sheet, lines.kind);
    const scuffed = lines.wornKind ? stampCells(sheet, lines.wornKind) : plain;
    if (plain.length !== 3 || scuffed.length !== 3) throw new Error(`${mapId}: line "${lines.kind}" needs 3 cells on ${sheet.name}`);
    const worn = bySkin(lines.worn ?? {}, skin) ?? 0;
    const stalls = Math.max(1, Math.round((rect.w - 1) / lines.stall));
    for (let k = 0; k <= stalls; k++) {
      const x = rect.x + Math.round((k * (rect.w - 1)) / stalls);
      const run = new Set();
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        const i = y * width + x;
        if (open(i) && !blocked.has(i) && overlayLayer[i] === 0) run.add(y);
      }
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        if (!run.has(y) || (!run.has(y - 1) && !run.has(y + 1))) continue;
        const piece = !run.has(y - 1) ? 0 : !run.has(y + 1) ? 2 : 1;
        overlayLayer[y * width + x] = sheet.firstgid + (roll() < worn ? scuffed : plain)[piece][0];
        sheets.add(sheet.name);
      }
    }
  }

  const { stamps } = set;
  for (const [zone, rect] of Object.entries(zones ?? {})) {
    if (!stamps || roll() >= (bySkin(stamps.zones, skin)[zone] ?? 0)) continue;
    const sheet = groundSheet(stamps.sheet);
    const kinds = bySkin(stamps.kinds, skin);
    const kind = weightedKey(kinds, Object.keys(kinds), roll());
    const grid = stampCells(sheet, kind);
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
            ok = open(i) && !blocked.has(i) && overlayLayer[i] === 0;
          }
        }
        if (ok) spots.push({ x0, y0 });
      }
    }
    if (!spots.length) continue;
    const { x0, y0 } = spots[Math.floor(roll() * spots.length)];
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) overlayLayer[(y0 + dy) * width + x0 + dx] = sheet.firstgid + grid[dy][dx];
    }
    sheets.add(sheet.name);
  }

  // `decals` may be a list of passes, each its own sheet (the farmhouse's stains, then its mud).
  for (const decals of [set.decals ?? []].flat()) {
    const sheet = groundSheet(decals.sheet);
    const chance = bySkin(decals.chance, skin);
    const kinds = bySkin(decals.kinds, skin);
    for (let i = 0; i < baseLayer.length; i++) {
      if (!open(i) || roll() >= chance) continue;
      const boost = decals.byZone?.[zoneOf(i)] ?? {};
      const weights = Object.fromEntries(Object.entries(kinds).map(([k, w]) => [k, w * (boost[k] ?? 1)]));
      const kind = weightedKey(weights, Object.keys(weights), roll());
      const local = sheet.decals.indexOf(kind);
      if (local < 0) throw new Error(`${mapId}: decal "${kind}" is not on ${sheet.name}`);
      decorLayer[i] = sheet.firstgid + local;
      sheets.add(sheet.name);
    }
  }
  return [...sheets];
}
