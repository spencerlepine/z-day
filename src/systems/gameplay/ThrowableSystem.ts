/**
 * ThrowableSystem — manages grenade and molotov entities, plus the blasts of world
 * explosives that nothing throws (see `detonateAt`).
 *
 * Handles projectile flight, wall collision, fuse timers, fire zones, and explosion
 * effects. All throwable entities are transient (destroyed on chunk transition).
 *
 * Each throwable runs a state machine:
 *  - grenade: flying → fuse (blinking) → exploding
 *  - molotov: flying → burning (damage ticks over a duration) → done
 *  - rocket: flying flat → exploding (on contact, a wall, or its target point)
 *  - flare: flying → burning (no ticks — it just lies there for its duration) → done
 *
 * Blasts and fire are indiscriminate: they damage the player as readily as enemies,
 * so throwables carry real risk at close range. Explosives also damage interactables,
 * ignoring the `minState` cap that limits ordinary player interaction.
 *
 * Per-throwable stats come from ITEM_REGISTRY metadata; THROWABLE_DEFAULTS below is
 * only a fallback.
 *
 * Visuals are data too: a round's `_trailParticle` is emitted from its tail in flight (through
 * `ParticleSystem`), its `_explosionEffect` plays once at native size where it goes off (default
 * `grenade-explosion`), a `_groundEffect` replaces its sprite while it lies burning (the flare),
 * and a burn zone with a radius is covered in `molotov-fire` flames (`FireLayout`). Effects that
 * start on a random frame keep their own clock (`frameIndexAt`); the explosion uses an
 * `AnimationSystem` state, released with the entity.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { CAMERA_SHAKE_DURATION, CAMERA_SHAKE_INTENSITY, debugRuntime, TILE_SIZE } from '../../constants';
import { ThrowType } from '../../entities/items/ItemRegistry';
import { DamageType, DEFAULT_DAMAGE_TYPE } from '../../entities/traits/DamageType';
import { applyDebuff, type DebuffApplication } from '../../entities/traits/Debuffs';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import { AnimationSystem } from '../render/AnimationSystem';
import { DustSystem } from '../feedback/DustSystem';
import { EnemySystem } from '../actors/EnemySystem';
import { InteractableSystem } from './InteractableSystem';
import { MapSystem } from '../world/MapSystem';
// Type-only: only the type is needed, so the throwable path doesn't pull in PlacingSystem
// and the DOM modules behind it.
import type { PlacingSystem } from './PlacingSystem';
import type { DeerSystem } from '../actors/DeerSystem';
import type { DogSystem } from '../actors/DogSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { spriteAtlas } from '../render/SpriteAtlas';
import { blastWarningFrame } from '../render/BlastWarningRing';
import { frameIndexAt, setFps } from '../render/SheetFrames';
import { VFX_SHEET_PATHS, VfxEffect } from '../../entities/VfxEffect';
import { DistanceEmitter } from '../feedback/Emitters';
import type { ParticleSystem } from '../feedback/ParticleSystem';
import { fireLayout } from './FireLayout';
import { advanceFlatFlight, advanceLinger, FlatFlightResult, type FlatWobble, type WobbleWave } from './ProjectileFlight';
import { cosmeticRandom, simRandom } from '../../Rng';

const SOUNDS = {
  explosion: '/sfx/explosives/explosion.ogg',
  glassBreak: '/sfx/explosives/glass-shatter.ogg',
  fireCrackle: '/sfx/explosives/fire-crackle.ogg',
  throwWhoosh: '/sfx/melee/throw.ogg',
  /** An IMPACT throwable (the potato) landing — on dirt or on whoever it hit. */
  impactThud: '/sfx/items/potato-thud.ogg',
  /** Any throwable lost in water. */
  splash: '/sfx/world/splash-small.ogg',
};

/** ± rate jitter on the landing thud and splash, which repeat often in a potato fight. */
/** Kill source for a blast an enemy threw; the AI's fitness doesn't credit it to the player. */
const HOSTILE_SOURCE = 'enemy_throw';

const LANDING_PITCH_VARIATION = 0.1;

/**
 * Fallback stats used when an item definition omits them. The real values live in
 * ITEM_REGISTRY metadata per throwable; these only guard against a malformed def.
 * Radii and range are in tiles, durations in seconds.
 */
const THROWABLE_DEFAULTS = {
  grenadeFuseTimer: 1.5,
  grenadeBlastRadius: 2.0,
  grenadeDamage: 50,
  molotovBurnRadius: 1.5,
  molotovBurnDuration: 2.0,
  molotovBurnTickRate: 0.3,
  molotovDamage: 15,
  throwRange: 5,
  throwSpeed: 15,
};

/**
 * Size (px) of an in-flight projectile sprite drawn from its inventory icon. A round with a
 * `_projectileSprite` is drawn at that frame's native size instead (see `createEntity`).
 */
const PROJECTILE_SIZE = 8;

/** Fallback burn time (seconds) of a flare whose item omits `_burnDuration`. */
const DEFAULT_FLARE_BURN_DURATION = 9;

/** Px of flight between trail particles — under a particle's width, so the line reads unbroken. */
const TRAIL_SPACING_PX = 3;

/**
 * Molotov flames: a random cluster of 3–4 (`fireLayout`) within `FLAME_SPREAD_PX` of the landing
 * point, at least `FLAME_MIN_GAP_PX` apart. Each flame's art is ~16x11, so the burn reads as a
 * low, patchy ~24x20 px fire on the ground — smaller than the damage radius on purpose. They go
 * out from the edge inward over the burn's last `FIRE_FADE_SECONDS`.
 */
const FLAME_COUNT_MIN = 3;
const FLAME_COUNT_MAX = 4;
const FLAME_SPREAD_PX = 5;
const FLAME_MIN_GAP_PX = 4;
const FIRE_FADE_SECONDS = 0.4;

/** The sheets this system plays itself — the blasts and what lies burning on the ground. */
const OWN_EFFECTS: VfxEffect[] = [
  VfxEffect.GRENADE_EXPLOSION,
  VfxEffect.ROCKET_EXPLOSION,
  VfxEffect.MOLOTOV_FIRE,
  VfxEffect.FLARE_BURN,
  VfxEffect.POISON_BALL_SPLASH,
];

/**
 * Every throwable collides with the world as an 8x8 AABB centered on its position,
 * so it stops against a wall instead of sliding a pixel inside one. Deliberately
 * hard-coded rather than per-item tuning — all throwables behave the same.
 */
export const THROWABLE_HITBOX = 8;

/** Minimum clearance (px) kept between a landed throwable's box and a solid. */
const THROWABLE_WALL_CLEARANCE = 4;

/** Debug outline color for the throwable collision box. */
const DEBUG_HITBOX_COLOR = 0x00ffff;

/** Peak scale multiplier at the midpoint of the arc (simulates height). */
const ARC_PEAK_SCALE = 1.6;

/**
 * How much of its speed a projectile has shed by the moment it lands (0 = none, 1 = stops
 * dead). Only shapes the *feel* of the flight — the landing point is fixed by `maxDist`,
 * so changing this changes flight time, never where the throw ends up.
 */
