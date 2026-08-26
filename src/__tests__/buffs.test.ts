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
