/**
 * Stamina — the shared exertion economy: a pool that drains when an entity does something
 * strenuous, refills when it stops, and roots the entity for a beat if it is run to empty.
 *
 * **Why this is an entity concern and not a player one.** It started as six private fields on
 * `PlayerSystem` (pool, regen delay, exhaustion timer, per-hold grant) for the player's sprint
 * and dash. But the same shape is what the sprinter zombie's charge-then-gasp already wanted,
 * what stops a boss chaining its ground smash, and what should limit how long the dog can run
 * a zombie down. Hand-rolling it a fourth time would have produced four subtly different
 * refill rules, which is exactly how the enemy and dog flee-jitter drifted apart before
 * `AiActor` (see Entity.ts).
 *
 * **The pool is absolute points, not a 0..1 fraction.** `max` is per entity, so a boss can
 * carry 300 and a sprinter 60, and a cost of `30` means the same effort to both regardless of
 * how deep their reserves are. `fraction` is the read-only 0..1 view the HUD bar wants.
 *
 * **Three ways to spend, and the differences matter.** `upkeep` is the baseline cost of
 * movement, the drain everything else sits on top of — it can empty the pool but never
 * staggers its owner, because being felled by walking is absurd and an entity that must keep
 * moving would stagger forever. `drain` is deliberate continuous effort (a sprint frame): it
 * takes what it can, clamps at empty, and *does* stagger. `trySpend` is all-or-nothing (a dash,
 * a ground smash): it refuses unless the whole cost is affordable, so an ability can never
 * commit at 10% and finish at zero. All three restart the regen delay, so nothing recovers
 * while its owner is still exerting.
 *
 * **What is free is as deliberate as what isn't.** Ordinary attacks — a swing, a thrown
 * grenade — cost nothing at all. Stamina is for *movement* plus the occasional heavy one-off
 * (a boss's slam), so it never becomes a tax on simply fighting back.
 *
 * **Buffs scale the pool, they never rewrite it.** A `StaminaConfig` is one shared object per
 * entity *type*, so a stimulant cannot edit it — `setModifiers` applies a ceiling multiplier and
 * a cost multiplier on top instead, and `max` becomes a derived getter. That is what lets the
 * boost expire cleanly and what keeps two sprinters from sharing one buffed config. See Buffs.ts.
 *
 * Nothing here decides *behaviour*: what a sprint costs, whether an exhausted entity walks or
 * freezes, and who may spend live in the owning system, the same division `AiShared` keeps.
 */

/**
 * Fraction of `max` the pool must climb back to before another breather can be inflicted.
 * See `StaminaPool.exhaustArmed` — it is what stops a stagger-stutter at the empty mark.
 */
const EXHAUST_REARM_FRACTION = 0.5;

/** The pool's own tuning — one block per entity type, declared beside its other stats. */
export interface StaminaConfig {
  /** Pool size in stamina points. Costs and drain rates are in the same units. */
  max: number;
  /** Points regained per second, once `regenDelay` has elapsed. */
  regenPerSecond: number;
  /**
   * Seconds after the last spend before regeneration starts. Restarted by every spend, so
   * sustained effort never refills mid-effort and a burst has a visible recovery beat.
   */
  regenDelay: number;
  /**
   * Seconds the owner is penalized for emptying the pool — the "breather". What that penalty
   * *is* belongs to the owning system: the player is rooted in place, an enemy stops
   * attacking, the dog drops to a walk. Set 0 for no penalty beyond running dry.
   */
  exhaustionDuration: number;
  /**
   * Points per second that ordinary movement costs — walking for the player, closing on a
   * target for an NPC. **Movement is the baseline drain: travelling at all is what empties the
   * pool, and standing still is what refills it.** Omit (or 0) for an entity whose ordinary
   * movement is free, which is right for something slow and heavy like the Brute.
   *
   * Spent through `upkeep`, not `drain`, so it can never trigger the breather — see there.
   * *Which* movement counts is the owning system's call: the player pays for walking, an
   * NPC for a committed chase, and neither pays for wandering or fleeing.
   */
  movementDrainPerSecond?: number;
}

/**
 * A sustained-speed-boost profile: what it multiplies, and what it costs per second.
 *
 * Shared by the player's sprint, an enemy type's chase sprint, and the dog's chase, because
 * all three are the same bargain — move faster, pay per second, stop when the pool is empty.
 */
