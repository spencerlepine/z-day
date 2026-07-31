/**
 * AiShared — movement/perception helpers shared by every pathing NPC system.
 *
 * These are verbatim extractions of logic that already lived in EnemySystem, lifted
 * here so DogSystem can reuse it instead of duplicating it. Everything operates on the
 * structural `PathAgent` shape rather than a concrete entity class, so an agent only
 * has to expose a position, a hitbox, and a path cache to participate.
 *
 * Nothing here makes a behavioural decision — state machines stay in the owning system.
 */
import { findPath } from '../components/Pathfinding';
import { AABB, Physics } from '../components/Physics';
import { TILE_SIZE } from '../constants';
import { Direction } from '../entities/Enemy';
import { MapChunk, MapSystem } from './MapSystem';

/**
 * Minimum surface a pathing NPC must expose to use these helpers. Both `Enemy` and
 * `Dog` satisfy it structurally.
 */
export interface PathAgent {
  x: number;
  y: number;
  readonly centerX: number;
  readonly centerY: number;
  hitboxW: number;
  hitboxH: number;
  path: { col: number; row: number }[] | null;
}

/**
 * Flee-route search tuning. A fleeing agent picks a tile roughly FLEE_DISTANCE_TILES
 * away in the direction opposite its threat and A*-paths to it, so it rounds walls
 * instead of grinding into them. Candidates are sampled in a cone around the "away"
 * heading, widening outward, and the first reachable one wins.
 */
export const FLEE_DISTANCE_TILES = 8;
export const FLEE_CONE_HALF_ANGLE = (100 * Math.PI) / 180 / 2;
/** Angle offsets (fractions of the cone half-angle) tried in order when picking a target. */
export const FLEE_ANGLE_SAMPLES = [0, 0.4, -0.4, 0.75, -0.75, 1, -1];
/** Shorter fallback distances tried when the full-distance target is unreachable. */
export const FLEE_DISTANCE_FALLBACKS = [1, 0.7, 0.45, 0.25];

/**
 * Builds the `isSolid` predicate A* needs for a chunk: static solid tiles plus one
 * blocked tile per dynamic collider (interactables, placed objects), so routes bend
 * around crates and fences the same way they bend around walls.
 */
export function buildIsSolid(
  mapSystem: MapSystem,
  chunk: MapChunk,
  colliders: AABB[],
): (col: number, row: number) => boolean {
  const solidGrid = mapSystem.getSolidGrid(chunk);
  const gridWidth = chunk.width;
  const blockedTiles = new Set<number>();
  for (const c of colliders) {
    blockedTiles.add(Math.floor(c.y / TILE_SIZE) * gridWidth + Math.floor(c.x / TILE_SIZE));
  }
  return (col: number, row: number) =>
    solidGrid[row * gridWidth + col] === 1 || blockedTiles.has(row * gridWidth + col);
}

/**
 * Picks and paths to an escape tile: samples angles in a cone pointing away from
 * (`awayFromX`, `awayFromY`) — straight-back first, then progressively wider — at the
 * full flee distance then shorter fallbacks, and takes the first candidate A* can
 * actually reach. Writes the route onto `agent.path` and returns the chosen tile.
 */
export function pickFleeRoute(
  agent: PathAgent,
  chunk: MapChunk,
  isSolid: (col: number, row: number) => boolean,
  awayFromX: number,
  awayFromY: number,
): { col: number; row: number } | null {
  agent.path = null;

  const awayAngle = Math.atan2(agent.centerY - awayFromY, agent.centerX - awayFromX);
  const startCol = Math.floor(agent.centerX / TILE_SIZE);
  const startRow = Math.floor(agent.centerY / TILE_SIZE);
  // Break ties between the mirrored samples so agents don't all veer the same way.
  const flip = Math.random() < 0.5 ? 1 : -1;

  for (const distScale of FLEE_DISTANCE_FALLBACKS) {
    const dist = FLEE_DISTANCE_TILES * distScale;
    for (const sample of FLEE_ANGLE_SAMPLES) {
      const angle = awayAngle + sample * flip * FLEE_CONE_HALF_ANGLE;
      const col = Math.round(startCol + Math.cos(angle) * dist);
      const row = Math.round(startRow + Math.sin(angle) * dist);
      if (col < 0 || col >= chunk.width || row < 0 || row >= chunk.height) continue;
      if (isSolid(col, row)) continue;
      const path = findPath(startCol, startRow, col, row, chunk.width, chunk.height, isSolid);
      if (path && path.length > 0) {
        agent.path = path;
        return { col, row };
      }
    }
  }
  return null;
}

/**
 * Applies a velocity to an agent through Physics, resolving against the static tile
 * colliders in the swept box (padded a tile so a fast step can't tunnel) plus the
 * dynamic colliders the caller passes down. `buf` is reused to keep this
 * allocation-free on the hot path.
 */
export function moveWithCollision(
  agent: PathAgent,
  vx: number,
  vy: number,
  mapSystem: MapSystem,
  chunk: MapChunk | null,
  dynamicColliders: AABB[],
  buf: AABB[],
) {
  const box: AABB = { x: agent.x, y: agent.y, width: agent.hitboxW, height: agent.hitboxH };
  const tileColliders = chunk
    ? mapSystem.getCollidersInRect(
        chunk,
        Math.min(agent.x, agent.x + vx) - TILE_SIZE,
        Math.min(agent.y, agent.y + vy) - TILE_SIZE,
        agent.hitboxW + Math.abs(vx) + TILE_SIZE * 2,
        agent.hitboxH + Math.abs(vy) + TILE_SIZE * 2,
        buf,
      )
    : [];
  const resolved = Physics.resolveCollision(box, { x: vx, y: vy }, tileColliders, dynamicColliders);
  agent.x += resolved.x;
  agent.y += resolved.y;
}

/** Faces an entity along its dominant axis of travel. */
export function facingFromVelocity(nx: number, ny: number): Direction {
  if (Math.abs(nx) > Math.abs(ny)) {
    return nx > 0 ? Direction.RIGHT : Direction.LEFT;
  }
  return ny > 0 ? Direction.DOWN : Direction.UP;
}

/** Flips a sprite horizontally for left-facing entities (no dedicated left art). */
export function applyDirectionalMirror(
  sprite: { scale: { x: number }; anchor: { x: number } },
  direction: Direction,
) {
  sprite.scale.x = direction === Direction.LEFT ? -1 : 1;
  sprite.anchor.x = direction === Direction.LEFT ? 1 : 0;
}

/** Every walkable tile in the chunk, excluding tiles occupied by interactables. */
export function getOpenTiles(mapSystem: MapSystem, chunk: MapChunk): { col: number; row: number }[] {
  const open: { col: number; row: number }[] = [];
  const { width, height } = chunk;

  const occupied = new Set<number>();
  if (chunk.interactables) {
    for (const obj of chunk.interactables) {
      occupied.add(obj.y * width + obj.x);
    }
  }

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const idx = row * width + col;
      if (occupied.has(idx)) continue;
      let solid = false;
      for (const layer of chunk.layers) {
        if (layer.data[idx] && mapSystem.isTileSolid(layer.data[idx])) {
          solid = true;
          break;
        }
      }
      if (!solid) open.push({ col, row });
    }
  }
  return open;
}

/** Fisher-Yates shuffle on a copy, used to randomise spawn-tile pick order. */
export function shuffled<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
