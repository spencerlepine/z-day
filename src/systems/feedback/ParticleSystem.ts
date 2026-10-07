/**
 * ParticleSystem — the weapon trails: rocket smoke, flare sparks, the flamethrower's flame and the
 * extinguisher's powder. One system for every trail sheet; callers name a `VfxEffect` and a point.
 *
 * **Purely visual.** A particle has no hitbox and does nothing; damage, walls and the slow come
 * from the weapon's own hit logic. Each one plays its sheet once — the art shrinks and breaks up,
 * and the last frame is empty, so no alpha tween — then goes back to the pool.
 *
 * - **Pooled and capped** (`ParticlePool`, `PARTICLE_CAP`): sprites are recycled, never allocated
 *   per particle, and at the cap the oldest live particle is reused rather than a frame stalling.
 * - **Own clock per particle** (`frameIndexAt`), not an `AnimationSystem` state: a pooled sprite
 *   has no lasting identity, and hundreds of states would just be churn.
 * - **A random variant row** per particle and a small random offset; never rotated or tinted (the
 *   art is radially symmetric, with fixed alpha levels), always at integer scale.
 * - **Drift:** a particle can be launched with a velocity that decays under its effect's drag and
 *   stops after `maxTravel` px — so a flame drifts forward and slows but never passes the wall
 *   its ray stopped at; smoke and sparks are launched still and stay put.
 *
 * Draws on the ground effects layer, like the dust and the fire. Emission timing (by distance for
 * projectiles, by rate for sprays) is the caller's, through `Emitters.ts`. Transient: cleared on
 * chunk transition, never persisted. All timing is `dt`-driven.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { VFX_SHEET_PATHS, VfxEffect } from '../../entities/VfxEffect';
import type { AnimationSet, AnimationSystem } from '../render/AnimationSystem';
import { frameIndexAt, setFps } from '../render/SheetFrames';
import { launchSpeedFor } from './Emitters';
import { ParticlePool } from './ParticlePool';
import { cosmeticRandom } from '../../Rng';

/**
 * Hard cap on live particles across every trail. A held flamethrower runs ~45, a rocket ~50;
 * the cap leaves room for several at once and bounds the worst case.
 */
export const PARTICLE_CAP = 400;

/** The sheets this system draws — every one a trail particle with variant rows. */
const TRAIL_EFFECTS: VfxEffect[] = [
  VfxEffect.ROCKET_SMOKE,
  VfxEffect.FLARE_TRAIL,
  VfxEffect.FLAME_PARTICLE,
  VfxEffect.EXTINGUISHER_PUFF,
  VfxEffect.SMASH_WOOD,
  VfxEffect.SMASH_METAL,
  VfxEffect.SMASH_CARDBOARD,
  VfxEffect.MOVE_DUST,
  VfxEffect.MOVE_DASH_TRAIL,
  VfxEffect.MOVE_ROLL_BURST,
  VfxEffect.COMBAT_MELEE_HIT,
  VfxEffect.COMBAT_BULLET_IMPACT,
  VfxEffect.COMBAT_MUZZLE_FLASH,
  VfxEffect.POISON_BALL_DRIP,
];

/**
 * How each trail behaves once emitted: `jitter` is the max random offset (px, per axis) from the
 * emit point, `drag` the per-second decay of a launched particle's speed (0 = it keeps its speed),
 * `alpha` the sprite opacity (default 1) and `fpsScale` a playback-speed multiplier (shorter life).
 */
const TRAIL_STYLE: Record<string, { jitter: number; drag: number; alpha?: number; fpsScale?: number }> = {
  [VfxEffect.ROCKET_SMOKE]: { jitter: 1, drag: 0 },
  [VfxEffect.FLARE_TRAIL]: { jitter: 1, drag: 0 },
  // Flame keeps rolling forward and slows; powder fans and stalls sooner.
  [VfxEffect.FLAME_PARTICLE]: { jitter: 1.5, drag: 2.5 },
  [VfxEffect.EXTINGUISHER_PUFF]: { jitter: 2, drag: 3.5 },
  // A smashed object bursts from its own centre; the debris arcs are baked into the sheet.
  [VfxEffect.SMASH_WOOD]: { jitter: 1, drag: 0 },
  [VfxEffect.SMASH_METAL]: { jitter: 1, drag: 0 },
  [VfxEffect.SMASH_CARDBOARD]: { jitter: 1, drag: 0 },
  // Movement dust sits where the feet were: a hair of jitter, never launched.
  [VfxEffect.MOVE_DUST]: { jitter: 1, drag: 0, alpha: 0.55, fpsScale: 1.5 },
  [VfxEffect.MOVE_DASH_TRAIL]: { jitter: 1, drag: 0, alpha: 0.55, fpsScale: 1.5 },
  [VfxEffect.MOVE_ROLL_BURST]: { jitter: 0, drag: 0 },
  // Combat hits land exactly where the blow or round did.
  [VfxEffect.COMBAT_MELEE_HIT]: { jitter: 2, drag: 0 },
  [VfxEffect.COMBAT_BULLET_IMPACT]: { jitter: 1, drag: 0 },
  [VfxEffect.COMBAT_MUZZLE_FLASH]: { jitter: 0, drag: 0 },
  // Sludge shed in flight stays where it fell off the ball.
  [VfxEffect.POISON_BALL_DRIP]: { jitter: 1, drag: 0 },
};

export interface EmitOptions {
  /** Launch velocity, px/s. Absent = the particle stays where it was emitted. */
  vx?: number;
  vy?: number;
  /** Px the particle may drift before it stops — where the weapon's ray ended. */
  maxTravel?: number;
}

