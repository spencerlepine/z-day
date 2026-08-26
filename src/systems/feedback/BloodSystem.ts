/**
 * BloodSystem — transient blood-splatter hit effects.
 *
 * When an entity is struck, a short one-shot blood animation (see the
 * 'blood' spritesheet) is spawned at a random point in/around the entity's
 * center mass. Particles are tracked in world coordinates so they stay glued
 * to the impact point for the duration of the animation, then auto-remove.
 *
 * Layering (deliberate — see index.ts): all blood is added to the depth-sorted
 * entity layer and receives a z-index directly above the sprite it hit.
 */
import { Container } from 'pixi.js';
import { AnimationSystem } from '../render/AnimationSystem';
import { EffectSystem } from './EffectSystem';

/**
 * Probability that a landed hit spawns a blood splatter. Below 1 so combat reads as
 * punchy without the screen filling with gore on rapid-fire weapons.
 */
export const BLOOD_CHANCE = 0.3;

/** Seconds a splatter is visible, and pixel radius it's randomly offset within. */
const BLOOD_DURATION = 0.6;
const BLOOD_SPREAD = 4;

export class BloodSystem extends EffectSystem {
  private entityLayer: Container;

  constructor(
    entityLayer: Container,
    animationSystem: AnimationSystem,
  ) {
    super(animationSystem, {
      sheetName: 'blood',
      sheetPath: '/sprites/effects/blood.json',
      animationName: 'blood_0',
      duration: BLOOD_DURATION,
      spread: BLOOD_SPREAD,
    });
    this.entityLayer = entityLayer;
  }

  /** Splatter for a hit on the player, sorted directly above the player's sprite. */
  spawnOnPlayer(centerX: number, centerY: number, zIndex: number) {
    const particle = this.spawnEffect(centerX, centerY, this.entityLayer);
    if (!particle) return;
    particle.sprite.zIndex = zIndex;
  }

  /** Splatter for a hit on an enemy, sorted directly above that enemy's sprite. */
  spawnOnEnemy(centerX: number, centerY: number, zIndex: number) {
    const particle = this.spawnEffect(centerX, centerY, this.entityLayer);
    if (!particle) return;
    particle.sprite.zIndex = zIndex;
  }
}
