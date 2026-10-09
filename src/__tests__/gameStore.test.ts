import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { EnemyType } from '../entities/actors/EnemyTypes';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { BuffType, playerBuffs } from '../entities/traits/Buffs';
import { ItemCategory } from '../entities/items/ItemCategory';
import { ITEM_REGISTRY, type ItemDef } from '../entities/items/ItemRegistry';
import { StorySceneId } from '../entities/world/StoryScenes';
import { StatMultiplier } from '../entities/traits/StatMultiplier';
import {
  BASE_INVENTORY_SLOTS,
  freshDefaultState,
  gameStore,
  normalizeSlots,
  setItemCutsceneHandler,
  WEAPON_SLOT_COUNT,
} from '../state/gameStore';
import { MAX_TAMED_DOGS } from '../entities/actors/DogTypes';
import { globalStore } from '../state/globalStore';

/**
 * The store's save-critical behaviour: the positional inventory grid (`null` holes), the new-game
 * reset, import slot reconciliation, and the tamed-dog cap. Runs on synthetic items so loot and
 * balance changes never reach it.
 */

const STACK = 'store_test_stack';
const SOLO = 'store_test_solo';

function register(id: string, over: Partial<ItemDef>) {
  (ITEM_REGISTRY as Record<string, ItemDef>)[id] = {
    id, name: id, description: '', category: ItemCategory.MISC, sprite: 'none',
    droppable: true, consumable: false, stackable: false, maxStack: 1, ...over,
  };
}
register(STACK, { stackable: true, maxStack: 3, consumable: true });
register(SOLO, {});

const state = () => gameStore.getState();
const slotCells = () => state().inventory.map((s) => (s ? `${s.itemId}x${s.quantity}` : null));

beforeEach(() => state().clearSave());

describe('inventory grid', () => {
  it('splits a stackable across stacks at maxStack', () => {
    expect(state().addToInventory(STACK, 7)).toBe(true);
    expect(slotCells()).toEqual([`${STACK}x3`, `${STACK}x3`, `${STACK}x1`]);
    expect(state().getItemCount(STACK)).toBe(7);
  });

  it('emptying a slot leaves a hole, so the stacks to its right keep their cell', () => {
    state().addToInventory(STACK, 6);
    state().addToInventory(SOLO);
    state().removeFromInventoryAt(0, 3);
    expect(slotCells()).toEqual([null, `${STACK}x3`, SOLO + 'x1']);
  });

  it('refills the first hole before appending', () => {
    state().addToInventory(STACK, 6);
    state().removeFromInventoryAt(0, 3);
    state().addToInventory(SOLO);
    expect(slotCells()).toEqual([`${SOLO}x1`, `${STACK}x3`]);
  });

  it('tolerates holes in every read path', () => {
    state().addToInventory(STACK, 6);
    state().removeFromInventoryAt(0, 3);
    expect(state().getItemCount(STACK)).toBe(3);
    expect(state().hasItem(STACK)).toBe(true);
    expect(state().hasItem(SOLO)).toBe(false);
    expect(() => state().sortInventory()).not.toThrow();
    expect(state().removeFromInventory(STACK, 1)).toBe(true);
    expect(() => state().dropAllDroppable()).not.toThrow();
  });

  it('refuses a pickup once the grid is at capacity, and reports it', () => {
    for (let i = 0; i < BASE_INVENTORY_SLOTS; i++) expect(state().addToInventory(SOLO)).toBe(true);
    expect(state().addToInventory(SOLO)).toBe(false);
    expect(state().inventory).toHaveLength(BASE_INVENTORY_SLOTS);
  });

  it('plays an item\'s find cutscene only once it is actually in the grid', () => {
    register('store_test_scene', { metadata: { _cutscene: StorySceneId.FOUND_COMPASS } });
    const played = vi.fn();
    setItemCutsceneHandler(played);
    for (let i = 0; i < BASE_INVENTORY_SLOTS; i++) state().addToInventory(SOLO);
    expect(state().addToInventory('store_test_scene')).toBe(false);
    expect(played).not.toHaveBeenCalled();
    state().removeFromInventoryAt(0);
    expect(state().addToInventory('store_test_scene')).toBe(true);
    expect(played).toHaveBeenCalledTimes(1);
  });

  it('refuses an unknown item id', () => {
    expect(state().addToInventory('store_test_missing')).toBe(false);
    expect(state().inventory).toEqual([]);
  });

  it('removeFromInventoryAt refuses a hole or an out-of-range index and changes nothing', () => {
    state().addToInventory(SOLO);
    state().removeFromInventoryAt(0);
    expect(state().removeFromInventoryAt(0)).toBe(false);
    expect(state().removeFromInventoryAt(-1)).toBe(false);
    expect(state().removeFromInventoryAt(99)).toBe(false);
    expect(slotCells()).toEqual([null]);
  });

  it('consumeItem spends from the named stack, and falls back to the first when the index is stale', () => {
    state().addToInventory(STACK, 6);
    expect(state().consumeItem(STACK, 1)).toBe(true);
    expect(slotCells()).toEqual([`${STACK}x3`, `${STACK}x2`]);

    state().addToInventory(SOLO);
    expect(state().consumeItem(STACK, 2)).toBe(true); // slot 2 holds SOLO: must not be drained
    expect(slotCells()).toEqual([`${STACK}x2`, `${STACK}x2`, `${SOLO}x1`]);
  });

  it('consumeItem fails for an item that is not held', () => {
    expect(state().consumeItem(STACK)).toBe(false);
  });

  it('dropAllDroppable keeps undroppable items in their cell', () => {
    register('store_test_keep', { droppable: false });
    state().addToInventory(SOLO);
    state().addToInventory('store_test_keep');
    state().dropAllDroppable();
    expect(slotCells()).toEqual([null, 'store_test_keepx1']);
  });
});

