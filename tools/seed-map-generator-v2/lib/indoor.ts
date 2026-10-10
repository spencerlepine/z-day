import type { GameMap, Node } from './types.ts';
import { LAYER_NAMES, groundCenterGid } from './tiles.ts';

const FLOOR = 'wood-plank';

// Step 4 — an indoor room: its own map, floored flat. `globalPosistion` is its spot on its depth's plane.
function buildRoom(room: Node): GameMap {
  const size = room.width * room.height;
  return {
    id: room.id,
    globalPosistion: { x: room.x, y: room.y },
    name: room.name,
    width: room.width,
    height: room.height,
    tileSize: 16,
    difficulty: 'moderate',
    indoor: true,
    spawnX: Math.floor(room.width / 2),
    spawnY: Math.floor(room.height / 2),
    tilesets: [FLOOR],
    layers: LAYER_NAMES.map((name) => ({
      name,
      data: new Array(size).fill(name === 'ground-base' ? groundCenterGid(FLOOR) : 0),
    })),
    interactables: [], // TODO: doors/hatches/ladders for its links
  };
}

export { buildRoom };
