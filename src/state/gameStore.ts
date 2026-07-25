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
 *  - Slot-based array (max 20 slots)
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

const MAX_INVENTORY_SLOTS = 40;

// TODO-TEMP: hard-coded for dev testing
const DEV_TESTING_INVENTORY = [
        { itemId: ItemId.CROWBAR, quantity: 1 },
        { itemId: ItemId.BANDAGE, quantity: 5 },
        { itemId: ItemId.BREAD, quantity: 3 },
        { itemId: ItemId.SHOTGUN, quantity: 1 },
        { itemId: ItemId.PISTOL, quantity: 1 },
        { itemId: ItemId.AMMO, quantity: 47 },
        { itemId: ItemId.GRENADE, quantity: 3 },
        { itemId: ItemId.MOLOTOV, quantity: 5 },
        { itemId: ItemId.SYRINGE, quantity: 2 },
        { itemId: ItemId.BARBWIRE, quantity: 12 },
        { itemId: ItemId.DOOR_KEY, quantity: 1 },
        { itemId: ItemId.FUEL_CAN, quantity: 6 },
        { itemId: ItemId.C4, quantity: 2 },
        { itemId: ItemId.BREAD, quantity: 7 },
        { itemId: ItemId.BANDAGE, quantity: 10 },
        { itemId: ItemId.AMMO, quantity: 99 },
        { itemId: ItemId.SYRINGE, quantity: 4 },
        { itemId: ItemId.MOLOTOV, quantity: 2 },
        { itemId: ItemId.GRENADE, quantity: 1 },
        { itemId: ItemId.FUEL_CAN, quantity: 3 },
];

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
  cycleActiveSlot: (direction: -1 | 1) => void;
  getEquippedDamage: () => number;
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
      equippedSlots: [ItemId.CROWBAR, ItemId.BARBWIRE, null, null, null],
      activeSlotIndex: 0,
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
          const existing = inv.find((s) => s.itemId === itemId);
          if (existing) {
            const space = def.maxStack - existing.quantity;
            if (space >= quantity) {
              existing.quantity += quantity;
              set({ inventory: inv });
              return true;
            } else if (space > 0) {
              existing.quantity = def.maxStack;
              const remainder = quantity - space;
              if (inv.length < MAX_INVENTORY_SLOTS) {
                inv.push({ itemId, quantity: remainder });
                set({ inventory: inv });
                return true;
              }
              set({ inventory: inv });
              return false;
            } else {
              if (inv.length >= MAX_INVENTORY_SLOTS) return false;
              inv.push({ itemId, quantity: Math.min(quantity, def.maxStack) });
              set({ inventory: inv });
              return true;
            }
          } else {
            if (inv.length >= MAX_INVENTORY_SLOTS) return false;
            inv.push({ itemId, quantity: Math.min(quantity, def.maxStack) });
            set({ inventory: inv });
            return true;
          }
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
        set({ inventory: kept });
      },

      resetInventoryDev: () => {
        set({ inventory: DEV_TESTING_INVENTORY, equippedSlots: [ItemId.CROWBAR, ItemId.BARBWIRE, null, null, null] });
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
