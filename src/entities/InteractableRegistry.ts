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
import { MapObjectState } from '../state/gameStore';
import { ItemId } from './ItemRegistry';

/**
 * One independent loot roll on a container. Every entry is rolled separately, so a
 * container can yield all of its entries, some, or none.
 */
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
  WOODEN_SIGN = 'wooden_sign',
}

/** What happens to the sprite once an object reaches DESTROYED. */
export enum DestroyedBehavior {
  /** Sprite and collider are deleted — the tile becomes empty floor. */
  REMOVE = 'remove',
  /** Sprite stays as visible wreckage (e.g. a smashed barrel). */
  PERSIST = 'persist',
}

/** Which input the object responds to, and the flavour of that interaction. */
export enum InteractAction {
  /** Attack key — damages the object (breaking crates, prying doors). */
  ATTACK = 'attack',
  /** Use key — consumes a required key item to open. */
  CONSUME = 'consume',
  /** Attack key — opens a dialog instead of dealing damage (signs, NPCs). */
  DIALOG = 'dialog',
}

/**
 * Definition of one interactable type.
 *
 * `durability` is the object's full health; `minState` caps how far *player*
 * interaction can reduce it (explosions ignore the cap). `removesColliderOnDamage`
 * makes the object walkable once damaged — this is what turns an opened door or cut
 * gate into a passage. `narrowInteract` requires the player to face the object.
 * `requiresInventory` names an item the player must carry, and `requiresEquipped`
 * further demands it sit in the active slot. `tileHeight` lets an object render
 * taller than one tile while still occupying a single tile of collision.
 */
export interface InteractableDef {
  type: InteractableType;
  durability: number;
  minState: MapObjectState;
  destroyedBehavior: DestroyedBehavior;
  removesColliderOnDamage?: boolean;
  requiresInventory?: string;
  requiresEquipped?: boolean;
  requiresKey?: string;
  interactAction?: InteractAction;
  narrowInteract?: boolean;
  unableToInteractText?: string;
  lootTable?: LootEntry[];
  sprites: {
    [MapObjectState.INTACT]: string;
    [MapObjectState.DAMAGED]: string;
  };
  fallbackColor: { intact: number; damaged: number };
  tileHeight: number;
  interactSound: string;
  _migrationStatus?: string;
}

/**
 * One placed instance of an interactable, as authored in a map JSON's
 * `interactables` array. `x`/`y` are tile coordinates and `id` must be unique
 * within the map — it keys the object's damage state in the save. `destination`
 * turns an opened door into a map transition.
 */
export interface MapInteractable {
  id: string;
  type: InteractableType;
  x: number;
  y: number;
  requiresKey?: string;
  destination?: string;
  dialog?: { pages: string[]; image?: string };
}