export interface SprintConfig {
  /** Multiplier on the entity's normal movement speed while sprinting. */
  speedMultiplier: number;
  /** Stamina points spent per second of sprinting. */
  drainPerSecond: number;
}

export class StaminaPool {
  readonly config: StaminaConfig;
  /** Current points, 0..`max`. Full on construction. */
  current: number;

  /**
   * Buff-driven scaling of the ceiling and of every cost — 1 each means unmodified, which is the
   * state of every pool whose owner carries no buffs. Pushed in once per frame by the owning
   * system via `updateEntityBuffs`; nothing here reads the buff set itself, so a pool works
   * exactly as it did before buffs existed if nobody ever calls `setModifiers`.
   */
  private maxMultiplier = 1;
  private drainMultiplier = 1;

  private regenDelayTimer = 0;
  private exhaustionTimer = 0;
  /**
   * Whether another breather is allowed yet. Disarmed by each one and re-armed only once the
   * pool has recovered past EXHAUST_REARM_FRACTION.
   *
   * It exists because a pool being spent as fast as it refills sits at a sliver above zero: an
   * owner still exerting would empty each sliver the instant it appeared, and every one of
   * those would be a fresh stagger. The result is an owner who stutters between a frame of
   * effort and a breather indefinitely. One penalty per genuine recovery is the fix, and it
   * lives here rather than in each system so all three get it.
   */
  private exhaustArmed = true;

  constructor(config: StaminaConfig) {
    this.config = config;
    this.current = config.max;
  }

  /**
   * The pool's ceiling right now: the type's declared `max` scaled by whatever buffs are up.
   *
   * A getter rather than a field so there is no second value to keep in step — every clamp,
   * the re-arm threshold and the bar all read this one, and the instant a boost expires they all
   * see the smaller ceiling together.
   */
  get max(): number {
    return this.config.max * this.maxMultiplier;
  }

  /**
   * Applies the owner's buff scaling. Called once per frame from `updateEntityBuffs`, before
   * `update`, so this frame's clamp uses this frame's ceiling.
   *
   * Non-finite or negative values are ignored rather than clamped to something arbitrary: a
   * multiplier is always a product of declared `BuffDef` numbers, so anything else is a bug that
   * should leave the pool alone rather than silently emptying it.
   */
  setModifiers(maxMultiplier: number, drainMultiplier: number): void {
    if (maxMultiplier > 0 && Number.isFinite(maxMultiplier) && maxMultiplier !== this.maxMultiplier) {
      // Current points are rescaled with the ceiling, so the *fraction* is preserved across the
      // change. Otherwise a boost that doubles the ceiling would visibly halve a full bar the
      // moment it was drunk — the pool would be twice as deep and read as half empty. Scaling
      // both keeps a full bar full on the way in and on the way out.
      this.current *= maxMultiplier / this.maxMultiplier;
      this.maxMultiplier = maxMultiplier;
    }
    if (drainMultiplier > 0 && Number.isFinite(drainMultiplier)) this.drainMultiplier = drainMultiplier;
  }

  /** 0..1 view of the pool — what a stamina bar renders. */
  get fraction(): number {
    const max = this.max;
    if (max <= 0) return 0;
    return Math.max(0, Math.min(1, this.current / max));
  }

  /** True while serving the breather that emptying the pool earned. */
  get isExhausted(): boolean {
    return this.exhaustionTimer > 0;
  }

  /**
   * Whether sustained effort is allowed to *continue* this frame: something left in the pool
   * and not mid-breather. The gate for a sprint, which has no minimum — unlike an all-or-
   * nothing cost, it runs on whatever is left.
   */
  get canExert(): boolean {
    return this.current > 0 && !this.isExhausted;
  }

  /**
   * What `amount` actually costs after the owner's buffs — the single place `drainMultiplier` is
   * applied, so `canSpend` and `drain` can never disagree about the price of the same action and
   * `trySpend` (which calls both) cannot discount it twice.
   *
   * Callers always pass the *declared* cost (`PLAYER_DASH_STAMINA_COST`, an ability's
   * `staminaCost`, a sprint's `drainPerSecond * dt`), so no call site knows buffs exist.
   */
  private cost(amount: number): number {
    return amount * this.drainMultiplier;
  }

  /** Whether `amount` is affordable outright, at its buffed price. Always false while exhausted. */
  canSpend(amount: number): boolean {
    return !this.isExhausted && this.current >= this.cost(amount);
  }

