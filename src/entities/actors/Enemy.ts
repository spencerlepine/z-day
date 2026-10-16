/**
 * Enemy — runtime instance of a spawned enemy entity.
 *
 * Holds only what is specific to being an enemy: its type, AI state, per-type sound timers,
 * per-ability cooldowns and charges, and the chase bookkeeping. Position, hitbox, facing, sprite, debug
 * overlays, health, hit flash, stamina, and the pathing/wander/flee state all come from
 * `AiActor(CombatEntity)` — see Entity.ts for why that split exists.
 *
 * Visual state (sprite textures, debug overlay geometry, health bar drawing) is managed
 * by EnemySystem; this class holds the data those visuals are derived from.
 */
import { EnemyAbility } from './EnemyAbilities';
import { PLACEHOLDER_DEATH_ANIMATIONS } from '../DeathAnimation';
import { AiActor, CombatEntity, HeadingJitter } from '../Entity';
import type { Text } from 'pixi.js';
import { StaminaPool } from '../traits/Stamina';
import { randomInRange, rollWithPersonality } from './AiConfig';
import {
	ENEMY_AI_CONFIG,
	EnemyInventoryEntry,
	EnemyType,
	EnemyTypeDef,
} from './EnemyTypes';

/**
 * The last throw-clearance verdict and where it was measured — the cache behind
 * `EnemySystem.hasThrowClearance`. Clearance is the costliest question the AI asks (a swept,
 * dynamic-inclusive line-of-sight cast), and a holding thrower used to ask it every frame; the
 * verdict is reused for `ENEMY_AI_CONFIG.throwClearanceCacheSeconds`, or until either endpoint
 * moves to another tile. `checkedAt` is on `EnemySystem`'s clock.
 */
export interface ThrowClearanceCache {
	verdict: boolean;
	checkedAt: number;
	fromCol: number;
	fromRow: number;
	toCol: number;
	toRow: number;
}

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

/** Where a submerged type (`EnemyTypeDef.submerged`) is in its pop-up cycle. */
export enum SubmergePhase {
	UNDER = 'under',
	EMERGING = 'emerging',
	NOTICING = 'noticing',
	SURFACED = 'surfaced',
	THROWING = 'throwing',
	SINKING = 'sinking',
}

export class Enemy extends AiActor(CombatEntity) {
	typeName: EnemyType;
	typeDef: EnemyTypeDef;
	state: EnemyState = EnemyState.SPAWNING;
	/** Pop-up cycle position; only read for a type with `submerged`. */
	submergePhase = SubmergePhase.UNDER;
	/** Seconds in the current phase, or counting down the re-emerge delay while UNDER. */
	submergeTimer = 0;
	/** Throws made since this surfacing began. */
	surfaceThrows = 0;
	/** The `MapPlacedEnemy.id` this was spawned from, or null for a wave enemy. */
	placementId: string | null = null;
	/**
	 * Seconds this overworld wave enemy has been past `overworld.despawnRadiusTiles` of the player
	 * (`EnemySystem.updateLinger`); reset whenever it is back inside or chasing. It is removed once
	 * this reaches `overworld.lingerSeconds`.
	 */
	lingerTimer = 0;
	/** A boss's name over its health bar, shown and hidden with it. `null` for an ordinary enemy. */
	nameLabel: Text | null = null;
	/**
	 * Transparent rows above the art in this enemy's sprite cell (`AnimationSystem.headroom`), so
	 * a boss's bar sits on its head rather than above the empty top of the cell. Measured only for a
	 * boss — nothing else draws over its head.
	 */
	spriteHeadroom = 0;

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
	reposition: RepositionState = {
		remaining: 0,
		dirX: 0,
		dirY: 0,
		speedFactor: 1,
	};

	/**
	 * Remaining uses for abilities that declare `maxUses`, keyed by ability id. Absent means
	 * the ability is unlimited — the common case, so most enemies never populate this.
	 */
	abilityUses: Record<string, number> = {};

	/** See `ThrowClearanceCache`. Starts stale, so the first ask always measures. */
	throwClearance: ThrowClearanceCache = {
		verdict: false,
		checkedAt: -Infinity,
		fromCol: -1,
		fromRow: -1,
		toCol: -1,
		toRow: -1,
	};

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
	 * Seconds before *any* ability may be used again, set from the last one's `recovery`. Unlike
	 * `abilityCooldowns` this is shared across the whole list, which is what stops a boss
	 * chaining two different attacks back to back. Ticked in EnemySystem.update.
	 */
	abilityRecoveryTimer = 0;

