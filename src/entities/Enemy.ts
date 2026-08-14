/**
 * Enemy — runtime instance of a spawned enemy entity.
 *
 * Holds mutable per-instance state (position, health, AI timers, path cache).
 * Hitbox dimensions are read from the EnemyTypeDef stats at construction.
 * Visual state (sprite, debug overlays, health bar) is managed by EnemySystem.
 */
import { ColorMatrixFilter, Graphics, Sprite } from 'pixi.js';
import { HEALTH_BAR_VISIBLE_DURATION } from '../constants';
import { Direction as DirectionEnum } from './Direction';
import { ENEMY_AI_CONFIG, EnemyType, EnemyTypeDef } from './EnemyTypes';

export enum EnemyState {
  SPAWNING = 'spawning',
  IDLE = 'idle',
  WANDER = 'wander',
  CHASE = 'chase',
  ATTACK = 'attack',
  FLEE = 'flee',
}

/**
 * Re-exported so the many modules that import `Direction` from here keep working; the
 * enum and its geometry helpers now live in `Direction.ts`, since the player, dog, and
 * interactables all need them and none of them are enemies.
 */
export { Direction } from './Direction';

export class Enemy {
  id: string;
  typeName: EnemyType;
  typeDef: EnemyTypeDef;
  x: number;
  y: number;
  health: number;
  state: EnemyState = EnemyState.SPAWNING;
  direction: DirectionEnum = DirectionEnum.DOWN;
  sprite!: Sprite;
  debugBox: Graphics | null = null;
  debugRadius: Graphics | null = null;

  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;

  attackCooldownTimer = 0;
  stateTimer = 0;
  wanderTargetX = 0;
  wanderTargetY = 0;
  idleDuration = 0;
  spawnAnimDone = false;
  healthBarTimer = 0;
  healthBar!: Graphics;
  /** Countdown while the red "!" spotted icon is on screen. */
  alertIconTimer = 0;
  /** Blocks re-showing the "!" until it expires (anti in/out-of-radius spam). */
  alertIconCooldown = 0;
  alertIcon!: Graphics;
  path: { col: number; row: number }[] | null = null;
  pathTimer = 0;
  walkSoundTimer = 0;
  idleSoundTimer = 0;
  wobbleTimer = 0;
  wobbleAngle = 0;

  flashTimer = 0;
  private hitFlashFilter = new ColorMatrixFilter();

  grenadeCount = 0;
  grenadeThrowTimer = 0;
  grenadeNextThrowDelay = 0;
  /** Remaining pixels of the post-throw shuffle; > 0 means the thrower is moving. */
  grenadeRepositionRemaining = 0;
  /** Unit direction of the current post-throw shuffle. */
  grenadeRepositionDirX = 0;
  grenadeRepositionDirY = 0;
  chaseWithoutAttackTimer = 0;
  fleeTimer = 0;
  /** Tile the enemy is currently fleeing toward (-1 = none picked yet). */
  fleeTargetCol = -1;
  fleeTargetRow = -1;
  /** Seconds spent making no real progress on the current flee leg (wall-hug detector). */
  fleeStuckTimer = 0;
  fleeLastX = 0;
  fleeLastY = 0;

  constructor(id: string, typeName: EnemyType, typeDef: EnemyTypeDef, x: number, y: number) {
    this.id = id;
    this.typeName = typeName;
    this.typeDef = typeDef;
    this.x = x;
    this.y = y;
    this.health = typeDef.stats.health;
    this.hitboxW = typeDef.stats.hitboxW;
    this.hitboxH = typeDef.stats.hitboxH;
    this.hitboxOffsetX = typeDef.stats.hitboxOffsetX;
    this.hitboxOffsetY = typeDef.stats.hitboxOffsetY;
    const [idleMin, idleMax] = ENEMY_AI_CONFIG.idleDuration;
    this.idleDuration = idleMin + Math.random() * (idleMax - idleMin);
    const [soundMin, soundMax] = typeDef.sounds.idleSoundInterval;
    this.idleSoundTimer = soundMin + Math.random() * (soundMax - soundMin);

    if (typeDef.grenadeConfig) {
      this.grenadeCount = typeDef.grenadeConfig.initialCount;
      const { throwIntervalMin, throwIntervalMax } = typeDef.grenadeConfig;
      this.grenadeNextThrowDelay = throwIntervalMin + Math.random() * (throwIntervalMax - throwIntervalMin);
    }
  }

  get centerX(): number {
    return this.x + this.hitboxW / 2;
  }

  get centerY(): number {
    return this.y + this.hitboxH / 2;
  }

  /** Applies damage and reveals the health bar. Returns true if this killed the enemy. */
  takeDamage(amount: number): boolean {
    this.health -= amount;
    this.healthBarTimer = HEALTH_BAR_VISIBLE_DURATION;
    this.flashTimer = 0.05;
    return this.health <= 0;
  }

  /** Forces the enemy into chase state regardless of awareness radius. */
  alert(): void {
    if (this.state === EnemyState.SPAWNING || this.state === EnemyState.CHASE || this.state === EnemyState.ATTACK) return;
    this.state = EnemyState.CHASE;
    this.path = null;
    this.pathTimer = 0;
  }

  /** Tick the hit-flash timer and toggle the white flash filter on the sprite. */
  updateFlash(dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (!this.sprite.filters || !this.sprite.filters.includes(this.hitFlashFilter)) {
        // Set matrix to output solid white while preserving alpha
        this.hitFlashFilter.matrix = [
          0, 0, 0, 0, 1,
          0, 0, 0, 0, 1,
          0, 0, 0, 0, 1,
          0, 0, 0, 1, 0,
        ];
        this.sprite.filters = [this.hitFlashFilter];
      }
    } else if (this.sprite.filters && this.sprite.filters.length > 0) {
      this.sprite.filters = [];
    }
  }
}
