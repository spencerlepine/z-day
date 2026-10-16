import type { AreaExit, Door, GameMap, Layer, Node, Point } from './types.ts';
import { BUILDING_SLOTS, CONTENT, DIFFICULTY_OF, ENTRY_OF } from './config/area-content.ts';
import { AMBIENT_MUSIC } from './config/music.ts';
import { stampArea } from './areas/stamp.ts';
import type { Terrain } from './areas/canvas.ts';
import type { Transition } from './transitions.ts';
import { spawnFor } from './spawn.ts';
import { mainRegion } from './reach.ts';

// One door per area with a room enters `entrance`, its entrance map (lib/rooms/load.ts entranceOf): the landmark's
// door, else the first placed building's door, else (no building with a door) a log door in the middle of
// the area. An area with no room gets no door transition: its buildings' painted doors stay as they are.
// (A door whose destination the game cannot load fades to black and never comes back; scripts/verify-maps.ts
// fails on one.)
const CENTER_DOOR = 'doors-indoor-log';

// Step 7 — an area: its slice of the world grid (`layers`, with the grid's `tilesets`), then its content
// (buildings, paving, paths: lib/areas/stamp.ts) and doors. `flat` is 1 per tile on level land,
// `reserved` 1 per tile to keep clear of buildings (roads, lib/roads/reserve.ts), `terrain` the ledge level and
// stair per tile (the area's own paths walk over it), `transitions` its invisible exits to linked areas; all map-local, row by row.
// `entrance` is the indoor map its door enters, if it has one.
function buildArea(area: Node, layers: Layer[], tilesets: string[], flat: number[], reserved: number[], terrain: Terrain, transitions: Transition[], entrance: string | undefined): GameMap {
  // The area's claimed clear markers, map-local: where its buildings are stamped.
  const foundations = (area.foundations ?? []).map((f) => ({ x: f.x - area.x, y: f.y - area.y, width: f.width, height: f.height }));
  const maps = [...tilesets];
  const plan = { content: CONTENT[area.id], entry: ENTRY_OF[area.id], slots: BUILDING_SLOTS[area.id] ?? [], difficulty: DIFFICULTY_OF[area.id] ?? 'moderate' };
  const { doors, interactables, zones, stats } = stampArea(area, plan, foundations, layers, maps, reserved, terrain);
  const id = (n: number) => `${area.id}_${String(n + 1).padStart(3, '0')}`;
  // A door's `facing` is the wall it is set in: a player stepping back out lands one step out from it (the game's arrivalTile).
  const destination = entrance;
  const room = destination ? (doors.find((d) => d.landmark) ?? doors[0]) : undefined;
  const door = room
    ? { x: room.x, y: room.y, facing: room.facing, sprites: { intact: room.frames.closed, damaged: room.frames.open, highlight: room.frames.highlight } }
    : { x: area.width >> 1, y: area.height >> 1, facing: 'south' as const, sprites: { intact: `${CENTER_DOOR}-closed`, damaged: `${CENTER_DOOR}-open`, highlight: `${CENTER_DOOR}-highlight` } };
  if (room) layers.find((l) => l.name === 'structures')!.data[room.y * area.width + room.x] = 0; // the door interactable draws it
  const doorInteractables: Door[] = destination
    ? [{ id: id(0), type: 'door', x: door.x, y: door.y, destination, facing: door.facing, sprites: door.sprites }]
    : [];
  const placed = interactables.map((it, i) => ({ id: id(doorInteractables.length + i), type: it.type, x: it.x, y: it.y }));
  const exitInteractables = transitions.map((t, i): AreaExit => ({ id: id(doorInteractables.length + placed.length + i), type: 'area_exit', ...t }));
  // Where the player belongs: the largest piece of ground left once the exits are walls (walking into one
  // carries them off). Never spawn in an exit; always where the exits can be walked to.
  const exitTiles = new Set<number>();
  for (const t of transitions) for (let y = t.y; y < t.y + t.height; y++) for (let x = t.x; x < t.x + t.width; x++) exitTiles.add(y * area.width + x);
  for (const it of placed) exitTiles.add(it.y * area.width + it.x); // crates, barrels, fence segments stand there
  const main = mainRegion(area.width, area.height, layers, exitTiles);
  // Foundations are building lots: never spawn in one, built on or not.
  const lots = new Set<number>();
  for (const f of foundations) for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) lots.add(y * area.width + x);
  const open = flat.map((v, i) => (!main[i] || lots.has(i) ? 0 : v));
  // Spawn by the area's content: the middle of its building lots, else the middle of the area.
  const lotTiles = [...lots];
  const target: Point = lotTiles.length
    ? {
        x: Math.round(lotTiles.reduce((s, i) => s + (i % area.width), 0) / lotTiles.length),
        y: Math.round(lotTiles.reduce((s, i) => s + Math.floor(i / area.width), 0) / lotTiles.length),
      }
    : { x: area.width >> 1, y: area.height >> 1 };
  const spawn: Point = spawnFor(area, layers, open, target);
  return {
    id: area.id,
    globalPosistion: { x: area.x, y: area.y },
    name: area.name,
    width: area.width,
    height: area.height,
    tileSize: 16,
    difficulty: plan.difficulty,
    ambientMusic: AMBIENT_MUSIC,
    indoor: false,
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: maps,
    layers,
    interactables: [...doorInteractables, ...placed, ...exitInteractables],
    foundations,
    ...(zones ? { zones } : {}),
    stats,
  };
}

export { buildArea };
