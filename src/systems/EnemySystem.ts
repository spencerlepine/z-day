/**
 * EnemySystem — spawning, AI state machine, pathfinding, and death for enemies.
 *
 * Spawn Strategy:
 *  - Each chunk declares a Difficulty; this selects max enemy count and wave config.
 *  - Initial batch spawns on chunk load, then periodic waves fill to max.
 *  - Enemies spawn on open tiles outside a safety radius around the player.
 *
 * AI State Machine (per enemy): spawning → idle ↔ wander ↔ chase → attack → chase
 *  - idle: waits, transitions to wander after random duration or chase if player is near
 *  - wander: moves to random nearby tile, returns to idle on arrival
 *  - chase: A* pathfinding toward player, recalculated on an interval
 *  - attack: plays attack anim, deals damage, then returns to chase
 *
 * Only enemies near the camera are updated (performance cull).
 *
 * Behaviour tuning (spawn safety, wander range, path interval, timings) lives in
 * ENEMY_AI_CONFIG; per-type stats live in each EnemyTypeDef — both in EnemyTypes.ts.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../components/Camera';
import { CollisionWorld } from '../components/CollisionWorld';
import { findPath } from '../components/Pathfinding';
import { AABB } from '../components/Physics';
import { debugRuntime, HEALTH_BAR_COLORS, TILE_SIZE } from '../constants';
import { drawAlertIcon } from './AlertIcon';
import { Enemy, EnemyState } from '../entities/Enemy';
import {
  AbilityKind,
  AbilityReposition,
  DEFAULT_ABILITY_ANIMATION,
  defaultMeleeAbility,
  EnemyAbility,
  holdRangeTiles,
  rollAbilityCooldown,
  selectAbility,
  ThrowGrenadeAbility,
} from '../entities/EnemyAbilities';
import { isHiddenFrom } from './PlayerCamouflage';
import {
  DEFAULT_SPOT_SOUND,
  Difficulty,
  ENEMY_AI_CONFIG,
  ENEMY_TYPES,
  enemyAnimPrefix,
  enemySpriteFolders,
  EnemyType,
  MAX_ENEMY_COUNT,
  SPAWN_WAVE_CONFIG,
  SPAWN_WEIGHTS,
  SpawnWaveConfig,
} from '../entities/EnemyTypes';
import { PLAYER_SOUNDS } from '../entities/PlayerConfig';
import { player } from '../entities/Player';
import { gameStore } from '../state/gameStore';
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
  tickAlertIcon,
  tickWalkSound,
  triggerAlertIcon,
} from './AiShared';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { drawBar } from './BarRenderer';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
import type { DustSystem } from './DustSystem';
import type { ItemSystem } from './ItemSystem';
import { MapChunk, MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';
import { ThrowableSystem, THROWABLE_HITBOX } from './ThrowableSystem';

// Spawn sheets are a 10-frame emergence (empty → dirt mound → zombie crawls up).
// Hold the enemy in 'spawning' until the full sequence has played before it
// becomes active, so it can't attack while still climbing out of the ground.
const SPAWN_ANIM_FRAMES = 10;
const SPAWN_ANIM_DURATION = SPAWN_ANIM_FRAMES * FRAME_DURATION;

/** Pixel height of the floating enemy health bar and its gap above the sprite. */
const HEALTH_BAR_HEIGHT = 2;
const HEALTH_BAR_GAP = 1;


/**
 * Tolerance (px) for considering a path waypoint reached, and the goal reached.
 *
 * `CHASE_ARRIVAL_TOLERANCE` is where the enemy stops closing in, measured center to
 * center — keep it well under the tightest `attackRadius` (see ENEMY_TYPES) or enemies
 * will park just outside their own strike range and never land a hit.
 */
const WAYPOINT_ARRIVAL_TOLERANCE = 2;
const CHASE_ARRIVAL_TOLERANCE = 5;

/** How often (seconds) each enemy picks a new wobble offset during chase. */
const WOBBLE_INTERVAL = 0.6;
/** Max angle (radians) the wobble can deflect from the true path direction. */
const WOBBLE_MAX_ANGLE = 0.35;

/** Tolerance (px) for considering a wander target reached. */
const WANDER_ARRIVAL_TOLERANCE = 1;

/**
 * Flee tuning. The escape-tile search itself (distance, cone, fallbacks) lives in
 * AiShared.pickFleeRoute, shared with the dog; the timings below are enemy-specific.
 */
/** Total seconds an enemy stays in FLEE before settling back to idle. */
const FLEE_TOTAL_DURATION = 8;
/** Speed multiplier applied to the enemy's base speed while fleeing. */
const FLEE_SPEED_FACTOR = 1.2;
/** How often (seconds) a fleeing enemy re-rolls its jitter deflection. */
const FLEE_JITTER_INTERVAL = 0.25;
/** Max angle (radians) the flee jitter can deflect from the path direction. */
const FLEE_JITTER_MAX_ANGLE = 0.3;
/** Seconds of no meaningful movement before a fleeing enemy re-targets. */
const FLEE_STUCK_TIMEOUT = 0.4;
/** Min pixels of travel per stuck-check window to count as progress. */
const FLEE_STUCK_MIN_TRAVEL = 1;
/** Fraction of an intended shuffle step that must land, else the shuffle is called blocked. */
const REPOSITION_BLOCKED_FRACTION = 0.5;
/**
 * Scattered aim points a throw tries before falling back to the straight line at the player.
 * More attempts means fewer abandoned throws in cluttered rooms, at the cost of that many
 * swept line-of-sight casts on the frame the grenade is released.
 */
const THROW_SCATTER_ATTEMPTS = 4;