	/**
	 * Whether the current ATTACK's camera shake has already fired. A smash shakes partway
	 * through its windup rather than on impact, so the trigger needs a once-per-attack latch.
	 * Reset on every entry into ATTACK.
	 */
	abilityShakeFired = false;

	/**
	 * The `MapBoss.id` this enemy was spawned from, or null for every ordinary enemy.
	 *
	 * The single flag that marks an instance as *the* boss of the current map. It is also the
	 * persistence key: `EnemySystem` reads and writes `globalStore.bossHealth[bossId]` and records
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

	/**
	 * What this enemy is carrying and can use on itself, copied from `typeDef.inventory` at spawn
	 * so consuming one depletes *this* enemy's stack rather than the shared type definition.
	 * Empty for every type that declares none, which is all of them but the Sand Golem.
	 */
	inventory: EnemyInventoryEntry[] = [];

	/**
	 * Whether this enemy is currently *trying* to top up its buffs, and the delay before it may.
	 *
	 * The pair is what keeps item use event-driven rather than polled. `restockPending` is set at
	 * spawn and then only by the buff set's `onExpired` notification — "your poison resist just ran
	 * out, go find another tube" — and cleared once a dose is taken or the supply proves useless. So
	 * a Sand Golem that is fully buffed does nothing here at all, rather than re-scanning its inventory
	 * on every frame of every enemy update.
	 *
	 * `itemUseTimer` is the jitter in front of each attempt (`ENEMY_AI_CONFIG.itemUseDelay`), so a
	 * lapsed buff leaves a visible gap before the refill instead of being seamless.
	 */
	restockPending = false;
	itemUseTimer = 0;

	chaseWithoutAttackTimer = 0;
	/** Pre-flee pause used by passive types: counts down in IDLE, then enters FLEE. */
	fleeTimer = 0;

	/**
	 * Whether attacks pass through it: still emerging from the ground, or a submerged type that is
	 * under the surface. The one place every damage source asks, so a new one can't forget.
	 */
	get isUntargetable(): boolean {
		if (this.state === EnemyState.SPAWNING) return true;
		if (!this.typeDef.submerged) return false;
		return (
			this.submergePhase === SubmergePhase.UNDER ||
			this.submergePhase === SubmergePhase.EMERGING ||
			this.submergePhase === SubmergePhase.SINKING
		);
	}

	constructor(
		id: string,
		typeName: EnemyType,
		typeDef: EnemyTypeDef,
		x: number,
		y: number,
	) {
		super(id, x, y, typeDef.stats, typeDef.stats.health);
		this.typeName = typeName;
		this.typeDef = typeDef;
		// The first idle is biased by this instance's disposition like every later one — a lazy
		// shambler is lazy from its first breath. `AiShared.rollWanderPause` does the same roll.
		const { wander } = ENEMY_AI_CONFIG;
		this.idleDuration = rollWithPersonality(
			wander.pause,
			1 - this.wanderSeed,
			wander.personalityWeight,
		);
		this.idleSoundTimer = randomInRange(typeDef.sounds.idleSoundInterval);

		for (const ability of typeDef.abilities ?? []) {
			if (ability.maxUses !== undefined)
				this.abilityUses[ability.id] = ability.maxUses;
		}

		// Every enemy animates its death, so the fallback is the shared placeholder rather than
		// null — unlike stamina, where opting out is the common case. A type overrides it by
		// declaring its own `deathAnimations`.
		// TODO-HUMAN: add sprite sheet — no type declares one yet, so every enemy and every boss
		// dies as the same zombie.
		this.deathAnimations =
			typeDef.deathAnimations ?? PLACEHOLDER_DEATH_ANIMATIONS;

		// Only types that declare a pool get one; the inherited default is null, which is what
		// keeps every stamina check inert for a type that never gets winded.
		if (typeDef.stamina) this.stamina = new StaminaPool(typeDef.stamina);

		// Copied per instance — two Sand Golems must not share (and deplete) one array.
		this.inventory = (typeDef.inventory ?? []).map((entry) => ({ ...entry }));
		// A type carrying nothing never sets the flag, so it can never reach the item-use path.
		this.restockPending = this.inventory.length > 0;
		this.rollItemUseDelay();
	}

	/**
	 * Rolls the jitter before the next restock attempt. Called at spawn, after each dose, and after
	 * a failed attempt, so no two enemies of a type dose in chorus.
	 */
	rollItemUseDelay(): void {
		this.itemUseTimer = randomInRange(ENEMY_AI_CONFIG.itemUseDelay);
	}
}
