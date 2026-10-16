// The indoor rooms, from content/data/world/rooms/*.yaml (schema: _common.yaml): grouped into maps, rolled for
// this world, each map given its storey and its links. Phase 1 of the indoor v2 plan (.dev/indoor-v2); the
// shape builders (phase 2 on) read the maps this returns.
//
// One map per storey of a building, or per underground level. The YAML has one entry per v1 zone:
//   - A map root is a room entered by anything but a `doorway` (a door off the overworld or a parent room,
//     stairs, ladders, hatches, holes, mine links, a cave mouth, a wall vent …). A `doorway` whose parent sits
//     at another `depth` (a cellar tunnel dug off the root cellar, a boss arena off its lair) also roots a
//     map of its own, on its parent's storey: a zone shares its map's depth.
//   - A map's zones are its root plus every room reached from it through `doorway` links, transitively, at
//     the same depth. Each zone keeps its full YAML entry (art, props, decals, containers, size).
//   - The map id is the root's id. `joins` add extra link requests to the root's map; they never make a map.
// Chance, per world: every room rolls `seeded(`${id}:exists`)` against its `chance`. A zone that fails is
// left out of its map's plan, and so is every zone reached only through it. A root that fails leaves its
// whole map out of the world, and every map entered from it (or from one of its missing zones) is left out
// too: a map whose parent room is missing is dropped. A join whose source is missing is dropped; the map
// itself stays while its own parent stands.
import type { LinkSpec, EntryName } from './links.ts';
import { LINKS, checkLinkIds, isEntryName } from './links.ts';
import { readEntries, text } from '../config/content.ts';
import { MAP_OF_AREA } from '../config/areas.ts';
import { seeded } from '../random.ts';

const PLANS = ['division', 'box', 'bsp', 'cave', 'mine', 'network'] as const;
type PlanName = (typeof PLANS)[number];

type Range = [number, number];

// One room as written in the YAML. The art fields (skins, walls, floor, ledges, props, decor, floorDecals,
// wallDecals, containers) are kept as they are, for the builders that read them.
interface RoomEntry {
  id: string;
  nameKey: string;
  area: string;
  depth: number;
  parent: string; // '' = the area's overworld
  entry: string;
  chance: number;
  joins: { from: string; entry: string; chance: number }[];
  size: { width: Range; height: Range } | null;
  plan: PlanName | '';
  planParams: Record<string, unknown> | null;
  near: string[];
  storey: number | null;
  [art: string]: unknown;
}

// An extra way into a map (`joins`): from map `from` (null = the overworld `home`), out of its zone `fromRoom`.
interface RoomJoin {
  from: string | null;
  fromRoom: string | null;
  entry: EntryName;
  link: LinkSpec;
}

// One indoor map of this world.
interface RoomMap {
  id: string; // = root.id
  name: string;
  area: string; // world/areas id
  home: string; // the area's overworld map id (`005_overworld`)
  depth: number;
  storey: number; // 0 ground level, +1 up, -1 down
  root: RoomEntry;
  zones: RoomEntry[]; // root first, then the zones that exist in this world, in YAML order
  parent: string | null; // the map it is entered from; null = the overworld `home`
  parentRoom: string | null; // the zone of `parent` the link stands in; null = the overworld
  entry: EntryName;
  link: LinkSpec; // the way in (stands in `parent`) and the way back (stands in this map)
  joins: RoomJoin[];
}

// The maps of one world plus what the grouping could not place (rooms with an unknown parent or entry: a
// content bug, reported, never thrown).
interface RoomWorld {
  maps: RoomMap[];
  problems: string[];
}

const readRooms = (): RoomEntry[] => readEntries<RoomEntry>('world/rooms');

const exists = (id: string, chance: number): boolean => seeded(`${id}:exists`).next() < chance;
// A join is its own roll, so adding one never moves another.
const joinExists = (mapId: string, i: number, chance: number): boolean => seeded(`${mapId}:join:${i}`).next() < chance;

