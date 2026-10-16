// The wall skin, last: v1's skinInteriorWalls and splitWallDecals (.dev/seed-map-generator/lib/interiors.mjs).
// Both painters (lib/rooms/paint-ring.ts, phase 4's `mass`) write template gids; this moves each onto the same
// piece of its rolled material sheet (content/art/world/indoor/interior-walls/indoor-rooms-<material>.json: the
// same piece in the same slot, gid = firstgid + row * 10 + col), then moves any baked decal onto `wall-decor`.
//
// The material is rolled per zone from its YAML `walls.sheets` weights, and a wall cell takes the material of
// the zone it faces (v1 houseWallMaterials: the cell below first, then above, west, east), so seams fall on cell
// edges. `walls.partitions` (cage, glass) is rolled once per map and replaces the material on interior partitions
// only. A sheet that is not drawn yet (a `sprite-placeholder` path) skins as the grayscale template, with a
// warning. No decor is rolled yet (phase 10), but the decal split is in place.
import fs from 'fs';
import type { Plan } from './plan.ts';
import type { RoomEntry, RoomMap } from './load.ts';
import type { SheetTile } from './paint-ring.ts';
import { assetFile } from '../paths.ts';
import { seeded } from '../random.ts';
import { wallsOf } from './plan.ts';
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
  tilesets: string[]; // every sheet the walls use
  materials: string[]; // the rolled sheet name per plan zone
  partitions: string | null;
  warnings: string[];
}

// Skins `template` (template gids per cell, from a painter) for `plan` of `map`. `role` marks the interior
// partitions (lib/rooms/paint-ring.ts ROLE_INTERIOR).
function skinWalls(plan: Plan, map: RoomMap, template: number[], role: Uint8Array): Skin {
  const base = templateSheet();
  const warnings: string[] = [];
  const fallback: WallSheet = { name: base.name, firstgid: base.firstgid, gid: base.gid, ext: null, span: base.gid.size };
  const resolve = (url: string | null, what: string): WallSheet => {
    const sheet = url ? wallSheet(url) : null;
    if (!sheet) warnings.push(`${map.id}: ${what} ${url ?? '(none)'} is not drawn yet; skinned as ${TEMPLATE_URL}`);
    return sheet ?? fallback;
  };
  const entryOf = (id: string): RoomEntry => map.zones.find((z) => z.id === id) ?? map.root;
  // Each zone's material, from its own stream.
  const zoneSheets = plan.zones.map((z) => resolve(pickWeighted(wallsOf(entryOf(z.id)).sheets, seeded(`${map.id}:walls:${z.id}`).next()), `${z.id} walls`));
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
  const structures = template.map((gid, i) => {
    if (!gid) return 0;
    const sheet = role[i] === ROLE_INTERIOR && partitions ? partitions : zoneSheets[facedZone(i)] ?? zoneSheets[0] ?? fallback;
    used.add(sheet);
    return sheet.firstgid + (gid - base.firstgid);
  });
  const decor = splitWallDecals(structures, [...used]);
  // A sheet's overflow sheet only when a cell uses it (baked decor, phase 10).
  const onExt = (s: WallSheet) => !!s.ext && structures.some((g) => g >= s.firstgid + s.span && [...s.gid.values()].includes(g));
  const tilesets = [...used].flatMap((s) => [s.name, ...(onExt(s) ? [s.ext!] : [])]);
  if (decor.some((g) => g)) tilesets.push(decalSheet().name);
  return {
    structures,
    decor,
    tilesets: [...new Set(tilesets)],
    materials: zoneSheets.map((s) => s.name),
    partitions: partitions?.name ?? null,
    warnings,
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

export { skinWalls, splitWallDecals, wallSheet };
export type { Skin, WallSheet };
