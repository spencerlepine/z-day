/**
 * HeatBar — the overheat bar over the player's head, shared by every weapon with an
 * `OverheatGauge`: the mounted guns (`MountedWeaponSystem`) and hand weapons that declare
 * `_overheat` (`CombatSystem`).
 *
 * It is the enemy health bar's popup, for heat: it comes up once the gauge passes
 * `HEAT_BAR_SHOW_FRACTION` (or is locked out) and lingers `HEALTH_BAR_VISIBLE_DURATION` after, so
 * it eases off rather than blinking out. Its fill runs green → orange → red as it climbs, and goes
 * white-hot at the cap and through the lockout; hitting the cap blinks the fill white twice
 * (`flashPeak`).
 *
 * **One instance per owner.** The two owners can't both be live — mounted, the held weapon is
 * holstered — and each hides its own bar whenever it isn't the one firing. The bar knows nothing
 * about guns: it reads a fraction and a lockout flag, which `OverheatGauge` already exposes.
 */
import { Container, Graphics } from 'pixi.js';
import { HEALTH_BAR_VISIBLE_DURATION } from '../../constants';
import { player } from '../../entities/actors/Player';
import { PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import type { AnimationSystem } from '../render/AnimationSystem';
import { BAR_STYLES, type BarStyle, drawBar, placeBar } from './BarRenderer';

const HEAT_BAR_WIDTH = 14;
const HEAT_BAR_GAP = 1;
const HEAT_BAR_SHOW_FRACTION = 0.6;
/** Above this the fill turns from green to orange. */
const HEAT_BAR_WARM_FRACTION = 0.7;
/** Above this the fill turns from orange to red — the next shots will lock the gun out. */
const HEAT_BAR_HOT_FRACTION = 0.9;
/** Hitting the cap blinks the fill white twice: on/off phases of this many seconds, four of them. */
const HEAT_BAR_PEAK_BLINK_PHASE = 0.09;
const HEAT_BAR_PEAK_BLINKS = 2;

/** What the bar reads — an `OverheatGauge` satisfies it. */
export interface HeatReading {
  readonly fraction: number;
  readonly isOverheated: boolean;
}

export class HeatBar {
  private bar = new Graphics();
  private animationSystem: AnimationSystem;
  /** Seconds the bar stays up — refilled while it should show, then run down. */
  private visibleTimer = 0;
  /** Seconds left on the peak blink, from hitting the cap. */
  private peakBlinkTimer = 0;

  /**
   * `layer` should be a world-space layer above everything in the world, lighting included — the
   * bar is UI, and must never sit behind a wall or in the dark.
   */
  constructor(layer: Container, animationSystem: AnimationSystem) {
    this.animationSystem = animationSystem;
    this.bar.visible = false;
    layer.addChild(this.bar);
  }

  /** Starts the white double blink — call on the shot that hit the cap. */
  flashPeak() {
    this.peakBlinkTimer = HEAT_BAR_PEAK_BLINK_PHASE * HEAT_BAR_PEAK_BLINKS * 2;
  }

  /** Hidden at once, with no linger or blink carried over to the next showing. */
  hide() {
    this.bar.visible = false;
    this.visibleTimer = 0;
    this.peakBlinkTimer = 0;
  }

  /** When to show the bar, its fill, its colour and its blink. Call every frame its owner is live. */
  update(dt: number, heat: HeatReading) {
    const fraction = heat.fraction;
    if (fraction > HEAT_BAR_SHOW_FRACTION || heat.isOverheated) this.visibleTimer = HEALTH_BAR_VISIBLE_DURATION;
    else this.visibleTimer = Math.max(0, this.visibleTimer - dt);
    if (this.peakBlinkTimer > 0) this.peakBlinkTimer = Math.max(0, this.peakBlinkTimer - dt);

    this.bar.visible = this.visibleTimer > 0;
    if (!this.bar.visible) return;

    // The cap and the lockout turn the fill white-hot; the peak blink alternates that with the hot
    // style. Counting down, the odd phases are the lit ones.
    let style: BarStyle =
      fraction < HEAT_BAR_WARM_FRACTION ? BAR_STYLES.heatCool : fraction < HEAT_BAR_HOT_FRACTION ? BAR_STYLES.heat : BAR_STYLES.heatHot;
    if (this.peakBlinkTimer > 0) {
      if (Math.floor(this.peakBlinkTimer / HEAT_BAR_PEAK_BLINK_PHASE) % 2 === 1) style = BAR_STYLES.heatPeak;
    } else if (heat.isOverheated || fraction >= 1) {
      style = BAR_STYLES.heatPeak;
    }
    const { width, height } = drawBar(this.bar, HEAT_BAR_WIDTH, fraction, style);
    // Just above the head itself — the cell top less the art's measured headroom, the way a boss's
    // bar finds its head.
    const headY = player.y - PLAYER_STATS.hitboxOffsetY + this.animationSystem.headroom('idle');
    placeBar(this.bar, player.centerX - width / 2, headY - HEAT_BAR_GAP - height);
  }
}
