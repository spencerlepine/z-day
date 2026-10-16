import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { ART_DIR, GROUND_TILESETS as GROUND_TILESETS_FILE, OBJECT_SHEET_DIRS, servedFile } from '../../../../../content/servedPaths.ts';

// The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
const GAME_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
export const ASSETS_DIR = path.join(GAME_ROOT, 'src/assets');
/** The game's content: the YAML the world is built from (biomes, areas, maps). */
export const CONTENT_DATA = path.join(GAME_ROOT, 'content', 'data');
/** The game's English text (map names come from here). */
export const LOCALES = path.join(GAME_ROOT, 'content', 'locales', 'en.yaml');
/** The world art (tile sheets, object sheets, the ground registry): what the maps are drawn from. */
export const WORLD_ART = path.join(GAME_ROOT, ART_DIR, 'world');
/** The file a served asset URL (`/art/x.png`, `/maps/y.json`) reads from. */
export const assetFile = (url: string) => path.join(GAME_ROOT, servedFile(url));

export const MAPS_DIR = path.join(ASSETS_DIR, 'maps');
/** Where the generated overworld lives for the game: manifest.json plus one file per chunk (lib/chunks.ts). */
export const OVERWORLD_DIR = path.join(MAPS_DIR, 'overworld');
/** Each overworld area as a whole map. Tool-only (minimap, verify, preview): the game streams the chunks instead. */
export const AREAS_DIR = path.join(import.meta.dirname, '../output/areas');
export const GRAPH_FILE = 'world-graph.json';
export const MINIMAP_FILE = 'world-minimap.json';
export const MINIMAP_PNG = path.resolve(import.meta.dirname, '../preview/renders/world-minimap.png');
export const GROUND_TILESETS = path.join(GAME_ROOT, GROUND_TILESETS_FILE);

let sheetFiles: string[] | null = null;
/**
 * Every JSON under the object sheet folders (v1 tiles/objects, v2 world/), the folders' placeholders
 * left out. v2's world/ also holds other JSON (vfx, mounted guns), so callers that need object sheets
 * keep only those with `objects` + `firstgid`. Read once per run.
 */
export function objectSheetFiles(): string[] {
  return (sheetFiles ??= OBJECT_SHEET_DIRS.flatMap((dir) =>
    fs
      .readdirSync(path.join(GAME_ROOT, dir), { recursive: true, encoding: 'utf-8' })
      .filter((f) => f.endsWith('.json') && path.basename(f) !== 'sprite-placeholder.json')
      .map((f) => path.join(GAME_ROOT, dir, f)),
  ));
}

/** The JSON of the object sheet named `name` (`ledges` -> .../cliffs-ledges/ledges.json), wherever it lives. */
export function objectSheetFile(name: string): string {
  const file = objectSheetFiles().find((f) => path.basename(f) === `${name}.json`);
  if (!file) throw new Error(`no object sheet named ${name} in ${OBJECT_SHEET_DIRS.join(', ')}`);
  return file;
}
export const LEDGE_KEYS = path.join(GAME_ROOT, '.claude/tools/art/world/terrain/ledges/outdoor/ledges.keys.json');

/** Every generated map as written: the areas (AREAS_DIR) and the indoor rooms (MAPS_DIR). */
export function readMaps<T = Record<string, any>>(): T[] {
  const read = (dir: string) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json') && f !== GRAPH_FILE && f !== MINIMAP_FILE)
      .sort()
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) as T);
  return [...read(AREAS_DIR), ...read(MAPS_DIR)];
}
/** The wall-shape tables (context tiles, variants, spills) the art tool writes; read at build time (lib/rooms/skin.ts). */
export const SHAPE_TABLES = path.join(GAME_ROOT, '.claude/tools/art/world/structures/interior-walls/shape-tables');
