// The wall skin, last: v1's skinInteriorWalls and splitWallDecals (.dev/seed-map-generator/lib/interiors.mjs).
// Both painters (lib/rooms/paint-ring.ts, lib/rooms/paint-mass.ts) write template gids; this moves each onto the same
// piece of its rolled material sheet (content/art/world/indoor/interior-walls/indoor-rooms-<material>.json: the
// same piece in the same slot, gid = firstgid + row * 10 + col), then moves any baked decal onto `wall-decor`.
//
// The material is rolled per zone from its YAML `walls.sheets` weights, and a wall cell takes the material of
// the zone it faces (v1 houseWallMaterials: the cell below first, then above, west, east), so seams fall on cell
// edges. `walls.partitions` (cage, glass) is rolled once per map and replaces the material on interior partitions
// only. A sheet that is not drawn yet (a `sprite-placeholder` path) skins as the grayscale template, with a
// warning. No decor is rolled yet (phase 10), but the decal split is in place.
//
// Wall shapes (v1 lib/wall-shapes.mjs, on mass plans; ring plans only with WALL_SHAPES.ring): each zone's walls may
// be drawn in a shaped re-draw of its material (`indoor-rooms-<material>--<shape>`, the same layout), rolled from
// the zone's YAML `walls.shapes` weights (a flat sheet's own path is the flat choice; `{}` = flat only). A wall
// cell whose surroundings (`contextKey`) are in the art tool's `shape-tables/<shape>.json` `ctx` takes that context
// tile from `indoor-wall-extras-<material>--<shape>`; a plain run cell may take one of its interchangeable
// `variants`; then each shaped cell paints its `spill` tiles on the bare floor south, west and east of it (the
// `wall-spill`, `wall-spill-w`, `wall-spill-e` layers). A shape whose sheet, table or extras sheet is missing, or
// a context tile the extras sheet lacks, falls back to the flat piece with a warning.
import fs from 'fs';
import path from 'path';
import type { Plan } from './plan.ts';
import type { RoomEntry, RoomMap } from './load.ts';
import type { SheetTile } from './paint-ring.ts';
import { SHAPE_TABLES, assetFile } from '../paths.ts';
import { hashAt, seeded } from '../random.ts';
import { WALL_SHAPES } from '../config/rooms.ts';
import { LIQUID, wallsOf } from './plan.ts';
import { ROLE_INTERIOR, TEMPLATE_URL, templateSheet } from './paint-ring.ts';

const WALL_DECALS_URL = '/art/world/indoor/interior-wall-decals/wall-decals.json';

interface WallSheet {
  name: string;
  firstgid: number;
  gid: Map<string, number>; // piece name → gid, its `-ext` overflow sheet's included
  ext: string | null; // the overflow sheet's name
  span: number; // tiles on the sheet itself; a gid past firstgid + span is on the overflow sheet
}

type SheetJson = { name: string; firstgid: number; objects: Record<string, { tiles: Record<string, SheetTile & { base?: string }> }> };
const tilesOf = (json: SheetJson) => Object.values(Object.values(json.objects)[0].tiles);

// A sheet's JSON by served path, or null when it is missing or not an object sheet (a placeholder).
function readSheetJson(url: string): SheetJson | null {
  const file = assetFile(url);
  if (!fs.existsSync(file)) return null;
  const json = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<SheetJson>;
  return json.objects && json.firstgid ? (json as SheetJson) : null;
}

const sheets = new Map<string, WallSheet | null>();
// A wall material sheet by served path, read once; null when it is not drawn yet.
function wallSheet(url: string): WallSheet | null {
  if (!sheets.has(url)) {
    const json = readSheetJson(url);
    let sheet: WallSheet | null = null;
    if (json) {
      const ext = readSheetJson(url.replace(/\.json$/, '-ext.json'));
      const tiles = tilesOf(json);
      sheet = { name: json.name, firstgid: json.firstgid, gid: new Map([...tiles, ...(ext ? tilesOf(ext) : [])].map((t) => [t.name, t.gid])), ext: ext?.name ?? null, span: tiles.length };
    }
    sheets.set(url, sheet);
  }
  return sheets.get(url)!;
}

