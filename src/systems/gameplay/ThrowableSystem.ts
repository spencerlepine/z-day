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
 *
 * Blasts and fire are indiscriminate: they damage the player as readily as enemies,
 * so throwables carry real risk at close range. Explosives also damage interactables,
 * ignoring the `minState` cap that limits ordinary player interaction.
 *
 * Per-throwable stats come from ITEM_REGISTRY metadata; THROWABLE_DEFAULTS below is
 * only a fallback.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { EnemyState } from '../../entities/actors/Enemy';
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
import type { DogSystem } from '../actors/DogSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { spriteAtlas } from '../render/SpriteAtlas';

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

/** Size (px) of an in-flight projectile sprite. */
const PROJECTILE_SIZE = 8;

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

/** Shadow ellipse dimensions at rest. */
const SHADOW_WIDTH = 6;
const SHADOW_HEIGHT = 3;
const SHADOW_ALPHA = 0.35;

/** Size (px) of the explosion animation sprite. */
const EXPLOSION_SIZE = 32;

/** Seconds the explosion animation plays before the entity is removed. */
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

/**
 * Multiplier on burn radius for the fire visual only — flames are drawn larger than
 * their damage radius so the blaze reads convincingly. Damage is unaffected.
 */
const FIRE_VISUAL_SCALE = 2.4;

