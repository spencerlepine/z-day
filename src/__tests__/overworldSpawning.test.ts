import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));
// A boss's name label is canvas text, which needs a DOM; a bare sprite stands in for it.
vi.mock('../ui/styles/GameText', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../ui/styles/GameText')>();
	const { Sprite } = await import('pixi.js');
	return { ...actual, createWorldText: () => new Sprite() };
});

import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { buildComponentGrid } from '../components/Pathfinding';
import type { AABB } from '../components/Physics';
import type { CollisionWorld } from '../components/CollisionWorld';
import { TILE_SIZE } from '../constants';
import { ENEMY_SPAWNING } from '../content/enemySpawning';
import { SPAWN_TABLES } from '../content/spawnTables';
import type { Enemy } from '../entities/actors/Enemy';
import { EnemyState } from '../entities/actors/Enemy';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { Difficulty } from '../entities/world/Difficulty';
import { gameStore } from '../state/gameStore';
import { advanceWorldClock, globalStore } from '../state/globalStore';
import { EnemySystem } from '../systems/actors/EnemySystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type {
	MapChunk,
	MapPlacedEnemy,
	MapSystem,
} from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';
import type { OverworldArea } from '../systems/world/OverworldStream';
import { seedSimRandom } from '../Rng';
import { freshGame } from './contract/fixtures';

/**
 * The overworld population (`EnemySystem.startOverworld`): an open field walled round, streamed like
 * the overworld, seen through the game's 320x180 camera. The tier under a tile is `world.tierAt`, so
 * a test can draw an area border anywhere.
 */
const WIDTH = 200;
const HEIGHT = 60;
const isSolid = (col: number, row: number) =>
	col <= 0 || row <= 0 || col >= WIDTH - 1 || row >= HEIGHT - 1;
const solidGrid = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
	isSolid(i % WIDTH, Math.floor(i / WIDTH)) ? 1 : 0,
);
const componentGrid = buildComponentGrid(WIDTH, HEIGHT, isSolid);
const isBoxClear = (box: AABB) =>
	!isSolid(Math.floor(box.x / TILE_SIZE), Math.floor(box.y / TILE_SIZE)) &&
	!isSolid(
		Math.floor((box.x + box.width - 1) / TILE_SIZE),
		Math.floor((box.y + box.height - 1) / TILE_SIZE),
	);

const LURKER: MapPlacedEnemy = {
	id: 'swamp-lurkers_30_30',
	type: 'swamp-lurker-zombie',
	x: 30,
	y: 30,
	tableId: 'swamp-lurkers',
};

const BOSS: OverworldArea = {
	id: '024_overworld',
	name: 'Oil Field',
	rect: { x: 60, y: 10, width: 40, height: 40 },
	difficulty: Difficulty.NIGHTMARE,
	ambientMusic: '',
	boss: {
		id: '024_overworld_sand-golem-boss',
		type: 'sand-golem-boss',
		zone: { x: 80, y: 30, radius: 6 },
	},
};

const world = {
	tierAt: (_col: number): Difficulty => Difficulty.MODERATE,
	placed: [] as MapPlacedEnemy[],
	areas: [] as OverworldArea[],
};

const chunk = () =>
	({
		id: 'overworld',
		streamed: true,
		width: WIDTH,
		height: HEIGHT,
		tileSize: TILE_SIZE,
		spawnX: 20,
		spawnY: 30,
		tilesets: [],
		layers: [],
		interactables: [],
		placedEnemies: world.placed,
	}) as unknown as MapChunk;

const DT = 1 / 60;
let camera: Camera;

function placePlayerAt(col: number, row: number) {
	const x = col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2;
	const y = row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2;
	gameStore.getState().updatePosition({ x, y });
	camera.follow(x + PLAYER_STATS.hitboxW / 2, y + PLAYER_STATS.hitboxH / 2);
}

