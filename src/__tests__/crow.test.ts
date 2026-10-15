import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { buildComponentGrid, SOLID_COMPONENT } from '../components/Pathfinding';
import type { AABB } from '../components/Physics';
import { TILE_SIZE } from '../constants';
import { Crow, CrowState } from '../entities/actors/Crow';
import { CROW_AI_CONFIG } from '../content/aiTypes';
import { passiveMobsById } from '../content/passiveMobs';
import type { CrowTypeDef } from '../entities/actors/CrowTypes';

const CROW_TYPES = passiveMobsById<CrowTypeDef>('crow');
const CARRION = 'carrion-crow';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { player } from '../entities/actors/Player';
import { gameStore } from '../state/gameStore';
import {
	componentNear,
	pickLandingSpot,
	tickIntervalSound,
} from '../systems/actors/AiShared';
import type { LandingField } from '../systems/actors/AiShared';
import { CrowSystem } from '../systems/actors/CrowSystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type { CollisionWorld } from '../components/CollisionWorld';
import {
	MapLayerName,
	type MapChunk,
	type MapSystem,
} from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';
import { seedSimRandom } from '../Rng';

/**
 * An ASCII map: `#` a wall (solid), `C` a crate (open tile with a dynamic collider), `~` void
 * (no ground drawn — past the grass margin), `.` open ground. The wall splits the grounded part
 * into a west region and an east region.
 */
const ROWS = [
	'~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
	'~############################~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#....C.......#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#............#.............#~',
	'~#..........................#~',
	'~#............#.............#~',
	'~############################~',
	'~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
];
const WIDTH = ROWS[0].length;
const HEIGHT = ROWS.length;
const charAt = (col: number, row: number) => ROWS[row]?.[col] ?? '~';
const WALL_GID = 2;
const GROUND_GID = 1;

const overlaps = (a: AABB, b: AABB) =>
	a.x < b.x + b.width &&
	a.x + a.width > b.x &&
	a.y < b.y + b.height &&
	a.y + a.height > b.y;

function boxesOf(ch: string): AABB[] {
	const out: AABB[] = [];
	for (let row = 0; row < HEIGHT; row++) {
		for (let col = 0; col < WIDTH; col++) {
			if (charAt(col, row) === ch)
				out.push({
					x: col * TILE_SIZE,
					y: row * TILE_SIZE,
					width: TILE_SIZE,
					height: TILE_SIZE,
				});
		}
	}
	return out;
}
const WALLS = boxesOf('#');
const CRATES = boxesOf('C');
const isSolid = (col: number, row: number) => charAt(col, row) === '#';
const hasGround = (col: number, row: number) =>
	col >= 0 &&
	row >= 0 &&
	col < WIDTH &&
	row < HEIGHT &&
	charAt(col, row) !== '~';
const isBoxClear = (box: AABB) =>
	!WALLS.some((w) => overlaps(box, w)) && !CRATES.some((c) => overlaps(box, c));
const componentGrid = buildComponentGrid(WIDTH, HEIGHT, isSolid);

const FIELD: LandingField = {
	width: WIDTH,
	height: HEIGHT,
	componentGrid,
	isBoxClear,
	hasGround,
};
const BODY = CROW_TYPES[CARRION].stats;

function tileCentre(col: number, row: number) {
	return {
		x: col * TILE_SIZE + TILE_SIZE / 2,
		y: row * TILE_SIZE + TILE_SIZE / 2,
	};
}

