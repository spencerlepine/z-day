import type { AreaExit, Door, GameMap, Layer, Node, Point } from './types.ts';
import type { OverworldLink } from './rooms/links.ts';
import type { StampedDoor } from './areas/stamp.ts';
import { LINK_PLACE } from './config/rooms.ts';
import { BUILDING_SLOTS, CONTENT, DIFFICULTY_OF, ENTRY_OF } from './config/area-content.ts';
import { AMBIENT_MUSIC } from './config/music.ts';
import { stampArea } from './areas/stamp.ts';
import type { Terrain } from './areas/canvas.ts';
import type { Transition } from './transitions.ts';
import { spawnFor } from './spawn.ts';
import { mainRegion } from './reach.ts';

// The links into the indoor maps entered off the area (lib/rooms/links.ts overworldLinks), from data:
//   1. a door link (a door, a hallway, a bulkhead) takes the door of a placed building whose world/buildings
//      `enters` names its map (the building art's door becomes the room's entry);
//   2. the area's entrance map, if no building enters it, takes the landmark's door, else the first placed
//      building door no `enters` claims (as phase 1 placed it);
//   3. every other link (a hatch, an adit, a cave mouth, a manhole, a door no building enters) stands on open
//      ground near the middle of the building lots, LINK_PLACE.overworld.spacing tiles from every other one, with
//      its landing tile below it kept clear (a free-standing `door` is a log door).
// The other buildings' painted doors stay facades. (A door whose destination the game cannot load fades to black
// and never comes back; scripts/verify-maps.ts fails on one.)
const CENTER_DOOR = 'doors-indoor-log';
const doorSprites = (name: string) => ({ intact: `${name}-closed`, damaged: `${name}-open`, highlight: `${name}-highlight` });

// Step 7 — an area: its slice of the world grid (`layers`, with the grid's `tilesets`), then its content
// (buildings, paving, paths: lib/areas/stamp.ts) and doors. `flat` is 1 per tile on level land,
// `reserved` 1 per tile to keep clear of buildings (roads, lib/roads/reserve.ts), `terrain` the ledge level and
// stair per tile (the area's own paths walk over it), `transitions` its invisible exits to linked areas; all map-local, row by row.
// `links` are the links into the indoor maps entered off it (see above).
function buildArea(area: Node, layers: Layer[], tilesets: string[], flat: number[], reserved: number[], terrain: Terrain, transitions: Transition[], links: OverworldLink[]): GameMap {
  // The area's claimed clear markers, map-local: where its buildings are stamped.
  const foundations = (area.foundations ?? []).map((f) => ({ x: f.x - area.x, y: f.y - area.y, width: f.width, height: f.height }));
  const maps = [...tilesets];
  const plan = { content: CONTENT[area.id], entry: ENTRY_OF[area.id], slots: BUILDING_SLOTS[area.id] ?? [], difficulty: DIFFICULTY_OF[area.id] ?? 'moderate' };
  const { doors, interactables, zones, stats } = stampArea(area, plan, foundations, layers, maps, reserved, terrain);
  const id = (n: number) => `${area.id}_${String(n + 1).padStart(3, '0')}`;
  // The links on building doors. A door's `facing` is the wall it is set in: a player stepping back out lands
  // one step out from it (the game's arrivalTile).
  const onDoor = new Map<OverworldLink, StampedDoor>();
  const claimed = new Set<StampedDoor>();
  const claim = (link: OverworldLink, door: StampedDoor | undefined) => {
    if (!door) return;
    onDoor.set(link, door);
    claimed.add(door);
  };
  for (const link of links) if (link.door) claim(link, doors.find((d) => !claimed.has(d) && d.enters.includes(link.to)));
  for (const link of links) {
    if (!link.entrance || onDoor.has(link)) continue;
    const facades = doors.filter((d) => !claimed.has(d) && !d.enters.length);
    claim(link, facades.find((d) => d.landmark) ?? facades[0]);
  }
  const structures = layers.find((l) => l.name === 'structures')!.data;
  const doorInteractables: Door[] = [];
  for (const [link, door] of onDoor) {
    structures[door.y * area.width + door.x] = 0; // the door interactable draws it
    const sprites = { intact: door.frames.closed, damaged: door.frames.open, highlight: door.frames.highlight };
    doorInteractables.push({ id: '', type: link.type, x: door.x, y: door.y, destination: link.to, facing: door.facing, sprites });
  }
  const placed = interactables.map((it) => ({ id: '', type: it.type, x: it.x, y: it.y }));
  const exitInteractables = transitions.map((t): AreaExit => ({ id: '', type: 'area_exit', ...t }));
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
  // The links on open ground, then the spawn off them.
  const groundInteractables = placeOnGround(area, links.filter((l) => !onDoor.has(l)), open, target, [...doorInteractables, ...placed]);
  const spawn: Point = spawnFor(area, layers, open, target);
  const all = [...doorInteractables, ...groundInteractables, ...placed, ...exitInteractables].map((it, n) => ({ ...it, id: id(n) }));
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
    interactables: all,
    foundations,
    ...(zones ? { zones } : {}),
    stats,
  };
}

// Links with no building door: each on the open tile nearest `target` whose 3×3 block is open (the link and the
// landing tile below it stay clear), LINK_PLACE.overworld.spacing tiles (Chebyshev) from every other interactable.
// The chosen tiles leave `open` (no spawn on them). A link with nowhere to stand goes in the middle of the area.
function placeOnGround(area: Node, links: OverworldLink[], open: number[], target: Point, others: { x: number; y: number }[]): Door[] {
  const out: Door[] = [];
  const near = [...others];
  const { width: w, height: h } = area;
  const clear = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h || !open[(y + dy) * w + x + dx]) return false;
    return true;
  };
  const tiles: Point[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (clear(x, y)) tiles.push({ x, y });
  tiles.sort((a, b) => (a.x - target.x) ** 2 + (a.y - target.y) ** 2 - ((b.x - target.x) ** 2 + (b.y - target.y) ** 2) || a.y - b.y || a.x - b.x);
  for (const link of links) {
    const spacing = LINK_PLACE.overworld.spacing;
    const at = tiles.find((t) => clear(t.x, t.y) && near.every((o) => Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) >= spacing)) ?? { x: w >> 1, y: h >> 1 };
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at.y + dy >= 0 && at.y + dy < h && at.x + dx >= 0 && at.x + dx < w) open[(at.y + dy) * w + at.x + dx] = 0;
    near.push(at);
    out.push({
      id: '',
      type: link.type,
      ...at,
      destination: link.to,
      facing: 'south',
      arrival: { x: at.x, y: at.y + 1 },
      arrivalFacing: 'down',
      ...(link.type === 'door' ? { sprites: doorSprites(CENTER_DOOR) } : {}),
    });
  }
  return out;
}

export { buildArea };
