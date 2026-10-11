// The working surface the area stampers share (lib/areas/stamp.ts): an area's map-local layers, what is
// already taken (buildings, door clearances), the zones (paved ground) and the road tiles to keep clear.
import { ROADS } from '../config/roads.ts';
import { LIQUIDS } from '../config/biomes/index.ts';
import { groundMaterialOf } from '../tiles.ts';
import type { SheetObject } from './buildings.ts';
import type { Layer, Rect } from '../types.ts';

export interface Canvas {
  area: Rect & { id: string };
  foundations: Rect[];
  tilesets: string[];
  reserved: number[]; // 1 per tile to keep clear (roads, lib/roads/reserve.ts)
  road: Uint8Array; // 1 per tile a road is painted on, as the world was when the area was cut from it
  water: Uint8Array; // 1 per tile of open water
  taken: Uint8Array; // 1 per tile a building stands on, or keeps clear for a door
  zone: Uint8Array; // per tile, 1 + the index of the zone it is in, else 0
  base: number[];
  under: number[];
  over: number[];
  decor: number[];
  objects: number[];
  structures: number[];
}

function createCanvas(area: Rect & { id: string }, foundations: Rect[], layers: Layer[], tilesets: string[], reserved: number[]): Canvas {
  const layer = (name: string) => layers.find((l) => l.name === name)!.data;
  const materials = new Set(ROADS.tiers.flatMap((t) => [...t.materials, ...(t.bridge ? [t.bridge] : [])]));
  const road = new Uint8Array(area.width * area.height);
  const water = new Uint8Array(area.width * area.height);
  for (const name of ['ground-base', 'ground-underlay', 'ground-overlay']) {
    layer(name).forEach((gid, i) => {
      const material = gid ? groundMaterialOf(gid) ?? '' : '';
      road[i] ||= materials.has(material) ? 1 : 0;
      water[i] ||= LIQUIDS.includes(material) ? 1 : 0;
    });
  }
  return {
    area,
    foundations,
    tilesets,
    reserved,
    road,
    water,
    taken: new Uint8Array(area.width * area.height),
    zone: new Uint8Array(area.width * area.height),
    base: layer('ground-base'),
    under: layer('ground-underlay'),
    over: layer('ground-overlay'),
    decor: layer('ground-decor'),
    objects: layer('objects'),
    structures: layer('structures'),
  };
}

const inside = (r: Rect, f: Rect): boolean => r.x >= f.x && r.y >= f.y && r.x + r.width <= f.x + f.width && r.y + r.height <= f.y + f.height;

// True if `fn` holds for the index of every tile of `r`.
function each(c: Canvas, r: Rect, fn: (i: number) => boolean): boolean {
  for (let y = r.y; y < r.y + r.height; y++) {
    for (let x = r.x; x < r.x + r.width; x++) if (!fn(y * c.area.width + x)) return false;
  }
  return true;
}

// True if `r` is bare: nothing stands on it, no road runs over it, and it is not paved, unless in `zone`
// (a zone's 1-based number) — an aircraft stands on its apron.
function free(c: Canvas, r: Rect, zone = 0): boolean {
  return each(c, r, (i) => !c.taken[i] && !c.reserved[i] && !c.structures[i] && !c.objects[i] && !c.decor[i] && (!c.zone[i] || c.zone[i] === zone));
}

// True if `r` holds nothing a decal would sit under or on: no building, no road tile; and
// it lies in no zone but `zone`. Unlike `free`, the keep-clear band beside a road does not count.
function bare(c: Canvas, r: Rect, zone: number): boolean {
  return each(c, r, (i) => !c.taken[i] && !c.road[i] && !c.structures[i] && !c.objects[i] && !c.decor[i] && (!c.zone[i] || c.zone[i] === zone));
}

// True if no building stands within `gap` tiles of `r`.
function spaced(c: Canvas, r: Rect, gap: number): boolean {
  const x = Math.max(0, r.x - gap);
  const y = Math.max(0, r.y - gap);
  return each(c, { x, y, width: Math.min(c.area.width, r.x + r.width + gap) - x, height: Math.min(c.area.height, r.y + r.height + gap) - y }, (i) => !c.taken[i]);
}

function mark(c: Canvas, r: Rect): void {
  each(c, r, (i) => {
    c.taken[i] = 1;
    return true;
  });
}

function addSheet(c: Canvas, sheet: string): void {
  if (!c.tilesets.includes(sheet)) c.tilesets.push(sheet);
}

// Stamps an object's cells at (x, y): blocking ones on `structures` (as buildings do; `objects` inside a
// foundation reads as a stray world prop to verify-maps), walk-through ones on `ground-decor`.
function put(c: Canvas, o: SheetObject, x: number, y: number): void {
  const layer = o.blocking ? c.structures : c.decor;
  for (const { dx, dy, gid } of o.cells) layer[(y + dy) * c.area.width + x + dx] = gid;
  addSheet(c, o.sheet);
}

export { createCanvas, inside, each, free, bare, spaced, mark, addSheet, put };