/** Debug overlay colours — yellow for awareness, red for strike reach and the hitbox. */
const DEBUG_AWARENESS_COLOR = 0xffff00;
const DEBUG_ATTACK_COLOR = 0xff0000;
const DEBUG_HITBOX_COLOR = 0xff0000;

/** The four animations every enemy sprite folder ships, as `<folder><name>.json`. */
const ENEMY_ANIMATIONS = ['idle', 'run', 'attack', 'spawn'] as const;

/** Per-hit modifiers for `EnemySystem.damageEnemy`. */
export interface DamageOptions {
  /** Renders the floating damage number as a critical hit. */
  crit?: boolean;
  /**
   * Forces the enemy into CHASE regardless of its awareness radius. Set by attacks that
   * can land from beyond it — gunfire, explosions, burning ground — so a hit from cover
   * still draws aggro. Melee doesn't need it; the enemy is already aware at that range.
   */
  alert?: boolean;
}

/** Outcome of a `damageEnemy` call. `enemy` stays valid even when it was killed. */
export interface DamageResult {
  killed: boolean;
  enemy: Enemy;
}

export class EnemySystem {
  private enemies: Enemy[] = [];
  private animationSystem: AnimationSystem;
  private mapSystem: MapSystem;
  private collisionWorld: CollisionWorld;
  private camera: Camera;
  private soundSystem: SoundSystem;
  private worldContainer: Container;
  private bloodSystem: BloodSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private damageNumbers: DamageNumberSystem | null = null;
  private itemSystem: ItemSystem | null = null;
  private dustSystem: DustSystem | null = null;
  private nextId = 0;
  private assetsLoaded = false;
  private playerDead = false;

  private spawnTimer = 0;
  private nextSpawnDelay = 0;
  private currentMaxCount = 0;
  private currentWaveConfig: SpawnWaveConfig | null = null;
  private currentChunkRef: MapChunk | null = null;
  /** Reused scratch buffer for the per-enemy tile-collider broadphase query. */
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

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setThrowableSystem(throwableSystem: ThrowableSystem) {
    this.throwableSystem = throwableSystem;
  }

  setDamageNumberSystem(dns: DamageNumberSystem) {
    this.damageNumbers = dns;
  }

  /** Optional — used only for the ground-smash impact puff. */
  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  /** Needed so a kill drops loot — see `damageEnemy`, the only caller. */
  setItemSystem(itemSystem: ItemSystem) {
    this.itemSystem = itemSystem;
  }

  /**
   * Suspends aggro while the player is dead. Enemies already chasing or attacking
   * drop back to wandering so they don't keep swinging at a corpse.
   */
  setPlayerDead(dead: boolean) {
    this.playerDead = dead;
    if (dead) {
      for (const enemy of this.enemies) {
        if (enemy.state === EnemyState.CHASE || enemy.state === EnemyState.ATTACK) {
          enemy.state = EnemyState.WANDER;
          enemy.stateTimer = 0;
          enemy.path = null;
          // Drop any half-performed strike, so a swing committed at the moment the player
          // died can't land on the next thing this enemy attacks.
          enemy.activeAbility = null;
        }
      }
    }
  }

  /**
   * Loads every animation set for every distinct enemy sprite folder. Driven off
   * ENEMY_TYPES rather than a hand-written list, so registering a new enemy type needs
   * no change here — its art is picked up from its own `sprite` field.
   */
  async init() {
    // Loaded concurrently: every set registers under its own key, so there is no ordering
    // between them, and awaiting one sheet at a time made boot a chain of round trips
    // (folders × animations) rather than one batch.
    const loads: Promise<void>[] = [];
    for (const folder of enemySpriteFolders()) {
      const prefix = enemyAnimPrefix(folder);
      for (const anim of ENEMY_ANIMATIONS) {
        loads.push(this.animationSystem.load(`${prefix}${anim}`, `${folder}${anim}.json`));
      }
    }
    await Promise.all(loads);
    this.assetsLoaded = true;
  }

  /**
   * Clears any existing enemies and starts populating a chunk per its difficulty:
   * an initial batch immediately, then recurring waves up to the difficulty's cap.
   * A SAFE (or difficulty-less) chunk spawns nothing.
   */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    if (!this.assetsLoaded) return;

    const diff = chunk.difficulty ?? Difficulty.SAFE;
    const maxCount = MAX_ENEMY_COUNT[diff] ?? 0;
    const waveConfig = SPAWN_WAVE_CONFIG[diff];
    if (maxCount === 0) return;

    this.currentMaxCount = maxCount;
    this.currentWaveConfig = waveConfig;
    this.currentChunkRef = chunk;

