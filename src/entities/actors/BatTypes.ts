/**
 * BatTypes — the shapes of a bat's data. The data itself is content: `brown-bat` lives in
 * `content/data/passive-mobs/`, the bats' shared AI tuning in `content/data/ai-types/bat.yaml` and
 * their spawn odds (and the maps they live on) in `content/data/spawn-tables/ambient-bats.yaml`,
 * read through `src/content/`.
 *
 * Bats are the crow's sibling (see CrowTypes.ts): ambient, airborne, never part of combat. The one
 * behavioural difference is **where they come down**: a crow perches on open ground, a bat hangs
 * under a solid — a wall, or a crate — on its south face.
 */
import type { PassiveMobDef } from '../../content/passiveMobs';
import type { Range } from './AiConfig';
import type { Direction } from '../Direction';

/** Audio for one bat type. Nullable like every ambient sound set: a silent type is valid. */
export interface BatSounds {
	/** The occasional squeak, hanging or in flight. */
	squeakSound: string | null;
	/** [min, max] seconds between squeaks — re-rolled after each one so a colony doesn't chorus. */
	squeakIntervalRange: Range;
	/** ± fraction of playback rate per squeak, so one sample reads as several bats. */
	squeakPitchVariation: number;
	/** One-shot on a startled take-off, played with a squeak. */
	takeoffSound: string | null;
}

/**
 * Per-bat-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds are
 * tiles per second.
 */
export interface BatStats {
	/** Tiles/second in flight. A wander leg multiplies it by `wander.speedFactor`. */
	flySpeed: number;
	/** Tiles from the player at which a hanging (or landing) bat takes flight. */
	startleRadius: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
	/**
	 * Where the hanging art's opaque pixels sit across its 16 px cell, as [left, right) per facing —
	 * measured from the idle sheet (`left` is `right` mirrored). The profile is drawn left of the
	 * hitbox, so on a side wall the sprite is slid by the gap (`BatSystem.perchShiftX`). Regenerate
	 * these if the idle art changes.
	 */
	hangArtSpanX: Partial<Record<Direction, readonly [number, number]>>;
	/** Px the hanging art rises above the top of the hitbox (from the idle sheet: art starts at y 1, hitbox at 9). */
	hangArtAbovePx: number;
}

/** A passive mob driven by the bat AI: its `content/data/passive-mobs/` entry, typed. */
export type BatTypeDef = PassiveMobDef<BatSounds, BatStats>;

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum BatAnim {
	IDLE = 'idle',
	FLY = 'fly',
}
