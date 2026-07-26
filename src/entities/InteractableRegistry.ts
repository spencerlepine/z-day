/**
 * InteractableRegistry — definitions for world interactable entities.
 *
 * Unified durability model:
 *  - All objects have durability. Player interaction or explosions reduce it.
 *  - INTACT (100%) → DAMAGED (50%) → DESTROYED (0%)
 *  - `minState` caps how far player interaction can reduce durability.
 *    e.g. barrels can only be damaged (not destroyed) by punching.
 *  - Explosives ignore `minState` and can fully destroy anything with durability.
 *  - Only objects whose state has changed from INTACT are stored in gameStore.
 */
import { ItemId } from './ItemRegistry';
import { MapObjectState } from '../state/gameStore';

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
  FENCE_GATE = 'fence_gate',
  METAL_FENCE_TL = 'metal_fence_tl',
  METAL_FENCE_T = 'metal_fence_t',
  METAL_FENCE_TR = 'metal_fence_tr',
  METAL_FENCE_L = 'metal_fence_l',
  METAL_FENCE_C = 'metal_fence_c',
  METAL_FENCE_R = 'metal_fence_r',
  METAL_FENCE_BL = 'metal_fence_bl',
  METAL_FENCE_B = 'metal_fence_b',
  METAL_FENCE_BR = 'metal_fence_br',
}

export enum DestroyedBehavior {
  REMOVE = 'remove',
  PERSIST = 'persist',
}

export interface InteractableDef {
  type: InteractableType;
  durability: number;
  minState: MapObjectState;
  destroyedBehavior: DestroyedBehavior;
  removesColliderOnDamage?: boolean;
  requiresInventory?: string;
  requiresKey?: string;
  interactAction?: 'attack' | 'consume';
  lootTable?: LootEntry[];
  sprites: {
    [MapObjectState.INTACT]: string;
    [MapObjectState.DAMAGED]: string;
  };
  fallbackColor: { intact: number; damaged: number };
  tileHeight: number;
  interactSound: string;
}

export interface MapInteractable {
  id: string;
  type: InteractableType;
  x: number;
  y: number;
  requiresKey?: string;
  destination?: string;
}


export const INTERACTABLE_DEFS: Record<InteractableType, InteractableDef> = {
  [InteractableType.METAL_DOOR]: {
    type: InteractableType.METAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'consume',
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/metal-door-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/metal-door-open.png',
    },
    fallbackColor: { intact: 0x6b6b6b, damaged: 0x4a4a4a },
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
  },
  [InteractableType.INDUSTRIAL_DOOR]: {
    type: InteractableType.INDUSTRIAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresKey: ItemId.DOOR_KEY,
    interactAction: 'consume',
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/industrial-door-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/industrial-door-open.png',
    },
    fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
  },
  [InteractableType.WOODEN_DOOR]: {
    type: InteractableType.WOODEN_DOOR,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.REMOVE,
    interactAction: 'attack',
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/wooden-door-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/wooden-door-broken.png',
    },
    fallbackColor: { intact: 0xa0522d, damaged: 0x654321 },
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav',
  },
  [InteractableType.METAL_BOX]: {
    type: InteractableType.METAL_BOX,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 30 },
      { itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 4, maxQuantity: 12 },
      { itemId: ItemId.BANDAGE, chance: 0.6, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.PISTOL, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/metal-box-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/metal-box-open.png',
    },
    fallbackColor: { intact: 0x556b2f, damaged: 0x3b4a23 },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
  },
  [InteractableType.WOODEN_BARREL]: {
    type: InteractableType.WOODEN_BARREL,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 5, maxQuantity: 10 },
    ],
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/wooden-barrel-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/wooden-barrel-broken.png',
    },
    fallbackColor: { intact: 0x8b6914, damaged: 0x5c4a0e },
    tileHeight: 1,
    interactSound: '/sfx/interact/barrel-break.wav',
  },
  [InteractableType.METAL_BARREL]: {
    type: InteractableType.METAL_BARREL,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.6, minQuantity: 5, maxQuantity: 15 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_12G, chance: 0.3, minQuantity: 2, maxQuantity: 8 },
    ],
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/metal-barrel-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/metal-barrel-open.png',
    },
    fallbackColor: { intact: 0x5a5a5a, damaged: 0x3d3d3d },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
  },
  [InteractableType.WOODEN_CRATE]: {
    type: InteractableType.WOODEN_CRATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
    ],
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/wooden-crate-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/wooden-crate-broken.png',
    },
    fallbackColor: { intact: 0x9b7b3a, damaged: 0x6b5528 },
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav',
  },
  [InteractableType.METAL_CRATE]: {
    type: InteractableType.METAL_CRATE,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: 'attack',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 25 },
      { itemId: ItemId.AMMO_12G, chance: 0.5, minQuantity: 4, maxQuantity: 10 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.SHOTGUN, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/metal-crate-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/metal-crate-open.png',
    },
    fallbackColor: { intact: 0x4a5a4a, damaged: 0x333d33 },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
  },
  [InteractableType.FENCE_GATE]: {
    type: InteractableType.FENCE_GATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.WIRE_CUTTERS,
    interactAction: 'attack',
    sprites: {
      [MapObjectState.INTACT]: '/sprites/interactables/fence-gate-closed.png',
      [MapObjectState.DAMAGED]: '/sprites/interactables/fence-gate-cut.png',
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/interact/metal-cut.wav',
  },
  [InteractableType.METAL_FENCE_TL]: makeFenceDef(InteractableType.METAL_FENCE_TL, 'tl'),
  [InteractableType.METAL_FENCE_T]: makeFenceDef(InteractableType.METAL_FENCE_T, 't'),
  [InteractableType.METAL_FENCE_TR]: makeFenceDef(InteractableType.METAL_FENCE_TR, 'tr'),
  [InteractableType.METAL_FENCE_L]: makeFenceDef(InteractableType.METAL_FENCE_L, 'l'),
  [InteractableType.METAL_FENCE_C]: makeFenceDef(InteractableType.METAL_FENCE_C, 'c'),
  [InteractableType.METAL_FENCE_R]: makeFenceDef(InteractableType.METAL_FENCE_R, 'r'),
  [InteractableType.METAL_FENCE_BL]: makeFenceDef(InteractableType.METAL_FENCE_BL, 'bl'),
  [InteractableType.METAL_FENCE_B]: makeFenceDef(InteractableType.METAL_FENCE_B, 'b'),
  [InteractableType.METAL_FENCE_BR]: makeFenceDef(InteractableType.METAL_FENCE_BR, 'br'),
};

function makeFenceDef(type: InteractableType, variant: string): InteractableDef {
  return {
    type,
    durability: 25,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.REMOVE,
    requiresInventory: ItemId.WIRE_CUTTERS,
    interactAction: 'attack',
    sprites: {
      [MapObjectState.INTACT]: `/sprites/interactables/metal-fence-${variant}.png`,
      [MapObjectState.DAMAGED]: `/sprites/interactables/metal-fence-${variant}-damaged.png`,
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/interact/metal-cut.wav',
  };
}
