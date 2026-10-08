/**
 * Difficulty — the danger tier a map declares.
 *
 * A **leaf**, imports nothing: the enemy roster (what spawns) and the container registry (what
 * loot rolls) both key off it, and neither should have to import the other to do so — the same
 * reason `Rarity.ts` and `ItemId.ts` stand alone. `EnemyTypes` re-exports it, so the older import
 * path keeps working.
 *
 * **Declared easiest-to-hardest, and that order is the spec** — `DIFFICULTY_RANK` reads it.
 */

/** Danger tier declared per map chunk; drives enemy cap and wave pacing. */
export enum Difficulty {
  SAFE = 'safe',
  MODERATE = 'moderate',
  DANGEROUS = 'dangerous',
  HOSTILE = 'hostile',
  NIGHTMARE = 'nightmare',
  HELL = 'hell',
}

/** Rank of each tier, derived from the declaration order above. Higher is harder. */
export const DIFFICULTY_RANK: Record<Difficulty, number> = Object.fromEntries(
  Object.values(Difficulty).map((difficulty, index) => [difficulty, index])
) as Record<Difficulty, number>;
