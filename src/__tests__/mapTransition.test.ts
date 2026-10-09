import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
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

	it('falls back to the spawn when the door back declares no arrival, or there is none', () => {
		expect(arrivalTile(map, '001-001_room')).toEqual({ x: 50, y: 40 });
		expect(arrivalTile(map, '009_overworld')).toEqual({ x: 50, y: 40 });
		expect(arrivalTile(map, null)).toEqual({ x: 50, y: 40 });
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

describe('the generated maps', () => {
	const mapsDir = resolve(__dirname, '../assets/maps');
	const maps = new Map(
		readdirSync(mapsDir)
			.filter((f) => /^\d{3}(-\d{3})*_(overworld|room)\.json$/.test(f))
			.map((f) => {
				const map = JSON.parse(readFileSync(resolve(mapsDir, f), 'utf-8'));
				return [
					map.id as string,
					map as {
						spawnX: number;
						spawnY: number;
						interactables: MapInteractable[];
					},
				];
			}),
	);

	it('declares area exits as invisible always-open transitions', () => {
		const def = INTERACTABLE_DEFS[InteractableType.AREA_EXIT];
		expect(def.alwaysOpen && def.invisible).toBe(true);
		expect(def.requiresKey).toBeUndefined();
	});

	it('lands a player walking out of any area exit on the far side, off every trigger there', () => {
		let exits = 0;
		for (const [id, map] of maps) {
			for (const exit of map.interactables.filter(
				(it) => it.type === InteractableType.AREA_EXIT,
			)) {
				exits++;
				expect((exit.width ?? 1) * (exit.height ?? 1)).toBeGreaterThan(1);
				const far = maps.get(exit.destination!)!;
				const tile = arrivalTile(far, id);
				expect(tile, `${id} → ${exit.destination}`).not.toEqual({
					x: far.spawnX,
					y: far.spawnY,
				});
				const landed = box(tile.x * TILE_SIZE, tile.y * TILE_SIZE);
				for (const zone of far.interactables.filter((it) => it.destination)) {
					expect(
						overlapsZone(
							landed,
							transitionZoneOf(zone, zone.destination!),
							TILE_SIZE,
						),
						`${id} → ${exit.destination} lands on ${zone.id}`,
					).toBe(false);
				}
			}
		}
		expect(exits).toBeGreaterThan(0);
	});

	it('needs no key for any link between two chunks, and faces an arrival into the map', () => {
		const overworld = (id: string) => /^\d{3}_overworld$/.test(id);
		let links = 0;
		for (const [id, map] of maps) {
			if (!overworld(id)) continue;
			for (const door of map.interactables.filter(
				(it) => it.destination && overworld(it.destination),
			)) {
				links++;
				expect(
					door.requiresKey ?? INTERACTABLE_DEFS[door.type].requiresKey,
					`${door.id} → ${door.destination}`,
				).toBeUndefined();
				expect(door.arrivalFacing, `${door.id}`).toBeDefined();
				expect(Object.values(Direction)).toContain(door.arrivalFacing);
			}
		}
		expect(links).toBeGreaterThan(0);
	});
});
