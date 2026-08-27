import { describe, expect, it } from 'vitest';
import {
  BUFF_DEFS,
  BuffSet,
  BuffType,
  buffRemaining,
  MAX_ACTIVE_BUFFS,
} from '../entities/traits/Buffs';
import { DamageType, DEFAULT_DAMAGE_TYPE } from '../entities/traits/DamageType';
import {
  applyDebuff,
  DEBUFF_DEFS,
  DebuffSet,
  DebuffType,
} from '../entities/traits/Debuffs';
import { ENEMY_TYPES } from '../entities/actors/EnemyTypes';
import type { Entity } from '../entities/Entity';
import { ITEM_REGISTRY } from '../entities/items/ItemRegistry';
import { ItemId } from '../entities/items/ItemId';
import { StatMultiplier } from '../entities/traits/StatMultiplier';

/**
 * Covers the two things about buffs that are easy to get silently wrong and impossible to
 * eyeball: the slot-contention rules, and the resistance arithmetic. A resistance bug reads as
 * "the number looked the same", which is exactly the report that prompted these.
 */
describe('BuffSet slots', () => {
  const dose = (type: BuffType, durationSeconds: number) => ({ type, durationSeconds });

  it('refills an existing buff of the same type rather than taking a second slot', () => {
    const buffs = new BuffSet();
    buffs.apply(dose(BuffType.POISON_RESIST, 20));
    buffs.update(15);
    buffs.apply(dose(BuffType.POISON_RESIST, 20));

    expect(buffs.active).toHaveLength(1);
    expect(buffs.remainingOf(BuffType.POISON_RESIST)).toBe(20);
  });

  it('replaces the buff with the least time left once every slot is taken', () => {
    const buffs = new BuffSet();
    // Four distinct buffs, deliberately staggered so the shortest is unambiguous.
    buffs.apply(dose(BuffType.STAMINA_BOOST, 40));
    buffs.apply(dose(BuffType.STRENGTH, 30));
    buffs.apply(dose(BuffType.POISON_RESIST, 5));
    buffs.apply(dose(BuffType.HEALTH, 20));
    expect(buffs.active).toHaveLength(MAX_ACTIVE_BUFFS);

    buffs.apply(dose(BuffType.WATER, 60));

    expect(buffs.active).toHaveLength(MAX_ACTIVE_BUFFS);
    expect(buffs.has(BuffType.WATER)).toBe(true);
    // The 5s one was the cheapest thing to lose; everything else survives.
    expect(buffs.has(BuffType.POISON_RESIST)).toBe(false);
    expect(buffs.has(BuffType.STAMINA_BOOST)).toBe(true);
  });

  it('orders active buffs least-remaining-first, so the leftmost icon is the next to go', () => {
    const buffs = new BuffSet();
    buffs.apply(dose(BuffType.STAMINA_BOOST, 30));
    buffs.apply(dose(BuffType.STRENGTH, 10));
    buffs.apply(dose(BuffType.WATER, 20));

    expect(buffs.active.map((r) => r.type)).toEqual([
      BuffType.STRENGTH, BuffType.WATER, BuffType.STAMINA_BOOST,
    ]);
  });

  it('notifies onExpired once per finished buff and drops it', () => {
    const buffs = new BuffSet();
    const expired: BuffType[] = [];
    buffs.onExpired = (type) => expired.push(type);

    buffs.apply(dose(BuffType.POISON_RESIST, 2));
    buffs.apply(dose(BuffType.STRENGTH, 10));
    buffs.update(3);

    expect(expired).toEqual([BuffType.POISON_RESIST]);
    expect(buffs.has(BuffType.POISON_RESIST)).toBe(false);
    expect(buffs.has(BuffType.STRENGTH)).toBe(true);

    // And not again on later frames — the notification is the edge, not the state.
    buffs.update(1);
    expect(expired).toHaveLength(1);
  });

  it('resumes a persisted buff from its remaining time and drops finished ones', () => {
    const buffs = new BuffSet();
    buffs.replaceAll([
      { type: BuffType.STAMINA_BOOST, elapsed: 25, duration: 30 },
      { type: BuffType.STRENGTH, elapsed: 30, duration: 30 },
    ]);

    expect(buffs.active).toHaveLength(1);
    expect(buffRemaining(buffs.active[0])).toBe(5);
  });
});

describe('resistance', () => {
  it('passes everything through when no buff resists the type', () => {
    const buffs = new BuffSet();
    expect(buffs.damageTaken(DamageType.POISON)).toBe(1);

    buffs.apply({ type: BuffType.STRENGTH, durationSeconds: 10 });
    expect(buffs.damageTaken(DamageType.POISON)).toBe(1);
  });

  it('reduces only the resisted type, leaving physical untouched', () => {
    const buffs = new BuffSet();
    buffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 20 });

    // 70% resisted → 30% gets through.
    expect(buffs.damageTaken(DamageType.POISON)).toBeCloseTo(0.3);
    expect(buffs.damageTaken(DamageType.PHYSICAL)).toBe(1);
    expect(buffs.damageTaken(DEFAULT_DAMAGE_TYPE)).toBe(1);
  });

  it('stops resisting the moment the buff expires', () => {
    const buffs = new BuffSet();
    buffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 5 });
    buffs.update(6);
    expect(buffs.damageTaken(DamageType.POISON)).toBe(1);
  });
});

