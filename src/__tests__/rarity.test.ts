import { describe, expect, it } from 'vitest';
import { ITEM_REGISTRY, RARITY_WEIGHTS, WeaponType } from '../entities/items/ItemRegistry';
import { Rarity } from '../entities/items/Rarity';

/**
 * Locks the rarity ladder: **Common < Rare < Epic < Legendary**, with Legendary the top tier —
 * the rarest drop and the strongest gear.
 *
 * Every assertion here corresponds to a way the ladder was actually found broken. The tiers had
 * drifted into two disagreeing conventions: the enum, the drop weights and all eight weapon
 * families ranked Epic above Legendary, while the tier colors, the backpacks and the rest of the
 * gear ranked Legendary above Epic. The visible symptom was a gold "Legendary" shotgun (45 atk)
 * that was weaker than a purple "Epic" one (65 atk) and dropped 2.4x more often.
 *
 * That class of bug is invisible in review — every individual number looks plausible, and only
 * the *relationship between* them is wrong. Hence asserting the relationships rather than the
 * values, so rebalancing stays free but re-inverting a tier does not.
 *
 * **One weapon, one rarity.** The four-copies-per-family scheme is gone: a weapon's rarity is now
 * a label on how strong that single weapon is. So the invariant is no longer "each family rises
 * through its tiers" but the stronger one *between* weapons — see the band test below.
 */

/** Weakest to strongest. The single source of truth this file checks everything else against. */
const EXPECTED_ORDER: Rarity[] = [Rarity.COMMON, Rarity.RARE, Rarity.EPIC, Rarity.LEGENDARY];

/** Id suffixes the retired per-rarity variants used, e.g. `shotgunEpic`. */
const RETIRED_TIER_SUFFIXES = ['Rare', 'Epic', 'Legendary'];

/**
 * Every weapon the player holds and swings or fires, with its tier — guns and melee only.
 *
 * Throwables are deliberately excluded: a grenade's `attackStat` is blast damage on a consumable
 * that is spent, so it is priced against a supply rather than against a gun's damage, and mixing
 * the two would make the bands below meaningless. Same for food that happens to hit.
 */
function heldWeapons(): { id: string; rarity: Rarity; attack: number }[] {
  const weapons: { id: string; rarity: Rarity; attack: number }[] = [];
  for (const def of Object.values(ITEM_REGISTRY)) {
    const rarity = def.metadata?._rarity as Rarity | undefined;
    const attack = def.metadata?.attackStat;
    const type = def.metadata?._weaponType;
    if (!rarity || typeof attack !== 'number') continue;
    if (type !== WeaponType.RANGED && type !== WeaponType.MELEE) continue;
    weapons.push({ id: def.id, rarity, attack });
  }
  return weapons;
}

describe('rarity ladder', () => {
  it('declares the tiers weakest-to-strongest', () => {
    // String-enum property order is declaration order, so this pins the source ordering.
    expect(Object.values(Rarity)).toEqual(EXPECTED_ORDER);
  });

  it('makes each tier rarer than the one below it', () => {
    const weights = EXPECTED_ORDER.map((r) => RARITY_WEIGHTS[r]);
    for (let i = 1; i < weights.length; i++) {
      expect(
        weights[i],
        `${EXPECTED_ORDER[i]} (${weights[i]}) must be rarer than ${EXPECTED_ORDER[i - 1]} (${weights[i - 1]})`,
      ).toBeLessThan(weights[i - 1]);
    }
  });

  it('gives every tier a nonzero drop weight', () => {
    for (const tier of EXPECTED_ORDER) {
      expect(RARITY_WEIGHTS[tier], `${tier} has no drop weight`).toBeGreaterThan(0);
    }
  });

  it('leaves every tier something to drop', () => {
    // A tier whose pool is empty makes `resolveLoot` roll it and then drop nothing at all, which
    // reads in-game as loot being stingier than the weights say.
    for (const tier of EXPECTED_ORDER) {
      const pool = Object.values(ITEM_REGISTRY)
        .filter((d) => d.droppable && d.metadata?._rarity === tier);
      expect(pool.length, `${tier} has no droppable items`).toBeGreaterThan(0);
    }
  });

  it('keeps each tier of held weapon strictly stronger than the tier below', () => {
    const weapons = heldWeapons();
    // Guard the guard: a scan that stopped matching anything would pass vacuously.
    expect(weapons.length).toBeGreaterThanOrEqual(7);

    const bands = EXPECTED_ORDER
      .map((tier) => ({ tier, items: weapons.filter((w) => w.rarity === tier) }))
      .filter((b) => b.items.length > 0);

    for (let i = 1; i < bands.length; i++) {
      const lower = bands[i - 1];
      const higher = bands[i];
      const strongestBelow = lower.items.reduce((a, b) => (b.attack > a.attack ? b : a));
      const weakestAbove = higher.items.reduce((a, b) => (b.attack < a.attack ? b : a));
      expect(
        weakestAbove.attack,
        `${higher.tier} ${weakestAbove.id} (${weakestAbove.attack} atk) must beat every ${lower.tier}`
          + `, but ${strongestBelow.id} (${strongestBelow.attack} atk) is stronger`,
      ).toBeGreaterThan(strongestBelow.attack);
    }
  });

  it('keeps one weapon per rarity rather than a variant per tier', () => {
    // The retired scheme gave every weapon four ids. Re-adding one is what this catches.
    for (const def of Object.values(ITEM_REGISTRY)) {
      for (const suffix of RETIRED_TIER_SUFFIXES) {
        expect(def.id.endsWith(suffix), `${def.id} looks like a per-rarity variant`).toBe(false);
      }
    }
  });
});
