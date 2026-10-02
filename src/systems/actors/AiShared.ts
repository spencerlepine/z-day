/**
 * AiShared — the mechanics every pathing NPC system shares.
 *
 * Extractions of logic that EnemySystem and DogSystem had each written separately. They
 * operate on the structural `PathAgent` / `AiActorAgent` shapes rather than concrete entity
 * classes, so `Enemy` and `Dog` both participate without either importing the other.
 *
 * What lives here: route following, flee-route search, collision-resolved movement,
 * heading jitter, stall detection, the alert icon, directional animation, walk sounds, the
 * camera cull, weighted type rolls, spawn-tile selection, and debug-overlay build/teardown.
 *
 * **Nothing here makes a behavioural decision.** State machines — when to chase, when to
 * flee, what counts as a target — stay in the owning system. That boundary is what lets the
 * two systems share mechanics while remaining opposites: the enemy hunts the player, the dog
 * hunts the enemies.
 *
 * Changing anything here changes both the enemy and the dog. Add a parameter rather than
 * special-casing one caller.
 */
import { findPath } from '../../components/Pathfinding';
import { Container, Graphics, Sprite } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB } from '../../components/Physics';
import { ALERT_ICON_COOLDOWN, ALERT_ICON_VISIBLE_DURATION, debugRuntime, TILE_SIZE } from '../../constants';
import { animationRow, applyDirectionalMirror, Direction } from '../../entities/Direction';
import { HeadingJitter } from '../../entities/Entity';
import { positionAlertIcon } from '../feedback/AlertIcon';
import { AnimationSystem } from '../render/AnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';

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
const FLEE_DISTANCE_TILES = 8;
const FLEE_CONE_HALF_ANGLE = (100 * Math.PI) / 180 / 2;
/** Angle offsets (fractions of the cone half-angle) tried in order when picking a target. */
const FLEE_ANGLE_SAMPLES = [0, 0.4, -0.4, 0.75, -0.75, 1, -1];
/** Shorter fallback distances tried when the full-distance target is unreachable. */
const FLEE_DISTANCE_FALLBACKS = [1, 0.7, 0.45, 0.25];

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
 * Applies a velocity to an agent, resolving against the whole world — static tiles in the
 * swept box plus every dynamic obstacle. `buf` is the caller's reused scratch array, which
 * keeps this allocation-free on the hot path.
 *
 * The dynamic colliders are no longer threaded in by the caller: CollisionWorld holds the
 * merged list, so an agent moves against the same obstacles the player does without either
 * system having to know what those obstacles are.
 */
export function moveWithCollision(
  agent: PathAgent,
  vx: number,
  vy: number,
  collisionWorld: CollisionWorld,
  buf: AABB[],
  bodies?: readonly AABB[],
) {
  const box: AABB = { x: agent.x, y: agent.y, width: agent.hitboxW, height: agent.hitboxH };
  const resolved = collisionWorld.resolve(box, { x: vx, y: vy }, buf, bodies);
  agent.x += resolved.x;
  agent.y += resolved.y;
}

/**
 * Facing helpers now live in `entities/Direction.ts` alongside the enum, since the
 * player needs them too and it is not an AI agent. Re-exported here so the AI systems
 * can keep taking all their movement helpers from one import.
 */
export { applyDirectionalMirror, facingFromVelocity } from '../../entities/Direction';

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

/**
 * Top-left corner that centres a hitbox of the given size inside a tile.
 *
 * Enemies spawn at the raw tile origin, which leaves their hitbox flush against the tile's
 * top-left edge — fine at their size, but it puts a smaller box a pixel from the
 * neighbouring tile's collider. Centring buys clearance on all four sides, which matters
 * more the smaller the body: the dog and the rodents both place through this.
 *
 * It only supplies the *position*. The clearance test itself is `CollisionWorld.isBoxClear`,
 * and a small body still needs it — see that method for why a tile-solidity test isn't enough.
 */
