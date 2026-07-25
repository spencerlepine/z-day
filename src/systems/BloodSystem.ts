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
import { Container, Sprite } from 'pixi.js';
import { Camera } from '../components/Camera';
import { AnimationSystem } from './AnimationSystem';

// Probability that a hit spawns a blood splatter (per the feature spec).
export const BLOOD_CHANCE = 0.3;

// Matches frameDuration (0.12) * 5 frames — the effect removes right as it
// would otherwise loop, so it plays exactly once.
const BLOOD_DURATION = 0.6;
// How far from center mass the splatter can appear (world px).
const SPREAD = 4;

type BloodLayer = 'player' | 'enemy';

interface BloodParticle {
  id: string;
  layer: BloodLayer;
  worldX: number;
  worldY: number;
  sprite: Sprite;
  timer: number;
}

export class BloodSystem {
  private stage: Container;
  private worldContainer: Container;
  private camera: Camera;
  private animationSystem: AnimationSystem;
  private scale: number;
  private particles: BloodParticle[] = [];
  private nextId = 0;
  private loaded = false;

  constructor(
    stage: Container,
    worldContainer: Container,
    camera: Camera,
    animationSystem: AnimationSystem,
    scale: number,
  ) {
    this.stage = stage;
    this.worldContainer = worldContainer;
    this.camera = camera;
    this.animationSystem = animationSystem;
    this.scale = scale;
  }

  async init() {
    try {
      await this.animationSystem.load('blood', '/sprites/effects/blood.json');
      this.loaded = true;
    } catch {
      /* effect is purely cosmetic — silently no-op if the sheet is missing */
    }
  }

  /** Blood on the player — renders on top of the player sprite. */
  spawnOnPlayer(centerX: number, centerY: number) {
    this.spawn('player', centerX, centerY);
  }

  /** Blood on an enemy — renders in front of the enemy, behind the player. */
  spawnOnEnemy(centerX: number, centerY: number) {
    this.spawn('enemy', centerX, centerY);
  }

  private spawn(layer: BloodLayer, centerX: number, centerY: number) {
    if (!this.loaded) return;

    const worldX = centerX + (Math.random() * 2 - 1) * SPREAD;
    const worldY = centerY + (Math.random() * 2 - 1) * SPREAD;

    const set = this.animationSystem.getSet('blood');
    const sprite = new Sprite(set?.textures['blood_0_0']);
    sprite.anchor.set(0.5);

    if (layer === 'player') {
      // Screen space — match the player sprite's scale.
      sprite.scale.set(this.scale);
      this.stage.addChild(sprite);
    } else {
      // World space — worldContainer already applies the global scale.
      this.worldContainer.addChild(sprite);
    }

    const id = `blood_${this.nextId++}`;
    const particle: BloodParticle = { id, layer, worldX, worldY, sprite, timer: 0 };
    this.positionSprite(particle);
    this.animationSystem.play(id, 'blood_0', 'blood');

    this.particles.push(particle);
  }

  update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.timer += dt;

      const tex = this.animationSystem.update(p.id, dt);
      if (tex) p.sprite.texture = tex;

      this.positionSprite(p);

      if (p.timer >= BLOOD_DURATION) {
        this.removeParticle(i);
      }
    }
  }

  clearAll() {
    for (const p of this.particles) {
      (p.layer === 'player' ? this.stage : this.worldContainer).removeChild(p.sprite);
    }
    this.particles = [];
  }

  private positionSprite(p: BloodParticle) {
    if (p.layer === 'player') {
      const screen = this.camera.worldToScreen(p.worldX, p.worldY);
      p.sprite.x = screen.x * this.scale;
      p.sprite.y = screen.y * this.scale;
    } else {
      p.sprite.x = p.worldX;
      p.sprite.y = p.worldY;
    }
  }

  private removeParticle(index: number) {
    const p = this.particles[index];
    (p.layer === 'player' ? this.stage : this.worldContainer).removeChild(p.sprite);
    this.particles.splice(index, 1);
  }
}
