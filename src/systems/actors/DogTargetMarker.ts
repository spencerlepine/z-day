/**
 * DogTargetMarker — mini lock-on marker drawn over the enemy the dog has committed to.
 *
 * Follows CrosshairIndicator's build-once-then-reposition approach (geometry drawn a
 * single time at construction, only x/y/alpha touched per frame), but is deliberately
 * its own class rather than a shared instance: the player's reticle answers "what will
 * my next swing hit", this answers "what is the dog chewing on", and they can be on
 * different enemies at the same time.
 *
 * Visually distinct from the player's reticle: a smaller dashed cyan diamond with no
 * centre cross, versus the player's larger red ringed cross-hair.
 */
import { Container, Graphics } from 'pixi.js';
import { Enemy } from '../../entities/actors/Enemy';

/** Cyan reads as "friendly/ally" against the player's red, at a glance. */
const MARKER_COLOR = 0x44ddff;
/** Half-diagonal in world px — roughly half the player reticle's 7px ring radius. */
const DIAMOND_RADIUS = 4;
const STROKE_WIDTH = 0.6;
/** Corner ticks are drawn as four short diagonal segments, leaving the corners open. */
const CORNER_GAP = 0.35;

/** Alpha oscillates between these so the marker reads as live without competing for attention. */
const PULSE_MIN_ALPHA = 0.4;
const PULSE_MAX_ALPHA = 0.85;
/** Pulses per second — slower than the player's reticle so the two don't beat together. */
const PULSE_SPEED = 1.5;

export class DogTargetMarker {
  private worldContainer: Container;
  private graphics: Graphics;
  private pulseTimer = 0;
  private currentTargetId: string | null = null;

  constructor(worldContainer: Container) {
    this.worldContainer = worldContainer;
    this.graphics = new Graphics();
    this.graphics.visible = false;
    this.buildGeometry();
    worldContainer.addChild(this.graphics);
  }

  /** Draws the static marker art once, centred on the Graphics' local origin. */
  private buildGeometry() {
    const g = this.graphics;
    const r = DIAMOND_RADIUS;
    const gap = r * CORNER_GAP;

    // Four dashes forming a diamond outline with open corners — a "bracket" read that
    // can't be confused with the player's continuous ring.
    const corners: [number, number][] = [[0, -r], [r, 0], [0, r], [-r, 0]];
    for (let i = 0; i < corners.length; i++) {
      const [x1, y1] = corners[i];
      const [x2, y2] = corners[(i + 1) % corners.length];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      g.moveTo(x1 + ux * gap, y1 + uy * gap);
      g.lineTo(x2 - ux * gap, y2 - uy * gap);
    }
    g.stroke({ color: MARKER_COLOR, width: STROKE_WIDTH, alpha: 1 });
  }

  /** Positions the marker on `enemy`, or hides it when the dog has no target. */
  update(enemy: Enemy | null, dt: number) {
    if (!enemy || enemy.sprite.parent !== this.worldContainer) {
      this.hide();
      return;
    }

    if (enemy.id !== this.currentTargetId) {
      this.currentTargetId = enemy.id;
      this.pulseTimer = 0;
    }

    this.restackAbove(enemy);

    this.pulseTimer += dt;
    const wave = (Math.sin(this.pulseTimer * PULSE_SPEED * Math.PI * 2) + 1) / 2;

    this.graphics.visible = true;
    this.graphics.alpha = PULSE_MIN_ALPHA + wave * (PULSE_MAX_ALPHA - PULSE_MIN_ALPHA);
    this.graphics.x = enemy.centerX;
    this.graphics.y = enemy.centerY;
  }

  /**
   * Parks the marker immediately above its target's sprite in the world container's
   * child order — the world has no z-sorting, so pinning it to the top would float it
   * over enemies standing in front of the target. Early-outs unless the index moves.
   */
  private restackAbove(enemy: Enemy) {
    const parent = enemy.sprite.parent;
    if (parent !== this.worldContainer) return;

    const targetIndex = this.worldContainer.getChildIndex(enemy.sprite);
    const ownIndex = this.worldContainer.getChildIndex(this.graphics);
    const desiredIndex = ownIndex < targetIndex ? targetIndex : targetIndex + 1;
    if (ownIndex === desiredIndex) return;

    this.worldContainer.setChildIndex(this.graphics, desiredIndex);
  }

  hide() {
    this.graphics.visible = false;
    this.currentTargetId = null;
    this.pulseTimer = 0;
  }

  /** Drops the marker on map transition / dog wipe. */
  clearAll() {
    this.hide();
  }
}
