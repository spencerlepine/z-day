/**
 * Dog — runtime instance of a spawned dog entity.
 *
 * Mirrors Enemy.ts: mutable per-instance state (position, AI timers, path cache) with
 * hitbox dimensions read from the DogTypeDef at construction. Visual state (sprite,
 * debug overlays) is managed by DogSystem.
 *
 * Deliberately has no `health` and no `takeDamage` — the dog is invulnerable, so there
 * is nothing to track and enemies have no reason to target it.
 */
import { Graphics, Sprite } from 'pixi.js';
import { Direction } from './Enemy';
import { DOG_AI_CONFIG, DogType, DogTypeDef } from './DogTypes';

/**
 * Dog AI states. IDLE is deliberately absent — the between-legs pause is folded into
 * WANDER via `wanderPauseTimer`, since a dog standing still is still "wandering" as far
 * as every transition out of the state is concerned, and one fewer state means one
 * fewer place the return-to-player rule has to be repeated.
 */
export enum DogState {
  WANDER = 'wander',
  CHASE = 'chase',
  ATTACK = 'attack',
  FLEE = 'flee',
}

export class Dog {
  id: string;
  typeName: DogType;
  typeDef: DogTypeDef;
  x: number;
  y: number;
  state: DogState = DogState.WANDER;
  direction: Direction = Direction.DOWN;
  sprite!: Sprite;
  debugBox: Graphics | null = null;
  debugRadius: Graphics | null = null;

  /** Pixel-art "!" that pops when the dog first detects an enemy (shared with Enemy). */
  alertIcon!: Graphics;
  /** Countdown while the "!" is on screen. */
  alertIconTimer = 0;
  /** Blocks re-showing the "!" until it expires, so re-engaging doesn't spam it. */
  alertIconCooldown = 0;

  /**
   * Damage per bite. Seeded from the type's `attackStat`, but held per-instance because a
   * tamed dog's is persisted — a restored dog bites exactly as hard as it did before the
   * reload, even if the type's default is later retuned.
   */
  attackStat: number;

  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;

  /** Set once the player tames this dog with a bone, or on restore from the save. */
  tamed = false;

  /**
   * `DogSave.id` of the persisted entry backing this dog, or null for a wild one. Kept
   * separate from `id` because `id` is a per-session runtime handle (animation keys, target
   * lookups) while this one has to survive a reload.
   */
  saveId: string | null = null;

  /**
   * Enemy the dog has committed to. Held by id as well as by reference so a target that
   * gets killed and its slot reused can't be mistaken for the original.
   */
  targetEnemyId: string | null = null;

  stateTimer = 0;
  attackCooldownTimer = 0;
  /** Seconds left of the standing-still pause between wander legs. */
  wanderPauseTimer = 0;
  wanderTargetX = 0;
  wanderTargetY = 0;

  path: { col: number; row: number }[] | null = null;
  pathTimer = 0;
  walkSoundTimer = 0;
  barkTimer = 0;

  /** Seconds spent making no real progress on the current flee leg (wall-hug detector). */
  fleeStuckTimer = 0;
  fleeLastX = 0;
  fleeLastY = 0;
  fleeJitterTimer = 0;
  fleeJitterAngle = 0;
  /** Seconds chasing the committed target without landing a bite. */
  chaseWithoutBiteTimer = 0;

  constructor(id: string, typeName: DogType, typeDef: DogTypeDef, x: number, y: number) {
    this.id = id;
    this.typeName = typeName;
    this.typeDef = typeDef;
    this.x = x;
    this.y = y;
    this.attackStat = typeDef.stats.attackStat;
    this.hitboxW = typeDef.stats.hitboxW;
    this.hitboxH = typeDef.stats.hitboxH;
    this.hitboxOffsetX = typeDef.stats.hitboxOffsetX;
    this.hitboxOffsetY = typeDef.stats.hitboxOffsetY;
    const [barkMin, barkMax] = typeDef.sounds.barkIntervalRange;
    this.barkTimer = barkMin + Math.random() * (barkMax - barkMin);
    const [pauseMin, pauseMax] = DOG_AI_CONFIG.wanderPauseDuration;
    this.wanderPauseTimer = pauseMin + Math.random() * (pauseMax - pauseMin);
  }

  get centerX(): number {
    return this.x + this.hitboxW / 2;
  }

  get centerY(): number {
    return this.y + this.hitboxH / 2;
  }
}
