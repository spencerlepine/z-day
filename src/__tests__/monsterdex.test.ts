import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { EnemyType } from '../entities/actors/EnemyTypes';
import { freshDefaultState, gameStore } from '../state/gameStore';

describe('Monsterdex kill record', () => {
	beforeEach(() => gameStore.getState().clearSave());

	it('starts empty — no roster, no dev seed', () => {
		expect(freshDefaultState().discoveredEnemies).toEqual([]);
		expect(gameStore.getState().discoveredEnemies).toEqual([]);
	});

	it('appends a type on its first kill', () => {
		gameStore.getState().recordEnemyKill(EnemyType.WALKER_ZOMBIE);
		expect(gameStore.getState().discoveredEnemies).toEqual([
			EnemyType.WALKER_ZOMBIE,
		]);
	});

	it('treats a repeat kill as a no-op, without writing the store', () => {
		gameStore.getState().recordEnemyKill(EnemyType.WALKER_ZOMBIE);
		const before = gameStore.getState().discoveredEnemies;
		gameStore.getState().recordEnemyKill(EnemyType.WALKER_ZOMBIE);
		expect(gameStore.getState().discoveredEnemies).toBe(before);
		expect(before).toEqual([EnemyType.WALKER_ZOMBIE]);
	});

	it('keeps first-kill order across several types, never sorting', () => {
		const record = gameStore.getState().recordEnemyKill;
		record(EnemyType.SPRINTER_ZOMBIE);
		record(EnemyType.SAND_GOLEM_BOSS);
		record(EnemyType.SPRINTER_ZOMBIE);
		record(EnemyType.SOLDIER_ZOMBIE);
		record(EnemyType.SAND_GOLEM_BOSS);
		expect(gameStore.getState().discoveredEnemies).toEqual([
			EnemyType.SPRINTER_ZOMBIE,
			EnemyType.SAND_GOLEM_BOSS,
			EnemyType.SOLDIER_ZOMBIE,
		]);
	});

	it('tolerates an older save that hydrated without the field', () => {
		gameStore.setState({
			discoveredEnemies: undefined as unknown as EnemyType[],
		});
		gameStore.getState().recordEnemyKill(EnemyType.SPRINTER_ZOMBIE);
		expect(gameStore.getState().discoveredEnemies).toEqual([
			EnemyType.SPRINTER_ZOMBIE,
		]);
	});

	it('is emptied by clearSave', () => {
		gameStore.getState().recordEnemyKill(EnemyType.WALKER_ZOMBIE);
		gameStore.getState().recordEnemyKill(EnemyType.SOLDIER_ZOMBIE);
		gameStore.getState().clearSave();
		expect(gameStore.getState().discoveredEnemies).toEqual([]);
	});
});
