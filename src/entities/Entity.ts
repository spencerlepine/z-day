/**
 * Entity — the base every positioned, drawable game object derives from.
 *
 * This exists because `Enemy`, `Dog`, and the player each independently re-declared the
 * same position/hitbox/sprite/debug-overlay state, and the player didn't even have an
 * object to hold it — its position lived in `gameStore` and its hitbox in `PlayerSystem`,
 * which is why `playerPosition.x + PLAYER_STATS.hitboxW / 2` was written out by hand in
 * two dozen places. One base class gives all three a `centerX` and a `bounds`.
 *
 * The hierarchy:
 *
 *   Entity                       position, hitbox, facing, sprite, debug overlays
 *    └─ CombatEntity             health, damage, hit flash, health bar
 *        ├─ Enemy                (+ AiActor)
 *        └─ Player               position/health proxied to gameStore
 *    └─ Dog                      (+ AiActor)
 *
 * `AiActor` is a mixin rather than a base class because pathing state is orthogonal to
 * being damageable: an `Enemy` needs both, a `Dog` needs pathing but has no health, and
 * the `Player` needs health but is driven by input rather than A*. TypeScript has no
 * multiple inheritance, and a mixin composes where a linear chain would force `Dog` to
 * carry a health field it deliberately doesn't have.
 *
 * **Position is an accessor, not a field.** That is load-bearing: `Player` overrides
 * `x`/`y` to read and write `gameStore` instead of a local field, so the store stays the
 * single source of truth for the one entity that gets persisted. Don't convert these
 * back to plain fields.
 */
import { ColorMatrixFilter, Graphics, Sprite } from 'pixi.js';
import { AABB } from '../components/Physics';
import { HEALTH_BAR_VISIBLE_DURATION } from '../constants';
import { Direction } from './Direction';

/** The four hitbox numbers every entity type declares in its stat block. */
export interface HitboxSpec {
  hitboxW: number;
  hitboxH: number;
  /** Pixels the sprite is drawn left of / above the hitbox origin. */
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

/** Seconds the white hit-flash stays on after taking damage. */
const HIT_FLASH_DURATION = 0.05;

/**
 * ColorMatrix that outputs solid white while preserving alpha — the hit flash. Shared
 * across all entities because a filter with a constant matrix holds no per-entity state,
 * and one instance lets Pixi batch the flashing sprites together.
 */
const HIT_FLASH_MATRIX: ColorMatrixFilter['matrix'] = [
  0, 0, 0, 0, 1,
  0, 0, 0, 0, 1,
  0, 0, 0, 0, 1,
  0, 0, 0, 1, 0,
];

/**
 * Not marked `abstract` even though nothing should construct one directly: TypeScript
 * cannot apply a mixin to an abstract constructor, and `AiActor` has to sit on top of both
 * `Entity` and `CombatEntity`. Treat it as abstract by convention.
 */
export class Entity {
  /** Per-session runtime handle. Unique per spawn and never reused, so it is safe as an
   *  AnimationSystem key — but it does NOT survive a reload (see `Dog.saveId`). */
  readonly id: string;

  protected _x: number;
  protected _y: number;

  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;

  direction: Direction = Direction.DOWN;

  sprite!: Sprite;
  debugBox: Graphics | null = null;
  debugRadius: Graphics | null = null;

  constructor(id: string, x: number, y: number, hitbox: HitboxSpec) {
    this.id = id;
    this._x = x;
    this._y = y;
    this.hitboxW = hitbox.hitboxW;
    this.hitboxH = hitbox.hitboxH;
    this.hitboxOffsetX = hitbox.hitboxOffsetX;
    this.hitboxOffsetY = hitbox.hitboxOffsetY;
  }

  /** World-pixel x of the hitbox's top-left corner. Overridden by `Player`. */
  get x(): number { return this._x; }
  set x(value: number) { this._x = value; }

  /** World-pixel y of the hitbox's top-left corner. Overridden by `Player`. */
  get y(): number { return this._y; }
  set y(value: number) { this._y = value; }

  /**
   * Moves to an absolute position in one call.
   *
   * Prefer this over assigning `x` and `y` separately: `Player` overrides it to write
   * `gameStore` once, whereas two assignments would mean two store updates (and two
   * persist writes) for a single frame's movement.
   */
  setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  get centerX(): number { return this.x + this.hitboxW / 2; }
  get centerY(): number { return this.y + this.hitboxH / 2; }

  /**
   * The entity's collision box. Allocates — fine for one-off checks, but on a per-frame
   * per-entity path prefer `writeBounds` with a reused buffer.
   */
  get bounds(): AABB {
    return { x: this.x, y: this.y, width: this.hitboxW, height: this.hitboxH };
  }

  /** Fills `out` with this entity's collision box and returns it. Allocation-free. */
  writeBounds(out: AABB): AABB {
    out.x = this.x;
    out.y = this.y;
    out.width = this.hitboxW;
    out.height = this.hitboxH;
    return out;
  }

