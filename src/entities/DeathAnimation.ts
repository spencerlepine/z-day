/**
 * DeathAnimation — the sprite-sheet death throes an entity plays as it is removed.
 *
 * A leaf module that imports nothing, for the same reason `EntitySounds.ts` is one: the shape
 * is declared by the player's stat block *and* by every `EnemyTypeDef`, so hosting it in either
 * would force one registry to import the other.
 *
 * **The sheets follow the same three-row convention as every other character sheet in the
 * game** — one row per facing, `down` / `right` / `up`, with LEFT drawn as the `right` row
 * mirrored (see Direction.ts). Columns are the frames, played left to right exactly once; the
 * column count is read from the atlas, so a 6-frame and a 9-frame death both work with no code
 * change.
 *
 * Two tiers, and which one plays is decided by the killing blow rather than by the weapon:
 *
 * | Tier | Plays when |
 * |---|---|
 * | `DEFAULT` | health reached zero |
 * | `EXPLOSION` | the last hit took at least `EXPLOSION_DEATH_DAMAGE_FRACTION` of max health |
 *
 * That keeps the tier off the item and ability registries entirely — a shotgun at point blank
 * and a grenade both earn the explosive death by hitting hard enough, and nothing has to declare
 * that it is "explosive".
 *
 * Declaring a set is opt-in per type (`Entity.deathAnimations` is null by default), which is what
 * keeps the dog and the rodents disappearing instantly as they always have.
 */

/** Which tier of death animation an entity is about to play. */
export enum DeathAnimationKind {
  DEFAULT = 'default',
  EXPLOSION = 'explosion',
}

/**
 * Fraction of max health a single hit must deal to upgrade the death to `EXPLOSION`.
 *
 * Compared against `maxHealth`, not against remaining health, so chipping a boss to 5% and
 * finishing it with a pistol shot is not an explosion — the blow itself has to have been
 * devastating.
 */
export const EXPLOSION_DEATH_DAMAGE_FRACTION = 0.7;

/** One death sheet: where its atlas is, and what its frames are called. */
export interface DeathAnimationDef {
  /**
   * Root-relative path to the sheet's atlas JSON (`/sprites/...`). Doubles as the
   * `AnimationSystem` set name, so two types pointing at one sheet share a single load.
   */
  atlas: string;
  /** Frame-name base; the atlas declares `<animation>_down_N` / `_right_N` / `_up_N`. */
  animation: string;
  /** Seconds per frame. Omit for the global `FRAME_DURATION`. */
  frameDuration?: number;
  /**
   * Pixel row of the cell the feet stand on, so the corpse lands where the living sprite stood.
   * Omit for a sheet whose feet are on the cell's bottom edge.
   */
  groundRowPx?: number;
}

/** The death sheets one entity type ships. `explosion` is optional; without it, every death
 *  plays `default` however hard the killing blow landed. */
export interface DeathAnimationSet {
  [DeathAnimationKind.DEFAULT]: DeathAnimationDef;
  [DeathAnimationKind.EXPLOSION]?: DeathAnimationDef;
}

/**
 * The stand-in set every type points at today.
 *
 * TODO-HUMAN: add sprite sheet — this is ONE zombie's art, reused for the player, every
 * ordinary enemy and every boss, and its three rows are all the same LEFT-facing strip, so a
 * right-facing or up-facing death currently plays sideways art. Per-type sheets replace it by
 * pointing that type's `deathAnimations` at its own folder; nothing else changes.
 */
export const PLACEHOLDER_DEATH_ANIMATIONS: DeathAnimationSet = {
  [DeathAnimationKind.DEFAULT]: {
    atlas: '/sprites/characters/enemy/revenant/death.json',
    animation: 'death',
  },
  [DeathAnimationKind.EXPLOSION]: {
    atlas: '/sprites/characters/enemy/revenant/explosion-death.json',
    animation: 'explosion-death',
  },
};

/** The sheet to play for `kind`, falling back to the default tier when a type ships only one. */
export function resolveDeathAnimation(
  set: DeathAnimationSet,
  kind: DeathAnimationKind,
): DeathAnimationDef {
  return set[kind] ?? set[DeathAnimationKind.DEFAULT];
}
