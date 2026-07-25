import { Graphics, Sprite } from 'pixi.js';
import { EnemyTypeDef } from './EnemyTypes';

export type EnemyState = 'spawning' | 'idle' | 'wander' | 'chase' | 'attack';
export type Direction = 'down' | 'up' | 'left' | 'right';

export class Enemy {
  id: string;
  typeName: string;
  typeDef: EnemyTypeDef;
  x: number;
  y: number;
  health: number;
  state: EnemyState = 'spawning';
  direction: Direction = 'down';
  sprite!: Sprite;
  debugBox!: Graphics;
  debugRadius!: Graphics;

  hitboxW = 12;
  hitboxH = 14;
  hitboxOffsetX = 6;
  hitboxOffsetY = 9;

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

  constructor(id: string, typeName: string, typeDef: EnemyTypeDef, x: number, y: number) {
    this.id = id;
    this.typeName = typeName;
    this.typeDef = typeDef;
    this.x = x;
    this.y = y;
    this.health = typeDef.stats.health;
    this.idleDuration = 2 + Math.random() * 3;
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
