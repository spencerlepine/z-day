/**
 * Enemy — runtime instance of a spawned enemy entity.
 *
 * Holds only what is specific to being an enemy: its type, AI state, per-type sound timers,
 * per-ability cooldowns and charges, and the chase bookkeeping. Position, hitbox, facing, sprite, debug
 * overlays, health, hit flash, and the pathing/wander/flee state all come from
 * `AiActor(CombatEntity)` — see Entity.ts for why that split exists.
 *
 * Visual state (sprite textures, debug overlay geometry, health bar drawing) is managed
 * by EnemySystem; this class holds the data those visuals are derived from.
 */
import { EnemyAbility } from './EnemyAbilities';
import { AiActor, CombatEntity, HeadingJitter } from './Entity';
import { ENEMY_AI_CONFIG, EnemyType, EnemyTypeDef } from './EnemyTypes';

/** Live state of a post-ability shuffle. `remaining` is pixels left; 0 means not moving. */
export interface RepositionState {
  remaining: number;
  /** Unit heading of the shuffle. */
  dirX: number;
  dirY: number;
  /** Multiplier on the enemy's walk speed, copied from the ability that started it. */
  speedFactor: number;
}

export enum EnemyState {
  /**
   * Spawned but inert — no movement, no attacks, not even its emergence animation. Only
   * bosses start here.
   *
   * It exists because a boss is placed on map entry but must not walk before the geometry
   * around it has rendered in, and a state is the honest way to say that: the alternative was
   * an `if (!activated)` guard in every movement path. It is the same shape as SPAWNING, which
   * already holds an enemy still until a condition is met.
   *
   * `EnemySystem.updateDormant` promotes it to SPAWNING once the boss is near the camera, so
   * the emergence plays as the player arrives rather than off-screen.
   */
  DORMANT = 'dormant',
  SPAWNING = 'spawning',
  IDLE = 'idle',
  WANDER = 'wander',
  CHASE = 'chase',
  ATTACK = 'attack',
  FLEE = 'flee',
}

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

  /**
   * The post-ability shuffle in progress, or `remaining: 0` when planted. One object rather
   * than three loose fields, mirroring how `HeadingJitter` was consolidated in Entity.ts —
   * and keyed to no particular ability, so any attack that declares `repositionAfterUse`
   * gets it.
   */
  reposition: RepositionState = { remaining: 0, dirX: 0, dirY: 0, speedFactor: 1 };

  /**
   * Remaining uses for abilities that declare `maxUses`, keyed by ability id. Absent means
   * the ability is unlimited — the common case, so most enemies never populate this.
   */
  abilityUses: Record<string, number> = {};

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

  /**
   * The `MapBoss.id` this enemy was spawned from, or null for every ordinary enemy.
   *
   * The single flag that marks an instance as *the* boss of the current map. It is also the
   * persistence key: `EnemySystem` reads and writes `gameStore.bossHealth[bossId]` and records
   * the defeat under it. Non-null implies `typeDef.boss` is set — the two always arrive
   * together, from `EnemySystem.spawnBoss`.
   */
  bossId: string | null = null;

  /**
   * Seconds since this boss's health was last written to the store. Coarse on purpose: the
   * save lives in IndexedDB, so auto-heal persists on an interval rather than every frame.
   * Damage and map exit write immediately regardless.
   */
  bossHealthWriteTimer = 0;

  /** True once this boss's music override has been started, so it isn't re-triggered per frame. */
  bossMusicPlaying = false;

  chaseWithoutAttackTimer = 0;
  /** Pre-flee pause used by passive types: counts down in IDLE, then enters FLEE. */
  fleeTimer = 0;
  /** Tile the enemy is currently fleeing toward (-1 = none picked yet). */
  fleeTargetCol = -1;

  constructor(id: string, typeName: EnemyType, typeDef: EnemyTypeDef, x: number, y: number) {
    super(id, x, y, typeDef.stats, typeDef.stats.health);
    this.typeName = typeName;
    this.typeDef = typeDef;
    const [idleMin, idleMax] = ENEMY_AI_CONFIG.idleDuration;
    this.idleDuration = idleMin + Math.random() * (idleMax - idleMin);
    const [soundMin, soundMax] = typeDef.sounds.idleSoundInterval;
    this.idleSoundTimer = soundMin + Math.random() * (soundMax - soundMin);

    for (const ability of typeDef.abilities ?? []) {
      if (ability.maxUses !== undefined) this.abilityUses[ability.id] = ability.maxUses;
    }
  }

  /**
   * Forces the enemy into chase state regardless of awareness radius.
   *
   * DORMANT is ignored along with SPAWNING: both mean "not yet allowed to move", so a boss
   * sniped from across the map before its geometry has rendered stays put rather than
   * charging through unrendered walls. It aggros the moment it activates anyway.
   */
  alert(): void {
    if (this.state === EnemyState.DORMANT || this.state === EnemyState.SPAWNING || this.state === EnemyState.CHASE || this.state === EnemyState.ATTACK) return;
    this.state = EnemyState.CHASE;
    this.path = null;
    this.pathTimer = 0;
  }
}
