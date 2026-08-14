/**
 * ThrowableSystem — manages grenade, molotov, and c4 entities.
 *
 * Handles projectile flight, wall collision, fuse timers, fire zones,
 * c4 arming/proximity triggers, and explosion effects. All throwable
 * entities are transient (destroyed on chunk transition).
 *
 * Each throwable runs a state machine:
 *  - grenade: flying → fuse (blinking) → exploding
 *  - molotov: flying → burning (damage ticks over a duration) → done
 *  - c4:      arming → armed (detonates on player/enemy proximity) → exploding
 *
 * Blasts and fire are indiscriminate: they damage the player as readily as enemies,
 * so throwables carry real risk at close range. Explosives also damage interactables,
 * ignoring the `minState` cap that limits ordinary player interaction.
 *
 * Per-throwable stats come from ITEM_REGISTRY metadata; THROWABLE_DEFAULTS below is
 * only a fallback.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Camera } from '../components/Camera';
import { debugRuntime, TILE_SIZE } from '../constants';
import { EnemyState } from '../entities/Enemy';
import { ThrowType } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
import { DustSystem } from './DustSystem';
import { EnemySystem } from './EnemySystem';
import { InteractableSystem } from './InteractableSystem';
import { ItemSystem } from './ItemSystem';
import { MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';
import { spriteAtlas } from './SpriteAtlas';

const SOUNDS = {
  explosion: '/sfx/manually-added/explosives/grenade-blast.mp3',
  glassBreak: '/sfx/manually-added/explosives/molotov-shatter.wav',
  fireCrackle: '/sfx/manually-added/explosives/fire-crackle.wav',
  throwWhoosh: '/sfx/manually-added/melee/whoosh.wav',
};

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
  c4ArmDelay: 1.0,
  c4BlastRadius: 2.5,
  c4Damage: 200,
  throwRange: 5,
  throwSpeed: 6,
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

/** Shadow ellipse dimensions at rest. */
const SHADOW_WIDTH = 6;
const SHADOW_HEIGHT = 3;
const SHADOW_ALPHA = 0.35;

/** Size (px) of the explosion animation sprite. */
const EXPLOSION_SIZE = 32;

/** Seconds the explosion animation plays before the entity is removed. */
const EXPLOSION_DURATION = 0.6;

/** Distance (px) at which armed C4 detects the player or an enemy and detonates. */
const C4_TRIGGER_RADIUS = 6;

/** Blink rates (radians/sec) for the grenade fuse and C4 arming indicators. */
const FUSE_BLINK_RATE = 12;
const ARMING_BLINK_RATE = 8;

/** Alpha the sprite dims to on the "off" half of a blink. */
const FUSE_BLINK_DIM_ALPHA = 0.4;
const ARMING_BLINK_DIM_ALPHA = 0.5;

/**
 * Multiplier on burn radius for the fire visual only — flames are drawn larger than
 * their damage radius so the blaze reads convincingly. Damage is unaffected.
 */
const FIRE_VISUAL_SCALE = 2.4;

/** Fallback tint colors used until each throwable's real sprite loads. */
const FALLBACK_TINTS = {
  grenade: 0x556633,
  molotov: 0xcc6600,
  c4: 0x444444,
  fire: 0xff6600,
};

/** Debug radius outline colors per throwable state. */
const DEBUG_RADIUS_COLORS = {
  grenadeBlast: 0xff4400,
  molotovBurn: 0xff6600,
  c4Armed: 0xff0000,
};

enum ThrowableState {
  FLYING = 'flying',
  FUSE = 'fuse',
  ARMING = 'arming',
  ARMED = 'armed',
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
  blastRadius: number;
  burnRadius: number;
  burnDuration: number;
  burnTickRate: number;
  burnTickTimer: number;
  fuseTimer: number;
  armDelay: number;
  isExplosive: boolean;
  debugCircle: Graphics | null;
  debugHitbox: Graphics | null;
  shadow: Graphics | null;
  baseScale: number;
}

export class ThrowableSystem {
  private entities: ThrowableEntity[] = [];
  private worldContainer: Container;
  private effectsLayer: Container | null = null;
  private mapSystem: MapSystem;
  private enemySystem: EnemySystem;
  private itemSystem: ItemSystem;
  private soundSystem: SoundSystem;
  private animationSystem: AnimationSystem;
  private bloodSystem: BloodSystem | null = null;
  private dustSystem: DustSystem | null = null;
  private damageNumbers: DamageNumberSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;
  private camera: Camera | null = null;
  private nextId = 0;
  private explosionLoaded = false;
  private fireLoaded = false;

  constructor(
    worldContainer: Container,
    mapSystem: MapSystem,
    enemySystem: EnemySystem,
    itemSystem: ItemSystem,
    soundSystem: SoundSystem,
    animationSystem: AnimationSystem,
  ) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.enemySystem = enemySystem;
    this.itemSystem = itemSystem;
    this.soundSystem = soundSystem;
    this.animationSystem = animationSystem;
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  setDamageNumberSystem(dns: DamageNumberSystem) {
    this.damageNumbers = dns;
  }

