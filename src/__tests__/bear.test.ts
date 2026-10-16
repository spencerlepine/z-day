import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { existsSync } from 'node:fs';
import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { buildComponentGrid } from '../components/Pathfinding';
import type { AABB } from '../components/Physics';
import type { CollisionWorld } from '../components/CollisionWorld';
import { servedFile } from '../../content/servedPaths';
import { TILE_SIZE } from '../constants';
import { ItemCategoryContract } from '../contract/Categories';
import { EnemyState } from '../entities/actors/Enemy';
import { ENEMY_TYPES } from '../content/enemies';
import {
	rollWaveGroup,
	SPAWN_TABLES,
	type SpawnSpot,
} from '../content/spawnTables';
import { Difficulty } from '../entities/world/Difficulty';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { itemContractCategoryOf } from '../entities/ContractContent';
import { ItemId } from '../entities/items/ItemId';
import {
	ITEM_REGISTRY,
	resolveLoot,
	resolveLootTable,
} from '../entities/items/ItemRegistry';
import { Rarity } from '../entities/items/Rarity';
import { gameStore } from '../state/gameStore';
import { EnemySystem } from '../systems/actors/EnemySystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';
import { seedSimRandom } from '../Rng';
import { freshGame } from './contract/fixtures';

/**
 * An ASCII stretch of overworld: `#` a wall, `F` forest floor, `.` open ground outside the forest.
 * The player stands in the west field, which the camera sees; the forest is the east half, off
 * camera, so it is where a wave spawn lands.
 */
const ROWS = [
	'##############################',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'#.............FFFFFFFFFFFFFFF#',
	'##############################',
];
const WIDTH = ROWS[0].length;
const HEIGHT = ROWS.length;
const charAt = (col: number, row: number) => ROWS[row]?.[col] ?? '#';
const isSolid = (col: number, row: number) => charAt(col, row) === '#';

const overlaps = (a: AABB, b: AABB) =>
	a.x < b.x + b.width &&
	a.x + a.width > b.x &&
	a.y < b.y + b.height &&
	a.y + a.height > b.y;
const WALLS: AABB[] = [];
for (let row = 0; row < HEIGHT; row++)
	for (let col = 0; col < WIDTH; col++)
		if (isSolid(col, row))
			WALLS.push({
				x: col * TILE_SIZE,
				y: row * TILE_SIZE,
				width: TILE_SIZE,
				height: TILE_SIZE,
			});
const isBoxClear = (box: AABB) => !WALLS.some((w) => overlaps(box, w));
const componentGrid = buildComponentGrid(WIDTH, HEIGHT, isSolid);
const solidGrid = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
	isSolid(i % WIDTH, Math.floor(i / WIDTH)) ? 1 : 0,
);
const forestMask = (forest: boolean) =>
	Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
		forest && charAt(i % WIDTH, Math.floor(i / WIDTH)) === 'F' ? 1 : 0,
	);

const CHUNK = {
	id: 'overworld',
	streamed: true,
	width: WIDTH,
	height: HEIGHT,
	tileSize: TILE_SIZE,
	spawnX: 2,
	spawnY: 2,
	tilesets: [],
	layers: [],
	interactables: [],
} as unknown as MapChunk;

const DT = 1 / 60;
const BEARS = ['grizzly-bear', 'spirit-bear'];

function placePlayerAt(col: number, row: number) {
	gameStore.getState().updatePosition({
		x: col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2,
		y: row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2,
	});
}

function makeSystem(hasForest = true, biome = 'forest'): EnemySystem {
	const animationSystem = {
		load: async () => {},
		getSet: () => undefined,
		play: () => {},
		update: () => null,
		reset: () => {},
		headroom: () => 0,
	} as unknown as AnimationSystem;
	const forest = forestMask(hasForest);
	const mapSystem = {
		isTileSolid: () => false,
		getSolidGrid: () => solidGrid,
		getComponentGrid: () => componentGrid,
		getPlayableMask: () => new Uint8Array(WIDTH * HEIGHT).fill(1),
		getForestMask: () => forest,
		getExitBoxes: () => [],
		getColliders: () => [],
		// No area: the wilderness tier (moderate); the whole stretch is one biome.
		overworld: { areaAt: () => null, biomeAt: () => biome, areas: [] },
	} as unknown as MapSystem;
	// Moves straight unless the destination overlaps a wall — enough for chasing across the field.
	const collisionWorld = {
		chunk: CHUNK,
		dynamicColliders: [],
		actorColliders: [],
		actorBlockers: [],
		refresh: () => {},
		isBoxClear: (box: AABB) => isBoxClear(box),
		isSegmentClear: () => true,
		separation: (
			_k: unknown,
			_s: unknown,
			_b: unknown,
			out: { x: number; y: number },
		) => {
			out.x = 0;
			out.y = 0;
			return out;
		},
		bodiesFor: (_k: unknown, _s: unknown, out: AABB[]) => {
			out.length = 0;
			return out;
		},
		resolve: (box: AABB, v: { x: number; y: number }) =>
			isBoxClear({ ...box, x: box.x + v.x, y: box.y + v.y })
				? v
				: { x: 0, y: 0 },
	} as unknown as CollisionWorld;
	// The game's 320x180 view on the player in the west field: the forest past column 14 is off it.
	const camera = new Camera(320, 180);
	camera.follow(2 * TILE_SIZE, 7 * TILE_SIZE);
	const soundSystem = {
		play: () => {},
		playAt: () => {},
		playAtOnce: () => {},
		stop: () => {},
	} as unknown as SoundSystem;
	return new EnemySystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		new Container(),
		new Container(),
	);
}

