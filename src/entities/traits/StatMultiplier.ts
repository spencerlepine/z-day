/**
 * StatMultiplier — the named stats a multiplier can scale, and the "absent means 1" rule.
 *
 * Its own module, and deliberately a **leaf**: it imports nothing. `ItemRegistry` declares the
 * gear multipliers, `Buffs` declares the timed ones, and both resolve against this same enum —
 * so a buff scales exactly the stats gear does rather than inventing a parallel set of literals.
 * Were this still declared inside `ItemRegistry`, `Buffs` would have to import that module while
 * `ItemRegistry` imports `Buffs` for the `_buff` metadata, and the cycle would evaluate
 * `BUFF_DEFS`' `[StatMultiplier.ATTACK]` keys before the enum existed.
 *
 * Re-exported from `ItemRegistry`, so every existing `import { StatMultiplier } from
 * './ItemRegistry'` keeps working.
 */

/** The three stats an item or a buff can scale. */
export enum StatMultiplier {
  SPEED = 'speedMultiplier',
  HEALTH = 'healthMultiplier',
  ATTACK = 'attackMultiplier',
}

/** A multiplier of 1 leaves the stat untouched — the value used whenever none is declared. */
export const NEUTRAL_MULTIPLIER = 1;
