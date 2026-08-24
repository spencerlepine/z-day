import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { DEFAULT_GAME_STATE, freshDefaultState, gameStore, OnScreenControlsMode } from '../state/gameStore';

describe('settings persistence', () => {
  it('keeps a persisted music toggle and exposes a setter', () => {
    expect(freshDefaultState().musicEnabled).toBe(true);
    expect(DEFAULT_GAME_STATE.musicEnabled).toBe(true);

    const before = gameStore.getState().musicEnabled;
    gameStore.getState().setMusicEnabled(!before);
    expect(gameStore.getState().musicEnabled).toBe(!before);

    gameStore.getState().setMusicEnabled(before);
  });

  it('defaults on-screen controls to auto and persists the selected mode', () => {
    expect(freshDefaultState().onScreenControls).toBe(OnScreenControlsMode.AUTO);
    expect(DEFAULT_GAME_STATE.onScreenControls).toBe(OnScreenControlsMode.AUTO);

    gameStore.getState().setOnScreenControls(OnScreenControlsMode.OFF);
    expect(gameStore.getState().onScreenControls).toBe(OnScreenControlsMode.OFF);

    gameStore.getState().setOnScreenControls(OnScreenControlsMode.AUTO);
  });
});
