/**
 * KillShotIndicator — hunting-optic reticle drawn over the enemy the player's next
 * attack will damage.
 *
 * The geometry (red circle + centre cross + edge ticks) is built **once** at
 * construction against a fixed base size, then only repositioned/rescaled per frame —
 * so tracking a target costs a couple of property writes rather than a Graphics
 * rebuild. Sizing follows the target's hitbox so a bloater reads bigger than a
 * shambler.
 */
import { Container, Graphics } from 'pixi.js';
import { debugRuntime } from '../constants';
import { Enemy } from '../entities/Enemy';

/** Hitbox width the reticle geometry is authored against; other sizes scale from it. */
const BASE_HITBOX_W = 12;

const RETICLE_COLOR = 0xff2222;
/** Ring radius in world px — 14px across overall, a touch wider than a 12px hitbox. */
const OUTER_RADIUS = 7;
const OUTER_WIDTH = 0.75;
/** Edge ticks run from `TICK_INNER` out to the outer ring, at the four cardinals. */
const TICK_INNER = 4.5;
const TICK_WIDTH = 0.75;
/** Half-length of each arm of the small centre cross. */
const CROSS_ARM = 1.75;
const CROSS_WIDTH = 0.6;

/** Reticle alpha oscillates between these to read as "live" without distracting. */
const PULSE_MIN_ALPHA = 0.55;
const PULSE_MAX_ALPHA = 1.0;
/** Pulses per second. */
const PULSE_SPEED = 2.5;

/**
 * Seconds of input inactivity before the reticle starts fading, and how long the fade
 * itself takes. Idling means the player isn't fighting, so the reticle gets out of the
 * way; any key press brings it straight back.
 */
const IDLE_GRACE_PERIOD = 1.25;
const IDLE_FADE_DURATION = 0.6;

/**
 * How long the reticle takes to fade once the target leaves the weapon's striking
 * distance. Shorter than the idle fade and with no grace period — the reticle promises
 * a hit, so once it can't land one it should stop claiming otherwise promptly. Fading
 * rather than cutting keeps a player strafing the edge of range from seeing it flicker.
 */
const OUT_OF_RANGE_FADE_DURATION = 0.25;

export class KillShotIndicator {
  private worldContainer: Container;
  private graphics: Graphics;
  private pulseTimer = 0;
  private currentTargetId: string | null = null;
  /**
   * Last enemy that was in striking distance, retained so the reticle can fade out on
   * it after the player walks away, plus how long it has been out of range.
   */
  private lastTarget: Enemy | null = null;
  private outOfRangeTimer = 0;

  constructor(worldContainer: Container) {
    this.worldContainer = worldContainer;
    this.graphics = new Graphics();
    this.graphics.visible = false;
    this.buildGeometry();
    worldContainer.addChild(this.graphics);
  }

  /** Draws the static reticle art once, centred on the Graphics' local origin. */
  private buildGeometry() {
    const g = this.graphics;

    g.circle(0, 0, OUTER_RADIUS).stroke({ color: RETICLE_COLOR, width: OUTER_WIDTH, alpha: 0.9 });

    // Four cardinal ticks pointing inward from the ring.
    const ticks: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [dx, dy] of ticks) {
      g.moveTo(dx * TICK_INNER, dy * TICK_INNER);
      g.lineTo(dx * OUTER_RADIUS, dy * OUTER_RADIUS);
    }
    g.stroke({ color: RETICLE_COLOR, width: TICK_WIDTH, alpha: 0.9 });

