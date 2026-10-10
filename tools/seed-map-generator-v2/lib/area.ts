import type { GameMap, Layer, Node, Point } from './types.ts';

// Step 3 — an area: its slice of the world grid (`layers`, with the grid's `tilesets`), then roads,
// buildings, doors and interactables.
function buildArea(area: Node, spawn: Point, layers: Layer[], tilesets: string[]): GameMap {
  const map: GameMap = {
    id: area.id,
    globalPosistion: { x: area.x, y: area.y },
    name: area.name,
    width: area.width,
    height: area.height,
    tileSize: 16,
    difficulty: 'moderate',
    indoor: false,
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: [...tilesets],
    layers,
    interactables: [],
  };
  // TODO: roads/paths, buildings, doors, props, interactables
  return map;
}

export { buildArea };