async function makeSystem(): Promise<EnemySystem> {
	const animationSystem = {
		load: async () => {},
		getSet: () => undefined,
		play: () => {},
		update: () => null,
		reset: () => {},
		headroom: () => 0,
	} as unknown as AnimationSystem;
	const mapSystem = {
		isTileSolid: () => false,
		getSolidGrid: () => solidGrid,
		getComponentGrid: () => componentGrid,
		getPlayableMask: () => new Uint8Array(WIDTH * HEIGHT).fill(1),
		getForestMask: () => new Uint8Array(WIDTH * HEIGHT),
		getExitBoxes: () => [],
		getColliders: () => [],
		isLiquidTile: (_c: MapChunk, col: number, row: number) =>
			col === LURKER.x && row === LURKER.y,
		overworld: {
			areaAt: (col: number) => ({ difficulty: world.tierAt(col) }),
			biomeAt: () => 'plains',
			get areas() {
				return world.areas;
			},
		},
	} as unknown as MapSystem;
	const collisionWorld = {
		dynamicColliders: [],
		actorColliders: [],
		actorBlockers: [],
		refresh: () => {},
		isBoxClear: (box: AABB) => isBoxClear(box),
		isSegmentClear: () => true,
		hasLineOfSight: () => false,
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
	const soundSystem = {
		play: () => {},
		playAt: () => {},
		playAtOnce: () => {},
		stop: () => {},
	} as unknown as SoundSystem;
	const system = new EnemySystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		new Container(),
		new Container(),
	);
	await system.init();
	return system;
}

function run(system: EnemySystem, seconds: number) {
	for (let t = 0; t < seconds; t += DT) {
		advanceWorldClock(DT);
		system.update(DT);
	}
}

const o = ENEMY_SPAWNING.overworld;
const tilesFrom = (e: Enemy, col: number, row: number) =>
	Math.max(
		Math.abs(e.centerX / TILE_SIZE - col),
		Math.abs(e.centerY / TILE_SIZE - row),
	);
const waves = (system: EnemySystem) =>
	system.getEnemies().filter((e) => e.placementId === null);
const nearCount = (system: EnemySystem, col: number, row: number) =>
	waves(system).filter((e) => tilesFrom(e, col, row) <= o.activeRadiusTiles)
		.length;
const seen = (e: Enemy) => camera.isVisible(e.x, e.y, e.hitboxW, e.hitboxH);

describe('the overworld population', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		freshGame();
		seedSimRandom(7);
		camera = new Camera(320, 180);
		world.tierAt = () => Difficulty.MODERATE;
		world.placed = [];
		world.areas = [];
		placePlayerAt(20, 30);
	});

	it('spawns its first wave off camera, risen and idle, within the ring', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		const enemies = system.getEnemies();
		expect(enemies).toHaveLength(ENEMY_SPAWNING.tiers.moderate.initialCount);
		for (const e of enemies) {
			expect(seen(e)).toBe(false);
			expect(e.state).toBe(EnemyState.IDLE);
			expect(tilesFrom(e, 20, 30)).toBeLessThanOrEqual(o.ringOuterTiles + 1);
		}
	});

	it("tops the local density up to the tier's cap and never past it, never on camera", async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		let most = 0;
		for (let s = 0; s < 120; s++) {
			const before = new Set(system.getEnemies());
			run(system, 1);
			for (const e of system.getEnemies())
				if (!before.has(e)) expect(seen(e)).toBe(false);
			most = Math.max(most, nearCount(system, 20, 30));
		}
		expect(most).toBe(ENEMY_SPAWNING.tiers.moderate.overworldCap);
	});

	it('keeps waves coming after a long walk, lingers the ones left behind, then removes them', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, 90);
		const behind = waves(system);
		expect(behind.length).toBeGreaterThan(0);

		placePlayerAt(170, 30);
		run(system, o.lingerSeconds * 0.5);
		// Still there for a player who turns straight back, and not holding the new density down.
		for (const e of behind) expect(system.getEnemies()).toContain(e);
		expect(nearCount(system, 170, 30)).toBeGreaterThan(0);

		run(system, o.lingerSeconds);
		for (const e of behind) expect(system.getEnemies()).not.toContain(e);
		expect(nearCount(system, 170, 30)).toBe(
			ENEMY_SPAWNING.tiers.moderate.overworldCap,
		);
	});

	it('never despawns an enemy chasing the player', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		const [chaser] = system.getEnemies();
		chaser.state = EnemyState.CHASE;
		placePlayerAt(170, 30);
		run(system, o.lingerSeconds * 2);
		expect(system.getEnemies()).toContain(chaser);
	});

	it('crossing into another area keeps every live enemy and spawns nothing at once', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		const before = [...system.getEnemies()];
		world.tierAt = () => Difficulty.HELL;
		// The wave scheduled on entry still runs its moderate interval out.
		run(system, ENEMY_SPAWNING.tiers.moderate.interval[0] - 0.5);
		expect(system.getEnemies()).toEqual(before);
		run(system, 60);
		const hell = SPAWN_TABLES['zombies-hell'].entries.map((e) => e.mobId);
		const fresh = system.getEnemies().filter((e) => !before.includes(e));
		expect(fresh.length).toBeGreaterThan(0);
		for (const e of fresh) expect(hell).toContain(e.typeName);
	});

	it("rolls each spawn from its own tile's tier, so a ring across a border spawns both sides' mobs", async () => {
		world.tierAt = (col) => (col < 20 ? Difficulty.MODERATE : Difficulty.HELL);
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		system.debugSpawnMany(40);
		const moderate = SPAWN_TABLES['zombies-moderate'].entries.map(
			(e) => e.mobId,
		);
		const hell = SPAWN_TABLES['zombies-hell'].entries.map((e) => e.mobId);
		const sides = { west: 0, east: 0 };
		for (const e of system.getEnemies()) {
			const west = Math.floor(e.centerX / TILE_SIZE) < 20;
			expect(west ? moderate : hell).toContain(e.typeName);
			sides[west ? 'west' : 'east']++;
		}
		expect(sides.west).toBeGreaterThan(0);
		expect(sides.east).toBeGreaterThan(0);
	});
});

