/**
 * Game State Store — vanilla Zustand with localStorage persistence.
 *
 * Persisted under key "rpg-game-state"; rehydrates automatically on page load.
 *
 * Health System:
 *  - Clamped between 0 and maxHealth
 *  - Reaching 0 triggers a reset sequence (respawn at last safe point)
 *  - Food items restore health by their healAmount
 *  - Formula: newHealth = clamp(currentHealth + amount, 0, maxHealth)
 *
 * Inventory:
 *  - weapons: item ID strings (equipped weapon tracked separately, future addition)
 *  - ammo: counter-based (standard = default type, special = rare/limited)
 *  - food: consumable items that call modifyHealth(healAmount) on use
 */
import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface GameState {
  health: number;
  maxHealth: number;
  currentMap: string;
  playerPosition: { x: number; y: number };
  inventory: {
    weapons: string[];
    ammo: { standard: number; special: number };
    food: string[];
  };
  modifyHealth: (amount: number) => void;
  addItem: (category: 'weapons' | 'food', item: string) => void;
  updatePosition: (coords: { x: number; y: number }) => void;
  setCurrentMap: (mapId: string) => void;
}

export const gameStore = createStore<GameState>()(
  persist(
    (set) => ({
      health: 100,
      maxHealth: 100,
      currentMap: 'overworld_0_0',
      playerPosition: { x: 96, y: 128 },
      inventory: {
        weapons: [],
        ammo: { standard: 30, special: 0 },
        food: [],
      },

      modifyHealth: (amount) =>
        set((state) => ({
          health: Math.min(state.maxHealth, Math.max(0, state.health + amount)),
        })),

      addItem: (category, item) =>
        set((state) => ({
          inventory: {
            ...state.inventory,
            [category]: [...state.inventory[category], item],
          },
        })),

      updatePosition: (coords) => set({ playerPosition: coords }),

      setCurrentMap: (mapId) => set({ currentMap: mapId }),
    }),
    {
      name: 'rpg-game-state',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
