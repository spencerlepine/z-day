/**
 * BloodSystem — transient blood-splatter hit effects.
 *
 * When an entity is struck, a short one-shot blood animation (see the
 * 'blood' spritesheet) is spawned at a random point in/around the entity's
 * center mass. Particles are tracked in world coordinates so they stay glued
 * to the impact point for the duration of the animation, then auto-remove.
 *
 * Layering (deliberate — see index.ts):
 *  - Player blood is added to the `stage` (screen space) AFTER the player
 *    sprite, so it always renders on TOP of the player.
 *  - Enemy blood is added to the `worldContainer` (world space), so it renders
 *    in front of the enemy but behind the player (the whole world container is
 *    drawn beneath the player sprite on the stage).
 */
import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { AnimationSystem } from './AnimationSystem';
import { EffectSystem, EffectParticle } from './EffectSystem';

/**
 * Probability that a landed hit spawns a blood splatter. Below 1 so combat reads as
 * punchy without the screen filling with gore on rapid-fire weapons.
 */
export const BLOOD_CHANCE = 0.3;

/** Seconds a splatter is visible, and pixel radius it's randomly offset within. */
const BLOOD_DURATION = 0.6;
const BLOOD_SPREAD = 4;

/** Which layer a particle is parented to, which decides whether it draws over the player. */
enum BloodLayer {
  PLAYER = 'player',
  ENEMY = 'enemy',
}

interface BloodParticle extends EffectParticle {
  layer: BloodLayer;
  /** World position the particle is pinned to, needed to re-derive screen space. */
  worldX: number;
  worldY: number;
}

export class BloodSystem extends EffectSystem {
  private stage: Container;
  private worldContainer: Container;
  private camera: Camera;
  private scale: number;

  constructor(
    stage: Container,
    worldContainer: Container,
    camera: Camera,
    animationSystem: AnimationSystem,
    scale: number,
  ) {
    super(animationSystem, {
      sheetName: 'blood',
      sheetPath: '/sprites/effects/blood.json',
      animationName: 'blood_0',
      duration: BLOOD_DURATION,
      spread: BLOOD_SPREAD,
    });
    this.stage = stage;
    this.worldContainer = worldContainer;
    this.camera = camera;
    this.scale = scale;
  }

  /**
   * Updates the world zoom used to size and place screen-space particles.
   *
   * Only affects particles spawned from here on; any already in flight keep the old
   * scale for their remaining lifetime, which is a few hundred milliseconds.
   */
  setScale(scale: number) {
    this.scale = scale;
  }

  /**
   * Splatter for a hit on the player. Lives on the screen-space stage so it draws on
   * top of the player sprite, which means it must be repositioned every frame as the
   * camera moves (see updateParticle).
   */
  spawnOnPlayer(centerX: number, centerY: number) {
    const particle = this.spawnEffect(centerX, centerY, this.stage) as BloodParticle | null;
    if (!particle) return;
    particle.layer = BloodLayer.PLAYER;
    particle.worldX = particle.sprite.x;
    particle.worldY = particle.sprite.y;
    particle.sprite.scale.set(this.scale);
    this.positionScreenSpace(particle);
  }

  /** Splatter for a hit on an enemy. Lives in world space, so it scrolls with the map. */
  spawnOnEnemy(centerX: number, centerY: number) {
    const particle = this.spawnEffect(centerX, centerY, this.worldContainer) as BloodParticle | null;
    if (!particle) return;
    particle.layer = BloodLayer.ENEMY;
    particle.worldX = particle.sprite.x;
    particle.worldY = particle.sprite.y;
  }

  protected updateParticle(p: EffectParticle) {
    const bp = p as BloodParticle;
    // World-space (enemy) particles scroll with their container for free; screen-space
    // ones must be re-projected each frame to stay pinned to their impact point.
    if (bp.layer === BloodLayer.PLAYER) {
      this.positionScreenSpace(bp);
    }
  }

  private positionScreenSpace(p: BloodParticle) {
    const screen = this.camera.worldToScreen(p.worldX, p.worldY);
    p.sprite.x = screen.x * this.scale;
    p.sprite.y = screen.y * this.scale;
  }
}