    // Small centre cross marking the exact aim point.
    g.moveTo(-CROSS_ARM, 0);
    g.lineTo(CROSS_ARM, 0);
    g.moveTo(0, -CROSS_ARM);
    g.lineTo(0, CROSS_ARM);
    g.stroke({ color: RETICLE_COLOR, width: CROSS_WIDTH, alpha: 1 });
  }

  /**
   * Positions the reticle on `enemy`, or fades it out when there is no target.
   *
   * A null `enemy` means nothing is currently in striking distance — usually because
   * the player walked away from the last target. Rather than cutting instantly, the
   * previous target is kept and tracked while the reticle fades over
   * `OUT_OF_RANGE_FADE_DURATION`, so backing out of range reads as a smooth release.
   *
   * `idleSeconds` is how long the player has gone without pressing anything; past the
   * grace period the reticle fades out and stops drawing, so a player who has put the
   * controller down isn't left staring at a reticle.
   */
  update(enemy: Enemy | null, dt: number, idleSeconds: number) {
    if (enemy) {
      this.outOfRangeTimer = 0;
      this.lastTarget = enemy;
    } else if (this.lastTarget) {
      this.outOfRangeTimer += dt;
    }

    // Keep tracking the departed target through its fade so the reticle slides off it
    // rather than freezing in place mid-air.
    const tracked = enemy ?? this.lastTarget;
    if (!tracked) {
      this.hide();
      return;
    }

    // A dead or despawned target is removed from the world container, so there's no
    // sprite left to layer against or follow — drop it immediately instead of fading.
    if (!enemy && tracked.sprite.parent !== this.worldContainer) {
      this.hide();
      return;
    }

    const fade = Math.min(this.getIdleFade(idleSeconds), this.getOutOfRangeFade());
    if (fade <= 0) {
      this.graphics.visible = false;
      // Fully faded for being out of range — release the target so re-acquiring it
      // later logs and re-pulses as a fresh lock-on.
      if (!enemy) this.lastTarget = null;
      return;
    }

    // Target bookkeeping runs even while faded out, so the reticle is already sized and
    // ordered for the current enemy the instant the player becomes active again.
    if (tracked.id !== this.currentTargetId) {
      this.currentTargetId = tracked.id;
      this.pulseTimer = 0;
      this.graphics.scale.set(tracked.hitboxW / BASE_HITBOX_W);
      debugRuntime.log(`[DEBUG] kill shot target: ${tracked.typeName} (id:${tracked.id})`);
    }

    this.restackAbove(tracked);

    this.pulseTimer += dt;
    const wave = (Math.sin(this.pulseTimer * PULSE_SPEED * Math.PI * 2) + 1) / 2;

    this.graphics.visible = true;
    this.graphics.alpha = (PULSE_MIN_ALPHA + wave * (PULSE_MAX_ALPHA - PULSE_MIN_ALPHA)) * fade;
    this.graphics.x = tracked.centerX;
    this.graphics.y = tracked.centerY;
  }

  /** Opacity multiplier for a target that has left striking distance. */
  private getOutOfRangeFade(): number {
    if (this.outOfRangeTimer <= 0) return 1;
    return Math.max(0, 1 - this.outOfRangeTimer / OUT_OF_RANGE_FADE_DURATION);
  }

  /**
   * Parks the reticle immediately above its target's sprite in the world container's
   * child order.
   *
   * The world has no z-sorting — sprites layer purely by child index — so pinning the
   * reticle to the top would float it over enemies standing in front of the target.
   * Sitting one slot above the target's own sprite instead means any enemy drawn later
   * (i.e. spawned after it) occludes the reticle exactly as it occludes the target.
   *
   * Cheap to call every frame: it early-outs unless the index actually needs to move.
   */
  private restackAbove(enemy: Enemy) {
    const parent = enemy.sprite.parent;
    if (parent !== this.worldContainer) return;

    const targetIndex = this.worldContainer.getChildIndex(enemy.sprite);
    const ownIndex = this.worldContainer.getChildIndex(this.graphics);
    // Removing a child below the target shifts it down one, so account for that when
    // computing where "just above the target" lands.
    const desiredIndex = ownIndex < targetIndex ? targetIndex : targetIndex + 1;
    if (ownIndex === desiredIndex) return;

    this.worldContainer.setChildIndex(this.graphics, desiredIndex);
  }

  /**
   * Idle-driven opacity multiplier: 1 while the player is active or within the grace
   * period, ramping linearly to 0 across `IDLE_FADE_DURATION` after it.
   */
  private getIdleFade(idleSeconds: number): number {
    if (idleSeconds <= IDLE_GRACE_PERIOD) return 1;
    const fadeProgress = (idleSeconds - IDLE_GRACE_PERIOD) / IDLE_FADE_DURATION;
    return Math.max(0, 1 - fadeProgress);
  }

  hide() {
    this.graphics.visible = false;
    this.currentTargetId = null;
    this.pulseTimer = 0;
    // Release the retained target too — holding an Enemy past a map transition or a
    // kill would both leak it and let a stale reticle fade in on the next frame.
    this.lastTarget = null;
    this.outOfRangeTimer = 0;
  }

  /** Drops the reticle and its target on map transition / enemy wipe. */
  clearAll() {
    this.hide();
  }
}
