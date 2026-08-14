/**
 * Enemy — runtime instance of a spawned enemy entity.
 *
 * Holds only what is specific to being an enemy: its type, AI state, per-type sound timers,
 * per-ability cooldowns, and the chase/grenade bookkeeping. Position, hitbox, facing, sprite, debug
 * overlays, health, hit flash, and the pathing/wander/flee state all come from
 * `AiActor(CombatEntity)` — see Entity.ts for why that split exists.
 *
 * Visual state (sprite textures, debug overlay geometry, health bar drawing) is managed
 * by EnemySystem; this class holds the data those visuals are derived from.
 */
import { EnemyAbility } from './EnemyAbilities';
import { AiActor, CombatEntity, HeadingJitter } from './Entity';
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

export class Enemy extends AiActor(CombatEntity) {
  typeName: EnemyType;
  typeDef: EnemyTypeDef;
  state: EnemyState = EnemyState.SPAWNING;

  /** Seconds the enemy stands in IDLE before wandering; re-rolled on each entry. */
  idleDuration = 0;
  idleSoundTimer = 0;

  /**
   * Chase-only heading deflection, deliberately separate from the inherited flee `jitter`.
   * Sharing one pair meant a flee left a stale deflection that the next chase inherited.
   */
  wobble: HeadingJitter = { timer: 0, angle: 0 };

  grenadeCount = 0;
  grenadeThrowTimer = 0;
  grenadeNextThrowDelay = 0;
  /** Remaining pixels of the post-throw shuffle; > 0 means the thrower is moving. */
  grenadeRepositionRemaining = 0;
  /** Unit direction of the current post-throw shuffle. */
  grenadeRepositionDirX = 0;
  grenadeRepositionDirY = 0;

  /**
   * Remaining cooldown per ability id. Keyed rather than one field per ability, so a type
   * with four attacks needs no more entity state than one with a single swing. Absent or
   * <= 0 means ready. Ticked in EnemySystem.update.
   */
  abilityCooldowns: Record<string, number> = {};

  /**
   * The ability being performed while in ATTACK state, chosen on entry. Held for the
   * duration so the windup and effect can't disagree about which attack is happening —
   * re-selecting per frame would let a higher-priority ability coming off cooldown mid-swing
   * hijack an attack already in progress.
   */
  activeAbility: EnemyAbility | null = null;

  chaseWithoutAttackTimer = 0;
  /** Pre-flee pause used by passive types: counts down in IDLE, then enters FLEE. */
  fleeTimer = 0;
  /** Tile the enemy is currently fleeing toward (-1 = none picked yet). */
  fleeTargetCol = -1;
  fleeTargetRow = -1;

  constructor(id: string, typeName: EnemyType, typeDef: EnemyTypeDef, x: number, y: number) {
    super(id, x, y, typeDef.stats, typeDef.stats.health);
    this.typeName = typeName;
    this.typeDef = typeDef;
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

  /** Forces the enemy into chase state regardless of awareness radius. */
  alert(): void {
    if (this.state === EnemyState.SPAWNING || this.state === EnemyState.CHASE || this.state === EnemyState.ATTACK) return;
    this.state = EnemyState.CHASE;
    this.path = null;
    this.pathTimer = 0;
  }
}
