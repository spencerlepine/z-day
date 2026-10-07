import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { CollisionWorld } from '../components/CollisionWorld';
import { ContractEventType } from '../contract/Events';
import { DogSystem } from '../systems/actors/DogSystem';
import { Input } from '../components/Input';
import { player } from '../entities/actors/Player';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { BuffType } from '../entities/traits/Buffs';
import { DamageType } from '../entities/traits/DamageType';
import { gameStore } from '../state/gameStore';
import { globalStore } from '../state/globalStore';
import type { ItemSystem } from '../systems/gameplay/ItemSystem';
import { playerBuffs } from '../entities/traits/Buffs';
import { seedSimRandom } from '../Rng';
import {
  addEnemy,
  drained,
  DUMMY_BOSS,
  DUMMY_ENEMY,
  enemySystem,
  freshGame,
  placePlayerAt,
  registerDummyEnemies,
  ROOM_CHUNK,
  roomMapSystem,
  stubAnimation,
  stubSound,
} from './contract/fixtures';

/**
 * The damage choke points (see AGENTS.md): every source of harm goes through `damageEnemy`,
 * `damagePlayer` or `damageDog`, so resistance, kill bookkeeping, loot and the contract events
 * live in one place each. The contract suite pins the events; this pins the rules around them.
 */

registerDummyEnemies();
beforeEach(() => {
  freshGame();
  playerBuffs.clear();
});

describe('EnemySystem.damageEnemy', () => {
  it('a non-lethal hit lowers health and reports no kill', () => {
    const system = enemySystem();
    const enemy = addEnemy(system, DUMMY_ENEMY, 3, 3);
    const hp = enemy.health;
    const { killed } = system.damageEnemy(0, 1);
    expect(killed).toBe(false);
    expect(enemy.health).toBe(hp - 1);
    expect(system.getEnemies()).toContain(enemy);
  });

  it('a lethal hit removes the enemy, drops loot once, and records it in the monsterdex', () => {
    const system = enemySystem();
    const dropEnemyLoot = vi.fn();
    system.setItemSystem({ dropEnemyLoot } as unknown as ItemSystem);
    const enemy = addEnemy(system, DUMMY_ENEMY, 3, 3);

    const result = system.damageEnemy(0, enemy.health + 100);

    expect(result).toEqual({ killed: true, enemy });
    expect(system.getEnemies()).toHaveLength(0);
    expect(dropEnemyLoot).toHaveBeenCalledTimes(1);
    expect(dropEnemyLoot).toHaveBeenCalledWith(enemy);
    expect(gameStore.getState().discoveredEnemies).toContain(enemy.typeName);
  });

  it('a resisted damage type is scaled before it lands, a physical hit is not', () => {
    const system = enemySystem();
    const enemy = addEnemy(system, DUMMY_ENEMY, 3, 3);
    enemy.buffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 60 });
    const hp = enemy.health;

    system.damageEnemy(0, 10, { damageType: DamageType.POISON });
    expect(hp - enemy.health).toBe(3); // 10 × (1 − 0.7)

    const afterPoison = enemy.health;
    system.damageEnemy(0, 10);
    expect(afterPoison - enemy.health).toBe(10);
  });

  it('the kill event carries the named source', () => {
    const system = enemySystem();
    const enemy = addEnemy(system, DUMMY_ENEMY, 3, 3);
    system.damageEnemy(0, enemy.health, { source: 'test_weapon' });
    const killed = drained(ContractEventType.ENEMY_KILLED);
    expect(killed).toHaveLength(1);
    expect(killed[0].data.source).toBe('test_weapon');
  });

  it('a boss hit is persisted at once, and its defeat is recorded forever on the kill', () => {
    const system = enemySystem();
    const boss = addEnemy(system, DUMMY_BOSS, 3, 3, 'test_boss');
    const hp = boss.health;

    system.damageEnemy(0, 1);
    expect(globalStore.getState().bossHealth['test_boss']).toBe(hp - 1);
    expect(globalStore.getState().isBossDefeated('test_boss')).toBe(false);

    system.damageEnemy(0, hp);
    expect(globalStore.getState().isBossDefeated('test_boss')).toBe(true);
  });
});