describe('buff-bearing items', () => {
  it('the poison tube grants poison resistance and no offensive stat', () => {
    const buff = ITEM_REGISTRY[ItemId.POISON_TUBE].metadata?._buff;
    expect(buff?.type).toBe(BuffType.POISON_RESIST);

    const def = BUFF_DEFS[BuffType.POISON_RESIST];
    expect(def.resistances?.[DamageType.POISON]).toBeGreaterThan(0);
    expect(def.multipliers?.[StatMultiplier.ATTACK]).toBeUndefined();
  });

  it('the poison grenade differs from the frag grenade only by its damage type', () => {
    const frag = { ...ITEM_REGISTRY[ItemId.GRENADE].metadata };
    const poison = { ...ITEM_REGISTRY[ItemId.POISON_GRENADE].metadata };

    expect(poison._damageType).toBe(DamageType.POISON);
    expect(frag._damageType).toBeUndefined();
    expect(poison.attackStat).toBe(frag.attackStat);
    expect(poison._blastRadius).toBe(frag._blastRadius);
  });

  it('the Wingbull drink deepens the stamina pool without touching a stat', () => {
    const buff = ITEM_REGISTRY[ItemId.WINGBULL_DRINK].metadata?._buff;
    expect(buff?.type).toBe(BuffType.STAMINA_BOOST);

    const buffs = new BuffSet();
    buffs.apply(buff!);
    expect(buffs.staminaMaxMultiplier).toBeGreaterThan(1);
    expect(buffs.staminaDrainMultiplier).toBeLessThan(1);
    expect(buffs.multiplier(StatMultiplier.SPEED)).toBe(1);
  });
});

describe('DebuffSet', () => {
  it('bills damage on the tick interval, not on application', () => {
    const debuffs = new DebuffSet();
    debuffs.apply({ type: DebuffType.POISON });
    const def = DEBUFF_DEFS[DebuffType.POISON];

    // Applying costs nothing on its own — the blow that applied it already did its damage.
    expect(debuffs.update(0)).toHaveLength(0);

    const ticks = debuffs.update(def.tickInterval);
    expect(ticks).toHaveLength(1);
    expect(ticks[0].damage).toBe(def.damagePerTick);
    expect(ticks[0].damageType).toBe(def.damageType);
  });

  it('owes every tick a long frame covered rather than dropping them', () => {
    const debuffs = new DebuffSet();
    debuffs.apply({ type: DebuffType.POISON });
    const def = DEBUFF_DEFS[DebuffType.POISON];

    // 3.5 intervals rather than exactly 3: a frame landing precisely on a tick boundary is a
    // floating-point coin flip between 3 and 4, and which side it falls on is not behaviour worth
    // pinning down. What matters is that a long frame owes every whole interval it covered.
    expect(debuffs.update(def.tickInterval * 3.5)).toHaveLength(3);
  });

  it('expires on its own and then owes nothing', () => {
    const debuffs = new DebuffSet();
    debuffs.apply({ type: DebuffType.BURN, durationSeconds: 1 });
    debuffs.update(1.5);
    expect(debuffs.has(DebuffType.BURN)).toBe(false);
    expect(debuffs.update(10)).toHaveLength(0);
  });

  it('refreshes the duration but keeps the tick cadence, so a hazard still bills you', () => {
    const debuffs = new DebuffSet();
    const def = DEBUFF_DEFS[DebuffType.BURN];
    debuffs.apply({ type: DebuffType.BURN, durationSeconds: 2 });

    // Stand in the fire: refreshed faster than the tick interval.
    let ticks = 0;
    for (let i = 0; i < 20; i++) {
      debuffs.apply({ type: DebuffType.BURN, durationSeconds: 2 });
      ticks += debuffs.update(def.tickInterval / 2).length;
    }
    // Refreshing must not push the next tick back forever — the victim is still being billed.
    expect(ticks).toBeGreaterThan(0);
    // And the clock has been held near full throughout: it only starts running down once the
    // refreshes stop, which is what makes stepping out of the fire the thing that ends it.
    expect(debuffs.remainingOf(DebuffType.BURN)).toBeGreaterThan(2 - def.tickInterval);
  });

  it('resumes a persisted affliction, so a reload is not a cure', () => {
    const debuffs = new DebuffSet();
    debuffs.replaceAll([
      { type: DebuffType.POISON, elapsed: 2, duration: 3, tickTimer: 0.1 },
    ]);
    expect(debuffs.remainingOf(DebuffType.POISON)).toBeCloseTo(1);
  });
});

