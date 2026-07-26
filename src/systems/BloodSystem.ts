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

export const BLOOD_CHANCE = 0.3;

interface BloodParticle extends EffectParticle {
  layer: 'player' | 'enemy';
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
      duration: 0.6,
      spread: 4,
    });
    this.stage = stage;
    this.worldContainer = worldContainer;
    this.camera = camera;
    this.scale = scale;
  }

  spawnOnPlayer(centerX: number, centerY: number) {
    const particle = this.spawnEffect(centerX, centerY, this.stage) as BloodParticle | null;
    if (!particle) return;
    particle.layer = 'player';
    particle.worldX = particle.sprite.x;
    particle.worldY = particle.sprite.y;
    particle.sprite.scale.set(this.scale);
    this.positionScreenSpace(particle);
  }

  spawnOnEnemy(centerX: number, centerY: number) {
    const particle = this.spawnEffect(centerX, centerY, this.worldContainer) as BloodParticle | null;
    if (!particle) return;
    particle.layer = 'enemy';
    particle.worldX = particle.sprite.x;
    particle.worldY = particle.sprite.y;
  }

  protected updateParticle(p: EffectParticle) {
    const bp = p as BloodParticle;
    if (bp.layer === 'player') {
      this.positionScreenSpace(bp);
    }
  }

  private positionScreenSpace(p: BloodParticle) {
    const screen = this.camera.worldToScreen(p.worldX, p.worldY);
    p.sprite.x = screen.x * this.scale;
    p.sprite.y = screen.y * this.scale;
  }
}
