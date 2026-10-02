import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { DEFAULT_GAME_STATE, freshDefaultState, gameStore } from '../state/gameStore';

describe('settings persistence', () => {
  it('keeps a persisted music toggle and exposes a setter', () => {
    expect(freshDefaultState().musicEnabled).toBe(true);
    expect(DEFAULT_GAME_STATE.musicEnabled).toBe(true);

    const before = gameStore.getState().musicEnabled;
    gameStore.getState().setMusicEnabled(!before);
    expect(gameStore.getState().musicEnabled).toBe(!before);

    gameStore.getState().setMusicEnabled(before);
  });
});