export function tileCenteredSpawnPosition(
  col: number,
  row: number,
  hitboxW: number,
  hitboxH: number,
): { x: number; y: number } {
  return {
    x: col * TILE_SIZE + (TILE_SIZE - hitboxW) / 2,
    y: row * TILE_SIZE + (TILE_SIZE - hitboxH) / 2,
  };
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

/**
 * The runtime surface an `AiActor` exposes to the helpers below — the mixin's fields plus
 * the `Entity` basics. Structural rather than a class type, so `Enemy` and `Dog` both
 * satisfy it without either importing the other.
 */
export interface AiActorAgent extends PathAgent {
  direction: Direction;
  sprite: Sprite;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
  debugBox: Graphics | null;
  debugRadius: Graphics | null;
  alertIcon: Graphics;
  alertIconTimer: number;
  alertIconCooldown: number;
  jitter: HeadingJitter;
  stuckTimer: number;
  stuckLastX: number;
  stuckLastY: number;
  wanderTargetX: number;
  wanderTargetY: number;
  walkSoundTimer: number;
}

/**
 * Picks an entry from a weight table. Weights are expected to sum to ~1; the first entry
 * is the fallback if rounding leaves the roll unmatched.
 *
 * Shared because EnemySystem and DogSystem each had a byte-identical `pickRandomType`.
 */
export function rollWeighted<T>(entries: ReadonlyArray<{ type: T; weight: number }>): T {
  const r = Math.random();
  let cumulative = 0;
  for (const entry of entries) {
    cumulative += entry.weight;
    if (r <= cumulative) return entry.type;
  }
  return entries[0].type;
}

/** Points an agent at a random spot within `rangePx` of where it stands. */
export function pickWanderTarget(agent: AiActorAgent, rangePx: number) {
  agent.wanderTargetX = agent.x + (Math.random() * 2 - 1) * rangePx;
  agent.wanderTargetY = agent.y + (Math.random() * 2 - 1) * rangePx;
}

/**
 * Resolves the world point an agent should currently steer toward, consuming waypoints as
 * it arrives at them.
 *
 * Returns the next waypoint's centre when a route is held, or `fallback` (the ultimate
 * goal) when there is none — which is what lets an agent close the final gap directly once
 * its path runs out. `arrived` reports that the last waypoint was just consumed, so a
 * caller that needs to re-target on arrival (fleeing) can.
 *
 * This loop — read `path[0]`, convert to pixel centre, `shift()` when within tolerance —
 * was written out five times across the two AI systems (enemy chase, enemy flee, dog chase,
 * dog follow-the-player, dog flee).
 */
export function followPath(
  agent: PathAgent,
  tolerance: number,
  fallback: { x: number; y: number },
): { x: number; y: number; arrived: boolean } {
  if (!agent.path || agent.path.length === 0) {
    return { x: fallback.x, y: fallback.y, arrived: false };
  }

  const waypoint = agent.path[0];
  const targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
  const targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;

  if (Math.abs(targetX - agent.centerX) < tolerance && Math.abs(targetY - agent.centerY) < tolerance) {
    agent.path.shift();
    return { x: targetX, y: targetY, arrived: agent.path.length === 0 };
  }
  return { x: targetX, y: targetY, arrived: false };
}

/**
 * Rotates a unit heading by a small re-rolled deflection, so travel reads as organic
 * rather than laser-straight. The angle is re-rolled every `interval` seconds and held in
 * between, which is what makes it look like a decision rather than per-frame noise.
 *
 * Used by the enemy's chase wobble and by both flee jitters. Note the enemy chase wobble
 * keeps its own `wobbleTimer`/`wobbleAngle` pair rather than sharing `jitter*`, so a flee
 * can't leave a stale deflection behind for the next chase.
 */
export function jitterHeading(
  nx: number,
  ny: number,
  dt: number,
  interval: number,
  maxAngle: number,
  state: HeadingJitter,
): { nx: number; ny: number } {
  state.timer += dt;
  if (state.timer >= interval) {
    state.timer = 0;
    state.angle = (Math.random() - 0.5) * 2 * maxAngle;
  }
  const cos = Math.cos(state.angle);
  const sin = Math.sin(state.angle);
  return { nx: nx * cos - ny * sin, ny: nx * sin + ny * cos };
}

/**
 * Wall-hug detector. Returns true once per `timeout` window in which the agent travelled
 * less than `minTravel` pixels — meaning it is wedged against geometry its path assumed
 * clear, and should re-route.
 *
 * Needed because jitter (or a corner) can push an agent into a collider the A* route
 * considered passable, and without this the agent grinds against it until the state times
 * out. Resets its own baseline, so the caller only has to react to `true`.
 */
export function hasStalled(
  agent: AiActorAgent,
  dt: number,
  timeout: number,
  minTravel: number,
): boolean {
  agent.stuckTimer += dt;
  if (agent.stuckTimer < timeout) return false;

  const travelled = Math.hypot(agent.x - agent.stuckLastX, agent.y - agent.stuckLastY);
  agent.stuckTimer = 0;
  agent.stuckLastX = agent.x;
  agent.stuckLastY = agent.y;
  return travelled < minTravel;
}

/** Re-baselines the stall detector. Call when starting a fresh leg. */
export function resetStallDetector(agent: AiActorAgent) {
  agent.stuckTimer = 0;
  agent.stuckLastX = agent.x;
  agent.stuckLastY = agent.y;
}

/**
 * Pops the "!" icon, unless it is still on cooldown. The cooldown is what stops the icon
 * re-firing every time an agent re-engages after a wander leg.
 */
export function triggerAlertIcon(agent: AiActorAgent) {
  if (agent.alertIconCooldown > 0) return;
  agent.alertIconTimer = ALERT_ICON_VISIBLE_DURATION;
  agent.alertIconCooldown = ALERT_ICON_COOLDOWN;
}

/**
 * Ticks both alert-icon timers and positions/shows the icon. `clearance` is the gap above
 * the hitbox: the enemy passes its health bar's height so the two never overlap, the dog a
 * flat gap since it has no bar.
 */
export function tickAlertIcon(agent: AiActorAgent, dt: number, clearance: number) {
  if (agent.alertIconCooldown > 0) agent.alertIconCooldown -= dt;
  if (agent.alertIconTimer > 0) {
    agent.alertIconTimer -= dt;
    positionAlertIcon(agent.alertIcon, agent.x, agent.y, agent.hitboxW, clearance);
    agent.alertIcon.visible = true;
  } else {
    agent.alertIcon.visible = false;
  }
}

/**
 * Plays `animation` for the agent's current facing, applies the resulting frame, and
 * mirrors the sprite for a left-facing agent.
 *
 * The direction suffix and the left-mirror are resolved here because no sprite sheet in the
 * game ships a `left` row — see `animationRow`. `frameDuration` overrides the global
 * cadence, used to scale a run animation to actual ground speed.
 */
export function playDirectionalAnimation(
  animationSystem: AnimationSystem,
  agent: AiActorAgent & { id: string },
  setPrefix: string,
  animation: string,
  dt: number,
  frameDuration?: number,
) {
  animationSystem.play(agent.id, `${animation}_${animationRow(agent.direction)}`, `${setPrefix}${animation}`);
  const tex = animationSystem.update(agent.id, dt, frameDuration);
  if (tex) agent.sprite.texture = tex;
  applyDirectionalMirror(agent.sprite, agent.direction);
}

/**
 * Plays a footstep on a fixed interval, if this agent type has a walk sound at all.
 * A null `sound` is the "this type is silent" case, not an error.
 */
export function tickWalkSound(
  agent: AiActorAgent,
  dt: number,
  sound: string | null,
  interval: number,
  soundSystem: { playAt: (s: string, x: number, y: number) => void },
) {
  if (!sound) return;
  agent.walkSoundTimer += dt;
  if (agent.walkSoundTimer >= interval) {
    agent.walkSoundTimer = 0;
    soundSystem.playAt(sound, agent.centerX, agent.centerY);
  }
}

/**
 * Performance cull: whether an agent is close enough to the camera to be worth simulating.
 *
 * The margin is a full viewport width on every side rather than a strict frustum test, so
 * off-screen agents keep closing in on the player instead of freezing until they pop into
 * view — a strict test makes enemies visibly "wake up" at the screen edge.
 */
export function isNearCamera(
  agent: PathAgent,
  camera: { viewportWidth: number; isVisible: (x: number, y: number, w: number, h: number) => boolean },
): boolean {
  const margin = camera.viewportWidth;
  return camera.isVisible(
    agent.x - margin, agent.y - margin,
    agent.hitboxW + margin * 2, agent.hitboxH + margin * 2,
  );
}

/** One labelled debug circle: a radius in tiles plus how to stroke it. */
export interface DebugRadiusSpec {
  radiusTiles: number;
  color: number;
  alpha: number;
}

/**
 * Builds an agent's debug overlays — a hitbox outline and a set of concentric range circles
 * — and registers them with the debug runtime so the overlay toggle drives them.
 *
 * Both AI systems built these by hand in their spawn methods with the same six-line
 * incantation per shape, and both had to remember the matching `debugRuntime.deregister`
 * in teardown. `destroyAgentDisplay` is the other half.
 */
export function createDebugOverlays(
  agent: AiActorAgent,
  worldContainer: Container,
  hitboxColor: number,
  radii: ReadonlyArray<DebugRadiusSpec>,
) {
  const radius = new Graphics();
  for (const spec of radii) {
    radius.circle(agent.hitboxW / 2, agent.hitboxH / 2, spec.radiusTiles * TILE_SIZE);
    radius.stroke({ color: spec.color, width: 0.5, alpha: spec.alpha });
  }
  radius.x = agent.x;
  radius.y = agent.y;
  worldContainer.addChild(radius);
  debugRuntime.register(radius);
  agent.debugRadius = radius;

  const box = new Graphics();
  box.rect(0, 0, agent.hitboxW, agent.hitboxH);
  box.stroke({ color: hitboxColor, width: 0.5 });
  box.x = agent.x;
  box.y = agent.y;
  worldContainer.addChild(box);
  debugRuntime.register(box);
  agent.debugBox = box;
}

/**
 * Removes every display object an agent owns and releases its animation state.
 *
 * The `animationSystem.reset` is not optional: agent ids are unique per spawn and never
 * reused, so a missed reset leaks one animation state per spawn for the life of the
 * session — which on the dog meant a leak on every single chunk transition.
 *
 * `extras` covers display objects only some agent types have (the enemy's health bar).
 */
export function destroyAgentDisplay(
  agent: AiActorAgent & { id: string },
  worldContainer: Container,
  animationSystem: AnimationSystem,
  extras: ReadonlyArray<Container | null> = [],
) {
  // From its own parent, not from `worldContainer`: the enemy's sprite lives in the
  // depth-sorted entity layer while the rest of its display objects don't.
  agent.sprite.removeFromParent();
  for (const g of [agent.debugBox, agent.debugRadius]) {
    if (!g) continue;
    worldContainer.removeChild(g);
    debugRuntime.deregister(g);
  }
  // From its own parent too: the dog's "!" is depth-sorted in the entity layer, an enemy's isn't.
  agent.alertIcon.removeFromParent();
  // From their own parents, like the sprite: the enemy's bar and name sit in the entity layer.
  for (const g of extras) g?.removeFromParent();
  animationSystem.reset(agent.id);
}
