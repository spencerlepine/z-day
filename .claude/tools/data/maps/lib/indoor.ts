import type { Door, GameMap, Node } from './types.ts';
import { LAYER_NAMES, groundCenterGid } from './tiles.ts';
import { AMBIENT_MUSIC } from './config/music.ts';

const FLOOR = 'wood-plank';
const DOOR = 'doors-indoor-log';

// How a room is entered from its parent, which decides the way back it carries (lib/build.ts):
//   door    through the building's door from outside: a door back out, in the middle of the top edge
//   hatch   down through a hatch in the room above's floor: the ladder back up, top edge
//   stairs  up a staircase from the room below: the stair well back down, top edge
export type Entry = { from: string; via: 'door' | 'hatch' | 'stairs' };

// Where a room's ways in and out sit on the placeholder floor. The way back is in the middle of the top
// edge, its front facing south into the room, so stepping back in lands below it. The hatch down is in
// the middle of the lower floor and the stair well down has no front: climbing back lands on the nearest
// open tile beside them. The stairs up stand in the top wall right of the way back, facing south. Where a
// player lands is the game's (arrivalTile), from each link's facing; nothing is pinned here.
const topCenter = (room: Node) => ({ x: Math.floor(room.width / 2), y: 0 });
const topRight = (room: Node) => ({ x: Math.floor(room.width / 2) + 6, y: 0 });
const lowerCenter = (room: Node) => ({ x: Math.floor(room.width / 2), y: room.height - 6 });

const idOf = (room: Node, n: number) => `${room.id}_${String(n).padStart(3, '0')}`;

function wayBack(room: Node, entry: Entry): Door {
  const { x, y } = topCenter(room);
  switch (entry.via) {
    case 'door':
      return {
        id: idOf(room, 1),
        type: 'door',
        x,
        y,
        destination: entry.from,
        facing: 'south',
        sprites: { intact: `${DOOR}-closed`, damaged: `${DOOR}-open`, highlight: `${DOOR}-highlight` },
      };
    case 'hatch':
      return { id: idOf(room, 1), type: 'cellar_ladder', x, y, destination: entry.from, facing: 'south' };
    case 'stairs':
      return { id: idOf(room, 1), type: 'stairs_down', x, y: y + 1, destination: entry.from };
  }
}

// A hatch in the floor down into `to`, the room one storey below.
function hatchDown(room: Node, to: string, n: number): Door {
  const { x, y } = lowerCenter(room);
  return { id: idOf(room, n), type: 'cellar_hatch', x, y, destination: to };
}

// The foot of the stairs up into `to`, the room one storey above.
function stairsUp(room: Node, to: string, n: number): Door {
  const { x, y } = topRight(room);
  return { id: idOf(room, n), type: 'stairs_up', x, y, destination: to, facing: 'south' };
}

// Step 8 — an indoor room: its own map, floored flat. `globalPosistion` is its spot on its storey's plane.
// `entry` is how it is entered and the id of the map the game loads to go back: the streamed overworld
// for a room entered through an area's building door, else the room it hangs off; never an area id, which
// the game cannot load. `below` and `above` are the rooms one storey down / up, each reached by its own
// hatch / stairs; the placeholder floor has one spot for each.
function buildRoom(room: Node, entry: Entry | null, below: string[], above: string[]): GameMap {
  const size = room.width * room.height;
  const back = entry ? [wayBack(room, entry)] : [];
  const down = below.map((to, i) => hatchDown(room, to, back.length + i + 1));
  const up = above.map((to, i) => stairsUp(room, to, back.length + down.length + i + 1));
  if (down.length > 1 || up.length > 1) throw new Error(`${room.id}: ${down.length} rooms below and ${up.length} above, but the placeholder floor has one hatch and one stair spot`);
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
    interactables: [...back, ...down, ...up], // TODO: the doors of its same-storey links and its extra exits
  };
}

export { buildRoom };
