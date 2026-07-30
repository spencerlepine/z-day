/**
 * ObjectCulling — shared player-distance visibility test for world objects.
 *
 * Interactables and ground loot both hide themselves past a fixed radius measured in
 * tiles from the player. Using the player rather than the camera frustum keeps the
 * radius independent of canvas size and zoom, so the cull behaves identically on a
 * phone and on a maximized desktop window.
 *
 * `objectsRendered` is a per-frame counter the debug HUD reads; each system reports
 * how many of its objects survived the cull via `report()`.
 */
import { OBJECT_CULL_RADIUS_TILES, TILE_SIZE } from '../constants';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';

const CULL_RADIUS_PX = OBJECT_CULL_RADIUS_TILES * TILE_SIZE;
const CULL_RADIUS_SQ = CULL_RADIUS_PX * CULL_RADIUS_PX;

/** Player centre in world pixels — the origin every cull test measures from. */
export function playerCenter(): { x: number; y: number } {
  const { playerPosition } = gameStore.getState();
  return {
    x: playerPosition.x + PLAYER_STATS.hitboxW / 2,
    y: playerPosition.y + PLAYER_STATS.hitboxH / 2,
  };
}

/**
 * True when a world-pixel point is inside the cull radius. Compares squared distances
 * so no sqrt runs per object per frame.
 */
export function isNearPlayer(worldX: number, worldY: number, center = playerCenter()): boolean {
  const dx = worldX - center.x;
  const dy = worldY - center.y;
  return dx * dx + dy * dy <= CULL_RADIUS_SQ;
}

/** Live counts of objects that survived the cull, keyed by the reporting system. */
const counts = new Map<string, { visible: number; total: number }>();

/** Called once per frame by each culling system with its post-cull tally. */
export function reportObjectCounts(source: string, visible: number, total: number): void {
  counts.set(source, { visible, total });
}

/**
 * Tile colliders handed to the physics broadphase this frame, summed across the player
 * and every enemy. Accumulates because each entity queries independently, and is reset
 * once per frame by resetColliderCounter(). `total` is the full static collider count
 * in the active chunk, so the HUD can show tested-vs-total.
 */
let collidersTestedThisFrame = 0;
let collidersInChunk = 0;

export function reportColliderQuery(tested: number): void {
  collidersTestedThisFrame += tested;
}

export function setChunkColliderTotal(total: number): void {
  collidersInChunk = total;
}

export function resetColliderCounter(): void {
  collidersTestedThisFrame = 0;
}

export function getColliderCounts(): { tested: number; total: number } {
  return { tested: collidersTestedThisFrame, total: collidersInChunk };
}

/**
 * Tile sprites currently in the display list vs. every non-empty tile in the chunk,
 * plus the visible rect's dimensions in tiles. Reported by TileCullingSystem so the HUD
 * can distinguish "the cull is broken" from "the viewport genuinely covers the map".
 */
let tileCounts = { visible: 0, total: 0, cols: 0, rows: 0 };

export function reportTileCounts(visible: number, total: number, cols: number, rows: number): void {
  tileCounts = { visible, total, cols, rows };
}

export function getTileCounts(): { visible: number; total: number; cols: number; rows: number } {
  return tileCounts;
}

export function getObjectCounts(): { visible: number; total: number; bySource: Map<string, { visible: number; total: number }> } {
  let visible = 0;
  let total = 0;
  for (const entry of counts.values()) {
    visible += entry.visible;
    total += entry.total;
  }
  return { visible, total, bySource: counts };
}
