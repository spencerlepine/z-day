/**
 * Overheat — the heat economy that stops a weapon with infinite ammo from firing forever: every
 * shot adds heat, idling sheds it, and reaching the cap locks the weapon out for a recovery beat.
 *
 * **It is `StaminaPool`'s shape, turned the other way up** (see Stamina.ts): spend → forced
 * breather on empty → recover. Heat *rises* toward a cap where stamina falls toward zero, which is
 * why this is its own small class rather than a stamina pool read backwards — every name in the
 * owning system would otherwise mean its opposite.
 *
 * **The lockout ends on two conditions, not one.** The `overheatDuration` must have run out *and*
 * the heat must have cooled to `rearmFraction` of the cap. With the timer alone, a gun that sheds
 * little heat during its lockout would come back nearly full and overheat again two shots later —
 * the same stutter `StaminaPool.exhaustArmed` exists to prevent.
 *
 * Nothing here knows what a lockout *means* (no firing, a dry click, a tint) — that belongs to the
 * owner. All timing is `dt`-driven, so a paused game freezes the heat with no flag reaching here.
 * Transient by design: never persisted.
 */
import { simRandom } from '../../Rng';

/** Per-weapon heat tuning, declared beside the weapon's other stats. */
export interface OverheatConfig {
  /** The cap, in heat points. Reaching it overheats the weapon. */
  max: number;
  /** Heat added by each round fired. `max / heatPerShot` is the shots in a cold burst. */
  heatPerShot: number;
  /** Heat shed per second once cooling has started — on average; see `coolJitter`. */
  coolPerSecond: number;
  /**
   * How unevenly it cools, 0..1: every `COOL_JITTER_PERIOD` the rate is re-rolled within
   * ±this fraction of `coolPerSecond`, so a heat bar falls in uneven steps rather than a ramp.
   */
  coolJitter: number;
  /** Seconds after the last shot before cooling starts, so sustained fire never cools mid-burst. */
  coolDelay: number;
  /** Minimum seconds the weapon is locked out once it overheats. Cooling runs throughout. */
  overheatDuration: number;
  /** Fraction of `max` the heat must fall to before an overheated weapon may fire again. */
  rearmFraction: number;
}

/** Seconds each re-rolled cooling rate holds before the next — see `coolJitter`. */
const COOL_JITTER_PERIOD = 0.12;

export class OverheatGauge {
  readonly config: OverheatConfig;
  /** Current heat, 0..`max`. Cold on construction. */
  heat = 0;
  private coolDelayTimer = 0;
  private lockoutTimer = 0;
  private overheated = false;
  private coolRate = 0;
  private coolRateTimer = 0;

  constructor(config: OverheatConfig) {
    this.config = config;
  }

  /** 0..1 view of the heat — what a heat bar or a flash shader's intensity reads. */
  get fraction(): number {
    return this.config.max > 0 ? Math.min(1, this.heat / this.config.max) : 0;
  }

  /** True from the moment the cap is hit until both lockout conditions clear. */
  get isOverheated(): boolean {
    return this.overheated;
  }

  /** Whether a shot may be fired right now. */
  get canFire(): boolean {
    return !this.overheated;
  }

  /**
   * Records one round fired: adds its heat, restarts the cooling delay, and overheats the weapon
   * if this shot reached the cap. Returns true on the shot that overheated it, so the owner can
   * play its one-off tell.
   */
  addShot(): boolean {
    if (this.overheated) return false;
    this.heat = Math.min(this.config.max, this.heat + this.config.heatPerShot);
    this.coolDelayTimer = this.config.coolDelay;
    if (this.heat >= this.config.max) {
      this.overheated = true;
      this.lockoutTimer = this.config.overheatDuration;
      return true;
    }
    return false;
  }

  /** Advances cooling and the lockout. Call once per frame, before the frame's shots. */
  update(dt: number): void {
    if (this.lockoutTimer > 0) this.lockoutTimer = Math.max(0, this.lockoutTimer - dt);
    if (this.coolDelayTimer > 0) {
      this.coolDelayTimer = Math.max(0, this.coolDelayTimer - dt);
    } else if (this.heat > 0) {
      this.coolRateTimer -= dt;
      if (this.coolRateTimer <= 0) {
        this.coolRateTimer = COOL_JITTER_PERIOD;
        this.coolRate = this.config.coolPerSecond * (1 + (simRandom() * 2 - 1) * this.config.coolJitter);
      }
      this.heat = Math.max(0, this.heat - this.coolRate * dt);
    }
    if (this.overheated && this.lockoutTimer <= 0 && this.heat <= this.config.max * this.config.rearmFraction) {
      this.overheated = false;
    }
  }

  /** Back to cold — for a gun leaving the world (chunk change, new game). */
  reset(): void {
    this.heat = 0;
    this.coolDelayTimer = 0;
    this.lockoutTimer = 0;
    this.overheated = false;
    this.coolRateTimer = 0;
  }
}
