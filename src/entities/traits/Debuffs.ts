/**
 * Debuffs — timed damage-over-time afflictions. The mirror of Buffs.ts, and its direct counter.
 *
 * A debuff is what a poison grenade or a molotov *leaves behind*: a short affliction (1–3s, where
 * a power-up is 30s+) that bills the victim a little damage every fraction of a second and then
 * ends. The HUD shows it flashing out rather than counting down.
 *
 * **Curing one is per-affliction, and the exception rather than the rule.** Most run out and
 * nothing can hurry that along — you cannot put out a molotov, and there is no general cleanse.
 * `BLEED` is the one that can be answered, by a `_stopsBleeding` item (the bandage), and it is
 * cured through `remove` naming that single type. A "clear everything" API is deliberately absent:
 * a cure should be an answer to a *specific* harm, so a new curable affliction needs a new item
 * field, not a wider hammer.
 *
 * The symmetry with buffs is deliberate and load-bearing:
 *
 * | | Buffs | Debuffs |
 * |---|---|---|
 * | Source | consuming an item (`_buff`) | being *hit* by one (`_debuff`) |
 * | Lifetime | tens of seconds | a second or two |
 * | Effect | multipliers, resistances | damage every `tickInterval` |
 * | Countered by | — | a buff resisting its `damageType` |
 *
 * **Resistance blocks a debuff outright rather than scaling it.** `applyDebuff` refuses if the
 * target resists the affliction's damage type at all — poison resistance means poison *doesn't
 * take hold*, not that it takes hold weakly. That is the crisp rule the design asked for, and it
 * makes a resistance buff a real answer to an elemental weapon rather than a rounding change. The
 * fractional side of resistance still applies to the direct hit (see `EnemySystem.damageEnemy`),
 * so the two halves of a poison grenade — the blast and the lingering cloud — are reduced and
 * cancelled respectively.
 *
 * **The ticks are damage like any other**, routed back through the normal choke points by the
 * owning system with the affliction's `damageType`. So drinking an antitoxin *while* poisoned
 * reduces the remaining ticks by the usual fraction. That isn't a cure, and it isn't a special
 * case — it falls out of the ticks being ordinary typed damage.
 *
 * Nothing here applies damage or draws anything: `update` reports what is owed and the owning
 * system pays it (`EnemySystem` per enemy, `PlayerSystem` for the player), the same division
 * `Stamina` and `AiShared` keep.
 */
import { DamageType } from './DamageType';
import type { StatusIconFill } from './StatusIconTheme';
import { NEUTRAL_MULTIPLIER, StatMultiplier } from './StatMultiplier';
// Type-only: `Entity` declares a `DebuffSet` field, so a value import would close a cycle.
import type { Entity } from '../Entity';

/*
 * There is deliberately **no cap** on simultaneous afflictions, unlike the four buff slots.
 *
 * None is needed: `apply` refreshes an affliction of a type already running rather than adding a
 * second, so the set is inherently bounded by the number of `DebuffType`s — you cannot be burning
 * twice. A cap would only ever refuse a *different* kind of harm, which is the one thing that should
 * always land. The HUD row is sized generously and stacks leftward from the health bar's end.
 */

/**
 * Seconds of remaining time at which the HUD icon starts flashing.
 *
 * A debuff carries no countdown ring — at one to two seconds a ring would be a blur — so the
 * flash *is* the "about to end" signal. Read by the HUD only; nothing behavioural changes.
 */
export const DEBUFF_FLASH_THRESHOLD = 0.7;

