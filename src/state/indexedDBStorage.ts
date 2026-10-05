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

/**
 * A fresh in-memory adapter: same interface, nothing survives the page. A script-driven run
 * (`RunMode.ts`) persists here so it can never read or overwrite the player's IndexedDB save.
 */
export function memoryStorage(): StateStorage {
  const items = new Map<string, string>();
  return {
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, value) => {
      items.set(name, value);
    },
    removeItem: (name) => {
      items.delete(name);
    },
  };
}
