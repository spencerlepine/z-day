// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { TILE_SIZE } from '../../constants';
import { ItemCategoryContract, PickupSource } from '../../contract/Categories';
import { Button, Dpad } from '../../contract/ControllerFrame';
import {
  advanceWorldTick,
  beginFrame,
  ContractEventType,
  drainEvents,
  emit,
  getFrameIndex,
  getWorldTick,
} from '../../contract/Events';
import { player } from '../../entities/actors/Player';
import { CHEST_SLOTS } from '../../entities/world/InteractableRegistry';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { PlayerDeathWatch } from '../../systems/actors/PlayerDeathWatch';
import { tickPlayerVitals } from '../../systems/actors/PlayerVitals';
import { consumeInventoryItem } from '../../systems/gameplay/ItemConsumption';
import { ItemSystem } from '../../systems/gameplay/ItemSystem';
import { enterRoom } from '../../systems/world/RoomEntry';
import {
  addEnemy,
  drained,
  DUMMY_BOSS,
  DUMMY_ENEMY,
  DUMMY_FOOD,
  DUMMY_TRINKET,
  enemySystem,
  eventsOf,
  frame,
  freshGame,
  freshInput,
  placePlayerAt,
  registerDummyEnemies,
  registerDummyItems,
  ROOM_CHUNK,
  roomMapSystem,
  stubSound,
} from './fixtures';

registerDummyEnemies();
registerDummyItems();
beforeEach(() => freshGame());

describe('the event queue', () => {
  it('drains everything queued, then is empty', () => {
    emit(ContractEventType.CHEST_OPENED, { chest_id: 'a' });
    emit(ContractEventType.CHEST_OPENED, { chest_id: 'b' });
    const first = drainEvents();
    expect(first.map((e) => (e.data as { chest_id: string }).chest_id)).toEqual(['a', 'b']);
    expect(drainEvents()).toEqual([]);
  });

  it('stamps each event with the world tick and the loop frame', () => {
    beginFrame();
    advanceWorldTick();
    emit(ContractEventType.SLEEP_STARTED, { bed_id: 'bed' });
    const [event] = drainEvents();
    expect(event.tick).toBe(getWorldTick());
    expect(event.frame).toBe(getFrameIndex());
  });

  it('advances the frame on every iteration but the tick only on simulated ones', () => {
    const tick = getWorldTick();
    const frameIndex = getFrameIndex();
    // Three paused/menu iterations: the loop begins a frame and never reaches the simulation.
    for (let i = 0; i < 3; i++) beginFrame();
    expect(getWorldTick()).toBe(tick);
    expect(getFrameIndex()).toBe(frameIndex + 3);
    beginFrame();
    advanceWorldTick();
    expect(getWorldTick()).toBe(tick + 1);
    expect(getFrameIndex()).toBe(frameIndex + 4);
  });
});

describe('enemy_killed', () => {
  it('fires once when the dummy enemy dies, not on the hit that leaves it standing', () => {
    const system = enemySystem();
    const enemy = addEnemy(system, DUMMY_ENEMY, 4, 4);
    system.damageEnemy(0, 1, { source: 'test_weapon' });
    expect(drained(ContractEventType.ENEMY_KILLED)).toHaveLength(0);
    system.damageEnemy(0, enemy.health + 100, { source: 'test_weapon' });
    const kills = drained(ContractEventType.ENEMY_KILLED);
    expect(kills).toHaveLength(1);
    expect(kills[0].data).toEqual({ enemy_type: DUMMY_ENEMY, is_boss: false, source: 'test_weapon' });
    expect(system.getEnemies()).toHaveLength(0);
  });

  it('fires once for a boss, flagged as one', () => {
    const system = enemySystem();
    addEnemy(system, DUMMY_BOSS, 4, 4, 'contract_boss');
    system.damageEnemy(0, 1e9);
    const kills = drained(ContractEventType.ENEMY_KILLED);
    expect(kills).toHaveLength(1);
    expect(kills[0].data).toEqual({ enemy_type: DUMMY_BOSS, is_boss: true, source: 'unknown' });
  });
});

