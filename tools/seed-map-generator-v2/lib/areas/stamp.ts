// Stamps an area's content (lib/config/area-content.ts) into its foundations (lib/areas/place.ts), in
// order: zones (paved ground) claim their tiles; buildings go next, biggest footprint first, each into the
// foundation holding the fewest so far, at the first spot in a seeded order where its sprite, `SPACING`
// tiles round it and the clearance in front of its door are free; then the paths; last the zones are paved
// and painted. Buildings go on `structures`; the door cell is left empty for the door interactable. Throws
// if a building has no room: grow the area's chunks.
import { hashAt } from '../random.ts';
import { pickObjects } from './buildings.ts';
import type { DoorFrames, SheetObject } from './buildings.ts';
import { addSheet, createCanvas, free, inside, mark, spaced } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { layPaths } from './paths.ts';
import type { Exit, Front, Terrain } from './paths.ts';
import { layoutZones, paintZones } from './zones.ts';
import { FEATURES } from '../config/features.ts';
import type { AreaContent, BuildingSpec } from '../config/area-content.ts';
import type { Layer, Rect } from '../types.ts';

const SPACING = 2; // free tiles kept round every building
const CLEAR = 2; // free tiles kept in front of a door

export interface StampedDoor {
  x: number; // map-local door cell
  y: number;
  enter: string; // room id it leads to
  frames: DoorFrames;
}

export interface Stamped {
  doors: StampedDoor[];
  stats: Record<string, number>;
}

export interface Placed {
  index: number; // its place in the area's `buildings`
  spec: BuildingSpec;
  object: SheetObject;
  x: number;
  y: number;
  foundation: Rect;
}

const footprintArea = (o: SheetObject): number => o.footprint.width * o.footprint.height;

// The rect the sprite needs: itself, plus the clearance in front of its door.
const reach = (o: SheetObject, x: number, y: number): Rect => ({ x, y, width: o.w, height: o.door ? Math.max(o.h, o.door.y + 1 + CLEAR) : o.h });

// Finds each building a spot; returns them in placement order. Marks their tiles taken.
function placeBuildings(c: Canvas, specs: BuildingSpec[]): Placed[] {
  const chosen = specs.map((spec, i) => {
    const options = pickObjects(spec.sheet, spec.pick);
    return { spec, object: options[Math.floor(hashAt(`${c.area.id}:variant`, i, 0) * options.length)] };
  });
  const order = chosen.map((_, i) => i).sort((a, b) => footprintArea(chosen[b].object) - footprintArea(chosen[a].object) || a - b);
  const load = c.foundations.map(() => 0);
  const placed: Placed[] = [];
  for (const i of order) {
    const { spec, object } = chosen[i];
    const salt = `${c.area.id}:place:${i}`;
    const byLoad = c.foundations.map((_, k) => k).sort((a, b) => load[a] - load[b] || a - b);
    let spot: { k: number; x: number; y: number } | null = null;
    for (const k of byLoad) {
      const f = c.foundations[k];
      const candidates: { x: number; y: number; roll: number }[] = [];
      for (let y = f.y; y + reach(object, 0, 0).height <= f.y + f.height; y++) {
        for (let x = f.x; x + object.w <= f.x + f.width; x++) candidates.push({ x, y, roll: hashAt(salt, x, y) });
      }
      candidates.sort((a, b) => a.roll - b.roll);
      const hit = candidates.find((s) => {
        const r = reach(object, s.x, s.y);
        return inside(r, f) && free(c, r) && spaced(c, r, SPACING);
      });
      if (hit) {
        spot = { k, x: hit.x, y: hit.y };
        break;
      }
    }
    if (!spot) {
      const sizes = c.foundations.map((f) => `${f.width}x${f.height}`).join(', ');
      throw new Error(`stamp: ${c.area.id} has no room for ${object.name} (foundations ${sizes || 'none'}); grow its chunks in lib/config/area-content.ts`);
    }
    mark(c, reach(object, spot.x, spot.y));
    load[spot.k]++;
    placed.push({ index: i, spec, object, x: spot.x, y: spot.y, foundation: c.foundations[spot.k] });
  }
  return placed;
}

// Mutates `layers` (an area's slice, map-local) and `tilesets`; `reserved` is 1 per tile to keep clear.
function stampArea(
  area: Rect & { id: string },
  content: AreaContent | undefined,
  foundations: Rect[],
  layers: Layer[],
  tilesets: string[],
  reserved: number[],
  terrain: Terrain,
): Stamped {
  const c = createCanvas(area, foundations, layers, tilesets, reserved);
  const zones = layoutZones(c, FEATURES.zones ? content?.zones ?? [] : []);
  const placed = placeBuildings(c, content?.buildings ?? []);
  const doors: StampedDoor[] = [];
  for (const { spec, object, x, y } of placed) {
    for (const { dx, dy, gid } of object.cells) {
      if (object.door && dx === object.door.x && dy === object.door.y) continue;
      c.structures[(y + dy) * area.width + x + dx] = gid;
    }
    addSheet(c, object.sheet);
    if (object.door && object.entry === 'enter' && spec.enter) doors.push({ x: x + object.door.x, y: y + object.door.y, enter: spec.enter, frames: object.door.frames });
  }

  let laid = { tiles: 0, links: 0, missed: 0 };
  if (FEATURES.areaPaths && content?.paths) {
    // A doorstep: the tile CLEAR rows below the door; a building with no door (a shed) gets one below its middle.
    const fronts = placed.map((p): Front => {
      const door = p.object.door;
      if (!door) return { x: p.x + (p.object.w >> 1), y: p.y + p.object.h + 1, stub: [] };
      const x = p.x + door.x;
      const stub = Array.from({ length: CLEAR }, (_, k) => ({ x, y: p.y + door.y + 1 + k }));
      return { x, y: p.y + door.y + CLEAR, stub };
    });
    const exits: Exit[] = [...new Set(placed.map((p) => p.foundation))].map((f) => ({ x: f.x + (f.width >> 1), y: f.y + f.height - 2, dx: 0, dy: 1 }));
    laid = layPaths(c, content.paths, fronts, exits, terrain);
  }
  paintZones(c, zones);
  const stats = { buildings: placed.length, pathTiles: laid.tiles, pathLinks: laid.links, pathLinksMissed: laid.missed };
  return { doors, stats };
}

export { stampArea };
