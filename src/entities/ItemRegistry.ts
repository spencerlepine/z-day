/**
 * Item Registry — hard-coded item definitions and loot table types.
 *
 * Every item in the game is defined here with its properties (stackable, consumable, droppable).
 * Loot tables reference item IDs from this registry and are attached to enemy types.
 * Use ItemId enum for all references to avoid magic strings.
 */

import { EnemyType } from './EnemyTypes';

export enum ItemId {
  CROWBAR = 'crowbar',
  BANDAGE = 'bandage',
  BREAD = 'bread',
  AMMO_9MM = 'ammo9mm',
  AMMO_12G = 'ammo12g',
  BARBWIRE = 'barbwire',
  SHOTGUN = 'shotgun',
  PISTOL = 'pistol',
  GRENADE = 'grenade',
  MOLOTOV = 'molotov',
  DOOR_KEY = 'doorKey',
  FUEL_CAN = 'fuelCan',
  SYRINGE = 'syringe',
  C4 = 'c4',
}

export interface ItemDef {
  id: string;
  name: string;
  sprite: string;
  droppable: boolean;
  consumable: boolean;
  stackable: boolean;
  maxStack: number;
  metadata?: {
    rarity?: 'common' | 'rare' | 'legendary';
    attackStat?: number;
    healAmount?: number;
    ammoType?: string;
    fuelCost?: number;
    [key: string]: any;
  };
}

export interface LootEntry {
  itemId: string;
  chance: number;
  minQuantity: number;
  maxQuantity: number;
}

export const ITEM_REGISTRY: Record<string, ItemDef> = {
  [ItemId.CROWBAR]: {
    id: ItemId.CROWBAR,
    name: 'Crowbar',
    sprite: '/sprites/items/crowbar.png',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'common', attackStat: 8, weaponType: 'melee' },
  },
  [ItemId.BANDAGE]: {
    id: ItemId.BANDAGE,
    name: 'Bandage',
    sprite: '/sprites/items/bandage.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    metadata: { healAmount: 15 },
  },
  [ItemId.BREAD]: {
    id: ItemId.BREAD,
    name: 'Bread',
    sprite: '/sprites/items/bread.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    metadata: { healAmount: 25 },
  },
  [ItemId.AMMO_9MM]: {
    id: ItemId.AMMO_9MM,
    name: '9mm Ammo',
    sprite: '/sprites/items/ammo-9mm.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 99,
  },
  [ItemId.AMMO_12G]: {
    id: ItemId.AMMO_12G,
    name: '12 Gauge Shells',
    sprite: '/sprites/items/ammo-12g.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 99,
  },
  [ItemId.BARBWIRE]: {
    id: ItemId.BARBWIRE,
    name: 'Barbwire',
    sprite: '/sprites/items/barbwire.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 20,
    metadata: { rarity: 'common', placeable: true },
  },
  [ItemId.SHOTGUN]: {
    id: ItemId.SHOTGUN,
    name: 'Shotgun',
    sprite: '/sprites/items/shotgun.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'rare', attackStat: 30, ammoType: ItemId.AMMO_12G, weaponType: 'ranged', ammoCost: 2, attackCooldown: 0.8, maxRange: 4, detectionRange: 5, impactRadius: 0.5, fireSound: '/sfx/battle/gunshot-shotgun.wav' },
  },
  [ItemId.PISTOL]: {
    id: ItemId.PISTOL,
    name: 'Pistol',
    sprite: '/sprites/items/pistol.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'common', attackStat: 12, ammoType: ItemId.AMMO_9MM, weaponType: 'ranged', ammoCost: 1, attackCooldown: 0.4, maxRange: Infinity, detectionRange: 8, impactRadius: 0.2, fireSound: '/sfx/battle/gunshot-pistol.wav' },
  },
  [ItemId.GRENADE]: {
    id: ItemId.GRENADE,
    name: 'Grenade',
    sprite: '/sprites/items/grenade.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'rare', attackStat: 50, weaponType: 'throwable', throwType: 'grenade', attackCooldown: 1.0, blastRadius: 2.0, fuseTimer: 1.5, throwRange: 5, throwSpeed: 6 },
  },
  [ItemId.MOLOTOV]: {
    id: ItemId.MOLOTOV,
    name: 'Molotov',
    sprite: '/sprites/items/molotov.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'common', attackStat: 15, weaponType: 'throwable', throwType: 'molotov', attackCooldown: 1.0, burnRadius: 1.5, burnDuration: 2.0, burnTickRate: 0.3, throwRange: 5, throwSpeed: 6 },
  },
  [ItemId.DOOR_KEY]: {
    id: ItemId.DOOR_KEY,
    name: 'Door Key',
    sprite: '/sprites/items/door-key.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'rare' },
  },
  [ItemId.FUEL_CAN]: {
    id: ItemId.FUEL_CAN,
    name: 'Fuel Can',
    sprite: '/sprites/items/fuel-can.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 10,
  },
  [ItemId.SYRINGE]: {
    id: ItemId.SYRINGE,
    name: 'Syringe',
    sprite: '/sprites/items/syringe.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 5,
    metadata: { healAmount: 50, rarity: 'rare' },
  },
  [ItemId.C4]: {
    id: ItemId.C4,
    name: 'C4',
    sprite: '/sprites/items/c4.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    metadata: { rarity: 'legendary', attackStat: 200, weaponType: 'throwable', throwType: 'c4', attackCooldown: 1.0, blastRadius: 2.5, armDelay: 1.0, throwRange: 0, throwSpeed: 0 },
  },
};


export const ENEMY_LOOT_TABLES: Record<EnemyType, LootEntry[]> = {
  [EnemyType.SHAMBLER]: [
    { itemId: ItemId.BREAD, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.AMMO_9MM, chance: 0.2, minQuantity: 5, maxQuantity: 15 },
  ],
  [EnemyType.BLOATER]: [
    { itemId: ItemId.BREAD, chance: 0.4, minQuantity: 1, maxQuantity: 3 },
    { itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 10, maxQuantity: 30 },
    { itemId: ItemId.AMMO_12G, chance: 0.2, minQuantity: 4, maxQuantity: 10 },
    { itemId: ItemId.SYRINGE, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
  ],
  [EnemyType.REVENANT]: [
    { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 20, maxQuantity: 50 },
    { itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 10, maxQuantity: 20 },
    { itemId: ItemId.SYRINGE, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.GRENADE, chance: 0.15, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.SHOTGUN, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
  ],
};
