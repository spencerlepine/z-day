/**
 * Save slots — the one partition key every persisted store reads and writes under.
 *
 * Both `gameStore` and `globalStore` take their persist options from `saveSlotPersistOptions`,
 * whose storage resolves the active slot id **at call time**. So no store, system or UI ever
 * passes a slot id around: whatever slot is active is what every read and write lands in.
 * Changing slots is `switchSaveSlot` (saveSlots.ts), never a bare `setActiveSaveSlotId`.
 *
 * IndexedDB keys are `<storeName>:<slotId>`, e.g. `rpg-game-state:no-save-id`.
 *
 * A leaf on purpose (no store imports), since both stores import it.
 */
import { createJSONStorage, type StateStorage } from 'zustand/middleware';
import { scriptDriven } from '../RunMode';
import { indexedDBStorage, memoryStorage } from './indexedDBStorage';

/** Placeholder until the save-slot UI creates real slots. */
export const DEFAULT_SAVE_SLOT_ID = 'no-save-id';

let activeSaveSlotId = DEFAULT_SAVE_SLOT_ID;

export function getActiveSaveSlotId(): string {
  return activeSaveSlotId;
}

/** Only `switchSaveSlot` calls this — it also rehydrates the stores from the new slot. */
export function setActiveSaveSlotId(slotId: string): void {
  activeSaveSlotId = slotId;
}

/** The storage key a store persists under for `slotId` (default: the active slot). */
export function slotStorageKey(storeName: string, slotId: string = activeSaveSlotId): string {
  return `${storeName}:${slotId}`;
}

/** Wraps a storage adapter so every key is partitioned by the active slot. */
function slotScopedStorage(inner: StateStorage): StateStorage {
  return {
    getItem: (name) => inner.getItem(slotStorageKey(name)),
    setItem: (name, value) => inner.setItem(slotStorageKey(name), value),
    removeItem: (name) => inner.removeItem(slotStorageKey(name)),
  };
}

/** The raw backing storage — the player's IndexedDB, or memory in a script-driven run (RunMode.ts). */
export const backingSaveStorage: StateStorage = scriptDriven ? memoryStorage() : indexedDBStorage;

/**
 * The persist options shared by every slot-partitioned store.
 *
 * `merge` lays the stored state over **fresh defaults** rather than over the live state. On the
 * first load that is the same thing; on a slot switch it is what stops an empty slot inheriting
 * the previous slot's state (persist leaves the live state untouched when storage has nothing).
 */
export function saveSlotPersistOptions<S>(name: string, freshDefaults: () => Partial<S>) {
  return {
    name,
    storage: createJSONStorage<S>(() => slotScopedStorage(backingSaveStorage)),
    merge: (persisted: unknown, current: S): S => ({
      ...current,
      ...freshDefaults(),
      ...(persisted as Partial<S> | undefined),
    }),
  };
}