describe('damage_taken', () => {
  it('fires once per hit from an enemy, with its source', () => {
    const system = enemySystem();
    const before = gameStore.getState().health;
    system.damagePlayer(10, 0, 0, { source: DUMMY_ENEMY });
    const hits = drained(ContractEventType.DAMAGE_TAKEN);
    expect(hits).toHaveLength(1);
    expect(hits[0].data).toEqual({ amount: before - gameStore.getState().health, source: DUMMY_ENEMY, damage_type: 'physical' });
  });

  it('fires once per starvation tick, and only when health actually drops', () => {
    const system = enemySystem();
    gameStore.getState().modifyHunger(-1e9);
    let drops = 0;
    for (let i = 0; i < 60 * 10; i++) {
      const before = gameStore.getState().health;
      tickPlayerVitals(1 / 60, false, 0, system);
      if (gameStore.getState().health < before) drops++;
    }
    const hits = drained(ContractEventType.DAMAGE_TAKEN);
    expect(drops).toBeGreaterThan(0);
    expect(hits).toHaveLength(drops);
    for (const hit of hits) expect(hit.data.source).toBe('starving');
  });
});

describe('player_died', () => {
  it('fires once however many frames see the player dead', () => {
    const watch = new PlayerDeathWatch();
    expect(watch.check(50, 'x')).toBe(false);
    const firsts = [watch.check(0, DUMMY_ENEMY), watch.check(0, DUMMY_ENEMY), watch.check(-5, 'other')];
    expect(firsts).toEqual([true, false, false]);
    const deaths = drained(ContractEventType.PLAYER_DIED);
    expect(deaths).toHaveLength(1);
    expect(deaths[0].data).toEqual({ cause: DUMMY_ENEMY });
    expect(watch.isDead).toBe(true);
  });

  it('reports the last damage source as the cause', () => {
    const system = enemySystem();
    const watch = new PlayerDeathWatch();
    system.damagePlayer(gameStore.getState().health + 50, 0, 0, { source: DUMMY_ENEMY });
    watch.check(gameStore.getState().health, system.lastPlayerDamageSource);
    expect(drained(ContractEventType.PLAYER_DIED)[0].data.cause).toBe(DUMMY_ENEMY);
  });
});

describe('room_entered', () => {
  it('reports first_visit true on the first entry and false after', () => {
    enterRoom('contract_room_a');
    enterRoom('contract_room_a');
    enterRoom('contract_room_b');
    expect(drained(ContractEventType.ROOM_ENTERED).map((e) => e.data)).toEqual([
      { room_id: 'contract_room_a', first_visit: true },
      { room_id: 'contract_room_a', first_visit: false },
      { room_id: 'contract_room_b', first_visit: true },
    ]);
  });
});

/** An ItemSystem in the fixture room, the player standing on (4, 4), driven by `input` frames. */
function itemHarness() {
  const map = roomMapSystem();
  const world = new CollisionWorld(map);
  world.setActiveChunk(ROOM_CHUNK);
  const input = freshInput();
  const items = new ItemSystem(new Container(), map, world, input, stubSound());
  gameStore.getState().setCurrentMap(ROOM_CHUNK.id);
  placePlayerAt(4, 4);
  /** One frame holding the use button, then one releasing it. */
  const pressUse = () => {
    input.setFrame(frame(Dpad.NONE, Button.X));
    items.update(1 / 60);
    input.setFrame(frame());
    items.update(1 / 60);
  };
  return { items, pressUse };
}

