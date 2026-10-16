import { randomInRange, type Range } from '../entities/actors/AiConfig';
import type { EnemyType } from '../entities/actors/EnemyTypes';
import type { Difficulty } from '../entities/world/Difficulty';
import { simRandom } from '../Rng';
import { biomeAllowsSpawnTable } from './biomes';
import { ENEMY_TYPES } from './enemies';
import { loadEntries } from './yamlRegistry';

/** One weighted pick of a spawn table. `needsMobId`: only on offer once the group already has that mob. */
export interface SpawnEntry {
	mobId: string;
	weight: number;
	needsMobId?: string;
}

/** What a hostile table's spot must be: any walkable ground, inside a forest, or a full water tile (static tables). */
export type SpawnSurface = '' | 'forest-floor' | 'water';

/** A time-of-day condition: night is the clock's night window (`isSleepTime`, the one the night caps use), day the rest. */
export type SpawnPhase = 'day' | 'night';

/** A static table's placement rule: the map generator places its mobs on fixed seeded spots. See `_common.yaml`. */
export interface SpawnPlacement {
	spacing: number;
	shoreDistance: number;
	/** World-clock seconds a killed one stays dead, keyed by its spot's id. */
	respawnDelay: number;
}

/** One entry of `content/data/spawn-tables/*.yaml`; the fields are documented in its `_common.yaml`. */
export interface SpawnTable {
	id: string;
	/** Odds (0-1) a map rolls this table at all; a wave table: odds it claims a spot it matches. */
	chance: number;
	/** [min, max] spawned when it does; a wave table: the group a claimed spot spawns. */
	count: Range;
	/** Chunk id prefixes the table is limited to; empty = every map. */
	mapPrefixes: string[];
	entries: SpawnEntry[];
	/** A herd's other members, picked after the leader (`entries`); empty = no herd. */
	followers: SpawnEntry[];
	/** Hostile tables: the map tiers it rolls on; empty = every tier. */
	tiers: Difficulty[];
	/** Hostile tables: what the spot must be. */
	surface: SpawnSurface;
	/** Times of day it rolls in; empty = any. */
	phases: SpawnPhase[];
	/** Weathers (`content/data/weather/` ids) it rolls in, as the player sees it where they stand; empty = any. */
	weather: string[];
	/** Null = rolled at runtime; set = a static table the map generator places. */
	placement: SpawnPlacement | null;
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

/** The moment a table is rolled in: the time of day and the weather. */
export interface SpawnMoment {
	night: boolean;
	/** The weather the player sees where they stand (`weatherRuntime.here`). */
	weather: string;
}

/** Whether a table's time-of-day and weather conditions hold right now. Every system checks this before it rolls a table. */
export function spawnTableActive(
	table: SpawnTable,
	moment: SpawnMoment,
): boolean {
	return (
		(table.phases.length === 0 ||
			table.phases.includes(moment.night ? 'night' : 'day')) &&
		(table.weather.length === 0 || table.weather.includes(moment.weather))
	);
}

/** Everything about one spot (and the moment) a hostile wave table's conditions read. */
export interface SpawnSpot extends SpawnMoment {
	/** The chunk being spawned on, for `mapPrefixes`. */
	mapId: string;
	/** The tier at the spot: its overworld area's, the wilderness tier between areas, the room's indoors. */
	tier: Difficulty;
	/** The biome under the spot (`content/data/biomes/`); null in a room, where every table is allowed. */
	biome: string | null;
	/** Whether the spot is forest floor (`MapSystem.getForestMask`). */
	forestFloor: boolean;
}

const isHostile = (table: SpawnTable) =>
	table.entries.length > 0 &&
	table.entries.every((e) => e.mobId in ENEMY_TYPES);

/** The hostile tables a wave rolls from (placement null), in id order: the order a spot tries its chance < 1 tables in. */
const WAVE_TABLES = Object.values(SPAWN_TABLES)
	.filter((t) => isHostile(t) && !t.placement)
	.sort((a, b) => a.id.localeCompare(b.id));

/** Whether a hostile wave table may roll at a spot: its tier, surface, time, weather, the biome's list and its map prefixes. */
export function waveTableAllows(table: SpawnTable, spot: SpawnSpot): boolean {
	return (
		(table.tiers.length === 0 || table.tiers.includes(spot.tier)) &&
		(table.surface === '' ||
			(table.surface === 'forest-floor' && spot.forestFloor)) &&
		spawnTableActive(table, spot) &&
		biomeAllowsSpawnTable(spot.biome, table.id) &&
		spawnTableAllows(table, { id: spot.mapId })
	);
}

/** One entry by weight. */
function pick<E extends SpawnEntry>(entries: readonly E[]): E {
	let total = 0;
	for (const e of entries) total += e.weight;
	const r = simRandom() * total;
	let cumulative = 0;
	for (const e of entries) {
		cumulative += e.weight;
		if (r <= cumulative) return e;
	}
	return entries[0];
}

/**
 * The rest of a group after its leader: `count` rolled, each member picked from `followers` (a
 * `needsMobId` one only once the group has that mob), or from `entries` when the table has no
 * followers. A fixed count of one rolls nothing.
 */
function rollFollowers(table: SpawnTable, leader: EnemyType): EnemyType[] {
	const group = [leader];
	const size = rollSpawnCount(table.count);
	while (group.length < size) {
		const pool =
			table.followers.length > 0
				? table.followers.filter(
						(f) => !f.needsMobId || group.includes(f.needsMobId),
					)
				: table.entries;
		if (pool.length === 0) break;
		group.push(pick(pool).mobId);
	}
	return group;
}

/**
 * The hostile group a wave spawn at `spot` turns out to be: its leader first, then the rest of the
 * table's `count`; empty when no table rolls there. The matching tables with chance < 1 (the bears)
 * are tried first, each against its chance, in id order; a spawn none of them claims draws its
 * leader by weight from the entries of every matching chance-1 table (the tier's mix), and its group
 * from that leader's table. A spot with only the tier's mix of single spawns spends exactly one roll.
 * `tables` is every hostile wave table, in id order; a test passes its own.
 */
export function rollWaveGroup(
	spot: SpawnSpot,
	tables: readonly SpawnTable[] = WAVE_TABLES,
): EnemyType[] {
	const pool: (SpawnEntry & { table: SpawnTable })[] = [];
	for (const table of tables) {
		if (!waveTableAllows(table, spot)) continue;
		if (table.chance >= 1)
			for (const e of table.entries) pool.push({ ...e, table });
		else if (simRandom() < table.chance)
			return rollFollowers(table, pick(table.entries).mobId);
	}
	if (pool.length === 0) return [];
	const leader = pick(pool);
	return rollFollowers(leader.table, leader.mobId);
}
