/**
 * Rodent — runtime instance of a spawned ambient rodent (rat or mouse).
 *
 * Extends `AiActor(Entity)` rather than `AiActor(CombatEntity)`, for the same reason `Dog`
 * does and then some: a rodent is **pure decoration**. It deliberately has no `health`, no
 * `takeDamage`, no health bar and no hit flash, it deals no damage, and nothing in the game
 * can interact with it — the player cannot attack it, enemies and dogs never target it, and
 * it is not a collider, so it can't even block a doorway. That choice is expressed in the
 * type: moving it under `CombatEntity` would be the decision to make rodents killable.
 *
 * It is also **absent from every target-acquisition list** rather than filtered out of one:
 * `EnemySystem` and `DogSystem` scan `EnemySystem.getEnemies()` and the player, neither of
 * which a rodent is ever added to. Absence is harder to accidentally undo than a filter.
 *
 * Nothing about a rodent is persisted. They are re-rolled per chunk like wild dogs, so
 * there is nothing in `gameStore` to reset in `clearSave()`.
 *
 * Position, hitbox, facing, sprite, debug overlays, and the pathing / wander state all come
 * from the base and the mixin. Visual state is managed by RodentSystem.
 */
import { AiActor, Entity } from '../Entity';
import { randomInRange, rollWithPersonality } from './AiConfig';
import { RODENT_AI_CONFIG } from '../../content/aiTypes';
import type { RodentTypeDef } from './RodentTypes';

/**
 * Rodent AI states — the whole behavioural surface.
 *
 * IDLE is deliberately absent, as on the dog: the freeze between wander legs is folded into
 * WANDER via `wanderPauseTimer`, since a rodent sitting still is still "wandering" as far as
 * every transition out of the state is concerned.
 */
export enum RodentState {
	WANDER = 'wander',
	/** Bolting away from the player after being startled. */
	SCURRY = 'scurry',
}

export class Rodent extends AiActor(Entity) {
	/** The passive mob's id (`rat`, `mouse`), also what a room snapshot saves. */
	typeName: string;
	typeDef: RodentTypeDef;
	state: RodentState = RodentState.WANDER;

	/** Seconds left of the frozen pause between wander legs. */
	wanderPauseTimer = 0;

	/** Seconds until the next idle peep. */
	peepTimer = 0;

	constructor(
		id: string,
		typeName: string,
		typeDef: RodentTypeDef,
		x: number,
		y: number,
	) {
		super(id, x, y, typeDef.stats);
		this.typeName = typeName;
		this.typeDef = typeDef;
		this.peepTimer = randomInRange(typeDef.sounds.peepIntervalRange);
		// Biased by this rodent's disposition like every later pause — see `AiShared.rollWanderPause`.
		const { wander } = RODENT_AI_CONFIG;
		this.wanderPauseTimer = rollWithPersonality(
			wander.pause,
			1 - this.wanderSeed,
			wander.personalityWeight,
		);
	}
}