/** Every rule a landing spot (a body's top-left) breaks, as readable strings — empty when landable. */
function landingProblems(
	spot: { x: number; y: number },
	region: number,
): string[] {
	const problems: string[] = [];
	const box = {
		x: spot.x,
		y: spot.y,
		width: BODY.hitboxW,
		height: BODY.hitboxH,
	};
	if (
		box.x < 0 ||
		box.y < 0 ||
		box.x + box.width > WIDTH * TILE_SIZE ||
		box.y + box.height > HEIGHT * TILE_SIZE
	) {
		problems.push('off the map');
	}
	if (!isBoxClear(box)) problems.push('overlaps a wall or crate');
	for (const [x, y] of [
		[box.x, box.y],
		[box.x + box.width - 1, box.y + box.height - 1],
	]) {
		const col = Math.floor(x / TILE_SIZE);
		const row = Math.floor(y / TILE_SIZE);
		if (!hasGround(col, row)) problems.push(`no ground at ${col},${row}`);
		if (
			region !== SOLID_COMPONENT &&
			componentGrid[row * WIDTH + col] !== region
		)
			problems.push(`outside region at ${col},${row}`);
	}
	return problems;
}

function expectLandable(spot: { x: number; y: number }, region: number) {
	expect(landingProblems(spot, region)).toEqual([]);
}

describe('pickLandingSpot', () => {
	const westRegion = componentNear(
		FIELD,
		tileCentre(4, 8).x,
		tileCentre(4, 8).y,
	);

	it('only returns grounded, clear spots inside the region', () => {
		for (let i = 0; i < 400; i++) {
			const spot = pickLandingSpot(FIELD, tileCentre(5, 8), BODY, {
				legTiles: [1, 12],
				attempts: 8,
				region: westRegion,
			});
			if (spot) expectLandable(spot, westRegion);
		}
	});

	it('never lands on the void past the map margin, even with the region rule lifted', () => {
		for (let i = 0; i < 400; i++) {
			const spot = pickLandingSpot(FIELD, tileCentre(2, 2), BODY, {
				legTiles: [0.5, 6],
				attempts: 8,
				region: SOLID_COMPONENT,
			});
			if (spot) expectLandable(spot, SOLID_COMPONENT);
		}
	});

	it('keeps clear of the avoided point', () => {
		const avoid = { ...tileCentre(6, 8), radiusPx: 4 * TILE_SIZE };
		for (let i = 0; i < 300; i++) {
			const spot = pickLandingSpot(FIELD, tileCentre(6, 8), BODY, {
				legTiles: [1, 10],
				attempts: 8,
				region: westRegion,
				avoid,
			});
			if (!spot) continue;
			const cx = spot.x + BODY.hitboxW / 2;
			const cy = spot.y + BODY.hitboxH / 2;
			expect(Math.hypot(cx - avoid.x, cy - avoid.y)).toBeGreaterThanOrEqual(
				avoid.radiusPx,
			);
		}
	});

	it('aims inside the cone around a heading', () => {
		const from = tileCentre(8, 8);
		const cone = Math.PI / 6;
		for (let i = 0; i < 300; i++) {
			// Heading east (0 rad), out across the gap in the wall.
			const spot = pickLandingSpot(FIELD, from, BODY, {
				legTiles: [3, 6],
				attempts: 4,
				region: SOLID_COMPONENT,
				heading: 0,
				coneHalfAngle: cone,
			});
			if (!spot) continue;
			const angle = Math.atan2(
				spot.y + BODY.hitboxH / 2 - from.y,
				spot.x + BODY.hitboxW / 2 - from.x,
			);
			expect(Math.abs(angle)).toBeLessThanOrEqual(cone + 1e-9);
		}
	});

	it('returns null rather than a bad spot when nothing qualifies', () => {
		// Every candidate is inside the avoided disc.
		const from = tileCentre(6, 8);
		const spot = pickLandingSpot(FIELD, from, BODY, {
			legTiles: [1, 2],
			attempts: 50,
			region: westRegion,
			avoid: { ...from, radiusPx: 10 * TILE_SIZE },
		});
		expect(spot).toBeNull();
	});
});

describe('tickIntervalSound', () => {
	it('hands the pitch variation through to the player', () => {
		const calls: number[] = [];
		const agent = {
			x: 0,
			y: 0,
			centerX: 0,
			centerY: 0,
			hitboxW: 1,
			hitboxH: 1,
			path: null,
		};
		tickIntervalSound(
			0.01,
			1,
			[1, 2],
			'caw',
			agent,
			{
				playAt: (_s, _x, _y, p) => {
					calls.push(p ?? -1);
				},
			},
			0.08,
		);
		expect(calls).toEqual([0.08]);
	});
});

