/**
 * Game State Store — vanilla Zustand with localStorage persistence.
 *
 * Persisted under key "rpg-game-state"; rehydrates automatically on page load.
 *
 * Health System:
 *  - Clamped between 0 and maxHealth
 *  - Reaching 0 triggers a reset sequence (respawn at last safe point)
 *  - Consumable items restore health by their healAmount
 *  - Formula: newHealth = clamp(currentHealth + amount, 0, maxHealth)
 *
 * Inventory:
 *  - Stackable items share a slot up to maxStack
 *  - Player always starts with a crowbar (non-droppable)
 */
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { ITEM_REGISTRY, ItemId } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

const MAX_INVENTORY_SLOTS = 100;

// TODO-TEMP: hard-coded for dev testing - generate full inventory from registry — one slot per item at maxStack quantity
const DEV_TESTING_INVENTORY: InventorySlot[] = Object.values(ITEM_REGISTRY).map((def) => ({
  itemId: def.id,
  quantity: def.maxStack,
}));

export interface PlacedObject {
  itemId: string;
  mapId: string;
  tileX: number;
  tileY: number;
}

export interface GameState {
  health: number;
  maxHealth: number;
  currentMap: string;
  playerPosition: { x: number; y: number };
  inventory: InventorySlot[];
  equippedSlots: (string | null)[];
  activeSlotIndex: number;
  equippedArmor: string | null;
  interactedEntities: Record<string, boolean>;
  visitedLocations: Record<string, boolean>;
  placedObjects: PlacedObject[];
  modifyHealth: (amount: number) => void;
  addToInventory: (itemId: string, quantity?: number) => boolean;
  removeFromInventory: (itemId: string, quantity?: number) => boolean;
  getItemCount: (itemId: string) => number;
  hasItem: (itemId: string) => boolean;
  consumeItem: (itemId: string) => boolean;
  dropAllDroppable: () => void;
  resetInventoryDev: () => void;
  updatePosition: (coords: { x: number; y: number }) => void;
  setCurrentMap: (mapId: string) => void;
  equipToSlot: (itemId: string) => void;
  unequipSlot: (slotIndex: number) => void;
  equipArmor: (itemId: string) => void;
  unequipArmor: () => void;
  cycleActiveSlot: (direction: -1 | 1) => void;
  getEquippedDamage: () => number;
  getPlayerSpeed: () => number;
  markLocationVisited: (mapId: string) => void;
  isLocationVisited: (mapId: string) => boolean;
  markInteracted: (mapId: string, entityId: string) => void;
  isInteracted: (mapId: string, entityId: string) => boolean;
  placeObject: (obj: PlacedObject) => void;
  removeObject: (mapId: string, tileX: number, tileY: number) => void;
  getPlacedObjectsForMap: (mapId: string) => PlacedObject[];
}