  /**
   * Spends `amount` only if the whole cost is affordable, reporting whether it was taken.
   * For discrete efforts — a dash, a boss's slam — where a half-paid version is not a thing.
   */
  trySpend(amount: number): boolean {
    if (!this.canSpend(amount)) return false;
    this.drain(amount);
    return true;
  }

  /**
   * Takes what it can and clamps at empty, for continuous effort where a partial final frame
   * is correct. Restarts the regen delay and starts the breather if this emptied the pool.
   *
   * **A drain against an already-empty pool is a no-op, deliberately** — it takes nothing, so
   * it neither re-triggers the breather nor holds off the refill. Without that, effort
   * continuing at zero would reset the regen delay every frame and the pool could never
   * recover: a permanent stagger loop. It is what makes it safe for movement to drain.
   */
  drain(amount: number): void {
    const taken = Math.min(this.current, this.cost(amount));
    if (taken <= 0) return;
    this.current -= taken;
    this.regenDelayTimer = this.config.regenDelay;
    if (this.current === 0 && this.exhaustionTimer <= 0 && this.exhaustArmed) {
      this.exhaustionTimer = this.config.exhaustionDuration;
      this.exhaustArmed = false;
    }
  }

  /**
   * The baseline cost of moving at all — `config.movementDrainPerSecond` for a frame of
   * travel. Like `drain` it holds off the refill, so movement is a steady bleed and standing
   * still is what recovers; unlike `drain` it **never triggers the breather**.
   *
   * That exemption is the point. Being staggered by walking would be absurd, and worse, an
   * entity that must keep moving would stagger, walk, stagger again forever. So emptying the
   * pool by travelling costs you your sprint and your dash — not control of your legs.
   */
  upkeep(dt: number): void {
    const rate = this.config.movementDrainPerSecond ?? 0;
    if (rate <= 0) return;
    const taken = Math.min(this.current, this.cost(rate * dt));
    if (taken <= 0) return;
    this.current -= taken;
    this.regenDelayTimer = this.config.regenDelay;
  }

  /**
   * Advances the breather and the refill. Call once per frame, *before* the frame's spends —
   * the regen delay a spend leaves behind is what stops this from refilling mid-effort.
   *
   * `holdExhaustion` pauses the breather countdown without pausing the refill: it lets an
   * action already in flight finish before the penalty lands, which is how a dash that spends
   * the last of the pool still completes before the player doubles over.
   *
   * `blockRegen` suspends the refill entirely for as long as some *outside* condition says the
   * owner cannot recover — starvation, for the player (see `PlayerSystem.updateHunger`). It is a
   * per-frame argument rather than a latched flag or a `StaminaConfig` field precisely because the
   * condition belongs to the caller: this class still knows nothing about hunger, and an enemy or
   * the dog passes nothing and behaves exactly as before.
   *
   * Deliberately *only* the refill. The breather still counts down, so a blocked pool doesn't leave
   * the player rooted in place indefinitely — being unable to sprint is the penalty; being unable to
   * walk would be a soft lock. Note the pool also cannot re-arm its breather while blocked, since
   * that happens on the way back up: run dry while starving and sprinting stays off the table until
   * you eat, which is the intended teeth.
   */
  update(dt: number, holdExhaustion = false, blockRegen = false): void {
    if (this.exhaustionTimer > 0 && !holdExhaustion) {
      this.exhaustionTimer = Math.max(0, this.exhaustionTimer - dt);
    }

    // Clamped every frame rather than only on regen, because the ceiling itself moves: when a
    // stamina boost expires the pool can be holding more than the pool now has room for, and
    // leaving it there would show an over-full bar and hand back free sprinting.
    const max = this.max;
    if (this.current > max) this.current = max;

    // Ahead of the delay countdown, so a blocked pool doesn't quietly bank its regen delay and then
    // snap back to full the instant the block lifts: eating starts the normal delay from there.
    if (blockRegen) return;

    if (this.regenDelayTimer > 0) {
      this.regenDelayTimer = Math.max(0, this.regenDelayTimer - dt);
      return;
    }
    this.current = Math.min(max, this.current + this.config.regenPerSecond * dt);
    if (!this.exhaustArmed && this.current >= max * EXHAUST_REARM_FRACTION) {
      this.exhaustArmed = true;
    }
  }

  /** Back to full, with no breather and no regen delay pending. */
  refill(): void {
    this.current = this.max;
    this.regenDelayTimer = 0;
    this.exhaustionTimer = 0;
    this.exhaustArmed = true;
  }
}
