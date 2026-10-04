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

/** A floor or rug sheet's full centre gid, plain (0) or variant 1-4. */
const centreGid = (sheet, variant) => sheet.firstgid + (variant ? CENTER_VARIANT_TILES[variant - 1] : Tile.CENTER);

/**
 * Lays an interior's floors from the floor set `setName` (`CONFIG.floorSets`), zone by zone — the
 * shared pass any interior with named zones calls (houses through `paintHouseFloors`).
 *
 * - **Floor** (`ground-base`): every cell that already carries floor takes its zone's material,
 *   rolled once per zone from `zones[zone]` (else `fallback`), and per cell a centre variant by the
 *   skin's `variants` weights. A cell outside every zone — the front door's slot in the north wall —
 *   takes the zone of the cell below it.
 * - **Rugs** (`ground-overlay`): a zone in `rugs.zones` rolls its chance for one straight-edged rug
 *   (`rugs.sheets`, the RECTS sheets), the largest that fits on open floor inside the zone rect, off
 *   every passage, nearest the zone's middle. Corner, edge and centre pieces from the 15-tile layout.
 * - **Decals** (`ground-decor`): each open floor cell rolls the skin's `decals.chance` for one decal
 *   of the sheet's named `decals` (tilesets.json), by the skin's `kinds` weights times the zone's
 *   `byZone` multipliers — a ransacked house's stains, glass and paper.
 *
 * `zoneOf(i)` names the zone of cell i (or null); `zones` are the rects rugs go in. Rolled from the
 * room's own stream, so the shared `rng` draws nothing here. Returns the sheet names drawn from.
 */
export function paintZoneFloors({ setName, skin, mapId, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, zoneOf, zones }) {
  const set = CONFIG.floorSets[setName];
  if (!set) throw new Error(`${mapId}: no floor set "${setName}" in CONFIG.floorSets`);
  const roll = createRng(rngSeed ^ hashString(mapId) ^ set.seedSalt);
  const sheets = new Set();
  const blocked = new Set(passages);
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0;

  const zoneMaterial = new Map();
  const materialOf = (zone) => {
    if (!zoneMaterial.has(zone)) {
      const pool = set.zones[zone];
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

  const { decals } = set;
  if (decals) {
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