export const gameStore = createStore<GameState>()(
  persist(
    (set, get) => ({
      health: PLAYER_STATS.health,
      maxHealth: PLAYER_STATS.health,
      currentMap: 'overworld_0_0',
      playerPosition: { x: 96, y: 128 },
      inventory: DEV_TESTING_INVENTORY, // TODO-TEMP: hard-coded for dev testing
      equippedSlots: [ItemId.M4A4, ItemId.SHOTGUN, ItemId.PISTOL, ItemId.MOLOTOV, ItemId.GRENADE],
      activeSlotIndex: 0,
      equippedArmor: null,
      interactedEntities: {},
      visitedLocations: {},
      placedObjects: [],

      modifyHealth: (amount) =>
        set((state) => ({
          health: Math.min(state.maxHealth, Math.max(0, state.health + amount)),
        })),

      addToInventory: (itemId, quantity = 1) => {
        const def = ITEM_REGISTRY[itemId];
        if (!def) return false;

        const state = get();
        const inv = [...state.inventory];

        if (def.stackable) {
          let remaining = quantity;
          for (const slot of inv) {
            if (slot.itemId !== itemId) continue;
            const space = def.maxStack - slot.quantity;
            if (space <= 0) continue;
            const add = Math.min(remaining, space);
            slot.quantity += add;
            remaining -= add;
            if (remaining <= 0) break;
          }
          while (remaining > 0) {
            if (inv.length >= MAX_INVENTORY_SLOTS) {
              set({ inventory: inv });
              return false;
            }
            const add = Math.min(remaining, def.maxStack);
            inv.push({ itemId, quantity: add });
            remaining -= add;
          }
          set({ inventory: inv });
          return true;
        } else {
          if (inv.length >= MAX_INVENTORY_SLOTS) return false;
          inv.push({ itemId, quantity: 1 });
          set({ inventory: inv });
          return true;
        }
      },

      removeFromInventory: (itemId, quantity = 1) => {
        const state = get();
        const inv = [...state.inventory];
        const idx = inv.findIndex((s) => s.itemId === itemId);
        if (idx === -1) return false;

        inv[idx].quantity -= quantity;
        if (inv[idx].quantity <= 0) {
          inv.splice(idx, 1);
        }
        set({ inventory: inv });
        return true;
      },

      getItemCount: (itemId) => {
        const state = get();
        let count = 0;
        for (const slot of state.inventory) {
          if (slot.itemId === itemId) count += slot.quantity;
        }
        return count;
      },

      hasItem: (itemId) => {
        return get().inventory.some((s) => s.itemId === itemId);
      },

      consumeItem: (itemId) => {
        const state = get();
        const inv = [...state.inventory];
        const idx = inv.findIndex((s) => s.itemId === itemId);
        if (idx === -1) return false;

        inv[idx].quantity -= 1;
        if (inv[idx].quantity <= 0) {
          inv.splice(idx, 1);
        }
        set({ inventory: inv });
        return true;
      },

      dropAllDroppable: () => {
        const state = get();
        const kept = state.inventory.filter((s) => {
          const def = ITEM_REGISTRY[s.itemId];
          return def && !def.droppable;
        });
        const updates: Partial<GameState> = { inventory: kept };
        if (state.equippedArmor) {
          const armorDef = ITEM_REGISTRY[state.equippedArmor];
          if (armorDef?.droppable) {
            updates.equippedArmor = null;
            updates.maxHealth = PLAYER_STATS.health;
            updates.health = Math.min(state.health, PLAYER_STATS.health);
          }
        }
        set(updates as any);
      },

      resetInventoryDev: () => {
        set({ inventory: DEV_TESTING_INVENTORY, equippedSlots: [ItemId.M4A4, ItemId.SHOTGUN, ItemId.PISTOL, ItemId.MOLOTOV, ItemId.GRENADE], equippedArmor: null, maxHealth: PLAYER_STATS.health });
      },

      updatePosition: (coords) => set({ playerPosition: coords }),

      setCurrentMap: (mapId) => set({ currentMap: mapId }),

      equipToSlot: (itemId) => {
        const state = get();
        const slots = [...state.equippedSlots];
        slots[state.activeSlotIndex] = itemId;
        set({ equippedSlots: slots });
      },

      unequipSlot: (slotIndex) => {
        const state = get();
        const slots = [...state.equippedSlots];
        slots[slotIndex] = null;
        set({ equippedSlots: slots });
      },

      equipArmor: (itemId) => {
        const def = ITEM_REGISTRY[itemId];
        if (!def?.metadata?.equipType) return;
        const state = get();
        const updates: Partial<GameState> = { equippedArmor: itemId };
        if (def.metadata.healthBoost) {
          updates.maxHealth = PLAYER_STATS.health + def.metadata.healthBoost;
          updates.health = Math.min(state.health, PLAYER_STATS.health + def.metadata.healthBoost);
        }
        set(updates as any);
      },

      unequipArmor: () => {
        const state = get();
        if (!state.equippedArmor) return;
        const def = ITEM_REGISTRY[state.equippedArmor];
        const updates: Partial<GameState> = { equippedArmor: null };
        if (def?.metadata?.healthBoost) {
          updates.maxHealth = PLAYER_STATS.health;
          updates.health = Math.min(state.health, PLAYER_STATS.health);
        }
        set(updates as any);
      },

      cycleActiveSlot: (direction) => {
        const state = get();
        let next = state.activeSlotIndex + direction;
        if (next < 0) next = 4;
        if (next > 4) next = 0;
        set({ activeSlotIndex: next });
      },

      getEquippedDamage: () => {
        const state = get();
        const equipped = state.equippedSlots[state.activeSlotIndex];
        if (!equipped) return PLAYER_STATS.damage;
        const def = ITEM_REGISTRY[equipped];
        if (!def || !def.metadata?.attackStat) return PLAYER_STATS.damage;
        if (!state.inventory.some((s) => s.itemId === equipped)) return PLAYER_STATS.damage;
        return def.metadata.attackStat;
      },

      getPlayerSpeed: () => {
        const state = get();
        if (!state.equippedArmor) return PLAYER_STATS.speed;
        const def = ITEM_REGISTRY[state.equippedArmor];
        if (!def?.metadata?.speedBoost) return PLAYER_STATS.speed;
        if (!state.inventory.some((s) => s.itemId === state.equippedArmor)) return PLAYER_STATS.speed;
        return PLAYER_STATS.speed * def.metadata.speedBoost;
      },

      markLocationVisited: (mapId) => {
        set((state) => ({
          visitedLocations: { ...state.visitedLocations, [mapId]: true },
        }));
      },

      isLocationVisited: (mapId) => {
        return !!get().visitedLocations[mapId];
      },

      markInteracted: (mapId, entityId) => {
        set((state) => ({
          interactedEntities: { ...state.interactedEntities, [`${mapId}_${entityId}`]: true },
        }));
      },

      isInteracted: (mapId, entityId) => {
        return !!get().interactedEntities[`${mapId}_${entityId}`];
      },

      placeObject: (obj) => {
        set((state) => ({
          placedObjects: [...state.placedObjects, obj],
        }));
      },

      removeObject: (mapId, tileX, tileY) => {
        set((state) => ({
          placedObjects: state.placedObjects.filter(
            (o) => !(o.mapId === mapId && o.tileX === tileX && o.tileY === tileY)
          ),
        }));
      },

      getPlacedObjectsForMap: (mapId) => {
        return get().placedObjects.filter((o) => o.mapId === mapId);
      },
    }),
    {
      name: 'rpg-game-state',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
