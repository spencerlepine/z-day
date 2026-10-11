import type { Layer, Point, Rect } from './types.ts';
// An area's spawn point: a seeded random tile on level land — never on (or at the edge of) a liquid,
// raised or sunk ground, or a ledge / stair.
import { hashAt } from './random.ts';
import { groundMaterialOf } from './tiles.ts';
import { LIQUIDS } from './config/biomes/index.ts';

const MARGIN = 4; // tiles kept clear of the area's edge
const TRIES = 200;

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

// Rolls positions with `hashAt('spawn:<area id>', try, axis)` until one is on land; failing that, the
// land tile nearest the area's center. Throws if the area has no land at all.
function spawnFor(area: Rect & { id: string }, layers: Layer[], flat: number[]): Point {
  const span = (n: number) => n - 2 * MARGIN;
  for (let i = 0; i < TRIES; i++) {
    const x = MARGIN + Math.floor(hashAt(`spawn:${area.id}`, i, 0) * span(area.width));
    const y = MARGIN + Math.floor(hashAt(`spawn:${area.id}`, i, 1) * span(area.height));
    if (onLand(area, layers, flat, x, y)) return { x, y };
  }
  const cx = Math.floor(area.width / 2);
  const cy = Math.floor(area.height / 2);
  let best: (Point & { d: number }) | null = null;
  for (let y = 0; y < area.height; y++) {
    for (let x = 0; x < area.width; x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (onLand(area, layers, flat, x, y) && (!best || d < best.d)) best = { x, y, d };
    }
  }
  if (!best) throw new Error(`spawn: ${area.id} has no land to spawn on`);
  return { x: best.x, y: best.y };
}

export { spawnFor };
