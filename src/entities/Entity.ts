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
 *   Entity                       position, hitbox, facing, sprite, debug overlays, stamina,
 *                                buffs, debuffs
 *    └─ CombatEntity             health, damage, hit flash, health bar
 *        ├─ Enemy                (+ AiActor)
 *        ├─ Dog                  (+ AiActor) — hurt only by blasts and burning ground
 *        └─ Player               position/health proxied to gameStore
 *
 * `AiActor` is a mixin rather than a base class because pathing state is orthogonal to
 * being damageable: the `Enemy` and the `Dog` need both, while the `Player` needs health but
 * is driven by input rather than A*. TypeScript has no multiple inheritance, and a mixin
 * composes where a linear chain would force the player to carry route state it never uses.
 *
 * **Position is an accessor, not a field.** That is load-bearing: `Player` overrides
 * `x`/`y` to read and write `gameStore` instead of a local field, so the store stays the
 * single source of truth for the one entity that gets persisted. Don't convert these
 * back to plain fields.
 */
import { Graphics, Sprite } from 'pixi.js';
import { AABB } from '../components/Physics';
import { HEALTH_BAR_VISIBLE_DURATION } from '../constants';
import { HitFlash, HitFlashColor } from '../components/HitFlash';
import { BuffSet } from './traits/Buffs';
import { DeathAnimationKind, DeathAnimationSet, EXPLOSION_DEATH_DAMAGE_FRACTION } from './DeathAnimation';
import { DebuffSet } from './traits/Debuffs';
import { Direction } from './Direction';
import { StaminaPool } from './traits/Stamina';
import { simRandom } from '../Rng';

/** The four hitbox numbers every entity type declares in its stat block. */
export interface HitboxSpec {
  hitboxW: number;
  hitboxH: number;
  /** Pixels the sprite is drawn left of / above the hitbox origin. */
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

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

  /**
   * The exertion pool, or `null` for an entity with no stamina economy — see Stamina.ts.
   *
   * It sits on `Entity` rather than `CombatEntity` because getting winded and being
   * damageable are independent, the same reason `AiActor` is a mixin. Left `null` by default so a type that declares no stamina block behaves exactly
   * as it did before this existed — a shambler has no reason to run out of breath.
   *
   * The owning system decides what spends it and what exhaustion does; nothing is deducted
   * here. Never persisted: stamina is transient, and a reload starts every pool full.
   */
  stamina: StaminaPool | null = null;

  /**
   * Timed power-ups currently in force — see Buffs.ts.
   *
   * Unlike `stamina` this is always present rather than `null`, because there is no per-type
   * config to opt in with: anything that can consume an item can be buffed, and an empty
   * `BuffSet` is an empty array whose resolvers early-out on `records.length === 0`. So a
   * shambler carries one and it costs a comparison per read.
   *
   * `Player` re-points this at the `playerBuffs` singleton, which is what lets `gameStore`'s
   * stat getters resolve the player's buffs without importing `Player`. Only the player's are
   * persisted; an enemy's die with it.
   */
  buffs: BuffSet = new BuffSet();

  /**
   * Timed damage-over-time afflictions — burning, poisoned. The counterpart to `buffs`, and on
   * `Entity` for the same reason: anything that can be hit can be afflicted, so the molotov and
   * the poison grenade need no target-specific code.
   *
   * Like `buffs`, always present rather than `null`, and `Player` re-points it at the
   * `playerDebuffs` singleton. Only the player's are persisted — an enemy's die with it.
   */
  debuffs: DebuffSet = new DebuffSet();

  /**
   * The death throes this entity plays as it is removed, or `null` for one that just vanishes.
   *
   * Opt-in exactly like `stamina`, and for the same reason: no set, no animation, no behaviour
   * change — which is what keeps the dog and the rodents disappearing instantly.
   * (The dog has no death art yet; it is a one-line data edit wherever it gets some.) It sits on
   * `Entity` rather than `CombatEntity` because dying is not the sole privilege of things with
   * health; a destructible that despawns could play one too.
   *
   * The animation is owned by `DeathAnimationSystem`, not by this entity: by the time it plays,
   * the hitbox, the sprite and the entity itself are already gone. See DeathAnimation.ts.
   */
  deathAnimations: DeathAnimationSet | null = null;

