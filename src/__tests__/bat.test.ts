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
import { Direction } from '../entities/Direction';
import { Bat, BatState } from '../entities/actors/Bat';
import { BAT_AI_CONFIG } from '../content/aiTypes';
import { passiveMobsById } from '../content/passiveMobs';
import { SPAWN_TABLES, spawnTableAllows } from '../content/spawnTables';
import type { BatTypeDef } from '../entities/actors/BatTypes';

const BAT_TYPES = passiveMobsById<BatTypeDef>('bat');
const BROWN = 'brown-bat';
const batsCanSpawnOn = (chunk: { id: string }) =>
	spawnTableAllows(SPAWN_TABLES['ambient-bats'], chunk);
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { player } from '../entities/actors/Player';
import { gameStore } from '../state/gameStore';
import { globalStore } from '../state/globalStore';
import {
	componentNear,
	flushAgainstSolid,
	isFlightClear,
	pickLandingSpot,
	touchesSolid,
} from '../systems/actors/AiShared';
import type { LandingField } from '../systems/actors/AiShared';
import { BatSystem } from '../systems/actors/BatSystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type { CollisionWorld } from '../components/CollisionWorld';
import {
	MapLayerName,
	type MapChunk,
	type MapSystem,
} from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';
import { seedSimRandom } from '../Rng';

/** The crow test's map: `#` wall, `C` crate, `~` void, `.` ground. A wide open field on the east. */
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
const BODY = BAT_TYPES[BROWN].stats;
const REACH_PX = BAT_AI_CONFIG.landing.perchReachTiles * TILE_SIZE;
const SLIDES = BAT_AI_CONFIG.landing.perchSlides;
const DEPTH = BAT_AI_CONFIG.landing.perchDepthPx;

function tileCentre(col: number, row: number) {
	return {
		x: col * TILE_SIZE + TILE_SIZE / 2,
		y: row * TILE_SIZE + TILE_SIZE / 2,
	};
}

/** Every rule a roost (a body's top-left) breaks — empty when a bat can hang there. */
function roostProblems(spot: { x: number; y: number }): string[] {
	const box = {
		x: spot.x,
		y: spot.y,
		width: BODY.hitboxW,
		height: BODY.hitboxH,
	};
	const problems: string[] = [];
	if (!isBoxClear(box)) problems.push('inside a wall or crate');
	if (!touchesSolid(FIELD, box, SLIDES, DEPTH))
		problems.push('not hanging under a wall at least 8 px deep');
	for (const [x, y] of [
		[box.x, box.y],
		[box.x + box.width - 1, box.y + box.height - 1],
	]) {
		if (!hasGround(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)))
			problems.push('over the void');
	}
	return problems;
}

