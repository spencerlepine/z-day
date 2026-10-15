import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { clampToViewportEdge } from '../ui/components/ViewportEdge';
import { ContactKind, RadarSampler } from '../ui/components/RadarSampler';
import type { EnemySystem } from '../systems/actors/EnemySystem';
import { TILE_SIZE } from '../constants';
import type { MinimapManifest } from '../ui/components/MapData';
import { overworldAreas } from './helpers/overworldAreas';

describe('clampToViewportEdge', () => {
	const W = 180;
	const H = 120;

	it('leaves a target inside the viewport where it is', () => {
		expect(clampToViewportEdge(10, -20, W, H)).toEqual({ x: 10, y: -20 });
		expect(clampToViewportEdge(0, 0, W, H)).toEqual({ x: 0, y: 0 });
		// Right on the edge counts as inside.
		expect(clampToViewportEdge(W / 2, 0, W, H)).toEqual({ x: W / 2, y: 0 });
	});

	it('centres a target off the right side ON the right edge, on the same ray', () => {
		const p = clampToViewportEdge(300, 60, W, H);
		expect(p.x).toBeCloseTo(W / 2);
		// Same direction: the ratio y/x is preserved.
		expect(p.y / p.x).toBeCloseTo(60 / 300);
	});

	it('centres a target off the bottom ON the bottom edge, on the same ray', () => {
		const p = clampToViewportEdge(40, 400, W, H);
		expect(p.y).toBeCloseTo(H / 2);
		expect(p.x / p.y).toBeCloseTo(40 / 400);
	});

	it('meets the nearer edge first on a wide viewport', () => {
		// A 45° ray hits the top/bottom edges of a landscape panel before the sides.
		const p = clampToViewportEdge(-500, -500, W, H);
		expect(p.y).toBeCloseTo(-H / 2);
		expect(p.x).toBeCloseTo(-H / 2);
	});

	it('never lets a pinned icon hang more than half over the edge', () => {
		for (const [dx, dy] of [
			[1000, 0],
			[-1000, 0],
			[0, 1000],
			[0, -1000],
			[700, -300],
			[-610, 590],
		]) {
			const p = clampToViewportEdge(dx, dy, W, H);
			// The centre stays within the viewport, so at most half the icon is outside it…
			expect(Math.abs(p.x)).toBeLessThanOrEqual(W / 2 + 1e-9);
			expect(Math.abs(p.y)).toBeLessThanOrEqual(H / 2 + 1e-9);
			// …and exactly one axis sits on the edge: the icon really is straddling the border.
			const onEdge =
				Math.abs(Math.abs(p.x) - W / 2) < 1e-9 ||
				Math.abs(Math.abs(p.y) - H / 2) < 1e-9;
			expect(onEdge).toBe(true);
			// And it moved towards the target, never past or away from it.
			expect(Math.sign(p.x)).toBe(Math.sign(dx));
			expect(Math.sign(p.y)).toBe(Math.sign(dy));
		}
	});
});

