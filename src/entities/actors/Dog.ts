/**
 * Dog — runtime instance of a spawned dog entity.
 *
 * Extends `AiActor(CombatEntity)`: the dog has health, a hit flash and a floating health bar,
 * and can die. Only area hazards reach it — blasts and burning ground, routed through
 * `DogSystem.damageDog` — never the player's guns or melee, and enemies still ignore it.
 * It regenerates quickly (`stats.healthRegenPerSecond`), and a tamed dog that dies is
 * deleted from the save.
 *
 * Position, hitbox, facing, sprite, debug overlays, and the pathing / wander / flee state
 * all come from the base and the mixin. Visual state is managed by DogSystem.
 */
import { AiActor, CombatEntity } from '../Entity';
import { randomInRange, rollWithPersonality } from './AiConfig';
import { DOG_AI_CONFIG } from '../../content/aiTypes';
import type { DogTypeDef } from './DogTypes';
import { StaminaPool } from '../traits/Stamina';
import { TOOLTIP_TOP_INSET } from '../../systems/feedback/WorldTooltipSystem';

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

export class Dog extends AiActor(CombatEntity) {
	typeName: string;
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

	/**
	 * A tamed dog running back to its owner. Latched between `DOG_AI_CONFIG.leashOuterTiles`
	 * (set) and `leashInnerTiles` (cleared), so the gait and heading can't alternate on the
	 * boundary the way a single threshold made them.
	 */
	leashing = false;

	barkTimer = 0;

	/** Seconds chasing the committed target without landing a bite. */
	chaseWithoutBiteTimer = 0;

	/** Seconds the committed target has been continuously out of the dog's line of sight. */
	outOfSightTimer = 0;

	/** Seconds until regeneration resumes — reset to `stats.healthRegenDelay` by every hit. */
	regenDelayTimer = 0;

	constructor(
		id: string,
		typeName: string,
		typeDef: DogTypeDef,
		x: number,
		y: number,
	) {
		super(id, x, y, typeDef.stats, typeDef.stats.health);
		this.typeName = typeName;
		this.typeDef = typeDef;
		this.attackStat = typeDef.stats.attackStat;
		this.barkTimer = randomInRange(typeDef.sounds.barkIntervalRange);
		// The first pause is biased by this dog's disposition like every later one — the same roll
		// `AiShared.rollWanderPause` makes between legs.
		const { wander } = DOG_AI_CONFIG;
		this.wanderPauseTimer = rollWithPersonality(
			wander.pause,
			1 - this.wanderSeed,
			wander.personalityWeight,
		);
		// Breeds that declare no pool never tire — the inherited default is null.
		if (typeDef.stats.stamina)
			this.stamina = new StaminaPool(typeDef.stats.stamina);
	}

	/**
	 * Top-centre of the sprite, for the world tooltip offering to tame this dog. Read live so
	 * the prompt follows a dog that wanders while the player stands beside it.
	 */
	tooltipAnchor(): { x: number; y: number } {
		return {
			x: this.centerX,
			y: this.y - this.hitboxOffsetY + TOOLTIP_TOP_INSET,
		};
	}
}
