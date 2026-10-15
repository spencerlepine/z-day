import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { OverworldStream } from '../systems/world/OverworldStream';

const MANIFEST = JSON.parse(
	readFileSync('src/assets/maps/overworld/manifest.json', 'utf8'),
);

describe('OverworldStream.biomeAt', () => {
	it('reads the manifest biome grid by tile, and null off the world', async () => {
		const stream = new OverworldStream({} as never, () => {});
		(globalThis as { document: unknown }).document = {
			baseURI: 'http://localhost/',
		};
		(globalThis as { fetch: unknown }).fetch = async () => ({
			json: async () => MANIFEST,
		});
		await stream.init();
		const cols = Math.ceil(MANIFEST.width / MANIFEST.biomeCell);
		// Walk the raw runs to the cell holding tile (100, 200) and compare.
		const cell =
			Math.floor(200 / MANIFEST.biomeCell) * cols +
			Math.floor(100 / MANIFEST.biomeCell);
		let at = 0;
		let expected = '';
		for (let i = 0; i < MANIFEST.biomeGrid.length; i += 2) {
			at += MANIFEST.biomeGrid[i + 1];
			if (cell < at) {
				expected = MANIFEST.biomes[MANIFEST.biomeGrid[i]];
				break;
			}
		}
		expect(stream.biomeAt(100, 200)).toBe(expected);
		expect(stream.biomeAt(-1, 0)).toBeNull();
		expect(stream.biomeAt(MANIFEST.width, 0)).toBeNull();
	});
});
