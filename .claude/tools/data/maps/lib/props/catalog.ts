// The prop objects, read from the object sheets' JSON (the `<name>.json` sheets every biome lists in
// content/data/biomes/*.yaml, plus the placeholder sheet): every tile's absolute gid and its cell inside the
// object, and whether the object blocks (a collider on any cell) or is walk-through ground cover. Read once;
// never edited.
//
// Pending art: a biome may list a sheet that is not drawn yet, or name an object nothing in its sheets
// matches (content/content.test.ts reports both). Such objects paint as the placeholder tree, reported once
// per run, so the world still builds and the stand-ins are visible in the game.
import fs from 'fs';
import path from 'path';

import { objectSheetFile } from '../paths.ts';
import { PROPS } from '../config/props.ts';
import { BIOMES } from '../config/biomes/index.ts';

export interface PropObject {
  name: string;
  sheet: string;
  w: number;
  h: number;
  blocking: boolean; // goes on `objects`; else walk-through, on `ground-decor`
  cells: { dx: number; dy: number; gid: number }[];
  foot: { dx: number; dy: number }[]; // the cells with a collider; the rest is crown, walked under
}

interface SheetTile {
  gid: number;
  position: { x: number; y: number };
  solid?: boolean | unknown[] | object;
}

const isSolid = (solid: SheetTile['solid']): boolean => (Array.isArray(solid) ? solid.length > 0 : !!solid);

const pending = new Set<string>();
function warnOnce(key: string, message: string): void {
  if (pending.has(key)) return;
  pending.add(key);
  console.warn(`pending art: ${message}`);
}

// The sheet files the biomes draw from: every `.json` any biome lists, by sheet name, that exists. A listed
// sheet with no file is pending art.
let files: Map<string, string> | null = null;
function sheetFiles(): Map<string, string> {
  if (files) return files;
  files = new Map();
  const wanted = new Map<string, string>([[PROPS.placeholder.sheet, 'the engine']]);
  for (const biome of BIOMES) for (const url of biome.sheets) wanted.set(path.basename(url, '.json'), biome.id);
  for (const [name, by] of wanted) {
    try {
      files.set(name, objectSheetFile(name));
    } catch {
      warnOnce(`sheet:${name}`, `object sheet '${name}' (listed by ${by}) is not drawn yet; its objects paint as ${PROPS.placeholder.object}`);
    }
  }
  return files;
}

let objects: Map<string, PropObject> | null = null;
function catalog(): Map<string, PropObject> {
  if (objects) return objects;
  objects = new Map();
  for (const [sheet, file] of sheetFiles()) {
    const json = JSON.parse(fs.readFileSync(file, 'utf-8'));
    for (const [name, o] of Object.entries<any>(json.objects)) {
      if (objects.has(name)) throw new Error(`props: object '${name}' is in two sheets`);
      const tiles: SheetTile[] = Object.values(o.tiles);
      const cell = (t: SheetTile) => ({ dx: t.position.x / json.tileWidth - o.position.x, dy: t.position.y / json.tileHeight - o.position.y });
      objects.set(name, {
        name,
        sheet,
        w: o.size.x,
        h: o.size.y,
        blocking: tiles.some((t) => isSolid(t.solid)),
        cells: tiles.map((t) => ({ ...cell(t), gid: t.gid })),
        foot: tiles.filter((t) => isSolid(t.solid)).map(cell),
      });
    }
  }
  if (!objects.has(PROPS.placeholder.object)) throw new Error(`props: no '${PROPS.placeholder.object}' in sheet ${PROPS.placeholder.sheet}`);
  return objects;
}

// The objects a biome table key names: an exact name, or a `*` pattern. The placeholder tree if none match.
function matching(pattern: string): PropObject[] {
  const re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  const found = [...catalog().values()].filter((o) => re.test(o.name));
  if (found.length) return found;
  warnOnce(`object:${pattern}`, `no object matches '${pattern}' in any listed sheet; painting ${PROPS.placeholder.object}`);
  return [catalog().get(PROPS.placeholder.object)!];
}

// The sheets' JSON: what the props step's output depends on.
function propFiles(): string[] {
  return [...sheetFiles().values()];
}

export { catalog, matching, propFiles };
