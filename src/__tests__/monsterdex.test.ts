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
    gameStore.getState().recordEnemyKill(EnemyType.SHAMBLER);
    expect(gameStore.getState().discoveredEnemies).toEqual([EnemyType.SHAMBLER]);
  });

  it('treats a repeat kill as a no-op, without writing the store', () => {
    gameStore.getState().recordEnemyKill(EnemyType.SHAMBLER);
    const before = gameStore.getState().discoveredEnemies;
    gameStore.getState().recordEnemyKill(EnemyType.SHAMBLER);
    expect(gameStore.getState().discoveredEnemies).toBe(before);
    expect(before).toEqual([EnemyType.SHAMBLER]);
  });

  it('keeps first-kill order across several types, never sorting', () => {
    const record = gameStore.getState().recordEnemyKill;
    record(EnemyType.SPRINTER);
    record(EnemyType.BRUTE);
    record(EnemyType.SPRINTER);
    record(EnemyType.BLOATER);
    record(EnemyType.BRUTE);
    expect(gameStore.getState().discoveredEnemies).toEqual([
      EnemyType.SPRINTER,
      EnemyType.BRUTE,
      EnemyType.BLOATER,
    ]);
  });

  it('tolerates an older save that hydrated without the field', () => {
    gameStore.setState({ discoveredEnemies: undefined as unknown as EnemyType[] });
    gameStore.getState().recordEnemyKill(EnemyType.REVENANT);
    expect(gameStore.getState().discoveredEnemies).toEqual([EnemyType.REVENANT]);
  });

  it('is emptied by clearSave', () => {
    gameStore.getState().recordEnemyKill(EnemyType.SHAMBLER);
    gameStore.getState().recordEnemyKill(EnemyType.BLOATER);
    gameStore.getState().clearSave();
    expect(gameStore.getState().discoveredEnemies).toEqual([]);
  });
});
