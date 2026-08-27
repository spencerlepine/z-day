/**
 * RodentSystem — spawning and the (very small) AI state machine for ambient rodents.
 *
 * The simplest AI system in the game, and deliberately so. Rodents are decoration: they add
 * movement to an otherwise static room and nothing more. Compared to DogSystem this file has
 * no combat, no target acquisition, no taming, and no persistence — what's left is wander,
 * bolt when the player gets close, wander again.
 *
 * Three consequences worth not undoing:
 *  - **Nothing can interact with a rodent.** It is not registered as a collider provider on
 *    CollisionWorld (so it never blocks the player and never catches a melee swing or a
 *    projectile), it is not in any target list, and it has no health. See Rodent.ts.
 *  - **Ephemeral.** Rodents are re-rolled on every chunk change and never saved, like wild
 *    dogs. Nothing here touches gameStore.
 *  - **The camera cull carries more weight here than elsewhere**, since there are several per
 *    map and none of them affect gameplay: an off-camera rodent is skipped entirely.
 *
 * Movement, route following, spawn-tile selection, heading jitter, stall detection,
 * directional animation, walk sounds, the camera cull, the weighted type roll, and
 * debug-overlay build/teardown are all shared with EnemySystem and DogSystem via AiShared —
 * none of it is reimplemented here.
 *
 * On the "should spawn-per-chunk + tick + cull be shared?" question: three systems now have
 * that skeleton, but each fills it differently (the enemy spawns in difficulty-scaled waves,
 * the dog restores persisted tames and rolls wild ones, the rodent rolls a flat count), and
 * the mechanics inside the skeleton are *already* shared through AiShared. Extracting the
 * remaining ~15 lines of loop would mean a base class parameterised by every difference,
 * which is why it isn't done here. A fourth ambient mob that spawns exactly like this one
 * would be the point to revisit.
 *
 * Behaviour tuning lives in RODENT_AI_CONFIG; per-type stats in each RodentTypeDef — both in
 * RodentTypes.ts. There are no tuning numbers in this file.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { Direction } from '../../entities/Direction';
import { player } from '../../entities/actors/Player';
import { Rodent, RodentState } from '../../entities/actors/Rodent';
import {
  RODENT_AI_CONFIG,
  RODENT_SPAWN_CHANCE,
  RODENT_SPAWN_COUNT,
  RODENT_SPAWN_WEIGHTS,
  RODENT_TYPES,
  RodentType,
} from '../../entities/actors/RodentTypes';
import {
  buildIsSolid,
  createDebugOverlays,
  destroyAgentDisplay,
  facingFromVelocity,
  followPath,
  getOpenTiles,
  hasStalled,
  isNearCamera,
  jitterHeading,
  moveWithCollision,
  pickFleeRoute,
  pickWanderTarget as pickWanderTargetShared,
  playDirectionalAnimation,
  resetStallDetector,
  rollWeighted,
  shuffled,
  tickWalkSound,
  tileCenteredSpawnPosition,
} from './AiShared';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
import { SoundSystem } from '../audio/SoundSystem';

/**
 * AnimationSystem set-name prefix for one rodent type's sets. Per *type* rather than per
 * system, because unlike the dog each rodent has its own sheet folder.
 */