// ---------------------------------------------------------------------------------------
// The state machine, driven over the ASCII map with the rendering stubbed out
// ---------------------------------------------------------------------------------------

const CHUNK: MapChunk = {
	id: 'crow_test',
	width: WIDTH,
	height: HEIGHT,
	tileSize: TILE_SIZE,
	spawnX: 3,
	spawnY: 8,
	tilesets: [],
	layers: [
		{
			name: MapLayerName.GROUND_BASE,
			data: ROWS.flatMap((r) =>
				[...r].map((c) => (c === '~' ? 0 : GROUND_GID)),
			),
		},
		{
			name: MapLayerName.STRUCTURES,
			data: ROWS.flatMap((r) => [...r].map((c) => (c === '#' ? WALL_GID : 0))),
		},
	],
	interactables: [],
} as unknown as MapChunk;

const DT = 1 / 60;

function placePlayerAt(col: number, row: number) {
	gameStore.getState().updatePosition({
		x: col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2,
		y: row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2,
	});
}

function makeSystem(): {
	system: CrowSystem;
	camera: Camera;
	sounds: string[];
} {
	const sounds: string[] = [];
	const animationSystem = {
		load: async () => {},
		getSet: () => undefined,
		play: () => {},
		update: () => null,
		reset: () => {},
	} as unknown as AnimationSystem;
	const mapSystem = {
		isTileSolid: (gid: number) => gid === WALL_GID,
		getComponentGrid: () => componentGrid,
		// The whole test map is the playable area.
		getPlayableMask: () => new Uint8Array(WIDTH * HEIGHT).fill(1),
	} as unknown as MapSystem;
	const collisionWorld = {
		refresh: () => {},
		isBoxClear: (box: AABB) => isBoxClear(box),
	} as unknown as CollisionWorld;
	// A camera big enough to see the whole map, so nothing is culled unless a test moves it.
	const camera = new Camera(WIDTH * TILE_SIZE * 2, HEIGHT * TILE_SIZE * 2);
	camera.follow((WIDTH * TILE_SIZE) / 2, (HEIGHT * TILE_SIZE) / 2);
	const soundSystem = {
		playAt: (path: string) => {
			sounds.push(path);
		},
	} as unknown as SoundSystem;
	const system = new CrowSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		new Container(),
		new Container(),
	);
	return { system, camera, sounds };
}

/** Spawns until the 75% roll lands — the flock is the subject, not the dice. */
async function spawnedSystem() {
	const made = makeSystem();
	await made.system.init();
	for (let i = 0; i < 100 && made.system.getCrows().length === 0; i++)
		made.system.spawnForChunk(CHUNK);
	expect(made.system.getCrows().length).toBeGreaterThan(0);
	return made;
}

/** What is wrong with a crow's state right now — empty when sane. Cheap enough to run per frame. */
function crowProblems(crow: Crow): string[] {
	const problems: string[] = [];
	if (![crow.x, crow.y, crow.altitude].every(Number.isFinite))
		problems.push('non-finite position');
	if (
		crow.altitude < 0 ||
		crow.altitude > CROW_AI_CONFIG.flight.cruiseAltitudePx
	)
		problems.push(`altitude ${crow.altitude}`);
	if (crow.state === CrowState.PERCHED) {
		if (crow.altitude !== 0) problems.push('perched in mid-air');
		problems.push(
			...landingProblems({ x: crow.x, y: crow.y }, SOLID_COMPONENT),
		);
	}
	return problems.map((p) => `${crow.id} (${crow.state}): ${p}`);
}

function expectSane(crow: Crow) {
	expect(crowProblems(crow)).toEqual([]);
}