const FLIGHT_DECELERATION = 0.65;
/** A rocket's sideways weave: two sines of `amp` px, `wavelength` px long; each shot rolls a random phase and ±`jitter` on amp/wavelength. */
const ROCKET_WOBBLE_WAVES = [
  { amp: 3, wavelength: 90 },
  { amp: 1.5, wavelength: 37 },
];
const ROCKET_WOBBLE_JITTER = 0.25;

/** Shadow ellipse dimensions at rest. */
const SHADOW_WIDTH = 6;
const SHADOW_HEIGHT = 3;
const SHADOW_ALPHA = 0.35;

/**
 * Seconds a blast entity lives when its explosion sheet hasn't loaded — the damage has already
 * landed; this only keeps the entity's debug radius up for a beat. A loaded sheet ends the blast
 * when its one-shot animation does.
 */
const EXPLOSION_DURATION = 0.6;

/**
 * ±fraction each blast is re-pitched by, so a string of grenades doesn't sound like the
 * same clip retriggered. Small on purpose — enough to break the repetition, not enough to
 * make a grenade sound like a different weapon.
 */
const EXPLOSION_PITCH_VARIATION = 0.12;

/** Blink rate (radians/sec) of the grenade fuse indicator. */
const FUSE_BLINK_RATE = 12;

/** Alpha the sprite dims to on the "off" half of a blink. */
const FUSE_BLINK_DIM_ALPHA = 0.4;

/** Fallback tint colors used until each throwable's real sprite loads. */
const FALLBACK_TINTS = {
  grenade: 0x556633,
  molotov: 0xcc6600,
  /** Anything with no art of its own — a cook-off blast has no projectile sprite. */
  other: 0x444444,
};

/** Debug radius outline colors per throwable state. */
const DEBUG_RADIUS_COLORS = {
  grenadeBlast: 0xff4400,
  molotovBurn: 0xff6600,
  /** Radius of a blast that is going off right now, drawn for the whole animation. */
  detonation: 0xffff00,
};

/**
 * Seconds a cooked-off container waits before it actually goes off, interpolated by its
 * distance from the blast that claimed it: a container at the trigger's feet fires at MIN,
 * one at the rim of the blast at MAX. Without this the whole chain resolves on one frame and
 * reads as a single bang; with it the cascade travels outward from the trigger. The
 * container is still removed from the world the instant the first blast reaches it, so the
 * delay can't let anything detonate twice.
 */
const CHAIN_DELAY_MIN = 0.1;
const CHAIN_DELAY_MAX = 0.3;

/** A cook-off that has been claimed and is counting down to its blast. */
interface PendingBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
  delay: number;
  /** Set off, directly or down the chain, by an enemy's blast. */
  hostile: boolean;
}

enum ThrowableState {
  FLYING = 'flying',
  FUSE = 'fuse',
  BURNING = 'burning',
  EXPLODING = 'exploding',
  DONE = 'done',
}

interface ThrowableEntity {
  id: string;
  throwType: ThrowType;
  /** Thrown by an enemy ability, not the player; its kills report `HOSTILE_SOURCE` so the AI contract can tell them apart. */
  hostile: boolean;
  state: ThrowableState;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  dirX: number;
  dirY: number;
  speed: number;
  distTraveled: number;
  maxDist: number;
  sprite: Sprite;
  timer: number;
  damage: number;
  /** What kind of harm the blast (or each burn tick) deals — see DamageType.ts. */
  damageType: DamageType;
  /**
   * The affliction this leaves on whatever it damages, or null for a clean weapon. Carried from
   * the item's `_debuff`, so the molotov's lingering burn and a gas grenade's cloud are data.
   */
  debuff: DebuffApplication | null;
  blastRadius: number;
  burnRadius: number;
  burnDuration: number;
  burnTickRate: number;
  burnTickTimer: number;
  fuseTimer: number;
  isExplosive: boolean;
  debugCircle: Graphics | null;
  debugHitbox: Graphics | null;
  shadow: Graphics | null;
  /** The pulsing `BlastWarningRing` where it will go off — a grenade's fuse, a rocket's target. */
  warningRing: Sprite | null;
  /** `_hideWarningRing` — opts a grenade out of the landing-spot ring. */
  hideWarningRing: boolean;
  baseScale: number;
  /** A rocket's sideways weave off its line (see `ProjectileFlight`); absent for everything else. */
  wobble?: FlatWobble;
  /**
   * Drawn from a `_projectileSprite` frame at native size, centre-anchored and turned to its
   * heading — never resized by the arc or the landing, unlike the 8x8 icon path.
   */
  nativeSprite: boolean;
  /** The `_trailParticle` it leaves in flight, and the emitter spacing it by distance. */
  trail: { effect: VfxEffect; emitter: DistanceEmitter } | null;
  /** The sheet its blast plays — `_explosionEffect`, else the grenade's. */
  explosionEffect: VfxEffect;
  /** Its blast's sound (`_explosionSound`) and camera shake (`_shakeIntensity` / `_shakeDuration`). */
  explosionSound: string;
  shake: { intensity: number; duration: number };
  /** Seconds the warning ring outlasts the blast (`_impactLingerSeconds`); 0 clears it on detonation. */
  ringLinger: number;
  /** The `_groundEffect` drawn in place of its sprite while it lies burning, or null. */
  groundEffect: VfxEffect | null;
  /** Random first frame of the ground effect, so two flares don't flicker in step. */
  groundStartFrame: number;
  /** A burn zone's flames: each sprite, its random first frame, and when (timer s) it goes out. */
  flames: Array<{ sprite: Sprite; startFrame: number; endAt: number }>;
}

export class ThrowableSystem {
  private entities: ThrowableEntity[] = [];
  private pendingBlasts: PendingBlast[] = [];
  private worldContainer: Container;
  private effectsLayer: Container | null = null;
  private mapSystem: MapSystem;
  private collisionWorld: CollisionWorld;
  private enemySystem: EnemySystem;
  private soundSystem: SoundSystem;
  private animationSystem: AnimationSystem;
  private dustSystem: DustSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;
  private placingSystem: PlacingSystem | null = null;
  private dogSystem: DogSystem | null = null;
  private deerSystem: DeerSystem | null = null;
  private camera: Camera | null = null;
  private nextId = 0;
  private particleSystem: ParticleSystem | null = null;
  /** Which of `OWN_EFFECTS` loaded; a missing one only drops that visual. */
  private loadedEffects = new Set<VfxEffect>();

