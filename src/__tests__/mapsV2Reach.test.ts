import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { unreachable } from '../../.claude/tools/data/maps/lib/reach';

// Every v2 overworld area's transitions can be walked to from its spawn (.claude/tools/data/maps/lib/reach.ts):
// an exit a player cannot reach is no exit.
const MAPS = resolve(__dirname, '../assets/maps');
const overworlds = readdirSync(MAPS).filter((f) =>
	/^\d+_overworld\.json$/.test(f),
);

describe('maps transitions are reachable', () => {
	it('has overworld maps to check', () => {
		expect(overworlds.length).toBeGreaterThan(0);
	});
	for (const file of overworlds) {
		it(`${file} reaches every transition from its spawn`, () => {
			const map = JSON.parse(readFileSync(resolve(MAPS, file), 'utf-8'));
			expect(unreachable(map)).toEqual([]);
		});
	}
});
