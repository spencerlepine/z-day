/**
 * PlayerConfig — player stat block and sound definitions.
 *
 * Central tuning point for player speed, damage, health, hitbox, and attack timing.
 */
import { EntitySounds } from './EnemyTypes';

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

export const PLAYER_SOUNDS: EntitySounds = {
  attackSound: '/sfx/battle/swing.wav',
  hurtSound: '/sfx/misc/human-injured2.wav',
  deathSound: '/sfx/misc/human-injured4.wav',
  spawnSound: null,
  walkSound: null,
  idleSound: null,
  idleSoundInterval: [0, 0],
};
