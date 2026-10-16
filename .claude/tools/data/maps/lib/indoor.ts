import type { Door, GameMap, Node } from './types.ts';
import type { LinkId } from './rooms/links.ts';
import type { RoomMap } from './rooms/load.ts';
import type { Plan, Slot } from './rooms/plan.ts';
import { placementOf } from './rooms/links.ts';
import { FLOOR, WALL, planOf } from './rooms/plan.ts';
import { paintRing } from './rooms/paint-ring.ts';
import { skinWalls } from './rooms/skin.ts';
import { approachOf, floodFloor, solidsOf } from './rooms/verify.ts';
import { ROOM_LAYER_NAMES, groundCenterGid, isGroundSheet } from './tiles.ts';
import { FALLBACK_FLOOR } from './config/rooms.ts';
import { AMBIENT_MUSIC } from './config/music.ts';

// Step 8 builds each indoor map from its plan (lib/rooms/plan.ts): the plan's mask, its walls painted by the
// `ring` painter (the `mass` painter, phase 4 of the indoor v2 plan, for mass plans) and skinned to the rolled
// material, a flat floor, and the links in the plan's slots.
const DOOR = 'doors-indoor-log';

// One link on a map: its interactable id (lib/rooms/links.ts) and the map it leads to.
export type RoomLink = { type: LinkId; to: string };

const idOf = (room: Node, n: number) => `${room.id}_${String(n).padStart(3, '0')}`;

// A link in its slot. A wall link (a door, a doorway, a vent) stands in its gap in the north wall, its front
// facing south into the room, so stepping back in lands two cells below it; a floor link (stairs, a ladder)
// stands on its floor cell. Where a player lands is the game's (arrivalTile), from each link's facing.
function linkDoor(room: Node, link: RoomLink, n: number, at: { x: number; y: number }): Door {
  const wall = placementOf(link.type) === 'wall';
  return {
    id: idOf(room, n),
    type: link.type,
    ...at,
    destination: link.to,
    ...(wall ? { facing: 'south' as const } : {}),
    ...(link.type === 'door' ? { sprites: { intact: `${DOOR}-closed`, damaged: `${DOOR}-open`, highlight: `${DOOR}-highlight` } } : {}),
  };
}

// The floor: the centre tile of the first zone's highest-weight `floor.sheets` entry when that is a registered
// ground sheet (content/art/world/tilesets.json), else FALLBACK_FLOOR. Real flooring is indoor v2 phase 9.
function floorSheetOf(map: RoomMap): string {
  const sheets = ((map.zones[0] ?? map.root).floor as { sheets?: Record<string, number> } | undefined)?.sheets ?? {};
  const top = Object.entries(sheets).sort((a, b) => b[1] - a[1])[0]?.[0];
  const name = top ? (/([^/]+)\.png$/.exec(top)?.[1] ?? '') : '';
  return name && isGroundSheet(name) ? name : FALLBACK_FLOOR;
}

// The spawn: the reachable floor cell nearest the middle that holds no link (v1 findRoomSpawn).
function spawnOf(plan: Plan): { x: number; y: number } {
  const solids = solidsOf(plan);
  const start = plan.slots[0] ? approachOf(plan, plan.slots[0]) : null;
  const reached = start ? floodFloor(plan, solids, start).reached : null;
  const cx = Math.floor(plan.w / 2);
  const cy = Math.floor(plan.h / 2);
  let best = { x: cx, y: cy };
  let bestD = Infinity;
  for (let i = 0; i < plan.cell.length; i++) {
    if (plan.cell[i] !== FLOOR || solids.has(i) || (reached && !reached[i])) continue;
    const x = i % plan.w;
    const y = (i - x) / plan.w;
    if (plan.slots.some((s) => s.kind === 'wall' && s.x === x && y <= s.y + plan.northDepth)) continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = { x, y };
    }
  }
  return best;
}

