import type { AreaExit, Door, GameMap, Layer, Node, Point } from './types.ts';
import { CONTENT } from './config/area-content.ts';
import { AMBIENT_MUSIC } from './config/music.ts';
import { stampArea } from './areas/stamp.ts';
import type { Terrain } from './areas/paths.ts';
import type { Transition } from './transitions.ts';
import { spawnFor } from './spawn.ts';
import { mainRegion } from './reach.ts';

// Step 7 — an area: its slice of the world grid (`layers`, with the grid's `tilesets`), then its content
// (buildings, paving, paths: lib/areas/stamp.ts) and doors. `flat` is 1 per tile on level land,
// `reserved` 1 per tile to keep clear of buildings (roads, lib/roads/reserve.ts), `terrain` the ledge level and
// stair per tile (the area's own paths walk over it), `transitions` its invisible exits to linked areas; all map-local, row by row.
function buildArea(area: Node, layers: Layer[], tilesets: string[], flat: number[], reserved: number[], terrain: Terrain, transitions: Transition[]): GameMap {
  // The area's claimed clear markers, map-local: where its buildings are stamped.
  const foundations = (area.foundations ?? []).map((f) => ({ x: f.x - area.x, y: f.y - area.y, width: f.width, height: f.height }));
  const maps = [...tilesets];
  const { doors, stats } = stampArea(area, CONTENT[area.id], foundations, layers, maps, reserved, terrain);
  const id = (n: number) => `${area.id}_${String(n + 1).padStart(3, '0')}`;
  // A door's arrival is the tile in front of it, where a player stepping back out lands.
  const doorInteractables = doors.map((d, i): Door => ({
    id: id(i),
    type: 'door',
    x: d.x,
    y: d.y,
    destination: d.enter,
    arrival: { x: d.x, y: d.y + 2 },
    arrivalFacing: 'down',
    sprites: { intact: d.frames.closed, damaged: d.frames.open, highlight: d.frames.highlight },
  }));
  const exitInteractables = transitions.map((t, i): AreaExit => ({ id: id(doors.length + i), type: 'area_exit', ...t }));
  // Where the player belongs: the largest piece of ground left once the exits are walls (walking into one
  // carries them off). Never spawn in an exit; always where the exits can be walked to.
  const exitTiles = new Set<number>();
  for (const t of transitions) for (let y = t.y; y < t.y + t.height; y++) for (let x = t.x; x < t.x + t.width; x++) exitTiles.add(y * area.width + x);
  const main = mainRegion(area.width, area.height, layers, exitTiles);
  // Foundations are building lots: never spawn in one, built on or not.
  const lots = new Set<number>();
  for (const f of foundations) for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) lots.add(y * area.width + x);
  const open = flat.map((v, i) => (!main[i] || lots.has(i) ? 0 : v));
  const spawn: Point = spawnFor(area, layers, open);
  return {
    id: area.id,
    globalPosistion: { x: area.x, y: area.y },
    name: area.name,
    width: area.width,
    height: area.height,
    tileSize: 16,
    difficulty: 'moderate',
    ambientMusic: AMBIENT_MUSIC,
    indoor: false,
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: maps,
    layers,
    interactables: [...doorInteractables, ...exitInteractables],
    foundations,
    stats,
  };
}

export { buildArea };