export enum DebuffType {
  /** Burning — what a molotov leaves on anything that stood in it. */
  BURN = 'burn',
  /** Poisoned — the lingering half of a poison weapon. Cancelled by poison resistance. */
  POISON = 'poison',
  /**
   * Shocked. Art exists (`debuff-shock`) and the machinery is generic, but no weapon applies it
   * yet — it is here so the electric side of the elemental set is one `DEBUFF_DEFS` entry plus an
   * item's `_debuff`, with no new code. Give it a `DamageType` of its own when something does.
   */
  SHOCK = 'shock',
  /**
   * Bleeding — an open wound left by a zombie's bite, and the longest, heaviest affliction in the
   * game by a wide margin (10s of 10-damage ticks against a burn's 2s of 3).
   *
   * It is the only one with an answer: a `_stopsBleeding` item ends it outright. That pairing is
   * the point of it — the numbers are deliberately lethal if ignored, so the affliction is a
   * demand to stop and use a bandage rather than a slow tax you can walk off. Every fresh bite
   * refreshes it (see `apply`), so being swarmed is what makes it unsurvivable.
   */
  BLEED = 'bleed',
  /**
   * Starving — what an empty hunger meter costs, and the only affliction with no *source* that
   * hits you: it is inflicted by a condition rather than by a weapon.
   *
   * **It has a finite duration like every other affliction, and that is deliberate.** Hunger stays
   * at zero until the player eats, which could be minutes, so the obvious reading would be an
   * "infinite duration" concept — but `DebuffSet` already has the right mechanism and it is the one
   * the molotov uses: `PlayerSystem` re-applies this every frame while hunger is zero, so the
   * duration keeps refreshing and eating is what starts the short clock running out. A lingering
   * *condition* and a lingering *hazard* turn out to be the same thing, so no new concept is needed.
   *
   * The other consequence of that: the duration below is a safety net, not a design number. Nothing
   * should ever observe it expiring, because the cure is explicit (see `stopPlayerStarving`) — it is
   * what stops a bug in the drain leaving the player starving forever.
   */
  STARVING = 'starving',
  /**
   * Slowed — a cloud of extinguisher powder in the face. The one affliction that costs speed
   * rather than health: no damage ticks, just a `multipliers` entry, resolved on read wherever
   * speed is (`DebuffSet.multiplier`). Refreshed, never stacked, by every spray tick that lands.
   */
  SLOWED = 'slowed',
}

/** What an affliction is and what it costs its victim. Purely declarative. */
export interface DebuffDef {
  type: DebuffType;
  /** Shown in the inventory's status row. */
  name: string;
  /** SpriteAtlas frame name, from `hud/debuff-icons.json`. */
  sprite: string;
  /**
   * The cell's fill behind the icon. **Fill only:** every affliction shares one danger-red border
   * (`.ui-buff--debuff` in SharedStyles.ts), which is what tells a debuff from a buff at a glance
   * when their art is alike — the stamina boost, the electricity buff and shock are all lightning.
   */
  theme: StatusIconFill;
  /**
   * The kind of damage its ticks deal — **and therefore what cancels it**, since `applyDebuff`
   * gates on resistance to this type. One field doing both jobs is what keeps "poison resistance
   * stops poison" from being a hand-wired pairing.
   */
  damageType: DamageType;
  /** Damage per tick. Small: this is a bleed, not a second hit. */
  damagePerTick: number;
  /** Seconds between ticks. */
  tickInterval: number;
  /** Seconds it lasts when the applying source doesn't override it. */
  durationSeconds: number;
  /**
   * Stat scaling while it lasts — `BuffDef.multipliers`' mirror, resolved through
   * `DebuffSet.multiplier` on read. Absent entries mean `NEUTRAL_MULTIPLIER`. An affliction with
   * multipliers and `damagePerTick: 0` is a pure status effect (the slow) and bills nothing.
   */
  multipliers?: Partial<Record<StatMultiplier, number>>;
}