// A key of `weights` by `roll` in [0,1), or null when there are none.
function pickWeighted(weights: Record<string, number>, roll: number): string | null {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let left = roll * total;
  for (const [key, w] of entries) if ((left -= w) < 0) return key;
  return entries.length ? entries[entries.length - 1][0] : null;
}

interface Skin {
  structures: number[]; // material gids
  decor: number[]; // the `wall-decor` layer
  spill: { s: number[]; w: number[]; e: number[] }; // the `wall-spill`, `wall-spill-w`, `wall-spill-e` layers
  tilesets: string[]; // every sheet the walls use
  materials: string[]; // the rolled sheet name per plan zone
  shapes: (string | null)[]; // the rolled shape per plan zone (null = flat)
  partitions: string | null;
  warnings: string[];
}

// A shape-table (`shape-tables/<shape>.json`): context tiles by context key, run variants, spill tiles.
interface ShapeTable {
  ctx: Record<string, number>;
  variants: Record<string, number[]>;
  spill: Record<string, number>;
}
const tables = new Map<string, ShapeTable | null>();
function shapeTable(shape: string): ShapeTable | null {
  if (!tables.has(shape)) {
    const file = path.join(SHAPE_TABLES, `${shape}.json`);
    tables.set(shape, fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as ShapeTable) : null);
  }
  return tables.get(shape)!;
}

// An extras sheet (context tiles, variants, spills): its name, firstgid and tile count; null when missing.
const extrasSheets = new Map<string, { name: string; firstgid: number; count: number } | null>();
function extrasSheet(url: string) {
  if (!extrasSheets.has(url)) {
    const json = readSheetJson(url);
    extrasSheets.set(url, json ? { name: json.name, firstgid: json.firstgid, count: tilesOf(json).length } : null);
  }
  return extrasSheets.get(url)!;
}

// A wall sheet path's material and shape (`…/indoor-rooms-sewer-brick--rough-damaged.json` → sewer-brick,
// rough-damaged; a flat sheet's shape is null).
function sheetParts(url: string): { material: string; shape: string | null } | null {
  const m = /indoor-rooms-(.+?)(?:--(.+))?\.json$/.exec(url);
  return m ? { material: m[1], shape: m[2] ?? null } : null;
}

const NEIGHBOURS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const SPILL_DIRS = { s: [0, 1], w: [-1, 0], e: [1, 0] } as const;

// v1 contextKey: `piece|t0,...,t7` for the wall at (x, y): its template piece name (`+` if floor lies under it),
// then its 8 neighbours, each the wall piece standing there (`+` if floor under it), `F` bare floor, `V` void.
// Must stay in step with `context_key` in .claude/tools/art/world/structures/interior-walls/shapes/contexts.py.
function contextKey(ground: Uint8Array, names: (string | null)[], width: number, height: number, x: number, y: number): string {
  const mark = (cx: number, cy: number, name: string | null) => `${name}${ground[cy * width + cx] ? '+' : ''}`;
  const tokens = NEIGHBOURS.map(([dx, dy]) => {
    const cx = x + dx;
    const cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) return 'V';
    const name = names[cy * width + cx];
    if (name) return mark(cx, cy, name);
    return ground[cy * width + cx] ? 'F' : 'V';
  });
  return `${mark(x, y, names[y * width + x])}|${tokens.join(',')}`;
}

// One zone's rolled shape: the shaped sheet, its table and extras sheet.
interface Shaped {
  shape: string;
  sheet: WallSheet;
  table: ShapeTable;
  extras: { name: string; firstgid: number; count: number };
}

