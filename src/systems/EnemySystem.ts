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
import { AABB, Physics } from '../components/Physics';
import {
  debugRuntime,
  ALERT_ICON_COLORS,
  ALERT_ICON_COOLDOWN,
  ALERT_ICON_VISIBLE_DURATION,
  HEALTH_BAR_COLORS,
  TILE_SIZE,
} from '../constants';
import { Direction, Enemy, EnemyState } from '../entities/Enemy';
import {
  DEFAULT_SPOT_SOUND,
  Difficulty,
  ENEMY_AI_CONFIG,
  ENEMY_TYPES,
  EnemyType,
  MAX_ENEMY_COUNT,
  SPAWN_WAVE_CONFIG,
  SPAWN_WEIGHTS,
  SpawnWaveConfig,
} from '../entities/EnemyTypes';
import { PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
import { MapChunk, MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';
import { ThrowableSystem } from './ThrowableSystem';

// Spawn sheets are a 10-frame emergence (empty → dirt mound → zombie crawls up).
// Hold the enemy in 'spawning' until the full sequence has played before it
// becomes active, so it can't attack while still climbing out of the ground.
const SPAWN_ANIM_FRAMES = 10;
const SPAWN_ANIM_DURATION = SPAWN_ANIM_FRAMES * FRAME_DURATION;

/** Pixel height of the floating enemy health bar and its gap above the sprite. */
const HEALTH_BAR_HEIGHT = 2;
const HEALTH_BAR_GAP = 1;

/** Pixel footprint of the red "!" spotted icon (3px stem, 1px gap, 2px dot). */
const ALERT_ICON_WIDTH = 3;
const ALERT_ICON_STEM_HEIGHT = 4;
const ALERT_ICON_DOT_HEIGHT = 2;
const ALERT_ICON_HEIGHT = ALERT_ICON_STEM_HEIGHT + 1 + ALERT_ICON_DOT_HEIGHT;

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
 * Flee tuning. A fleeing enemy picks a tile roughly FLEE_DISTANCE_TILES away in the
 * direction opposite the player and A*-paths to it, so it rounds walls instead of
 * grinding into them. Candidates are sampled in a cone around the "away" heading,
 * widening outward, and the first reachable one wins.
 */
const FLEE_DISTANCE_TILES = 8;
const FLEE_CONE_HALF_ANGLE = (100 * Math.PI) / 180 / 2;
/** Angle offsets (fractions of the cone half-angle) tried in order when picking a target. */
const FLEE_ANGLE_SAMPLES = [0, 0.4, -0.4, 0.75, -0.75, 1, -1];
/** Shorter fallback distances tried when the full-distance target is unreachable. */
const FLEE_DISTANCE_FALLBACKS = [1, 0.7, 0.45, 0.25];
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

/** Maps an enemy type's sprite folder to its AnimationSystem set-name prefix. */
function getAnimPrefix(spritePath: string): string {
  if (spritePath.includes('characters/enemy/bloater')) return 'enemy_bloater_';
  if (spritePath.includes('characters/enemy/revenant')) return 'enemy_revenant_';
  return 'enemy_shambler_';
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

  async init() {
    await this.animationSystem.load('enemy_shambler_idle', '/sprites/entities/enemy/shambler/idle.json');
    await this.animationSystem.load('enemy_shambler_run', '/sprites/entities/enemy/shambler/run.json');
    await this.animationSystem.load('enemy_shambler_attack', '/sprites/entities/enemy/shambler/attack.json');
    await this.animationSystem.load('enemy_shambler_spawn', '/sprites/entities/enemy/shambler/spawn.json');
    await this.animationSystem.load('enemy_bloater_idle', '/sprites/entities/enemy/bloater/idle.json');
    await this.animationSystem.load('enemy_bloater_run', '/sprites/entities/enemy/bloater/run.json');
    await this.animationSystem.load('enemy_bloater_attack', '/sprites/entities/enemy/bloater/attack.json');
    await this.animationSystem.load('enemy_bloater_spawn', '/sprites/entities/enemy/bloater/spawn.json');
    await this.animationSystem.load('enemy_revenant_idle', '/sprites/entities/enemy/revenant/idle.json');
    await this.animationSystem.load('enemy_revenant_run', '/sprites/entities/enemy/revenant/run.json');
    await this.animationSystem.load('enemy_revenant_attack', '/sprites/entities/enemy/revenant/attack.json');
    await this.animationSystem.load('enemy_revenant_spawn', '/sprites/entities/enemy/revenant/spawn.json');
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

    const shuffled = spawnPool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    for (let i = 0; i < spawnCount; i++) {
      const tile = shuffled[i];
      this.spawnSingleEnemy(tile.col, tile.row);
    }
  }

  private spawnSingleEnemy(col: number, row: number) {
    const typeName = this.pickRandomType();
    const typeDef = ENEMY_TYPES[typeName];
    const id = `enemy_${this.nextId++}`;
    const enemy = new Enemy(id, typeName, typeDef, col * TILE_SIZE, row * TILE_SIZE);

    const prefix = getAnimPrefix(typeDef.sprite);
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
    this.drawAlertIcon(enemy);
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
    const playerCX = playerState.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = playerState.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const currentChunk = this.mapSystem.getChunk(playerState.currentMap);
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
        // Sits above the health bar so the two never overlap when both are up.
        enemy.alertIcon.x = enemy.x + enemy.hitboxW / 2 - ALERT_ICON_WIDTH / 2;
        enemy.alertIcon.y = enemy.y - ALERT_ICON_HEIGHT - HEALTH_BAR_HEIGHT - HEALTH_BAR_GAP * 2;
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

    if (!this.playerDead) {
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
    if (!this.playerDead) {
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

    const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
    if (dist > awareness) {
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

    this.tryGrenadeThrow(enemy, dt, playerCX, playerCY);

    enemy.pathTimer += dt;
    const currentChunk = this.mapSystem.getChunk(gameStore.getState().currentMap);

    if ((enemy.path === null || enemy.pathTimer >= ENEMY_AI_CONFIG.pathRecalcInterval) && currentChunk) {
      enemy.pathTimer = 0;
      const enemyCol = Math.floor(enemy.centerX / TILE_SIZE);
      const enemyRow = Math.floor(enemy.centerY / TILE_SIZE);
      const playerCol = Math.floor(playerCX / TILE_SIZE);
      const playerRow = Math.floor(playerCY / TILE_SIZE);

      const solidGrid = this.mapSystem.getSolidGrid(currentChunk);
      const gridWidth = currentChunk.width;
      const blockedTiles = new Set<number>();
      for (const c of colliders) {
        const tCol = Math.floor(c.x / TILE_SIZE);
        const tRow = Math.floor(c.y / TILE_SIZE);
        blockedTiles.add(tRow * gridWidth + tCol);
      }
      enemy.path = findPath(
        enemyCol, enemyRow, playerCol, playerRow,
        currentChunk.width, currentChunk.height,
        (col, row) => solidGrid[row * gridWidth + col] === 1 || blockedTiles.has(row * gridWidth + col),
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

    enemy.wobbleTimer += dt;
    if (enemy.wobbleTimer >= FLEE_JITTER_INTERVAL) {
      enemy.wobbleTimer = 0;
      enemy.wobbleAngle = (Math.random() - 0.5) * 2 * FLEE_JITTER_MAX_ANGLE;
    }
    const cos = Math.cos(enemy.wobbleAngle);
    const sin = Math.sin(enemy.wobbleAngle);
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
    enemy.fleeStuckTimer += dt;
    if (enemy.fleeStuckTimer >= FLEE_STUCK_TIMEOUT) {
      const travelled = Math.hypot(enemy.x - enemy.fleeLastX, enemy.y - enemy.fleeLastY);
      enemy.fleeStuckTimer = 0;
      enemy.fleeLastX = enemy.x;
      enemy.fleeLastY = enemy.y;
      if (travelled < FLEE_STUCK_MIN_TRAVEL) this.pickFleeTarget(enemy, colliders);
    }
  }

  /**
   * Picks and paths to an escape tile: samples angles in a cone pointing away from the
   * player (straight-back first, then progressively wider), at the full flee distance
   * then shorter fallbacks, and takes the first candidate A* can actually reach.
   */
  private pickFleeTarget(enemy: Enemy, colliders: AABB[]) {
    enemy.path = null;
    enemy.fleeTargetCol = -1;
    enemy.fleeTargetRow = -1;
    enemy.fleeStuckTimer = 0;
    enemy.fleeLastX = enemy.x;
    enemy.fleeLastY = enemy.y;

    const chunk = this.mapSystem.getChunk(gameStore.getState().currentMap);
    if (!chunk) return;

    const playerState = gameStore.getState();
    const playerCX = playerState.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = playerState.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const awayAngle = Math.atan2(enemy.centerY - playerCY, enemy.centerX - playerCX);

    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    const gridWidth = chunk.width;
    const blockedTiles = new Set<number>();
    for (const c of colliders) {
      blockedTiles.add(Math.floor(c.y / TILE_SIZE) * gridWidth + Math.floor(c.x / TILE_SIZE));
    }
    const isSolid = (col: number, row: number) =>
      solidGrid[row * gridWidth + col] === 1 || blockedTiles.has(row * gridWidth + col);

    const startCol = Math.floor(enemy.centerX / TILE_SIZE);
    const startRow = Math.floor(enemy.centerY / TILE_SIZE);
    // Break ties between the mirrored samples so enemies don't all veer the same way.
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
          enemy.path = path;
          enemy.fleeTargetCol = col;
          enemy.fleeTargetRow = row;
          return;
        }
      }
    }
  }

  private tryGrenadeThrow(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    const cfg = enemy.typeDef.grenadeConfig;
    if (!cfg || enemy.grenadeCount <= 0 || !this.throwableSystem) return;

    enemy.grenadeThrowTimer += dt;
    if (enemy.grenadeThrowTimer < enemy.grenadeNextThrowDelay) return;

    if (!this.hasLineOfSight(enemy.centerX, enemy.centerY, playerCX, playerCY)) return;

    enemy.grenadeThrowTimer = 0;
    enemy.grenadeCount--;
    const { throwIntervalMin, throwIntervalMax } = cfg;
    enemy.grenadeNextThrowDelay = throwIntervalMin + Math.random() * (throwIntervalMax - throwIntervalMin);

    const offsetRadius = cfg.accuracyRadius * TILE_SIZE;
    const angle = Math.random() * Math.PI * 2;
    const scatter = Math.random() * offsetRadius;
    const targetX = playerCX + Math.cos(angle) * scatter;
    const targetY = playerCY + Math.sin(angle) * scatter;

    const meta = {
      attackStat: cfg.damage,
      _blastRadius: cfg.blastRadius,
      _fuseTimer: cfg.fuseTimer,
      _throwRange: cfg.throwRange,
      _throwSpeed: cfg.throwSpeed,
      _sprite: 'grenade',
    };

    this.throwableSystem.spawnGrenade(enemy.centerX, enemy.centerY, targetX, targetY, meta);
  }

  private hasLineOfSight(fromX: number, fromY: number, toX: number, toY: number): boolean {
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
    let d = 0;
    while (d < totalDist) {
      d += step;
      const col = Math.floor((fromX + dirX * d) / TILE_SIZE);
      const row = Math.floor((fromY + dirY * d) / TILE_SIZE);
      if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) return false;
      if (solidGrid[row * gridWidth + col] === 1) return false;
    }
    return true;
  }

  /**
   * Removes an enemy and its visuals, returning the dead instance so the caller can
   * roll its loot. Callers iterating enemies must walk the array backwards, since
   * this splices by index.
   */
  killEnemy(index: number): Enemy {
    const enemy = this.enemies[index];
    this.soundSystem.playAt(enemy.typeDef.sounds.deathSound, enemy.centerX, enemy.centerY);
    this.worldContainer.removeChild(enemy.sprite);
    if (enemy.debugBox) { this.worldContainer.removeChild(enemy.debugBox); debugRuntime.deregister(enemy.debugBox); }
    if (enemy.debugRadius) { this.worldContainer.removeChild(enemy.debugRadius); debugRuntime.deregister(enemy.debugRadius); }
    this.worldContainer.removeChild(enemy.healthBar);
    this.worldContainer.removeChild(enemy.alertIcon);
    this.enemies.splice(index, 1);
    return enemy;
  }

  /**
   * Draws the mini pixel-art "!" once at construction — the shape never changes, only
   * its visibility and position, so there's no need to redraw it per frame.
   */
  private drawAlertIcon(enemy: Enemy) {
    const dotY = ALERT_ICON_STEM_HEIGHT + 1;
    enemy.alertIcon.clear();
    enemy.alertIcon.rect(0, 0, ALERT_ICON_WIDTH, ALERT_ICON_STEM_HEIGHT).fill({ color: ALERT_ICON_COLORS.fill });
    enemy.alertIcon.rect(0.5, dotY, ALERT_ICON_WIDTH - 1, ALERT_ICON_DOT_HEIGHT).fill({ color: ALERT_ICON_COLORS.fill });
    enemy.alertIcon.rect(0, 0, ALERT_ICON_WIDTH, ALERT_ICON_STEM_HEIGHT).stroke({ color: ALERT_ICON_COLORS.border, width: 0.5 });
    enemy.alertIcon.rect(0.5, dotY, ALERT_ICON_WIDTH - 1, ALERT_ICON_DOT_HEIGHT).stroke({ color: ALERT_ICON_COLORS.border, width: 0.5 });
  }

  private drawHealthBar(enemy: Enemy) {
    const barW = enemy.hitboxW;
    const barH = HEALTH_BAR_HEIGHT;
    const healthFraction = Math.max(0, enemy.health / enemy.typeDef.stats.health);
    const fillW = barW * healthFraction;

    enemy.healthBar.clear();
    enemy.healthBar.rect(0, 0, barW, barH).fill({ color: HEALTH_BAR_COLORS.background });
    if (fillW > 0) {
      enemy.healthBar.rect(0, 0, fillW, barH).fill({ color: HEALTH_BAR_COLORS.fill });
    }
    enemy.healthBar.rect(0, 0, barW, barH).stroke({ color: HEALTH_BAR_COLORS.border, width: 0.5 });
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
    const prefix = getAnimPrefix(enemy.typeDef.sprite);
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
    if (Math.abs(nx) > Math.abs(ny)) {
      enemy.direction = nx > 0 ? Direction.RIGHT : Direction.LEFT;
    } else {
      enemy.direction = ny > 0 ? Direction.DOWN : Direction.UP;
    }
  }

  private moveWithCollision(enemy: Enemy, vx: number, vy: number, colliders: AABB[]) {
    const box: AABB = { x: enemy.x, y: enemy.y, width: enemy.hitboxW, height: enemy.hitboxH };
    // Static tile colliders in the swept box, padded a tile so a fast step can't tunnel.
    // `colliders` holds only the dynamic interactable colliders passed down from update().
    const tileColliders = this.currentChunkRef
      ? this.mapSystem.getCollidersInRect(
          this.currentChunkRef,
          Math.min(enemy.x, enemy.x + vx) - TILE_SIZE,
          Math.min(enemy.y, enemy.y + vy) - TILE_SIZE,
          enemy.hitboxW + Math.abs(vx) + TILE_SIZE * 2,
          enemy.hitboxH + Math.abs(vy) + TILE_SIZE * 2,
          this.tileColliderBuf,
        )
      : [];
    const resolved = Physics.resolveCollision(box, { x: vx, y: vy }, tileColliders, colliders);
    enemy.x += resolved.x;
    enemy.y += resolved.y;
  }

  /** Flips the sprite horizontally for left-facing enemies (no dedicated left art). */
  private applyMirror(enemy: Enemy) {
    enemy.sprite.scale.x = enemy.direction === Direction.LEFT ? -1 : 1;
    enemy.sprite.anchor.x = enemy.direction === Direction.LEFT ? 1 : 0;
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
          if (layer.data[idx] && this.mapSystem.isTileSolid(layer.data[idx])) {
            solid = true;
            break;
          }
        }
        if (!solid) open.push({ col, row });
      }
    }
    return open;
  }
}
