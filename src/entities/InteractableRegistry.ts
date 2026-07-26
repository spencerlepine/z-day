/**
 * InteractableRegistry — definitions for world interactable entities.
 *
 * Each interactable type has a fixed definition controlling its behavior:
 * breakable vs openable, loot tables, required items, and visual appearance.
 * Map instances reference these types by key and may override requiresKey.
 */
import { ItemId } from './ItemRegistry';

export interface LootEntry {
  itemId: string;
  chance: number;
  minQuantity: number;
  maxQuantity: number;
}

export enum InteractableType {
  METAL_DOOR = 'metal_door',
  INDUSTRIAL_DOOR = 'industrial_door',
  WOODEN_DOOR = 'wooden_door',
  METAL_BOX = 'metal_box',
  WOODEN_BARREL = 'wooden_barrel',
  METAL_BARREL = 'metal_barrel',
  WOODEN_CRATE = 'wooden_crate',
  METAL_CRATE = 'metal_crate',
  METAL_FENCE = 'metal_fence',
}

export interface InteractableDef {
  type: InteractableType;
  breakable: boolean;
  disappearsOnInteract: boolean;
  requiresInventory?: string;
  requiresKey?: string;
  interactAction: 'attack' | 'consume';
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
  [InteractableType.METAL_DOOR]: {
    type: InteractableType.METAL_DOOR,
    breakable: false,
    disappearsOnInteract: false,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'consume',
    closedSprite: '/sprites/interactables/metal-door-closed.png',
    openSprite: '/sprites/interactables/metal-door-open.png',
    closedColor: 0x6b6b6b,
    openColor: 0x4a4a4a,
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.INDUSTRIAL_DOOR]: {
    type: InteractableType.INDUSTRIAL_DOOR,
    breakable: false,
    disappearsOnInteract: false,
    requiresKey: ItemId.DOOR_KEY,
    interactAction: 'consume',
    closedSprite: '/sprites/interactables/industrial-door-closed.png',
    openSprite: '/sprites/interactables/industrial-door-open.png',
    closedColor: 0x4a4a4a,
    openColor: 0x333333,
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.WOODEN_DOOR]: {
    type: InteractableType.WOODEN_DOOR,
    breakable: true,
    disappearsOnInteract: true,
    interactAction: 'attack',
    closedSprite: '/sprites/interactables/wooden-door-closed.png',
    openSprite: '/sprites/interactables/wooden-door-broken.png',
    closedColor: 0xa0522d,
    openColor: 0x654321,
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.METAL_BOX]: {
    type: InteractableType.METAL_BOX,
    breakable: false,
    disappearsOnInteract: false,
    requiresInventory: ItemId.CROWBAR,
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
    interactSound: '/sfx/interact/chest-open.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.WOODEN_BARREL]: {
    type: InteractableType.WOODEN_BARREL,
    breakable: true,
    disappearsOnInteract: true,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 5, maxQuantity: 10 },
    ],
    closedSprite: '/sprites/interactables/wooden-barrel-closed.png',
    openSprite: '/sprites/interactables/wooden-barrel-broken.png',
    closedColor: 0x8b6914,
    openColor: 0x5c4a0e,
    tileHeight: 1,
    interactSound: '/sfx/interact/barrel-break.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.METAL_BARREL]: {
    type: InteractableType.METAL_BARREL,
    breakable: false,
    disappearsOnInteract: false,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.6, minQuantity: 5, maxQuantity: 15 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_12G, chance: 0.3, minQuantity: 2, maxQuantity: 8 },
    ],
    closedSprite: '/sprites/interactables/metal-barrel-closed.png',
    openSprite: '/sprites/interactables/metal-barrel-open.png',
    closedColor: 0x5a5a5a,
    openColor: 0x3d3d3d,
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.WOODEN_CRATE]: {
    type: InteractableType.WOODEN_CRATE,
    breakable: true,
    disappearsOnInteract: true,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
    ],
    closedSprite: '/sprites/interactables/wooden-crate-closed.png',
    openSprite: '/sprites/interactables/wooden-crate-broken.png',
    closedColor: 0x9b7b3a,
    openColor: 0x6b5528,
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.METAL_CRATE]: {
    type: InteractableType.METAL_CRATE,
    breakable: false,
    disappearsOnInteract: false,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 25 },
      { itemId: ItemId.AMMO_12G, chance: 0.5, minQuantity: 4, maxQuantity: 10 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.SHOTGUN, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
    ],
    closedSprite: '/sprites/interactables/metal-crate-closed.png',
    openSprite: '/sprites/interactables/metal-crate-open.png',
    closedColor: 0x4a5a4a,
    openColor: 0x333d33,
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav', // TODO-HUMAN: file does not exist yet
  },
  [InteractableType.METAL_FENCE]: {
    type: InteractableType.METAL_FENCE,
    breakable: false,
    disappearsOnInteract: true,
    requiresInventory: ItemId.WIRE_CUTTERS,
    interactAction: 'attack',
    closedSprite: '/sprites/interactables/metal-fence-closed.png',
    openSprite: '/sprites/interactables/metal-fence-cut.png',
    closedColor: 0x7a7a7a,
    openColor: 0x5a5a5a,
    tileHeight: 1,
    interactSound: '/sfx/interact/metal-cut.wav', // TODO-HUMAN: file does not exist yet
  },
};