describe('CrowSystem', () => {
	beforeEach(() => {
		// The soak tests below run on the system's own rolls: seeded, so a failure replays.
		seedSimRandom(11);
		placePlayerAt(3, 8);
	});

	it('spawns nothing indoors', async () => {
		const { system } = makeSystem();
		await system.init();
		for (let i = 0; i < 30; i++)
			system.spawnForChunk({ ...CHUNK, indoor: true });
		expect(system.getCrows().length).toBe(0);
	});

	it('wanders for minutes without ever perching somewhere it can not stand', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15); // far corner of the east region, out of everyone's way
		const seen = new Set<CrowState>();
		const problems: string[] = [];
		for (let f = 0; f < 60 * 240 && problems.length === 0; f++) {
			system.update(DT);
			for (const crow of system.getCrows()) {
				seen.add(crow.state);
				problems.push(...crowProblems(crow));
			}
		}
		expect(problems).toEqual([]);
		expect(seen.has(CrowState.PERCHED)).toBe(true);
		expect(seen.has(CrowState.FLYING)).toBe(true);
	}, 30_000);

	it('a perched crow startles the frame the player is inside its radius, and resettles well clear', async () => {
		const { system, sounds } = await spawnedSystem();
		const crow = system.getCrows()[0];
		expect(crow.state).toBe(CrowState.PERCHED);
		// Stand on it.
		gameStore.getState().updatePosition({
			x: crow.centerX - PLAYER_STATS.hitboxW / 2,
			y: crow.centerY - PLAYER_STATS.hitboxH / 2,
		});
		system.update(DT);
		expect([CrowState.FLEEING, CrowState.DEPARTING]).toContain(crow.state);
		expect(sounds).toContain(CROW_TYPES[CARRION].sounds.cawSound);
		expect(sounds).toContain(CROW_TYPES[CARRION].sounds.takeoffSound);

		if (crow.state === CrowState.FLEEING) {
			for (let f = 0; f < 60 * 10 && crow.state !== CrowState.PERCHED; f++)
				system.update(DT);
			expect(crow.state).toBe(CrowState.PERCHED);
			expect(crow.distanceTo(player.centerX, player.centerY)).toBeGreaterThan(
				crow.typeDef.stats.startleRadius * TILE_SIZE,
			);
			expectSane(crow);
		}
	});

	it('a startled crow with nowhere to land leaves, and is removed in bounded time', async () => {
		const { system } = await spawnedSystem();
		const crow = system.getCrows()[0];
		// Reach for every landing spot is ruled out by moving the player onto the crow and making
		// the whole map "too close": a startle radius bigger than the map forces the departure path.
		const original = crow.typeDef;
		crow.typeDef = {
			...original,
			stats: { ...original.stats, startleRadius: 1000 },
		};
		gameStore.getState().updatePosition({ x: crow.centerX, y: crow.centerY });
		system.update(DT);
		expect(crow.state).toBe(CrowState.DEPARTING);
		let frames = 0;
		while (
			system.getCrows().includes(crow) &&
			frames < 60 * (CROW_AI_CONFIG.departMaxSeconds + 1)
		) {
			system.update(DT);
			frames++;
		}
		expect(system.getCrows()).not.toContain(crow);
	});

	it('a departing crow is removed even while the camera is looking elsewhere', async () => {
		const { system, camera } = await spawnedSystem();
		const crow = system.getCrows()[0];
		crow.typeDef = {
			...crow.typeDef,
			stats: { ...crow.typeDef.stats, startleRadius: 1000 },
		};
		gameStore.getState().updatePosition({ x: crow.centerX, y: crow.centerY });
		system.update(DT);
		expect(crow.state).toBe(CrowState.DEPARTING);
		camera.follow(-1e5, -1e5);
		system.update(DT);
		expect(system.getCrows()).not.toContain(crow);
	});

	it('clearAll and a re-spawn leave no crow behind', async () => {
		const { system } = await spawnedSystem();
		system.clearAll();
		expect(system.getCrows().length).toBe(0);
		system.update(DT); // no field, no crows: a no-op, not a throw
	});
});