const isBear = (type: string) => BEARS.includes(type);

/** Re-enters the overworld until a bear lands, then keeps only it — the bear is the subject, not the dice. */
async function spawnedSystem(): Promise<EnemySystem> {
	const system = makeSystem();
	await system.init();
	for (
		let i = 0;
		i < 400 && !system.getEnemies().some((e) => isBear(e.typeName));
		i++
	)
		system.spawnForChunk(CHUNK);
	const bear = system.getEnemies().find((e) => isBear(e.typeName));
	expect(bear).toBeDefined();
	system.spawnForChunk(
		CHUNK,
		system.snapshotMobs().filter((m) => isBear(m.type)),
	);
	expect(system.getEnemies()).toHaveLength(1);
	return system;
}

describe('bear spawning', () => {
	beforeEach(() => {
		freshGame();
		seedSimRandom(12);
		placePlayerAt(2, 7);
	});

	/** A wave spot on the overworld, in the forest unless told otherwise. */
	const spot = (over: Partial<SpawnSpot> = {}): SpawnSpot => ({
		mapId: 'overworld',
		tier: Difficulty.MODERATE,
		biome: 'forest',
		forestFloor: true,
		night: false,
		weather: 'clear',
		...over,
	});

	it('rolls a bear only on forest floor, in a forest that lists the bears', () => {
		const bears = (s: SpawnSpot) => {
			let n = 0;
			for (let i = 0; i < 2000; i++) if (isBear(rollWaveGroup(s)[0] ?? '')) n++;
			return n;
		};
		expect(bears(spot())).toBeGreaterThan(0);
		expect(bears(spot({ forestFloor: false }))).toBe(0);
		// Meadow has forest floor but doesn't list forest-bears; a room has neither biome nor forest.
		expect(bears(spot({ biome: 'meadow' }))).toBe(0);
		expect(bears(spot({ biome: null, forestFloor: false }))).toBe(0);
	});

	it('rolls roughly 95% brown and 5% spirit, and never from the zombie wave tables', () => {
		const counts = { ['grizzly-bear']: 0, ['spirit-bear']: 0 };
		for (let i = 0; i < 40000; i++) {
			const [type] = rollWaveGroup(spot());
			if (type && isBear(type)) counts[type as keyof typeof counts]++;
		}
		const total = counts['grizzly-bear'] + counts['spirit-bear'];
		expect(total).toBeGreaterThan(500);
		expect(counts['spirit-bear'] / total).toBeGreaterThan(0.02);
		expect(counts['spirit-bear'] / total).toBeLessThan(0.09);
		expect(
			SPAWN_TABLES['forest-bears'].entries.map((e) => e.mobId).sort(),
		).toEqual([...BEARS].sort());
		for (const table of Object.values(SPAWN_TABLES))
			if (table.id !== 'forest-bears')
				for (const e of table.entries) expect(BEARS).not.toContain(e.mobId);
	});

	it('spawns no bear in a room or on overworld land with no forest', async () => {
		for (const [chunk, forest] of [
			[
				{ ...CHUNK, streamed: false, indoor: true, difficulty: 'moderate' },
				true,
			],
			[CHUNK, false],
		] as const) {
			const system = makeSystem(forest);
			await system.init();
			for (let i = 0; i < 60; i++) {
				system.spawnForChunk(chunk as unknown as MapChunk);
				expect(system.getEnemies().some((e) => isBear(e.typeName))).toBe(false);
			}
		}
	});

	it('puts a bear on overworld forest floor, off camera, risen and idle', async () => {
		const system = await spawnedSystem();
		const [bear] = system.getEnemies();
		expect(
			charAt(
				Math.floor(bear.centerX / TILE_SIZE),
				Math.floor(bear.centerY / TILE_SIZE),
			),
		).toBe('F');
		expect(bear.state).toBe(EnemyState.IDLE);
	});

	it('replays identically from the same seed', async () => {
		const run = async () => {
			seedSimRandom(99);
			const system = makeSystem();
			await system.init();
			const seen: string[] = [];
			for (let i = 0; i < 40; i++) {
				system.spawnForChunk(CHUNK);
				for (const e of system.getEnemies())
					seen.push(`${e.typeName}@${e.x},${e.y}`);
			}
			return seen;
		};
		expect(await run()).toEqual(await run());
	});

	it('restores a saved bear with its health, instead of rolling a new one', async () => {
		const system = await spawnedSystem();
		system.getEnemies()[0].health = 77;
		const saved = system.snapshotMobs();
		expect(saved).toHaveLength(1);

		seedSimRandom(5);
		system.spawnForChunk(CHUNK, saved);
		const [bear] = system.getEnemies();
		expect(system.getEnemies()).toHaveLength(1);
		expect(bear.typeName).toBe(saved[0].type);
		expect(bear.health).toBe(77);
	});

	it('does not count against the wave caps', async () => {
		const system = await spawnedSystem();
		expect(ENEMY_TYPES[system.getEnemies()[0].typeName].wildlife).toBe(true);
	});
});

