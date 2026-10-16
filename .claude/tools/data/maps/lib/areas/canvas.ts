// The working surface the area stampers share (lib/areas/stamp.ts): an area's map-local layers, the
// terrain under them, and the masks every layer reads and writes, so a later layer never undoes an earlier
// one (MAP-V2 area generation design, "Reservation masks"):
//   solid    a cell nothing may stand on or walk through: building footprints, walls, fences, blocking props
//   sprite   a building's drawn cells (footprint + roof rows)
//   visual   sprite plus the row above it: no other building sprite, prop or fence enters it, so a tall roof
//            never covers the next building's front (roads, patches and decals may)
//   front    the apron in front of a door: never solid, roads want it
//   lane     a skeleton street, reserved before the buildings (lib/areas/skeleton.ts)
//   way      a painted area road or path
// Ground is planned into `ground` (tile -> material) and painted once, before anything is stamped, so the
// repaint never skips a tile a fence or prop already stands on.
import { ROADS } from '../config/roads.ts';
import { LIQUIDS } from '../config/biomes/index.ts';
import { groundMaterialOf } from '../tiles.ts';
import type { SheetObject } from './buildings.ts';
import type { Layer, Rect } from '../types.ts';

// The ground an area stands on, map-local per tile: its ledge level, 1 where a pond or void is, 1 where a stair is.
export interface Terrain {
  level: number[];
  floor: number[];
  stair: number[];
}

// A map interactable the area places (a crate, a barrel, a chain-link segment): `type` is a world/props or
// containers id.
export interface PlacedInteractable {
  type: string;
  x: number;
  y: number;
  soft?: boolean; // a cuttable chain-link segment: passable for a player with the tool
}

export interface Canvas {
  area: Rect & { id: string };
  foundations: Rect[];
  tilesets: string[];
  terrain: Terrain;
  reserved: number[]; // 1 per tile to keep clear (roads, lib/roads/reserve.ts)
  road: Uint8Array; // 1 per tile a world road is painted on, as the world was when the area was cut from it
  water: Uint8Array; // 1 per tile of open water
  taken: Uint8Array; // 1 per tile the zones (lib/areas/zones.ts) claim
  zone: Uint8Array; // per tile, 1 + the index of the zone it is in, else 0
  solid: Uint8Array;
  sprite: Uint8Array;
  visual: Uint8Array;
  front: Uint8Array;
  lane: Uint8Array;
  way: Uint8Array;
  ground: Map<number, string>; // planned ground, painted by lib/areas/ground.ts
  interactables: PlacedInteractable[];
  item: Uint8Array; // 1 where an interactable stands
  base: number[];
  under: number[];
  over: number[];
  decor: number[];
  objects: number[];
  structures: number[];
}

function createCanvas(area: Rect & { id: string }, foundations: Rect[], layers: Layer[], tilesets: string[], reserved: number[], terrain: Terrain): Canvas {
  const layer = (name: string) => layers.find((l) => l.name === name)!.data;
  const materials = new Set(ROADS.tiers.flatMap((t) => [...t.materials, ...(t.bridge ? [t.bridge] : [])]));
  const n = area.width * area.height;
  const road = new Uint8Array(n);
  const water = new Uint8Array(n);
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
    terrain,
    reserved,
    road,
    water,
    taken: new Uint8Array(n),
    zone: new Uint8Array(n),
    solid: new Uint8Array(n),
    sprite: new Uint8Array(n),
    visual: new Uint8Array(n),
    front: new Uint8Array(n),
    lane: new Uint8Array(n),
    way: new Uint8Array(n),
    ground: new Map(),
    interactables: [],
    item: new Uint8Array(n),
    base: layer('ground-base'),
    under: layer('ground-underlay'),
    over: layer('ground-overlay'),
    decor: layer('ground-decor'),
    objects: layer('objects'),
    structures: layer('structures'),
  };
}

// True if `fn` holds for the index of every tile of `r` (tiles off the map fail).
function each(c: Canvas, r: Rect, fn: (i: number) => boolean): boolean {
  if (r.x < 0 || r.y < 0 || r.x + r.width > c.area.width || r.y + r.height > c.area.height) return false;
  for (let y = r.y; y < r.y + r.height; y++) {
    for (let x = r.x; x < r.x + r.width; x++) if (!fn(y * c.area.width + x)) return false;
  }
  return true;
}

// Sets `mask` to `v` over `r`, clipped to the map.
function fill(c: Canvas, mask: Uint8Array, r: Rect, v = 1): void {
  for (let y = Math.max(0, r.y); y < Math.min(c.area.height, r.y + r.height); y++) {
    for (let x = Math.max(0, r.x); x < Math.min(c.area.width, r.x + r.width); x++) mask[y * c.area.width + x] = v;
  }
}

// True if `r` holds nothing a decal would sit under or on: no building, no road tile; and
// it lies in no zone but `zone`.
function bare(c: Canvas, r: Rect, zone: number): boolean {
  return each(c, r, (i) => !c.taken[i] && !c.road[i] && !c.structures[i] && !c.objects[i] && !c.decor[i] && (!c.zone[i] || c.zone[i] === zone));
}

function mark(c: Canvas, r: Rect): void {
  fill(c, c.taken, r);
}

function addInteractable(c: Canvas, it: PlacedInteractable): void {
  c.interactables.push(it);
  c.item[it.y * c.area.width + it.x] = 1;
}

function addSheet(c: Canvas, sheet: string): void {
  if (!c.tilesets.includes(sheet)) c.tilesets.push(sheet);
}

// Stamps an object's cells at (x, y): blocking objects on `structures` (as buildings do; `objects` inside a
// foundation reads as a stray world prop to verify-maps), walk-through ones on `ground-decor`. Cells whose
// art collides are marked solid.
function put(c: Canvas, o: SheetObject, x: number, y: number): void {
  const layer = o.blocking ? c.structures : c.decor;
  for (const { dx, dy, gid, blocks } of o.cells) {
    const i = (y + dy) * c.area.width + x + dx;
    layer[i] = gid;
    if (blocks) c.solid[i] = 1;
  }
  addSheet(c, o.sheet);
}

export { createCanvas, fill, bare, mark, addSheet, addInteractable, put };