describe('new game (clearSave)', () => {
  it('restores every persisted field to its default', () => {
    state().addToInventory(SOLO);
    state().modifyHealth(-40);
    state().modifyHunger(-40);
    state().markLocationVisited('001_overworld');
    state().recordEnemyKill(EnemyType.SHAMBLER);
    state().clearSave();
    // The start map and position are random per new game (see freshNewGameState).
    const { currentMap: _m, playerPosition: _p, ...persisted } = pickPersisted();
    const { currentMap: _dm, playerPosition: _dp, ...defaults } = freshDefaultState();
    expect(JSON.parse(JSON.stringify(persisted))).toEqual(JSON.parse(JSON.stringify(defaults)));
  });

  it('clears the runtime buff set, which outlives any save', () => {
    playerBuffs.apply({ type: BuffType.STRENGTH, durationSeconds: 30 });
    expect(playerBuffs.active).toHaveLength(1);
    state().clearSave();
    expect(playerBuffs.active).toHaveLength(0);
  });

  it('hands out fresh copies, never the shared default instances', () => {
    const a = freshDefaultState();
    const b = freshDefaultState();
    expect(a.playerPosition).not.toBe(b.playerPosition);
    expect(a.equippedSlots).not.toBe(b.equippedSlots);
    expect(a.visitedLocations).not.toBe(b.visitedLocations);
  });
});

describe('replaceSave', () => {
  it('reconciles the weapon slots to WEAPON_SLOT_COUNT and clamps the active index', () => {
    const snap = { ...freshDefaultState(), equippedSlots: ['a'], activeSlotIndex: 99 };
    state().replaceSave(snap);
    expect(state().equippedSlots).toHaveLength(WEAPON_SLOT_COUNT);
    expect(state().equippedSlots[0]).toBe('a');
    expect(state().activeSlotIndex).toBe(WEAPON_SLOT_COUNT - 1);
  });

  it('normalizeSlots truncates a longer save and repairs a non-finite index', () => {
    const long = Array.from({ length: WEAPON_SLOT_COUNT + 3 }, (_, i) => `i${i}`);
    expect(normalizeSlots(long, NaN)).toEqual({ equippedSlots: long.slice(0, WEAPON_SLOT_COUNT), activeSlotIndex: 0 });
    expect(normalizeSlots(undefined, -4)).toEqual({ equippedSlots: Array(WEAPON_SLOT_COUNT).fill(null), activeSlotIndex: 0 });
  });

  it("replaces the runtime buff set with the snapshot's, dropping the previous save's", () => {
    playerBuffs.apply({ type: BuffType.STRENGTH, durationSeconds: 30 });
    state().replaceSave({ ...freshDefaultState(), activeBuffs: [{ type: BuffType.POISON_RESIST, elapsed: 0, duration: 20 }] });
    expect(playerBuffs.active.map((b) => b.type)).toEqual([BuffType.POISON_RESIST]);
  });
});