describe('EnemySystem.damagePlayer', () => {
  it('lowers health, remembers the source, and reports damage_taken with the type', () => {
    const system = enemySystem();
    const before = gameStore.getState().health;
    system.damagePlayer(10, player.centerX, player.centerY, { source: 'test_hazard' });

    expect(gameStore.getState().health).toBe(before - 10);
    expect(system.lastPlayerDamageSource).toBe('test_hazard');
    const events = drained(ContractEventType.DAMAGE_TAKEN);
    expect(events).toHaveLength(1);
    expect(events[0].data).toMatchObject({ amount: 10, source: 'test_hazard', damage_type: DamageType.PHYSICAL });
  });

  it('resolves resistance first, so the reported amount is what landed', () => {
    const system = enemySystem();
    playerBuffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 60 });
    const before = gameStore.getState().health;
    system.damagePlayer(10, player.centerX, player.centerY, { damageType: DamageType.POISON });

    expect(before - gameStore.getState().health).toBe(3);
    expect(drained(ContractEventType.DAMAGE_TAKEN)[0].data.amount).toBe(3);
  });

  it('a fully absorbed hit raises no event and does not overwrite the last source', () => {
    const system = enemySystem();
    system.damagePlayer(5, player.centerX, player.centerY, { source: 'first' });
    drained(ContractEventType.DAMAGE_TAKEN);
    system.damagePlayer(0, player.centerX, player.centerY, { source: 'second' });
    expect(drained(ContractEventType.DAMAGE_TAKEN)).toHaveLength(0);
    expect(system.lastPlayerDamageSource).toBe('first');
  });

  it('never takes health below zero', () => {
    enemySystem().damagePlayer(PLAYER_STATS.health * 10, player.centerX, player.centerY);
    expect(gameStore.getState().health).toBe(0);
  });
});

describe('DogSystem.damageDog', () => {
  async function dogSystemWithTamedDog() {
    seedSimRandom(5); // fixed placement and breed roll
    gameStore.getState().tameDog({ id: 'dog_save_1', attackStat: 1 } as never);
    const map = Object.assign(roomMapSystem(), { getCollidersInRect: () => [] });
    const world = new CollisionWorld(map);
    world.setActiveChunk(ROOM_CHUNK);
    const es = enemySystem();
    const dogs = new DogSystem(
      stubAnimation(), map, world, new Camera(320, 180), stubSound(), new Container(), new Container(), es, new Input(),
    );
    await dogs.init();
    placePlayerAt(4, 4);
    dogs.spawnForChunk({ ...ROOM_CHUNK, indoor: true }); // indoor: only the tamed dog spawns
    return dogs;
  }

  it('a tamed dog restored from the save is hurt, then killed and deleted from the save', async () => {
    const dogs = await dogSystemWithTamedDog();
    const [dog] = dogs.getDogs();
    expect(dog?.tamed).toBe(true);
    drained(ContractEventType.DOG_DIED);

    dogs.damageDog(dog, 0);
    expect(dog.isDead).toBe(false);

    dogs.damageDog(dog, dog.health + 100);
    expect(dogs.getDogs()).toHaveLength(0);
    expect(gameStore.getState().getTamedDogs()).toHaveLength(0);
    expect(drained(ContractEventType.DOG_DIED)).toHaveLength(1);
    expect(dogs.canTameAnotherDog()).toBe(true);
  });

  it('canTameAnotherDog counts the persisted set', async () => {
    const dogs = await dogSystemWithTamedDog();
    expect(dogs.canTameAnotherDog()).toBe(false);
  });

  it('damageDogsInRadius reaches a dog inside the radius and spares one outside', async () => {
    const dogs = await dogSystemWithTamedDog();
    const [dog] = dogs.getDogs();
    const hp = dog.health;
    dogs.damageDogsInRadius(dog.centerX + 500, dog.centerY, 10, 5);
    expect(dog.health).toBe(hp);
    dogs.damageDogsInRadius(dog.centerX, dog.centerY, 10, 5);
    expect(dog.health).toBe(hp - 5);
  });
});
