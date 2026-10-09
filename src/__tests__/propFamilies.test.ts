import { describe, it, expect } from 'vitest';
// @ts-expect-error untyped generator module
import {
	familyRollsIn,
	orientedObjects,
	pathHeading,
} from '../../tools/seed-map-generator/lib/props.mjs';
// @ts-expect-error untyped generator module
import { createRng } from '../../tools/seed-map-generator/lib/rng.mjs';

/**
 * The props pass's generic family keys (`CONFIG.props` docblock): `chance` gates a family per chunk
 * by the first roll of its own seeded stream, and `orientByPath` keeps the objects suffixed for the
 * heading of the path a candidate stands beside.
 */

describe('props family chance', () => {
	it('rolls nothing and always places without a chance', () => {
		let rolls = 0;
		expect(
			familyRollsIn({}, () => {
				rolls++;
				return 0.99;
			}),
		).toBe(true);
		expect(rolls).toBe(0);
	});

	it('places in about `chance` of chunks, the same chunks every run', () => {
		const family = { chance: 0.15 };
		const runOf = () =>
			Array.from({ length: 2000 }, (_, k) =>
				familyRollsIn(family, createRng(k * 7919 + 1)),
			);
		const first = runOf();
		expect(runOf()).toEqual(first);
		const share = first.filter(Boolean).length / first.length;
		expect(share).toBeGreaterThan(0.1);
		expect(share).toBeLessThan(0.2);
	});
});

describe('props orientByPath', () => {
	const objects = [
		'boom-gate-lowered-horizontal',
		'boom-gate-lowered-vertical',
		'boom-gate-snapped-vertical',
		'boom-gate-raised',
	].map((name) => ({ name }));
	const family = { orientByPath: { ns: 'horizontal', ew: 'vertical' } };
	const names = (heading: string | null) =>
		orientedObjects(family, objects, heading).map(
			(o: { name: string }) => o.name,
		);

	it('lays the arm across the road', () => {
		expect(names('ns')).toEqual([
			'boom-gate-lowered-horizontal',
			'boom-gate-raised',
		]);
		expect(names('ew')).toEqual([
			'boom-gate-lowered-vertical',
			'boom-gate-snapped-vertical',
			'boom-gate-raised',
		]);
	});

	it('keeps every object with no heading, or no key', () => {
		expect(names(null)).toHaveLength(objects.length);
		expect(orientedObjects({}, objects, 'ns')).toBe(objects);
	});

	it('reads a path mask heading, null at a junction', () => {
		const w = 7;
		const h = 7;
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++) mask[y * w + 3] = 1; // N/S road down column 3
		expect(pathHeading(mask, w, h, 3, 1)).toBe('ns');
		for (let x = 0; x < w; x++) mask[3 * w + x] = 1; // E/W road across row 3
		expect(pathHeading(mask, w, h, 3, 3)).toBe(null);
		expect(pathHeading(mask, w, h, 0, 3)).toBe('ew');
	});
});
