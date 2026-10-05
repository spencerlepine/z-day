// Biome objects: the object-sheet catalogue and colliders, per-role grids, the border lattice and
// the band helpers the candidates are drawn on.

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Flora, Footing, ObjectRole } from './vocabulary.mjs';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { gidFor, isWaterGid, Material, PAVED_MATERIALS, Tile } from './tiles.mjs';

// ── Biome objects ─────────────────────────────────────────────────────────────
//
// Every tree, stump, bush, rock and log comes from the object sheets in `tiles/objects/static/`,
// read at start-up into OBJECT_CATALOGUE — no gid is written down here. An object is a w×h rectangle
// of cells, one gid each, all on the single `objects` layer, so two objects can never share a cell
// and an object is placed whole or not at all. Its FOOTPRINT is the cells its collider covers (a
// tree's trunk foot, a cluster's bottom 2×2, a log's whole length); every other cell is crown,
// which the player walks under — each cell carries the foot's box in its own coordinates, so a
// crown sorts and collides at its trunk with nothing added here. An object's FOOT is the
// bottom-left footprint cell, and its cells are offsets (`dx`, `dy`) from it.
//
// Placement is one pass per `ObjectRole` over that role's grid (`CONFIG.biome.objects.grids`): a
// block's candidate — whether there is one, where its foot is, which object — is hashed from the
// block and judged on world-tile facts only (region, forest, the caller's footing), so a chunk and
// the world-map gaps draw the same candidates (`biomeObjectCandidates`). Each caller then keeps a
// candidate only if its whole rectangle is free on the ground it has; earlier roles win.

/** Pixel size of a map cell — object sheets are cut at the same size. */
export const CELL_PX = 16;
const OBJECT_SHEET_DIR = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');

/** Whether a tile's `solid` (true, a box, or a list of boxes) blocks part of its OWN cell. */
function solidCoversCell(solid) {
  if (solid === true) return true;
  if (!solid) return false;
  return [solid].flat().some((b) => b.x < CELL_PX && b.x + b.width > 0 && b.y < CELL_PX && b.y + b.height > 0);
}

/** A tile's `solid` (true, a box, or a list of boxes) as a list of `{ x, y, width, height }` boxes in its cell's pixels. */
function colliderBoxes(solid) {
  if (solid === true) return [{ x: 0, y: 0, width: CELL_PX, height: CELL_PX }];
  return solid ? [solid].flat() : [];
}

/**
 * Gid → collider boxes for every self-describing object sheet in `tiles/objects/static/` — the
 * biome's, `walls`, `building-and-door` — exactly as the engine reads them (a tile's `solid`, in its
 * own cell's pixels). What the forest border's closure is checked against (`borderLeakTest`).
 */
export const OBJECT_TILE_COLLIDERS = new Map();
for (const file of readdirSync(OBJECT_SHEET_DIR).filter((f) => f.endsWith('.json'))) {
  const sheet = JSON.parse(readFileSync(join(OBJECT_SHEET_DIR, file), 'utf-8'));
  if (!sheet.objects || !sheet.firstgid) continue;
  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      const boxes = colliderBoxes(tile.solid);
      if (boxes.length > 0) OBJECT_TILE_COLLIDERS.set(tile.gid, boxes);
    }
  }
}

/**
 * Reads every object of the `CONFIG.biome.objects.sheets` sheets and classifies it by `kinds`.
 * Each entry: `name`, `sheet`, `role`, `family`, `size`, `footings`, `w`/`h` in cells, `cells` —
 * `{ dx, dy, gid, blocks, foot }` from the foot — `blocks` true where its collider covers the cell,
 * `foot` on footprint cells (the blocking ones, or a walk-through object's bottom row) — `boxes`, its
 * collider boxes in pixels from the foot cell's top-left corner, `walkThrough` for
 * `ObjectRole.GROUND_COVER`, `ObjectRole.SHORE` and `ObjectRole.FLOATING`, which have no collider and go on
 * `ground-decor`, and `onWater` for `ObjectRole.FLOATING`, whose every cell is over water. Throws on a name no
 * kind matches, an unknown family, a hole in an object's rectangle, or an object with no footprint,
 * so new art can't be half-wired.
 */
