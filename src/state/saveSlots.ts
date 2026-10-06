/**
 * Save slot operations — the only place the active slot changes. See saveSlotStorage.ts for
 * how the stores are partitioned; this module just moves both of them between partitions.
 *
 * Call these from menus only (title / save-data screen), never mid-gameplay: a store write
 * landing during the async rehydrate would go to the new slot.
 */
import { resetCamouflage } from '../systems/actors/PlayerCamouflage';
import { hydratePlayerBuffs } from '../systems/actors/PlayerBuffs';
import { gameStore } from './gameStore';
import { globalStore } from './globalStore';
import { backingSaveStorage, getActiveSaveSlotId, setActiveSaveSlotId, slotStorageKey } from './saveSlotStorage';

/** Every slot-partitioned store, so a new one is added in exactly one place. */
const SLOT_STORES = [gameStore, globalStore] as const;

/**
 * Makes `slotId` the active slot and loads both stores from it. An empty slot loads as a fresh
 * game (see `saveSlotPersistOptions`' merge); nothing is written until the game next changes.
 */
export async function switchSaveSlot(slotId: string): Promise<void> {
  if (slotId === getActiveSaveSlotId()) return;
  setActiveSaveSlotId(slotId);
  await Promise.all(SLOT_STORES.map((store) => store.persist.rehydrate()));
  // Runtime singletons that mirror the save, re-seeded the same way an import does.
  hydratePlayerBuffs();
  resetCamouflage();
}

/** Erases a slot from storage. Deleting the active slot also resets the live game to fresh. */
export async function deleteSaveSlot(slotId: string): Promise<void> {
  await Promise.all(SLOT_STORES.map((store) =>
    backingSaveStorage.removeItem(slotStorageKey(store.persist.getOptions().name!, slotId)),
  ));
  if (slotId === getActiveSaveSlotId()) {
    gameStore.getState().clearSave();
    resetCamouflage();
  }
}
