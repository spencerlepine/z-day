import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { parseRunMode, RunMode } from '../RunMode';
import { freshDefaultState, freshEpisodeState } from '../state/gameStore';

/** Lets zustand's async persist writes land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('run mode gating', () => {
  it('is ignored without the agent bridge', () => {
    expect(parseRunMode('?record=1', false)).toBe(RunMode.NORMAL);
    expect(parseRunMode('?record=1&live=1', false)).toBe(RunMode.NORMAL);
  });

  it('reads record and live play with the bridge', () => {
    expect(parseRunMode('', true)).toBe(RunMode.NORMAL);
    expect(parseRunMode('?record=0', true)).toBe(RunMode.NORMAL);
    expect(parseRunMode('?live=1', true)).toBe(RunMode.NORMAL);
    expect(parseRunMode('?record=1', true)).toBe(RunMode.RECORD);
    expect(parseRunMode('?record=1&live=1', true)).toBe(RunMode.LIVE);
  });
});

describe('the fresh game a script-driven run starts', () => {
  const episode = freshEpisodeState();

  it('has an empty inventory, no weapons, no gear and no collectibles', () => {
    expect(episode.inventory.filter((slot) => slot !== null)).toEqual([]);
    expect(episode.equippedSlots.every((slot) => slot === null)).toBe(true);
    expect(episode.equippedHeadgear).toBeNull();
    expect(episode.equippedArmor).toBeNull();
    expect(episode.equippedShoes).toBeNull();
    expect(episode.equippedBackpack).toBeNull();
    expect(episode.collectedItems).toEqual({});
  });

  it('is otherwise the human new game', () => {
    const human = freshDefaultState();
    for (const key of ['currentMap', 'playerPosition', 'health', 'maxHealth', 'hunger', 'timeOfDay', 'worldClock'] as const) {
      expect(episode[key]).toEqual(human[key]);
    }
    expect(episode.equippedSlots.length).toBe(human.equippedSlots.length);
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
    state.setTimeOfDay(0.5);
    state.recordGroundItems('001_overworld', [{ id: 'g1', itemId: 'bread', quantity: 1, x: 0, y: 0, spawnedAt: 0 }]);
    state.clearSave();
    await settle();
    return { idb, gameStore };
  }

  it('a record-mode session never touches the stored save', async () => {
    const { idb, gameStore } = await session('?record=1');
    expect(idb.get).not.toHaveBeenCalled();
    expect(idb.set).not.toHaveBeenCalled();
    expect(idb.del).not.toHaveBeenCalled();
    // And clearing starts the contract's fresh game, not the DEV kit.
    expect(gameStore.getState().inventory).toEqual([]);
  });

  it('a live-play session never touches it either', async () => {
    const { idb } = await session('?record=1&live=1');
    expect(idb.get).not.toHaveBeenCalled();
    expect(idb.set).not.toHaveBeenCalled();
  });

  it('a normal session does use it (so the checks above can fail)', async () => {
    const { idb } = await session('');
    expect(idb.get).toHaveBeenCalled();
    expect(idb.set).toHaveBeenCalled();
  });
});
