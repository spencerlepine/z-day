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
import { GAME_VERSION, RESET_GAME_STORE_ON_VERSION_BUMP } from '../constants';
import { ITEM_REGISTRY, ItemId } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { indexedDBStorage } from './indexedDBStorage';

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

export enum MapObjectState {
  INTACT = 'intact',
  DAMAGED = 'damaged',
  DESTROYED = 'destroyed',
}

export interface GameState {
  version: string;
  health: number;
  maxHealth: number;
  currentMap: string;
  playerPosition: { x: number; y: number };
  inventory: InventorySlot[];
  equippedSlots: (string | null)[];
  activeSlotIndex: number;
  equippedArmor: string | null;
  visitedLocations: Record<string, boolean>;
  placedObjects: Record<string, PlacedObject[]>;
  mapObjectDurabilities: Record<string, Record<string, number>>;
  mapObjectStates: Record<string, Record<string, MapObjectState>>;
  modifyHealth: (amount: number) => void;
  addToInventory: (itemId: string, quantity?: number) => boolean;
  removeFromInventory: (itemId: string, quantity?: number) => boolean;
  removeFromInventoryAt: (index: number, quantity?: number) => boolean;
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
  placeObject: (obj: PlacedObject) => void;
  removeObject: (mapId: string, tileX: number, tileY: number) => void;
  getPlacedObjectsForMap: (mapId: string) => PlacedObject[];
  damageMapObject: (mapId: string, entityId: string, damage: number, maxDurability: number) => MapObjectState;
  getMapObjectState: (mapId: string, entityId: string) => MapObjectState;
}

export const gameStore = createStore<GameState>()(
  persist(
    (set, get) => ({
      version: GAME_VERSION,
      health: PLAYER_STATS.health,
      maxHealth: PLAYER_STATS.health,
      currentMap: 'test_map_0_1',
      playerPosition: { x: 400, y: 400 },
      inventory: DEV_TESTING_INVENTORY, // TODO-TEMP: hard-coded for dev testing
      equippedSlots: [ItemId.M4A4, ItemId.SHOTGUN, ItemId.PISTOL, ItemId.MOLOTOV, ItemId.GRENADE],
      activeSlotIndex: 0,
      equippedArmor: null,
      visitedLocations: {},
      placedObjects: {},
      mapObjectDurabilities: {},
      mapObjectStates: {},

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

      removeFromInventoryAt: (index, quantity = 1) => {
        const state = get();
        const inv = [...state.inventory];
        if (index < 0 || index >= inv.length) return false;

        inv[index].quantity -= quantity;
        if (inv[index].quantity <= 0) {
          inv.splice(index, 1);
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
        if (!def?.metadata?._equipType) return;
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


      placeObject: (obj) => {
        set((state) => ({
          placedObjects: {
            ...state.placedObjects,
            [obj.mapId]: [...(state.placedObjects[obj.mapId] ?? []), obj],
          },
        }));
      },

      removeObject: (mapId, tileX, tileY) => {
        set((state) => ({
          placedObjects: {
            ...state.placedObjects,
            [mapId]: (state.placedObjects[mapId] ?? []).filter(
              (o) => !(o.tileX === tileX && o.tileY === tileY)
            ),
          },
        }));
      },

      getPlacedObjectsForMap: (mapId) => {
        return get().placedObjects[mapId] ?? [];
      },

      damageMapObject: (mapId, entityId, damage, maxDurability) => {
        const state = get();
        const current = state.mapObjectDurabilities[mapId]?.[entityId] ?? maxDurability;
        const remaining = Math.max(0, current - damage);
        let newState: MapObjectState;
        if (remaining <= 0) {
          newState = MapObjectState.DESTROYED;
        } else if (remaining <= maxDurability * 0.5) {
          newState = MapObjectState.DAMAGED;
        } else {
          newState = MapObjectState.INTACT;
        }
        set({
          mapObjectDurabilities: {
            ...state.mapObjectDurabilities,
            [mapId]: { ...state.mapObjectDurabilities[mapId], [entityId]: remaining },
          },
          mapObjectStates: {
            ...state.mapObjectStates,
            [mapId]: { ...state.mapObjectStates[mapId], [entityId]: newState },
          },
        });
        return newState;
      },

      getMapObjectState: (mapId, entityId) => {
        return get().mapObjectStates[mapId]?.[entityId] ?? MapObjectState.INTACT;
      },
    }),
    {
      name: 'rpg-game-state',
      version: 2,
      storage: createJSONStorage(() => indexedDBStorage),
      migrate: (persisted: any, version: number) => {
        if (version < 2) {
          const knownMaps = Object.keys(persisted.visitedLocations ?? {});

          function nestByMap(flat: Record<string, any>): Record<string, Record<string, any>> {
            const nested: Record<string, Record<string, any>> = {};
            for (const [compoundKey, value] of Object.entries(flat ?? {})) {
              const mapId = knownMaps.find((m) => compoundKey.startsWith(m + '_'));
              if (!mapId) continue;
              const entityId = compoundKey.slice(mapId.length + 1);
              if (!nested[mapId]) nested[mapId] = {};
              nested[mapId][entityId] = value;
            }
            return nested;
          }

          persisted.mapObjectDurabilities = nestByMap(persisted.mapObjectDurabilities);
          persisted.mapObjectStates = nestByMap(persisted.mapObjectStates);

          const placedByMap: Record<string, any[]> = {};
          for (const obj of persisted.placedObjects ?? []) {
            if (!placedByMap[obj.mapId]) placedByMap[obj.mapId] = [];
            placedByMap[obj.mapId].push(obj);
          }
          persisted.placedObjects = placedByMap;

          delete persisted.interactedEntities;
        }

        if (RESET_GAME_STORE_ON_VERSION_BUMP && persisted.version !== GAME_VERSION) {
          persisted.version = GAME_VERSION;
          persisted.inventory = DEV_TESTING_INVENTORY;
          persisted.equippedSlots = [ItemId.M4A4, ItemId.SHOTGUN, ItemId.PISTOL, ItemId.MOLOTOV, ItemId.GRENADE];
          persisted.equippedArmor = null;
          persisted.maxHealth = PLAYER_STATS.health;
          persisted.mapObjectDurabilities = {};
          persisted.mapObjectStates = {};
          persisted.placedObjects = {};
        }

        return persisted;
      },
      onRehydrateStorage: () => (state) => {
        if (!RESET_GAME_STORE_ON_VERSION_BUMP || !state) return;
        if (state.version !== GAME_VERSION) {
          gameStore.setState({
            version: GAME_VERSION,
            inventory: DEV_TESTING_INVENTORY,
            equippedSlots: [ItemId.M4A4, ItemId.SHOTGUN, ItemId.PISTOL, ItemId.MOLOTOV, ItemId.GRENADE],
            equippedArmor: null,
            maxHealth: PLAYER_STATS.health,
            mapObjectDurabilities: {},
            mapObjectStates: {},
            placedObjects: {},
          });
        }
      },
    }
  )
);