describe('flushAgainstSolid', () => {
	it('slides a clear box up until it touches the underside of a wall, and no further', () => {
		// Six px below the north wall's face (it ends at y = 32), mid-room.
		const box = {
			x: 5 * TILE_SIZE,
			y: 2 * TILE_SIZE + 6,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		};
		for (let i = 0; i < 50; i++) {
			const flush = flushAgainstSolid(FIELD, box, REACH_PX, SLIDES, DEPTH);
			expect(flush).toEqual({ ...box, y: 2 * TILE_SIZE });
			expect(isBoxClear(flush!)).toBe(true);
			expect(touchesSolid(FIELD, flush!, SLIDES, DEPTH)).toBe(true);
		}
	});

	it('passes over side walls: a bat beside a wall with nothing overhead has no roost', () => {
		const besideWestWall = {
			x: 2 * TILE_SIZE + 4,
			y: 8 * TILE_SIZE,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		};
		for (let i = 0; i < 50; i++)
			expect(
				flushAgainstSolid(FIELD, besideWestWall, REACH_PX, SLIDES, DEPTH),
			).toBeNull();
		// ...though it is a roost for anything that may use every face.
		expect(flushAgainstSolid(FIELD, besideWestWall, REACH_PX)).not.toBeNull();
	});

	it('is null in the open, and for a box that starts inside something', () => {
		const open = {
			x: 21 * TILE_SIZE,
			y: 9 * TILE_SIZE,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		};
		expect(
			flushAgainstSolid(FIELD, open, 2 * TILE_SIZE, SLIDES, DEPTH),
		).toBeNull();
		expect(
			flushAgainstSolid(
				FIELD,
				{ ...open, x: TILE_SIZE },
				REACH_PX,
				SLIDES,
				DEPTH,
			),
		).toBeNull();
	});

	it('never perches on a north face: a wall only to the south is passed over', () => {
		// East region, 1 tile above the south wall (row 17) and 7+ tiles from any other solid.
		const aboveSouthWall = {
			x: 21 * TILE_SIZE,
			y: 16 * TILE_SIZE,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		};
		for (let i = 0; i < 50; i++)
			expect(
				flushAgainstSolid(FIELD, aboveSouthWall, REACH_PX, SLIDES, DEPTH),
			).toBeNull();
		expect(flushAgainstSolid(FIELD, aboveSouthWall, REACH_PX)).not.toBeNull();
		expect(
			touchesSolid(
				FIELD,
				{ ...aboveSouthWall, y: 17 * TILE_SIZE - BODY.hitboxH },
				SLIDES,
				DEPTH,
			),
		).toBe(false);
	});

	it('hangs under a crate as readily as a wall', () => {
		const belowCrate = {
			x: 6 * TILE_SIZE + 5,
			y: 5 * TILE_SIZE + 3,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		};
		const flush = flushAgainstSolid(FIELD, belowCrate, REACH_PX, SLIDES, DEPTH);
		expect(flush).not.toBeNull();
		expect(flush!.y).toBe(5 * TILE_SIZE);
	});

	it('will not hang from the last pixels of a wall: the solid overhead must be deep enough', () => {
		// A 4 px shelf at y 100..104, with a 20 px slab of wall as the control.
		const shelf: AABB = { x: 0, y: 100, width: 200, height: 4 };
		const slab: AABB = { x: 0, y: 100, width: 200, height: 20 };
		const under = (solid: AABB) => ({
			isBoxClear: (b: AABB) => !overlaps(b, solid),
		});
		const box = { x: 50, y: 110, width: BODY.hitboxW, height: BODY.hitboxH };
		expect(
			flushAgainstSolid(under(shelf), box, REACH_PX, SLIDES),
		).not.toBeNull(); // without the rule it would hang
		expect(
			flushAgainstSolid(under(shelf), box, REACH_PX, SLIDES, DEPTH),
		).toBeNull();
		expect(
			flushAgainstSolid(
				under(slab),
				{ ...box, y: 130 },
				REACH_PX,
				SLIDES,
				DEPTH,
			),
		).not.toBeNull();
		// Exactly the minimum depth is enough; one pixel less is not.
		expect(
			flushAgainstSolid(
				under({ ...shelf, height: DEPTH }),
				box,
				REACH_PX,
				SLIDES,
				DEPTH,
			),
		).not.toBeNull();
		expect(
			flushAgainstSolid(
				under({ ...shelf, height: DEPTH - 1 }),
				box,
				REACH_PX,
				SLIDES,
				DEPTH,
			),
		).toBeNull();
	});
});

describe('pickLandingSpot with perchReachPx', () => {
	it('only returns roosts: clear, grounded, and against a solid', () => {
		const region = componentNear(FIELD, tileCentre(4, 8).x, tileCentre(4, 8).y);
		let found = 0;
		for (let i = 0; i < 400; i++) {
			const spot = pickLandingSpot(FIELD, tileCentre(6, 8), BODY, {
				legTiles: [1, 8],
				attempts: 8,
				region,
				perchReachPx: REACH_PX,
				perchSlides: SLIDES,
				perchDepthPx: DEPTH,
			});
			if (!spot) continue;
			found++;
			expect(roostProblems(spot)).toEqual([]);
		}
		expect(found).toBeGreaterThan(0);
	});
});

