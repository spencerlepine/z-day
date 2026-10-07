/**
 * EffectSystem — reusable base class for transient one-shot visual effects.
 *
 * Handles the common lifecycle: load a spritesheet, spawn a sprite at a world
 * position with optional random spread, advance frames via AnimationSystem,
 * and auto-remove after a fixed duration.
 *
 * Subclasses provide their own spawn methods with domain-specific layering
 * (e.g. BloodSystem renders player blood on screen-space stage, enemy blood
 * in world-space). The base class handles the sprite creation, animation
 * ticking, and cleanup.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { AnimationSystem } from '../render/AnimationSystem';
import { cosmeticRandom } from '../../Rng';

export interface EffectParticle {
  id: string;
  sprite: Sprite;
  timer: number;
}

export interface EffectConfig {
  sheetName: string;
  sheetPath: string;
  animationName: string;
  /** Seconds before the particle removes itself. */
  duration: number;
  /** Max pixels a particle is randomly offset from its spawn point, per axis. */
  spread: number;
}

export class EffectSystem {
  protected animationSystem: AnimationSystem;
  protected particles: EffectParticle[] = [];
  protected nextId = 0;
  protected loaded = false;
  private config: EffectConfig;

  constructor(animationSystem: AnimationSystem, config: EffectConfig) {
    this.animationSystem = animationSystem;
    this.config = config;
  }

  /** Loads the effect's spritesheet. Failure is non-fatal — the effect just won't spawn. */
  async init() {
    try {
      await this.animationSystem.load(this.config.sheetName, this.config.sheetPath);
      this.loaded = true;
    } catch {
      /* effect is purely cosmetic — silently no-op if the sheet is missing */
    }
  }

  /**
   * Spawn an effect at the given world position, adding the sprite to the
   * specified container. Returns the created particle (or null if not loaded).
   */
  protected spawnEffect(x: number, y: number, container: Container): EffectParticle | null {
    if (!this.loaded) return null;

    const { sheetName, animationName, spread } = this.config;
    const wx = x + (cosmeticRandom() * 2 - 1) * spread;
    const wy = y + (cosmeticRandom() * 2 - 1) * spread;

    const set = this.animationSystem.getSet(sheetName);
    const sprite = new Sprite(set?.textures[`${animationName}_0`] ?? Texture.EMPTY);
    sprite.anchor.set(0.5);
    sprite.x = wx;
    sprite.y = wy;
    container.addChild(sprite);

    const id = `${sheetName}_${this.nextId++}`;
    this.animationSystem.play(id, animationName, sheetName);

    const particle: EffectParticle = { id, sprite, timer: 0 };
    this.particles.push(particle);
    return particle;
  }

  /** Advances every particle's animation and removes those past their duration. */
  update(dt: number) {
    const { duration } = this.config;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.timer += dt;

      const tex = this.animationSystem.update(p.id, dt);
      if (tex) p.sprite.texture = tex;

      this.updateParticle(p, dt);

      if (p.timer >= duration) {
        p.sprite.parent?.removeChild(p.sprite);
        // Particle ids are unique and never reused, so the animation state must be
        // released here or AnimationSystem.states grows for the life of the session.
        this.animationSystem.reset(p.id);
        this.particles.splice(i, 1);
      }
    }
  }

  /** Override in subclasses to add per-frame behavior (e.g. screen-space repositioning). */
  protected updateParticle(_particle: EffectParticle, _dt: number) {}

  clearAll() {
    for (const p of this.particles) {
      p.sprite.parent?.removeChild(p.sprite);
      this.animationSystem.reset(p.id);
    }
    this.particles = [];
  }
}