  /**
   * Which tier of `deathAnimations` this entity would play if it died right now.
   *
   * Set by `CombatEntity.takeDamage` from the size of that single hit, and *overwritten* rather
   * than latched — so the killing blow decides, and a devastating hit survived early doesn't
   * make a later scratch explosive.
   */
  deathAnimationKind: DeathAnimationKind = DeathAnimationKind.DEFAULT;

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
   * The entity's collision box. Allocates — fine for one-off checks.
   */
  get bounds(): AABB {
    return { x: this.x, y: this.y, width: this.hitboxW, height: this.hitboxH };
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
    // Depth key is the FEET (hitbox bottom edge), the same quantity `Player` and a tile's
    // baseline use, so entities sort against each other and against walk-behind tiles.
    // Inert for a sprite whose parent isn't `sortableChildren`.
    this.sprite.zIndex = this.y + this.hitboxH;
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
 * `Dog` extends this too, but only area hazards (blasts, burning ground) ever call its
 * `takeDamage` — through `DogSystem.damageDog` — and enemies still ignore it.
 */
export class CombatEntity extends Entity {
  protected _health: number;
  protected _maxHealth: number;

  /** Seconds the floating health bar stays visible after the last change. */
  healthBarTimer = 0;
  healthBar!: Graphics;

  /**
   * White, because this is what the *enemy* flashes. The player flashes red, driven by
   * `PlayerSystem` rather than from here — see `takeDamage` below for why.
   */
  protected hitFlash = new HitFlash(HitFlashColor.WHITE);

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
    this.recordDeathAnimationKind(amount);
    this.health -= amount;
    this.healthBarTimer = HEALTH_BAR_VISIBLE_DURATION;
    this.hitFlash.trigger();
    return this.isDead;
  }

  /**
   * Grades one incoming hit into a death tier, so if this hit turns out to be the last one the
   * despawn already knows which sheet to play.
   *
   * A `protected` helper rather than inlined into `takeDamage` because `Player` overrides that
   * wholesale (it writes through gameStore instead of a local field) and would otherwise silently
   * miss the grading — the player would only ever get the default death.
   */
  protected recordDeathAnimationKind(amount: number): void {
    this.deathAnimationKind = amount >= this.maxHealth * EXPLOSION_DEATH_DAMAGE_FRACTION
      ? DeathAnimationKind.EXPLOSION
      : DeathAnimationKind.DEFAULT;
  }

  /** Ticks the hit-flash timer and toggles the flash filter on the sprite. */
  updateFlash(dt: number): void {
    this.hitFlash.update(dt, this.sprite);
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
 * What the last route search said, kept apart from the route itself.
 *
 * `path` used to carry both meanings: `null` was "no route exists" *and* "search now", so an
 * actor whose goal was walled off re-ran the most expensive kind of A* — a failed search floods
 * the whole walkable region — on every frame. The status is what lets `AiShared.repathIfDue`
 * tell "never searched" (search now) from "searched and found nothing" (back off).
 */
export enum PathStatus {
  /** No search has run for the current goal — the next gate call searches at once. */
  NONE = 'none',
  /** The last search produced a route (`path` holds what is left of it). */
  FOUND = 'found',
  /** The last search found no route; retried on a geometric back-off, never per frame. */
  UNREACHABLE = 'unreachable',
}

/**
 * Adds the pathing / wander / flee state a self-directed NPC needs, on top of any
 * `Entity` subclass. Applied as `class Enemy extends AiActor(CombatEntity)` and
 * `class Dog extends AiActor(CombatEntity)`.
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
    /** Current A* route, or null when none is held. Whether a null is "not yet searched" or
     *  "no route exists" is `pathStatus`'s job — the bored-timeout rules test *that*. */
    path: PathStep[] | null = null;
    /**
     * Seconds since the last scheduled search. Seeded to a random phase when the owning system
     * enters a chase, so a group alerted on one frame doesn't repath in lockstep forever.
     */
    pathTimer = 0;
    pathStatus: PathStatus = PathStatus.NONE;
    /**
     * Seconds to wait before retrying an UNREACHABLE goal; 0 until a search fails. Doubled on
     * each consecutive failure up to the owner's cap and cleared by the first success — see
     * `AiShared.repathIfDue`.
     */
    pathBackoff = 0;

    /** Seconds spent in the current AI state. Reset by the owning system's transition(). */
    stateTimer = 0;
    attackCooldownTimer = 0;

    wanderTargetX = 0;
    wanderTargetY = 0;
    /**
     * This instance's disposition, 0 (lazy) .. 1 (restless), rolled once at spawn and never
     * changed. `AiShared.pickClearWanderTarget` and `rollWanderPause` bias every per-leg roll
     * by it (`WanderConfig.personalityWeight`), so two actors of one type with one config still
     * read as different animals. Not persisted — a restored tamed dog is allowed a new mood.
     */
    wanderSeed = simRandom();
    /** Speed multiplier for the current wander leg, rolled with the leg's target. */
    wanderLegSpeedFactor = 1;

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
