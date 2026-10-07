import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { ItemCategory } from '../entities/items/ItemCategory';
import { ITEM_REGISTRY, type ItemDef } from '../entities/items/ItemRegistry';
import { DEFAULT_GAME_STATE, gameStore } from '../state/gameStore';
import { DEFAULT_GLOBAL_STATE, globalStore } from '../state/globalStore';
import { exportSave, importSave } from '../state/saveTransfer';

/**
 * Export/import is the save-portability contract (and the seam a LAN host would reuse): one flat
 * file of both stores, lenient about missing fields, strict about wrong ones, and a rejected file
 * must leave the current save alone.
 */

const ITEM = 'transfer_test_item';
(ITEM_REGISTRY as Record<string, ItemDef>)[ITEM] = {
  id: ITEM, name: ITEM, description: '', category: ItemCategory.MISC, sprite: 'none',
  droppable: true, consumable: false, stackable: true, maxStack: 5,
};

const state = () => gameStore.getState();
const fileOf = (data: unknown, name = 'save.json') => new File([typeof data === 'string' ? data : JSON.stringify(data)], name);

/** Runs `exportSave` against stub DOM globals and returns the file it would have downloaded. */
async function exportedFile(): Promise<Record<string, unknown> | null> {
  let blob: Blob | null = null;
  vi.stubGlobal('document', { createElement: () => ({ click() {}, href: '', download: '' }) });
  vi.stubGlobal('URL', { createObjectURL: (b: Blob) => ((blob = b), 'blob:x'), revokeObjectURL() {} });
  const ok = exportSave();
  vi.unstubAllGlobals();
  return ok ? JSON.parse(await (blob as unknown as Blob).text()) : null;
}

beforeEach(() => {
  state().clearSave();
});

describe('export', () => {
  it('writes nothing until a save exists', async () => {
    expect(await exportedFile()).toBeNull();
  });

  it('writes one flat file holding the keys of both stores and no actions', async () => {
    state().touchSaveTimestamp();
    const file = (await exportedFile())!;
    for (const key of [...Object.keys(DEFAULT_GAME_STATE), ...Object.keys(DEFAULT_GLOBAL_STATE)]) {
      expect(file, key).toHaveProperty(key);
    }
    expect(Object.values(file).some((v) => typeof v === 'function')).toBe(false);
  });
});

describe('export → import round trip', () => {
  it('restores both shards exactly after a new game wiped them', async () => {
    state().addToInventory(ITEM, 7);
    state().removeFromInventoryAt(0, 5); // leaves a hole before the second stack
    state().modifyHealth(-30);
    state().markLocationVisited('001_overworld');
    state().touchSaveTimestamp();
    globalStore.getState().setTimeOfDay(0.77);
    globalStore.getState().recordBossDefeated('transfer_test_boss');

    const file = (await exportedFile())!;
    const before = JSON.stringify(file);

    state().clearSave();
    expect(state().inventory).toEqual([]);

    const result = await importSave(fileOf(file, 'mine.json'));
    expect(result).toEqual({ ok: true, message: 'Imported mine.json' });
    expect(JSON.stringify(await exportedFile())).toBe(before);
    expect(state().inventory[0]).toBeNull();
    expect(globalStore.getState().isBossDefeated('transfer_test_boss')).toBe(true);
  });
});

describe('import validation', () => {
  it.each([
    ['invalid JSON', '{nope'],
    ['a non-object', '[1,2]'],
    ['a file with no version', { currentMap: '001_overworld' }],
    ['a file with no currentMap', { version: '1.0.0' }],
  ])('rejects %s and leaves the current save untouched', async (_label, data) => {
    state().addToInventory(ITEM, 2);
    state().modifyHealth(-10);
    const health = state().health;
    const result = await importSave(fileOf(data));
    expect(result.ok).toBe(false);
    expect(state().health).toBe(health);
    expect(state().getItemCount(ITEM)).toBe(2);
  });

  it('keeps defaults for omitted fields, so an older save loads against a newer schema', async () => {
    const result = await importSave(fileOf({ version: '0.0.1', currentMap: '001-002_room', health: 12 }));
    expect(result.ok).toBe(true);
    expect(state().currentMap).toBe('001-002_room');
    expect(state().health).toBe(12);
    expect(state().maxHealth).toBe(DEFAULT_GAME_STATE.maxHealth);
    expect(state().dogs).toEqual([]);
  });

  it('drops a field whose type disagrees with the default, and unknown keys', async () => {
    await importSave(fileOf({ version: '1', currentMap: 'm', health: 'lots', masterVolume: true, junk: 1 }));
    expect(state().health).toBe(DEFAULT_GAME_STATE.health);
    expect(state().masterVolume).toBe(DEFAULT_GAME_STATE.masterVolume);
    expect(state()).not.toHaveProperty('junk');
  });

  it('keeps arbitrary keys inside an open-ended map such as visitedLocations', async () => {
    await importSave(fileOf({ version: '1', currentMap: 'm', visitedLocations: { a: true, b: true } }));
    expect(state().visitedLocations).toEqual({ a: true, b: true });
  });

  it('does not share default sub-objects with later imports or the canonical default', async () => {
    await importSave(fileOf({ version: '1', currentMap: 'm' }));
    state().updatePosition({ x: 1, y: 2 });
    expect(DEFAULT_GAME_STATE.playerPosition).not.toEqual({ x: 1, y: 2 });
  });
});
