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
  AMMO = 'ammo',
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
  [ItemId.AMMO]: {
    id: ItemId.AMMO,
    name: 'Ammo',
    sprite: '/sprites/items/ammo.png',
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
    metadata: { rarity: 'rare', attackStat: 30, ammoType: ItemId.AMMO, weaponType: 'ranged', ammoCost: 2, attackCooldown: 0.8, maxRange: 4, impactRadius: 0.5, fireSound: '/sfx/battle/gunshot-shotgun.wav' },
  },
  [ItemId.PISTOL]: {
    id: ItemId.PISTOL,
    name: 'Pistol',
    sprite: '/sprites/items/pistol.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'common', attackStat: 12, ammoType: ItemId.AMMO, weaponType: 'ranged', ammoCost: 1, attackCooldown: 0.4, maxRange: Infinity, impactRadius: 0.2, fireSound: '/sfx/battle/gunshot-pistol.wav' },
  },
  [ItemId.GRENADE]: {
    id: ItemId.GRENADE,
    name: 'Grenade',
    sprite: '/sprites/items/grenade.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'rare', attackStat: 50, weaponType: 'throwable' },
  },
  [ItemId.MOLOTOV]: {
    id: ItemId.MOLOTOV,
    name: 'Molotov',
    sprite: '/sprites/items/molotov.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'common', attackStat: 35, weaponType: 'throwable' },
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
    metadata: { rarity: 'legendary', attackStat: 200, weaponType: 'throwable' },
  },
};


export const ENEMY_LOOT_TABLES: Record<EnemyType, LootEntry[]> = {
  [EnemyType.SHAMBLER]: [
    { itemId: ItemId.BREAD, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.AMMO, chance: 0.2, minQuantity: 5, maxQuantity: 15 },
  ],
  [EnemyType.BLOATER]: [
    { itemId: ItemId.BREAD, chance: 0.4, minQuantity: 1, maxQuantity: 3 },
    { itemId: ItemId.AMMO, chance: 0.4, minQuantity: 10, maxQuantity: 30 },
    { itemId: ItemId.SYRINGE, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
  ],
  [EnemyType.REVENANT]: [
    { itemId: ItemId.AMMO, chance: 0.6, minQuantity: 20, maxQuantity: 50 },
    { itemId: ItemId.SYRINGE, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.GRENADE, chance: 0.15, minQuantity: 1, maxQuantity: 2 },
    { itemId: ItemId.SHOTGUN, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
  ],
};
