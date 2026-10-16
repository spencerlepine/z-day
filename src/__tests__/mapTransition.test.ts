import { describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../constants';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import {
	INTERACTABLE_DEFS,
	InteractableType,
	type MapInteractable,
} from '../entities/world/InteractableRegistry';
import { Direction } from '../entities/Direction';
import {
	arrivalTile,
	exitZonesOf,
	overlapsZone,
	playableMask,
	transitionZoneOf,
	transitionZonesOf,
} from '../entities/world/MapTransition';
import { isLeavingMap } from '../systems/actors/AiShared';

const box = (x: number, y: number) => ({
	x,
	y,
	width: PLAYER_STATS.hitboxW,
	height: PLAYER_STATS.hitboxH,
});

describe('overlapsZone', () => {
	// A 4×2-tile area exit at tile (10, 5): pixels x 160..224, y 80..112.
	const zone = { x: 10, y: 5, width: 4, height: 2 };

	it('fires anywhere along a multi-tile trigger, not only on its first tile', () => {
		expect(overlapsZone(box(161, 81), zone, TILE_SIZE)).toBe(true);
		expect(overlapsZone(box(205, 95), zone, TILE_SIZE)).toBe(true);
		// Only the last pixel column of the box reaches into the trigger's far corner.
		expect(overlapsZone(box(223, 111), zone, TILE_SIZE)).toBe(true);
	});

	it('fires the moment the box touches it from any side', () => {
		expect(
			overlapsZone(box(160 - PLAYER_STATS.hitboxW + 1, 90), zone, TILE_SIZE),
		).toBe(true);
		expect(
			overlapsZone(box(180, 80 - PLAYER_STATS.hitboxH + 1), zone, TILE_SIZE),
		).toBe(true);
	});

	it('does not fire on a box that only shares an edge with it', () => {
		expect(
			overlapsZone(box(160 - PLAYER_STATS.hitboxW, 90), zone, TILE_SIZE),
		).toBe(false);
		expect(overlapsZone(box(224, 90), zone, TILE_SIZE)).toBe(false);
		expect(overlapsZone(box(180, 112), zone, TILE_SIZE)).toBe(false);
	});

	it('treats an unsized door as one tile', () => {
		const door: MapInteractable = {
			id: 'd',
			type: InteractableType.INDUSTRIAL_DOOR,
			x: 3,
			y: 4,
		};
		expect(transitionZoneOf(door, 'elsewhere')).toEqual({
			x: 3,
			y: 4,
			width: 1,
			height: 1,
			destination: 'elsewhere',
		});
	});
});

