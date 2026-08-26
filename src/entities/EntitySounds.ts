/**
 * EntitySounds — the sound set shared by the player and every enemy type.
 *
 * A **leaf**, at the `entities/` root beside `Entity` itself because it is not specific to any
 * one actor: `PLAYER_SOUNDS` and every `EnemyTypeDef` are the same shape, and `DogTypes` models
 * a narrower version of it. It lived in `EnemyTypes.ts`, which meant `PlayerConfig` imported the
 * entire enemy roster to describe the player's own footsteps.
 *
 * Re-exported from `EnemyTypes` so the existing import path keeps working.
 */

/**
 * Sound set shared by the player and every enemy type. A `null` entry means the
 * entity is silent for that event. `idleSoundInterval` is a [min, max] seconds
 * range — a fresh delay is rolled from it after each idle vocalization so a group
 * of the same enemy type doesn't chorus in sync.
 */
export interface EntitySounds {
  walkSound: string | null;
  attackSound: string;
  hurtSound: string;
  deathSound: string | null;
  spawnSound: string | null;
  idleSound: string | null;
  idleSoundInterval: [number, number];
  /**
   * Played once when the entity first notices the player and starts chasing. Omit to
   * use the shared default; set `null` to stay silent on spotting.
   */
  spotSound?: string | null;
}
