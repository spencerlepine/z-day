import type { Door, GameMap, Node } from './types.ts';
import { LAYER_NAMES, groundCenterGid } from './tiles.ts';
import { AMBIENT_MUSIC } from './config/music.ts';

const FLOOR = 'wood-plank';
const DOOR = 'doors-indoor-log';

// The door back out to `to`, in the middle of the room's top edge; stepping back in lands two tiles below it.
function exitDoor(room: Node, to: string): Door {
  const x = Math.floor(room.width / 2);
  return {
    id: `${room.id}_001`,
    type: 'door',
    x,
    y: 0,
    destination: to,
    arrival: { x, y: 2 },
    arrivalFacing: 'down',
    sprites: { intact: `${DOOR}-closed`, damaged: `${DOOR}-open`, highlight: `${DOOR}-highlight` },
  };
}

// Step 8 — an indoor room: its own map, floored flat. `globalPosistion` is its spot on its depth's plane.
// `from` is the map whose building door enters it, if any.
function buildRoom(room: Node, from: string | null): GameMap {
  const size = room.width * room.height;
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
    spawnX: Math.floor(room.width / 2),
    spawnY: Math.floor(room.height / 2),
    tilesets: [FLOOR],
    layers: LAYER_NAMES.map((name) => ({
      name,
      data: new Array(size).fill(name === 'ground-base' ? groundCenterGid(FLOOR) : 0),
    })),
    interactables: from ? [exitDoor(room, from)] : [], // TODO: the doors/hatches/ladders of its other links
  };
}

export { buildRoom };
