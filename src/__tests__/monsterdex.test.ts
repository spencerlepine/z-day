import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import type { EnemyType } from '../entities/actors/EnemyTypes';
import { freshDefaultState, gameStore } from '../state/gameStore';

describe('Monsterdex kill record', () => {
	beforeEach(() => gameStore.getState().clearSave());

	it('starts empty — no roster, no dev seed', () => {
		expect(freshDefaultState().discoveredEnemies).toEqual([]);
		expect(gameStore.getState().discoveredEnemies).toEqual([]);
	});

	it('appends a type on its first kill', () => {
		gameStore.getState().recordEnemyKill('walker-zombie');
		expect(gameStore.getState().discoveredEnemies).toEqual(['walker-zombie']);
	});

	it('treats a repeat kill as a no-op, without writing the store', () => {
		gameStore.getState().recordEnemyKill('walker-zombie');
		const before = gameStore.getState().discoveredEnemies;
		gameStore.getState().recordEnemyKill('walker-zombie');
		expect(gameStore.getState().discoveredEnemies).toBe(before);
		expect(before).toEqual(['walker-zombie']);
	});

	it('keeps first-kill order across several types, never sorting', () => {
		const record = gameStore.getState().recordEnemyKill;
		record('sprinter-zombie');
		record('sand-golem-boss');
		record('sprinter-zombie');
		record('soldier-zombie');
		record('sand-golem-boss');
		expect(gameStore.getState().discoveredEnemies).toEqual([
			'sprinter-zombie',
			'sand-golem-boss',
			'soldier-zombie',
		]);
	});

	it('tolerates an older save that hydrated without the field', () => {
		gameStore.setState({
			discoveredEnemies: undefined as unknown as EnemyType[],
		});
		gameStore.getState().recordEnemyKill('sprinter-zombie');
		expect(gameStore.getState().discoveredEnemies).toEqual(['sprinter-zombie']);
	});

	it('is emptied by clearSave', () => {
		gameStore.getState().recordEnemyKill('walker-zombie');
		gameStore.getState().recordEnemyKill('soldier-zombie');
		gameStore.getState().clearSave();
		expect(gameStore.getState().discoveredEnemies).toEqual([]);
	});
});
