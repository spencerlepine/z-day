/**
 * DeerTypes — the shapes of a deer's data. The data itself is content: `doe`, `buck` and `fawn` live in
 * `content/data/passive-mobs/`, their loot in `content/data/loot-tables/<id>-drops.yaml`, the herd's
 * shared AI tuning in `content/data/ai-types/deer.yaml` and the herd odds in
 * `content/data/spawn-tables/deer-herds.yaml`, read through `src/content/`.
 *
 * Deer are wildlife: shaped after RodentTypes.ts (wander, startle away from the player, nothing
 * else) with one difference that runs through everything — **a deer can be killed**. It has
 * health, takes any player damage through `DeerSystem.damageDeer`, plays a death sheet
 * (`deathAnimationsOf`) and rolls its loot table. It still never fights back, never reacts to
 * zombies, and nothing hostile targets it.
 */
import type { PassiveMobDef } from '../../content/passiveMobs';
import type { GaitConfig, Range } from './AiConfig';

/** Audio for one deer type. Nullable like every ambient sound set: a silent type is valid. */
export interface DeerSounds {
	/** The occasional bleat while undisturbed. */
	bleatSound: string | null;
	/** [min, max] seconds between bleats — re-rolled after each one so a herd doesn't chorus. */
	bleatIntervalRange: Range;
	/** The alarm snort on a startle. */
	snortSound: string | null;
	/** Hoof thumps, once as it bolts. */
	hoovesSound: string | null;
	/** On every hit that doesn't kill. */
	hurtSound: string | null;
	deathSound: string | null;
}

/**
 * Per-deer-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds are
 * tiles per second.
 */
export interface DeerStats {
	/** Wander pace. A leg multiplies it by `wander.speedFactor`. */
	speed: number;
	/** Bolting pace. */
	runSpeed: number;
	/** How the walk and run sheets were authored — see `GaitConfig`. */
	walk: GaitConfig;
	run: GaitConfig;
	/** Tiles from the player at which the deer bolts. */
	startleRadius: number;
	maxHealth: number;
	/**
	 * Cell row of the art's visual middle, averaged over the facings — the hitbox is only the
	 * feet, so the aim reticle is drawn here instead of at its centre.
	 */
	spriteCenterY: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
}

/** A passive mob driven by the deer AI: its `content/data/passive-mobs/` entry, typed. */
export type DeerTypeDef = PassiveMobDef<DeerSounds, DeerStats>;

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum DeerAnim {
	IDLE = 'idle',
	WALK = 'walk',
	RUN = 'run',
	/** Grazing: a looping idle variant that ends head-up, so a startle can cut straight to `run`. */
	EAT = 'eat',
	/** Plays once and ends on an empty frame — `DeathAnimationSystem` owns it. */
	DEATH = 'death',
}
