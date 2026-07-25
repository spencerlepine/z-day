/**
 * InteractableRegistry — definitions for world interactable entities.
 *
 * Each interactable type has a fixed definition controlling its behavior:
 * breakable vs openable, loot tables, required items, and visual appearance.
 * Map instances reference these types by key and may override requiresKey.
 */
import { ItemId, LootEntry } from './ItemRegistry';

export type InteractableType = 'door' | 'wooden_door' | 'metal_box' | 'barrel';

export interface InteractableDef {
  type: InteractableType;
  breakable: boolean;
  disappearsOnInteract: boolean;
  requiresEquipped?: string;
  requiresKey?: string;
  interactAction: 'attack' | 'back';
  lootTable?: LootEntry[];
  closedSprite: string;
  openSprite: string;
  closedColor: number;
  openColor: number;
  tileHeight: number; // 1 = 16x16, 2 = 16x32
  interactSound: string;
}

export interface MapInteractable {
  id: string;
  type: InteractableType;
  x: number;
  y: number;
  requiresKey?: string;
  destination?: string; // mapId this door leads to (door types only)
}

export const INTERACTABLE_DEFS: Record<InteractableType, InteractableDef> = {
  door: {
    type: 'door',
    breakable: false,
    disappearsOnInteract: false,
    interactAction: 'back',
    closedSprite: '/sprites/interactables/door-closed.png',
    openSprite: '/sprites/interactables/door-open.png',
    closedColor: 0x8b4513,
    openColor: 0x5c3310,
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
  },
  wooden_door: {
    type: 'wooden_door',
    breakable: true,
    disappearsOnInteract: true,
    interactAction: 'attack',
    closedSprite: '/sprites/interactables/wooden-door-closed.png',
    openSprite: '/sprites/interactables/wooden-door-broken.png',
    closedColor: 0xa0522d,
    openColor: 0x654321,
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav',
  },
  metal_box: {
    type: 'metal_box',
    breakable: false,
    disappearsOnInteract: false,
    requiresEquipped: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 30 },
      { itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 4, maxQuantity: 12 },
      { itemId: ItemId.BANDAGE, chance: 0.6, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.PISTOL, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
    ],
    closedSprite: '/sprites/interactables/metal-box-closed.png',
    openSprite: '/sprites/interactables/metal-box-open.png',
    closedColor: 0x556b2f,
    openColor: 0x3b4a23,
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
  },
  barrel: {
    type: 'barrel',
    breakable: true,
    disappearsOnInteract: true,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 5, maxQuantity: 10 },
    ],
    closedSprite: '/sprites/interactables/barrel-closed.png',
    openSprite: '/sprites/interactables/barrel-broken.png',
    closedColor: 0x8b6914,
    openColor: 0x5c4a0e,
    tileHeight: 1,
    interactSound: '/sfx/interact/barrel-break.wav',
  },
};