  /** Straight-line distance from this entity's centre to a world point. */
  distanceTo(px: number, py: number): number {
    const dx = px - this.centerX;
    const dy = py - this.centerY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * Moves the sprite and any debug overlays to match the current position.
   *
   * Overridden by `Player`, whose sprite is positioned in *screen* space through the
   * camera and at the world zoom scale, rather than parented to the world container.
   */
  syncSpriteToPosition(): void {
    this.sprite.x = this.x - this.hitboxOffsetX;
    this.sprite.y = this.y - this.hitboxOffsetY;
    if (this.debugBox) {
      this.debugBox.x = this.x;
      this.debugBox.y = this.y;
    }
    if (this.debugRadius) {
      this.debugRadius.x = this.x;
      this.debugRadius.y = this.y;
    }
  }
}

/**
 * An entity with health that can be damaged, flash white on a hit, and show a health bar.
 *
 * `Dog` deliberately does NOT extend this — it is invulnerable by design, so it has no
 * health field, no `takeDamage`, and no health bar, and enemies ignore it entirely. Don't
 * reparent it here without an explicit decision to make the dog killable.
 */
export class CombatEntity extends Entity {
  protected _health: number;
  protected _maxHealth: number;

  /** Seconds the floating health bar stays visible after the last change. */
  healthBarTimer = 0;
  healthBar!: Graphics;

  protected flashTimer = 0;
  private hitFlashFilter = new ColorMatrixFilter();

  constructor(id: string, x: number, y: number, hitbox: HitboxSpec, maxHealth: number) {
    super(id, x, y, hitbox);
    // Assigned to the backing fields rather than through the accessors: `Player` overrides
    // those to proxy gameStore, which must not be written during construction.
    this._maxHealth = maxHealth;
    this._health = maxHealth;
  }

  /** Current health. Overridden by `Player` to read gameStore. */
  get health(): number { return this._health; }
  set health(value: number) { this._health = value; }

  /** Max health. Overridden by `Player`, whose max varies with worn equipment. */
  get maxHealth(): number { return this._maxHealth; }

  get isDead(): boolean {
    return this.health <= 0;
  }

  /** Health as a 0..1 fraction of max, clamped — the health bar's fill width. */
  get healthFraction(): number {
    return Math.max(0, Math.min(1, this.health / this.maxHealth));
  }

  /** Applies damage and reveals the health bar. Returns true if this killed the entity. */
  takeDamage(amount: number): boolean {
    this.health -= amount;
    this.healthBarTimer = HEALTH_BAR_VISIBLE_DURATION;
    this.flashTimer = HIT_FLASH_DURATION;
    return this.isDead;
  }

  /** Ticks the hit-flash timer and toggles the white flash filter on the sprite. */
  updateFlash(dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (!this.sprite.filters || !(this.sprite.filters as unknown[]).includes(this.hitFlashFilter)) {
        this.hitFlashFilter.matrix = HIT_FLASH_MATRIX;
        this.sprite.filters = [this.hitFlashFilter];
      }
    } else if (this.sprite.filters && (this.sprite.filters as unknown[]).length > 0) {
      this.sprite.filters = [];
    }
  }
}

/** Constructor shape the `AiActor` mixin can be applied on top of. */
type EntityConstructor = new (...args: any[]) => Entity;

/**
 * A held heading deflection: the angle currently applied, and time until it is re-rolled.
 * Mutated in place by `AiShared.jitterHeading`.
 */
export interface HeadingJitter {
  timer: number;
  angle: number;
}

/** One step of an A* route, in tile coordinates. */
export interface PathStep {
  col: number;
  row: number;
}

/**
 * Adds the pathing / wander / flee state a self-directed NPC needs, on top of any
 * `Entity` subclass. Applied as `class Enemy extends AiActor(CombatEntity)` and
 * `class Dog extends AiActor(Entity)`.
 *
 * These fields were previously declared twice, once on `Enemy` and once on `Dog`, and had
 * already drifted: the enemy's flee jitter reused `wobbleTimer`/`wobbleAngle` (shared with
 * its chase wobble) while the dog had dedicated `fleeJitterTimer`/`fleeJitterAngle`. The
 * mixin standardises on the dedicated pair, so a flee never clobbers a chase wobble.
 *
 * Nothing here decides behaviour — the state machines stay in the owning systems.
 */
export function AiActor<TBase extends EntityConstructor>(Base: TBase) {
  return class AiActorEntity extends Base {
    /** Current A* route, or null when none is held. `null` specifically means
     *  "pathfinding failed / not attempted", which the bored-timeout rules test for. */
    path: PathStep[] | null = null;
    pathTimer = 0;

    /** Seconds spent in the current AI state. Reset by the owning system's transition(). */
    stateTimer = 0;
    attackCooldownTimer = 0;

    wanderTargetX = 0;
    wanderTargetY = 0;

    walkSoundTimer = 0;

    /** Pixel-art "!" that pops when the actor first detects a threat or target. */
    alertIcon!: Graphics;
    /** Countdown while the "!" is on screen. */
    alertIconTimer = 0;
    /** Blocks re-showing the "!" until it expires, so re-engaging doesn't spam it. */
    alertIconCooldown = 0;

    /**
     * Re-rolled deflection applied while moving, so travel doesn't look rigid. Held as an
     * object rather than two loose fields so `jitterHeading` can mutate it in place — an
     * actor with more than one independent deflection (the enemy has a separate chase
     * wobble) just holds a second `HeadingJitter`.
     */
    jitter: HeadingJitter = { timer: 0, angle: 0 };

    /** Wall-hug detector: seconds spent making no real progress on the current leg. */
    stuckTimer = 0;
    stuckLastX = 0;
    stuckLastY = 0;
  };
}
