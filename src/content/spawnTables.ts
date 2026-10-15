import { randomInRange, type Range } from '../entities/actors/AiConfig';
import { loadEntries } from './yamlRegistry';

/** One entry of `content/data/spawn-tables/*.yaml`. */
export interface SpawnTable {
	id: string;
	/** Odds (0-1) a map rolls this table at all. */
	chance: number;
	/** [min, max] spawned when it does. */
	count: Range;
	entries: { mobId: string; weight: number }[];
}

const MODULES = import.meta.glob<string>('/content/data/spawn-tables/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

export const SPAWN_TABLES = loadEntries<SpawnTable>(MODULES);

/**
 * How many to spawn. A fixed count (min === max) rolls nothing, so it leaves the seeded RNG stream
 * alone; a range is rounded like every other ambient spawn.
 */
export function rollSpawnCount([min, max]: Range): number {
	return min === max ? min : Math.round(randomInRange([min, max]));
}
