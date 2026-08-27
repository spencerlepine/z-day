/**
 * Rarity — the item quality tier, and the loot-table slot built on it.
 *
 * A **leaf**: it imports nothing, which is the whole point. Both declarations used to live in
 * `EnemyTypes.ts` because enemy loot tables were the first thing to need them, and that one
 * accident of history was what forced `ItemRegistry` to import `EnemyTypes` — an item registry
 * depending on the enemy roster in order to spell "rare". `ItemId.ts` records the same tangle
 * pulling it out into its own module for the same reason.
 *
 * **Declared weakest-to-rarest, and that order is the spec: Common < Rare < Epic < Legendary.**
 * Legendary is the top tier — the rarest drop and the strongest gear. `RARITY_WEIGHTS` in
 * `ItemRegistry` must stay strictly descending in this order, and each weapon family's
 * `attackStat` strictly ascending; `src/__tests__/rarity.test.ts` asserts both.
 *
 * `EnemyTypes` and `ItemRegistry` both re-export these, so either import path keeps working.
 */

/** Item quality tier — drives loot roll weighting and the inventory outline color. */
export enum Rarity {
  COMMON = 'common',
  RARE = 'rare',
  EPIC = 'epic',
  LEGENDARY = 'legendary',
}

/**
 * Rank of each tier, derived from the declaration order above so the enum stays the single
 * place the ladder is stated. Higher is rarer, which is why the inventory sort orders by it
 * *descending* — see `sortInventory` in `gameStore`.
 */
export const RARITY_SORT_ORDER: Record<Rarity, number> = Object.fromEntries(
  Object.values(Rarity).map((rarity, index) => [rarity, index])
) as Record<Rarity, number>;

/** A loot table slot: a Rarity tier (random item of that tier) or a literal ItemId. */
export type LootTableEntry = Rarity | string;