// The shape `entry`'s walls take on `materialUrl` (its zone's rolled sheet), from `seeded(${mapId}:shape:${key})`:
// a `walls.shapes` entry of the same material, by weight. Null for flat, or (with a warning) when the shape's
// sheet, table or extras sheet is missing.
function rollShape(entry: RoomEntry, materialUrl: string, mapId: string, key: string, warnings: string[]): Shaped | null {
  const walls = wallsOf(entry);
  const own = sheetParts(materialUrl);
  if (!own || own.shape) return null;
  const pool = Object.fromEntries(Object.entries(walls.shapes ?? {}).filter(([url]) => sheetParts(url)?.material === own.material));
  const url = pickWeighted(pool, seeded(`${mapId}:shape:${key}`).next());
  const shape = url ? sheetParts(url)!.shape : null;
  if (!url || !shape) return null;
  const extrasUrl = (walls.extras ?? []).find((u) => u.endsWith(`indoor-wall-extras-${own.material}--${shape}.json`)) ?? url.replace(/indoor-rooms-([^/]+)\.json$/, 'indoor-wall-extras-$1.json');
  const sheet = wallSheet(url);
  const table = shapeTable(shape);
  const extras = extrasSheet(extrasUrl);
  if (!sheet || !table || !extras) {
    warnings.push(`${mapId}: ${key} walls shape ${shape} has no ${!sheet ? `sheet ${url}` : !table ? `table ${shape}.json` : `extras sheet ${extrasUrl}`}; drawn flat`);
    return null;
  }
  return { shape, sheet, table, extras };
}

// The shape a mass plan's generated zones roll for `map` (they skin with the root's roll, `rollKey`): the same
// streams skinWalls reads, so a builder can shape its mask for the walls it will get (the mine's bevel). Null
// for flat. Reads the streams only; nothing else moves.
function massShapeOf(map: RoomMap): string | null {
  const id = map.root.id;
  const url = pickWeighted(wallsOf(map.root).sheets, seeded(`${map.id}:walls:${id}`).next());
  const own = url ? sheetParts(url) : null;
  if (!own || own.shape) return own?.shape ?? null;
  const pool = Object.fromEntries(Object.entries(wallsOf(map.root).shapes ?? {}).filter(([u]) => sheetParts(u)?.material === own.material));
  const shaped = pickWeighted(pool, seeded(`${map.id}:shape:${id}`).next());
  return shaped ? sheetParts(shaped)!.shape : null;
}

