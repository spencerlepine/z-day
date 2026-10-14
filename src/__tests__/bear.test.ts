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
import {
	BEAR_SPAWN_WEIGHTS,
	ENEMY_TYPES,
	EnemyType,
	SPAWN_WEIGHTS_BY_DIFFICULTY,
} from '../entities/actors/EnemyTypes';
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
 * An ASCII map: `#` a wall, `F` forest floor, `.` open ground outside the forest. The player
 * stands in the west field; the forest is the east half.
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
	id: 'bear_test',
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

function placePlayerAt(col: number, row: number) {
	gameStore.getState().updatePosition({
		x: col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2,
		y: row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2,
	});
}

function makeSystem(hasForest = true): EnemySystem {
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
	const camera = new Camera(WIDTH * TILE_SIZE * 2, HEIGHT * TILE_SIZE * 2);
	camera.follow((WIDTH * TILE_SIZE) / 2, (HEIGHT * TILE_SIZE) / 2);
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

/** Spawns until the bear roll lands — the bear is the subject, not the dice. */
async function spawnedSystem(): Promise<EnemySystem> {
	const system = makeSystem();
	await system.init();
	for (let i = 0; i < 200 && system.getEnemies().length === 0; i++)
		system.spawnForChunk(CHUNK);
	expect(system.getEnemies().length).toBeGreaterThan(0);
	return system;
}

const BEARS = [EnemyType.GRIZZLY_BEAR, EnemyType.SPIRIT_BEAR];

describe('bear spawning', () => {
	beforeEach(() => {
		freshGame();
		seedSimRandom(12);
		placePlayerAt(2, 7);
	});

	it('spawns nothing indoors or on a map with no forest', async () => {
		for (const [chunk, forest] of [
			[{ ...CHUNK, indoor: true }, true],
			[CHUNK, false],
		] as const) {
			const system = makeSystem(forest);
			await system.init();
			for (let i = 0; i < 60; i++)
				system.spawnForChunk(chunk as unknown as MapChunk);
			expect(system.getEnemies().length).toBe(0);
		}
	});

	it('puts a lone bear on forest floor, risen and idle', async () => {
		const system = await spawnedSystem();
		const enemies = system.getEnemies();
		expect(enemies).toHaveLength(1);
		const [bear] = enemies;
		expect(BEARS).toContain(bear.typeName);
		expect(
			charAt(
				Math.floor(bear.centerX / TILE_SIZE),
				Math.floor(bear.centerY / TILE_SIZE),
			),
		).toBe('F');
		expect(bear.state).toBe(EnemyState.IDLE);
	});

	it('rolls roughly 95% brown and 5% spirit, and never from the zombie wave tables', async () => {
		const system = makeSystem();
		await system.init();
		const counts = { [EnemyType.GRIZZLY_BEAR]: 0, [EnemyType.SPIRIT_BEAR]: 0 };
		for (let i = 0; i < 4000; i++) {
			system.spawnForChunk(CHUNK);
			for (const e of system.getEnemies())
				counts[e.typeName as keyof typeof counts]++;
		}
		const total =
			counts[EnemyType.GRIZZLY_BEAR] + counts[EnemyType.SPIRIT_BEAR];
		expect(total).toBeGreaterThan(500);
		expect(counts[EnemyType.SPIRIT_BEAR] / total).toBeGreaterThan(0.02);
		expect(counts[EnemyType.SPIRIT_BEAR] / total).toBeLessThan(0.09);
		expect(BEAR_SPAWN_WEIGHTS.map((w) => w.type).sort()).toEqual(
			[...BEARS].sort(),
		);
		for (const table of Object.values(SPAWN_WEIGHTS_BY_DIFFICULTY))
			for (const w of table) expect(BEARS).not.toContain(w.type);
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

		// A fresh roll could land nothing; a saved room must bring the same bear back regardless.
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
		const brown = ENEMY_TYPES[EnemyType.GRIZZLY_BEAR].stats;
		const spirit = ENEMY_TYPES[EnemyType.SPIRIT_BEAR].stats;
		expect(brown.health).toBeGreaterThan(
			ENEMY_TYPES[EnemyType.WALKER_ZOMBIE].stats.health * 3,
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
			const drops = resolveLoot(EnemyType.GRIZZLY_BEAR);
			expect(drops.some((d) => d.itemId === ItemId.RAW_MEAT)).toBe(true);
			if (drops.some((d) => d.itemId === ItemId.BEAR_CLAW)) claws++;
		}
		expect(claws / kills).toBeGreaterThan(0.03);
		expect(claws / kills).toBeLessThan(0.08);
	});

	it('no other enemy drops the claw', () => {
		for (const type of Object.values(EnemyType)) {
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