  constructor(
    worldContainer: Container,
    mapSystem: MapSystem,
    collisionWorld: CollisionWorld,
    enemySystem: EnemySystem,
    soundSystem: SoundSystem,
    animationSystem: AnimationSystem,
  ) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.collisionWorld = collisionWorld;
    this.enemySystem = enemySystem;
    this.soundSystem = soundSystem;
    this.animationSystem = animationSystem;
  }

  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  setInteractableSystem(interactableSystem: InteractableSystem) {
    this.interactableSystem = interactableSystem;
  }

  /** Needed so blasts can cook off placed fuel containers. */
  setPlacingSystem(placingSystem: PlacingSystem) {
    this.placingSystem = placingSystem;
  }

  /** Blasts and burning ground hurt dogs; nothing else the player throws or fires does. */
  setDogSystem(dogSystem: DogSystem) {
    this.dogSystem = dogSystem;
  }

  /** Deer are caught by everything that catches an enemy — see `damageEnemiesInRadius`. */
  setDeerSystem(deerSystem: DeerSystem) {
    this.deerSystem = deerSystem;
  }

  setCamera(camera: Camera) {
    this.camera = camera;
  }

  /** Draws the flight trails. */
  setParticleSystem(particleSystem: ParticleSystem) {
    this.particleSystem = particleSystem;
  }

  /**
   * Container drawn between the floor and the walls/buildings. Effect sprites
   * (molotov fire, explosions) are reparented here so they render below walls,
   * chests and enemies but above the ground tiles.
   */
  setEffectsLayer(effectsLayer: Container) {
    this.effectsLayer = effectsLayer;
  }

  async init() {
    // Concurrent, but each keeps its own catch: one missing sheet must not cost the others
    // their animation, so this can't collapse into a single `Promise.all` with one handler.
    await Promise.all(OWN_EFFECTS.map((effect) =>
      this.animationSystem.load(effect, VFX_SHEET_PATHS[effect])
        .then(() => { this.loadedEffects.add(effect); })
        .catch(() => { /* fallback to no visual */ })));
  }

  /** Throws a grenade toward a point; it detonates on a fuse timer after landing. */
  spawnGrenade(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.GRENADE, fromX, fromY, toX, toY, meta);
    entity.fuseTimer = meta._fuseTimer ?? THROWABLE_DEFAULTS.grenadeFuseTimer;
    entity.blastRadius = (meta._blastRadius ?? THROWABLE_DEFAULTS.grenadeBlastRadius) * TILE_SIZE;
    entity.damage = meta.attackStat ?? THROWABLE_DEFAULTS.grenadeDamage;
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  /** Throws a molotov toward a point; it shatters into a timed fire zone on landing. */
  spawnMolotov(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.MOLOTOV, fromX, fromY, toX, toY, meta);
    entity.burnRadius = (meta._burnRadius ?? THROWABLE_DEFAULTS.molotovBurnRadius) * TILE_SIZE;
    entity.burnDuration = meta._burnDuration ?? THROWABLE_DEFAULTS.molotovBurnDuration;
    entity.burnTickRate = meta._burnTickRate ?? THROWABLE_DEFAULTS.molotovBurnTickRate;
    entity.damage = meta.attackStat ?? THROWABLE_DEFAULTS.molotovDamage;
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  /**
   * Launches an impact round (potato) toward a point; it damages enemies around where
   * it lands and is spent — no fuse, no blast, no fire. `_impactRadius` (tiles) is the
   * hit radius; kept in `blastRadius` on the entity, but `isExplosive` stays false so
   * nothing chains or damages interactables.
   */
  spawnImpact(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.IMPACT, fromX, fromY, toX, toY, meta);
    entity.blastRadius = (meta._impactRadius ?? 1.0) * TILE_SIZE;
    entity.damage = meta.attackStat ?? 0;
    this.soundSystem.play(meta._throwSound ?? SOUNDS.throwWhoosh);
  }

  /**
   * Fires a rocket toward a point: it flies flat, with no arc, shadow or landing scatter, and goes
   * off through `explode` on the first enemy, wall or collider it touches, or on reaching the point.
   */
  spawnRocket(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.ROCKET, fromX, fromY, toX, toY, meta);
    entity.blastRadius = (meta._blastRadius ?? THROWABLE_DEFAULTS.grenadeBlastRadius) * TILE_SIZE;
    entity.damage = meta.attackStat ?? THROWABLE_DEFAULTS.grenadeDamage;
    entity.isExplosive = true;
    // Flat: it is never off the ground, so no shadow, and it flies to the exact point it was aimed at.
    if (entity.shadow) { entity.shadow.parent?.removeChild(entity.shadow); entity.shadow = null; }
    entity.targetX = fromX + entity.dirX * entity.maxDist;
    entity.targetY = fromY + entity.dirY * entity.maxDist;
    const roll = ({ amp, wavelength }: { amp: number; wavelength: number }): WobbleWave => {
      const jitter = () => 1 + (cosmeticRandom() * 2 - 1) * ROCKET_WOBBLE_JITTER;
      return { amp: amp * (meta._wobbleScale ?? 1) * jitter(), freq: (2 * Math.PI) / (wavelength * jitter()), phase: cosmeticRandom() * 2 * Math.PI };
    };
    entity.wobble = { baseX: fromX, baseY: fromY, waves: [roll(ROCKET_WOBBLE_WAVES[0]), roll(ROCKET_WOBBLE_WAVES[1])] };
    this.showWarningRing(entity, entity.targetX, entity.targetY);
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  /** Throws a flare toward a point; it arcs, lands, and lies burning for `_burnDuration` seconds. */
  spawnFlare(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.FLARE, fromX, fromY, toX, toY, meta);
    entity.burnDuration = meta._burnDuration ?? DEFAULT_FLARE_BURN_DURATION;
    // No ticks: a flare does no damage. The linger is the molotov's, with nothing to deal.
    entity.burnTickRate = 0;
    entity.damage = 0;
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  /**
   * Detonates a blast that no thrown weapon owns — a fuel can cooking off, a placed C4
   * charge triggered by proximity, and the hook any future world explosive should call
   * instead of reimplementing a blast. Damage and the chain sweep land immediately; the
   * explosion animation plays out as its own transient entity. `blastRadius` is in pixels,
   * matching the entity field of the same name.
   */
  detonateAt(x: number, y: number, blastRadius: number, damage: number, hostile = false) {
    const entity = this.createEntity(ThrowType.CHAIN_BLAST, x, y, x, y, {});
    entity.speed = 0;
    entity.hostile = hostile;
    entity.blastRadius = blastRadius;
    entity.damage = damage;
    entity.isExplosive = true;
    // Nothing is in flight, so the arc shadow would just sit under the fireball.
    if (entity.shadow) { entity.shadow.parent?.removeChild(entity.shadow); entity.shadow = null; }
    this.explode(entity);
  }

  /**
   * Claims every placed fuel container inside a blast and queues its cook-off.
   *
   * The claim is immediate but the blast is not: containers are consumed the moment the
   * first blast reaches them (see `PlacingSystem.detonateInBlast`), then each fires on a
   * delay scaled by how far it sits from the trigger, so the cascade ripples outward like a
   * shockwave instead of landing as one flat bang. Scaling by distance rather than by rank
   * keeps the whole round inside the delay window no matter how many containers it caught.
   * Because the claim happens up front, a container can never be set off twice — two
   * grenades landing half a second apart blow one can once, and a single grenade covering
   * two cans yields `Grenade1 -> Can1, Can2` with no `Can1 -> Can2` double-up. The cascade
   * also terminates for that reason: every pass permanently removes what it claims.
   */
  private triggerChainBlasts(x: number, y: number, radius: number, hostile: boolean) {
    if (radius <= 0 || !this.placingSystem) return;
    for (const blast of this.placingSystem.detonateInBlast(x, y, radius)) {
      // Anything the sweep returned is inside `radius`, so this is already 0..1.
      const distanceFraction = Math.hypot(blast.x - x, blast.y - y) / radius;
      this.pendingBlasts.push({
        ...blast,
        hostile,
        delay: CHAIN_DELAY_MIN + distanceFraction * (CHAIN_DELAY_MAX - CHAIN_DELAY_MIN),
      });
    }
  }

  /**
   * Trigger for gunfire: detonates a shootable container at a bullet's impact point and
   * reports whether one was there, so the shooter can stop its ray at the tank.
   *
   * The blast is queued on the same short fuse as a cook-off rather than fired inline, which
   * is deliberate — a hitscan ray is mid-march when this is called, and detonating
   * synchronously would kill enemies out from under the indices it has already collected.
   */
  tryShootDetonate(x: number, y: number): boolean {
    const blast = this.placingSystem?.claimShootableAt(x, y);
    if (!blast) return false;
    this.pendingBlasts.push({ ...blast, delay: CHAIN_DELAY_MIN, hostile: false });
    return true;
  }

  /** Fires queued cook-offs as their delays expire; each may queue further blasts. */
  private updatePendingBlasts(dt: number) {
    for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
      const pending = this.pendingBlasts[i];
      pending.delay -= dt;
      if (pending.delay > 0) continue;
      this.pendingBlasts.splice(i, 1);
      this.detonateAt(pending.x, pending.y, pending.radius, pending.damage, pending.hostile);
    }
  }

  /** Advances every live throwable's state machine and reaps finished ones. */
  update(dt: number) {
    this.updatePendingBlasts(dt);

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];

      switch (e.state) {
        case ThrowableState.FLYING:
          this.updateFlying(e, dt);
          // After the move, including the frame it lands or goes off on, so the line reaches it.
          this.emitTrail(e);
          break;
        case ThrowableState.FUSE:
          this.updateFuse(e, dt);
          break;
        case ThrowableState.BURNING:
          this.updateBurning(e, dt);
          break;
        case ThrowableState.EXPLODING:
          this.updateExploding(e, dt);
          break;
        case ThrowableState.DONE:
          this.removeEntity(i);
          break;
      }
    }
  }

  /** Removes every throwable and its visuals — called on map transition. */
  clearAll() {
    for (const e of this.entities) this.releaseVisuals(e);
    this.entities = [];
    // A queued cook-off belongs to the map that spawned it — its container is already gone
    // from that map's store entry, so firing it after a transition would be a blast in the
    // wrong room.
    this.pendingBlasts = [];
  }

  private createEntity(
    throwType: ThrowType,
    fromX: number, fromY: number,
    toX: number, toY: number,
    meta: Record<string, any>,
  ): ThrowableEntity {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const maxRange = (meta._throwRange ?? THROWABLE_DEFAULTS.throwRange) * TILE_SIZE;
    const clampedDist = Math.min(dist, maxRange);

    let dirX = 0, dirY = 1;
    if (dist > 0) {
      dirX = dx / dist;
      dirY = dy / dist;
    }

    const sprite = new Sprite(Texture.WHITE);
    sprite.tint = throwType === ThrowType.GRENADE ? FALLBACK_TINTS.grenade
      : throwType === ThrowType.MOLOTOV ? FALLBACK_TINTS.molotov : FALLBACK_TINTS.other;
    // A `_projectileSprite` is drawn at its own size, centred and turned to the heading. Its
    // placeholder is sized through `scale`, not `width`/`height`: Pixi keeps an explicit width
    // across a texture swap, which would squash the real frame into the 8x8 placeholder box.
    const nativeSprite = typeof meta._projectileSprite === 'string';
    if (nativeSprite) {
      sprite.anchor.set(0.5);
      sprite.scale.set(PROJECTILE_SIZE);
      sprite.rotation = Math.atan2(dirY, dirX);
      sprite.x = fromX;
      sprite.y = fromY;
    } else {
      sprite.width = PROJECTILE_SIZE;
      sprite.height = PROJECTILE_SIZE;
      sprite.x = fromX - PROJECTILE_SIZE / 2;
      sprite.y = fromY - PROJECTILE_SIZE / 2;
    }
    this.worldContainer.addChild(sprite);

    if (!nativeSprite) this.loadItemSprite(meta._sprite, sprite);

    const landingOffsetX = (simRandom() - 0.5) * TILE_SIZE * 0.8;
    const landingOffsetY = (simRandom() - 0.5) * TILE_SIZE * 0.8;

    const id = `throwable_${this.nextId++}`;
    const entity: ThrowableEntity = {
      id,
      throwType,
      hostile: !!meta._hostile,
      state: ThrowableState.FLYING,
      x: fromX,
      y: fromY,
      targetX: fromX + dirX * clampedDist + landingOffsetX,
      targetY: fromY + dirY * clampedDist + landingOffsetY,
      dirX,
      dirY,
      speed: (meta._throwSpeed ?? THROWABLE_DEFAULTS.throwSpeed) * TILE_SIZE,
      distTraveled: 0,
      maxDist: clampedDist,
      sprite,
      timer: 0,
      damage: meta.attackStat ?? 0,
      // Carried from the item's metadata onto the projectile, so the blast and the burn ticks can
      // hand it to whichever damage call they reach. Absent means physical, which is every
      // throwable but the poison grenade.
      damageType: meta._damageType ?? DEFAULT_DAMAGE_TYPE,
      debuff: meta._debuff ?? null,
      blastRadius: 0,
      burnRadius: 0,
      burnDuration: 0,
      burnTickRate: 0,
      burnTickTimer: 0,
      fuseTimer: 0,
      isExplosive: !!meta._blastRadius,
      debugCircle: null,
      debugHitbox: null,
      shadow: null,
      warningRing: null,
      hideWarningRing: !!meta._hideWarningRing,
      baseScale: 1,
      nativeSprite,
      trail: meta._trailParticle ? { effect: meta._trailParticle, emitter: new DistanceEmitter(TRAIL_SPACING_PX) } : null,
      explosionEffect: meta._explosionEffect ?? VfxEffect.GRENADE_EXPLOSION,
      explosionSound: meta._explosionSound ?? SOUNDS.explosion,
      shake: {
        intensity: meta._shakeIntensity ?? CAMERA_SHAKE_INTENSITY,
        duration: meta._shakeDuration ?? CAMERA_SHAKE_DURATION,
      },
      ringLinger: meta._impactLingerSeconds ?? 0,
      groundEffect: meta._groundEffect ?? null,
      groundStartFrame: 0,
      flames: [],
    };
    if (nativeSprite) this.loadNativeSprite(meta._projectileSprite, entity);

    // Ground shadow rendered on the effects layer (above ground, below entities)
    const shadow = new Graphics();
    shadow.ellipse(0, 0, SHADOW_WIDTH / 2, SHADOW_HEIGHT / 2);
    shadow.fill({ color: 0x000000, alpha: SHADOW_ALPHA });
    shadow.x = fromX;
    shadow.y = fromY;
    if (this.effectsLayer) {
      this.effectsLayer.addChild(shadow);
    } else {
      this.worldContainer.addChild(shadow);
    }
    entity.shadow = shadow;
    entity.baseScale = 1;

    if (debugRuntime.overlayEnabled) this.showDebugHitbox(entity);

    this.entities.push(entity);
    return entity;
  }

  /**
   * Swaps in the item's real art. `width`/`height` are scale setters in Pixi, so the
   * scale left over from sizing the 1x1 placeholder has to be re-derived against the
   * new texture — item art is 1024px, so keeping it would render the projectile
   * thousands of pixels wide.
   */
  private async loadItemSprite(frameName: string | undefined, sprite: Sprite) {
    if (!frameName) return;
    const tex = await spriteAtlas.getTextureAsync(frameName);
    if (!tex) return;
    sprite.texture = tex;
    sprite.width = PROJECTILE_SIZE;
    sprite.height = PROJECTILE_SIZE;
  }

  /**
   * A `_projectileSprite` frame at its native size and aspect (`scale` 1 — integer, so pixel art
   * stays crisp). Ignored if the round has already gone off, so a late load can't put the rocket
   * back over its own explosion.
   */
  private async loadNativeSprite(frameName: string, e: ThrowableEntity) {
    const tex = await spriteAtlas.getTextureAsync(frameName);
    // Too late once it has gone off, or once a `_groundEffect` has taken over the sprite.
    const showing = e.state === ThrowableState.FLYING || (e.state === ThrowableState.BURNING && !e.groundEffect);
    if (!tex || !showing) return;
    e.sprite.texture = tex;
    e.sprite.tint = 0xffffff;
    e.sprite.scale.set(1);
  }

  /** Moves a projectile along its path with an arc effect and ease-out speed. */
  private updateFlying(e: ThrowableEntity, dt: number) {
    if (e.throwType === ThrowType.ROCKET) {
      this.updateRocket(e, dt);
      return;
    }
    // Ease-out: fast at start, decelerates toward landing. Kept shallow — a thrown object
    // barely loses horizontal speed in flight, and a strong ease-out reads as the grenade
    // running out of steam in mid-air.
    const t = e.distTraveled / e.maxDist;
    const easedSpeed = e.speed * (1 - t * t * FLIGHT_DECELERATION);
    const step = easedSpeed * dt;
    e.distTraveled += step;

    if (e.distTraveled >= e.maxDist) {
      this.settleAt(e, e.targetX, e.targetY);
      this.landArc(e);
      return;
    }

    const newX = e.x + e.dirX * step;
    const newY = e.y + e.dirY * step;

    // Hitbox collision: the 8x8 box hits the wall rather than the center point, so the
    // projectile stops short of the wall instead of resting a pixel inside it.
    if (this.isBoxSolid(newX, newY, THROWABLE_WALL_CLEARANCE)) {
      this.settleAt(e, newX, newY);
      this.landArc(e);
      return;
    }

    e.x = newX;
    e.y = newY;

    // Arc scale: peaks at midpoint (sin curve 0→π maps to 0→1→0)
    const progress = e.distTraveled / e.maxDist;
    const arcHeight = Math.sin(progress * Math.PI);
    const scale = 1 + (ARC_PEAK_SCALE - 1) * arcHeight;
    if (e.nativeSprite) {
      // Native-size art keeps its integer scale through the arc; the shadow alone sells the height.
      e.sprite.x = e.x;
      e.sprite.y = e.y;
    } else {
      // Sized in pixels, not via scale.set — the sprite's scale is relative to its texture
      // size, which differs between the 1x1 placeholder and the loaded item art.
      e.sprite.width = PROJECTILE_SIZE * scale;
      e.sprite.height = PROJECTILE_SIZE * scale;
      e.sprite.x = e.x - (PROJECTILE_SIZE * scale) / 2;
      e.sprite.y = e.y - (PROJECTILE_SIZE * scale) / 2;
    }

    // Shadow stays on the ground, moves linearly toward target
    if (e.shadow) {
      e.shadow.x = e.x;
      e.shadow.y = e.y;
      // Shadow shrinks as projectile rises, grows as it falls
      const shadowScale = 1 - arcHeight * 0.4;
      e.shadow.scale.set(shadowScale, shadowScale);
    }

    this.moveDebugHitbox(e);
  }

  /**
   * A rocket's frame of flat flight: constant speed, no arc, sub-stepped so it can't tunnel through
   * a zombie or a thin wall. Goes off on contact, against a solid, or at its target point.
   */
  private updateRocket(e: ThrowableEntity, dt: number) {
    const result = advanceFlatFlight(
      e, dt,
      (x, y) => this.isBoxSolid(x, y, 0),
      (x, y) => this.hasEnemyContact(x, y),
    );
    e.sprite.x = e.x;
    e.sprite.y = e.y;
    this.moveDebugHitbox(e);
    e.timer += dt;
    this.pulseWarningRing(e, e.distTraveled / e.maxDist);
    if (result === FlatFlightResult.FLYING) return;
    this.explode(e);
  }

  /**
   * Drops the round's `_trailParticle` every `TRAIL_SPACING_PX` along its path, from its tail —
   * half a native sprite's length behind its centre along the heading (the rocket's exhaust end).
   */
  private emitTrail(e: ThrowableEntity) {
    if (!e.trail || !this.particleSystem) return;
    const back = e.nativeSprite ? e.sprite.texture.width / 2 : 0;
    const ps = this.particleSystem;
    const effect = e.trail.effect;
    e.trail.emitter.moveTo(e.x - e.dirX * back, e.y - e.dirY * back, (x, y) => ps.emit(effect, x, y));
  }

  /** Whether any spawned enemy's (or deer's) body overlaps a flat projectile's hitbox centred on (x, y). */
  private hasEnemyContact(x: number, y: number): boolean {
    for (const enemy of this.enemySystem.getEnemies()) {
      if (enemy.isUntargetable) continue;
      if (this.touches(enemy, x, y)) return true;
    }
    return this.deerSystem?.getDeer().some((deer) => this.touches(deer, x, y)) ?? false;
  }

  private touches(body: { centerX: number; centerY: number; hitboxW: number }, x: number, y: number): boolean {
    const reach = THROWABLE_HITBOX / 2 + body.hitboxW / 2;
    const dx = body.centerX - x;
    const dy = body.centerY - y;
    return dx * dx + dy * dy <= reach * reach;
  }

  /**
   * Places a throwable at a landing point that keeps its 8x8 box clear of solids,
   * walking back along the throw ray a pixel at a time until nothing overlaps. Falls
   * back to the original point if even the throw origin is blocked.
   */
  private settleAt(e: ThrowableEntity, x: number, y: number) {
    e.x = x;
    e.y = y;
    if (!this.isBoxSolid(x, y, THROWABLE_WALL_CLEARANCE)) return;

    const maxBackstep = Math.ceil(e.distTraveled);
    for (let back = 1; back <= maxBackstep; back++) {
      const bx = x - e.dirX * back;
      const by = y - e.dirY * back;
      if (!this.isBoxSolid(bx, by, THROWABLE_WALL_CLEARANCE)) {
        e.x = bx;
        e.y = by;
        return;
      }
    }
  }

  /** Resets sprite scale and removes shadow on landing. */
  private landArc(e: ThrowableEntity) {
    // Native-size art lands as it flew, at its own size and heading.
    if (!e.nativeSprite) {
      e.sprite.width = PROJECTILE_SIZE;
      e.sprite.height = PROJECTILE_SIZE;
      e.sprite.anchor.set(0.5, 0.5);
      e.sprite.rotation = cosmeticRandom() * Math.PI * 2;
    }
    if (e.shadow) {
      e.shadow.parent?.removeChild(e.shadow);
      e.shadow = null;
    }
    this.land(e);
  }

  /** Transitions a landed projectile into its type-specific post-flight state. */
  private land(e: ThrowableEntity) {
    e.sprite.x = e.x;
    e.sprite.y = e.y;
    this.moveDebugHitbox(e);

    // Landed in water: the throwable is lost, with no fuse, no blast and no fire. Marked
    // DONE so the update loop reaps it, and hidden immediately so it isn't drawn floating
    // for the one frame before that. TODO-HUMAN-ADD-ART: ripple effect.
    if (this.collisionWorld.isLiquidAt(e.x, e.y)) {
      this.soundSystem.playAt(SOUNDS.splash, e.x, e.y, LANDING_PITCH_VARIATION);
      e.sprite.visible = false;
      e.state = ThrowableState.DONE;
      return;
    }

    this.dustSystem?.spawn(e.x, e.y);

    switch (e.throwType) {
      case ThrowType.IMPACT:
        // Hits on landing and is spent — the auto-aimed flight lands on the enemy's
        // center, so the impact radius only has to absorb the small landing scatter.
        this.soundSystem.playAt(SOUNDS.impactThud, e.x, e.y, LANDING_PITCH_VARIATION);
        this.applyImpactDamage(e);
        e.state = ThrowableState.DONE;
        break;
      case ThrowType.GRENADE:
        e.state = ThrowableState.FUSE;
        e.timer = 0;
        if (!e.hideWarningRing) this.showWarningRing(e, e.x, e.y);
        if (debugRuntime.overlayEnabled) this.showDebugRadius(e, e.blastRadius, DEBUG_RADIUS_COLORS.grenadeBlast);
        break;
      case ThrowType.MOLOTOV:
        e.state = ThrowableState.BURNING;
        e.timer = 0;
        e.burnTickTimer = 0;
        this.soundSystem.playAt(SOUNDS.glassBreak, e.x, e.y);
        if (debugRuntime.overlayEnabled) this.showDebugRadius(e, e.burnRadius, DEBUG_RADIUS_COLORS.molotovBurn);
        break;
      case ThrowType.FLARE:
        // The molotov's linger with no ticks: it lies where it fell until its duration runs out.
        e.state = ThrowableState.BURNING;
        e.timer = 0;
        e.burnTickTimer = 0;
        // Lies on the floor: under walls, chests and enemies, like the fire and the blasts.
        this.moveToEffectsLayer(e.sprite);
        break;
    }

    // What lies burning is drawn from data, whatever threw it: a `_groundEffect` replaces the
    // sprite (the flare's burn sheet, which has the stick in it), a burn radius gets flames.
    if (e.state === ThrowableState.BURNING) {
      if (e.groundEffect) this.startGroundEffect(e);
      else if (e.burnRadius > 0) this.startFlames(e);
    }
  }

  private updateFuse(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    // Blink the sprite while fuse is active
    e.sprite.alpha = Math.sin(e.timer * FUSE_BLINK_RATE) > 0 ? 1 : FUSE_BLINK_DIM_ALPHA;
    this.pulseWarningRing(e, e.timer / e.fuseTimer);

    if (e.timer >= e.fuseTimer) {
      this.explode(e);
    }
  }

  private updateBurning(e: ThrowableEntity, dt: number) {
    const { tick, expired } = advanceLinger(e, dt);

    if (e.groundEffect) this.showLoopFrame(e.sprite, e.groundEffect, e.timer, e.groundStartFrame);
    for (const flame of e.flames) {
      if (e.timer >= flame.endAt) flame.sprite.visible = false;
      else this.showLoopFrame(flame.sprite, VfxEffect.MOLOTOV_FIRE, e.timer, flame.startFrame);
    }

    if (tick) {
      this.soundSystem.playAt(SOUNDS.fireCrackle, e.x, e.y);
      this.applyBurnDamage(e);
    }

    if (expired) {
      e.state = ThrowableState.DONE;
    }
  }

  private updateExploding(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    if (e.warningRing && e.timer >= e.ringLinger) this.clearWarningRing(e);

    // Played once, to its empty last frame; without the sheet, a short fixed beat.
    if (this.loadedEffects.has(e.explosionEffect)) {
      const tex = this.animationSystem.update(e.id, dt);
      if (tex) e.sprite.texture = tex;
      if (this.animationSystem.isFinished(e.id)) e.state = ThrowableState.DONE;
    } else if (e.timer >= EXPLOSION_DURATION) {
      e.state = ThrowableState.DONE;
    }
  }

  /**
   * Applies blast damage to enemies, the player, and nearby interactables, shakes the
   * camera, then switches the entity to its explosion animation.
   */
  private explode(e: ThrowableEntity) {
    this.soundSystem.playAt(e.explosionSound, e.x, e.y, EXPLOSION_PITCH_VARIATION);
    if (this.camera) this.camera.shakeAt(e.x, e.y, e.shake.intensity, e.shake.duration);

    // Deal blast damage to enemies
    this.damageEnemiesInRadius(e.x, e.y, e.blastRadius, e.damage, e.damageType, e.debuff, this.damageSource(e));

    // Blast damages the player too — through damagePlayer, so it carries the full
    // feedback set (this path used to write the store directly and skip sound/blood).
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const pdx = playerCX - e.x;
    const pdy = playerCY - e.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) <= e.blastRadius) {
      this.enemySystem.damagePlayer(e.damage, playerCX, playerCY, { damageType: e.damageType, source: e.throwType });
      if (e.debuff) applyDebuff(player, e.debuff);
    }

    // Dogs are hurt by blasts and fire alone — never by the player's guns or melee.
    this.dogSystem?.damageDogsInRadius(e.x, e.y, e.blastRadius, e.damage);

    if (e.isExplosive && this.interactableSystem) {
      this.interactableSystem.applyExplosionDamage(e.x, e.y, e.blastRadius, e.damage);
    }

    if (e.ringLinger > 0 && e.warningRing) {
      // Onto where it actually went off (a rocket can hit short of its target); `updateExploding` clears it.
      e.warningRing.x = Math.round(e.x);
      e.warningRing.y = Math.round(e.y);
    } else {
      this.clearWarningRing(e);
    }

    // Switch to the explosion animation: the round's own sheet, upright, at native size, its
    // ground-zero anchor on the blast point.
    e.state = ThrowableState.EXPLODING;
    e.timer = 0;
    e.sprite.rotation = 0;
    e.sprite.x = e.x;
    e.sprite.y = e.y;
    e.sprite.tint = 0xffffff;
    e.sprite.alpha = 1;

    // Explosion renders below walls/buildings, chests and enemies but above the floor.
    this.moveToEffectsLayer(e.sprite);

    const set = this.loadedEffects.has(e.explosionEffect) ? this.animationSystem.getSet(e.explosionEffect) : undefined;
    if (set) {
      e.sprite.texture = set.textures[`${e.explosionEffect}_0`] ?? Texture.EMPTY;
      // Explicit pixel size, which Pixi keeps across the frame swaps: scale 1 on every frame, and
      // it overrides the 8x8 icon size a thrown sprite was given.
      e.sprite.width = set.frameWidth;
      e.sprite.height = set.frameHeight;
      e.sprite.anchor.set(set.anchor?.x ?? 0.5, set.anchor?.y ?? 0.5);
      this.animationSystem.reset(e.id);
      this.animationSystem.play(e.id, e.explosionEffect, e.explosionEffect);
    } else {
      e.sprite.visible = false;
    }

    // Redraw the radius rather than dropping it, so with the overlay on the actual damage
    // circle stays visible for the whole explosion animation. This is the only way to see a
    // fuel can's much larger blast, which has no fuse or armed state to draw it during.
    if (debugRuntime.overlayEnabled) {
      this.showDebugRadius(e, e.blastRadius, DEBUG_RADIUS_COLORS.detonation);
    } else if (e.debugCircle) {
      this.worldContainer.removeChild(e.debugCircle);
      debugRuntime.deregister(e.debugCircle);
      e.debugCircle = null;
    }
    this.clearDebugHitbox(e);

    // Last, once this blast is fully committed: any fuel container it caught is consumed
    // and cooks off in turn. Every explosive reaches this line, so a new one gets chaining
    // for free.
    this.triggerChainBlasts(e.x, e.y, e.blastRadius, e.hostile);
  }

  /** What a blast reports as the enemy-kill source: the throw type, or `HOSTILE_SOURCE` for an enemy's own lob. */
  private damageSource(e: ThrowableEntity): string {
    return e.hostile ? HOSTILE_SOURCE : e.throwType;
  }

  /**
   * Damage sweep of an impact round's landing: enemies and deer only — a potato is no threat to
   * the player, interactables, or fuel containers.
   */
  private applyImpactDamage(e: ThrowableEntity) {
    this.damageEnemiesInRadius(e.x, e.y, e.blastRadius, e.damage, DEFAULT_DAMAGE_TYPE, null, this.damageSource(e));
  }

  /**
   * Damages every spawned enemy within `radius` of (x, y). Always alerts: a blast, a
   * launched round, or burning ground can land from well beyond the enemy's awareness
   * radius, so any survivor is woken up.
   */
  private damageEnemiesInRadius(
    x: number,
    y: number,
    radius: number,
    damage: number,
    damageType = DEFAULT_DAMAGE_TYPE,
    debuff: DebuffApplication | null = null,
    source?: string,
  ) {
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.isUntargetable) continue;
      const dx = enemy.centerX - x;
      const dy = enemy.centerY - y;
      if (Math.sqrt(dx * dx + dy * dy) <= radius) {
        this.enemySystem.damageEnemy(i, damage, { alert: true, damageType, source });
        // Applied after the hit, and only to something still standing — `applyDebuff` refuses if
        // the target resists the affliction's damage type. For a burn zone this fires on every
        // tick, which is exactly what refreshes the timer while the victim stays in the fire.
        if (debuff && !enemy.isDead) applyDebuff(enemy, source === HOSTILE_SOURCE ? { ...debuff, source } : debuff);
      }
    }
    // Every enemy sweep is a deer sweep too: a deer is hurt by whatever a zombie standing there would be.
    this.deerSystem?.damageDeerInRadius(x, y, radius, damage, damageType);
  }

  /** One damage tick of a molotov fire zone, hitting enemies and the player alike. */
  private applyBurnDamage(e: ThrowableEntity) {
    // Damage enemies in burn radius
    this.damageEnemiesInRadius(e.x, e.y, e.burnRadius, e.damage, e.damageType, e.debuff, this.damageSource(e));

    // Damage player if in radius (molotov friendly fire). Sound is silenced: a burn
    // ticks every interval, and a hurt cry per tick would be spam.
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const bdx = playerCX - e.x;
    const bdy = playerCY - e.y;
    if (Math.sqrt(bdx * bdx + bdy * bdy) <= e.burnRadius) {
      this.enemySystem.damagePlayer(e.damage, playerCX, playerCY, { sound: null, damageType: e.damageType, source: e.throwType });
      // Re-applied every tick the player stands in the fire, so the burn's own clock only starts
      // once they step out of the radius.
      if (e.debuff) applyDebuff(player, e.debuff);
    }

    // Each tick re-arms the dog's regen delay, so a dog standing in the fire can't out-heal it.
    this.dogSystem?.damageDogsInRadius(e.x, e.y, e.burnRadius, e.damage);

    // Fire sets fuel off too. Only the first tick can find a can — the sweep consumes it —
    // so a burning molotov doesn't detonate the same can once per tick.
    this.triggerChainBlasts(e.x, e.y, e.burnRadius, e.hostile);
  }

  /** Reparents a sprite into the ground-level effects layer, if one is set. */
  /** Puts the warning ring on the floor at (x, y), where the blast will land. */
  private showWarningRing(e: ThrowableEntity, x: number, y: number) {
    const frame = blastWarningFrame(0, 0);
    const ring = new Sprite(frame.texture);
    ring.anchor.set(0.5);
    ring.x = Math.round(x);
    ring.y = Math.round(y);
    ring.alpha = frame.alpha;
    (this.effectsLayer ?? this.worldContainer).addChild(ring);
    e.warningRing = ring;
  }

  private pulseWarningRing(e: ThrowableEntity, progress: number) {
    if (!e.warningRing) return;
    const frame = blastWarningFrame(e.timer, progress);
    e.warningRing.texture = frame.texture;
    e.warningRing.alpha = frame.alpha;
  }

  private clearWarningRing(e: ThrowableEntity) {
    if (!e.warningRing) return;
    e.warningRing.destroy();
    e.warningRing = null;
  }

  private moveToEffectsLayer(sprite: Sprite) {
    if (this.effectsLayer && sprite.parent !== this.effectsLayer) {
      this.effectsLayer.addChild(sprite);
    }
  }

  /**
   * Lights a small random cluster of `molotov-fire` flames at native size (`fireLayout`), each on
   * a random frame and randomly mirrored so no two match, and each going out on its own `endAt` —
   * edge first — so the burn shrinks inward instead of vanishing at full size. The bottle is hidden.
   *
   * On the ground effects layer, not y-sorted with the actors: the fire is a puddle on the floor,
   * so a zombie standing in it should be drawn over the flames, as it is over the dust and blood.
   */
  private startFlames(e: ThrowableEntity) {
    e.sprite.visible = false;
    const set = this.loadedEffects.has(VfxEffect.MOLOTOV_FIRE) ? this.animationSystem.getSet(VfxEffect.MOLOTOV_FIRE) : undefined;
    if (!set) return;
    const frames = set.frameCounts[VfxEffect.MOLOTOV_FIRE] ?? 1;
    const count = FLAME_COUNT_MIN + Math.floor(cosmeticRandom() * (FLAME_COUNT_MAX - FLAME_COUNT_MIN + 1));
    for (const point of fireLayout(count, FLAME_SPREAD_PX, FLAME_MIN_GAP_PX, FIRE_FADE_SECONDS)) {
      const sprite = new Sprite(set.textures[`${VfxEffect.MOLOTOV_FIRE}_0`] ?? Texture.EMPTY);
      sprite.anchor.set(set.anchor?.x ?? 0.5, set.anchor?.y ?? 0.5);
      // Mirroring about the anchor column is an integer scale, so the pixel art stays crisp.
      if (cosmeticRandom() < 0.5) sprite.scale.x = -1;
      sprite.position.set(e.x + point.x, e.y + point.y);
      (this.effectsLayer ?? this.worldContainer).addChild(sprite);
      e.flames.push({
        sprite,
        startFrame: Math.floor(cosmeticRandom() * frames),
        endAt: Math.min(e.burnDuration, e.burnDuration - point.endEarly),
      });
    }
  }

  /**
   * Swaps the landed round's sprite for its looping `_groundEffect` — upright, native size, on
   * the sheet's ground anchor, from a random frame. The sheet draws the whole thing (the flare's
   * has the stick in it), so nothing is drawn twice.
   */
  private startGroundEffect(e: ThrowableEntity) {
    const effect = e.groundEffect!;
    const set = this.loadedEffects.has(effect) ? this.animationSystem.getSet(effect) : undefined;
    if (!set) return;
    e.sprite.texture = set.textures[`${effect}_0`] ?? Texture.EMPTY;
    e.sprite.width = set.frameWidth;
    e.sprite.height = set.frameHeight;
    e.sprite.rotation = 0;
    e.sprite.alpha = 1;
    e.sprite.anchor.set(set.anchor?.x ?? 0.5, set.anchor?.y ?? 0.5);
    e.groundStartFrame = Math.floor(cosmeticRandom() * (set.frameCounts[effect] ?? 1));
  }

  /** Shows the frame of a looping effect `elapsed` seconds in, from `startFrame`. */
  private showLoopFrame(sprite: Sprite, effect: VfxEffect, elapsed: number, startFrame: number) {
    const set = this.loadedEffects.has(effect) ? this.animationSystem.getSet(effect) : undefined;
    if (!set) return;
    const frame = frameIndexAt(set.frameCounts[effect] ?? 0, setFps(set), elapsed, true, startFrame);
    const tex = frame === null ? undefined : set.textures[`${effect}_${frame}`];
    if (tex) sprite.texture = tex;
  }

  private showDebugRadius(e: ThrowableEntity, radius: number, color: number) {
    if (e.debugCircle) {
      this.worldContainer.removeChild(e.debugCircle);
      debugRuntime.deregister(e.debugCircle);
    }
    const g = new Graphics();
    g.circle(0, 0, radius);
    g.stroke({ color, width: 0.5, alpha: 0.4 });
    g.x = e.x;
    g.y = e.y;
    g.visible = debugRuntime.overlayEnabled;
    this.worldContainer.addChild(g);
    debugRuntime.register(g);
    e.debugCircle = g;
  }

  /**
   * Whether the 8x8 hitbox centered on (x, y), grown by `padding` px on every side,
   * overlaps anything solid. Corners are sampled because sub-tile colliders mean a
   * center-point test can miss a wall the box is already inside.
   */
  private isBoxSolid(x: number, y: number, padding = 0): boolean {
    const half = THROWABLE_HITBOX / 2 + padding;
    return this.isSolidAt(x - half, y - half)
      || this.isSolidAt(x + half, y - half)
      || this.isSolidAt(x - half, y + half)
      || this.isSolidAt(x + half, y + half)
      || this.isSolidAt(x, y);
  }

  /** Cyan 8x8 outline showing the collision box; only drawn while the debug overlay is on. */
  private showDebugHitbox(e: ThrowableEntity) {
    const g = new Graphics();
    g.rect(-THROWABLE_HITBOX / 2, -THROWABLE_HITBOX / 2, THROWABLE_HITBOX, THROWABLE_HITBOX);
    g.stroke({ color: DEBUG_HITBOX_COLOR, width: 0.5, alpha: 0.7 });
    g.x = e.x;
    g.y = e.y;
    g.visible = debugRuntime.overlayEnabled;
    this.worldContainer.addChild(g);
    debugRuntime.register(g);
    e.debugHitbox = g;
  }

  private moveDebugHitbox(e: ThrowableEntity) {
    if (!e.debugHitbox) return;
    e.debugHitbox.x = e.x;
    e.debugHitbox.y = e.y;
  }

  private clearDebugHitbox(e: ThrowableEntity) {
    if (!e.debugHitbox) return;
    this.worldContainer.removeChild(e.debugHitbox);
    debugRuntime.deregister(e.debugHitbox);
    e.debugHitbox = null;
  }

  /**
   * Whether a world point is blocked by a solid tile, the map edge, or an interactable. Thrown
   * objects are not bullets, so nothing is penetrable here.
   */
  private isSolidAt(x: number, y: number): boolean {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return false;
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    if (col < 0 || row < 0 || col >= chunk.width || row >= chunk.height) return true;
    // Water reads as open: a throwable arcs over a river and only then sinks on landing
    // (see `land`), rather than bouncing off the surface as if it were a wall.
    const grid = this.mapSystem.getProjectileSolidGrid(chunk);
    if (grid[row * chunk.width + col] === 1) return true;

    // Every dynamic obstacle, from the one registry — crates, placed barbwire, and the fuel
    // can's small box alike, so a grenade comes to rest against the can instead of sliding
    // underneath it.
    for (const c of this.collisionWorld.dynamicColliders) {
      if (x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) return true;
    }
    return false;
  }

  private removeEntity(index: number) {
    this.releaseVisuals(this.entities[index]);
    this.entities.splice(index, 1);
  }

  /**
   * Everything an entity put on screen, and its animation state — which must be released here:
   * entity ids are never reused, so a state left behind would live for the whole session.
   */
  private releaseVisuals(e: ThrowableEntity) {
    e.sprite.parent?.removeChild(e.sprite);
    if (e.shadow) { e.shadow.parent?.removeChild(e.shadow); }
    this.clearWarningRing(e);
    if (e.debugCircle) { this.worldContainer.removeChild(e.debugCircle); debugRuntime.deregister(e.debugCircle); }
    this.clearDebugHitbox(e);
    for (const flame of e.flames) flame.sprite.destroy();
    e.flames = [];
    this.animationSystem.reset(e.id);
  }
}