export const INTERACTABLE_DEFS: Record<InteractableType, InteractableDef> = {
  [InteractableType.METAL_DOOR]: {
    type: InteractableType.METAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.CROWBAR,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    unableToInteractText: 'Requires crowbar',
    sprites: {
      [MapObjectState.INTACT]: 'metal-door-closed',
      [MapObjectState.DAMAGED]: 'metal-door-open',
    },
    fallbackColor: { intact: 0x6b6b6b, damaged: 0x4a4a4a },
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-metal-door-closed.md',
  },
  [InteractableType.INDUSTRIAL_DOOR]: {
    type: InteractableType.INDUSTRIAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresKey: ItemId.DOOR_KEY,
    interactAction: InteractAction.CONSUME,
    unableToInteractText: 'Needs a key',
    sprites: {
      [MapObjectState.INTACT]: 'industrial-door-closed',
      [MapObjectState.DAMAGED]: 'industrial-door-open',
    },
    fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-industrial-door-closed.md',
  },
  [InteractableType.WOODEN_DOOR]: {
    type: InteractableType.WOODEN_DOOR,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.REMOVE,
    interactAction: InteractAction.ATTACK,
    sprites: {
      [MapObjectState.INTACT]: 'wooden-door-closed',
      [MapObjectState.DAMAGED]: 'wooden-door-broken',
    },
    fallbackColor: { intact: 0xa0522d, damaged: 0x654321 },
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-wooden-door-closed.md',
  },
  [InteractableType.METAL_BOX]: {
    type: InteractableType.METAL_BOX,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    unableToInteractText: 'Requires crowbar',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 30 },
      { itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 4, maxQuantity: 12 },
      { itemId: ItemId.BANDAGE, chance: 0.6, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.PISTOL, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'metal-box-closed',
      [MapObjectState.DAMAGED]: 'metal-box-open',
    },
    fallbackColor: { intact: 0x556b2f, damaged: 0x3b4a23 },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-metal-box-closed.md',
  },
  [InteractableType.WOODEN_BARREL]: {
    type: InteractableType.WOODEN_BARREL,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.ATTACK,
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 5, maxQuantity: 10 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'wooden-barrel-closed',
      [MapObjectState.DAMAGED]: 'wooden-barrel-broken',
    },
    fallbackColor: { intact: 0x8b6914, damaged: 0x5c4a0e },
    tileHeight: 1,
    interactSound: '/sfx/interact/barrel-break.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-wooden-barrel-closed.md',
  },
  [InteractableType.METAL_BARREL]: {
    type: InteractableType.METAL_BARREL,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    unableToInteractText: 'Requires crowbar',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.6, minQuantity: 5, maxQuantity: 15 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_12G, chance: 0.3, minQuantity: 2, maxQuantity: 8 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'metal-barrel-closed',
      [MapObjectState.DAMAGED]: 'metal-barrel-open',
    },
    fallbackColor: { intact: 0x5a5a5a, damaged: 0x3d3d3d },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-metal-barrel-closed.md',
  },
  [InteractableType.WOODEN_CRATE]: {
    type: InteractableType.WOODEN_CRATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.ATTACK,
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'wooden-crate-closed',
      [MapObjectState.DAMAGED]: 'wooden-crate-broken',
    },
    fallbackColor: { intact: 0x9b7b3a, damaged: 0x6b5528 },
    tileHeight: 1,
    interactSound: '/sfx/interact/wood-break.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-wooden-crate-closed.md',
  },
  [InteractableType.METAL_CRATE]: {
    type: InteractableType.METAL_CRATE,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    unableToInteractText: 'Requires crowbar',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 25 },
      { itemId: ItemId.AMMO_12G, chance: 0.5, minQuantity: 4, maxQuantity: 10 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.SHOTGUN, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'metal-crate-closed',
      [MapObjectState.DAMAGED]: 'metal-crate-open',
    },
    fallbackColor: { intact: 0x4a5a4a, damaged: 0x333d33 },
    tileHeight: 1,
    interactSound: '/sfx/interact/chest-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-metal-crate-closed.md',
  },
  [InteractableType.FENCE_GATE]: {
    type: InteractableType.FENCE_GATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.WIRE_CUTTERS,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    unableToInteractText: 'Requires wire cutters',
    narrowInteract: true,
    sprites: {
      [MapObjectState.INTACT]: 'fence-gate-closed',
      [MapObjectState.DAMAGED]: 'fence-gate-cut',
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/interact/wire-cutters.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-fence-gate-closed.md',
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
  [InteractableType.WOODEN_SIGN]: {
    type: InteractableType.WOODEN_SIGN,
    durability: 9999,
    minState: MapObjectState.INTACT,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.DIALOG,
    narrowInteract: true,
    sprites: {
      [MapObjectState.INTACT]: 'wooden-sign',
      [MapObjectState.DAMAGED]: 'wooden-sign',
    },
    fallbackColor: { intact: 0x8b6914, damaged: 0x8b6914 },
    tileHeight: 1,
    interactSound: '/sfx/interact/door-open.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-wooden-sign.md',
  },
};

/**
 * Builds a fence-segment definition. Every segment behaves identically — cut with
 * wire cutters while facing it, then removed entirely — and differs only in which
 * sprite variant it draws, so `variant` is the tileset suffix (`tl`, `t`, `c`, …).
 */
function makeFenceDef(type: InteractableType, variant: string): InteractableDef {
  return {
    type,
    durability: 25,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.REMOVE,
    requiresInventory: ItemId.WIRE_CUTTERS,
    requiresEquipped: true,
    interactAction: InteractAction.ATTACK,
    narrowInteract: true,
    sprites: {
      [MapObjectState.INTACT]: `metal-fence-${variant}`,
      [MapObjectState.DAMAGED]: `metal-fence-${variant}-damaged`,
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/interact/wire-cutters.wav',
    _migrationStatus: 'z-images/full-size-inspo/128x128-metal-fence.md',
  };
}
