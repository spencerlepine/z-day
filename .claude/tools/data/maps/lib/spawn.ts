import type { Layer, Point, Rect } from './types.ts';
// An area's spawn point: the land tile nearest a target (the middle of the area's content) — never on (or at
// the edge of) a liquid, raised or sunk ground, a ledge / stair, or anything standing there.
import { groundMaterialOf } from './tiles.ts';
import { LIQUIDS } from './config/biomes/index.ts';

const MARGIN = 4; // tiles kept clear of the area's edge

const GROUND_LAYERS = ['ground-base', 'ground-underlay', 'ground-overlay'];
const OCCUPIED_LAYERS = ['ground-decor', 'objects', 'structures'];

// True if some ground layer has a tile at local tile (x, y) (not void), no ground layer there is a liquid
// sheet, nothing stands on it (a ledge, a stair) and it lies on level ground (`flat`, 1 per tile).
function onLand(area: Rect, layers: Layer[], flat: number[], x: number, y: number): boolean {
  const i = y * area.width + x;
  if (!flat[i]) return false;
  if (!layers.some((l) => GROUND_LAYERS.includes(l.name) && l.data[i])) return false;
  return layers.every((l) =>
    GROUND_LAYERS.includes(l.name) ? !l.data[i] || !LIQUIDS.includes(groundMaterialOf(l.data[i])!) : !OCCUPIED_LAYERS.includes(l.name) || !l.data[i],
  );
}

// The land tile nearest `target` (map-local), preferring tiles at least MARGIN in from the area's edge.
// Throws if the area has no land at all.
function spawnFor(area: Rect & { id: string }, layers: Layer[], flat: number[], target: Point): Point {
  let best: (Point & { d: number }) | null = null;
  for (let y = 0; y < area.height; y++) {
    for (let x = 0; x < area.width; x++) {
      if (!onLand(area, layers, flat, x, y)) continue;
      const inside = x >= MARGIN && y >= MARGIN && x < area.width - MARGIN && y < area.height - MARGIN;
      const d = (x - target.x) ** 2 + (y - target.y) ** 2 + (inside ? 0 : 1e9);
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  if (!best) throw new Error(`spawn: ${area.id} has no land to spawn on`);
  return { x: best.x, y: best.y };
}

export { spawnFor };
