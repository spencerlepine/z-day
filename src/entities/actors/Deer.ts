/**
 * Deer — runtime instance of a spawned deer (doe, buck or fawn).
 *
 * `AiActor(CombatEntity)`, unlike the rodent and the crow: a deer is wildlife the player can
 * **kill**, so it has health, a hit flash and a pop-up health bar. That is the whole of its
 * combat surface — it deals no damage, and it is absent from every hostile target list
 * (`EnemySystem.getEnemies()`, the dog's targets), so zombies and the dog never notice it. Only
 * the player's attacks reach it, through `DeerSystem.damageDeer`.
 *
 * Ephemeral: re-rolled per chunk like rodents and wild dogs, nothing in `gameStore`.
 */
import { AiActor, CombatEntity } from '../Entity';
import { randomInRange, rollWithPersonality } from './AiConfig';
import { DEER_AI_CONFIG } from '../../content/aiTypes';
import { deathAnimationsOf } from '../../content/passiveMobs';
import type { DeerTypeDef } from './DeerTypes';
import { simRandom } from '../../Rng';

/**
 * Deer AI states. As on the rodent, standing still between legs (idling or grazing) is folded
 * into WANDER via `wanderPauseTimer`.
 */
export enum DeerState {
	WANDER = 'wander',
	/** Bolting from the player after a startle or a hit. */
	FLEE = 'flee',
}

export class Deer extends AiActor(CombatEntity) {
	typeName: string;
	typeDef: DeerTypeDef;
	state: DeerState = DeerState.WANDER;

	/** Seconds left of the pause between wander legs. */
	wanderPauseTimer = 0;
	/** Whether the current pause is spent grazing rather than standing alert. */
	grazing = false;
	/** Seconds until the next idle bleat. */
	bleatTimer = 0;

	/** The art's visual middle in world px, for the aim reticle — see `DeerStats.spriteCenterY`. */
	get reticleY(): number {
		return this.y - this.hitboxOffsetY + this.typeDef.stats.spriteCenterY;
	}

	constructor(
		id: string,
		typeName: string,
		typeDef: DeerTypeDef,
		x: number,
		y: number,
	) {
		super(id, x, y, typeDef.stats, typeDef.stats.maxHealth);
		this.typeName = typeName;
		this.typeDef = typeDef;
		this.deathAnimations = deathAnimationsOf(typeDef);
		this.bleatTimer = randomInRange(typeDef.sounds.bleatIntervalRange);
		const { wander } = DEER_AI_CONFIG;
		this.wanderPauseTimer = rollWithPersonality(
			wander.pause,
			1 - this.wanderSeed,
			wander.personalityWeight,
		);
		this.grazing = simRandom() < DEER_AI_CONFIG.grazeChance;
	}
}
