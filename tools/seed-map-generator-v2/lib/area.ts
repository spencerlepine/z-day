import type { GameMap, Layer, Node, Point } from './types.ts';

// Step 3 — an area: its slice of the world grid (`layers`, with the grid's `tilesets`), then roads,
// buildings, doors and interactables.
function buildArea(area: Node, spawn: Point, layers: Layer[], tilesets: string[]): GameMap {
  // The area's claimed clear markers, map-local: where its buildings will be stamped.
  const foundations = (area.foundations ?? []).map((f) => ({ x: f.x - area.x, y: f.y - area.y, width: f.width, height: f.height }));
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
    foundations,
  };
  // TODO(buildings): stamp the area's `buildings` list (lib/config/area-content.ts) into `foundations` —
  // pack footprints from buildings-*.json biggest first, keep off road tiles, face doors at open ground,
  // then area-internal paths between its chunks. Doors/interactables come from the world graph.
  return map;
}

export { buildArea };
