import { randomInRange, type Range } from '../entities/actors/AiConfig';
import { loadEntries } from './yamlRegistry';

/** One weighted pick of a spawn table. `needsMobId`: only on offer once the group already has that mob. */
export interface SpawnEntry {
	mobId: string;
	weight: number;
	needsMobId?: string;
}

/** One entry of `content/data/spawn-tables/*.yaml`. */
export interface SpawnTable {
	id: string;
	/** Odds (0-1) a map rolls this table at all. */
	chance: number;
	/** [min, max] spawned when it does. */
	count: Range;
	/** Chunk id prefixes the table is limited to; empty = every map. */
	mapPrefixes: string[];
	entries: SpawnEntry[];
	/** A herd's other members, picked after the leader (`entries`); empty = no herd. */
	followers: SpawnEntry[];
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

/** Whether a map may roll this table: any map, or one whose chunk id starts with a listed prefix. */
export function spawnTableAllows(
	table: SpawnTable,
	chunk: { id: string },
): boolean {
	return (
		table.mapPrefixes.length === 0 ||
		table.mapPrefixes.some((prefix) => chunk.id.startsWith(prefix))
	);
}