describe('item_picked_up / item_dropped', () => {
  it('fires once for a ground pickup made through the use button', () => {
    const { items, pressUse } = itemHarness();
    items.spawnDrop(DUMMY_TRINKET, 2, player.centerX, player.centerY);
    pressUse();
    const pickups = drained(ContractEventType.ITEM_PICKED_UP);
    expect(pickups).toHaveLength(1);
    expect(pickups[0].data).toEqual({
      item_id: DUMMY_TRINKET, count: 2, item_category: ItemCategoryContract.OTHER, source: PickupSource.GROUND, first_collection: true,
    });
    expect(gameStore.getState().getItemCount(DUMMY_TRINKET)).toBe(2);
  });

  it('reports a drop, and a re-pick of it as no first collection — even after leaving the room', () => {
    const { items, pressUse } = itemHarness();
    items.spawnDropBatch([{ itemId: DUMMY_FOOD, quantity: 3 }], player.centerX, player.centerY);
    expect(drained(ContractEventType.ITEM_DROPPED).map((e) => e.data)).toEqual([{ item_id: DUMMY_FOOD, count: 3 }]);
    // Out of the room and back: the drop is restored from the save without its marker in the record.
    items.clearAll();
    items.spawnForChunk(ROOM_CHUNK.id);
    pressUse();
    const pickups = drained(ContractEventType.ITEM_PICKED_UP);
    expect(pickups).toHaveLength(1);
    expect(pickups[0].data.first_collection).toBe(false);
    expect(pickups[0].data.item_category).toBe(ItemCategoryContract.FOOD);
  });

  it('fires once for a chest take, and a deposit taken back is no first collection', () => {
    const state = gameStore.getState();
    globalStore.getState().initChestContents(ROOM_CHUNK.id, 'chest_1', [{ itemId: DUMMY_TRINKET, quantity: 3 }]);
    expect(state.takeFromChest(ROOM_CHUNK.id, 'chest_1', 0, 3)).toBe(3);
    const first = drained(ContractEventType.ITEM_PICKED_UP);
    expect(first.map((e) => e.data)).toEqual([{
      item_id: DUMMY_TRINKET, count: 3, item_category: ItemCategoryContract.OTHER, source: PickupSource.CHEST, first_collection: true,
    }]);

    const invIndex = gameStore.getState().inventory.findIndex((s) => s?.itemId === DUMMY_TRINKET);
    expect(gameStore.getState().depositToChest(ROOM_CHUNK.id, 'chest_1', CHEST_SLOTS, invIndex, 2)).toBe(2);
    const slot = globalStore.getState().chestContents[ROOM_CHUNK.id].chest_1.findIndex((s) => s?.itemId === DUMMY_TRINKET);
    gameStore.getState().takeFromChest(ROOM_CHUNK.id, 'chest_1', slot, 2);
    const again = drained(ContractEventType.ITEM_PICKED_UP);
    expect(again).toHaveLength(1);
    expect(again[0].data).toMatchObject({ count: 2, first_collection: false });
  });
});

describe('item_used / item_equipped', () => {
  it('fires item_used once per consume', () => {
    gameStore.getState().addToInventory(DUMMY_FOOD, 2);
    drainEvents();
    expect(consumeInventoryItem(DUMMY_FOOD, stubSound())).toBe(true);
    const used = drained(ContractEventType.ITEM_USED);
    expect(used.map((e) => e.data)).toEqual([{ item_id: DUMMY_FOOD, item_category: ItemCategoryContract.FOOD }]);
  });

  it('fires nothing for a consume that fails', () => {
    expect(consumeInventoryItem(DUMMY_FOOD, stubSound())).toBe(false);
    expect(drained(ContractEventType.ITEM_USED)).toHaveLength(0);
  });

  it('fires item_equipped once per slot change, and again on the unequip', () => {
    gameStore.getState().addToInventory(DUMMY_TRINKET, 1);
    drainEvents();
    const state = gameStore.getState();
    const displaced = state.equippedSlots[state.activeSlotIndex];
    state.equipToSlot(DUMMY_TRINKET);
    const events = eventsOf(drainEvents(), ContractEventType.ITEM_EQUIPPED).map((e) => e.data);
    const slot = state.activeSlotIndex;
    // Whatever the active slot held before is reported as unequipped first.
    expect(events).toEqual([
      ...(displaced ? [{ item_id: displaced, slot: 'weapon', slot_index: slot, equipped: false }] : []),
      { item_id: DUMMY_TRINKET, slot: 'weapon', slot_index: slot, equipped: true },
    ]);
    gameStore.getState().unequipSlot(slot);
    expect(drained(ContractEventType.ITEM_EQUIPPED).map((e) => e.data)).toEqual([
      { item_id: DUMMY_TRINKET, slot: 'weapon', slot_index: slot, equipped: false },
    ]);
  });
});

describe('the world tile size the fixtures assume', () => {
  it('is the game tile size', () => {
    expect(ROOM_CHUNK.tileSize).toBe(TILE_SIZE);
  });
});
