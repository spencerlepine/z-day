/**
 * PlayerConfig — player stat block and sound definitions.
 *
 * Central tuning point for player speed, damage, health, hitbox, and attack timing.
 */
import { EntitySounds } from './EnemyTypes';

/**
 * Player stat block — the single tuning point for how the player feels to play.
 *
 * `attackRadius` is in tiles (melee reach and the radius used for `attack`
 * interactables); `speed` is world units per frame; `damage` is the fallback used
 * when no weapon is equipped. The hitbox is smaller than the 24×24 sprite frame:
 * the body occupies x=6..17, y=8..23, and the height is inset 1px top and bottom
 * so a 14px-tall box fits through a 1-tile gap without pixel-perfect alignment.
 */
export const PLAYER_STATS = {
  health: 999999, // TODO-TEMP: hard-coded for dev testing
  attackRadius: 1.5,
  attackCooldown: 0.5,
  damage: 25,
  speed: 0.75,
  hitboxW: 12,
  hitboxH: 14,
  hitboxOffsetX: 6,
  hitboxOffsetY: 9,
};

/** Seconds between footstep sounds while the player is moving. */
export const PLAYER_WALK_SOUND_INTERVAL = 0.4;

/** Footstep sound played on the interval above. */
export const PLAYER_WALK_SOUND = '/sfx/misc/footstep-stone.wav';

/**
 * Seconds the attack animation holds before the player returns to idle/run.
 * Moving cancels it early, so this only caps a stationary attack.
 */
export const PLAYER_ATTACK_ANIM_DURATION = 0.36;

export const PLAYER_SOUNDS: EntitySounds = {
  attackSound: '/sfx/battle/swing.wav',
  hurtSound: '/sfx/misc/human-injured2.wav',
  deathSound: '/sfx/misc/human-injured4.wav',
  spawnSound: null,
  walkSound: null,
  idleSound: null,
  idleSoundInterval: [0, 0],
};