export const DEBUFF_DEFS: Record<DebuffType, DebuffDef> = {
  [DebuffType.BURN]: {
    type: DebuffType.BURN,
    name: 'Burning',
    sprite: 'debuff-burn',
    theme: { fill: '#343a3f' },
    // Physical for now: fire has no resistance to be cancelled by, and inventing
    // `DamageType.FIRE` before anything resists it would add a type nothing can answer.
    // A fire-resistant suit is the moment to split it out — one entry in DamageType.ts.
    damageType: DamageType.PHYSICAL,
    damagePerTick: 3,
    tickInterval: 0.3,
    durationSeconds: 2,
  },
  [DebuffType.POISON]: {
    type: DebuffType.POISON,
    name: 'Poisoned',
    sprite: 'debuff-poison',
    theme: { fill: '#29432c' },
    damageType: DamageType.POISON,
    damagePerTick: 4,
    tickInterval: 0.3,
    durationSeconds: 3,
  },
  [DebuffType.SHOCK]: {
    type: DebuffType.SHOCK,
    name: 'Shocked',
    sprite: 'debuff-shock',
    theme: { fill: '#3f3e4f' },
    damageType: DamageType.PHYSICAL,
    damagePerTick: 5,
    tickInterval: 0.25,
    durationSeconds: 1,
  },
  [DebuffType.BLEED]: {
    type: DebuffType.BLEED,
    name: 'Bleeding',
    sprite: 'debuff-bleed',
    // The reference square's darker inner band, not its bright `#b21e1e` centre: the art is red
    // blood drops, and on a saturated red fill they all but vanished. Since desaturated with the rest
    // of the status palette.
    theme: { fill: '#4e1d1d' },
    // Physical, like BURN: nothing resists bleeding, and a `DamageType.BLEED` that no buff answers
    // would only add a type with no counter. The bandage is the counter, and it is a cure rather
    // than a resistance — see `remove`.
    damageType: DamageType.PHYSICAL,
    // 10 damage every half second for 10 seconds — 200 damage, more than double the player's base
    // health. Untreated bleeding is meant to kill; the bandage is not optional.
    damagePerTick: 10,
    tickInterval: 0.5,
    durationSeconds: 10,
  },
  [DebuffType.STARVING]: {
    type: DebuffType.STARVING,
    name: 'Starving',
    sprite: 'debuff-starving',
    // The hunger bar's lit band (`statBarHungerLit`), so the affliction reads as that meter.
    theme: { fill: '#92764d' },
    // Physical, like BURN and BLEED: hunger is not an element and a `DamageType.HUNGER` nothing
    // resists would only add a type with no counter. Food is the counter, and it is a cure.
    damageType: DamageType.PHYSICAL,
    // 2 damage a second — deliberately an order of magnitude under BLEED's 20/s. Bleeding is meant
    // to kill in ten seconds; this is attrition that nags. At 2/s an empty meter takes over three
    // minutes to finish a full-health player, which is long enough to fight your way to a meal and
    // short enough that ignoring it is a slow, visible loss rather than a free ride.
    damagePerTick: 2,
    tickInterval: 1,
    // A safety net rather than a design number — see `DebuffType.STARVING`. Comfortably longer than
    // a frame so the per-frame refresh can never leave a gap, and short enough that eating clears
    // the badge promptly even if the explicit cure were ever missed.
    durationSeconds: 3,
  },
  [DebuffType.SLOWED]: {
    type: DebuffType.SLOWED,
    name: 'Slowed',
    // TODO-HUMAN-ADD-ART: no slow/frost icon in `hud/debuff-icons` yet; shock's stands in.
    sprite: 'debuff-shock',
    theme: { fill: '#3a4650' },
    // Physical, so nothing resists it — there is no cold or powder damage type to answer.
    damageType: DamageType.PHYSICAL,
    // No damage: the extinguisher's own 1-per-tick hit is the harm; this is the hindrance.
    damagePerTick: 0,
    tickInterval: 1,
    // Half speed, gone 1.5 s after the spray stops landing — each tick refreshes the clock, and
    // a second application replaces rather than multiplies (one record per type).
    durationSeconds: 1.5,
    multipliers: { [StatMultiplier.SPEED]: 0.5 },
  },
};

/**
 * What an item's or ability's `_debuff` metadata declares: which affliction, and optionally for
 * how long. Omitting the duration takes the def's own, so most sources name only the type.
 */
export interface DebuffApplication {
  type: DebuffType;
  /** Overrides `DebuffDef.durationSeconds` — a weaker gas cloud, a longer-burning fuel. */
  durationSeconds?: number;
  /** What to report as the damage source of this affliction's ticks, in place of its type — e.g. an enemy's fire. */
  source?: string;
}

