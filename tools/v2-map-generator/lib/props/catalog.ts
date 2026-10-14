// The prop objects, read from the object sheets' JSON (static/<sheet>.json): every tile's absolute gid and
// its cell inside the object, and whether the object blocks (a collider on any cell) or is walk-through
// ground cover. Read once; never edited.
import fs from 'fs';
import path from 'path';

import { OBJECTS_DIR } from '../paths.ts';
import { PROPS } from '../config/props.ts';

const STATIC_DIR = path.join(OBJECTS_DIR, 'static');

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

let objects: Map<string, PropObject> | null = null;
function catalog(): Map<string, PropObject> {
  if (objects) return objects;
  objects = new Map();
  for (const sheet of PROPS.sheets) {
    const json = JSON.parse(fs.readFileSync(path.join(STATIC_DIR, `${sheet}.json`), 'utf-8'));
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
  return objects;
}

// The objects a biome table key names: an exact name, or a `*` pattern. Throws if none match.
function matching(pattern: string): PropObject[] {
  const re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  const found = [...catalog().values()].filter((o) => re.test(o.name));
  if (!found.length) throw new Error(`props: no object matches '${pattern}'`);
  return found;
}

// The sheets' JSON: what the props step's output depends on.
function propFiles(): string[] {
  return PROPS.sheets.map((s) => path.join(STATIC_DIR, `${s}.json`));
}

export { catalog, matching, propFiles };
