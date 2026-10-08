import { describe, expect, it, vi } from 'vitest';

const db = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (k: string) => db.get(k) ?? null),
  set: vi.fn(async (k: string, v: unknown) => void db.set(k, v)),
  del: vi.fn(async (k: string) => void db.delete(k)),
}));

import { gameStore } from '../state/gameStore';
import { globalStore } from '../state/globalStore';
import { DEFAULT_SAVE_SLOT_ID, getActiveSaveSlotId, newSaveSlotId } from '../state/saveSlotStorage';
import { claimSaveSlot, deleteSaveSlot, listSaveSlots, switchSaveSlot } from '../state/saveSlots';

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

    const other = newSaveSlotId();
    await switchSaveSlot(other);
    expect(globalStore.getState().timeOfDay).toBe(0.32);
    expect(gameStore.getState().hunger).not.toBe(hunger);

    await switchSaveSlot(DEFAULT_SAVE_SLOT_ID);
    expect(globalStore.getState().timeOfDay).toBe(0.9);
    expect(gameStore.getState().hunger).toBe(hunger);
  });

  it('deletes only the named slot', async () => {
    const id = await claimSaveSlot(2);
    db.set(`rpg-game-state:${id}`, '{}');
    db.set(`rpg-global-state:${id}`, '{}');
    await deleteSaveSlot(id);
    expect(db.has(`rpg-game-state:${id}`)).toBe(false);
    expect(db.has(`rpg-global-state:${id}`)).toBe(false);
    expect((await listSaveSlots())[2].id).toBeNull();
    expect(db.has(`rpg-game-state:${DEFAULT_SAVE_SLOT_ID}`)).toBe(true);
  });

  it('mints one stable digits-prefixed UUID v4 per claimed position', async () => {
    const id = await claimSaveSlot(0);
    expect(id).toMatch(/^\d{4}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await claimSaveSlot(0)).toBe(id);
    expect((await listSaveSlots())[0]).toEqual({ id, createdAt: null });
  });
});