  setInteractableSystem(interactableSystem: InteractableSystem) {
    this.interactableSystem = interactableSystem;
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
    try {
      await this.animationSystem.load('explosion', '/sprites/effects/explosion.json');
      this.explosionLoaded = true;
    } catch { /* fallback to no-animation */ }
    try {
      await this.animationSystem.load('fire', '/sprites/effects/fire.json');
      this.fireLoaded = true;
    } catch { /* fallback */ }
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
   * Places C4 at the player's feet — it isn't thrown. After an arming delay it
   * detonates on proximity, so the player must clear the blast radius.
   */
  placeC4(x: number, y: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.C4, x, y, x, y, meta);
    entity.speed = 0;
    entity.state = ThrowableState.ARMING;
    if (entity.shadow) { entity.shadow.parent?.removeChild(entity.shadow); entity.shadow = null; }
    entity.armDelay = meta._armDelay ?? THROWABLE_DEFAULTS.c4ArmDelay;
    entity.blastRadius = (meta._blastRadius ?? THROWABLE_DEFAULTS.c4BlastRadius) * TILE_SIZE;
    entity.damage = meta.attackStat ?? THROWABLE_DEFAULTS.c4Damage;
    entity.timer = 0;
  }

  /** Advances every live throwable's state machine and reaps finished ones. */
  update(dt: number) {
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];

      switch (e.state) {
        case ThrowableState.FLYING:
          this.updateFlying(e, dt);
          break;
        case ThrowableState.FUSE:
          this.updateFuse(e, dt);
          break;
        case ThrowableState.ARMING:
          this.updateArming(e, dt);
          break;
        case ThrowableState.ARMED:
          this.updateArmed(e);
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
      : throwType === ThrowType.MOLOTOV ? FALLBACK_TINTS.molotov : FALLBACK_TINTS.c4;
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
      blastRadius: 0,
      burnRadius: 0,
      burnDuration: 0,
      burnTickRate: 0,
      burnTickTimer: 0,
      fuseTimer: 0,
      armDelay: 0,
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
    // Ease-out: fast at start, decelerates toward landing
    const t = e.distTraveled / e.maxDist;
    const easedSpeed = e.speed * (1 - t * t * 0.6);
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

    this.dustSystem?.spawn(e.x, e.y);

    switch (e.throwType) {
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
      case ThrowType.C4:
        e.state = ThrowableState.ARMING;
        e.timer = 0;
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

  private updateArming(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    e.sprite.alpha = Math.sin(e.timer * ARMING_BLINK_RATE) > 0 ? 1 : ARMING_BLINK_DIM_ALPHA;

    if (e.timer >= e.armDelay) {
      e.state = ThrowableState.ARMED;
      e.sprite.alpha = 1;
      if (debugRuntime.overlayEnabled) this.showDebugRadius(e, e.blastRadius, DEBUG_RADIUS_COLORS.c4Armed);
    }
  }

  /** Armed C4 detonates as soon as the player or any awake enemy comes close enough. */
  private updateArmed(e: ThrowableEntity) {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    const triggerRadius = C4_TRIGGER_RADIUS;

    // Check player overlap
    const pdx = playerCX - e.x;
    const pdy = playerCY - e.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) <= triggerRadius) {
      this.explode(e);
      return;
    }

    // Check enemy overlap
    const enemies = this.enemySystem.getEnemies();
    for (const enemy of enemies) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      const edx = enemy.centerX - e.x;
      const edy = enemy.centerY - e.y;
      if (Math.sqrt(edx * edx + edy * edy) <= triggerRadius) {
        this.explode(e);
        return;
      }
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
    this.soundSystem.playAt(SOUNDS.explosion, e.x, e.y);
    if (this.camera) this.camera.shake();

    // Deal blast damage to enemies
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - e.x;
      const dy = enemy.centerY - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= e.blastRadius) {
        const dead = enemy.takeDamage(e.damage);
        enemy.alert();
        this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, e.damage, false);
        this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
        }
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }

    // Blast damages the player too
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const pdx = playerCX - e.x;
    const pdy = playerCY - e.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) <= e.blastRadius) {
      this.damageNumbers?.spawnOnPlayer(playerCX, playerCY, e.damage);
      state.modifyHealth(-e.damage);
    }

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

    if (e.debugCircle) {
      this.worldContainer.removeChild(e.debugCircle);
      debugRuntime.deregister(e.debugCircle);
      e.debugCircle = null;
    }
    this.clearDebugHitbox(e);
  }

  /** One damage tick of a molotov fire zone, hitting enemies and the player alike. */
  private applyBurnDamage(e: ThrowableEntity) {
    // Damage enemies in burn radius
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - e.x;
      const dy = enemy.centerY - e.y;
      if (Math.sqrt(dx * dx + dy * dy) <= e.burnRadius) {
        const dead = enemy.takeDamage(e.damage);
        enemy.alert();
        this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, e.damage, false);
        this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
        }
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }

    // Damage player if in radius (molotov friendly fire)
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const bdx = playerCX - e.x;
    const bdy = playerCY - e.y;
    if (Math.sqrt(bdx * bdx + bdy * bdy) <= e.burnRadius) {
      this.damageNumbers?.spawnOnPlayer(playerCX, playerCY, e.damage);
      state.modifyHealth(-e.damage);
    }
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
    const grid = this.mapSystem.getSolidGrid(chunk);
    if (grid[row * chunk.width + col] === 1) return true;

    if (this.interactableSystem) {
      const colliders = this.interactableSystem.getColliders();
      for (const c of colliders) {
        if (x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) return true;
      }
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
