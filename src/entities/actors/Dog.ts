/**
 * Dog — runtime instance of a spawned dog entity.
 *
 * Extends `AiActor(Entity)` rather than `AiActor(CombatEntity)`: the dog is invulnerable
 * by design, so it deliberately has no `health`, no `takeDamage`, no health bar, and no
 * hit flash, and enemies have no reason to target it. That choice is expressed in the type
 * — moving it under `CombatEntity` would be the decision to make the dog killable.
 *
 * Position, hitbox, facing, sprite, debug overlays, and the pathing / wander / flee state
 * all come from the base and the mixin. Visual state is managed by DogSystem.
 */
import { AiActor, Entity } from '../Entity';
import { DOG_AI_CONFIG, DogType, DogTypeDef } from './DogTypes';
import { StaminaPool } from '../traits/Stamina';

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

export class Dog extends AiActor(Entity) {
  typeName: DogType;
  typeDef: DogTypeDef;
  state: DogState = DogState.WANDER;

  /**
   * Damage per bite. Seeded from the type's `attackStat`, but held per-instance because a
   * tamed dog's is persisted — a restored dog bites exactly as hard as it did before the
   * reload, even if the type's default is later retuned.
   */
  attackStat: number;

  /** Set once the player tames this dog with a bone, or on restore from the save. */
  tamed = false;

  /**
   * `DogSave.id` of the persisted entry backing this dog, or null for a wild one. Kept
   * separate from `id` because `id` is a per-session runtime handle (animation keys, target
   * lookups) while this one has to survive a reload.
   */
  saveId: string | null = null;

  /**
   * Enemy the dog has committed to. Held by id rather than by reference so a target that
   * gets killed and its array slot reused can't be mistaken for the original.
   */
  targetEnemyId: string | null = null;

  /** Seconds left of the standing-still pause between wander legs. */
  wanderPauseTimer = 0;

  barkTimer = 0;

  /** Seconds chasing the committed target without landing a bite. */
  chaseWithoutBiteTimer = 0;

  constructor(id: string, typeName: DogType, typeDef: DogTypeDef, x: number, y: number) {
    super(id, x, y, typeDef.stats);
    this.typeName = typeName;
    this.typeDef = typeDef;
    this.attackStat = typeDef.stats.attackStat;
    const [barkMin, barkMax] = typeDef.sounds.barkIntervalRange;
    this.barkTimer = barkMin + Math.random() * (barkMax - barkMin);
    const [pauseMin, pauseMax] = DOG_AI_CONFIG.wanderPauseDuration;
    this.wanderPauseTimer = pauseMin + Math.random() * (pauseMax - pauseMin);
    // Breeds that declare no pool never tire — the inherited default is null.
    if (typeDef.stamina) this.stamina = new StaminaPool(typeDef.stamina);
  }
}
