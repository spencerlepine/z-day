import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { DEFAULT_GAME_STATE, freshNewGameState } from '../state/gameStore';
import { buildComponentGrid } from '../components/Pathfinding';
import { pickSpawnPositions } from '../systems/actors/AiShared';
import type { SpawnField } from '../systems/actors/AiShared';
import type { AABB } from '../components/Physics';

const TILE_SIZE = 16;

describe('default player position matches spawn in default map', () => {
	it(`playerPosition matches ${DEFAULT_GAME_STATE.currentMap} spawnX/spawnY * TILE_SIZE`, () => {
		const mapPath = resolve(
			__dirname,
			`../../src/assets/maps-v2/${DEFAULT_GAME_STATE.currentMap}.json`,
		);
		const map = JSON.parse(readFileSync(mapPath, 'utf-8'));

		expect(DEFAULT_GAME_STATE.playerPosition.x).toBe(map.spawnX * TILE_SIZE);
		expect(DEFAULT_GAME_STATE.playerPosition.y).toBe(map.spawnY * TILE_SIZE);
	});
});

describe('freshNewGameState', () => {
	it("starts on an overworld at that map's spawn point", () => {
		for (let i = 0; i < 60; i++) {
			const { currentMap, playerPosition } = freshNewGameState();
			expect(currentMap).toMatch(/^\d+_overworld$/);
			const map = JSON.parse(
				readFileSync(
					resolve(__dirname, `../assets/maps-v2/${currentMap}.json`),
					'utf-8',
				),
			);
			expect(playerPosition).toEqual({
				x: map.spawnX * TILE_SIZE,
				y: map.spawnY * TILE_SIZE,
			});
		}
	});

	it('can start on every overworld map', () => {
		const maps = readdirSync(resolve(__dirname, '../assets/maps-v2')).filter(
			(f) => f.endsWith('_overworld.json'),
		);
		const seen = new Set<string>();
		for (let i = 0; i < 2000; i++) seen.add(freshNewGameState().currentMap);
		expect([...seen].sort()).toEqual(
			maps.map((f) => f.replace('.json', '')).sort(),
		);
	});
});

