/**
 * CrowTypes — the shapes of a crow's data. The data itself is content: `carrion-crow` lives in
 * `content/data/passive-mobs/`, the crows' shared AI tuning in `content/data/ai-types/crow.yaml` and
 * their spawn odds in `content/data/spawn-tables/ambient-crows.yaml`, read through `src/content/`.
 *
 * Crows are ambient life like the rodents (see RodentTypes.ts): they perch, caw, flap off to
 * somewhere else, and take flight when the player comes close. They are **not** part of combat in
 * either direction — see Crow.ts. What makes them more than a rodent with a new sheet is that they
 * **fly**: an airborne crow passes over walls, water and crates, so it never paths and can never be
 * wedged. The ground rules apply only where it touches down.
 */
import type { PassiveMobDef } from '../../content/passiveMobs';
import type { Range } from './AiConfig';

/** Audio for one crow type. Nullable like every ambient sound set: a silent type is valid. */
export interface CrowSounds {
	/** The occasional caw, perched or in flight. */
	cawSound: string | null;
	/** [min, max] seconds between caws — re-rolled after each one so a murder doesn't chorus. */
	cawIntervalRange: Range;
	/** ± fraction of playback rate per caw, so one sample reads as several birds. */
	cawPitchVariation: number;
	/** One-shot on a startled take-off, played with a caw. */
	takeoffSound: string | null;
}

/**
 * Per-crow-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds
 * are tiles per second.
 */
export interface CrowStats {
	/** Tiles/second in flight. A wander leg multiplies it by `wander.speedFactor`. */
	flySpeed: number;
	/** Tiles from the player at which a perched (or landing) crow takes flight. */
	startleRadius: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
}

/** A passive mob driven by the crow AI: its `content/data/passive-mobs/` entry, typed. */
export type CrowTypeDef = PassiveMobDef<CrowSounds, CrowStats>;

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum CrowAnim {
	IDLE = 'idle',
	FLY = 'fly',
}
