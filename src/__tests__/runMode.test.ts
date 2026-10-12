import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { parseRunMode, RunMode } from '../RunMode';
import { freshDefaultState } from '../state/gameStore';

/** Lets zustand's async persist writes land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('run mode gating', () => {
	it('honors ai mode in every build', () => {
		expect(parseRunMode('?mode=ai', false)).toBe(RunMode.AI);
		expect(parseRunMode('?mode=ai&live=1', true)).toBe(RunMode.AI);
	});

	it('honors llm mode only where it is available (the dev server)', () => {
		expect(parseRunMode('?mode=llm', true)).toBe(RunMode.LLM);
		expect(parseRunMode('?mode=llm', false)).toBe(RunMode.DEFAULT);
	});

	it('defaults otherwise', () => {
		expect(parseRunMode('', true)).toBe(RunMode.DEFAULT);
		expect(parseRunMode('?live=1', true)).toBe(RunMode.DEFAULT);
		expect(parseRunMode('?mode=nope', true)).toBe(RunMode.DEFAULT);
		expect(parseRunMode('?record=1', true)).toBe(RunMode.DEFAULT);
	});
});

describe('the fresh game a script-driven run starts', () => {
	// DEBUG_MODE is false outside manual dev testing, so freshDefaultState() is already the
	// contract's empty start — a script-driven run doesn't need a separate state constructor.
	const episode = freshDefaultState();

	it('has an empty inventory, no weapons and no gear', () => {
		expect(episode.inventory.filter((slot) => slot !== null)).toEqual([]);
		expect(episode.equippedSlots.every((slot) => slot === null)).toBe(true);
		expect(episode.equippedHeadgear).toBeNull();
		expect(episode.equippedArmor).toBeNull();
		expect(episode.equippedShoes).toBeNull();
		expect(episode.equippedBackpack).toBeNull();
		expect(episode.equippedOffhand).toBeNull();
	});
});

describe('save isolation', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	/** Loads a fresh store as a page with `search` would, plays a little, and reports the IndexedDB traffic. */
	async function session(search: string) {
		vi.resetModules();
		vi.stubGlobal('location', { search });
		const idb = await import('idb-keyval');
		vi.mocked(idb.get).mockClear();
		vi.mocked(idb.set).mockClear();
		vi.mocked(idb.del).mockClear();
		const { gameStore } = await import('../state/gameStore');
		await settle();
		const state = gameStore.getState();
		state.modifyHunger(-5);
		const world = (await import('../state/globalStore')).globalStore.getState();
		world.setTimeOfDay(0.5);
		world.recordGroundItems('001_overworld', [
			{ id: 'g1', itemId: 'bread', quantity: 1, x: 0, y: 0, spawnedAt: 0 },
		]);
		state.clearSave();
		await settle();
		return { idb, gameStore };
	}

	it('an ai-mode session never touches the stored save', async () => {
		const { idb, gameStore } = await session('?mode=ai');
		expect(idb.get).not.toHaveBeenCalled();
		expect(idb.set).not.toHaveBeenCalled();
		expect(idb.del).not.toHaveBeenCalled();
		// And clearing starts the contract's fresh game, not the DEV kit.
		expect(gameStore.getState().inventory).toEqual([]);
	});

	it('neither does a live ai session or an llm session', async () => {
		for (const search of ['?mode=ai&live=1', '?mode=llm']) {
			const { idb } = await session(search);
			expect(idb.get).not.toHaveBeenCalled();
			expect(idb.set).not.toHaveBeenCalled();
		}
	});

	it('a normal session does use it (so the checks above can fail)', async () => {
		const { idb } = await session('');
		expect(idb.get).toHaveBeenCalled();
		expect(idb.set).toHaveBeenCalled();
	});
});