describe('pickSpawnPositions', () => {
	/**
	 * An ASCII map: `#` solid, `D` a dynamic obstacle (a crate: open tile, but a collider), `.` open.
	 * A wall splits it into a west region and an east region.
	 */
	const ROWS = [
		'############',
		'#....#.....#',
		'#.D..#.....#',
		'#....#.....#',
		'#....#.....#',
		'#....#.....#',
		'############',
	];
	const width = ROWS[0].length;
	const height = ROWS.length;
	const isSolid = (col: number, row: number) => ROWS[row][col] === '#';
	const solidBoxes: AABB[] = [];
	const dynamicBoxes: AABB[] = [];
	const openTiles: { col: number; row: number }[] = [];
	for (let row = 0; row < height; row++) {
		for (let col = 0; col < width; col++) {
			const box = {
				x: col * TILE_SIZE,
				y: row * TILE_SIZE,
				width: TILE_SIZE,
				height: TILE_SIZE,
			};
			if (ROWS[row][col] === '#') solidBoxes.push(box);
			else openTiles.push({ col, row });
			if (ROWS[row][col] === 'D') dynamicBoxes.push(box);
		}
	}
	const overlaps = (a: AABB, b: AABB) =>
		a.x < b.x + b.width &&
		a.x + a.width > b.x &&
		a.y < b.y + b.height &&
		a.y + a.height > b.y;
	const field: SpawnField = {
		width,
		height,
		openTiles,
		componentGrid: buildComponentGrid(width, height, isSolid),
		isBoxClear: (box) =>
			!solidBoxes.some((s) => overlaps(box, s)) &&
			!dynamicBoxes.some((d) => overlaps(box, d)),
	};
	const hitbox = { hitboxW: 12, hitboxH: 14 };
	/** Centre of the player, standing in the west region's bottom-left corner tile. */
	const westPlayer = { x: 1 * TILE_SIZE + 8, y: 5 * TILE_SIZE + 8 };

	it('never returns a position overlapping a solid or dynamic box', () => {
		for (let i = 0; i < 30; i++) {
			for (const pos of pickSpawnPositions(
				field,
				westPlayer,
				6,
				0,
				() => hitbox,
			)) {
				const box = {
					x: pos.x,
					y: pos.y,
					width: hitbox.hitboxW,
					height: hitbox.hitboxH,
				};
				expect(solidBoxes.some((s) => overlaps(box, s))).toBe(false);
				expect(dynamicBoxes.some((d) => overlaps(box, d))).toBe(false);
			}
		}
	});

	it('honours the count when the pool allows, and short-returns when it does not', () => {
		// The west region has 4×5 = 20 open tiles, one under a crate and one under the player
		// (a radius of 0 still excludes the player's own tile): 18 clear.
		expect(
			pickSpawnPositions(field, westPlayer, 5, 0, () => hitbox),
		).toHaveLength(5);
		expect(
			pickSpawnPositions(field, westPlayer, 50, 0, () => hitbox),
		).toHaveLength(18);
		expect(
			pickSpawnPositions(field, westPlayer, 0, 0, () => hitbox),
		).toHaveLength(0);
	});

	it("never chooses a tile in a different walking region from the player's", () => {
		for (let i = 0; i < 30; i++) {
			for (const pos of pickSpawnPositions(
				field,
				westPlayer,
				19,
				0,
				() => hitbox,
			)) {
				// The wall is column 5; the east region starts at column 6.
				expect(
					Math.floor((pos.x + hitbox.hitboxW / 2) / TILE_SIZE),
				).toBeLessThan(5);
			}
			const eastPlayer = { x: 8 * TILE_SIZE + 8, y: 3 * TILE_SIZE + 8 };
			for (const pos of pickSpawnPositions(
				field,
				eastPlayer,
				25,
				0,
				() => hitbox,
			)) {
				expect(
					Math.floor((pos.x + hitbox.hitboxW / 2) / TILE_SIZE),
				).toBeGreaterThan(5);
			}
		}
	});

	it('keeps every spawn outside the safety radius on at least one axis', () => {
		for (let i = 0; i < 30; i++) {
			for (const pos of pickSpawnPositions(
				field,
				westPlayer,
				19,
				2,
				() => hitbox,
			)) {
				const col = Math.floor((pos.x + hitbox.hitboxW / 2) / TILE_SIZE);
				const row = Math.floor((pos.y + hitbox.hitboxH / 2) / TILE_SIZE);
				expect(Math.abs(col - 1) > 2 || Math.abs(row - 5) > 2).toBe(true);
			}
		}
	});

	it('falls back to any open tile rather than spawning nothing when the safe pool is empty', () => {
		// A radius covering the whole west region leaves no safe tile there.
		expect(
			pickSpawnPositions(field, westPlayer, 3, 10, () => hitbox).length,
		).toBeGreaterThan(0);
	});

	it('centres each body in its tile and sizes the test to the body it will place', () => {
		const sizes = [
			{ hitboxW: 12, hitboxH: 14 },
			{ hitboxW: 18, hitboxH: 20 },
			{ hitboxW: 6, hitboxH: 4 },
		];
		const asked: number[] = [];
		const placed = pickSpawnPositions(field, westPlayer, 3, 0, (i) => {
			asked.push(i);
			return sizes[i];
		});
		expect(placed).toHaveLength(3);
		// Asked once per *candidate*, always for the slot about to be filled — so a rejected
		// candidate re-asks the same index, and the indices never run ahead of what was placed.
		expect([...new Set(asked)]).toEqual([0, 1, 2]);
		asked.forEach((i, n) =>
			expect(i).toBeGreaterThanOrEqual(asked[Math.max(0, n - 1)]),
		);
		placed.forEach((pos, i) => {
			expect((pos.x + sizes[i].hitboxW / 2) % TILE_SIZE).toBeCloseTo(
				TILE_SIZE / 2,
			);
			expect((pos.y + sizes[i].hitboxH / 2) % TILE_SIZE).toBeCloseTo(
				TILE_SIZE / 2,
			);
		});
	});
});