describe('buffs resolve on read', () => {
  it('a speed buff scales getPlayerSpeed without mutating PLAYER_STATS', () => {
    const base = PLAYER_STATS.speed;
    const unbuffed = state().getPlayerSpeed();
    playerBuffs.apply({ type: BuffType.ELECTRICITY, durationSeconds: 30 });
    expect(playerBuffs.multiplier(StatMultiplier.SPEED)).toBeGreaterThan(1);
    expect(state().getPlayerSpeed()).toBeGreaterThan(unbuffed);
    expect(PLAYER_STATS.speed).toBe(base);

    playerBuffs.clear();
    expect(state().getPlayerSpeed()).toBe(unbuffed);
  });
});

describe('settings', () => {
  it('persist through the store, and volume is clamped to [0, 1]', () => {
    expect(freshDefaultState().musicEnabled).toBe(true);
    state().setMusicEnabled(false);
    expect(state().musicEnabled).toBe(false);
    state().setMasterVolume(5);
    expect(state().masterVolume).toBe(1);
    state().setMasterVolume(-1);
    expect(state().masterVolume).toBe(0);
  });
});

describe('tamed dog cap', () => {
  const dog = (id: string) => ({ id }) as never;

  it('refuses a tame past MAX_TAMED_DOGS and leaves the save unchanged', () => {
    for (let i = 0; i < MAX_TAMED_DOGS; i++) expect(state().tameDog(dog(`d${i}`))).toBe(true);
    expect(state().tameDog(dog('extra'))).toBe(false);
    expect(state().getTamedDogs()).toHaveLength(MAX_TAMED_DOGS);
  });

  it('frees a place when a dog is removed', () => {
    for (let i = 0; i < MAX_TAMED_DOGS; i++) state().tameDog(dog(`d${i}`));
    state().removeDog('d0');
    expect(state().tameDog(dog('next'))).toBe(true);
  });
});

describe('progression items are ordinary inventory items', () => {
  it('a non-droppable item pickup lands in the inventory', () => {
    register('store_test_collectible', { droppable: false });
    expect(state().addToInventory('store_test_collectible')).toBe(true);
    expect(state().hasItem('store_test_collectible')).toBe(true);
  });
});

describe('the off-hand slot', () => {
  it('equips only an _offhand item', () => {
    register('store_test_offhand', { metadata: { _offhand: true } });
    state().equipOffhand(SOLO);
    expect(state().equippedOffhand).toBeNull();
    state().equipOffhand('store_test_offhand');
    expect(state().equippedOffhand).toBe('store_test_offhand');
    state().unequipOffhand();
    expect(state().equippedOffhand).toBeNull();
  });

  it('is never auto-equipped on pickup', () => {
    register('store_test_offhand_auto', { consumable: true, metadata: { _offhand: true } });
    state().addToInventory('store_test_offhand_auto');
    expect(state().autoEquipToSlot('store_test_offhand_auto')).toBe(false);
    expect(state().equippedOffhand).toBeNull();
    expect(state().equippedSlots).not.toContain('store_test_offhand_auto');
  });
});

describe('monsterdex is an idempotent write', () => {
  it('recordEnemyKill stores a type once', () => {
    state().recordEnemyKill(EnemyType.SHAMBLER);
    const first = state().discoveredEnemies;
    state().recordEnemyKill(EnemyType.SHAMBLER);
    expect(state().discoveredEnemies).toBe(first);
  });
});

describe('new game also resets the shared world shard', () => {
  it('clears chests and boss records held in globalStore', () => {
    globalStore.getState().recordBossDefeated('store_test_boss');
    state().clearSave();
    expect(globalStore.getState().isBossDefeated('store_test_boss')).toBe(false);
  });
});

/** The persisted keys only, so action functions don't take part in the comparison. */
function pickPersisted() {
  const live = state() as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.keys(freshDefaultState()).map((k) => [k, live[k]]));
}