/**
 * One active affliction, and the shape persisted for the player.
 *
 * `elapsed` counts up and `tickTimer` counts down to the next payment, both advanced only by a
 * `dt` from the live game loop — so pausing or opening the inventory freezes an affliction exactly
 * as it freezes a buff, and **a refresh or a reload cannot shake one off**: the record is saved
 * with the progress it had.
 */
export interface DebuffRecord {
  type: DebuffType;
  elapsed: number;
  duration: number;
  /** Seconds until the next damage tick. */
  tickTimer: number;
  /** The latest applier's `DebuffApplication.source`; absent reads as the affliction's type. */
  source?: string;
}

/** Seconds left on an affliction, floored at 0. */
export function debuffRemaining(record: DebuffRecord): number {
  return Math.max(0, record.duration - record.elapsed);
}

/** Damage one frame's worth of ticks owes, already grouped by the type it should be dealt as. */
export interface DebuffTick {
  damage: number;
  damageType: DamageType;
  /** Which affliction is owed — reported as the damage's source. */
  type: DebuffType;
  /** Overrides `type` as the reported source, when the applier set one. */
  source?: string;
}

/** Shared empty result, so the common "nothing is afflicted" frame allocates nothing. */
const NO_TICKS: readonly DebuffTick[] = [];

/** The afflictions one entity is carrying. */
export class DebuffSet {
  private records: DebuffRecord[] = [];

  /** Bumped by every structural change, so the player's save is written on change only. */
  revision = 0;

  get isEmpty(): boolean {
    return this.records.length === 0;
  }

  /**
   * Active afflictions, **least remaining first** — the same ordering rule the buff row uses, so
   * the icon about to vanish is always the outermost one. Freshly allocated; don't retain it.
   */
  get active(): DebuffRecord[] {
    return [...this.records].sort((a, b) => debuffRemaining(a) - debuffRemaining(b));
  }

  /**
   * The combined multiplier the active afflictions apply to a stat, or 1 when none touch it —
   * `BuffSet.multiplier`'s mirror, so speed reads compose `buffs × debuffs` generically.
   */
  multiplier(stat: StatMultiplier): number {
    if (this.records.length === 0) return NEUTRAL_MULTIPLIER;
    return this.records.reduce(
      (product, record) => product * (DEBUFF_DEFS[record.type].multipliers?.[stat] ?? NEUTRAL_MULTIPLIER),
      NEUTRAL_MULTIPLIER,
    );
  }

  has(type: DebuffType): boolean {
    return this.records.some((r) => r.type === type);
  }

  remainingOf(type: DebuffType): number {
    const record = this.records.find((r) => r.type === type);
    return record ? debuffRemaining(record) : 0;
  }

  /**
   * Inflicts an affliction, or **refreshes one already running back to its full duration**.
   *
   * The refresh is what makes a lingering hazard work: standing in a molotov re-applies burning on
   * every damage tick, so the two-second clock only starts running down once the victim steps out
   * of the fire. A proximity hazard therefore needs no "am I still inside?" state of its own — it
   * just keeps applying, and leaving stops the refreshes.
   *
   * Prefer `applyDebuff` over calling this directly: it is the one that honours resistance.
   */
  apply(application: DebuffApplication): void {
    const def = DEBUFF_DEFS[application.type];
    const duration = application.durationSeconds ?? def.durationSeconds;

    const existing = this.records.find((r) => r.type === application.type);
    if (existing) {
      existing.elapsed = 0;
      existing.duration = duration;
      existing.source = application.source;
      // The tick timer is deliberately NOT reset: a victim standing in fire should be billed on a
      // steady cadence, not have the next tick pushed back by every refresh — which, at a refresh
      // rate faster than the tick interval, would mean never being billed at all.
      this.revision++;
      return;
    }

    this.records.push({
      type: application.type,
      elapsed: 0,
      duration,
      // First tick lands one interval in, so an affliction is never a free instant extra hit on
      // top of the blow that applied it.
      tickTimer: def.tickInterval,
      source: application.source,
    });
    this.revision++;
  }