// Skins `template` (template gids per cell, from a painter) for `plan` of `map`. `role` marks the interior
// partitions (lib/rooms/paint-ring.ts ROLE_INTERIOR); `ground` the cells with floor under them (lib/rooms/
// paint-mass.ts groundMask), which the shapes' context keys and spills read.
// `stamps` are pieces drawn as they are from the cell's zone material sheet (its `-ext` overflow included): a
// hallway's opening in its wall gap (lib/rooms/links.ts). A sheet without the piece (the template, a placeholder)
// leaves the gap bare, with a warning.
function skinWalls(plan: Plan, map: RoomMap, template: number[], role: Uint8Array, ground: Uint8Array = new Uint8Array(template.length), stamps: { x: number; y: number; piece: string }[] = []): Skin {
  const base = templateSheet();
  const warnings: string[] = [];
  const fallback: WallSheet = { name: base.name, firstgid: base.firstgid, gid: base.gid, ext: null, span: base.gid.size };
  const resolve = (url: string | null, what: string): WallSheet => {
    const sheet = url ? wallSheet(url) : null;
    if (!sheet) warnings.push(`${map.id}: ${what} ${url ?? '(none)'} is not drawn yet; skinned as ${TEMPLATE_URL}`);
    return sheet ?? fallback;
  };
  const entryOf = (id: string): RoomEntry => map.zones.find((z) => z.id === id) ?? map.root;
  // Each zone's material, from its own stream. On a mass plan a generated zone (a tunnel, a chamber: no YAML room
  // of its own) takes the root's roll, so the whole network is one material, as v1's was.
  const rollKey = (id: string) => (plan.walls === 'mass' && !map.zones.some((z) => z.id === id) ? map.root.id : id);
  const zoneUrls = plan.zones.map((z) => pickWeighted(wallsOf(entryOf(z.id)).sheets, seeded(`${map.id}:walls:${rollKey(z.id)}`).next()));
  const zoneSheets = plan.zones.map((z, k) => resolve(zoneUrls[k], `${rollKey(z.id)} walls`));
  // Each zone's shape, rolled for its material (a building's walls never take one).
  const shapeKeys = plan.zones.map((z) => rollKey(z.id));
  const shapeOk = !plan.footprint && (plan.walls === 'mass' || WALL_SHAPES.ring);
  const rolled = new Map<string, Shaped | null>();
  const zoneShapes = plan.zones.map((z, k) => {
    const url = zoneUrls[k];
    if (!shapeOk || !url || !wallSheet(url)) return null;
    const key = `${shapeKeys[k]}:${url}`;
    if (!rolled.has(key)) rolled.set(key, rollShape(entryOf(z.id), url, map.id, shapeKeys[k], warnings));
    return rolled.get(key)!;
  });
  // The partitions sheet: the first `partitions` entry whose chance hits, rolled once per map.
  const partRoll = seeded(`${map.id}:partitions`);
  const partUrl = Object.entries(wallsOf(map.root).partitions ?? {}).find(([, chance]) => partRoll.next() < chance)?.[0] ?? null;
  const partitions = partUrl ? resolve(partUrl, 'partitions') : null;

  const { w, h } = plan;
  const facedZone = (i: number): number => {
    const x = i % w;
    const y = Math.floor(i / w);
    for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const z = plan.zone[ny * w + nx];
      if (z >= 0) return z;
    }
    return 0;
  };
  const used = new Set<WallSheet>();
  const usedExtras = new Set<string>();
  // Template piece names, for the shapes' context keys (void and floor pieces are not walls).
  const nameOf = new Map([...base.gid].map(([name, gid]) => [gid, name]));
  const names = template.map((gid) => {
    const name = gid ? (nameOf.get(gid) ?? null) : null;
    return name && name !== 'void_fill' && !name.startsWith('floor_') && !name.startsWith('unused_') ? name : null;
  });
  const shapedCells = new Map<number, { name: string; variant: number; shaped: Shaped }>();
  let missing = 0;
  const structures = template.map((gid, i) => {
    if (!gid) return 0;
    const z = facedZone(i);
    const sheet = role[i] === ROLE_INTERIOR && partitions ? partitions : zoneSheets[z] ?? zoneSheets[0] ?? fallback;
    const shaped = role[i] === ROLE_INTERIOR && partitions ? null : (zoneShapes[z] ?? null);
    const name = names[i];
    if (!shaped || !name) {
      // Void and floor pieces take no context tile, but are drawn from the shaped sheet when there is one.
      const on = shaped?.sheet ?? sheet;
      used.add(on);
      return on.firstgid + (gid - base.firstgid);
    }
    const x = i % w;
    const y = (i - x) / w;
    // A context tile where its surroundings change its edges; else the shaped piece, or one of its run variants.
    const ctx = shaped.table.ctx[contextKey(ground, names, w, h, x, y)];
    let variant = 0;
    let idx = ctx;
    const variants = ctx === undefined ? shaped.table.variants[name] : undefined;
    if (variants?.length && hashAt(`${map.id}:walls:variant`, x, y) < WALL_SHAPES.variantChance) {
      variant = 1 + Math.floor(hashAt(`${map.id}:walls:variant-pick`, x, y) * variants.length);
      idx = variants[variant - 1];
    }
    if (idx !== undefined && idx >= shaped.extras.count) {
      missing++;
      used.add(sheet);
      return sheet.firstgid + (gid - base.firstgid);
    }
    shapedCells.set(i, { name, variant, shaped });
    if (idx !== undefined) {
      usedExtras.add(shaped.extras.name);
      return shaped.extras.firstgid + idx;
    }
    used.add(shaped.sheet);
    return shaped.sheet.firstgid + (gid - base.firstgid);
  });
  if (missing) warnings.push(`${map.id}: ${missing} shaped wall cells have no tile on their extras sheet; drawn flat`);
  // Each shaped cell's spill on the bare floor beside it (floor under it, no wall, no liquid).
  const spill = { s: new Array<number>(w * h).fill(0), w: new Array<number>(w * h).fill(0), e: new Array<number>(w * h).fill(0) };
  for (const [i, t] of shapedCells) {
    const x = i % w;
    const y = (i - x) / w;
    for (const [d, [dx, dy]] of Object.entries(SPILL_DIRS) as [keyof typeof SPILL_DIRS, readonly [number, number]][]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      const k = t.shaped.table.spill[`${t.name}:${t.variant}:${d}`];
      if (k === undefined || k >= t.shaped.extras.count || structures[n] !== 0 || !ground[n] || plan.cell[n] === LIQUID) continue;
      spill[d][n] = t.shaped.extras.firstgid + k;
      usedExtras.add(t.shaped.extras.name);
    }
  }
  const decor = splitWallDecals(structures, [...used]);
  for (const stamp of stamps) {
    const i = stamp.y * w + stamp.x;
    const sheet = zoneSheets[facedZone(i)] ?? zoneSheets[0] ?? fallback;
    const gid = sheet.gid.get(stamp.piece);
    if (gid === undefined) {
      warnings.push(`${map.id}: ${sheet.name} has no ${stamp.piece}; the opening at (${stamp.x},${stamp.y}) is left bare`);
      continue;
    }
    structures[i] = gid;
    used.add(sheet);
  }
  // A sheet's overflow sheet only when a cell uses it (baked decor, phase 10).
  const onExt = (s: WallSheet) => !!s.ext && structures.some((g) => g >= s.firstgid + s.span && [...s.gid.values()].includes(g));
  const tilesets = [...used].flatMap((s) => [s.name, ...(onExt(s) ? [s.ext!] : [])]);
  tilesets.push(...usedExtras);
  if (decor.some((g) => g)) tilesets.push(decalSheet().name);
  return {
    structures,
    decor,
    spill,
    tilesets: [...new Set(tilesets)],
    materials: zoneSheets.map((s) => s.name),
    shapes: zoneShapes.map((s) => s?.shape ?? null),
    partitions: partitions?.name ?? null,
    warnings: [...new Set(warnings)],
  };
}