function animPrefix(typeName: RodentType): string {
  return `rodent_${typeName}_`;
}

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`). */
enum RodentAnim {
  IDLE = 'idle',
  RUN = 'run',
}

/** Debug overlay colours — yellow, so a rodent's startle ring reads apart from the dog's cyan. */
const DEBUG_STARTLE_COLOR = 0xffdd44;
const DEBUG_HITBOX_COLOR = 0xffdd44;

export class RodentSystem {
  private rodents: Rodent[] = [];
  private animationSystem: AnimationSystem;
  private mapSystem: MapSystem;
  private collisionWorld: CollisionWorld;
  private camera: Camera;
  private soundSystem: SoundSystem;
  private worldContainer: Container;
  private nextId = 0;
  private assetsLoaded = false;

  private currentChunkRef: MapChunk | null = null;
  /** Reused scratch buffer for the per-rodent tile-collider broadphase query. */
  private tileColliderBuf: AABB[] = [];

  constructor(
    animationSystem: AnimationSystem,
    mapSystem: MapSystem,
    collisionWorld: CollisionWorld,
    camera: Camera,
    soundSystem: SoundSystem,
    worldContainer: Container,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
    this.collisionWorld = collisionWorld;
    this.camera = camera;
    this.soundSystem = soundSystem;
    this.worldContainer = worldContainer;
  }

  async init() {
    // Concurrent: every set registers under its own key, so serializing them only adds
    // round trips to boot. Each type brings its own folder, hence the nested loop.
    await Promise.all(
      Object.entries(RODENT_TYPES).flatMap(([typeName, typeDef]) =>
        [RodentAnim.IDLE, RodentAnim.RUN].map((anim) =>
          this.animationSystem.load(
            `${animPrefix(typeName as RodentType)}${anim}`,
            `${typeDef.sprite}${anim}.json`,
          ),
        ),
      ),
    );
    this.assetsLoaded = true;
  }

  /**
   * Clears any existing rodents and rolls this chunk's population. The one choke point for
   * populating a chunk, so a future transition path gets rodents by calling this and nothing
   * else. Nothing is restored from a save — rodents are ephemeral by design.
   */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    if (!this.assetsLoaded) return;

    this.currentChunkRef = chunk;

    if (Math.random() > RODENT_SPAWN_CHANCE) return;
    this.spawnBatch(chunk, RODENT_SPAWN_COUNT);
  }

  /** Same open-tile pool + safety-radius approach DogSystem uses for its wild dogs. */
  private spawnBatch(chunk: MapChunk, count: number) {
    if (count <= 0) return;

    const openTiles = getOpenTiles(this.mapSystem, chunk);
    if (openTiles.length === 0) return;

    const playerTileX = Math.floor(player.x / TILE_SIZE);
    const playerTileY = Math.floor(player.y / TILE_SIZE);

    const safeTiles = openTiles.filter((tile) => {
      const radius = RODENT_AI_CONFIG.spawnSafetyRadius;
      return Math.abs(tile.col - playerTileX) > radius || Math.abs(tile.row - playerTileY) > radius;
    });

    // On a map with nowhere safe to spawn, fall back to any open tile rather than silently
    // skipping the roll.
    const pool = shuffled(safeTiles.length > 0 ? safeTiles : openTiles);

    // Walk the shuffled pool until `count` tiles actually clear a collider test, rather than
    // taking the first `count` blindly. This matters *more* for a rodent-sized body, not
    // less: an open tile can still hold a neighbour's sub-tile collider reaching a pixel
    // into it, and a small box landing inside one is wedged permanently.
    let spawned = 0;
    for (const tile of pool) {
      if (spawned >= count) break;
      // Type is rolled before the clearance test so the test measures the hitbox of the
      // rodent that will actually be placed.
      const typeName = this.pickRandomType();
      const stats = RODENT_TYPES[typeName].stats;
      const pos = tileCenteredSpawnPosition(tile.col, tile.row, stats.hitboxW, stats.hitboxH);
      if (!this.collisionWorld.isBoxClear({ x: pos.x, y: pos.y, width: stats.hitboxW, height: stats.hitboxH })) {
        continue;
      }
      this.spawnSingleRodent(typeName, pos.x, pos.y);
      spawned++;
    }
    debugRuntime.log(`[DEBUG] rodents spawned: ${spawned}/${count} on ${chunk.id}`);
  }

  private spawnSingleRodent(typeName: RodentType, x: number, y: number): Rodent {
    const typeDef = RODENT_TYPES[typeName];
    const id = `rodent_${this.nextId++}`;
    const rodent = new Rodent(id, typeName, typeDef, x, y);

    const idleSet = this.animationSystem.getSet(`${animPrefix(typeName)}${RodentAnim.IDLE}`);
    rodent.sprite = new Sprite(idleSet?.textures[`${RodentAnim.IDLE}_${Direction.DOWN}_0`]);
    rodent.sprite.x = rodent.x - rodent.hitboxOffsetX;
    rodent.sprite.y = rodent.y - rodent.hitboxOffsetY;
    this.worldContainer.addChild(rodent.sprite);

    createDebugOverlays(rodent, this.worldContainer, DEBUG_HITBOX_COLOR, [
      { radiusTiles: typeDef.stats.startleRadius, color: DEBUG_STARTLE_COLOR, alpha: 0.3 },
    ]);

    // A rodent never pops the "!" — it has nothing to be alert *about*, and an icon over a
    // harmless mob would advertise a threat that doesn't exist. The Graphics exists only
    // because the shared AiActor teardown removes one unconditionally; it is never drawn.
    rodent.alertIcon = new Graphics();
    rodent.alertIcon.visible = false;
    this.worldContainer.addChild(rodent.alertIcon);

    this.pickWanderTarget(rodent);
    this.rodents.push(rodent);
    return rodent;
  }

  clearAll() {
    for (const rodent of this.rodents) {
      destroyAgentDisplay(rodent, this.worldContainer, this.animationSystem);
    }
    this.rodents = [];
    this.currentChunkRef = null;
  }

  /** Every live rodent. Read-only view for the radar; `rodents` stays private. */
  getRodents(): Rodent[] {
    return this.rodents;
  }

  /** Advances every on-screen rodent's AI, movement, and animation. */
  update(dt: number) {
    const colliders = this.collisionWorld.dynamicColliders as AABB[];

    for (const rodent of this.rodents) {
      if (!isNearCamera(rodent, this.camera)) continue;

      switch (rodent.state) {
        case RodentState.WANDER:
          this.updateWander(rodent, dt, colliders);
          break;
        case RodentState.SCURRY:
          this.updateScurry(rodent, dt, colliders);
          break;
      }

      rodent.syncSpriteToPosition();
      this.tickPeep(rodent, dt);
    }
  }

  /**
   * Wanders to a random nearby spot with a frozen pause between legs, bolting the moment the
   * player comes inside the startle radius.
   *
   * No pathfinding on a wander leg: the target is a short hop away and `moveWithCollision`
   * already slides along whatever it meets, so a blocked leg simply times out on arrival
   * tolerance and re-rolls. Pathing is reserved for the escape route, where the rodent has a
   * reason to round a wall rather than hug it.
   */
  private updateWander(rodent: Rodent, dt: number, colliders: AABB[]) {
    if (this.isPlayerTooClose(rodent)) {
      this.startle(rodent, colliders);
      return;
    }

    if (rodent.wanderPauseTimer > 0) {
      rodent.wanderPauseTimer -= dt;
      playDirectionalAnimation(this.animationSystem, rodent, animPrefix(rodent.typeName), RodentAnim.IDLE, dt);
      return;
    }

    const dx = rodent.wanderTargetX - rodent.x;
    const dy = rodent.wanderTargetY - rodent.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < RODENT_AI_CONFIG.wanderArrivalTolerance) {
      this.pickWanderTarget(rodent);
      this.rollWanderPause(rodent);
      return;
    }

    this.step(rodent, dx / dist, dy / dist, rodent.typeDef.stats.speed * TILE_SIZE, dt);
  }

  /** True when the player is inside this rodent's startle radius. Its whole perception. */
  private isPlayerTooClose(rodent: Rodent): boolean {
    return rodent.distanceTo(player.centerX, player.centerY)
      <= rodent.typeDef.stats.startleRadius * TILE_SIZE;
  }

  /**
   * Bolts: follows an escape route away from the player at scurry speed, re-targeting on
   * arrival or when it stops making progress, then settles back into wandering. Same route
   * search and jitter model a fleeing dog or enemy uses.
   */
  private updateScurry(rodent: Rodent, dt: number, colliders: AABB[]) {
    rodent.stateTimer += dt;

    if (rodent.stateTimer >= RODENT_AI_CONFIG.scurryTotalDuration) {
      this.settle(rodent);
      return;
    }

    // Cornered with no reachable escape tile — freeze rather than grind a wall, and only
    // re-attempt the search on the path interval instead of every frame.
    if (!rodent.path || rodent.path.length === 0) {
      rodent.pathTimer += dt;
      if (rodent.pathTimer >= RODENT_AI_CONFIG.pathRecalcInterval) {
        rodent.pathTimer = 0;
        this.pickEscapeRoute(rodent, colliders);
      }
      if (!rodent.path || rodent.path.length === 0) {
        playDirectionalAnimation(this.animationSystem, rodent, animPrefix(rodent.typeName), RodentAnim.IDLE, dt);
        return;
      }
    }

    const waypoint = followPath(rodent, RODENT_AI_CONFIG.waypointArrivalTolerance, {
      x: rodent.centerX,
      y: rodent.centerY,
    });
    if (waypoint.arrived) {
      this.pickEscapeRoute(rodent, colliders);
      return;
    }

    const dx = waypoint.x - rodent.centerX;
    const dy = waypoint.y - rodent.centerY;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const jittered = jitterHeading(
      dx / len, dy / len, dt,
      RODENT_AI_CONFIG.scurryJitterInterval, RODENT_AI_CONFIG.scurryJitterMaxAngle,
      rodent.jitter,
    );

    const speed = rodent.typeDef.stats.speed * TILE_SIZE * RODENT_AI_CONFIG.scurrySpeedFactor;
    this.step(rodent, jittered.nx, jittered.ny, speed, dt);

    if (hasStalled(rodent, dt, RODENT_AI_CONFIG.scurryStuckTimeout, RODENT_AI_CONFIG.scurryStuckMinTravel)) {
      this.pickEscapeRoute(rodent, colliders);
    }
  }

  /** Enters SCURRY with a fresh escape route and, if the type has one, a squeak. */
  private startle(rodent: Rodent, colliders: AABB[]) {
    this.transition(rodent, RodentState.SCURRY);
    this.pickEscapeRoute(rodent, colliders);
    this.playSound(rodent, rodent.typeDef.sounds.scurrySound);
  }

  /** Leaves SCURRY for a fresh wander leg. */
  private settle(rodent: Rodent) {
    this.pickWanderTarget(rodent);
    this.rollWanderPause(rodent);
    this.transition(rodent, RodentState.WANDER);
  }

  /** Points the rodent at a fresh escape tile away from the player (see AiShared). */
  private pickEscapeRoute(rodent: Rodent, colliders: AABB[]) {
    rodent.path = null;
    resetStallDetector(rodent);

    const chunk = this.currentChunkRef;
    if (!chunk) return;

    pickFleeRoute(
      rodent, chunk,
      buildIsSolid(this.mapSystem, chunk, colliders),
      player.centerX, player.centerY,
    );
  }

  /** Applies one frame of movement along a unit heading, with facing, anim, and sound. */
  private step(rodent: Rodent, nx: number, ny: number, speed: number, dt: number) {
    rodent.direction = facingFromVelocity(nx, ny);
    moveWithCollision(rodent, nx * speed * dt, ny * speed * dt, this.collisionWorld, this.tileColliderBuf);
    // Play the legs at a cadence proportional to the actual ground speed this frame (`speed`
    // is px/s), authored against `runSpeed`, so a wander doesn't skate and a scurry doesn't
    // moonwalk — the same speed-scaled animation the dog and the player use.
    const runFrameDuration = FRAME_DURATION * ((rodent.typeDef.stats.runSpeed * TILE_SIZE) / speed);
    playDirectionalAnimation(
      this.animationSystem, rodent, animPrefix(rodent.typeName), RodentAnim.RUN, dt, runFrameDuration,
    );
    tickWalkSound(
      rodent, dt, rodent.typeDef.sounds.walkSound,
      RODENT_AI_CONFIG.walkSoundInterval, this.soundSystem,
    );
  }

  /** The occasional idle peep, re-rolled after each one so a nest doesn't chorus. */
  private tickPeep(rodent: Rodent, dt: number) {
    rodent.peepTimer -= dt;
    if (rodent.peepTimer > 0) return;
    this.playSound(rodent, rodent.typeDef.sounds.peepSound);
    const [min, max] = rodent.typeDef.sounds.peepIntervalRange;
    rodent.peepTimer = min + Math.random() * (max - min);
  }

  /**
   * Plays a positional sound, or nothing at all for a silent type. Every rodent sound is
   * nullable today — see the TODO on `RodentSounds` — so the null case is the normal one
   * rather than an error.
   */
  private playSound(rodent: Rodent, sound: string | null) {
    if (!sound) return;
    this.soundSystem.playAt(sound, rodent.centerX, rodent.centerY);
  }

  private transition(rodent: Rodent, newState: RodentState) {
    rodent.state = newState;
    rodent.stateTimer = 0;
    if (newState !== RodentState.SCURRY) {
      rodent.path = null;
      rodent.pathTimer = 0;
    }
  }

  private pickWanderTarget(rodent: Rodent) {
    pickWanderTargetShared(rodent, rodent.typeDef.stats.wanderRadius * TILE_SIZE);
  }

  private rollWanderPause(rodent: Rodent) {
    const [min, max] = RODENT_AI_CONFIG.wanderPauseDuration;
    rodent.wanderPauseTimer = min + Math.random() * (max - min);
  }

  private pickRandomType(): RodentType {
    return rollWeighted(RODENT_SPAWN_WEIGHTS);
  }
}
