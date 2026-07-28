import { get, set, del } from 'idb-keyval';
import type { StateStorage } from 'zustand/middleware';

/**
 * Zustand persistence adapter backed by IndexedDB (via idb-keyval).
 *
 * Used instead of localStorage because saves can exceed localStorage's ~5MB quota
 * and IndexedDB writes are async, keeping large saves off the main thread.
 */
export const indexedDBStorage: StateStorage = {
  getItem: async (name: string) => {
    return (await get(name)) ?? null;
  },
  setItem: async (name: string, value: string) => {
    await set(name, value);
  },
  removeItem: async (name: string) => {
    await del(name);
  },
};

// TODO: Export save — read 'rpg-game-state' from IndexedDB, trigger a .json file download
// TODO: Import save — accept a .json file via <input type="file">, validate, write to IndexedDB, reload