let decals: { name: string; byName: Map<string, { gid: number; base: string }> } | null = null;
// The wall-decals sheet: each decal's gid and the base piece it draws over, by its baked piece's name.
function decalSheet() {
  if (!decals) {
    const json = readSheetJson(WALL_DECALS_URL);
    decals = { name: json?.name ?? 'wall-decals', byName: new Map(json ? tilesOf(json).filter((t) => t.base).map((t) => [t.name, { gid: t.gid, base: t.base! }]) : []) };
  }
  return decals;
}

// v1 splitWallDecals: every baked decor piece in `structures` (a `wall_run_north_poster`) goes back to its base
// piece, its decal onto the returned `wall-decor` layer (drawn over the structures tile in the same cell).
function splitWallDecals(structures: number[], used: WallSheet[]): number[] {
  const { byName } = decalSheet();
  const split = new Map<number, { base: number; decal: number }>();
  for (const sheet of used) {
    for (const [name, gid] of sheet.gid) {
      const decal = byName.get(name);
      const baseGid = decal && sheet.gid.get(decal.base);
      if (decal && baseGid !== undefined) split.set(gid, { base: baseGid, decal: decal.gid });
    }
  }
  const decor = new Array<number>(structures.length).fill(0);
  structures.forEach((gid, i) => {
    const s = split.get(gid);
    if (!s) return;
    structures[i] = s.base;
    decor[i] = s.decal;
  });
  return decor;
}

export { contextKey, massShapeOf, skinWalls, splitWallDecals, wallSheet };
export type { Skin, WallSheet };
