/**
 * RodentTypes — the shapes of a rodent's data. The data itself is content: `rat` and `mouse` live in
 * `content/data/passive-mobs/`, their shared AI tuning in `content/data/ai-types/rodent.yaml` and their
 * spawn odds in `content/data/spawn-tables/ambient-rodents.yaml`, read through `src/content/`.
 *
 * Rodents are ambient life: they scurry around a map, startle away from the player, and
 * do nothing else. They are **not** part of combat in either direction — see Rodent.ts.
 */
import type { GaitConfig, Range } from './AiConfig';
import type { PassiveMobDef } from '../../content/passiveMobs';

/**
 * Audio for one rodent type. Every field is nullable because a silent rodent is a valid
 * rodent, which the sound helpers treat as "this type is silent" rather than as an error.
 */
export interface RodentSounds {
	/** The occasional idle "peep". */
	peepSound: string | null;
	/** Footsteps while moving. */
	walkSound: string | null;
	/** One-shot when the rodent startles and bolts. */
	scurrySound: string | null;
	/** [min, max] seconds between idle peeps — re-rolled after each one so a nest doesn't chorus. */
	peepIntervalRange: Range;
}

/**
 * Per-rodent-type movement and perception tuning. Radii and distances are in tiles unless
 * the name says `Px`; `speed` is tiles per second.
 */
export interface RodentStats {
	/** Tiles/second while wandering. Scurrying multiplies this by `flee.speedFactor`. */
	speed: number;
	/**
	 * How the run sheet was authored — the frames are played in proportion to actual ground
	 * speed, so a wander doesn't skate and a scurry doesn't moonwalk. `speed` is the wander
	 * `speed`, so an ordinary wander plays at the authored rate. See `GaitConfig`.
	 */
	run: GaitConfig;
	/** Tiles from the player at which the rodent bolts. Its whole "perception". */
	startleRadius: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
}

/** A passive mob driven by the rodent AI: its `content/data/passive-mobs/` entry, typed. */
export type RodentTypeDef = PassiveMobDef<RodentSounds, RodentStats>;
