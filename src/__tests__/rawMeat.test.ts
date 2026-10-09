import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

vi.mock('../Rng', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../Rng')>()),
  simRandom: vi.fn(() => 0.5),
}));

import { simRandom } from '../Rng';
import { ItemId } from '../entities/items/ItemId';
import { ITEM_REGISTRY } from '../entities/items/ItemRegistry';
import { BuffType, playerBuffs } from '../entities/traits/Buffs';
import { DebuffType, playerDebuffs } from '../entities/traits/Debuffs';
import { resetPlayerBuffs } from '../systems/actors/PlayerBuffs';
import { gameStore } from '../state/gameStore';
import { consumeInventoryItem } from '../systems/gameplay/ItemConsumption';
import { freshGame, stubSound } from './contract/fixtures';

const eat = () => {
  gameStore.getState().addToInventory(ItemId.RAW_MEAT, 1);
  return consumeInventoryItem(ItemId.RAW_MEAT, stubSound());
};

describe('raw meat food poisoning', () => {
  beforeEach(() => {
    freshGame();
    resetPlayerBuffs();
    gameStore.getState().modifyHunger(-50);
  });
  afterEach(() => vi.mocked(simRandom).mockReset());

  it('declares a 15% chance of 20s poison', () => {
    expect(ITEM_REGISTRY[ItemId.RAW_MEAT].metadata?._consumeDebuff).toEqual({
      debuff: { type: DebuffType.POISON, durationSeconds: 20 },
      chance: 0.15,
    });
  });

  it('feeds and poisons when the roll lands under the chance', () => {
    vi.mocked(simRandom).mockReturnValue(0.14);
    const hunger = gameStore.getState().hunger;
    expect(eat()).toBe(true);
    expect(gameStore.getState().hunger).toBeGreaterThan(hunger);
    expect(playerDebuffs.remainingOf(DebuffType.POISON)).toBe(20);
  });

  it('feeds without poisoning when the roll misses', () => {
    vi.mocked(simRandom).mockReturnValue(0.15);
    const hunger = gameStore.getState().hunger;
    eat();
    expect(gameStore.getState().hunger).toBeGreaterThan(hunger);
    expect(playerDebuffs.remainingOf(DebuffType.POISON)).toBe(0);
  });

  it('is refused by poison resistance', () => {
    vi.mocked(simRandom).mockReturnValue(0);
    playerBuffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 30 });
    eat();
    expect(playerDebuffs.remainingOf(DebuffType.POISON)).toBe(0);
  });
});