describe('wave groups on the overworld', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		freshGame();
		seedSimRandom(7);
		camera = new Camera(320, 180);
		world.tierAt = () => Difficulty.MODERATE;
		world.placed = [];
		world.areas = [];
		placePlayerAt(20, 30);
	});

	it("stands a table's group together, round its leader, within the wave's count", async () => {
		// The loaded table object is the one the roll reads: made a pack of three for this test only.
		const mix = SPAWN_TABLES['zombies-moderate'];
		const count = mix.count;
		mix.count = [3, 3];
		try {
			const system = await makeSystem();
			system.spawnForChunk(chunk());
			system.getEnemies().length = 0;
			system.debugSpawnMany(3);
			const pack = system.getEnemies();
			expect(pack).toHaveLength(3);
			const [leader, ...rest] = pack;
			for (const e of rest)
				expect(
					tilesFrom(e, leader.centerX / TILE_SIZE, leader.centerY / TILE_SIZE),
				).toBeLessThanOrEqual(ENEMY_SPAWNING.groupSpreadTiles + 0.5);
			for (const e of pack) expect(seen(e)).toBe(false);
		} finally {
			mix.count = count;
		}
	});
});

describe('static enemies on the overworld', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		freshGame();
		seedSimRandom(7);
		camera = new Camera(320, 180);
		world.tierAt = () => Difficulty.MODERATE;
		world.placed = [LURKER];
		world.areas = [];
		placePlayerAt(20, 30);
	});

	const lurkerOf = (system: EnemySystem) =>
		system.getEnemies().find((e) => e.placementId === LURKER.id);

	it('stands on its tile near the player, goes when they leave, and is back at full health', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, o.staticCheckSeconds * 2);
		const lurker = lurkerOf(system)!;
		expect(lurker).toBeDefined();
		expect(Math.floor(lurker.centerX / TILE_SIZE)).toBe(LURKER.x);
		expect(Math.floor(lurker.centerY / TILE_SIZE)).toBe(LURKER.y);
		lurker.health = 1;

		placePlayerAt(170, 30);
		run(system, o.staticCheckSeconds * 2);
		expect(lurkerOf(system)).toBeUndefined();

		placePlayerAt(20, 30);
		run(system, o.staticCheckSeconds * 2);
		expect(lurkerOf(system)!.health).toBe(lurker.maxHealth);
	});

	it('is never part of the wave density: waves still fill the cap around it', async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, 120);
		expect(lurkerOf(system)).toBeDefined();
		expect(nearCount(system, 20, 30)).toBe(
			ENEMY_SPAWNING.tiers.moderate.overworldCap,
		);
	});

	it("stays dead for its table's respawn delay once killed", async () => {
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, o.staticCheckSeconds * 2);
		const index = system.getEnemies().indexOf(lurkerOf(system)!);
		expect(system.damageEnemy(index, 9999).killed).toBe(true);
		expect(globalStore.getState().getStaticEnemyKill(LURKER.id)).not.toBeNull();

		placePlayerAt(170, 30);
		run(system, 1);
		placePlayerAt(20, 30);
		run(system, 1);
		expect(lurkerOf(system)).toBeUndefined();

		advanceWorldClock(SPAWN_TABLES['swamp-lurkers'].placement!.respawnDelay);
		run(system, 1);
		expect(lurkerOf(system)).toBeDefined();
	});
});