  /**
   * Advances every affliction and returns the damage owed this frame, grouped by damage type.
   *
   * The owning system pays it through its usual damage choke point — this class deliberately
   * cannot damage anything, so an affliction's hit gets the same feedback (number, blood, sound)
   * as any other and can't bypass a kill path.
   */
  update(dt: number): readonly DebuffTick[] {
    if (this.records.length === 0) return NO_TICKS;

    let ticks: DebuffTick[] | null = null;
    let expired = false;

    for (const record of this.records) {
      const def = DEBUFF_DEFS[record.type];
      record.elapsed += dt;
      record.tickTimer -= dt;
      // A loop, not an `if`: a frame longer than the interval (a stall, a slow device) still owes
      // every tick it covered rather than silently dropping them.
      while (record.tickTimer <= 0) {
        record.tickTimer += def.tickInterval;
        // A status-only affliction (the slow) bills nothing, so no zero-damage hit is reported.
        if (def.damagePerTick > 0) (ticks ??= []).push({ damage: def.damagePerTick, damageType: def.damageType, type: def.type, source: record.source });
      }
      if (record.elapsed >= record.duration) expired = true;
    }

    if (expired) {
      this.records = this.records.filter((r) => r.elapsed < r.duration);
      this.revision++;
    }

    return ticks ?? NO_TICKS;
  }

  /**
   * Cures one affliction outright, reporting whether the victim actually had it.
   *
   * **Deliberately one named type, not a cleanse.** A bandage stops bleeding; it does nothing about
   * poison or fire, and an "end every affliction" call would quietly make it the answer to all of
   * them the moment a second curable type existed. The return value is what lets the caller tell a
   * bandage that saved you from one spent on a scratch.
   */
  remove(type: DebuffType): boolean {
    const before = this.records.length;
    this.records = this.records.filter((r) => r.type !== type);
    if (this.records.length === before) return false;
    this.revision++;
    return true;
  }

  /** Clears everything — a death or a new game, never a cure. */
  clear(): void {
    if (this.records.length === 0) return;
    this.records = [];
    this.revision++;
  }

  /**
   * Replaces the set from persisted records — the load path. Drops anything already finished, any
   * type that no longer exists, and any duplicate of a type, rather than trusting the save: one
   * record per type is the invariant `apply` maintains, and it is what makes the set self-bounding.
   */
  replaceAll(records: readonly DebuffRecord[]): void {
    const seen = new Set<DebuffType>();
    this.records = records
      .filter((r) => {
        if (DEBUFF_DEFS[r.type] === undefined || r.duration <= 0 || r.elapsed >= r.duration) return false;
        if (seen.has(r.type)) return false;
        seen.add(r.type);
        return true;
      })
      .map((r) => ({ ...r }));
    this.revision++;
  }

  snapshot(): DebuffRecord[] {
    return this.records.map((r) => ({ ...r }));
  }
}

/**
 * The player's afflictions. A module singleton for the same reason `playerBuffs` is one — the store
 * has to reach it without importing `Player`. `Player` points its inherited `debuffs` field here.
 */
export const playerDebuffs = new DebuffSet();

/**
 * Inflicts an affliction on an entity **unless it resists that damage type**, reporting whether it
 * took hold.
 *
 * This is the single gate, and every hazard goes through it, so "poison resistance stops poison"
 * is enforced in one place rather than remembered at each weapon. The check is deliberately
 * *binary* while direct damage is fractional — see the file docblock.
 */
export function applyDebuff(entity: Entity, application: DebuffApplication): boolean {
  const def = DEBUFF_DEFS[application.type];
  // Resistance is the only thing that can refuse an affliction — there is no slot limit to fail
  // against. See the note at the top of the file.
  if (entity.buffs.damageTaken(def.damageType) < 1) return false;
  entity.debuffs.apply(application);
  return true;
}
