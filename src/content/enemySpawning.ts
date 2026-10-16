import { parse } from 'yaml';
import type { Range } from '../entities/actors/AiConfig';
import type { Difficulty } from '../entities/world/Difficulty';

/** One tier's caps and wave pacing (`content/config/enemy-spawning.yaml` `tiers`). */
export interface SpawnTierConfig {
	maxEnemies: number;
	nearbyCap: number;
	initialCount: number;
	batch: Range;
	interval: Range;
	overworldCap: number;
}

/** `content/config/enemy-spawning.yaml`: how many hostile mobs are alive and how fast waves come. Each key is documented in the YAML. */
export interface EnemySpawningConfig {
	tiers: Record<Difficulty, SpawnTierConfig>;
	indoorTilesPerEnemy: number;
	roomClearedRespawnDelay: number;
	spawnRing: { min: number; max: number };
	nearbyMarginTiles: number;
	nightCapMultiplier: number;
	groupSpreadTiles: number;
	overworld: {
		wildernessTier: Difficulty;
		offCameraMarginTiles: number;
		ringOuterTiles: number;
		activeRadiusTiles: number;
		despawnRadiusTiles: number;
		lingerSeconds: number;
		maxEnemies: number;
		staticRadiusTiles: number;
		staticDespawnTiles: number;
		staticCheckSeconds: number;
	};
}

const MODULES = import.meta.glob<string>(
	'/content/config/enemy-spawning.yaml',
	{ query: '?raw', import: 'default', eager: true },
);

export const ENEMY_SPAWNING = parse(
	Object.values(MODULES)[0],
) as EnemySpawningConfig;

/** A cap at night: every tier's caps scale by `nightCapMultiplier`, so the dark is a little more crowded without a second table. */
export function nightScaledCap(cap: number, night: boolean): number {
	return night ? Math.round(cap * ENEMY_SPAWNING.nightCapMultiplier) : cap;
}
