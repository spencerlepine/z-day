import { describe, expect, it } from 'vitest';
import { ITEM_REGISTRY, RARITY_WEIGHTS } from '../entities/items/ItemRegistry';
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
 */

/** Weakest to strongest. The single source of truth this file checks everything else against. */
const EXPECTED_ORDER: Rarity[] = [Rarity.COMMON, Rarity.RARE, Rarity.EPIC, Rarity.LEGENDARY];

/** Suffix on an `ItemId` value for each non-base tier, e.g. `shotgunEpic`. */
const TIER_SUFFIX: Partial<Record<Rarity, string>> = {
  [Rarity.RARE]: 'Rare',
  [Rarity.EPIC]: 'Epic',
  [Rarity.LEGENDARY]: 'Legendary',
};

/**
 * Groups every attack-capable item into its weapon family by stripping the tier suffix from its
 * id — `shotgun` / `shotgunRare` / `shotgunEpic` / `shotgunLegendary` all fold to `shotgun`.
 *
 * Derived by scanning rather than listed, so a family added later is covered without editing
 * this file.
 */
function weaponFamilies(): Map<string, Map<Rarity, number>> {
  const families = new Map<string, Map<Rarity, number>>();
  for (const def of Object.values(ITEM_REGISTRY)) {
    const rarity = def.metadata?._rarity as Rarity | undefined;
    const attack = def.metadata?.attackStat;
    if (!rarity || typeof attack !== 'number') continue;

    const suffix = TIER_SUFFIX[rarity];
    if (suffix && !def.id.endsWith(suffix)) continue; // tier tag and id disagree — caught below
    const family = suffix ? def.id.slice(0, -suffix.length) : def.id;

    if (!families.has(family)) families.set(family, new Map());
    families.get(family)!.set(rarity, attack);
  }
  return families;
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

  it('raises attackStat with every tier, in every weapon family', () => {
    const families = weaponFamilies();
    // Guard the guard: if the id-suffix convention changes, this test would silently pass on an
    // empty set.
    const multiTier = [...families].filter(([, tiers]) => tiers.size > 1);
    expect(multiTier.length).toBeGreaterThanOrEqual(8);

    for (const [family, tiers] of multiTier) {
      const present = EXPECTED_ORDER.filter((r) => tiers.has(r));
      for (let i = 1; i < present.length; i++) {
        const lower = tiers.get(present[i - 1])!;
        const higher = tiers.get(present[i])!;
        expect(
          higher,
          `${family}: ${present[i]} (${higher} atk) must beat ${present[i - 1]} (${lower} atk)`,
        ).toBeGreaterThan(lower);
      }
    }
  });

  it("names each variant's id for the tier it is tagged with", () => {
    for (const def of Object.values(ITEM_REGISTRY)) {
      const rarity = def.metadata?._rarity as Rarity | undefined;
      if (!rarity) continue;
      for (const [tier, suffix] of Object.entries(TIER_SUFFIX) as [Rarity, string][]) {
        if (def.id.endsWith(suffix)) {
          expect(rarity, `${def.id} is named "${suffix}" but tagged ${rarity}`).toBe(tier);
        }
      }
    }
  });
});
