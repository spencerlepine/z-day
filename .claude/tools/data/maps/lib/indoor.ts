import type { Door, GameMap, Node } from './types.ts';
import type { LinkId } from './rooms/links.ts';
import { placementOf } from './rooms/links.ts';
import { LAYER_NAMES, groundCenterGid } from './tiles.ts';
import { AMBIENT_MUSIC } from './config/music.ts';

// The placeholder builder, until the room shape builders (indoor v2 phase 2 on) replace it: every map is a
// ROOM_SIZE square of wood floor with no walls.
const ROOM_SIZE = { width: 25, height: 25 };
const FLOOR = 'wood-plank';
const DOOR = 'doors-indoor-log';

// One link on a map: its interactable id (lib/rooms/links.ts) and the map it leads to.
export type RoomLink = { type: LinkId; to: string };

// Where a map's links sit on the placeholder floor. The way back is in the middle of the top edge: a wall
// link (a door, a doorway, a vent) in the top row, its front facing south into the room, so stepping back
// in lands below it; a floor link (stairs, a ladder) one row down. The links deeper in spread out from it,
// 3 tiles apart: wall links along the top row, floor links along a row 6 up from the bottom (further
// rows above it when one fills). Where a player lands is the game's (arrivalTile), from each link's
// facing; nothing is pinned here.
const SPACING = 3;
function spot(room: Node, at: 'wall' | 'floor', n: number): { x: number; y: number } {
  const perRow = Math.floor((room.width - 1) / SPACING); // slots 0, -3, +3, -6, +6 … off the middle
  const k = n % perRow;
  const x = Math.floor(room.width / 2) + (k % 2 ? -1 : 1) * SPACING * Math.ceil(k / 2);
  return at === 'wall' ? { x, y: 0 } : { x, y: room.height - 6 - SPACING * Math.floor(n / perRow) };
}

const idOf = (room: Node, n: number) => `${room.id}_${String(n).padStart(3, '0')}`;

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

// Step 8 — an indoor map: its own map, floored flat. `globalPosistion` is its spot on its storey's plane.
// `back` is the way back out and the map the game loads through it: the streamed overworld for a map
// entered through an area's building door, else the map it is entered from; never an area id, which the
// game cannot load. `links` are the ways deeper in, one per map entered from this one (and per join).
function buildRoom(room: Node, back: RoomLink | null, links: RoomLink[]): GameMap {
  const size = room.width * room.height;
  const backDoor = back ? [linkDoor(room, back, 1, placementOf(back.type) === 'wall' ? spot(room, 'wall', 0) : { x: Math.floor(room.width / 2), y: 1 })] : [];
  const used = { wall: back && placementOf(back.type) === 'wall' ? 1 : 0, floor: 0 };
  const deeper = links.map((link, i) => {
    const at = placementOf(link.type);
    return linkDoor(room, link, backDoor.length + i + 1, spot(room, at, used[at]++));
  });
  return {
    id: room.id,
    globalPosistion: { x: room.x, y: room.y },
    name: room.name,
    width: room.width,
    height: room.height,
    tileSize: 16,
    difficulty: 'moderate',
    ambientMusic: AMBIENT_MUSIC,
    indoor: true,
    ...(room.storey !== undefined ? { storey: room.storey } : {}),
    spawnX: Math.floor(room.width / 2),
    spawnY: Math.floor(room.height / 2),
    tilesets: [FLOOR],
    layers: LAYER_NAMES.map((name) => ({
      name,
      data: new Array(size).fill(name === 'ground-base' ? groundCenterGid(FLOOR) : 0),
    })),
    interactables: [...backDoor, ...deeper],
  };
}

export { ROOM_SIZE, buildRoom };
