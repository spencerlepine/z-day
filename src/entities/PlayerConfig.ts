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
 * interactables); `speed` is world units per second; `damage` is the fallback used
 * when no weapon is equipped. The hitbox is much smaller than the 24×24 sprite frame:
 * it's a feet box, 14×10 flush to the frame's bottom row (x=5..18, y=14..23), so
 * collision is decided by where the player is standing rather than by the whole body.
 */
export const PLAYER_STATS = {
  health: 999999, // TODO-TEMP: hard-coded for dev testing
  attackRadius: 1.5,
  attackCooldown: 0.5,
  damage: 25,
  speed: 45,
  hitboxW: 14,
  hitboxH: 10,
  hitboxOffsetX: 5,
  hitboxOffsetY: 14,
};

/** Seconds between footstep sounds while the player is moving. */
export const PLAYER_WALK_SOUND_INTERVAL = 0.4;

/** Footstep sound played on the interval above. */
export const PLAYER_WALK_SOUND = '/sfx/footsteps/stone.wav';

/**
 * Roll tuning. Distance is in tiles and speed in world units per second, so the roll
 * lasts `distance * TILE_SIZE / speed` seconds — roughly 0.2s at these values. Speed is
 * well above `PLAYER_STATS.speed` so the roll reads as a burst rather than a sprint.
 * Travel is stepped through the normal collision path, so a roll into a wall stops short.
 */
export const PLAYER_ROLL_DISTANCE_TILES = 2;
export const PLAYER_ROLL_SPEED = 160;

/** Whoosh played once at the start of a roll. */
export const PLAYER_ROLL_SOUND = '/sfx/melee/whoosh.wav';

/**
 * Seconds after a roll finishes before another can start. A small bar above the
 * player's head refills over this window, then hides — so the value doubles as the
 * refill animation duration.
 */
export const PLAYER_ROLL_COOLDOWN = 1.2;

/**
 * Seconds the attack animation holds before the player returns to idle/run.
 * Moving cancels it early, so this only caps a stationary attack.
 */
export const PLAYER_ATTACK_ANIM_DURATION = 0.36;

export const PLAYER_SOUNDS: EntitySounds = {
  attackSound: '/sfx/melee/swing.wav',
  hurtSound: '/sfx/voice/human/injured-2.wav',
  deathSound: '/sfx/voice/human/injured-4.wav',
  spawnSound: null,
  walkSound: null,
  idleSound: null,
  idleSoundInterval: [0, 0],
};