export function loadObjectCatalogue() {
  const { sheets, kinds } = CONFIG.biome.objects;
  const families = new Set(Object.values(Flora));
  const catalogue = [];
  for (const sheetName of sheets) {
    for (const object of readObjectSheet(sheetName)) {
      const { name, raw, w, h } = object;
      const kind = kinds.find((k) => k.match.test(name));
      if (!kind) throw new Error(`${sheetName}: no CONFIG.biome.objects.kinds rule matches object "${name}"`);
      const groups = name.match(kind.match).groups ?? {};
      const family = kind.family ?? groups.family;
      if (!families.has(family)) throw new Error(`${sheetName}: "${name}" is family "${family}", not a Flora value`);
      // Walk-through ground cover has no collider, so its footprint is its bottom row; every other
      // role must collide somewhere, and ground cover nowhere.
      const walkThrough = kind.role === ObjectRole.GROUND_COVER || kind.role === ObjectRole.SHORE || kind.role === ObjectRole.FLOATING;
      if (walkThrough && raw.some((c) => c.blocks)) throw new Error(`${sheetName}: "${name}" is ground cover but has a collider`);
      // Floating flora stands on water and only on water; nothing else may.
      const onWater = kind.role === ObjectRole.FLOATING;
      if (kind.footings.includes(Footing.WATER) !== onWater || (onWater && kind.footings.length !== 1)) {
        throw new Error(`${sheetName}: "${name}" — only ObjectRole.FLOATING kinds take Footing.WATER, and they take nothing else`);
      }
      const footprint = walkThrough ? raw.filter((c) => c.cy === h - 1) : raw.filter((c) => c.blocks);
      catalogue.push({
        ...objectGeometry(sheetName, object, footprint),
        role: kind.role, family, size: kind.size ?? groups.size ?? null, footings: kind.footings, walkThrough, onWater,
      });
    }
  }
  return catalogue;
}

/**
 * Every object of the self-describing sheet `<sheetName>.json`: `{ name, w, h, raw }`, `raw` its cells
 * as `{ cx, cy, gid, blocks, solid, deck }` from the object's top-left — `blocks` true where the cell's own
 * collider covers part of it. Throws on a sheet whose `name` is not the file's, or a hole in an
 * object's rectangle.
 */
function readObjectSheet(sheetName) {
  const sheet = JSON.parse(readFileSync(join(OBJECT_SHEET_DIR, `${sheetName}.json`), 'utf-8'));
  if (sheet.name !== sheetName) throw new Error(`${sheetName}.json is named "${sheet.name}" — the tilesets entry must match the file`);
  return Object.entries(sheet.objects).map(([name, object]) => {
    const raw = Object.values(object.tiles).map((t) => ({
      cx: t.position.x / sheet.tileWidth - object.position.x,
      cy: t.position.y / sheet.tileHeight - object.position.y,
      gid: t.gid,
      blocks: solidCoversCell(t.solid),
      solid: t.solid,
      deck: t.deck === true,
    }));
    const { x: w, y: h } = object.size;
    const seen = new Set(raw.map((c) => c.cy * w + c.cx));
    if (raw.length !== w * h || seen.size !== w * h || raw.some((c) => c.cx < 0 || c.cy < 0 || c.cx >= w || c.cy >= h)) {
      throw new Error(`${sheetName}: "${name}" does not fill its ${w}x${h} cells exactly once`);
    }
    return { name, w, h, raw };
  });
}

/**
 * An object's placement geometry from its `footprint` (a subset of its `raw` cells): `name`, `sheet`,
 * `w`/`h`, `cells` as offsets from the FOOT (the bottom-left footprint cell) with `blocks` and `foot`,
 * the foot cell's collider `boxes` and the offset bounds. Throws on an empty footprint.
 */
function objectGeometry(sheetName, { name, w, h, raw }, footprint) {
  if (footprint.length === 0) throw new Error(`${sheetName}: "${name}" has no cell its collider covers`);
  const footY = Math.max(...footprint.map((c) => c.cy));
  const footX = Math.min(...footprint.filter((c) => c.cy === footY).map((c) => c.cx));
  const cells = raw.map((c) => ({ dx: c.cx - footX, dy: c.cy - footY, gid: c.gid, blocks: c.blocks, foot: footprint.includes(c) }));
  // Every cell carries the same boxes in its own pixels, so the foot cell's are the object's,
  // measured from the foot cell's top-left corner.
  const boxes = colliderBoxes(raw.find((c) => c.cx === footX && c.cy === footY).solid);
  return {
    name, sheet: sheetName, w, h, cells, boxes,
    minDx: -footX, maxDx: w - 1 - footX, minDy: -footY, maxDy: h - 1 - footY,
  };
}