// The map name: the room's text if it has one, else its id in words (`suburbs-house-kitchen` → Suburbs House Kitchen).
function nameOf(room: RoomEntry): string {
  try {
    return text(room.nameKey);
  } catch {
    return room.id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
}

// A map root: entered by anything but a doorway, or by a doorway from a room at another depth.
function isRoot(room: RoomEntry, byId: Map<string, RoomEntry>): boolean {
  const parent = byId.get(room.parent);
  return room.entry !== 'doorway' || !parent || parent.depth !== room.depth;
}

// Every room's map root, by room id, ignoring chance: the grouping itself. Rooms whose parent chain is
// broken are left out and reported.
function groupRooms(rooms: RoomEntry[]): { rootOf: Map<string, string>; problems: string[] } {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const rootOf = new Map<string, string>();
  const problems: string[] = [];
  const fault = (room: RoomEntry, seen: Set<string>): string | null => {
    if (seen.has(room.id)) return 'doorway loop';
    if (room.parent && !byId.has(room.parent)) return `unknown parent ${room.parent}`;
    if (!isEntryName(room.entry)) return `unknown entry ${room.entry}`;
    if (!MAP_OF_AREA.has(room.area)) return `area ${room.area} has no overworld map`;
    return null;
  };
  const resolve = (room: RoomEntry, seen: Set<string>): string | undefined => {
    if (rootOf.has(room.id)) return rootOf.get(room.id);
    const problem = fault(room, seen);
    if (problem) {
      problems.push(`${room.id}: ${problem}`);
      return undefined;
    }
    seen.add(room.id);
    const root = isRoot(room, byId) ? room.id : resolve(byId.get(room.parent)!, seen);
    if (root) rootOf.set(room.id, root);
    return root;
  };
  for (const room of rooms) resolve(room, new Set());
  return { rootOf, problems };
}

// The maps of this world from `rooms` (default: the YAML), in YAML order of their roots (parents first).
function loadRooms(rooms: RoomEntry[] = readRooms()): RoomWorld {
  checkLinkIds();
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const { rootOf, problems } = groupRooms(rooms);

  // Which rooms stand in this world: a room rolls its chance, and needs its parent room (none = overworld).
  const present = new Map<string, boolean>();
  const stands = (room: RoomEntry): boolean => {
    if (!present.has(room.id)) {
      const parent = byId.get(room.parent);
      present.set(room.id, rootOf.has(room.id) && exists(room.id, room.chance) && (!parent || stands(parent)));
    }
    return present.get(room.id)!;
  };

  const maps = new Map<string, RoomMap>();
  const build = (root: RoomEntry): RoomMap | undefined => {
    if (maps.has(root.id)) return maps.get(root.id);
    if (!stands(root)) return undefined;
    const parentRoom = byId.get(root.parent);
    const parent = parentRoom ? build(byId.get(rootOf.get(parentRoom.id)!)!) : undefined;
    if (parentRoom && !parent) return undefined;
    const entry = root.entry as EntryName;
    const link = LINKS[entry];
    const joins = root.joins.flatMap((join, i): RoomJoin[] => {
      const fromRoom = join.from ? byId.get(join.from) : undefined;
      const fromRoot = fromRoom && rootOf.get(fromRoom.id);
      const problem = !isEntryName(join.entry) ? `unknown entry ${join.entry}` : join.from && !fromRoot ? `unknown room ${join.from}` : null;
      if (problem) problems.push(`${root.id}: join ${i}: ${problem}`);
      if (problem || !isEntryName(join.entry) || !joinExists(root.id, i, join.chance)) return [];
      if (!fromRoom || !fromRoot) return [{ from: null, fromRoom: null, entry: join.entry, link: LINKS[join.entry] }];
      return stands(fromRoom) ? [{ from: fromRoot, fromRoom: fromRoom.id, entry: join.entry, link: LINKS[join.entry] }] : [];
    });
    const map: RoomMap = {
      id: root.id,
      name: nameOf(root),
      area: root.area,
      home: MAP_OF_AREA.get(root.area)!,
      depth: root.depth,
      storey: root.storey ?? (parent?.storey ?? 0) + link.storey,
      root,
      zones: rooms.filter((r) => rootOf.get(r.id) === root.id && stands(r)),
      parent: parent?.id ?? null,
      parentRoom: parentRoom?.id ?? null,
      entry,
      link,
      joins,
    };
    maps.set(root.id, map);
    return map;
  };
  for (const room of rooms) if (rootOf.get(room.id) === room.id) build(room);
  // Joins name their source map once every map is known; a source map dropped later drops the join.
  for (const map of maps.values()) map.joins = map.joins.filter((j) => !j.from || maps.has(j.from));
  return { maps: [...maps.values()], problems };
}

// This world's maps, loaded once.
const ROOM_WORLD = loadRooms();
const ROOM_MAPS: RoomMap[] = ROOM_WORLD.maps;
const ROOM_MAP_BY_ID = new Map(ROOM_MAPS.map((m) => [m.id, m]));

// The overworld map a room map belongs to (`suburbs-house-kitchen` → `005_overworld`); an overworld map id
// is its own home.
function homeOf(mapId: string): string {
  return ROOM_MAP_BY_ID.get(mapId)?.home ?? mapId;
}

// The map of `mapId`'s building that opens onto the overworld: up the parent chain to a map with no parent.
function topMapOf(mapId: string): string {
  let map = ROOM_MAP_BY_ID.get(mapId);
  while (map?.parent) map = ROOM_MAP_BY_ID.get(map.parent);
  return map?.id ?? mapId;
}

// The map an overworld area's building door enters (lib/area.ts): its first map entered by a `door` off the
// overworld, else its first map entered off the overworld at all; undefined when the area has none. The
// other ways in off the overworld (hatches, adits, cave mouths, building `enters`) are placed in phase 8.
function entranceOf(areaId: string): string | undefined {
  const top = ROOM_MAPS.filter((m) => !m.parent && m.home === areaId);
  return (top.find((m) => m.entry === 'door') ?? top[0])?.id;
}

export { PLANS, ROOM_MAPS, ROOM_MAP_BY_ID, ROOM_WORLD, entranceOf, groupRooms, homeOf, loadRooms, readRooms, topMapOf };
export type { PlanName, RoomEntry, RoomJoin, RoomMap, RoomWorld };