/** Fallback tint colors used until each throwable's real sprite loads. */
const FALLBACK_TINTS = {
  grenade: 0x556633,
  molotov: 0xcc6600,
  /** Anything with no art of its own — a cook-off blast has no projectile sprite. */
  other: 0x444444,
  fire: 0xff6600,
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
  baseScale: number;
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
  private camera: Camera | null = null;
  private nextId = 0;
  private explosionLoaded = false;
  private fireLoaded = false;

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

  setCamera(camera: Camera) {
    this.camera = camera;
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
    // Concurrent, but each keeps its own catch: one missing sheet must not cost the other
    // its animation, so this can't collapse into a single `Promise.all` with one handler.
    await Promise.all([
      this.animationSystem.load('explosion', '/sprites/effects/explosion.json')
        .then(() => { this.explosionLoaded = true; })
        .catch(() => { /* fallback to no-animation */ }),
      this.animationSystem.load('fire', '/sprites/effects/fire.json')
        .then(() => { this.fireLoaded = true; })
        .catch(() => { /* fallback */ }),
    ]);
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
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  /**
   * Detonates a blast that no thrown weapon owns — a fuel can cooking off, a placed C4
   * charge triggered by proximity, and the hook any future world explosive should call
   * instead of reimplementing a blast. Damage and the chain sweep land immediately; the
   * explosion animation plays out as its own transient entity. `blastRadius` is in pixels,
   * matching the entity field of the same name.
   */
  detonateAt(x: number, y: number, blastRadius: number, damage: number) {
    const entity = this.createEntity(ThrowType.CHAIN_BLAST, x, y, x, y, {});
    entity.speed = 0;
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
  private triggerChainBlasts(x: number, y: number, radius: number) {
    if (radius <= 0 || !this.placingSystem) return;
    for (const blast of this.placingSystem.detonateInBlast(x, y, radius)) {
      // Anything the sweep returned is inside `radius`, so this is already 0..1.
      const distanceFraction = Math.hypot(blast.x - x, blast.y - y) / radius;
      this.pendingBlasts.push({
        ...blast,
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
    this.pendingBlasts.push({ ...blast, delay: CHAIN_DELAY_MIN });
    return true;
  }

  /** Fires queued cook-offs as their delays expire; each may queue further blasts. */
  private updatePendingBlasts(dt: number) {
    for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
      const pending = this.pendingBlasts[i];
      pending.delay -= dt;
      if (pending.delay > 0) continue;
      this.pendingBlasts.splice(i, 1);
      this.detonateAt(pending.x, pending.y, pending.radius, pending.damage);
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
    for (const e of this.entities) {
      e.sprite.parent?.removeChild(e.sprite);
      if (e.shadow) { e.shadow.parent?.removeChild(e.shadow); }
      if (e.debugCircle) { this.worldContainer.removeChild(e.debugCircle); debugRuntime.deregister(e.debugCircle); }
      this.clearDebugHitbox(e);
    }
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
    sprite.width = PROJECTILE_SIZE;
    sprite.height = PROJECTILE_SIZE;
    sprite.tint = throwType === ThrowType.GRENADE ? FALLBACK_TINTS.grenade
      : throwType === ThrowType.MOLOTOV ? FALLBACK_TINTS.molotov : FALLBACK_TINTS.other;
    sprite.x = fromX - PROJECTILE_SIZE / 2;
    sprite.y = fromY - PROJECTILE_SIZE / 2;
    this.worldContainer.addChild(sprite);

    this.loadItemSprite(meta._sprite, sprite);

    const landingOffsetX = (Math.random() - 0.5) * TILE_SIZE * 0.8;
    const landingOffsetY = (Math.random() - 0.5) * TILE_SIZE * 0.8;

    const id = `throwable_${this.nextId++}`;
    const entity: ThrowableEntity = {
      id,
      throwType,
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
      baseScale: 1,
    };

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

  /** Moves a projectile along its path with an arc effect and ease-out speed. */
  private updateFlying(e: ThrowableEntity, dt: number) {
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
    // Sized in pixels, not via scale.set — the sprite's scale is relative to its texture
    // size, which differs between the 1x1 placeholder and the loaded item art.
    e.sprite.width = PROJECTILE_SIZE * scale;
    e.sprite.height = PROJECTILE_SIZE * scale;
    e.sprite.x = e.x - (PROJECTILE_SIZE * scale) / 2;
    e.sprite.y = e.y - (PROJECTILE_SIZE * scale) / 2;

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
    e.sprite.width = PROJECTILE_SIZE;
    e.sprite.height = PROJECTILE_SIZE;
    e.sprite.anchor.set(0.5, 0.5);
    e.sprite.rotation = Math.random() * Math.PI * 2;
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
        if (debugRuntime.overlayEnabled) this.showDebugRadius(e, e.blastRadius, DEBUG_RADIUS_COLORS.grenadeBlast);
        break;
      case ThrowType.MOLOTOV:
        e.state = ThrowableState.BURNING;
        e.timer = 0;
        e.burnTickTimer = 0;
        this.soundSystem.playAt(SOUNDS.glassBreak, e.x, e.y);
        this.startFireVisual(e);
        if (debugRuntime.overlayEnabled) this.showDebugRadius(e, e.burnRadius, DEBUG_RADIUS_COLORS.molotovBurn);
        break;
    }
  }

  private updateFuse(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    // Blink the sprite while fuse is active
    e.sprite.alpha = Math.sin(e.timer * FUSE_BLINK_RATE) > 0 ? 1 : FUSE_BLINK_DIM_ALPHA;

    if (e.timer >= e.fuseTimer) {
      this.explode(e);
    }
  }

  private updateBurning(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    e.burnTickTimer += dt;

    // Update fire animation
    if (this.fireLoaded) {
      const tex = this.animationSystem.update(e.id, dt);
      if (tex) e.sprite.texture = tex;
    }

    if (e.burnTickTimer >= e.burnTickRate) {
      e.burnTickTimer -= e.burnTickRate;
      this.soundSystem.playAt(SOUNDS.fireCrackle, e.x, e.y);
      this.applyBurnDamage(e);
    }

    if (e.timer >= e.burnDuration) {
      e.state = ThrowableState.DONE;
    }
  }

  private updateExploding(e: ThrowableEntity, dt: number) {
    e.timer += dt;

    if (this.explosionLoaded) {
      const tex = this.animationSystem.update(e.id, dt);
      if (tex) e.sprite.texture = tex;
    }

    if (e.timer >= EXPLOSION_DURATION) {
      e.state = ThrowableState.DONE;
    }
  }

  /**
   * Applies blast damage to enemies, the player, and nearby interactables, shakes the
   * camera, then switches the entity to its explosion animation.
   */
  private explode(e: ThrowableEntity) {
    this.soundSystem.playAt(SOUNDS.explosion, e.x, e.y, EXPLOSION_PITCH_VARIATION);
    if (this.camera) this.camera.shakeAt(e.x, e.y);

    // Deal blast damage to enemies
    this.damageEnemiesInRadius(e.x, e.y, e.blastRadius, e.damage, e.damageType, e.debuff);

    // Blast damages the player too — through damagePlayer, so it carries the full
    // feedback set (this path used to write the store directly and skip sound/blood).
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const pdx = playerCX - e.x;
    const pdy = playerCY - e.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) <= e.blastRadius) {
      this.enemySystem.damagePlayer(e.damage, playerCX, playerCY, { damageType: e.damageType });
      if (e.debuff) applyDebuff(player, e.debuff);
    }

    // Dogs are hurt by blasts and fire alone — never by the player's guns or melee.
    this.dogSystem?.damageDogsInRadius(e.x, e.y, e.blastRadius, e.damage);

    if (e.isExplosive && this.interactableSystem) {
      this.interactableSystem.applyExplosionDamage(e.x, e.y, e.blastRadius, e.damage);
    }

    // Switch to explosion animation
    e.state = ThrowableState.EXPLODING;
    e.timer = 0;
    e.sprite.width = EXPLOSION_SIZE;
    e.sprite.height = EXPLOSION_SIZE;
    e.sprite.anchor.set(0.5, 0.5);
    e.sprite.x = e.x;
    e.sprite.y = e.y;
    e.sprite.tint = 0xffffff;
    e.sprite.alpha = 1;

    // Explosion renders below walls/buildings, chests and enemies but above the floor.
    this.moveToEffectsLayer(e.sprite);

    if (this.explosionLoaded) {
      this.animationSystem.play(e.id, 'explosion_0', 'explosion');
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
    this.triggerChainBlasts(e.x, e.y, e.blastRadius);
  }

  /**
   * Damage sweep of an impact round's landing: enemies only — a potato is no threat to
   * the player, interactables, or fuel containers.
   */
  private applyImpactDamage(e: ThrowableEntity) {
    this.damageEnemiesInRadius(e.x, e.y, e.blastRadius, e.damage);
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
  ) {
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - x;
      const dy = enemy.centerY - y;
      if (Math.sqrt(dx * dx + dy * dy) <= radius) {
        this.enemySystem.damageEnemy(i, damage, { alert: true, damageType });
        // Applied after the hit, and only to something still standing — `applyDebuff` refuses if
        // the target resists the affliction's damage type. For a burn zone this fires on every
        // tick, which is exactly what refreshes the timer while the victim stays in the fire.
        if (debuff && !enemy.isDead) applyDebuff(enemy, debuff);
      }
    }
  }

  /** One damage tick of a molotov fire zone, hitting enemies and the player alike. */
  private applyBurnDamage(e: ThrowableEntity) {
    // Damage enemies in burn radius
    this.damageEnemiesInRadius(e.x, e.y, e.burnRadius, e.damage, e.damageType, e.debuff);

    // Damage player if in radius (molotov friendly fire). Sound is silenced: a burn
    // ticks every interval, and a hurt cry per tick would be spam.
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const bdx = playerCX - e.x;
    const bdy = playerCY - e.y;
    if (Math.sqrt(bdx * bdx + bdy * bdy) <= e.burnRadius) {
      this.enemySystem.damagePlayer(e.damage, playerCX, playerCY, { sound: null, damageType: e.damageType });
      // Re-applied every tick the player stands in the fire, so the burn's own clock only starts
      // once they step out of the radius.
      if (e.debuff) applyDebuff(player, e.debuff);
    }

    // Each tick re-arms the dog's regen delay, so a dog standing in the fire can't out-heal it.
    this.dogSystem?.damageDogsInRadius(e.x, e.y, e.burnRadius, e.damage);

    // Fire sets fuel off too. Only the first tick can find a can — the sweep consumes it —
    // so a burning molotov doesn't detonate the same can once per tick.
    this.triggerChainBlasts(e.x, e.y, e.burnRadius);
  }

  /** Reparents a sprite into the ground-level effects layer, if one is set. */
  private moveToEffectsLayer(sprite: Sprite) {
    if (this.effectsLayer && sprite.parent !== this.effectsLayer) {
      this.effectsLayer.addChild(sprite);
    }
  }

  private startFireVisual(e: ThrowableEntity) {
    // Scale the flames to overfill the burn radius so the fire reads as a
    // real blaze rather than a tiny sprite. Damage radius (burnRadius) is
    // unchanged — this only affects the visual size.
    const size = e.burnRadius * FIRE_VISUAL_SCALE;
    e.sprite.width = size;
    e.sprite.height = size;
    e.sprite.anchor.set(0.5, 0.5);
    e.sprite.x = e.x;
    e.sprite.y = e.y;
    e.sprite.tint = 0xffffff;

    // Flames render below walls/buildings, chests and enemies but above the floor.
    this.moveToEffectsLayer(e.sprite);

    if (this.fireLoaded) {
      this.animationSystem.play(e.id, 'fire_0', 'fire');
    } else {
      e.sprite.tint = FALLBACK_TINTS.fire;
    }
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

  /** Whether a world point is blocked by a solid tile, the map edge, or an interactable. */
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
    const e = this.entities[index];
    e.sprite.parent?.removeChild(e.sprite);
    if (e.shadow) { e.shadow.parent?.removeChild(e.shadow); }
    if (e.debugCircle) { this.worldContainer.removeChild(e.debugCircle); debugRuntime.deregister(e.debugCircle); }
    this.clearDebugHitbox(e);
    this.entities.splice(index, 1);
  }
}