describe('pickLandingSpot with flightClear', () => {
	it('never picks a roost across a wall, only ones the straight line reaches', () => {
		const from = tileCentre(5, 8); // west room; the dividing wall (col 14) has its only gap on row 15
		const base = {
			legTiles: [3, 14] as [number, number],
			attempts: 12,
			region: SOLID_COMPONENT,
			perchReachPx: REACH_PX,
			perchSlides: SLIDES,
			perchDepthPx: DEPTH,
		};
		let found = 0;
		for (let i = 0; i < 400; i++) {
			const spot = pickLandingSpot(FIELD, from, BODY, {
				...base,
				flightClear: true,
			});
			if (!spot) continue;
			found++;
			expect(spot.x + BODY.hitboxW).toBeLessThanOrEqual(14 * TILE_SIZE);
			expect(
				isFlightClear(FIELD, from, {
					x: spot.x,
					y: spot.y,
					width: BODY.hitboxW,
					height: BODY.hitboxH,
				}),
			).toBe(true);
		}
		expect(found).toBeGreaterThan(0);
		// ...whereas without it a roost on the far side of the wall is fair game.
		const across = Array.from({ length: 400 }, () =>
			pickLandingSpot(FIELD, from, BODY, base),
		).filter((s) => s && s.x > 14 * TILE_SIZE);
		expect(across.length).toBeGreaterThan(0);
	});

	it('a route through the gap in the wall is clear, the same route a few rows up is not', () => {
		const box = (col: number, row: number) => ({
			x: col * TILE_SIZE + 5,
			y: row * TILE_SIZE + 6,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		});
		expect(isFlightClear(FIELD, tileCentre(10, 15), box(20, 15))).toBe(true);
		expect(isFlightClear(FIELD, tileCentre(10, 11), box(20, 11))).toBe(false);
	});
});

describe('batsCanSpawnOn', () => {
	it('is the haunted house and the mines, every room of them', () => {
		for (const id of [
			'012-001_room',
			'012-001-006_room',
			'012-001-006-002-002_room',
			'004-004_room',
			'004-004-001_room',
			'013-002_room',
			'013-008-001_room',
		]) {
			expect(batsCanSpawnOn({ id }), id).toBe(true);
		}
	});

	it('is never an overworld, nor any other room', () => {
		for (const id of [
			'001_overworld',
			'012_overworld',
			'013_overworld',
			'004_overworld',
			'005-001_room',
			'003-006_room',
			'004-001_room',
		]) {
			expect(batsCanSpawnOn({ id }), id).toBe(false);
		}
	});
});

// ---------------------------------------------------------------------------------------
// The state machine, as the crow's is driven
// ---------------------------------------------------------------------------------------

const CHUNK: MapChunk = {
	id: '012-001_bat_test',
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

function makeSystem(): { system: BatSystem; sounds: string[] } {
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
		getPlayableMask: () => new Uint8Array(WIDTH * HEIGHT).fill(1),
	} as unknown as MapSystem;
	const collisionWorld = {
		refresh: () => {},
		isBoxClear: (box: AABB) => isBoxClear(box),
	} as unknown as CollisionWorld;
	const camera = new Camera(WIDTH * TILE_SIZE * 2, HEIGHT * TILE_SIZE * 2);
	camera.follow((WIDTH * TILE_SIZE) / 2, (HEIGHT * TILE_SIZE) / 2);
	const soundSystem = {
		playAt: (path: string) => {
			sounds.push(path);
		},
	} as unknown as SoundSystem;
	const system = new BatSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		new Container(),
		new Container(),
	);
	return { system, sounds };
}

async function spawnedSystem() {
	const made = makeSystem();
	await made.system.init();
	for (let i = 0; i < 100 && made.system.getBats().length === 0; i++)
		made.system.spawnForChunk(CHUNK);
	expect(made.system.getBats().length).toBeGreaterThan(0);
	return made;
}

function batProblems(bat: Bat): string[] {
	const problems: string[] = [];
	if (![bat.x, bat.y, bat.altitude].every(Number.isFinite))
		problems.push('non-finite position');
	if (
		bat.state !== BatState.HANGING &&
		!isBoxClear({ x: bat.x, y: bat.y, width: bat.hitboxW, height: bat.hitboxH })
	) {
		problems.push('flew into a wall or crate');
	}
	if (bat.state === BatState.HANGING) {
		if (bat.altitude !== 0) problems.push('hanging in mid-air');
		problems.push(...roostProblems({ x: bat.x, y: bat.y }));
	}
	return problems.map((p) => `${bat.id} (${bat.state}): ${p}`);
}

