/**
 * DogTypes — the shapes of a dog's data. The data itself is content: `stray-dog` lives in
 * `content/data/passive-mobs/`, the dogs' shared AI tuning (and `maxTamedDogs`) in
 * `content/data/ai-types/dog.yaml` and the wild-dog spawn odds in `content/data/spawn-tables/wild-dogs.yaml`,
 * read through `src/content/`. More breeds are a new passive-mobs file, not a code change.
 *
 * The dog has no `health` the player can touch by design — only area hazards hurt it, so enemies
 * never target it and it has no health bar or hit flash. See DogSystem.
 */
import type { PassiveMobDef } from '../../content/passiveMobs';
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';
import type { GaitConfig, Range } from './AiConfig';

/** Audio for one dog type. Shaped after EntitySounds but only the events a dog has. */
export interface DogSounds {
	biteSound: string;
	barkSound: string;
	walkSound: string | null;
	whimperSound: string;
	/** [min, max] seconds between idle barks — re-rolled after each one so a pack doesn't chorus. */
	barkIntervalRange: Range;
}

/**
 * Per-dog-type movement, perception, and combat tuning. Radii and distances are in
 * tiles unless the name says `Px`; `speed` is tiles per second.
 */
export interface DogStats {
	/** Tiles/second while chasing. Slightly above the player's base speed so it keeps up. */
	speed: number;
	/**
	 * How the run sheet was authored, so the gallop plays in proportion to the dog's *actual*
	 * ground speed that frame (flee is faster, a sprint faster still) and the legs never skate —
	 * see `GaitConfig`. `speed` is the chase `speed`, so a flat-out chase plays at the authored
	 * rate; `frameDuration` is the 12fps the Malinois gallop (8 frames per facing) was built at,
	 * not the global FRAME_DURATION, which would play the stride a sixth slow.
	 */
	run: GaitConfig;
	/** The walk sheet, authored at the pace of a wander leg and the walk's own 8fps. */
	walk: GaitConfig;
	/**
	 * Max health. Only area hazards hurt a dog — blasts and burning ground — never the player's
	 * guns or melee, and enemies ignore it. Sized so a grenade (50) wounds and dynamite (110)
	 * kills.
	 */
	health: number;
	/** Health regained per second once `healthRegenDelay` has passed since the last hit. */
	healthRegenPerSecond: number;
	/**
	 * Seconds after a hit before regeneration starts. Without a delay, a burn zone ticking every
	 * 0.3s would be partly healed between its own ticks.
	 */
	healthRegenDelay: number;
	/** Damage per bite, before a crit roll. */
	attackStat: number;
	/** Seconds between bites. */
	attackCooldown: number;
	critChance: number;
	critMultiplier: number;
	/** Tiles at which the dog notices a zombie and commits to it. */
	enemyDetectionRadius: number;
	/**
	 * Tiles, centre to centre — the dog must be this close to bite. Must cover the centre distance
	 * at a corner-to-corner contact with every zombie it fights (`hypot((hitboxW + theirs) / 2 +
	 * biteGapPx, (hitboxH + theirs) / 2 + biteGapPx)`, ~18 px against a 12x14 body), or the dog
	 * parks against a target it can't reach; `enemyContact.test.ts` checks it.
	 */
	attackReachRadius: number;
	/**
	 * Where the chase ends: the dog stops closing once the daylight between its hitbox edge and the
	 * target's (`AiShared.contactGap`) is at most this many pixels. Edge to edge — the old 3 px
	 * centre stand-off parked the dog inside the zombie it was biting.
	 */
	biteGapPx: number;
	/**
	 * The dog flees an enemy whose current health exceeds
	 * `attackStat * fleeHealthThresholdMultiplier` — i.e. anything it can't chew through
	 * in a reasonable number of bites. At 15 attack × 6 the cut-off is 90 HP, so the dog
	 * fights shamblers (50) and sprinters (30) and flees bloaters (150).
	 */
	fleeHealthThresholdMultiplier: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
	/** Folder holding the same animation set for a tamed dog; DogSystem picks between it and `sprite` from `dog.tamed`, so taming changes the art and nothing else. */
	tamedSprite: string;
	/**
	 * Exertion pool for this breed, or omit for a dog that never tires — see Stamina.ts. The dog
	 * spends it on `sprint` while running a zombie down. Running dry drops it to its ordinary speed
	 * and, for `exhaustionDuration`, stops it dead — a panting beat, which is why the value is kept
	 * short: the dog is a companion, and a long stall reads as broken.
	 */
	stamina?: StaminaConfig;
	/**
	 * The chase burst: how much faster this breed runs at a committed target, and what it costs
	 * per second. Requires `stamina`. Without both, a chase is the flat `stats.speed`.
	 */
	sprint?: SprintConfig;
}

/** A passive mob driven by the dog AI: its `content/data/passive-mobs/` entry, typed. */
export type DogTypeDef = PassiveMobDef<DogSounds, DogStats>;

/** Hint text shown next to the resolved use key when an untamed dog is in range. */
export const TAME_HINT_LABEL = 'to tame';
/** Warning shown when the player presses use on a dog without a bone equipped. */
export const TAME_NEEDS_BONE_WARNING = 'Need a bone';
