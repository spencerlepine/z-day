import {
	DEFAULT_FLEE_SEARCH,
	DEFAULT_PATHING,
	type FleeConfig,
	type FleeSearchConfig,
	type PathingConfig,
	type Range,
	type WanderConfig,
} from '../entities/actors/AiConfig';
import { loadMaps } from './yamlRegistry';

/**
 * `content/data/ai-types/<aiType>.yaml`: the tuning every passive mob of one AI shares. One map per
 * file, named after the aiType; per-mob numbers are in `passive-mobs/`. Three conventions turn the
 * YAML into the configs the systems read:
 *  - an absent `pathing` / `flee.search` is the game default (`DEFAULT_PATHING`, `DEFAULT_FLEE_SEARCH`);
 *  - angles are written in degrees (`coneHalfAngleDegrees`) and read in radians (`coneHalfAngle`);
 *  - `frameDurations` is seconds per frame of each animation sheet.
 */
const MODULES = import.meta.glob<string>('/content/data/ai-types/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});
const AI_TYPES = loadMaps<Record<string, unknown>>(MODULES);

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Returns the section with `<name>Degrees` replaced by `<name>` in radians. */
function withRadians<T extends object>(
	section: Record<string, unknown>,
	...names: string[]
): T {
	const out = { ...section };
	for (const name of names) {
		out[name] = radians(out[`${name}Degrees`] as number);
		delete out[`${name}Degrees`];
	}
	return out as T;
}

/** A flee section that is missing its escape search gets the default one. */
const fleeWithSearch = <T extends object>(flee: T) => ({
	...flee,
	search:
		(flee as { search?: FleeConfig['search'] }).search ?? DEFAULT_FLEE_SEARCH,
});

// ---------------------------------------------------------------------------------------------
// rodent
// ---------------------------------------------------------------------------------------------

interface RodentYaml {
	spawnSafetyRadius: number;
	walkSoundInterval: number;
	wander: WanderConfig;
	flee: Omit<FleeConfig, 'search'>;
	pathing?: PathingConfig;
}
const rodent = AI_TYPES.rodent as unknown as RodentYaml;

export const RODENT_AI_CONFIG = {
	...rodent,
	pathing: rodent.pathing ?? DEFAULT_PATHING,
	flee: fleeWithSearch(rodent.flee),
};

// ---------------------------------------------------------------------------------------------
// crow
// ---------------------------------------------------------------------------------------------

const crow = AI_TYPES.crow as Record<string, Record<string, unknown>>;

export const CROW_AI_CONFIG = {
	...crow,
	wander: crow.wander as unknown as WanderConfig,
	flee: withRadians<{
		legTiles: Range;
		coneHalfAngle: number;
		speedFactor: number;
		targetAttempts: number;
		leaveChance: number;
	}>(crow.flee, 'coneHalfAngle'),
} as {
	spawnSafetyRadius: number;
	frameDurations: Record<string, number>;
	wander: WanderConfig;
	flee: {
		legTiles: Range;
		coneHalfAngle: number;
		speedFactor: number;
		targetAttempts: number;
		leaveChance: number;
	};
	landing: { playerClearanceTiles: number };
	flight: {
		cruiseAltitudePx: number;
		climbPxPerSecond: number;
		descentTiles: number;
		shadowMinAltitudePx: number;
	};
	departMaxSeconds: number;
};

// ---------------------------------------------------------------------------------------------
// bat
// ---------------------------------------------------------------------------------------------

const bat = AI_TYPES.bat as Record<string, Record<string, unknown>>;

export const BAT_AI_CONFIG = {
	...bat,
	wander: withRadians<WanderConfig & { turnHalfAngle: number }>(
		bat.wander,
		'turnHalfAngle',
	),
	flee: withRadians<{
		legTiles: Range;
		coneHalfAngle: number;
		speedFactor: number;
		targetAttempts: number;
	}>(bat.flee, 'coneHalfAngle'),
} as {
	spawnSafetyRadius: number;
	frameDurations: Record<string, number>;
	wander: WanderConfig & { turnHalfAngle: number };
	weave: { amplitudePx: Range; cycles: Range };
	perch: {
		searchSeconds: number;
		legTiles: Range;
		attempts: number;
		repickSeconds: number;
	};
	flee: {
		legTiles: Range;
		coneHalfAngle: number;
		speedFactor: number;
		targetAttempts: number;
	};
	landing: {
		playerClearanceTiles: number;
		perchReachTiles: number;
		perchSlides: readonly (readonly [number, number])[];
		perchDepthPx: number;
		hangHeightFraction: number;
		wallFacePx: number;
	};
	flight: {
		cruiseAltitudePx: number;
		climbPxPerSecond: number;
		descentTiles: number;
		shadowMinAltitudePx: number;
	};
};

// ---------------------------------------------------------------------------------------------
// dog
// ---------------------------------------------------------------------------------------------

interface DogYaml {
	maxTamedDogs: number;
	spawnSafetyRadius: number;
	loseRadiusFactor: number;
	leashOuterTiles: number;
	leashInnerTiles: number;
	wander: WanderConfig;
	flee: Omit<FleeConfig, 'search'>;
	pathing?: PathingConfig;
	walkSoundInterval: number;
	biteWindup: number;
	attackFrameDuration: number;
	boredTimeout: number;
	lostSightTimeout: number;
	tamedSpawnDistanceRange: Range;
	tamedSpawnAttempts: number;
}
const dog = AI_TYPES.dog as unknown as DogYaml;

export const DOG_AI_CONFIG = {
	...dog,
	pathing: dog.pathing ?? DEFAULT_PATHING,
	flee: fleeWithSearch(dog.flee),
};

/** How many dogs the player may have tamed at once, globally. */
export const MAX_TAMED_DOGS = dog.maxTamedDogs;

// ---------------------------------------------------------------------------------------------
// deer
// ---------------------------------------------------------------------------------------------

const deer = AI_TYPES.deer as Record<string, Record<string, unknown>>;
const deerFlee = deer.flee as Record<string, unknown> & {
	search: Record<string, unknown>;
};

export const DEER_AI_CONFIG = {
	...deer,
	pathing:
		(deer.pathing as unknown as PathingConfig | undefined) ?? DEFAULT_PATHING,
	wander: deer.wander as unknown as WanderConfig,
	flee: {
		...deerFlee,
		search: withRadians<FleeSearchConfig>(deerFlee.search, 'coneHalfAngle'),
	} as unknown as FleeConfig,
	corneredSearch: withRadians<FleeSearchConfig>(
		deer.corneredSearch,
		'coneHalfAngle',
	),
} as unknown as {
	spawnSafetyRadius: number;
	frameDurations: Record<string, number>;
	pathing: PathingConfig;
	wander: WanderConfig;
	grazeChance: number;
	flee: FleeConfig;
	corneredSearch: FleeSearchConfig;
	walkSoundInterval: number;
	herdSpreadTiles: number;
};

/** Seconds per frame of each of an aiType's sheets (`frameDurations`); empty for an aiType that sets none. */
export function aiFrameDurations(aiType: string): Record<string, number> {
	return (
		(AI_TYPES[aiType] as { frameDurations?: Record<string, number> })
			?.frameDurations ?? {}
	);
}