interface Particle {
  sprite: Sprite;
  set: AnimationSet | null;
  anim: string;
  frameCount: number;
  fps: number;
  elapsed: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  travel: number;
  maxTravel: number;
  done: boolean;
}

/** A loaded trail sheet: its set and the animation name of each variant row. */
interface TrailSheet {
  set: AnimationSet;
  variants: string[];
}

export class ParticleSystem {
  private layer: Container;
  private animationSystem: AnimationSystem;
  private sheets = new Map<VfxEffect, TrailSheet>();
  private pool: ParticlePool<Particle>;

  constructor(layer: Container, animationSystem: AnimationSystem) {
    this.layer = layer;
    this.animationSystem = animationSystem;
    this.pool = new ParticlePool<Particle>(PARTICLE_CAP, () => ({
      sprite: new Sprite(Texture.EMPTY),
      set: null, anim: '', frameCount: 0, fps: 0, elapsed: 0,
      x: 0, y: 0, vx: 0, vy: 0, drag: 0, travel: 0, maxTravel: Infinity, done: true,
    }));
  }

  /** Loads every trail sheet. Each is independent: a missing one only silences that trail. */
  async init() {
    await Promise.all(TRAIL_EFFECTS.map((effect) =>
      this.animationSystem.load(effect, VFX_SHEET_PATHS[effect])
        .then(() => {
          const set = this.animationSystem.getSet(effect);
          if (!set) return;
          const variants = Object.keys(set.frameCounts).filter((anim) => anim.startsWith(`${effect}_`)).sort();
          this.sheets.set(effect, { set, variants: variants.length > 0 ? variants : [effect] });
        })
        .catch(() => { /* cosmetic — the trail just isn't drawn */ })));
  }

  /** Live particles — for the perf harness and the cap check. */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** Drops one particle of `effect` at (x, y). A no-op until its sheet has loaded. */
  emit(effect: VfxEffect, x: number, y: number, opts: EmitOptions = {}) {
    const sheet = this.sheets.get(effect);
    if (!sheet) return;
    const style = TRAIL_STYLE[effect] ?? { jitter: 0, drag: 0 };
    const { item: p } = this.pool.acquire();

    p.set = sheet.set;
    p.anim = sheet.variants[Math.floor(cosmeticRandom() * sheet.variants.length)];
    p.frameCount = sheet.set.frameCounts[p.anim] ?? 0;
    p.fps = setFps(sheet.set) * (style.fpsScale ?? 1);
    p.elapsed = 0;
    p.x = x + (cosmeticRandom() * 2 - 1) * style.jitter;
    p.y = y + (cosmeticRandom() * 2 - 1) * style.jitter;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.drag = style.drag;
    p.travel = 0;
    p.maxTravel = opts.maxTravel ?? Infinity;
    p.done = false;

    const sprite = p.sprite;
    sprite.texture = sheet.set.textures[`${p.anim}_0`] ?? Texture.EMPTY;
    const anchor = sheet.set.anchor ?? { x: 0.5, y: 0.5 };
    sprite.anchor.set(anchor.x, anchor.y);
    sprite.position.set(p.x, p.y);
    sprite.alpha = style.alpha ?? 1;
    sprite.visible = true;
    // A transition empties the effects layer wholesale, so a recycled sprite may have lost it.
    if (sprite.parent !== this.layer) this.layer.addChild(sprite);
  }

  /**
   * Drops one stream particle (a spray) at (x, y), launched along the unit (dirX, dirY) fast
   * enough to drift `distance` px over its lifetime under its effect's drag, and never further.
   */
  emitStream(effect: VfxEffect, x: number, y: number, dirX: number, dirY: number, distance: number) {
    const sheet = this.sheets.get(effect);
    if (!sheet) return;
    const lifetime = (sheet.set.frameCounts[sheet.variants[0]] ?? 0) / setFps(sheet.set);
    const speed = launchSpeedFor(distance, lifetime, TRAIL_STYLE[effect]?.drag ?? 0);
    this.emit(effect, x, y, { vx: dirX * speed, vy: dirY * speed, maxTravel: distance });
  }

  /** Advances, drifts and retires every particle. */
  update(dt: number) {
    if (this.pool.liveCount === 0) return;
    for (const p of this.pool.items) {
      p.elapsed += dt;
      const frame = frameIndexAt(p.frameCount, p.fps, p.elapsed, false);
      if (frame === null || !p.set) {
        p.done = true;
        p.sprite.visible = false;
        continue;
      }
      if ((p.vx !== 0 || p.vy !== 0) && p.travel < p.maxTravel) {
        let sx = p.vx * dt;
        let sy = p.vy * dt;
        const step = Math.hypot(sx, sy);
        if (p.travel + step > p.maxTravel) {
          const k = (p.maxTravel - p.travel) / step;
          sx *= k;
          sy *= k;
        }
        p.x += sx;
        p.y += sy;
        p.travel += Math.hypot(sx, sy);
        if (p.drag > 0) {
          const decay = Math.exp(-p.drag * dt);
          p.vx *= decay;
          p.vy *= decay;
        }
        p.sprite.position.set(p.x, p.y);
      }
      const tex = p.set.textures[`${p.anim}_${frame}`];
      if (tex) p.sprite.texture = tex;
    }
    this.pool.releaseWhere((p) => p.done);
  }

  /** Every particle gone — chunk transition, resume, new game. */
  clearAll() {
    for (const p of this.pool.items) {
      p.done = true;
      p.sprite.visible = false;
    }
    this.pool.releaseAll();
  }
}
