import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { buildComponentGrid } from '../components/Pathfinding';
import type { CollisionWorld } from '../components/CollisionWorld';
import { BIOMES } from '../content/biomes';
import {
	rollWaveGroup,
	SPAWN_TABLES,
	spawnTableActive,
	type SpawnSpot,
	type SpawnTable,
} from '../content/spawnTables';
import { Difficulty } from '../entities/world/Difficulty';
import { seedSimRandom } from '../Rng';
import { tableSpawnFieldFor } from '../systems/actors/AiShared';
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';

/** A hostile wave table as the YAML would spell it, every condition open unless overridden. */
const table = (over: Partial<SpawnTable>): SpawnTable => ({
	id: 'test-table',
	chance: 1,
	count: [1, 1],
	mapPrefixes: [],
	tiers: [],
	surface: '',
	phases: [],
	weather: [],
	entries: [{ mobId: 'walker-zombie', weight: 1 }],
	followers: [],
	placement: null,
	...over,
});

const spot = (over: Partial<SpawnSpot> = {}): SpawnSpot => ({
	mapId: 'overworld',
	tier: Difficulty.MODERATE,
	biome: null,
	forestFloor: false,
	night: false,
	weather: 'clear',
	...over,
});

beforeEach(() => seedSimRandom(3));

describe('spawn-table conditions: time of day and weather', () => {
	it('rolls a table only in its phases and its weather; empty lists mean any', () => {
		const night = table({ phases: ['night'] });
		const rain = table({ weather: ['rain'] });
		expect(spawnTableActive(table({}), spot())).toBe(true);
		expect(spawnTableActive(night, spot())).toBe(false);
		expect(spawnTableActive(night, spot({ night: true }))).toBe(true);
		expect(spawnTableActive(rain, spot())).toBe(false);
		expect(spawnTableActive(rain, spot({ weather: 'rain' }))).toBe(true);
	});

	it('keeps a wave table out of a spot whose moment it does not match', () => {
		const tables = [table({ phases: ['night'] })];
		expect(rollWaveGroup(spot(), tables)).toEqual([]);
		expect(rollWaveGroup(spot({ night: true }), tables)).toEqual([
			'walker-zombie',
		]);
	});

	it('lists every table with both conditions, so the YAML always says when it rolls', () => {
		for (const t of Object.values(SPAWN_TABLES)) {
			expect(Array.isArray(t.phases), t.id).toBe(true);
			expect(Array.isArray(t.weather), t.id).toBe(true);
		}
	});
});

describe('spawn-table groups', () => {
	it('spawns count members: the leader from entries, the rest from followers', () => {
		const pack = table({
			count: [3, 3],
			entries: [{ mobId: 'soldier-zombie', weight: 1 }],
			followers: [{ mobId: 'walker-zombie', weight: 1 }],
		});
		expect(rollWaveGroup(spot(), [pack])).toEqual([
			'soldier-zombie',
			'walker-zombie',
			'walker-zombie',
		]);
	});

	it('offers a needsMobId follower only once the group has that mob', () => {
		const pack = table({
			count: [4, 4],
			entries: [{ mobId: 'walker-zombie', weight: 1 }],
			followers: [
				{ mobId: 'sprinter-zombie', weight: 1, needsMobId: 'soldier-zombie' },
			],
		});
		// No soldier in the group, so the only follower is never on offer: the group stays a leader.
		expect(rollWaveGroup(spot(), [pack])).toEqual(['walker-zombie']);
	});

	it('draws a group of more entries when the table has no followers', () => {
		const pack = table({ count: [2, 2] });
		expect(rollWaveGroup(spot(), [pack])).toEqual([
			'walker-zombie',
			'walker-zombie',
		]);
	});

	it('keeps every YAML wave table a single spawn until one is authored as a group', () => {
		// Not a rule, a record: a group table changes the balance, so adding one should be a choice.
		for (const t of Object.values(SPAWN_TABLES))
			if (
				t.entries.some(
					(e) => e.mobId.endsWith('-zombie') || e.mobId.endsWith('-bear'),
				)
			)
				expect(t.count, t.id).toEqual([1, 1]);
	});
});

describe('ambient spawns honour the biome list', () => {
	const W = 20;
	const H = 4;
	const chunk = {
		id: 'overworld',
		streamed: true,
		width: W,
		height: H,
		layers: [],
		interactables: [],
	} as unknown as MapChunk;
	const lists = Object.fromEntries(
		Object.values(BIOMES).map((b) => [b.id, b.spawnTables]),
	);
	const without = Object.keys(lists).find(
		(id) => !lists[id].includes('deer-herds'),
	)!;
	const withIt = Object.keys(lists).find((id) =>
		lists[id].includes('deer-herds'),
	)!;
	const mapSystem = {
		isTileSolid: () => false,
		getPlayableMask: () => new Uint8Array(W * H).fill(1),
		getComponentGrid: () => buildComponentGrid(W, H, () => false),
		overworld: { biomeAt: (col: number) => (col < 10 ? without : withIt) },
	} as unknown as MapSystem;
	const collisionWorld = {
		isBoxClear: () => true,
	} as unknown as CollisionWorld;

	it('lists only the tiles whose biome lists the table on the overworld', () => {
		const field = tableSpawnFieldFor(
			mapSystem,
			collisionWorld,
			chunk,
			{ x: 0, y: 0 },
			'deer-herds',
		);
		expect(field.openTiles.length).toBe((W - 10) * H);
		expect(field.openTiles.every((t) => t.col >= 10)).toBe(true);
	});

	it('leaves a room whole: a room has no biome and allows every table', () => {
		const field = tableSpawnFieldFor(
			mapSystem,
			collisionWorld,
			{ ...chunk, streamed: false } as MapChunk,
			{ x: 0, y: 0 },
			'deer-herds',
		);
		expect(field.openTiles.length).toBe(W * H);
	});
});
