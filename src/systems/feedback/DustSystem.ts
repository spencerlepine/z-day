/**
 * DustSystem — transient dust-puff impact effects for bullet hits.
 *
 * When a ranged hitscan ray terminates (wall hit or max range), a short
 * one-shot dust animation is spawned at the impact point. The effect plays
 * once then auto-removes. All particles live in world space.
 */
import { Container } from 'pixi.js';
import { AnimationSystem } from '../render/AnimationSystem';
import { EffectSystem } from './EffectSystem';

/** Seconds a dust puff is visible, and pixel radius it's randomly offset within. */
const DUST_DURATION = 0.48;
const DUST_SPREAD = 2;

export class DustSystem extends EffectSystem {
  private worldContainer: Container;
  private effectsLayer: Container | null = null;

  constructor(worldContainer: Container, animationSystem: AnimationSystem) {
    super(animationSystem, {
      sheetName: 'dust',
      sheetPath: '/sprites/effects/dust.json',
      animationName: 'dust_0',
      duration: DUST_DURATION,
      spread: DUST_SPREAD,
    });
    this.worldContainer = worldContainer;
  }

  /** Ground-level layer so puffs render beneath walls; falls back to the world container. */
  setEffectsLayer(effectsLayer: Container) {
    this.effectsLayer = effectsLayer;
  }

  /** Spawns a dust puff at a bullet impact point. */
  spawn(x: number, y: number) {
    this.spawnEffect(x, y, this.effectsLayer ?? this.worldContainer);
  }
}
