/**
 * Item Registry — hard-coded item definitions and loot table types.
 *
 * Every item in the game is defined here with its properties (stackable, consumable, droppable).
 * Loot tables reference item IDs from this registry and are attached to enemy types.
 */

import { EnemyType } from './EnemyTypes';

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
  crowbar: {
    id: 'crowbar',
    name: 'Crowbar',
    sprite: '/sprites/items/crowbar.png',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'common', attackStat: 8 },
  },
  bandage: {
    id: 'bandage',
    name: 'Bandage',
    sprite: '/sprites/items/bandage.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    metadata: { healAmount: 15 },
  },
  bread: {
    id: 'bread',
    name: 'Bread',
    sprite: '/sprites/items/bread.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    metadata: { healAmount: 25 },
  },
  ammo: {
    id: 'ammo',
    name: 'Ammo',
    sprite: '/sprites/items/ammo.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 99,
  },
  barbwire: {
    id: 'barbwire',
    name: 'Barbwire',
    sprite: '/sprites/items/barbwire.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 20,
    metadata: { rarity: 'common' },
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    sprite: '/sprites/items/shotgun.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'rare', attackStat: 30, ammoType: 'ammo' },
  },
  pistol: {
    id: 'pistol',
    name: 'Pistol',
    sprite: '/sprites/items/pistol.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'common', attackStat: 12, ammoType: 'ammo' },
  },
  grenade: {
    id: 'grenade',
    name: 'Grenade',
    sprite: '/sprites/items/grenade.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'rare', attackStat: 50 },
  },
  molotov: {
    id: 'molotov',
    name: 'Molotov',
    sprite: '/sprites/items/molotov.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: { rarity: 'common', attackStat: 35 },
  },
  doorKey: {
    id: 'doorKey',
    name: 'Door Key',
    sprite: '/sprites/items/door-key.png',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { rarity: 'rare' },
  },
  fuelCan: {
    id: 'fuelCan',
    name: 'Fuel Can',
    sprite: '/sprites/items/fuel-can.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 10,
  },
  syringe: {
    id: 'syringe',
    name: 'Syringe',
    sprite: '/sprites/items/syringe.png',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 5,
    metadata: { healAmount: 50, rarity: 'rare' },
  },
  c4: {
    id: 'c4',
    name: 'C4',
    sprite: '/sprites/items/c4.png',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    metadata: { rarity: 'legendary', attackStat: 200 },
  },
};

// TODO: replace fallback colors with real sprite images
export const ITEM_COLORS: Record<string, string> = {
  crowbar: '#888888',
  bandage: '#eeeeee',
  bread: '#dda855',
  ammo: '#cccc33',
  barbwire: '#666666',
  shotgun: '#554433',
  pistol: '#333333',
  grenade: '#336633',
  molotov: '#ff6633',
  doorKey: '#ffdd00',
  fuelCan: '#cc3333',
  syringe: '#33cccc',
  c4: '#ff3333',
};

export const ENEMY_LOOT_TABLES: Record<EnemyType, LootEntry[]> = {
  [EnemyType.SHAMBLER]: [
    { itemId: 'bread', chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: 'ammo', chance: 0.2, minQuantity: 5, maxQuantity: 15 },
  ],
  [EnemyType.BLOATER]: [
    { itemId: 'bread', chance: 0.4, minQuantity: 1, maxQuantity: 3 },
    { itemId: 'ammo', chance: 0.4, minQuantity: 10, maxQuantity: 30 },
    { itemId: 'syringe', chance: 0.1, minQuantity: 1, maxQuantity: 1 },
  ],
  [EnemyType.REVENANT]: [
    { itemId: 'ammo', chance: 0.6, minQuantity: 20, maxQuantity: 50 },
    { itemId: 'syringe', chance: 0.3, minQuantity: 1, maxQuantity: 2 },
    { itemId: 'grenade', chance: 0.15, minQuantity: 1, maxQuantity: 2 },
    { itemId: 'shotgun', chance: 0.05, minQuantity: 1, maxQuantity: 1 },
  ],
};