describe('bear combat', () => {
	beforeEach(() => {
		// The health bar sizes its text off the display's pixel ratio.
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		freshGame();
		seedSimRandom(12);
		placePlayerAt(2, 7);
	});

	it('chases a player in range and mauls them through damagePlayer', async () => {
		const system = await spawnedSystem();
		const bear = system.getEnemies()[0];
		// Stand the player 3 tiles west of the bear, inside its awareness radius.
		const col = Math.floor(bear.centerX / TILE_SIZE) - 3;
		placePlayerAt(Math.max(col, 1), Math.floor(bear.centerY / TILE_SIZE));
		const before = gameStore.getState().health;

		let attacked = false;
		for (let i = 0; i < 60 * 8; i++) {
			system.update(DT);
			if (bear.state === EnemyState.ATTACK) attacked = true;
		}

		expect(attacked).toBe(true);
		expect(gameStore.getState().health).toBeLessThan(before);
	});

	it('is far tougher than a zombie, and the spirit bear tougher than the brown', () => {
		const brown = ENEMY_TYPES['grizzly-bear'].stats;
		const spirit = ENEMY_TYPES['spirit-bear'].stats;
		expect(brown.health).toBeGreaterThan(
			ENEMY_TYPES['walker-zombie'].stats.health * 3,
		);
		expect(spirit.health).toBeGreaterThan(brown.health);
		expect(spirit.attack).toBeGreaterThan(brown.attack);
	});

	it('rotates through a bite and two claw swipes', () => {
		for (const type of BEARS) {
			const animations = (ENEMY_TYPES[type].abilities ?? []).map(
				(a) => a.animation,
			);
			expect(animations.sort()).toEqual(['attack', 'swipe_l', 'swipe_r']);
		}
	});

	it('a lethal hit removes the bear and drops its loot once', async () => {
		const system = await spawnedSystem();
		const dropEnemyLoot = vi.fn();
		system.setItemSystem({ dropEnemyLoot } as never);
		const bear = system.getEnemies()[0];
		const result = system.damageEnemy(0, bear.health + 1);
		expect(result.killed).toBe(true);
		expect(system.getEnemies()).toHaveLength(0);
		expect(dropEnemyLoot).toHaveBeenCalledTimes(1);
	});
});

describe('bear journal art', () => {
	it('gives both bears a profile pic that exists on disk', () => {
		for (const type of BEARS) {
			const { portrait } = ENEMY_TYPES[type];
			expect(portrait, type).toBeDefined();
			expect(
				existsSync(servedFile(portrait ?? '')),
				`${type}: ${portrait}`,
			).toBe(true);
		}
	});
});

describe('bear drops', () => {
	beforeEach(() => seedSimRandom(31));

	it('always drops raw meat, and only rarely the bear claw', () => {
		let claws = 0;
		const kills = 4000;
		for (let i = 0; i < kills; i++) {
			const drops = resolveLoot('grizzly-bear');
			expect(drops.some((d) => d.itemId === ItemId.RAW_MEAT)).toBe(true);
			if (drops.some((d) => d.itemId === ItemId.BEAR_CLAW)) claws++;
		}
		expect(claws / kills).toBeGreaterThan(0.03);
		expect(claws / kills).toBeLessThan(0.08);
	});

	it('no other enemy drops the claw', () => {
		for (const type of Object.keys(ENEMY_TYPES)) {
			if (BEARS.includes(type)) continue;
			for (let i = 0; i < 300; i++)
				expect(
					resolveLoot(type).some((d) => d.itemId === ItemId.BEAR_CLAW),
					type,
				).toBe(false);
		}
	});
});

describe('bear claw', () => {
	it('is a 99-attack legendary melee weapon', () => {
		const def = ITEM_REGISTRY[ItemId.BEAR_CLAW];
		expect(def.metadata?.attackStat).toBe(99);
		expect(def.metadata?._rarity).toBe(Rarity.LEGENDARY);
		expect(itemContractCategoryOf(ItemId.BEAR_CLAW)).toBe(
			ItemCategoryContract.MELEE,
		);
	});

	it('never turns up in a rarity-tier roll — only from a bear', () => {
		seedSimRandom(7);
		for (let i = 0; i < 2000; i++)
			expect(
				resolveLootTable([Rarity.LEGENDARY], 3).some(
					(d) => d.itemId === ItemId.BEAR_CLAW,
				),
			).toBe(false);
	});
});