    const initialCount = Math.min(waveConfig.initialCount, maxCount);
    this.spawnBatch(chunk, initialCount);
    this.scheduleNextSpawn();
  }

  private scheduleNextSpawn() {
    if (!this.currentWaveConfig) return;
    const { intervalMin, intervalMax } = this.currentWaveConfig;
    this.spawnTimer = 0;
    this.nextSpawnDelay = intervalMin + Math.random() * (intervalMax - intervalMin);
  }

  private spawnBatch(chunk: MapChunk, count: number) {
    if (count <= 0) return;

    const openTiles = this.getOpenTiles(chunk);
    if (openTiles.length === 0) return;

    const playerPos = gameStore.getState().playerPosition;
    const playerTileX = Math.floor(playerPos.x / TILE_SIZE);
    const playerTileY = Math.floor(playerPos.y / TILE_SIZE);

    const safeTiles = openTiles.filter((tile) => {
      const dx = tile.col - playerTileX;
      const dy = tile.row - playerTileY;
      const radius = ENEMY_AI_CONFIG.spawnSafetyRadius;
      return Math.abs(dx) > radius || Math.abs(dy) > radius;
    });

    // On a map with nowhere safe to spawn, fall back to any open tile rather than
    // silently skipping the wave.
    const spawnPool = safeTiles.length > 0 ? safeTiles : openTiles;
    const spawnCount = Math.min(count, spawnPool.length);

    const pool = shuffled(spawnPool);

    for (let i = 0; i < spawnCount; i++) {
      const tile = pool[i];
      this.spawnSingleEnemy(tile.col, tile.row);
    }
  }

  private spawnSingleEnemy(col: number, row: number) {
    const typeName = this.pickRandomType();
    const typeDef = ENEMY_TYPES[typeName];
    const id = `enemy_${this.nextId++}`;
    const enemy = new Enemy(id, typeName, typeDef, col * TILE_SIZE, row * TILE_SIZE);

    const prefix = enemyAnimPrefix(typeDef.sprite);
    const initialTex = this.animationSystem.getSet(`${prefix}spawn`)?.textures['spawn_down_0'];
    if (initialTex) {
      enemy.sprite = new Sprite(initialTex);
    } else {
      const fallback = this.animationSystem.getSet(`${prefix}idle`)?.textures['idle_down_0'];
      enemy.sprite = new Sprite(fallback);
    }
    enemy.sprite.x = enemy.x - enemy.hitboxOffsetX;
    enemy.sprite.y = enemy.y - enemy.hitboxOffsetY;
    this.worldContainer.addChild(enemy.sprite);

    createDebugOverlays(enemy, this.worldContainer, DEBUG_HITBOX_COLOR, [
      { radiusTiles: typeDef.stats.awarenessRadius, color: DEBUG_AWARENESS_COLOR, alpha: 0.3 },
      { radiusTiles: typeDef.stats.attackRadius, color: DEBUG_ATTACK_COLOR, alpha: 0.5 },
    ]);

    enemy.healthBar = new Graphics();
    enemy.healthBar.visible = false;
    this.worldContainer.addChild(enemy.healthBar);

    enemy.alertIcon = new Graphics();
    enemy.alertIcon.visible = false;
    drawAlertIcon(enemy.alertIcon);
    this.worldContainer.addChild(enemy.alertIcon);

    this.animationSystem.play(id, 'spawn_down', `${prefix}spawn`);
    this.soundSystem.playAt(typeDef.sounds.spawnSound, enemy.centerX, enemy.centerY);
    this.enemies.push(enemy);
  }

  clearAll() {
    for (const enemy of this.enemies) {
      destroyAgentDisplay(enemy, this.worldContainer, this.animationSystem, [enemy.healthBar]);
    }
    this.enemies = [];
    this.spawnTimer = 0;
    this.nextSpawnDelay = 0;
    this.currentWaveConfig = null;
    this.currentChunkRef = null;
    this.currentMaxCount = 0;
  }

  getEnemies(): Enemy[] {
    return this.enemies;
  }

  /**
   * Test-only: spawns `count` extra enemies on the current chunk, ignoring the
   * difficulty cap, so the perf harness can measure high enemy counts. Returns the
   * resulting live enemy count, or -1 if there is no chunk loaded to spawn into.
   */
  debugSpawnMany(count: number): number {
    if (!this.currentChunkRef || !this.assetsLoaded) return -1;
    this.spawnBatch(this.currentChunkRef, count);
    return this.enemies.length;
  }

  /** True if any enemy is actively engaged — used to block placing items mid-fight. */
  isInCombat(): boolean {
    return this.enemies.some((e) => e.state === EnemyState.CHASE || e.state === EnemyState.ATTACK);
  }

  /**
   * Advances wave spawning and every on-screen enemy's AI, movement, and animation.
   *
   * Dynamic obstacles are read from CollisionWorld rather than passed in — the caller used
   * to hand-assemble that list, which meant the game loop had to know which systems produce
   * obstacles and rebuilt two arrays every frame to say so.
   */
  update(dt: number) {
    if (this.currentWaveConfig && this.currentChunkRef && this.enemies.length < this.currentMaxCount) {
      this.spawnTimer += dt;
      if (this.spawnTimer >= this.nextSpawnDelay) {
        const { batchMin, batchMax } = this.currentWaveConfig;
        const batchSize = batchMin + Math.floor(Math.random() * (batchMax - batchMin + 1));
        const remaining = this.currentMaxCount - this.enemies.length;
        this.spawnBatch(this.currentChunkRef, Math.min(batchSize, remaining));
        this.scheduleNextSpawn();
      }
    }

    const playerCX = player.centerX;
    const playerCY = player.centerY;
    // Dynamic obstacles only. Static tile colliders are broadphase-queried per enemy
    // inside moveWithCollision rather than handed over as one ~600-entry list.
    const colliders = this.collisionWorld.dynamicColliders as AABB[];

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];

      if (!isNearCamera(enemy, this.camera)) continue;

      if (enemy.attackCooldownTimer > 0) {
        enemy.attackCooldownTimer -= dt;
      }
      // Frozen mid-shuffle: an enemy committed to repositioning can't attack, so letting the
      // cooldown run there would make it throw the instant it plants and shorten the cadence
      // by however long the shuffle took.
      if (enemy.reposition.remaining <= 0) {
        for (const id in enemy.abilityCooldowns) {
          if (enemy.abilityCooldowns[id] > 0) enemy.abilityCooldowns[id] -= dt;
        }
      }

      switch (enemy.state) {
        case EnemyState.SPAWNING:
          this.updateSpawning(enemy, dt);
          break;
        case EnemyState.IDLE:
          this.updateIdle(enemy, dt, playerCX, playerCY);
          break;
        case EnemyState.WANDER:
          this.updateWander(enemy, dt, playerCX, playerCY);
          break;
        case EnemyState.CHASE:
          this.updateChase(enemy, dt, playerCX, playerCY, colliders);
          break;
        case EnemyState.ATTACK:
          this.updateAttack(enemy, dt, playerCX, playerCY);
          break;
        case EnemyState.FLEE:
          this.updateFlee(enemy, dt, colliders);
          break;
      }

      enemy.updateFlash(dt);
      enemy.syncSpriteToPosition();

      if (enemy.healthBarTimer > 0) {
        enemy.healthBarTimer -= dt;
        this.drawHealthBar(enemy);
        enemy.healthBar.visible = true;
      } else {
        enemy.healthBar.visible = false;
      }

      // Clearance is the health bar's slot, so the two never overlap when both are up.
      tickAlertIcon(enemy, dt, HEALTH_BAR_HEIGHT + HEALTH_BAR_GAP * 2);

      if (enemy.typeDef.sounds.idleSound && enemy.state !== EnemyState.SPAWNING) {
        enemy.idleSoundTimer -= dt;
        if (enemy.idleSoundTimer <= 0) {
          this.soundSystem.playAt(enemy.typeDef.sounds.idleSound, enemy.centerX, enemy.centerY);
          const [min, max] = enemy.typeDef.sounds.idleSoundInterval;
          enemy.idleSoundTimer = min + Math.random() * (max - min);
        }
      }
    }
  }

  private updateSpawning(enemy: Enemy, dt: number) {
    enemy.stateTimer += dt;

    // Once the emergence has fully played, hold on the last frame and go active.
    // (Guard the transition before advancing so the looping animation never wraps
    // back to the empty frame 0 for a flicker.)
    if (enemy.stateTimer >= SPAWN_ANIM_DURATION) {
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
  }

  private updateIdle(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    if (enemy.fleeTimer > 0) {
      enemy.fleeTimer -= dt;
      this.playDirectionalAnimation(enemy, 'idle', dt);
      if (enemy.fleeTimer <= 0) {
        enemy.fleeTimer = 0;
        this.transition(enemy, EnemyState.FLEE);
        this.pickFleeTarget(enemy, []);
      }
      return;
    }

    if (!this.playerDead && !isHiddenFrom(enemy.typeName)) {
      const dist = enemy.distanceTo(playerCX, playerCY);
      const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
      if (dist <= awareness) {
        this.transition(enemy, EnemyState.CHASE);
        return;
      }
    }

    enemy.stateTimer += dt;
    if (enemy.stateTimer >= enemy.idleDuration) {
      this.pickWanderTarget(enemy);
      this.transition(enemy, EnemyState.WANDER);
      return;
    }

    this.playDirectionalAnimation(enemy, 'idle', dt);
  }

  private updateWander(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    if (!this.playerDead && !isHiddenFrom(enemy.typeName)) {
      const dist = enemy.distanceTo(playerCX, playerCY);
      const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
      if (dist <= awareness) {
        this.transition(enemy, EnemyState.CHASE);
        return;
      }
    }

    const dx = enemy.wanderTargetX - enemy.x;
    const dy = enemy.wanderTargetY - enemy.y;
    const wanderDist = Math.sqrt(dx * dx + dy * dy);

    if (wanderDist < WANDER_ARRIVAL_TOLERANCE) {
      this.rollIdleDuration(enemy);
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    const speed = enemy.typeDef.stats.speed * TILE_SIZE * ENEMY_AI_CONFIG.wanderSpeedFactor;
    const nx = dx / wanderDist;
    const ny = dy / wanderDist;

    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt);
    this.playDirectionalAnimation(enemy, 'run', dt);
    tickWalkSound(enemy, dt, enemy.typeDef.sounds.walkSound, ENEMY_AI_CONFIG.walkSoundInterval, this.soundSystem);
  }

  private updateChase(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    const dist = enemy.distanceTo(playerCX, playerCY);
    const isPassive = enemy.typeDef.passive;

    if (isPassive) {
      const stopRange = (enemy.typeDef.passiveStopDistance ?? 2.5) * TILE_SIZE;
      if (dist <= stopRange) {
        enemy.fleeTimer = enemy.typeDef.passivePauseDuration ?? 1.5;
        this.transition(enemy, EnemyState.IDLE);
        return;
      }
    }

    // A shuffling enemy owns its own movement, and doesn't attack while doing it — skip both
    // so the shuffle and the pathing can't fight over the velocity.
    if (enemy.reposition.remaining > 0) {
      this.updateReposition(enemy, dt);
      return;
    }

    if (!isPassive) {
      // Commit to whichever ability is in range and ready. For a type with only the default
      // melee this is the same condition as the old `attackCooldownTimer <= 0` check; for a
      // boss it's what lets a longer-reaching smash fire before the enemy has closed to
      // swinging distance.
      const ability = selectAbility(
        this.abilitiesFor(enemy), dist, enemy.abilityCooldowns, TILE_SIZE,
        (a) => this.canUseAbility(enemy, a, playerCX, playerCY),
      );
      if (ability) {
        enemy.activeAbility = ability;
        enemy.chaseWithoutAttackTimer = 0;
        this.transition(enemy, EnemyState.ATTACK);
        return;
      }
    }

    enemy.chaseWithoutAttackTimer += dt;

    // "Bored" mechanic: if chasing for too long without landing an attack AND
    // pathfinding explicitly failed (returned null = no route), give up and wander away.
    if (enemy.chaseWithoutAttackTimer >= ENEMY_AI_CONFIG.boredTimeout && enemy.path === null) {
      enemy.chaseWithoutAttackTimer = 0;
      this.pickWanderTarget(enemy);
      this.rollIdleDuration(enemy);
      this.transition(enemy, EnemyState.WANDER);
      return;
    }

    // Losing the player also covers regaining camouflage mid-chase (the break timer
    // expiring), so a shot-at shambler goes back to unaware rather than chasing forever.
    const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
    if (dist > awareness || isHiddenFrom(enemy.typeName)) {
      this.rollIdleDuration(enemy);
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    if (isPassive) {
      const dx = playerCX - enemy.centerX;
      const dy = playerCY - enemy.centerY;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < CHASE_ARRIVAL_TOLERANCE) {
        this.playDirectionalAnimation(enemy, 'idle', dt);
        return;
      }
      const speed = enemy.typeDef.stats.speed * TILE_SIZE;
      const nx = dx / len;
      const ny = dy / len;
      this.setDirectionFromVelocity(enemy, nx, ny);
      this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt);
      this.playDirectionalAnimation(enemy, 'run', dt);
      tickWalkSound(enemy, dt, enemy.typeDef.sounds.walkSound, ENEMY_AI_CONFIG.walkSoundInterval, this.soundSystem);
      return;
    }

    enemy.pathTimer += dt;
    const currentChunk = this.mapSystem.getChunk(gameStore.getState().currentMap);

    if ((enemy.path === null || enemy.pathTimer >= ENEMY_AI_CONFIG.pathRecalcInterval) && currentChunk) {
      enemy.pathTimer = 0;
      const enemyCol = Math.floor(enemy.centerX / TILE_SIZE);
      const enemyRow = Math.floor(enemy.centerY / TILE_SIZE);
      const playerCol = Math.floor(playerCX / TILE_SIZE);
      const playerRow = Math.floor(playerCY / TILE_SIZE);

      enemy.path = findPath(
        enemyCol, enemyRow, playerCol, playerRow,
        currentChunk.width, currentChunk.height,
        buildIsSolid(this.mapSystem, currentChunk, colliders),
      );
    }

    const waypoint = followPath(enemy, WAYPOINT_ARRIVAL_TOLERANCE, { x: playerCX, y: playerCY });
    const dx = waypoint.x - enemy.centerX;
    const dy = waypoint.y - enemy.centerY;
    const len = Math.sqrt(dx * dx + dy * dy);
    // A thrower stands off at its grenade's range; everything else closes to contact. The
    // stand-off collapses to the normal tolerance the moment the throw isn't usable (no line
    // of sight, out of grenades), so a blocked thrower keeps closing instead of standing
    // still lobbing into a wall.
    const holdRangePx = holdRangeTiles(
      this.abilitiesFor(enemy),
      (a) => this.canUseAbility(enemy, a, playerCX, playerCY),
    ) * TILE_SIZE;
    const arrivalTolerance = holdRangePx > 0 ? holdRangePx : CHASE_ARRIVAL_TOLERANCE;
    if (len < arrivalTolerance) {
      this.playDirectionalAnimation(enemy, 'idle', dt);
      return;
    }

    const speed = enemy.typeDef.stats.speed * TILE_SIZE;
    // The chase wobble uses `enemy.wobble`, not the inherited flee `jitter`.
    const { nx, ny } = jitterHeading(dx / len, dy / len, dt, WOBBLE_INTERVAL, WOBBLE_MAX_ANGLE, enemy.wobble);

    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt);
    this.playDirectionalAnimation(enemy, 'run', dt);
    tickWalkSound(enemy, dt, enemy.typeDef.sounds.walkSound, ENEMY_AI_CONFIG.walkSoundInterval, this.soundSystem);
  }

  /** The ability list for a type — declared, or the melee default synthesized from stats. */
  private abilitiesFor(enemy: Enemy): ReadonlyArray<EnemyAbility> {
    return enemy.typeDef.abilities
      ?? defaultMeleeAbility(enemy.typeDef.stats, ENEMY_AI_CONFIG.attackWindup);
  }

  /**
   * Performs the committed ability once its windup has elapsed, then always returns to
   * chase. An ability found to be on cooldown at the moment of impact is a whiff rather
   * than a free hit — the same rule the single hardcoded swing used to apply.
   */
  private updateAttack(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    enemy.stateTimer += dt;

    const ability = enemy.activeAbility;
    const animation = ability?.animation ?? DEFAULT_ABILITY_ANIMATION;
    this.playDirectionalAnimation(enemy, animation, dt);

    const windup = ability?.windup ?? ENEMY_AI_CONFIG.attackWindup;
    if (enemy.stateTimer < windup) return;

    if (ability && (enemy.abilityCooldowns[ability.id] ?? 0) <= 0) {
      const landed = this.executeAbility(enemy, ability, playerCX, playerCY);
      const cooldown = rollAbilityCooldown(ability);
      enemy.abilityCooldowns[ability.id] = cooldown;
      // Mirrored onto the legacy shared timer, which the chase archetypes still gate on.
      enemy.attackCooldownTimer = cooldown;

      // A charge and a shuffle are only spent by an attack that actually happened — a throw
      // abandoned because the player ducked behind cover mid-windup costs neither.
      if (landed) {
        if (ability.maxUses !== undefined) enemy.abilityUses[ability.id]--;
        if (ability.repositionAfterUse) {
          this.startReposition(enemy, ability.repositionAfterUse, playerCX, playerCY);
        }
      }
    }
    enemy.activeAbility = null;
    this.transition(enemy, EnemyState.CHASE);
  }

  /**
   * Applies one ability's effect. **This switch is the extension point for new enemy
   * attacks** — a new attack is a new `AbilityKind`, a new options interface, and a new case
   * here. It needs no new fields on `Enemy` and no new branches in the chase logic.
   *
   * @returns Whether the attack happened. False only for an attack that can still fail at
   *          the moment of release (a throw with nowhere clear to throw); a melee that misses
   *          on distance still counts as performed.
   */
  private executeAbility(enemy: Enemy, ability: EnemyAbility, playerCX: number, playerCY: number): boolean {
    switch (ability.kind) {
      case AbilityKind.MELEE:
        this.soundSystem.playAt(enemy.typeDef.sounds.attackSound, enemy.centerX, enemy.centerY);
        this.damagePlayer(ability.damage, playerCX, playerCY);
        return true;

      case AbilityKind.THROW_GRENADE:
        return this.throwGrenade(enemy, ability, playerCX, playerCY);

      case AbilityKind.GROUND_SMASH: {
        this.soundSystem.playAt(ability.sound ?? enemy.typeDef.sounds.attackSound, enemy.centerX, enemy.centerY);
        if (ability.shakesCamera !== false) this.camera.shakeAt(enemy.centerX, enemy.centerY);
        this.dustSystem?.spawn(enemy.centerX, enemy.centerY + enemy.hitboxH / 2);

        // Linear falloff from the centre, so backing off during the windup reduces the hit
        // rather than being all-or-nothing at the rim.
        const radiusPx = ability.radiusTiles * TILE_SIZE;
        const dist = enemy.distanceTo(playerCX, playerCY);
        if (dist > radiusPx) return true;
        const damage = Math.round(ability.damage * (1 - dist / radiusPx));
        if (damage > 0) this.damagePlayer(damage, playerCX, playerCY);
        return true;
      }
    }
  }

  /**
   * Applies damage to the player with the full feedback set — the store write, the hurt
   * vocalization, a blood splat, and the floating number.
   *
   * The counterpart to `damageEnemy`: every enemy attack goes through here, so a new
   * ability can't accidentally ship without the feedback that makes a hit legible.
   */
  private damagePlayer(amount: number, playerCX: number, playerCY: number) {
    player.takeDamage(amount);
    this.soundSystem.play(PLAYER_SOUNDS.hurtSound);
    if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
      this.bloodSystem.spawnOnPlayer(playerCX, playerCY);
    }
    this.damageNumbers?.spawnOnPlayer(playerCX, playerCY, amount);
  }

  /**
   * Flees by A*-pathing to a tile several tiles away from the player, following the
   * route waypoint by waypoint (same movement model as chase) so walls get rounded
   * instead of run into. On arrival — or if the enemy stops making progress — a fresh
   * escape tile is picked. A small re-rolled jitter keeps the run from looking rigid.
   */
  private updateFlee(enemy: Enemy, dt: number, colliders: AABB[]) {
    enemy.stateTimer += dt;

    if (enemy.stateTimer >= FLEE_TOTAL_DURATION) {
      this.rollIdleDuration(enemy);
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    // No reachable escape tile at all (boxed in) — stand still rather than grind a wall,
    // and only re-attempt the search on the path interval instead of every frame.
    if (!enemy.path || enemy.path.length === 0) {
      enemy.pathTimer += dt;
      if (enemy.fleeTargetCol < 0 || enemy.pathTimer >= ENEMY_AI_CONFIG.pathRecalcInterval) {
        enemy.pathTimer = 0;
        this.pickFleeTarget(enemy, colliders);
      }
      if (!enemy.path || enemy.path.length === 0) {
        this.playDirectionalAnimation(enemy, 'idle', dt);
        return;
      }
    }

    const waypoint = followPath(enemy, WAYPOINT_ARRIVAL_TOLERANCE, { x: enemy.centerX, y: enemy.centerY });
    if (waypoint.arrived) {
      this.pickFleeTarget(enemy, colliders);
      return;
    }
    const dx = waypoint.x - enemy.centerX;
    const dy = waypoint.y - enemy.centerY;

    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // Flee uses the inherited `jitter`, not the chase `wobble` — sharing one pair meant a
    // flee left a stale deflection that the next chase inherited until its own interval
    // elapsed. The dog already kept the two separate.
    const { nx, ny } = jitterHeading(
      dx / len, dy / len, dt, FLEE_JITTER_INTERVAL, FLEE_JITTER_MAX_ANGLE, enemy.jitter,
    );

    const speed = enemy.typeDef.stats.speed * TILE_SIZE * FLEE_SPEED_FACTOR;
    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt);
    this.playDirectionalAnimation(enemy, 'run', dt);
    tickWalkSound(enemy, dt, enemy.typeDef.sounds.walkSound, ENEMY_AI_CONFIG.walkSoundInterval, this.soundSystem);

    if (hasStalled(enemy, dt, FLEE_STUCK_TIMEOUT, FLEE_STUCK_MIN_TRAVEL)) {
      this.pickFleeTarget(enemy, colliders);
    }
  }

  /** Points the enemy at a fresh escape tile away from the player (see AiShared). */
  private pickFleeTarget(enemy: Enemy, colliders: AABB[]) {
    enemy.path = null;
    enemy.fleeTargetCol = -1;
    enemy.fleeTargetRow = -1;
    resetStallDetector(enemy);

    const chunk = this.mapSystem.getChunk(gameStore.getState().currentMap);
    if (!chunk) return;

    const playerCX = player.centerX;
    const playerCY = player.centerY;

    const isSolid = buildIsSolid(this.mapSystem, chunk, colliders);
    const target = pickFleeRoute(enemy, chunk, isSolid, playerCX, playerCY);
    if (target) {
      enemy.fleeTargetCol = target.col;
      enemy.fleeTargetRow = target.row;
    }
  }

  /**
   * Conditions an ability's own data can't express, checked at selection time so a blocked
   * ability is simply not chosen — the enemy keeps chasing rather than committing to an
   * attack that will whiff.
   *
   * Kept out of `selectAbility` because both cases need the world: remaining charges live on
   * the enemy, and the throw's clearance needs CollisionWorld.
   */
  private canUseAbility(enemy: Enemy, ability: EnemyAbility, playerCX: number, playerCY: number): boolean {
    if (ability.maxUses !== undefined && (enemy.abilityUses[ability.id] ?? 0) <= 0) return false;

    if (ability.kind === AbilityKind.THROW_GRENADE) {
      if (!this.throwableSystem) return false;
      return this.hasThrowClearance(enemy, playerCX, playerCY);
    }
    return true;
  }

  /**
   * Whether a grenade could travel from the enemy to a point without hitting geometry first.
   *
   * **Both options are load-bearing.** Swept at the throwable's own half-extent, because a
   * hairline ray threads past a chest corner that the 8x8 grenade box then catches — which is
   * how throws once detonated at the thrower's own feet. And against dynamic colliders,
   * because crates and chests stop a grenade exactly as walls do.
   */
  private hasThrowClearance(enemy: Enemy, targetX: number, targetY: number): boolean {
    return this.collisionWorld.hasLineOfSight(enemy.centerX, enemy.centerY, targetX, targetY, {
      halfExtent: THROWABLE_HITBOX / 2,
      includeDynamic: true,
      // A grenade flies over water; it just sinks if it lands in it.
      ignoreLiquid: true,
    });
  }

  /**
   * Spawns the grenade at a scattered aim point near the player, or returns false if no
   * scattered point this frame has clearance.
   *
   * The scatter is rolled *before* the clearance check and the check is made against the
   * scattered point, not the player: the grenade flies to that point, so that is the line
   * that has to be clear. A few candidates are tried, then the un-scattered line to the
   * player — which selection already verified — as the fallback, so a throw is only
   * abandoned if the player moved behind cover during the windup.
   */
  private throwGrenade(enemy: Enemy, ability: ThrowGrenadeAbility, playerCX: number, playerCY: number): boolean {
    const offsetRadius = ability.accuracyRadius * TILE_SIZE;

    let targetX = playerCX;
    let targetY = playerCY;
    let clear = false;
    for (let attempt = 0; attempt < THROW_SCATTER_ATTEMPTS; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const scatter = Math.random() * offsetRadius;
      targetX = playerCX + Math.cos(angle) * scatter;
      targetY = playerCY + Math.sin(angle) * scatter;
      if (this.hasThrowClearance(enemy, targetX, targetY)) {
        clear = true;
        break;
      }
    }
    if (!clear) {
      targetX = playerCX;
      targetY = playerCY;
      if (!this.hasThrowClearance(enemy, targetX, targetY)) return false;
    }

    this.throwableSystem!.spawnGrenade(enemy.centerX, enemy.centerY, targetX, targetY, {
      attackStat: ability.damage,
      _blastRadius: ability.blastRadius,
      _fuseTimer: ability.fuseTimer,
      _throwRange: ability.rangeTiles,
      _throwSpeed: ability.throwSpeed,
      _sprite: 'grenade',
    });
    return true;
  }

  /**
   * Picks the short shuffle an enemy takes after using an ability — either straight at the
   * player or off in a random direction — so a thrower reads as repositioning rather than
   * standing in one spot lobbing grenades.
   */
  private startReposition(enemy: Enemy, cfg: AbilityReposition, playerCX: number, playerCY: number) {
    const distTiles = cfg.distanceMin + Math.random() * (cfg.distanceMax - cfg.distanceMin);
    const angle = Math.random() < cfg.towardPlayerChance
      ? Math.atan2(playerCY - enemy.centerY, playerCX - enemy.centerX)
      : Math.random() * Math.PI * 2;

    enemy.reposition.remaining = distTiles * TILE_SIZE;
    enemy.reposition.dirX = Math.cos(angle);
    enemy.reposition.dirY = Math.sin(angle);
    enemy.reposition.speedFactor = cfg.speedFactor;
  }

  /**
   * Walks out the rolled shuffle a frame at a time. A wall that eats the step ends the
   * shuffle early (via the no-progress check) so the enemy plants and attacks again
   * instead of grinding into geometry.
   */
  private updateReposition(enemy: Enemy, dt: number) {
    const speed = enemy.typeDef.stats.speed * TILE_SIZE * enemy.reposition.speedFactor;
    const step = Math.min(speed * dt, enemy.reposition.remaining);
    const nx = enemy.reposition.dirX;
    const ny = enemy.reposition.dirY;

    const beforeX = enemy.x;
    const beforeY = enemy.y;
    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * step, ny * step);
    this.playDirectionalAnimation(enemy, 'run', dt);
    tickWalkSound(enemy, dt, enemy.typeDef.sounds.walkSound, ENEMY_AI_CONFIG.walkSoundInterval, this.soundSystem);

    const travelled = Math.hypot(enemy.x - beforeX, enemy.y - beforeY);
    if (travelled < step * REPOSITION_BLOCKED_FRACTION) {
      enemy.reposition.remaining = 0;
      return;
    }
    enemy.reposition.remaining -= travelled;
  }

  /**
   * **The one way to damage an enemy.** Applies the hit and everything that goes with it:
   * the white flash and health bar (via `takeDamage`), the floating damage number, the
   * hurt vocalization, a blood splat, the optional aggro wake-up, and — on a kill — the
   * despawn and the loot drop.
   *
   * This exists because that sequence used to be hand-written at six call sites (melee,
   * hitscan, dog bite, grenade blast, molotov burn, barbwire proximity) and had already
   * drifted: the barbwire path called `killEnemy` without `dropEnemyLoot`, so an enemy that
   * bled out on barbwire dropped nothing while the same enemy killed any other way dropped
   * normally. Nobody noticed because the sequence looked plausible in isolation.
   *
   * It is also the extension point for new attacks. A boss ground-smash, a shockwave, or a
   * damage-over-time aura only needs to work out *which* enemies it hits and how hard —
   * everything that happens to an enemy as a result is already correct here.
   *
   * Callers iterating the enemy array must walk it **backwards**, since a kill splices by
   * index.
   *
   * @param index Index into `getEnemies()`.
   * @param amount Damage to apply.
   * @returns Whether the hit killed, plus the enemy — which stays valid after a kill, so
   *          the caller can react (e.g. the dog dropping its committed target).
   */
  damageEnemy(index: number, amount: number, opts: DamageOptions = {}): DamageResult {
    const enemy = this.enemies[index];

    if (debugRuntime.overlayEnabled) {
      console.log(`[DEBUG] enemy damaged: ${enemy.typeName} ${amount}${opts.crit ? ' CRIT' : ''} (hp:${enemy.health}→${enemy.health - amount})`);
    }

    const killed = enemy.takeDamage(amount);

    // Wakes an unaware enemy. Set by attacks that can land from outside its awareness
    // radius (gunfire, explosions), so being shot from cover still draws aggro.
    if (opts.alert) enemy.alert();

    this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, amount, opts.crit ?? false);
    // Keyed on the enemy id so a rapid second hit re-triggers rather than stacking.
    this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
    if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
      this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
    }

    if (killed) {
      this.killEnemy(index);
      if (debugRuntime.overlayEnabled) {
        const tileX = Math.floor(enemy.centerX / TILE_SIZE);
        const tileY = Math.floor(enemy.centerY / TILE_SIZE);
        console.log(`[DEBUG] enemy killed: ${enemy.typeName} at tile:(${tileX},${tileY})`);
      }
      this.itemSystem?.dropEnemyLoot(enemy);
    }

    return { killed, enemy };
  }

  /**
   * Removes an enemy and its visuals, returning the dead instance.
   *
   * **Private on purpose.** This is the despawn half only — it plays the death sound and
   * tears down the display objects, but drops no loot and shows no damage feedback. It used
   * to be public, and the barbwire damage path called it directly and so silently skipped
   * the loot drop. `damageEnemy` is now the only caller, which is what makes that class of
   * bug unrepresentable. Bulk teardown goes through `clearAll` instead.
   *
   * Callers iterating enemies must walk the array backwards, since this splices by index.
   */
  private killEnemy(index: number): Enemy {
    const enemy = this.enemies[index];
    this.soundSystem.playAt(enemy.typeDef.sounds.deathSound, enemy.centerX, enemy.centerY);
    destroyAgentDisplay(enemy, this.worldContainer, this.animationSystem, [enemy.healthBar]);
    this.enemies.splice(index, 1);
    return enemy;
  }


  private drawHealthBar(enemy: Enemy) {
    const barW = enemy.hitboxW;
    const barH = HEALTH_BAR_HEIGHT;

    drawBar(enemy.healthBar, barW, barH, enemy.healthFraction, HEALTH_BAR_COLORS, 0.5);
    enemy.healthBar.x = enemy.x;
    enemy.healthBar.y = enemy.y - barH - HEALTH_BAR_GAP;
  }

  /**
   * Plays the given animation for the enemy's current facing. `animation` is the base name
   * ('idle', 'run', 'attack'); the per-type animation set is resolved from the type's own
   * sprite folder, so a new enemy type needs no change here.
   */
  private playDirectionalAnimation(enemy: Enemy, animation: string, dt: number) {
    playDirectionalAnimation(this.animationSystem, enemy, enemyAnimPrefix(enemy.typeDef.sprite), animation, dt);
  }

  /** Rolls a fresh idle duration from the configured range. */
  private rollIdleDuration(enemy: Enemy) {
    const [min, max] = ENEMY_AI_CONFIG.idleDuration;
    enemy.idleDuration = min + Math.random() * (max - min);
  }

  private transition(enemy: Enemy, newState: EnemyState) {
    // "Spotting" is the moment an unaware enemy starts chasing. Entering CHASE from
    // ATTACK is just re-closing the gap mid-fight, so it doesn't re-trigger the bark.
    const spotted = newState === EnemyState.CHASE
      && enemy.state !== EnemyState.CHASE
      && enemy.state !== EnemyState.ATTACK;

    if (newState !== EnemyState.ATTACK) enemy.activeAbility = null;
    enemy.state = newState;
    enemy.stateTimer = 0;
    if (newState === EnemyState.CHASE) {
      enemy.chaseWithoutAttackTimer = 0;
    } else {
      enemy.path = null;
      enemy.pathTimer = 0;
      enemy.reposition.remaining = 0;
    }

    if (spotted) {
      triggerAlertIcon(enemy);
      const spotSound = enemy.typeDef.sounds.spotSound ?? DEFAULT_SPOT_SOUND;
      if (spotSound) {
        // Keyed separately from the enemy's other vocalizations — sharing `enemy.id`
        // would let an in-flight spot bark swallow a hurt sound, and vice versa.
        this.soundSystem.playAtOnce(spotSound, enemy.centerX, enemy.centerY, `${enemy.id}-spot`);
      }
    }
  }

  private pickWanderTarget(enemy: Enemy) {
    pickWanderTargetShared(enemy, ENEMY_AI_CONFIG.wanderRange * TILE_SIZE);
  }

  /** Faces the enemy along its dominant axis of travel. */
  private setDirectionFromVelocity(enemy: Enemy, nx: number, ny: number) {
    enemy.direction = facingFromVelocity(nx, ny);
  }

  private moveWithCollision(enemy: Enemy, vx: number, vy: number) {
    moveWithCollision(enemy, vx, vy, this.collisionWorld, this.tileColliderBuf);
  }

  private pickRandomType(): EnemyType {
    return rollWeighted(SPAWN_WEIGHTS);
  }

  /** Every walkable tile in the chunk, excluding tiles occupied by interactables. */
  private getOpenTiles(chunk: MapChunk): { col: number; row: number }[] {
    return getOpenTiles(this.mapSystem, chunk);
  }
}