describe('BatSystem', () => {
	beforeEach(() => {
		seedSimRandom(11);
		placePlayerAt(3, 8);
	});

	it('spawns nothing on an overworld, whatever the hour', async () => {
		const { system } = makeSystem();
		await system.init();
		for (const timeOfDay of [0.5, 0.95]) {
			globalStore.setState({ timeOfDay });
			for (let i = 0; i < 30; i++)
				system.spawnForChunk({ ...CHUNK, id: '012_overworld' });
		}
		expect(system.getBats().length).toBe(0);
	});

	it('spawns hanging against something', async () => {
		const { system } = await spawnedSystem();
		for (const bat of system.getBats()) expect(batProblems(bat)).toEqual([]);
	});

	it('flits about for minutes and only ever hangs against a solid', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		const seen = new Set<BatState>();
		const problems: string[] = [];
		for (let f = 0; f < 60 * 240 && problems.length === 0; f++) {
			system.update(DT);
			for (const bat of system.getBats()) {
				seen.add(bat.state);
				problems.push(...batProblems(bat));
			}
		}
		expect(problems).toEqual([]);
		expect(seen.has(BatState.HANGING)).toBe(true);
		expect(seen.has(BatState.FLYING)).toBe(true);
	}, 30_000);

	it('a hanging bat startles when the player comes close, and re-roosts well clear', async () => {
		const { system, sounds } = await spawnedSystem();
		const bat = system.getBats()[0];
		expect(bat.state).toBe(BatState.HANGING);
		gameStore.getState().updatePosition({
			x: bat.centerX - PLAYER_STATS.hitboxW / 2,
			y: bat.centerY - PLAYER_STATS.hitboxH / 2,
		});
		system.update(DT);
		expect(bat.state).toBe(BatState.FLEEING);
		expect(sounds).toContain(BAT_TYPES[BROWN].sounds.takeoffSound);

		for (let f = 0; f < 60 * 10 && bat.state !== BatState.HANGING; f++)
			system.update(DT);
		expect(bat.state).toBe(BatState.HANGING);
		expect(bat.distanceTo(player.centerX, player.centerY)).toBeGreaterThan(
			bat.typeDef.stats.startleRadius * TILE_SIZE,
		);
		expect(batProblems(bat)).toEqual([]);
	});

	it('a startled bat with no clear roost stays put, silently, rather than leaving through a wall', async () => {
		const { system, sounds } = await spawnedSystem();
		const bat = system.getBats()[0];
		const home = { x: bat.x, y: bat.y };
		bat.typeDef = {
			...bat.typeDef,
			stats: { ...bat.typeDef.stats, startleRadius: 1000 },
		}; // every roost is "too close"
		gameStore.getState().updatePosition({ x: bat.centerX, y: bat.centerY });
		for (let f = 0; f < 120; f++) system.update(DT);
		expect(bat.state).toBe(BatState.HANGING);
		expect({ x: bat.x, y: bat.y }).toEqual(home);
		expect(sounds).toEqual([]);
	});

	it('draws a bat hanging on a side wall with its art, not its hitbox, against it', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		for (const bat of system.getBats()) {
			for (const side of ['east', 'west'] as const) {
				for (const direction of [
					Direction.LEFT,
					Direction.RIGHT,
					Direction.DOWN,
					Direction.UP,
				]) {
					bat.perchSide = side;
					bat.direction = direction;
					system.update(DT);
					const span = bat.typeDef.stats.hangArtSpanX[direction]!;
					const artLeft = bat.sprite.x + span[0];
					const artRight = bat.sprite.x + span[1];
					if (side === 'east')
						expect(artRight, `${direction} east`).toBe(bat.x + bat.hitboxW);
					else expect(artLeft, `${direction} west`).toBe(bat.x);
				}
			}
		}
	});

	it('takes off on a long free flight, not straight to the nearest wall', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		const bat = system.getBats()[0];
		bat.hangTimer = 0;
		system.update(DT);
		expect(bat.state).toBe(BatState.FLYING);
		expect(bat.landsAtEnd).toBe(false);
		const { legTiles } = BAT_AI_CONFIG.wander;
		const leg =
			Math.hypot(bat.wanderTargetX - bat.x, bat.wanderTargetY - bat.y) /
			TILE_SIZE;
		expect(leg).toBeGreaterThan(legTiles[0] - 1.5);
		expect(leg).toBeLessThan(legTiles[1] + 1.5);
		// It stays up for the first search interval at least, hopping leg to leg.
		for (let f = 0; f < 60 * (BAT_AI_CONFIG.perch.searchSeconds - 0.2); f++) {
			system.update(DT);
			expect(bat.state).toBe(BatState.FLYING);
		}
	});

	it('rolls a new pace for every flight, within the bound, and flies slowly', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		const bat = system.getBats()[0];
		const [lo, hi] = BAT_AI_CONFIG.wander.speedFactor;
		const paces = new Set<number>();
		for (let leg = 0; leg < 25; leg++) {
			bat.state = BatState.HANGING;
			bat.hangTimer = 0;
			system.update(DT);
			expect(bat.wanderLegSpeedFactor).toBeGreaterThanOrEqual(lo);
			expect(bat.wanderLegSpeedFactor).toBeLessThanOrEqual(hi);
			paces.add(bat.wanderLegSpeedFactor);
		}
		expect(paces.size).toBeGreaterThan(10);
		expect(BAT_TYPES[BROWN].stats.flySpeed).toBeLessThan(3);
	});

	it('curves on from its heading rather than doubling back', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(3, 3);
		const bat = system.getBats()[0];
		const { turnHalfAngle } = BAT_AI_CONFIG.wander;
		const heading = Math.PI / 2; // down the screen, with 11 open tiles below the start
		let flown = 0;
		for (let trial = 0; trial < 40; trial++) {
			bat.state = BatState.HANGING;
			bat.x = 21 * TILE_SIZE;
			bat.y = 4 * TILE_SIZE;
			bat.flightHeading = heading;
			bat.hangTimer = 0;
			system.update(DT);
			if (bat.state !== BatState.FLYING) continue;
			flown++;
			let turn = Math.abs(bat.flightHeading! - heading);
			if (turn > Math.PI) turn = 2 * Math.PI - turn;
			expect(turn).toBeLessThanOrEqual(turnHalfAngle + 1e-6);
		}
		expect(flown).toBeGreaterThan(30);
	});

	it('weaves off the straight line mid-flight, and leaves and arrives on it', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(3, 3);
		const bat = system.getBats()[0];
		const [ampLo, ampHi] = BAT_AI_CONFIG.weave.amplitudePx;
		let widest = 0;
		for (let trial = 0; trial < 8; trial++) {
			bat.state = BatState.HANGING;
			bat.x = 21 * TILE_SIZE;
			bat.y = 5 * TILE_SIZE;
			bat.hangTimer = 0;
			system.update(DT);
			if (bat.state !== BatState.FLYING) continue;
			const start = { x: bat.legStartX, y: bat.legStartY };
			const target = { x: bat.wanderTargetX, y: bat.wanderTargetY };
			const len = Math.hypot(target.x - start.x, target.y - start.y);
			const amp = Math.abs(bat.weaveAmp);
			expect(amp).toBeGreaterThanOrEqual(ampLo);
			expect(amp).toBeLessThanOrEqual(ampHi);
			let deviation = 0;
			let last = { x: bat.x, y: bat.y };
			for (
				let f = 0;
				f < 60 * 20 &&
				bat.wanderTargetX === target.x &&
				bat.wanderTargetY === target.y;
				f++
			) {
				last = { x: bat.x, y: bat.y };
				system.update(DT);
				const side =
					((bat.x - start.x) * (target.y - start.y) -
						(bat.y - start.y) * (target.x - start.x)) /
					len;
				deviation = Math.max(deviation, Math.abs(side));
			}
			expect(deviation).toBeLessThanOrEqual(amp + 1e-6);
			widest = Math.max(widest, deviation);
			// The weave has died away by the end of the leg: it arrives on the target, not beside it.
			expect(Math.hypot(last.x - target.x, last.y - target.y)).toBeLessThan(
				BAT_AI_CONFIG.wander.arrivalTolerance + 3,
			);
		}
		expect(widest).toBeGreaterThan(ampLo / 2);
	});

	it('flies a startled bat in a straight line', async () => {
		const { system } = await spawnedSystem();
		const bat = system.getBats()[0];
		gameStore.getState().updatePosition({
			x: bat.centerX - PLAYER_STATS.hitboxW / 2,
			y: bat.centerY - PLAYER_STATS.hitboxH / 2,
		});
		system.update(DT);
		expect(bat.state).toBe(BatState.FLEEING);
		expect(bat.weaveAmp).toBe(0);
	});

	it('keeps flying when it can find no wall, and hangs again once it can', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		const bat = system.getBats()[0];
		bat.hangTimer = 0;
		system.update(DT);
		const perch = BAT_AI_CONFIG.landing;
		// No wall qualifies (an impossible depth): a minute in the air, never hanging, never in a wall.
		const original = perch.perchDepthPx;
		perch.perchDepthPx = 1e6;
		try {
			for (let f = 0; f < 60 * 60; f++) {
				system.update(DT);
				expect(bat.state).toBe(BatState.FLYING);
				expect(batProblems(bat)).toEqual([]);
			}
		} finally {
			perch.perchDepthPx = original;
		}
		// Walls qualify again: within a few searches it finds one and hangs there.
		for (let f = 0; f < 60 * 60 && bat.state !== BatState.HANGING; f++)
			system.update(DT);
		expect(bat.state).toBe(BatState.HANGING);
		expect(batProblems(bat)).toEqual([]);
	});

	it('draws a hanging bat partway up its wall: higher on a deep wall than a shallow one', async () => {
		const { system } = await spawnedSystem();
		const lift = (
			system as unknown as {
				perchLiftOf: (f: LandingField, b: AABB, t: unknown) => number;
			}
		).perchLiftOf.bind(system);
		const typeDef = BAT_TYPES[BROWN];
		const box = (col: number, row: number) => ({
			x: col * TILE_SIZE + 5,
			y: row * TILE_SIZE,
			width: BODY.hitboxW,
			height: BODY.hitboxH,
		});
		const { hangHeightFraction, wallFacePx } = BAT_AI_CONFIG.landing;
		// Under the one-tile-deep north wall: 16 px of wall, 8 of it room above the art.
		expect(lift(FIELD, box(5, 2), typeDef)).toBe(
			Math.round((16 - typeDef.stats.hangArtAbovePx) * hangHeightFraction),
		);
		// Under the long dividing wall (a dozen tiles of collider): capped at the visible face, never up on the ceiling.
		expect(lift(FIELD, box(14, 15), typeDef)).toBe(
			Math.round(
				(wallFacePx - typeDef.stats.hangArtAbovePx) * hangHeightFraction,
			),
		);
		// Nothing overhead: no lift.
		expect(lift(FIELD, box(21, 9), typeDef)).toBe(0);
	});

	it('draws every hanging bat lifted by its perch lift', async () => {
		const { system } = await spawnedSystem();
		placePlayerAt(27, 15);
		system.update(DT);
		for (const bat of system.getBats()) {
			if (bat.state !== BatState.HANGING) continue;
			expect(bat.perchLiftPx).toBeGreaterThanOrEqual(0);
			expect(bat.sprite.y).toBe(bat.y - bat.hitboxOffsetY - bat.perchLiftPx);
		}
	});

	it('a room snapshot puts bats back on their roosts', async () => {
		const { system } = await spawnedSystem();
		const saved = system.snapshotMobs();
		system.spawnForChunk({ ...CHUNK, indoor: true }, saved);
		expect(system.getBats().map((b) => [b.x, b.y])).toEqual(
			saved.map((m) => [m.x, m.y]),
		);
	});

	it('clearAll leaves no bat behind', async () => {
		const { system } = await spawnedSystem();
		system.clearAll();
		expect(system.getBats().length).toBe(0);
		system.update(DT);
	});
});