describe('resistance cancels an affliction outright', () => {
  /** Minimal stand-in for an Entity: `applyDebuff` only reads these two sets. */
  const target = () => ({ buffs: new BuffSet(), debuffs: new DebuffSet() }) as unknown as Entity;

  it('takes hold on an unprotected target', () => {
    const victim = target();
    expect(applyDebuff(victim, { type: DebuffType.POISON })).toBe(true);
    expect(victim.debuffs.has(DebuffType.POISON)).toBe(true);
  });

  it('is refused when the target resists that damage type', () => {
    const victim = target();
    victim.buffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 20 });

    expect(applyDebuff(victim, { type: DebuffType.POISON })).toBe(false);
    expect(victim.debuffs.has(DebuffType.POISON)).toBe(false);
  });

  it('still allows an affliction of a type it does not resist', () => {
    const victim = target();
    victim.buffs.apply({ type: BuffType.POISON_RESIST, durationSeconds: 20 });

    expect(applyDebuff(victim, { type: DebuffType.BURN })).toBe(true);
  });
});

/**
 * Bleeding is the only affliction with a cure, and the cure is the part that can silently rot: a
 * `remove` that cleared the whole set, or a bandage that forgot to declare `_stopsBleeding`, both
 * still compile and both read in-game as "the bandage did nothing".
 */
describe('bleeding and the bandage', () => {
  it('bills 10 damage every half second for 10 seconds', () => {
    const def = DEBUFF_DEFS[DebuffType.BLEED];
    expect(def.damagePerTick).toBe(10);
    expect(def.tickInterval).toBe(0.5);
    expect(def.durationSeconds).toBe(10);
  });

  it('refreshes to a full duration on a second bite rather than stacking', () => {
    const set = new DebuffSet();
    set.apply({ type: DebuffType.BLEED });
    set.update(6);
    expect(set.remainingOf(DebuffType.BLEED)).toBeCloseTo(4);

    set.apply({ type: DebuffType.BLEED });
    expect(set.active.length).toBe(1);
    expect(set.remainingOf(DebuffType.BLEED)).toBeCloseTo(10);
  });

  it('is cured by remove, which reports whether there was anything to cure', () => {
    const set = new DebuffSet();
    set.apply({ type: DebuffType.BLEED });

    expect(set.remove(DebuffType.BLEED)).toBe(true);
    expect(set.has(DebuffType.BLEED)).toBe(false);
    // A bandage spent on a scratch says so, so a caller can tell the two apart.
    expect(set.remove(DebuffType.BLEED)).toBe(false);
  });

  it('cures only bleeding, leaving other afflictions running', () => {
    const set = new DebuffSet();
    set.apply({ type: DebuffType.BLEED });
    set.apply({ type: DebuffType.BURN });

    set.remove(DebuffType.BLEED);
    expect(set.has(DebuffType.BURN)).toBe(true);
  });

  it('is stopped by the medical items and nothing else', () => {
    // Pinned as a set rather than a count: the risk isn't that the list grows, it's that something
    // that has no business closing a wound (a drink, a weapon) picks the flag up unnoticed.
    const curers = Object.values(ITEM_REGISTRY).filter((d) => d.metadata?._stopsBleeding);
    expect(curers.map((d) => d.id).sort()).toEqual([ItemId.BANDAGE, ItemId.MED_KIT].sort());
    // Consuming one is the only way to apply the effect, so each has to be consumable.
    for (const def of curers) expect(def.consumable, `${def.id} is not consumable`).toBe(true);
  });
});

/**
 * `biteCausesBleed` is optional, and the two things worth pinning are that it stays a probability
 * and that the boss stays out of it — a `1.2` or a Brute that bleeds you would both be a quiet
 * balance catastrophe rather than a crash.
 */
describe('bite-causes-bleed chances', () => {
  it('is a probability wherever it is declared', () => {
    for (const [type, def] of Object.entries(ENEMY_TYPES)) {
      const chance = def.biteCausesBleed;
      if (chance === undefined) continue;
      expect(chance, `${type} chance out of range`).toBeGreaterThan(0);
      expect(chance, `${type} chance out of range`).toBeLessThanOrEqual(1);
    }
  });

  it('leaves bosses out of it', () => {
    for (const [type, def] of Object.entries(ENEMY_TYPES)) {
      if (!def.boss) continue;
      expect(def.biteCausesBleed, `boss ${type} should not cause bleeding`).toBeUndefined();
    }
  });

  it('is declared by at least one ordinary type, or the feature is unreachable', () => {
    const biters = Object.values(ENEMY_TYPES).filter((d) => d.biteCausesBleed);
    expect(biters.length).toBeGreaterThan(0);
  });
});