/**
 * Every man-made prop of the `CONFIG.props.sheets` sheets, by the `CONFIG.props.families` entry
 * whose `match` takes its name (the first names its `family`; several may take it, one per context):
 * the geometry `objectGeometry` gives (its footprint is the cells its collider covers) plus `family`
 * and `footings` (the union of every taking entry's, which is what `verify-maps.mjs` checks). A prop
 * with no collider at all (a fence's broken gap) is `walkThrough`: its footprint is every cell and it
 * goes on `ground-decor` (a fence's gap, a flat pallet), standing on footed ground like a footprint;
 * `onWater` when its families are afloat (`footings: [Footing.WATER]`: a half-sunk boat), `deck` when every cell is a walkable deck
 * tile (a dock piece: the game walks the water under it). Throws on a name no family matches or a
 * family whose `sheet` is not listed — so new art can't be half-wired. Read by `placeChunkProps` and
 * by `verify-maps.mjs`.
 */
function loadPropCatalogue() {
  const { sheets, families } = CONFIG.props;
  for (const f of families) {
    if (!sheets.includes(f.sheet)) throw new Error(`props.families.${f.name}: sheet "${f.sheet}" is not in props.sheets`);
  }
  const catalogue = [];
  for (const sheetName of sheets) {
    for (const object of readObjectSheet(sheetName)) {
      const takers = families.filter((f) => f.sheet === sheetName && f.match.test(object.name));
      if (takers.length === 0) throw new Error(`${sheetName}: no CONFIG.props.families entry matches object "${object.name}"`);
      const walkThrough = !object.raw.some((c) => c.blocks);
      // An afloat family (`footings: [Footing.WATER]`) stands its objects on water, every cell.
      const onWater = takers.map((f) => f.footings.includes(Footing.WATER));
      if (onWater.some((w) => w !== onWater[0])) throw new Error(`${sheetName}: "${object.name}" is taken by afloat and dry families both`);
      catalogue.push({
        ...objectGeometry(sheetName, object, walkThrough ? object.raw : object.raw.filter((c) => c.blocks)),
        family: takers[0].name, footings: [...new Set(takers.flatMap((f) => f.footings))], walkThrough, onWater: onWater[0],
        deck: object.raw.every((c) => c.deck),
      });
    }
  }
  return catalogue;
}

/**
 * What the ground of one chunk cell is, read off its FINISHED layers (`ground-base`, `ground-overlay`,
 * `ground-underlay` gids) before the centre variants go on: no base is `NONE`; any water `WATER`; no
 * overlay over grass or a full forest-floor tile `FULL_GRASS`; the dirt CENTER tile `FULL_DIRT`; a
 * `PAVED_MATERIALS` CENTER tile `PAVED`; anything else (sand, every edge piece) `NONE`.
 */
export function cellFooting(baseGid, overlayGid, underlayGid) {
  if (baseGid === 0) return Footing.NONE;
  if (isWaterGid(overlayGid)) return Footing.WATER;
  if (overlayGid !== 0) {
    if (overlayGid === FULL_DIRT_GID) return Footing.FULL_DIRT;
    return PAVED_CENTER_GIDS.has(overlayGid) ? Footing.PAVED : Footing.NONE;
  }
  return underlayGid === 0 || underlayGid === FULL_FOREST_FLOOR_GID ? Footing.FULL_GRASS : Footing.NONE;
}
const FULL_DIRT_GID = gidFor(Material.DIRT, Tile.CENTER);
const FULL_FOREST_FLOOR_GID = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
const PAVED_CENTER_GIDS = new Set(PAVED_MATERIALS.map((m) => gidFor(m, Tile.CENTER)));

/** Every biome object, from the sheets. Also read by `verify-maps.mjs`, which checks maps against it. */
export const OBJECT_CATALOGUE = loadObjectCatalogue();
/** Every man-made prop, from the `CONFIG.props` sheets. Also read by `verify-maps.mjs`. */
export const PROP_CATALOGUE = loadPropCatalogue();
export const OBJECTS_BY_ROLE = Object.fromEntries(Object.values(ObjectRole).map((role) => [role, OBJECT_CATALOGUE.filter((o) => o.role === role)]));
/** Tallest object in the catalogue, in cells — how far below an area a foot can still reach into it. */
export const MAX_OBJECT_H = Math.max(...OBJECT_CATALOGUE.map((o) => o.h));
/** Widest, likewise for feet left of an area. */
export const MAX_OBJECT_W = Math.max(...OBJECT_CATALOGUE.map((o) => o.w));

/** Each role's grid with its band cycle's prefix sums, so a band's rows are a lookup. */
export const OBJECT_GRIDS = Object.fromEntries(Object.values(ObjectRole).map((role, n) => {
  const grid = CONFIG.biome.objects.grids[role];
  const starts = [0];
  for (const h of grid.bands) starts.push(starts[starts.length - 1] + h);
  // A salt per role, so two grids' rolls are independent.
  return [role, { ...grid, starts, period: starts[grid.bands.length], salt: 16 + n * 8 }];
}));

