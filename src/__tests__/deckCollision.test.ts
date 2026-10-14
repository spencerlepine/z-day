import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
	MapLayerName,
	MapSystem,
	type MapChunk,
} from '../systems/world/MapSystem';
import type { TilesetSystem } from '../systems/world/TilesetSystem';

/**
 * A `deck` tile (a dock's planks, `ObjectTileDef.deck`) clears the liquid under it in its own cell —
 * walkable and not water — and nothing else: open water, and a wall under a deck, still block.
 */

const WATER = 1;
const WALL = 2;
const DECK = 3;

const tilesets = {
	isSolid: (gid: number) => gid === WATER || gid === WALL,
	isLiquid: (gid: number) => gid === WATER,
	isDeck: (gid: number) => gid === DECK,
	isBulletPenetrable: () => false,
	getBulletOutward: () => -1,
	getTileColliders: () => null,
} as unknown as TilesetSystem;

function chunkOf(
	overlay: number[],
	decor: number[],
	structures: number[],
): MapChunk {
	return {
		id: `deck-${overlay.join('')}-${decor.join('')}-${structures.join('')}`,
		width: overlay.length,
		height: 1,
		tileSize: 16,
		spawnX: 0,
		spawnY: 0,
		tilesets: [],
		interactables: [],
		layers: [
			{ name: MapLayerName.GROUND_OVERLAY, data: overlay },
			{ name: MapLayerName.GROUND_DECOR, data: decor },
			{ name: MapLayerName.STRUCTURES, data: structures },
		],
	} as unknown as MapChunk;
}

describe('deck tiles over water', () => {
	// Cells: land, water under a deck, open water, water under a deck and a wall.
	const chunk = chunkOf(
		[0, WATER, WATER, WATER],
		[0, DECK, 0, DECK],
		[0, 0, 0, WALL],
	);
	const maps = new MapSystem(tilesets);

	it('walks the water under a deck, and only there', () => {
		expect(Array.from(maps.getSolidGrid(chunk))).toEqual([0, 0, 1, 1]);
	});

	it('is not water under a deck', () => {
		expect([0, 1, 2, 3].map((x) => maps.isLiquidTile(chunk, x, 0))).toEqual([
			false,
			false,
			true,
			false,
		]);
	});

	it('keeps a wall under a deck solid', () => {
		expect(Array.from(maps.getProjectileSolidGrid(chunk))).toEqual([
			0, 0, 0, 1,
		]);
		expect(maps.getColliders(chunk).map((c) => c.x / 16)).toEqual([2, 3]);
	});

	it('is what the shore-props dock pieces are', () => {
		const sheet = JSON.parse(
			readFileSync(
				join(
					__dirname,
					'../../content/art-v2/world/outdoor/biome/decor/shore-props.json',
				),
				'utf-8',
			),
		);
		const decks = Object.entries(
			sheet.objects as Record<
				string,
				{ tiles: Record<string, { deck?: boolean; solid: unknown }> }
			>,
		).filter(([name]) => name.startsWith('dock-planks-'));
		expect(decks.map(([name]) => name)).toEqual(
			expect.arrayContaining(
				['ne', 'nw', 'se', 'sw'].map((c) => `dock-planks-corner-${c}`),
			),
		);
		for (const [, object] of decks) {
			for (const tile of Object.values(object.tiles))
				expect([tile.deck, tile.solid]).toEqual([true, false]);
		}
	});
});
