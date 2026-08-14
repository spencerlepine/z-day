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
import { findPath } from '../components/Pathfinding';
import { AABB } from '../components/Physics';
import {
  debugRuntime,
  ALERT_ICON_COOLDOWN,
  ALERT_ICON_VISIBLE_DURATION,
  HEALTH_BAR_COLORS,
  TILE_SIZE,
} from '../constants';
import { drawAlertIcon, positionAlertIcon } from './AlertIcon';
import { Direction, Enemy, EnemyState } from '../entities/Enemy';
import { isHiddenFrom } from './PlayerCamouflage';
import {
  DEFAULT_SPOT_SOUND,
  Difficulty,
  ENEMY_AI_CONFIG,
  ENEMY_TYPES,
  enemyAnimPrefix,
  enemySpriteFolders,
  EnemyGrenadeConfig,
  EnemyType,
  MAX_ENEMY_COUNT,
  SPAWN_WAVE_CONFIG,
  SPAWN_WEIGHTS,
  SpawnWaveConfig,
} from '../entities/EnemyTypes';
import { PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
import { player } from '../entities/Player';
import { gameStore } from '../state/gameStore';
import {
  applyDirectionalMirror,
  buildIsSolid,
  facingFromVelocity,
  getOpenTiles,
  moveWithCollision,
  pickFleeRoute,
  shuffled,
} from './AiShared';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { drawBar } from './BarRenderer';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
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
  private camera: Camera;
  private soundSystem: SoundSystem;
  private worldContainer: Container;
  private bloodSystem: BloodSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private damageNumbers: DamageNumberSystem | null = null;
  private itemSystem: ItemSystem | null = null;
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
    camera: Camera,
    soundSystem: SoundSystem,
    worldContainer: Container,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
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
    for (const folder of enemySpriteFolders()) {
      const prefix = enemyAnimPrefix(folder);
      for (const anim of ENEMY_ANIMATIONS) {
        await this.animationSystem.load(`${prefix}${anim}`, `${folder}${anim}.json`);
      }
    }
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

    const awarenessRadius = typeDef.stats.awarenessRadius * TILE_SIZE;
    enemy.debugRadius = new Graphics();
    enemy.debugRadius.circle(enemy.hitboxW / 2, enemy.hitboxH / 2, awarenessRadius);
    enemy.debugRadius.stroke({ color: 0xffff00, width: 0.5, alpha: 0.3 });
    enemy.debugRadius.circle(enemy.hitboxW / 2, enemy.hitboxH / 2, typeDef.stats.attackRadius * TILE_SIZE);
    enemy.debugRadius.stroke({ color: 0xff0000, width: 0.5, alpha: 0.5 });
    enemy.debugRadius.x = enemy.x;
    enemy.debugRadius.y = enemy.y;
    this.worldContainer.addChild(enemy.debugRadius);
    debugRuntime.register(enemy.debugRadius);

    enemy.debugBox = new Graphics();
    enemy.debugBox.rect(0, 0, enemy.hitboxW, enemy.hitboxH);
    enemy.debugBox.stroke({ color: 0xff0000, width: 0.5 });
    enemy.debugBox.x = enemy.x;
    enemy.debugBox.y = enemy.y;
    this.worldContainer.addChild(enemy.debugBox);
    debugRuntime.register(enemy.debugBox);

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
      this.worldContainer.removeChild(enemy.sprite);
      if (enemy.debugBox) { this.worldContainer.removeChild(enemy.debugBox); debugRuntime.deregister(enemy.debugBox); }
      if (enemy.debugRadius) { this.worldContainer.removeChild(enemy.debugRadius); debugRuntime.deregister(enemy.debugRadius); }
      this.worldContainer.removeChild(enemy.healthBar);
      this.worldContainer.removeChild(enemy.alertIcon);
      this.animationSystem.reset(enemy.id);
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
   * `extraColliders` carries dynamic obstacles (interactables, placed objects) that
   * enemies should path around and collide with, in addition to solid tiles.
   */
  update(dt: number, extraColliders?: AABB[]) {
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

    const playerState = gameStore.getState();
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    // Only the dynamic (interactable) colliders are threaded through AI. Static tile
    // colliders are queried per-enemy in moveWithCollision via a broadphase, so we no
    // longer hand every enemy the full ~600-tile list each frame.
    const colliders = extraColliders && extraColliders.length > 0 ? extraColliders : [];

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];

      if (!this.isNearCamera(enemy)) continue;

      if (enemy.attackCooldownTimer > 0) {
        enemy.attackCooldownTimer -= dt;
      }

      switch (enemy.state) {
        case EnemyState.SPAWNING:
          this.updateSpawning(enemy, dt);
          break;
        case EnemyState.IDLE:
          this.updateIdle(enemy, dt, playerCX, playerCY);
          break;
        case EnemyState.WANDER:
          this.updateWander(enemy, dt, playerCX, playerCY, colliders);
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
      enemy.sprite.x = enemy.x - enemy.hitboxOffsetX;
      enemy.sprite.y = enemy.y - enemy.hitboxOffsetY;
      if (enemy.debugBox) {
        enemy.debugBox.x = enemy.x;
        enemy.debugBox.y = enemy.y;
      }
      if (enemy.debugRadius) {
        enemy.debugRadius.x = enemy.x;
        enemy.debugRadius.y = enemy.y;
      }

      if (enemy.healthBarTimer > 0) {
        enemy.healthBarTimer -= dt;
        this.drawHealthBar(enemy);
        enemy.healthBar.visible = true;
      } else {
        enemy.healthBar.visible = false;
      }

      if (enemy.alertIconCooldown > 0) enemy.alertIconCooldown -= dt;
      if (enemy.alertIconTimer > 0) {
        enemy.alertIconTimer -= dt;
        // Clears the health bar so the two never overlap when both are up.
        positionAlertIcon(enemy.alertIcon, enemy.x, enemy.y, enemy.hitboxW, HEALTH_BAR_HEIGHT + HEALTH_BAR_GAP * 2);
        enemy.alertIcon.visible = true;
      } else {
        enemy.alertIcon.visible = false;
      }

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
      const dist = this.distTo(enemy, playerCX, playerCY);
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

  private updateWander(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    if (!this.playerDead && !isHiddenFrom(enemy.typeName)) {
      const dist = this.distTo(enemy, playerCX, playerCY);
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
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt, colliders);
    this.playDirectionalAnimation(enemy, 'run', dt);
    this.tickWalkSound(enemy, dt);
  }

  private updateChase(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    const dist = this.distTo(enemy, playerCX, playerCY);
    const isRangedOnly = enemy.typeDef.rangedOnly && enemy.typeDef.grenadeConfig;
    const isPassive = enemy.typeDef.passive;
    const stopRange = isPassive
      ? (enemy.typeDef.passiveStopDistance ?? 2.5) * TILE_SIZE
      : isRangedOnly
        ? enemy.typeDef.grenadeConfig!.throwRange * TILE_SIZE
        : enemy.typeDef.stats.attackRadius * TILE_SIZE;

    if (isPassive && dist <= stopRange) {
      enemy.fleeTimer = enemy.typeDef.passivePauseDuration ?? 1.5;
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    if (!isRangedOnly && !isPassive && dist <= stopRange && enemy.attackCooldownTimer <= 0) {
      enemy.chaseWithoutAttackTimer = 0;
      this.transition(enemy, EnemyState.ATTACK);
      return;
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
      this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt, colliders);
      this.playDirectionalAnimation(enemy, 'run', dt);
      this.tickWalkSound(enemy, dt);
      return;
    }

    this.tryGrenadeThrow(enemy, dt, playerCX, playerCY, colliders);

    // A thrower mid-shuffle owns its own movement — skip pathing for this frame so the
    // two don't fight over the velocity.
    if (isRangedOnly && enemy.grenadeRepositionRemaining > 0) {
      this.updateGrenadeReposition(enemy, dt, colliders);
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

    let targetX = playerCX;
    let targetY = playerCY;

    if (enemy.path && enemy.path.length > 0) {
      const nextWaypoint = enemy.path[0];
      targetX = nextWaypoint.col * TILE_SIZE + TILE_SIZE / 2;
      targetY = nextWaypoint.row * TILE_SIZE + TILE_SIZE / 2;

      const waypointDx = targetX - enemy.centerX;
      const waypointDy = targetY - enemy.centerY;
      if (Math.abs(waypointDx) < WAYPOINT_ARRIVAL_TOLERANCE && Math.abs(waypointDy) < WAYPOINT_ARRIVAL_TOLERANCE) {
        enemy.path.shift();
      }
    }

    const dx = targetX - enemy.centerX;
    const dy = targetY - enemy.centerY;
    const len = Math.sqrt(dx * dx + dy * dy);
    const arrivalTolerance = isRangedOnly ? stopRange : CHASE_ARRIVAL_TOLERANCE;
    if (len < arrivalTolerance) {
      this.playDirectionalAnimation(enemy, 'idle', dt);
      return;
    }

    const speed = enemy.typeDef.stats.speed * TILE_SIZE;
    let nx = dx / len;
    let ny = dy / len;

    enemy.wobbleTimer += dt;
    if (enemy.wobbleTimer >= WOBBLE_INTERVAL) {
      enemy.wobbleTimer = 0;
      enemy.wobbleAngle = (Math.random() - 0.5) * 2 * WOBBLE_MAX_ANGLE;
    }
    const cos = Math.cos(enemy.wobbleAngle);
    const sin = Math.sin(enemy.wobbleAngle);
    const wnx = nx * cos - ny * sin;
    const wny = nx * sin + ny * cos;
    nx = wnx;
    ny = wny;

    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt, colliders);
    this.playDirectionalAnimation(enemy, 'run', dt);
    this.tickWalkSound(enemy, dt);
  }

  private updateAttack(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    enemy.stateTimer += dt;

    this.playDirectionalAnimation(enemy, 'attack', dt);

    // Damage lands a moment into the swing, then the enemy always returns to chase —
    // the cooldown check means a swing on cooldown is a whiff, not a free hit.
    if (enemy.stateTimer >= ENEMY_AI_CONFIG.attackWindup) {
      if (enemy.attackCooldownTimer <= 0) {
        gameStore.getState().modifyHealth(-enemy.typeDef.stats.attack);
        this.soundSystem.playAt(enemy.typeDef.sounds.attackSound, enemy.centerX, enemy.centerY);
        this.soundSystem.play(PLAYER_SOUNDS.hurtSound);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnPlayer(playerCX, playerCY);
        }
        this.damageNumbers?.spawnOnPlayer(playerCX, playerCY, enemy.typeDef.stats.attack);
        enemy.attackCooldownTimer = enemy.typeDef.stats.attackCooldown;
      }
      this.transition(enemy, EnemyState.CHASE);
    }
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

    const waypoint = enemy.path[0];
    const targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
    const targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;
    const dx = targetX - enemy.centerX;
    const dy = targetY - enemy.centerY;
    if (Math.abs(dx) < WAYPOINT_ARRIVAL_TOLERANCE && Math.abs(dy) < WAYPOINT_ARRIVAL_TOLERANCE) {
      enemy.path.shift();
      if (enemy.path.length === 0) this.pickFleeTarget(enemy, colliders);
      return;
    }

    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    let nx = dx / len;
    let ny = dy / len;

    // Flee uses the dedicated jitter pair, not the chase `wobble*` fields. Sharing them
    // meant a flee left a stale deflection behind that the next chase inherited until its
    // own interval elapsed — the dog already kept the two separate.
    enemy.jitterTimer += dt;
    if (enemy.jitterTimer >= FLEE_JITTER_INTERVAL) {
      enemy.jitterTimer = 0;
      enemy.jitterAngle = (Math.random() - 0.5) * 2 * FLEE_JITTER_MAX_ANGLE;
    }
    const cos = Math.cos(enemy.jitterAngle);
    const sin = Math.sin(enemy.jitterAngle);
    const jnx = nx * cos - ny * sin;
    const jny = nx * sin + ny * cos;
    nx = jnx;
    ny = jny;

    const speed = enemy.typeDef.stats.speed * TILE_SIZE * FLEE_SPEED_FACTOR;
    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * speed * dt, ny * speed * dt, colliders);
    this.playDirectionalAnimation(enemy, 'run', dt);
    this.tickWalkSound(enemy, dt);

    // Jitter (or a corner) can wedge the enemy against geometry the path assumed clear.
    // If it barely moves for a moment, re-path to a new escape tile.
    enemy.stuckTimer += dt;
    if (enemy.stuckTimer >= FLEE_STUCK_TIMEOUT) {
      const travelled = Math.hypot(enemy.x - enemy.stuckLastX, enemy.y - enemy.stuckLastY);
      enemy.stuckTimer = 0;
      enemy.stuckLastX = enemy.x;
      enemy.stuckLastY = enemy.y;
      if (travelled < FLEE_STUCK_MIN_TRAVEL) this.pickFleeTarget(enemy, colliders);
    }
  }

  /** Points the enemy at a fresh escape tile away from the player (see AiShared). */
  private pickFleeTarget(enemy: Enemy, colliders: AABB[]) {
    enemy.path = null;
    enemy.fleeTargetCol = -1;
    enemy.fleeTargetRow = -1;
    enemy.stuckTimer = 0;
    enemy.stuckLastX = enemy.x;
    enemy.stuckLastY = enemy.y;

    const chunk = this.mapSystem.getChunk(gameStore.getState().currentMap);
    if (!chunk) return;

    const playerState = gameStore.getState();
    const playerCX = player.centerX;
    const playerCY = player.centerY;

    const isSolid = buildIsSolid(this.mapSystem, chunk, colliders);
    const target = pickFleeRoute(enemy, chunk, isSolid, playerCX, playerCY);
    if (target) {
      enemy.fleeTargetCol = target.col;
      enemy.fleeTargetRow = target.row;
    }
  }

  private tryGrenadeThrow(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    const cfg = enemy.typeDef.grenadeConfig;
    if (!cfg || enemy.grenadeCount <= 0 || !this.throwableSystem) return;

    // Never throw while shuffling — the cooldown only ticks once the enemy is planted.
    if (enemy.grenadeRepositionRemaining > 0) return;

    enemy.grenadeThrowTimer += dt;
    if (enemy.grenadeThrowTimer < enemy.grenadeNextThrowDelay) return;

    // Roll the scattered aim point *before* the sight check: the grenade flies to this
    // point, not to the player, so an off-axis throw is the one that has to be clear.
    // Re-rolled on the next frame if it isn't, since the cooldown stays elapsed.
    const offsetRadius = cfg.accuracyRadius * TILE_SIZE;
    const angle = Math.random() * Math.PI * 2;
    const scatter = Math.random() * offsetRadius;
    const targetX = playerCX + Math.cos(angle) * scatter;
    const targetY = playerCY + Math.sin(angle) * scatter;

    // Swept at the throwable's own half-extent so the check matches how the grenade
    // collides in flight, rather than clearing a gap the 8x8 box can't fit through.
    const clearance = THROWABLE_HITBOX / 2;
    if (!this.hasLineOfSight(enemy.centerX, enemy.centerY, targetX, targetY, colliders, clearance)) return;

    enemy.grenadeThrowTimer = 0;
    enemy.grenadeCount--;
    const { throwIntervalMin, throwIntervalMax } = cfg;
    enemy.grenadeNextThrowDelay = throwIntervalMin + Math.random() * (throwIntervalMax - throwIntervalMin);

    const meta = {
      attackStat: cfg.damage,
      _blastRadius: cfg.blastRadius,
      _fuseTimer: cfg.fuseTimer,
      _throwRange: cfg.throwRange,
      _throwSpeed: cfg.throwSpeed,
      _sprite: 'grenade',
    };

    this.throwableSystem.spawnGrenade(enemy.centerX, enemy.centerY, targetX, targetY, meta);

    this.rollGrenadeReposition(enemy, cfg, playerCX, playerCY);
  }

  /**
   * Picks the short shuffle the thrower takes after a throw — either straight at the
   * player or off in a random direction — so it reads as repositioning rather than
   * standing in one spot lobbing grenades.
   */
  private rollGrenadeReposition(enemy: Enemy, cfg: EnemyGrenadeConfig, playerCX: number, playerCY: number) {
    const { repositionDistanceMin, repositionDistanceMax, repositionTowardPlayerChance } = cfg;
    const distTiles = repositionDistanceMin + Math.random() * (repositionDistanceMax - repositionDistanceMin);
    enemy.grenadeRepositionRemaining = distTiles * TILE_SIZE;

    let angle: number;
    if (Math.random() < repositionTowardPlayerChance) {
      angle = Math.atan2(playerCY - enemy.centerY, playerCX - enemy.centerX);
    } else {
      angle = Math.random() * Math.PI * 2;
    }
    enemy.grenadeRepositionDirX = Math.cos(angle);
    enemy.grenadeRepositionDirY = Math.sin(angle);
  }

  /**
   * Walks out the rolled shuffle a frame at a time. A wall that eats the step ends the
   * shuffle early (via the no-progress check) so the enemy plants and throws again
   * instead of grinding into geometry.
   */
  private updateGrenadeReposition(enemy: Enemy, dt: number, colliders: AABB[]) {
    const cfg = enemy.typeDef.grenadeConfig!;
    const speed = enemy.typeDef.stats.speed * TILE_SIZE * cfg.repositionSpeedFactor;
    const step = Math.min(speed * dt, enemy.grenadeRepositionRemaining);
    const nx = enemy.grenadeRepositionDirX;
    const ny = enemy.grenadeRepositionDirY;

    const beforeX = enemy.x;
    const beforeY = enemy.y;
    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, nx * step, ny * step, colliders);
    this.playDirectionalAnimation(enemy, 'run', dt);
    this.tickWalkSound(enemy, dt);

    const travelled = Math.hypot(enemy.x - beforeX, enemy.y - beforeY);
    if (travelled < step * REPOSITION_BLOCKED_FRACTION) {
      enemy.grenadeRepositionRemaining = 0;
      return;
    }
    enemy.grenadeRepositionRemaining -= travelled;
  }

  /**
   * Whether a straight line from (fromX,fromY) to (toX,toY) is clear of solid tiles and,
   * when `colliders` is supplied, of interactable objects too.
   *
   * Throwers must pass the colliders: a grenade stops on crates and chests just as it does
   * on walls, so a tiles-only check would clear the throw and the grenade would detonate at
   * the enemy's own feet. Sampling every 4px, a worst-case awareness radius of ~8 tiles is
   * ~32 samples — and only for an enemy whose throw cooldown has already elapsed, so this
   * runs rarely rather than per-enemy per-frame.
   *
   * `halfExtent` sweeps a corridor that wide instead of a zero-width line, so a caller can
   * ask the question the way the moving thing actually collides. A grenade travels as an
   * 8x8 AABB, and a hairline ray happily threads past a chest corner that the box then
   * catches a few pixels later — which is how a throw ended up detonating at the thrower's
   * own feet.
   */
  private hasLineOfSight(
    fromX: number, fromY: number, toX: number, toY: number,
    colliders?: AABB[], halfExtent = 0,
  ): boolean {
    const chunk = this.mapSystem.getChunk(gameStore.getState().currentMap);
    if (!chunk) return false;
    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    const gridWidth = chunk.width;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const totalDist = Math.sqrt(dx * dx + dy * dy);
    if (totalDist === 0) return true;
    const dirX = dx / totalDist;
    const dirY = dy / totalDist;
    const step = 4;

    // Corners of the swept box plus its center. Sub-tile colliders mean a center-only
    // test can miss a wall the box is already overlapping.
    const offsets: Array<[number, number]> = halfExtent > 0
      ? [[0, 0], [-halfExtent, -halfExtent], [halfExtent, -halfExtent], [-halfExtent, halfExtent], [halfExtent, halfExtent]]
      : [[0, 0]];

    let d = 0;
    while (d < totalDist) {
      d += step;
      const cx = fromX + dirX * d;
      const cy = fromY + dirY * d;
      for (const [ox, oy] of offsets) {
        const rx = cx + ox;
        const ry = cy + oy;
        const col = Math.floor(rx / TILE_SIZE);
        const row = Math.floor(ry / TILE_SIZE);
        if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) return false;
        if (solidGrid[row * gridWidth + col] === 1) return false;
        if (colliders) {
          for (const c of colliders) {
            if (rx >= c.x && rx < c.x + c.width && ry >= c.y && ry < c.y + c.height) return false;
          }
        }
      }
    }
    return true;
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
    this.worldContainer.removeChild(enemy.sprite);
    if (enemy.debugBox) { this.worldContainer.removeChild(enemy.debugBox); debugRuntime.deregister(enemy.debugBox); }
    if (enemy.debugRadius) { this.worldContainer.removeChild(enemy.debugRadius); debugRuntime.deregister(enemy.debugRadius); }
    this.worldContainer.removeChild(enemy.healthBar);
    this.worldContainer.removeChild(enemy.alertIcon);
    // Enemy ids are unique per spawn and never reused, so the animation state must be
    // released or AnimationSystem.states grows for the life of the session.
    this.animationSystem.reset(enemy.id);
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
   * Plays the given animation for the enemy's current facing and applies the
   * resulting frame plus the left-facing mirror. `animation` is the base name
   * ('idle', 'run', 'attack') — the direction suffix and per-type set are resolved
   * here, since left reuses the mirrored right-facing art.
   */
  private playDirectionalAnimation(enemy: Enemy, animation: string, dt: number) {
    const prefix = enemyAnimPrefix(enemy.typeDef.sprite);
    const lookupDir = enemy.direction === Direction.LEFT ? Direction.RIGHT : enemy.direction;
    this.animationSystem.play(enemy.id, `${animation}_${lookupDir}`, `${prefix}${animation}`);
    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
    this.applyMirror(enemy);
  }

  /** Plays a footstep on the shared interval, if this enemy type has a walk sound. */
  private tickWalkSound(enemy: Enemy, dt: number) {
    if (!enemy.typeDef.sounds.walkSound) return;
    enemy.walkSoundTimer += dt;
    if (enemy.walkSoundTimer >= ENEMY_AI_CONFIG.walkSoundInterval) {
      enemy.walkSoundTimer = 0;
      this.soundSystem.playAt(enemy.typeDef.sounds.walkSound, enemy.centerX, enemy.centerY);
    }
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

    enemy.state = newState;
    enemy.stateTimer = 0;
    if (newState === EnemyState.CHASE) {
      enemy.chaseWithoutAttackTimer = 0;
    } else {
      enemy.path = null;
      enemy.pathTimer = 0;
      enemy.grenadeRepositionRemaining = 0;
    }

    if (spotted) {
      if (enemy.alertIconCooldown <= 0) {
        enemy.alertIconTimer = ALERT_ICON_VISIBLE_DURATION;
        enemy.alertIconCooldown = ALERT_ICON_COOLDOWN;
      }
      const spotSound = enemy.typeDef.sounds.spotSound ?? DEFAULT_SPOT_SOUND;
      if (spotSound) {
        // Keyed separately from the enemy's other vocalizations — sharing `enemy.id`
        // would let an in-flight spot bark swallow a hurt sound, and vice versa.
        this.soundSystem.playAtOnce(spotSound, enemy.centerX, enemy.centerY, `${enemy.id}-spot`);
      }
    }
  }

  private distTo(enemy: Enemy, px: number, py: number): number {
    const dx = px - enemy.centerX;
    const dy = py - enemy.centerY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private pickWanderTarget(enemy: Enemy) {
    const range = ENEMY_AI_CONFIG.wanderRange * TILE_SIZE;
    enemy.wanderTargetX = enemy.x + (Math.random() * 2 - 1) * range;
    enemy.wanderTargetY = enemy.y + (Math.random() * 2 - 1) * range;
  }

  /** Faces the enemy along its dominant axis of travel. */
  private setDirectionFromVelocity(enemy: Enemy, nx: number, ny: number) {
    enemy.direction = facingFromVelocity(nx, ny);
  }

  private moveWithCollision(enemy: Enemy, vx: number, vy: number, colliders: AABB[]) {
    // `colliders` holds only the dynamic interactable colliders passed down from
    // update(); static tile colliders are broadphase-queried inside the helper.
    moveWithCollision(enemy, vx, vy, this.mapSystem, this.currentChunkRef, colliders, this.tileColliderBuf);
  }

  /** Flips the sprite horizontally for left-facing enemies (no dedicated left art). */
  private applyMirror(enemy: Enemy) {
    applyDirectionalMirror(enemy.sprite, enemy.direction);
  }

  /**
   * Performance cull — enemies well off-screen are skipped entirely. The margin is a
   * full viewport width on each side so off-screen enemies keep closing in on the
   * player rather than freezing until they pop into view.
   */
  private isNearCamera(enemy: Enemy): boolean {
    const margin = this.camera.viewportWidth;
    return this.camera.isVisible(enemy.x - margin, enemy.y - margin, enemy.hitboxW + margin * 2, enemy.hitboxH + margin * 2);
  }

  private pickRandomType(): EnemyType {
    const r = Math.random();
    let cumulative = 0;
    for (const entry of SPAWN_WEIGHTS) {
      cumulative += entry.weight;
      if (r <= cumulative) return entry.type;
    }
    return SPAWN_WEIGHTS[0].type;
  }

  /** Every walkable tile in the chunk, excluding tiles occupied by interactables. */
  private getOpenTiles(chunk: MapChunk): { col: number; row: number }[] {
    return getOpenTiles(this.mapSystem, chunk);
  }
}