describe('an area boss on the overworld', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		freshGame();
		seedSimRandom(7);
		camera = new Camera(320, 180);
		world.tierAt = () => Difficulty.MODERATE;
		world.placed = [];
		world.areas = [BOSS];
	});

	const bossOf = (system: EnemySystem) => system.getBoss();
	const zone = BOSS.boss!.zone;

	it('stands at a point inside its zone, dormant, once the player comes near — never in a wave', async () => {
		placePlayerAt(170, 30);
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, 1);
		expect(bossOf(system)).toBeNull();

		placePlayerAt(60, 30);
		run(system, o.staticCheckSeconds * 2);
		const boss = bossOf(system)!;
		expect(boss).not.toBeNull();
		expect(boss.bossId).toBe(BOSS.boss!.id);
		const col = Math.floor(boss.centerX / TILE_SIZE);
		const row = Math.floor(boss.centerY / TILE_SIZE);
		expect((col - zone.x) ** 2 + (row - zone.y) ** 2).toBeLessThanOrEqual(
			(zone.radius + 1) ** 2,
		);
		// Dormant until the camera reaches it, which here it already has: it is climbing out.
		expect([EnemyState.DORMANT, EnemyState.SPAWNING]).toContain(boss.state);
		expect(system.getEnemies().filter((e) => e.typeDef.boss)).toHaveLength(1);
	});

	it('keeps its health when the player walks away and comes back', async () => {
		placePlayerAt(60, 30);
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, o.staticCheckSeconds * 2);
		const index = system.getEnemies().indexOf(bossOf(system)!);
		system.damageEnemy(index, 700);
		const left = bossOf(system)!.health;

		placePlayerAt(170, 30);
		run(system, o.staticCheckSeconds * 2);
		expect(bossOf(system)).toBeNull();
		// Written as it went: what the hit left, plus the moment of auto-heal before it despawned.
		const saved = globalStore.getState().getBossHealth(BOSS.boss!.id)!;
		expect(saved).toBeGreaterThanOrEqual(left);
		expect(saved).toBeLessThan(left + 10);

		placePlayerAt(60, 30);
		run(system, o.staticCheckSeconds * 2);
		// Back from the saved bar (healing on from there), never a fresh one.
		const back = bossOf(system)!.health;
		expect(back).toBeGreaterThanOrEqual(saved);
		expect(back).toBeLessThan(saved + 10);
	});

	it('stays dead once killed', async () => {
		placePlayerAt(60, 30);
		const system = await makeSystem();
		system.spawnForChunk(chunk());
		run(system, o.staticCheckSeconds * 2);
		const index = system.getEnemies().indexOf(bossOf(system)!);
		expect(system.damageEnemy(index, 99999).killed).toBe(true);
		expect(globalStore.getState().isBossDefeated(BOSS.boss!.id)).toBe(true);

		placePlayerAt(170, 30);
		run(system, 1);
		placePlayerAt(60, 30);
		run(system, 1);
		expect(bossOf(system)).toBeNull();
	});
});