// Step 8 — an indoor map, built from its plan. `globalPosistion` is its spot on its storey's plane (lib/layout.ts
// sizes it to the plan). `back` is the way back out and the map the game loads through it: the streamed
// overworld for a map entered through an area's building door, else the map it is entered from; never an area
// id, which the game cannot load. `links` are the ways deeper in, one per map entered from this one (and per
// join). The way back takes the plan's first slot; the rest take the next free slot of their kind.
function buildRoom(room: Node, map: RoomMap, back: RoomLink | null, links: RoomLink[]): GameMap {
  const plan = planOf(map);
  if (plan.w !== room.width || plan.h !== room.height) throw new Error(`indoor: ${room.id} is laid out ${room.width}x${room.height}, its plan is ${plan.w}x${plan.h}`);
  const size = plan.w * plan.h;

  const free = { wall: plan.slots.filter((s) => s.kind === 'wall'), floor: plan.slots.filter((s) => s.kind === 'floor') };
  const take = (link: RoomLink, first: boolean): Slot | undefined => {
    const pool = free[placementOf(link.type)];
    // A building's lined-up stair (lib/rooms/storeys.ts) is held for its link; the rest take any free slot.
    const slot = first && plan.slots[0] && pool.includes(plan.slots[0]) ? plan.slots[0] : (pool.find((s) => s.link === link.to) ?? pool.find((s) => s !== plan.slots[0] && !s.link) ?? pool.find((s) => s !== plan.slots[0]) ?? pool[0]);
    if (slot) pool.splice(pool.indexOf(slot), 1);
    return slot;
  };
  // A link with no slot left (a plan that failed verify, reported by check-rooms) still goes in, on the spawn.
  const spawn = spawnOf(plan);
  const doors: Door[] = [];
  if (back) doors.push(linkDoor(room, back, 1, take(back, true) ?? spawn));
  for (const link of links) doors.push(linkDoor(room, link, doors.length + 1, take(link, false) ?? spawn));

  const { gids, role } = paintRing(plan, map.id);
  const skin = skinWalls(plan, map, gids, role);
  const floor = floorSheetOf(map);
  const floorGid = groundCenterGid(floor);
  // The floor goes under every walkable cell and every wall inside the ring (piers, columns, the north face);
  // the ring pieces are part-transparent, so floor under one would leak past the room's edge.
  const ground = Array.from(plan.cell, (c, i) => (c === FLOOR || (c === WALL && !onEdge(plan, i)) ? floorGid : 0));

  const data: Record<string, number[]> = { 'ground-base': ground, structures: skin.structures, 'wall-decor': skin.decor };
  return {
    id: room.id,
    globalPosistion: { x: room.x, y: room.y },
    name: room.name,
    width: plan.w,
    height: plan.h,
    tileSize: 16,
    difficulty: 'moderate',
    ambientMusic: AMBIENT_MUSIC,
    indoor: true,
    ...(room.storey !== undefined ? { storey: room.storey } : {}),
    floorCells: plan.stats.floorCells,
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: [floor, ...skin.tilesets],
    layers: ROOM_LAYER_NAMES.map((name) => ({ name, data: data[name] ?? new Array(size).fill(0) })),
    interactables: doors,
    zones: zoneTags(plan),
  };
}

// The plan's zones as the area zone-tag encoding (lib/areas/zones-tag.ts): legend[0] is no zone, legend[i + 1]
// zone i's id (a YAML room id, or a generated role such as `corridor`); `rle` is [value, run, …] row-major.
function zoneTags(plan: Plan): { legend: string[]; rle: number[] } {
  const rle: number[] = [];
  for (const z of plan.zone) {
    const v = z + 1;
    if (rle.length && rle[rle.length - 2] === v) rle[rle.length - 1]++;
    else rle.push(v, 1);
  }
  return { legend: ['', ...plan.zones.map((z) => z.id)], rle };
}

// A cell on the plan's outer edge: where a box's ring stands.
function onEdge(plan: Plan, i: number): boolean {
  const x = i % plan.w;
  const y = (i - x) / plan.w;
  return x === 0 || y === 0 || x === plan.w - 1 || y === plan.h - 1;
}

export { buildRoom };
