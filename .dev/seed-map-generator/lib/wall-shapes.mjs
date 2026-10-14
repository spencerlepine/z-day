// Wall SHAPES: a room's interior walls drawn in a variant of their material's sheet (bevelled, rounded, broken, bumpy
// or rocky edges) from .claude/tools/art/world/structures/interior-walls (`generate-wall-shapes.py`, README "Wall shapes").
//
// A shape is a separate field from the material (`spec.wallShape`): decor weights, doors, partitions and ledges all
// key on the material string, and a shape changes none of them. A shaped sheet `indoor-rooms-<material>--<shape>`
// keeps the flat sheet's layout, so the skin maps it exactly as before; this module adds what a shape needs on top:
//
//   - the shape roll (its own stream, so no existing roll moves);
//   - the right tile for a wall cell by its surroundings (`shape-tables/<shape>.json`: `ctx`), and the run pieces'
//     interchangeable variants (`variants`);
//   - the spill tiles each wall paints in the bare floor beside it (`spill`), on three layers (south, west, east
//     of the wall) that sit above the floor and below furniture, walls and the player.
//
// `contextKey` must stay in step with `context_key` in .claude/tools/art/world/structures/interior-walls/shapes/contexts.py.

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { isLiquidGid } from './floors.mjs';
import { LayerName } from './tiles.mjs';

const STATIC = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');
const TABLES = join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'structures', 'interior-walls', 'shape-tables');
const NEIGHBOURS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
export const SPILL_DIRS = { s: [0, 1], w: [-1, 0], e: [1, 0] };
const SPILL_LAYERS = { s: LayerName.WALL_SPILL, w: LayerName.WALL_SPILL_W, e: LayerName.WALL_SPILL_E };

const tables = new Map();
const extras = new Map();

export function shapeSheetName(material, shape) {
  return `${material}--${shape}`;
}

/** `shape-tables/<shape>.json`, or null when that shape has not been built. */
export function shapeTable(shape) {
  if (!tables.has(shape)) {
    const file = join(TABLES, `${shape}.json`);
    tables.set(shape, existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
  }
  return tables.get(shape);
}

/** The extras sheet of a shaped material (context tiles, variants, spills), or null. */
export function extrasSheet(material, shape) {
  const key = shapeSheetName(material, shape);
  if (!extras.has(key)) {
    const file = join(STATIC, `indoor-wall-extras-${key}.json`);
    extras.set(key, existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
  }
  return extras.get(key);
}

/**
 * The shape a room's walls are drawn in, or null for the flat sheet. Rolled from the room's own stream
 * (`CONFIG.interiorMaterials.shapes`). A room that needs baked decor (lore pins, a house's trims) only takes a shape
 * that allows decals, and a house never takes one.
 */
export function rollWallShape(material, mapId, { house = null, needsDecor = false } = {}) {
  const cfg = CONFIG.interiorMaterials.shapes;
  const pool = material && !house ? cfg.byMaterial[material] : null;
  if (!pool) return null;
  const allowed = Object.fromEntries(Object.entries(pool).filter(([shape, w]) => w > 0
    && (shape === 'flat-90' || (shapeTable(shape) && extrasSheet(material, shape)))
    && (!needsDecor || cfg.decals.includes(shape))));
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt ^ cfg.seedSalt);
  const shape = weightedKey(allowed, Object.keys(allowed), roll());
  return !shape || shape === 'flat-90' ? null : shape;
}

/**
 * `piece|t0,...,t7` for the wall at (x, y): the piece's name (`+` if floor lies under it), then its 8 neighbours,
 * each the wall piece standing there (`+` if floor under it), `F` for bare floor, `V` for void. `pieceAt(i)` is a
 * cell's template piece name (null when it is not a wall piece).
 */
export function contextKey(baseLayer, pieceAt, width, height, x, y) {
  const wall = (cx, cy) => (cx < 0 || cy < 0 || cx >= width || cy >= height ? null : pieceAt(cy * width + cx));
  const mark = (cx, cy, name) => name + (baseLayer[cy * width + cx] !== 0 ? '+' : '');
  const tokens = NEIGHBOURS.map(([dx, dy]) => {
    const cx = x + dx;
    const cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) return 'V';
    const name = wall(cx, cy);
    if (name) return mark(cx, cy, name);
    return baseLayer[cy * width + cx] !== 0 ? 'F' : 'V';
  });
  return `${mark(x, y, wall(x, y))}|${tokens.join(',')}`;
}

/**
 * Whether these lore pins (`{ decor }`) need a shape that carries decor. Pure scenery (`shapes.optionalLore`: a warning
 * sign, an ore vein) is simply dropped on a shape that does not, but a clue keeps its room on a decal shape.
 */
export function needsShapeDecor(pins = []) {
  const optional = CONFIG.interiorMaterials.shapes.optionalLore;
  return pins.some((p) => !optional.includes(p.decor));
}

/** Whether the room's shape draws its decor/decals (`CONFIG.interiorMaterials.shapes.decals`). */
export function shapeAllowsDecor(shape) {
  return !shape || CONFIG.interiorMaterials.shapes.decals.includes(shape);
}

/**
 * The shaped room's spill layers: for each wall cell, the tile it paints on the bare floor south, west and east of
 * it. Run last of the floor passes (after ledges and furniture), so it can see what stands where: a spill only
 * lands on plain floor (floor under it, no wall, no furniture or ledge piece, no liquid).
 * `tile(i)` is the wall cell's `{ name, variant }` (null when not a shaped wall).
 */
export function placeWallSpill({ material, shape, width, height, baseLayer, structureLayer, objectLayer, tile }) {
  const table = shapeTable(shape);
  const sheet = extrasSheet(material, shape);
  if (!table || !sheet) return [];
  const layers = {};
  for (let i = 0; i < structureLayer.length; i++) {
    const t = structureLayer[i] !== 0 && tile(i);
    if (!t) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    for (const [d, [dx, dy]] of Object.entries(SPILL_DIRS)) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      const k = table.spill[`${t.name}:${t.variant}:${d}`];
      if (k === undefined || structureLayer[n] !== 0 || baseLayer[n] === 0 || isLiquidGid(baseLayer[n]) || objectLayer[n] !== 0) continue;
      (layers[d] ??= new Array(width * height).fill(0))[n] = sheet.firstgid + k;
    }
  }
  return Object.entries(layers).map(([d, data]) => ({ name: SPILL_LAYERS[d], data }));
}
