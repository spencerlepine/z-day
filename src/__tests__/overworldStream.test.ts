import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MapSystem } from '../systems/world/MapSystem';
import type { MapChunk } from '../systems/world/MapSystem';
import type { TilesetSystem } from '../systems/world/TilesetSystem';
import { MAPS_DIR, overworldManifest } from './helpers/overworldAreas';

const manifest = overworldManifest();

describe('the generated overworld', () => {
	it('lists a chunk file for every grid square, each naming the sheets its tiles use', () => {
		const cols = Math.ceil(manifest.width / manifest.chunkSize);
		const rows = Math.ceil(manifest.height / manifest.chunkSize);
		expect(manifest.chunks).toHaveLength(cols * rows);
		const first = manifest.chunks[0];
		const file = JSON.parse(
			readFileSync(
				resolve(MAPS_DIR, `overworld/${first.cx}_${first.cy}.json`),
				'utf-8',
			),
		);
		expect(file.layers.map((l: { name: string }) => l.name)).toEqual(
			manifest.layers,
		);
	});

	it('puts every area inside the world', () => {
		for (const a of manifest.areas) {
			expect(a.rect.x).toBeGreaterThanOrEqual(0);
			expect(a.rect.y).toBeGreaterThanOrEqual(0);
			expect(a.rect.x + a.rect.width).toBeLessThanOrEqual(manifest.width);
			expect(a.rect.y + a.rect.height).toBeLessThanOrEqual(manifest.height);
		}
	});
});

describe('MapSystem on a streamed map', () => {
	/** A sheet-less registry: only the solidity a test names. */
	const solidGid = 7;
	const tilesets = {
		isSolid: (gid: number) => gid === solidGid,
		isLiquid: () => false,
		isDeck: () => false,
		getTileColliders: () => null,
		isBulletPenetrable: () => false,
		getBulletOutward: () => -1,
		tilesetNameOf: () => null,
		ensureLoaded: async () => undefined,
	} as unknown as TilesetSystem;

	const chunk: MapChunk = {
		id: 'streamed-test',
		width: 8,
		height: 8,
		tileSize: 16,
		streamed: true,
		spawnX: 0,
		spawnY: 0,
		tilesets: [],
		layers: [{ name: 'objects', data: new Uint32Array(64) }],
	};

	it('blocks every cell until its region is in, then reads the tiles', () => {
		const maps = new MapSystem(tilesets);
		const grid = maps.getSolidGrid(chunk);
		expect(grid.every((v) => v === 1)).toBe(true);

		chunk.layers[0].data[1 * 8 + 2] = solidGid;
		maps.applyRegion(chunk, { x: 0, y: 0, width: 4, height: 4 });

		expect(grid[1 * 8 + 2]).toBe(1); // the solid tile
		expect(grid[0]).toBe(0); // open, inside the region
		expect(grid[5 * 8 + 5]).toBe(1); // still not loaded
	});

	it('derives a region the way a whole-map build does', () => {
		const whole: MapChunk = {
			...chunk,
			id: 'whole-test',
			streamed: false,
			layers: [{ name: 'objects', data: Array.from(chunk.layers[0].data) }],
		};
		const maps = new MapSystem(tilesets);
		maps.getSolidGrid(chunk);
		maps.applyRegion(chunk, { x: 0, y: 0, width: 8, height: 8 });
		expect([...maps.getSolidGrid(chunk)]).toEqual([
			...maps.getSolidGrid(whole),
		]);
	});
});
