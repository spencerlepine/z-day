import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { ITEM_REGISTRY, ItemId } from '../entities/items/ItemRegistry';
import { itemContractCategory, ItemCategoryContract } from '../contract/Categories';
import { INTERACTABLE_DEFS } from '../entities/world/InteractableRegistry';
import { gameStore } from '../state/gameStore';

/**
 * Light gear (`_lightRadius`) works only while a `_powerSource` item is carried — presence only, no
 * drain. The headgear and the off-hand flashlight follow the same rule.
 */

const state = () => gameStore.getState();
const POWER_SOURCES = [ItemId.BATTERIES, ItemId.POWER_PACK];

beforeEach(() => state().clearSave());

describe('powered light gear', () => {
  it('gives no light without a power source, then lights once one is carried', () => {
    state().addToInventory(ItemId.HEADLAMP);
    state().equipHeadgear(ItemId.HEADLAMP);
    expect(state().getLightRadius()).toBe(0);
    expect(state().getVoidLightItem()).toBeNull();
    state().addToInventory(ItemId.BATTERIES);
    expect(state().getLightRadius()).toBe(ITEM_REGISTRY[ItemId.HEADLAMP].metadata?._lightRadius);
    expect(state().getVoidLightItem()).toBe(ItemId.HEADLAMP);
  });

  it.each(POWER_SOURCES)('%s powers the goggles', (source) => {
    state().addToInventory(ItemId.NIGHT_VISION_GOGGLES);
    state().equipHeadgear(ItemId.NIGHT_VISION_GOGGLES);
    state().addToInventory(source);
    expect(state().getVoidLightItem()).toBe(ItemId.NIGHT_VISION_GOGGLES);
  });

  it('goes dark again when the power source leaves the inventory, and never drains', () => {
    state().addToInventory(ItemId.NIGHT_VISION_GOGGLES);
    state().equipHeadgear(ItemId.NIGHT_VISION_GOGGLES);
    state().addToInventory(ItemId.POWER_PACK);
    for (let i = 0; i < 5; i++) expect(state().getLightRadius()).toBeGreaterThan(0);
    expect(state().getItemCount(ItemId.POWER_PACK)).toBe(1);
    state().removeFromInventoryAt(state().inventory.findIndex((s) => s?.itemId === ItemId.POWER_PACK), 1);
    expect(state().getLightRadius()).toBe(0);
  });

  it('lights from the off-hand flashlight, with a narrower beam than the headlamp', () => {
    state().addToInventory(ItemId.FLASHLIGHT);
    state().equipOffhand(ItemId.FLASHLIGHT);
    expect(state().equippedOffhand).toBe(ItemId.FLASHLIGHT);
    expect(state().getLightRadius()).toBe(0);
    state().addToInventory(ItemId.BATTERIES);
    expect(state().getVoidLightItem()).toBe(ItemId.FLASHLIGHT);
    expect(ITEM_REGISTRY[ItemId.FLASHLIGHT].metadata!._lightRadius!)
      .toBeLessThan(ITEM_REGISTRY[ItemId.HEADLAMP].metadata!._lightRadius!);
  });

  it('the widest powered light wins', () => {
    for (const id of [ItemId.HEADLAMP, ItemId.FLASHLIGHT, ItemId.BATTERIES]) state().addToInventory(id);
    state().equipHeadgear(ItemId.HEADLAMP);
    state().equipOffhand(ItemId.FLASHLIGHT);
    expect(state().getVoidLightItem()).toBe(ItemId.HEADLAMP);
  });

  it('ignores an equipped flashlight that has left the inventory', () => {
    state().addToInventory(ItemId.FLASHLIGHT);
    state().equipOffhand(ItemId.FLASHLIGHT);
    state().addToInventory(ItemId.BATTERIES);
    state().removeFromInventoryAt(state().inventory.findIndex((s) => s?.itemId === ItemId.FLASHLIGHT), 1);
    expect(state().getLightRadius()).toBe(0);
  });
});

describe('the Power Pack', () => {
  it('is a power source and a contract tool', () => {
    const def = ITEM_REGISTRY[ItemId.POWER_PACK];
    expect(def.metadata?._powerSource).toBe(true);
    expect(itemContractCategory(def, { isKey: false, isUnlockTool: false, isAmmo: false, healsOverTime: false })).toBe(ItemCategoryContract.TOOL);
  });

  it('drops from at least one container', () => {
    const droppers = Object.values(INTERACTABLE_DEFS).filter((d) => d.lootTable?.some((e) => e.itemId === ItemId.POWER_PACK));
    expect(droppers.length).toBeGreaterThan(0);
  });
});
