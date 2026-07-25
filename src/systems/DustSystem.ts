/**
 * DustSystem — transient dust-puff impact effects for bullet hits.
 *
 * When a ranged hitscan ray terminates (wall hit or max range), a short
 * one-shot dust animation is spawned at the impact point. The effect plays
 * once then auto-removes. All particles live in world space.
 */
import { Container, Sprite } from 'pixi.js';
import { AnimationSystem } from './AnimationSystem';

const DUST_DURATION = 0.48; // 4 frames * 0.12 frameDuration
const SPREAD = 2;

interface DustParticle {
  id: string;
  sprite: Sprite;
  timer: number;
}

export class DustSystem {
  private worldContainer: Container;
  private effectsLayer: Container | null = null;
  private animationSystem: AnimationSystem;
  private particles: DustParticle[] = [];
  private nextId = 0;
  private loaded = false;

  constructor(worldContainer: Container, animationSystem: AnimationSystem) {
    this.worldContainer = worldContainer;
    this.animationSystem = animationSystem;
  }

  /**
   * Container drawn between the floor and the walls/buildings. Dust puffs are
   * spawned here so they render below walls, chests and enemies but above the
   * ground tiles. Falls back to worldContainer if unset.
   */
  setEffectsLayer(effectsLayer: Container) {
    this.effectsLayer = effectsLayer;
  }

  async init() {
    try {
      await this.animationSystem.load('dust', '/sprites/effects/dust.json');
      this.loaded = true;
    } catch { /* cosmetic — silently no-op */ }
  }

  spawn(x: number, y: number) {
    if (!this.loaded) return;

    const wx = x + (Math.random() * 2 - 1) * SPREAD;
    const wy = y + (Math.random() * 2 - 1) * SPREAD;

    const set = this.animationSystem.getSet('dust');
    const sprite = new Sprite(set?.textures['dust_0_0']);
    sprite.anchor.set(0.5);
    sprite.x = wx;
    sprite.y = wy;
    (this.effectsLayer ?? this.worldContainer).addChild(sprite);

    const id = `dust_${this.nextId++}`;
    this.animationSystem.play(id, 'dust_0', 'dust');
    this.particles.push({ id, sprite, timer: 0 });
  }

  update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.timer += dt;

      const tex = this.animationSystem.update(p.id, dt);
      if (tex) p.sprite.texture = tex;

      if (p.timer >= DUST_DURATION) {
        p.sprite.parent?.removeChild(p.sprite);
        this.particles.splice(i, 1);
      }
    }
  }

  clearAll() {
    for (const p of this.particles) {
      p.sprite.parent?.removeChild(p.sprite);
    }
    this.particles = [];
  }
}