describe('RadarSampler', () => {
	const origin = { centerX: 0, centerY: 0 };
	const enemies = [{ centerX: 0, centerY: 0 }];
	const enemySystem = { getEnemies: () => enemies } as unknown as EnemySystem;

	function makeSampler(rangeTiles = 10, interval = 2) {
		const sampler = new RadarSampler(origin, rangeTiles, interval);
		sampler.setEnemySystem(enemySystem);
		return sampler;
	}

	it('cuts off at the range, inclusive of the boundary', () => {
		const sampler = makeSampler(10);
		const edge = 10 * TILE_SIZE;
		enemies.length = 0;
		enemies.push(
			{ centerX: edge, centerY: 0 }, // exactly on the range
			{ centerX: edge + 1, centerY: 0 }, // just past it
			{ centerX: -30, centerY: 40 }, // well inside
		);
		sampler.update(2);
		expect(sampler.contacts.map((c) => c.worldX)).toEqual([edge, -30]);
		expect(sampler.contacts.every((c) => c.kind === ContactKind.HOSTILE)).toBe(
			true,
		);
	});

	it('latches between sweeps and only re-samples once the interval has elapsed', () => {
		const sampler = makeSampler(10, 2);
		enemies.length = 0;
		enemies.push({ centerX: 16, centerY: 0 });

		expect(sampler.update(1.5)).toBe(false);
		expect(sampler.contacts).toHaveLength(0); // a fresh sampler has swept nothing yet

		expect(sampler.update(0.5)).toBe(true);
		expect(sampler.contacts[0].worldX).toBe(16);

		// The enemy moves; the contact stays where the sweep saw it until the next one.
		enemies[0].centerX = 32;
		expect(sampler.update(1.9)).toBe(false);
		expect(sampler.contacts[0].worldX).toBe(16);
		expect(sampler.update(0.1)).toBe(true);
		expect(sampler.contacts[0].worldX).toBe(32);
	});

	it('records the offset from the origin at sample time beside the world position', () => {
		const moving = { centerX: 100, centerY: 50 };
		const sampler = new RadarSampler(moving, 10, 1);
		sampler.setEnemySystem(enemySystem);
		enemies.length = 0;
		enemies.push({ centerX: 120, centerY: 20 });
		sampler.update(1);
		expect(sampler.contacts[0]).toMatchObject({
			worldX: 120,
			worldY: 20,
			dx: 20,
			dy: -30,
		});
	});

	it('clear() drops contacts without restarting the clock', () => {
		const sampler = makeSampler(10, 2);
		enemies.length = 0;
		enemies.push({ centerX: 0, centerY: 0 });
		sampler.update(2);
		sampler.update(1);
		sampler.clear();
		expect(sampler.contacts).toHaveLength(0);
		expect(sampler.update(1)).toBe(true);
	});
});

describe('world-minimap.json interiors', () => {
	const mapsDir = resolve(__dirname, '../assets/maps');
	const manifest = JSON.parse(
		readFileSync(resolve(mapsDir, 'world-minimap.json'), 'utf-8'),
	) as MinimapManifest;

	it('encodes every indoor room, and none of them onto the world image', () => {
		const indoorIds = readdirSync(mapsDir)
			.filter((f) => f.endsWith('_room.json'))
			.map((f) => f.replace(/\.json$/, ''));
		expect(manifest.interiors.map((r) => r.mapId).sort()).toEqual(
			indoorIds.sort(),
		);
		expect(manifest.rooms.every((r) => r.mapId.endsWith('_overworld'))).toBe(
			true,
		);
	});

	it("places each room at its building's overworld door, however deeply nested", () => {
		for (const room of manifest.interiors) {
			const segments = room.mapId.replace(/_room$/, '').split('-');
			const areaId = `${segments[0]}_overworld`;
			const topRoomId = `${segments.slice(0, 2).join('-')}_room`;
			const area = overworldAreas().find((a) => a.id === areaId)!;
			const door = area.interactables.find(
				(i: { destination?: string }) => i.destination === topRoomId,
			);
			// Until the generator places doors, the home area's center stands in for the door.
			const tile = door
				? { x: door.x + 0.5, y: door.y + 0.5 }
				: { x: area.width / 2, y: area.height / 2 };
			const placed = manifest.rooms.find((r) => r.mapId === areaId)!;
			expect(room.entrance, room.mapId).toEqual({
				x: placed.rect.x + tile.x / manifest.tilesPerPixel,
				y: placed.rect.y + tile.y / manifest.tilesPerPixel,
			});
		}
	});
});

describe('world-minimap.json terrain', () => {
	const manifest = JSON.parse(
		readFileSync(
			resolve(__dirname, '../assets/maps/world-minimap.json'),
			'utf-8',
		),
	) as MinimapManifest;
	const { rect, palette, runs } = manifest.terrain;

	it('covers the whole world image, so no gap between chunks is left undrawn', () => {
		expect(rect).toEqual({
			x: 0,
			y: 0,
			w: manifest.imageWidth,
			h: manifest.imageHeight,
		});
	});

	it('runs fill its rect exactly, through valid palette entries', () => {
		// Plain checks in the loop — one `expect` per run times out on a big world.
		let pixels = 0;
		const bad: number[] = [];
		for (let r = 0; r < runs.length; r += 2) {
			if (!/^[0-9a-f]{6}$/.test(palette[runs[r]] ?? '') || !(runs[r + 1] > 0))
				bad.push(r / 2);
			pixels += runs[r + 1];
		}
		expect(bad.slice(0, 10), 'runs with a bad palette entry or length').toEqual(
			[],
		);
		expect(pixels).toBe(rect.w * rect.h);
	});
});
