import { describe, expect, it, vi } from 'vitest';

const db = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (k: string) => db.get(k) ?? null),
  set: vi.fn(async (k: string, v: unknown) => void db.set(k, v)),
  del: vi.fn(async (k: string) => void db.delete(k)),
}));

import { gameStore } from '../state/gameStore';
import { globalStore } from '../state/globalStore';
import { DEFAULT_SAVE_SLOT_ID, getActiveSaveSlotId } from '../state/saveSlotStorage';
import { deleteSaveSlot, switchSaveSlot } from '../state/saveSlots';

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('save slots', () => {
  it('partitions both stores by the active slot id', async () => {
    await settle();
    expect(getActiveSaveSlotId()).toBe(DEFAULT_SAVE_SLOT_ID);
    gameStore.getState().modifyHunger(-10);
    globalStore.getState().setTimeOfDay(0.9);
    await settle();
    expect([...db.keys()].sort()).toEqual([`rpg-game-state:${DEFAULT_SAVE_SLOT_ID}`, `rpg-global-state:${DEFAULT_SAVE_SLOT_ID}`]);
    const hunger = gameStore.getState().hunger;

    await switchSaveSlot('slot-2');
    expect(globalStore.getState().timeOfDay).toBe(0.32);
    expect(gameStore.getState().hunger).not.toBe(hunger);

    await switchSaveSlot(DEFAULT_SAVE_SLOT_ID);
    expect(globalStore.getState().timeOfDay).toBe(0.9);
    expect(gameStore.getState().hunger).toBe(hunger);
  });

  it('deletes only the named slot', async () => {
    db.set('rpg-game-state:slot-3', '{}');
    db.set('rpg-global-state:slot-3', '{}');
    await deleteSaveSlot('slot-3');
    expect(db.has('rpg-game-state:slot-3')).toBe(false);
    expect(db.has('rpg-global-state:slot-3')).toBe(false);
    expect(db.has(`rpg-game-state:${DEFAULT_SAVE_SLOT_ID}`)).toBe(true);
  });
});
