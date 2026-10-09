import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { freshDefaultState, gameStore, passageKey } from '../state/gameStore';

describe('door discovery (traversedPassages)', () => {
	beforeEach(() => gameStore.getState().clearSave());

	it('starts with no door discovered', () => {
		expect(freshDefaultState().traversedPassages).toEqual({});
		expect(
			gameStore.getState().isPassageTraversed('001_overworld', '001-002_room'),
		).toBe(false);
	});

	it('keys a passage the same from either side', () => {
		expect(passageKey('001_overworld', '001-002_room')).toBe(
			passageKey('001-002_room', '001_overworld'),
		);
	});

	it('discovers the door walked through and the one back', () => {
		gameStore.getState().markPassageTraversed('001_overworld', '001-002_room');
		expect(
			gameStore.getState().isPassageTraversed('001_overworld', '001-002_room'),
		).toBe(true);
		expect(
			gameStore.getState().isPassageTraversed('001-002_room', '001_overworld'),
		).toBe(true);
		expect(
			gameStore
				.getState()
				.isPassageTraversed('001-002_room', '001-002-001_room'),
		).toBe(false);
	});

	it('treats a repeat traversal as a no-op, without writing the store', () => {
		gameStore.getState().markPassageTraversed('001_overworld', '001-002_room');
		const before = gameStore.getState().traversedPassages;
		gameStore.getState().markPassageTraversed('001-002_room', '001_overworld');
		expect(gameStore.getState().traversedPassages).toBe(before);
	});

	it('forgets every discovered door on a new game', () => {
		gameStore.getState().markPassageTraversed('001_overworld', '001-002_room');
		gameStore.getState().clearSave();
		expect(gameStore.getState().traversedPassages).toEqual({});
	});
});
