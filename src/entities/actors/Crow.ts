/**
 * Crow — runtime instance of a spawned ambient crow.
 *
 * `AiActor(Entity)`, exactly as `Rodent` is and for the same reasons: a crow is **pure
 * decoration**. No health, no damage, not a collider, not a body in `ActorCollision`'s table
 * beyond an explicit row of NONE, and absent from every target-acquisition list. Moving it
 * under `CombatEntity` would be the decision to make crows shootable.
 *
 * **`x` / `y` are the ground point under the bird, even in flight.** Altitude is a purely
 * visual lift (`altitude`) that `CrowSystem` subtracts from the sprite, so the hitbox, the
 * debug overlays and the shadow all stay where the bird would land. That is what lets a flyer
 * reuse every ground-shaped helper (spawn placement, the camera cull, the debug overlays)
 * unchanged.
 *
 * Ephemeral: re-rolled per chunk like rodents and wild dogs, nothing in `gameStore`.
 */
import { Graphics } from 'pixi.js';
import { AiActor, Entity } from '../Entity';
import { randomInRange, rollWithPersonality } from './AiConfig';
import { CROW_AI_CONFIG } from '../../content/aiTypes';
import type { CrowTypeDef } from './CrowTypes';

/**
 * Crow AI states — the whole behavioural surface.
 *
 * FLYING and FLEEING move identically; they are separate because they end differently (a
 * wander flight may chain into another, an escape always lands) and because what the crow is
 * *doing* should be readable from its state in the debugger.
 */
export enum CrowState {
	/** On the ground, idling. The only state the player can startle it from. */
	PERCHED = 'perched',
	/** An unhurried flight to a new perch. */
	FLYING = 'flying',
	/** Startled: flying to a perch away from the player. */
	FLEEING = 'fleeing',
	/** Leaving the map for good — removed once out of view. */
	DEPARTING = 'departing',
}

export class Crow extends AiActor(Entity) {
	typeName: string;
	typeDef: CrowTypeDef;
	state: CrowState = CrowState.PERCHED;

	/** Seconds left on the perch before the next flight. */
	perchTimer = 0;
	/** Seconds until the next caw. */
	cawTimer = 0;
	/** Visual lift in px above the ground point; 0 while perched. */
	altitude = 0;
	/**
	 * Whether the current flight ends on the ground. A wander leg that doesn't is flown at
	 * cruise all the way and chains straight into the next one — see `wander.skipPauseChance`.
	 */
	landsAtEnd = true;
	/** Unit heading of a departure, held for the whole flight off the map. */
	departX = 0;
	departY = 0;
	/** Ground-level shadow shown while airborne. Owned by CrowSystem. */
	shadow: Graphics | null = null;

	constructor(
		id: string,
		typeName: string,
		typeDef: CrowTypeDef,
		x: number,
		y: number,
	) {
		super(id, x, y, typeDef.stats);
		this.typeName = typeName;
		this.typeDef = typeDef;
		this.cawTimer = randomInRange(typeDef.sounds.cawIntervalRange);
		// Biased by disposition like every later sit — see `AiShared.rollWanderPause`.
		const { wander } = CROW_AI_CONFIG;
		this.perchTimer = rollWithPersonality(
			wander.pause,
			1 - this.wanderSeed,
			wander.personalityWeight,
		);
	}
}