/**
 * Px between the left / right edge of an object's footprint cells and its collider boxes — the
 * half-slot it leaves beside it when another object stands in the next column.
 */
function sideInsets(object) {
  const feet = object.cells.filter((c) => c.blocks);
  const x0 = Math.min(...object.boxes.map((b) => b.x));
  const x1 = Math.max(...object.boxes.map((b) => b.x + b.width));
  return {
    left: x0 - Math.min(...feet.map((c) => c.dx)) * CELL_PX,
    right: (Math.max(...feet.map((c) => c.dx)) + 1) * CELL_PX - x1,
  };
}

/**
 * Each region's forest-border lattice (`CONFIG.border.forest.regions`) with its band cycle's prefix
 * sums, like `OBJECT_GRIDS`, and its cluster POOLS: `pools[parity][height]`, the clusters a column of
 * that parity may stand in a band of that height.
 *
 * Two clusters side by side seal only if the slot between their boxes — one's right inset plus the
 * other's left — is narrower than the player. The sheets' boxes are each four trunks' bounding box,
 * so their insets are 5-6 px and two 6s make a 12 px slot. So the columns alternate: odd columns are
 * TIGHT (both insets ≤ ⌊slot / 2⌋) and even ones WIDE (≤ the rest), and any neighbouring pair sums to
 * at most `player.w - 1` — which against the game's 14 px-wide player every cluster meets. Read from
 * the boxes, so a re-cut sheet changes who qualifies with no edit here; a region whose families leave a
 * pool empty throws.
 */
export const BORDER_LATTICE = Object.fromEntries(Object.entries(CONFIG.border.forest.regions).map(([region, spec], n) => {
  const { player, columnWidth } = CONFIG.border.forest;
  const starts = [0];
  for (const h of spec.bands) starts.push(starts[starts.length - 1] + h);
  const slot = player.w - 1;
  const tight = Math.floor(slot / 2);
  const limits = [slot - tight, tight];
  const pools = limits.map((limit, parity) => Object.fromEntries(spec.bands.map((h) => {
    const pool = OBJECTS_BY_ROLE[ObjectRole.CLUSTER].filter((o) => o.h === h && o.w === columnWidth
      && (spec.families[o.family] ?? 0) > 0 && Math.max(sideInsets(o).left, sideInsets(o).right) <= limit);
    if (pool.length === 0) {
      throw new Error(`border.forest.regions.${region}: no ${Object.keys(spec.families).join('/')} cluster ${h} tall `
        + `has both side insets ≤ ${limit}px for the ${parity ? 'tight' : 'wide'} columns — add a family or drop that band height`);
    }
    return [h, pool];
  })));
  if (!(spec.shift >= 0 && spec.shift < starts[spec.bands.length])) throw new Error(`border.forest.regions.${region}: shift must be inside one band cycle`);
  const edgePool = OBJECT_CATALOGUE.filter((o) => (o.role === ObjectRole.TREE || (o.role === ObjectRole.SCATTER && o.family === Flora.BUSH))
    && (spec.edge[o.family] ?? 0) > 0);
  if (edgePool.length === 0) throw new Error(`border.forest.regions.${region}.edge: no single tree or bush of those families`);
  return [region, { ...spec, starts, period: starts[spec.bands.length], pools, edgePool, salt: 101 + n * 8 }];
}));

/** Band `index` of `grid`: its top tile row and height. Bands repeat `grid.bands` down the world. */
export function gridBand(grid, index) {
  const n = grid.bands.length;
  const cycle = Math.floor(index / n);
  const j = index - cycle * n;
  return { top: cycle * grid.period + grid.starts[j], h: grid.bands[j] };
}

/** The index of `grid`'s band holding tile row `y`. */
export function gridBandAt(grid, y) {
  const cycle = Math.floor(y / grid.period);
  const r = y - cycle * grid.period;
  let j = 0;
  while (grid.starts[j + 1] <= r) j++;
  return cycle * grid.bands.length + j;
}

/** A key of `weights` (an object of key → weight) among `keys`, by `roll` in [0, 1); null if none weigh. */
export function weightedKey(weights, keys, roll) {
  const total = keys.reduce((sum, k) => sum + (weights[k] ?? 0), 0);
  if (total <= 0) return null;
  let left = roll * total;
  for (const k of keys) {
    left -= weights[k] ?? 0;
    if (left < 0) return k;
  }
  return keys[keys.length - 1];
}
