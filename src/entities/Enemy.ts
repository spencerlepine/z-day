/**
 * Enemy — runtime instance of a spawned enemy entity.
 *
 * Holds mutable per-instance state (position, health, AI timers, path cache).
 * Hitbox dimensions are read from the EnemyTypeDef stats at construction.
 * Visual state (sprite, debug overlays, health bar) is managed by EnemySystem.
 */
import { Graphics, Sprite } from 'pixi.js';
import { EnemyType, EnemyTypeDef } from './EnemyTypes';

export enum EnemyState {
  SPAWNING = 'spawning',
  IDLE = 'idle',
  WANDER = 'wander',
  CHASE = 'chase',
  ATTACK = 'attack',
}
export type Direction = 'down' | 'up' | 'left' | 'right';

export class Enemy {
  id: string;
  typeName: EnemyType;
  typeDef: EnemyTypeDef;
  x: number;
  y: number;
  health: number;
  state: EnemyState = EnemyState.SPAWNING;
  direction: Direction = 'down';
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
  path: { col: number; row: number }[] | null = null;
  pathTimer = 0;
  walkSoundTimer = 0;
  idleSoundTimer = 0;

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
    this.idleDuration = 2 + Math.random() * 3;
    const [min, max] = typeDef.sounds.idleSoundInterval;
    this.idleSoundTimer = min + Math.random() * (max - min);
  }

  get centerX(): number {
    return this.x + this.hitboxW / 2;
  }

  get centerY(): number {
    return this.y + this.hitboxH / 2;
  }

  takeDamage(amount: number): boolean {
    this.health -= amount;
    this.healthBarTimer = 0.5;
    return this.health <= 0;
  }
}
