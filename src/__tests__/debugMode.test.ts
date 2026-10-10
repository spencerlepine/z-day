import { describe, expect, it } from 'vitest';
import { TOGGLE_DEV_TESTING_WORLD } from '../constants';

describe('release guard', () => {
	// This fails the build if TOGGLE_DEV_TESTING_WORLD is true. It may fail during local development when you
	// flip TOGGLE_DEV_TESTING_WORLD on. That's expected: ALWAYS keep this test, it protects the production release.
	it('TOGGLE_DEV_TESTING_WORLD is false', () => {
		expect(TOGGLE_DEV_TESTING_WORLD).toBe(false);
	});
});
