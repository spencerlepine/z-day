/**
 * DustSystem — transient dust-puff impact effects for bullet hits.
 *
 * When a ranged hitscan ray terminates (wall hit or max range), a short
 * one-shot dust animation is spawned at the impact point. The effect plays
 * once then auto-removes. All particles live in world space.
 */
import { Container } from 'pixi.js';
import { AnimationSystem } from './AnimationSystem';
import { EffectSystem } from './EffectSystem';

export class DustSystem extends EffectSystem {
  private worldContainer: Container;
  private effectsLayer: Container | null = null;

  constructor(worldContainer: Container, animationSystem: AnimationSystem) {
    super(animationSystem, {
      sheetName: 'dust',
      sheetPath: '/sprites/effects/dust.json',
      animationName: 'dust_0',
      duration: 0.48,
      spread: 2,
    });
    this.worldContainer = worldContainer;
  }

  setEffectsLayer(effectsLayer: Container) {
    this.effectsLayer = effectsLayer;
  }

  spawn(x: number, y: number) {
    this.spawnEffect(x, y, this.effectsLayer ?? this.worldContainer);
  }
}