describe('arrivalTile', () => {
	const map = {
		spawnX: 50,
		spawnY: 40,
		interactables: [
			{
				id: 'b',
				type: InteractableType.AREA_EXIT,
				x: 0,
				y: 20,
				width: 2,
				height: 6,
				destination: '002_overworld',
				arrival: { x: 7, y: 23 },
				arrivalFacing: Direction.RIGHT,
			},
			{
				id: 'c',
				type: InteractableType.WOODEN_DOOR,
				x: 30,
				y: 30,
				destination: '001-001_room',
			},
		] as MapInteractable[],
	};

	it("lands on the destination's door back to the map just left", () => {
		expect(arrivalTile(map, '002_overworld')).toEqual({
			x: 7,
			y: 23,
			facing: Direction.RIGHT,
		});
	});

	it('only exits are exits: a door with a destination is a transition, not a way out of the map', () => {
		expect(exitZonesOf(map.interactables).map((z) => z.destination)).toEqual([
			'002_overworld',
		]);
		expect(
			transitionZonesOf(map.interactables).map((z) => z.destination),
		).toEqual(['002_overworld', '001-001_room']);
	});

	it('falls back to the spawn when there is no door back', () => {
		expect(arrivalTile(map, '009_overworld')).toEqual({ x: 50, y: 40 });
		expect(arrivalTile(map, null)).toEqual({ x: 50, y: 40 });
	});

	describe("from the door's facing, without a pinned arrival", () => {
		const door = (over: Partial<MapInteractable>): MapInteractable => ({
			id: 'd',
			type: InteractableType.WOODEN_DOOR,
			x: 10,
			y: 10,
			destination: 'away',
			...over,
		});
		const on = (
			it: MapInteractable,
			isOpen?: (x: number, y: number) => boolean,
		) =>
			arrivalTile(
				{ spawnX: 0, spawnY: 0, width: 30, height: 30, interactables: [it] },
				'away',
				isOpen,
			);

		it("a south-facing door (its type's facing) lands them below it, clear of its wall-door grace, facing down", () => {
			expect(INTERACTABLE_DEFS[InteractableType.WOODEN_DOOR].facing).toBe(
				'south',
			);
			expect(on(door({}))).toEqual({ x: 10, y: 12, facing: Direction.DOWN });
		});

		it('a door in a south wall faces north: walking in lands them above it, facing up', () => {
			expect(on(door({ facing: 'north' }))).toEqual({
				x: 10,
				y: 9,
				facing: Direction.UP,
			});
		});

		it('a side door lands them on its side', () => {
			expect(
				on(door({ type: InteractableType.SIDE_DOOR, facing: 'east' })),
			).toEqual({ x: 11, y: 10, facing: Direction.RIGHT });
			expect(
				on(door({ type: InteractableType.SIDE_DOOR, facing: 'west' })),
			).toEqual({ x: 9, y: 10, facing: Direction.LEFT });
		});

		it('a blocked front tile moves to the nearest open one', () => {
			const open = (x: number, y: number) => !(x === 10 && y === 12);
			const at = on(door({}), open);
			expect(at.facing).toBe(Direction.DOWN);
			expect(Math.abs(at.x - 10) + Math.abs(at.y - 12)).toBe(1);
			expect(open(at.x, at.y)).toBe(true);
		});

		it('a link with no front (a trapdoor) lands them on the nearest open tile beside it, below first', () => {
			const trapdoor = door({ type: InteractableType.TRAPDOOR });
			expect(
				INTERACTABLE_DEFS[InteractableType.TRAPDOOR].facing,
			).toBeUndefined();
			expect(on(trapdoor, () => true)).toEqual({
				x: 10,
				y: 11,
				facing: Direction.DOWN,
			});
			expect(on(trapdoor, (x, y) => !(y === 11))).toEqual({
				x: 11,
				y: 10,
				facing: Direction.DOWN,
			});
		});

		it('a pinned arrival still wins over the facing', () => {
			expect(on(door({ arrival: { x: 3, y: 4 } }))).toEqual({ x: 3, y: 4 });
		});
	});
});

describe('playableMask', () => {
	// A 7×3 corridor, open everywhere, with an exit across x = 4..5.
	const W = 7;
	const H = 3;
	const open = () => false;
	const exit = { x: 4, y: 0, width: 2, height: 3 };

	it('stops at an exit: nothing past the trigger is playable, nor the trigger itself', () => {
		const mask = playableMask(W, H, { x: 0, y: 1 }, open, [exit]);
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++)
				expect(mask[y * W + x], `${x},${y}`).toBe(x < 4 ? 1 : 0);
		}
	});

	it('stops at solid tiles too, and reaches everything with no exit in the way', () => {
		const wallAt2 = (i: number) => i % W === 2;
		expect(
			playableMask(W, H, { x: 0, y: 1 }, wallAt2, []).reduce(
				(a, b) => a + b,
				0,
			),
		).toBe(2 * H);
		expect(
			playableMask(W, H, { x: 0, y: 1 }, open, []).every((v) => v === 1),
		).toBe(true);
	});
});

describe('isLeavingMap', () => {
	const exits = [{ x: 64, y: 32, width: 32, height: 96 }];
	const dog = (x: number, y: number) => ({ x, y, hitboxW: 10, hitboxH: 8 });

	it('removes an actor the moment its box touches an exit', () => {
		expect(isLeavingMap(dog(55, 40), exits)).toBe(true);
		expect(isLeavingMap(dog(80, 100), exits)).toBe(true);
	});

	it('leaves one beside the exit, or with no exits at all, alone', () => {
		expect(isLeavingMap(dog(54, 40), exits)).toBe(false);
		expect(isLeavingMap(dog(80, 128), exits)).toBe(false);
		expect(isLeavingMap(dog(80, 100), [])).toBe(false);
	});
});

describe('the area exit interactable', () => {
	it('is an invisible always-open transition', () => {
		const def = INTERACTABLE_DEFS[InteractableType.AREA_EXIT];
		expect(def.alwaysOpen && def.invisible).toBe(true);
		expect(def.requiresKey).toBeUndefined();
	});
});
