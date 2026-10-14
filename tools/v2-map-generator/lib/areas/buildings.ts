// The objects of a static object sheet (static/<sheet>.json) as the area stamper needs them: every
// tile's absolute gid and its cell, the footprint's bounding box in tiles, and the door cell with its
// frame names. Building sheets are generated (.claude/tools/art/world/structures/buildings): read, never edited.
import fs from 'fs';
import path from 'path';

import { OBJECTS_DIR } from '../paths.ts';
import type { Rect } from '../types.ts';

const STATIC_DIR = path.join(OBJECTS_DIR, 'static');

export interface DoorFrames {
  closed: string;
  open: string;
  highlight: string;
}

export interface SheetObject {
  name: string;
  sheet: string;
  w: number;
  h: number;
  blocking: boolean; // a collider on any cell; props go on `objects`, else `ground-decor`
  entry?: string; // 'enter' (a door that opens) or 'facade' (door art only)
  footprint: Rect; // bounding box of its colliders, tiles from the object's top-left (the whole sprite if none)
  door?: { x: number; y: number; frames: DoorFrames };
  cells: { dx: number; dy: number; gid: number }[];
}

interface SheetTile {
  gid: number;
  position: { x: number; y: number };
  solid?: boolean | unknown[] | object;
}

interface PxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const isSolid = (solid: SheetTile['solid']): boolean => (Array.isArray(solid) ? solid.length > 0 : !!solid);

// The tiles the pixel rects cover, as one box.
function boundingBox(rects: PxRect[], tile: number, whole: Rect): Rect {
  if (!rects.length) return whole;
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.width));
  const y1 = Math.max(...rects.map((r) => r.y + r.height));
  const x = Math.floor(x0 / tile);
  const y = Math.floor(y0 / tile);
  return { x, y, width: Math.ceil(x1 / tile) - x, height: Math.ceil(y1 / tile) - y };
}

const sheets = new Map<string, Map<string, SheetObject>>();
function sheetObjects(sheet: string): Map<string, SheetObject> {
  const cached = sheets.get(sheet);
  if (cached) return cached;
  const json = JSON.parse(fs.readFileSync(path.join(STATIC_DIR, `${sheet}.json`), 'utf-8'));
  const out = new Map<string, SheetObject>();
  for (const [name, o] of Object.entries<any>(json.objects)) {
    const tiles: SheetTile[] = Object.values(o.tiles);
    out.set(name, {
      name,
      sheet,
      w: o.size.x,
      h: o.size.y,
      blocking: tiles.some((t) => isSolid(t.solid)),
      entry: o.entry,
      footprint: boundingBox(o.footprint ?? [], json.tileWidth, { x: 0, y: 0, width: o.size.x, height: o.size.y }),
      door: o.door ? { x: o.door.cell[0], y: o.door.cell[1], frames: o.door.frames } : undefined,
      cells: tiles.map((t) => ({ dx: t.position.x / json.tileWidth - o.position.x, dy: t.position.y / json.tileHeight - o.position.y, gid: t.gid })),
    });
  }
  sheets.set(sheet, out);
  return out;
}

// The sheet's objects a `pick` list names: exact names or `*` patterns. Throws if a pattern matches none.
function pickObjects(sheet: string, pick: string[]): SheetObject[] {
  const all = [...sheetObjects(sheet).values()];
  const found = new Set<SheetObject>();
  for (const pattern of pick) {
    const re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    const hits = all.filter((o) => re.test(o.name));
    if (!hits.length) throw new Error(`buildings: no object in ${sheet} matches '${pattern}'`);
    hits.forEach((o) => found.add(o));
  }
  return [...found];
}

function sheetObject(sheet: string, name: string): SheetObject {
  const o = sheetObjects(sheet).get(name);
  if (!o) throw new Error(`buildings: no object '${name}' in ${sheet}`);
  return o;
}

// The sheets' JSON: what a stamped area depends on.
const sheetFiles = (names: string[]): string[] => [...new Set(names)].map((s) => path.join(STATIC_DIR, `${s}.json`));

export { pickObjects, sheetObject, sheetFiles };
