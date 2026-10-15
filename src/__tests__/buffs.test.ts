import { describe, expect, it, vi } from 'vitest';
import { GAME_CONFIG } from '../content/gameConfig';
import { abilitiesOf, STATUS_EFFECTS } from '../content/statusEffects';
import * as Rng from '../Rng';
import { ambientEffectsAt } from '../content/ambientEffects';
import {
	applyBuff,
	BUFF_DEFS,
	BuffSet,
	BuffType,
	buffRemaining,
	buffsOf,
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
import {
	PLAYER_DASH_STAMINA_COST,
	PLAYER_HUNGER_DASH_COST,
	PLAYER_HUNGER_DRAIN_PER_SECOND,
	PLAYER_HUNGER_SPRINT_MULTIPLIER,
	PLAYER_MAX_HUNGER,
	PLAYER_SPRINT,
	PLAYER_STAMINA,
} from '../entities/actors/PlayerConfig';
import { StatMultiplier } from '../entities/traits/StatMultiplier';
import { StaminaPool } from '../entities/traits/Stamina';

/**
 * Covers the two things about buffs that are easy to get silently wrong and impossible to
 * eyeball: the slot-contention rules, and the resistance arithmetic. A resistance bug reads as
 * "the number looked the same", which is exactly the report that prompted these.
 */
describe('BuffSet slots', () => {
	const dose = (type: BuffType, durationSeconds: number) => ({
		type,
		durationSeconds,
	});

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
			BuffType.STRENGTH,
			BuffType.WATER,
			BuffType.STAMINA_BOOST,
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
		const [buff] = buffsOf(ITEM_REGISTRY[ItemId.POISON_TUBE].metadata?._buff);
		expect(buff?.type).toBe(BuffType.POISON_RESIST);

		const def = BUFF_DEFS[BuffType.POISON_RESIST];
		expect(def.resistances?.[DamageType.POISON]).toBeGreaterThan(0);
		expect(def.multipliers?.[StatMultiplier.ATTACK]).toBeUndefined();
	});

	it('the energy drinks grant speed and stamina together', () => {
		for (const id of [ItemId.WHITE_MONSTER, ItemId.NICOTINE_POUCH]) {
			const types = buffsOf(ITEM_REGISTRY[id].metadata?._buff).map(
				(b) => b.type,
			);
			expect(types, id).toEqual([BuffType.ELECTRICITY, BuffType.STAMINA_BOOST]);
		}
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
		const [buff] = buffsOf(
			ITEM_REGISTRY[ItemId.WINGBULL_DRINK].metadata?._buff,
		);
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
		expect(debuffs.remainingOf(DebuffType.BURN)).toBeGreaterThan(
			2 - def.tickInterval,
		);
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
	const target = () =>
		({ buffs: new BuffSet(), debuffs: new DebuffSet() }) as unknown as Entity;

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
 * `remove` that cleared the whole set, or a bandage that forgot to declare `_cures`, both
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
		const curers = Object.values(ITEM_REGISTRY).filter((d) =>
			d.metadata?._cures?.includes(DebuffType.BLEED),
		);
		expect(curers.map((d) => d.id).sort()).toEqual(
			[ItemId.BANDAGE, ItemId.MED_KIT].sort(),
		);
		// Consuming one is the only way to apply the effect, so each has to be consumable.
		for (const def of curers)
			expect(def.consumable, `${def.id} is not consumable`).toBe(true);
	});
});

/**
 * `biteCausesBleed` is optional, and the two things worth pinning are that it stays a probability
 * and that the boss stays out of it — a `1.2` or a Sand Golem that bleeds you would both be a quiet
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
			expect(
				def.biteCausesBleed,
				`boss ${type} should not cause bleeding`,
			).toBeUndefined();
		}
	});

	it('is declared by at least one ordinary type, or the feature is unreachable', () => {
		const biters = Object.values(ENEMY_TYPES).filter((d) => d.biteCausesBleed);
		expect(biters.length).toBeGreaterThan(0);
	});
});

/**
 * Regeneration is the first buff with a *per-frame* effect rather than a value resolved on read, so
 * the thing worth pinning is that it is still resolved generically — a tick that switched on
 * `BuffType.REGENERATION` would compile and work, and would be the one thing the buff system has
 * never done.
 */
describe('regeneration buffs', () => {
	it('reports a heal rate only while a healing buff is up, and sums rather than multiplies', () => {
		const buffs = new BuffSet();
		expect(buffs.healPerSecond).toBe(0);

		// A non-healing buff must not contribute — this is the "read the field, not the type" check.
		buffs.apply({ type: BuffType.STRENGTH, durationSeconds: 10 });
		expect(buffs.healPerSecond).toBe(0);

		const rate = BUFF_DEFS[BuffType.REGENERATION].healPerSecond!;
		expect(rate).toBeGreaterThan(0);
		buffs.apply({ type: BuffType.REGENERATION, durationSeconds: 10 });
		expect(buffs.healPerSecond).toBe(rate);
	});

	it('stops dripping the moment it expires', () => {
		const buffs = new BuffSet();
		buffs.apply({ type: BuffType.REGENERATION, durationSeconds: 5 });
		buffs.update(6);
		expect(buffs.healPerSecond).toBe(0);
	});

	it('accumulates a whole health point out of many sub-integer frames', () => {
		// The accumulator PlayerBuffs.applyRegeneration implements, in miniature: at 60fps a 6 HP/s
		// drip owes 0.1 HP a frame, and paying that straight into an integer health value would round
		// every frame away to nothing. Over a second it must add up to exactly the rate.
		const buffs = new BuffSet();
		buffs.apply({ type: BuffType.REGENERATION, durationSeconds: 10 });

		let carry = 0;
		let paid = 0;
		for (let i = 0; i < 60; i++) {
			carry += buffs.healPerSecond * (1 / 60);
			const whole = Math.floor(carry);
			carry -= whole;
			paid += whole;
		}
		const rate = BUFF_DEFS[BuffType.REGENERATION].healPerSecond!;
		// Nothing is lost: whatever hasn't been paid is still banked in the carry, to within floating
		// point. That is the property that matters — a rounding-per-frame implementation loses it all.
		expect(paid + carry).toBeCloseTo(rate);
		// And the payout is in whole points, at most one behind, so the drip reads as increments.
		expect(paid).toBeGreaterThanOrEqual(rate - 1);
		expect(Number.isInteger(paid)).toBe(true);
	});

	it('is how the slow-acting medical items heal, instead of a flat heal', () => {
		// Pinned as a set for the same reason `_cures` is: the risk is a food item quietly
		// picking up a heal, or a drip losing its buff and becoming a no-op consumable.
		const drips = Object.values(ITEM_REGISTRY).filter((d) =>
			buffsOf(d.metadata?._buff).some((b) => b.type === BuffType.REGENERATION),
		);
		expect(drips.map((d) => d.id).sort()).toEqual([ItemId.MORPHINE].sort());
		for (const def of drips) {
			expect(def.consumable, `${def.id} is not consumable`).toBe(true);
			// A drip and a flat heal on one item would be two answers to the same question.
			expect(
				def.metadata?.healAmount,
				`${def.id} heals flat as well as dripping`,
			).toBeUndefined();
			expect(buffsOf(def.metadata?._buff)[0]?.durationSeconds).toBeGreaterThan(
				0,
			);
		}
	});
});

/**
 * Starvation, and the consumable split it exists to enforce. The failure this guards is the one the
 * feature was built to fix and could silently return: an edible item healing you, which makes food
 * and medicine interchangeable again.
 */
describe('hunger and starvation', () => {
	it('drains the whole meter over half an hour of play', () => {
		// Stated as the time to empty rather than as the rate, because the rate is a number nobody can
		// sanity-check and the duration is the actual design decision.
		expect(PLAYER_MAX_HUNGER / PLAYER_HUNGER_DRAIN_PER_SECOND).toBeCloseTo(
			30 * 60,
		);
	});

	it('nags rather than kills, unlike bleeding', () => {
		const starving = DEBUFF_DEFS[DebuffType.STARVING];
		const bleed = DEBUFF_DEFS[DebuffType.BLEED];
		const dps = (d: typeof starving) => d.damagePerTick / d.tickInterval;
		expect(dps(starving)).toBeLessThan(dps(bleed) / 5);
		// And it must actually cost something, or an empty meter is free.
		expect(dps(starving)).toBeGreaterThan(0);
	});

	it('stays in force indefinitely while re-applied, and expires once the refreshes stop', () => {
		// The molotov's mechanism, which is what lets an open-ended condition use a finite duration —
		// see DebuffType.STARVING. Refreshed on the same coarse cadence `refreshPlayerStarving` uses.
		const set = new DebuffSet();
		const def = DEBUFF_DEFS[DebuffType.STARVING];
		let ticks = 0;
		for (let i = 0; i < 40; i++) {
			if (set.remainingOf(DebuffType.STARVING) <= def.durationSeconds / 2) {
				set.apply({ type: DebuffType.STARVING });
			}
			ticks += set.update(def.tickInterval).length;
		}
		// Far longer than one duration, and still afflicted and still being billed.
		expect(set.has(DebuffType.STARVING)).toBe(true);
		expect(ticks).toBeGreaterThan(def.durationSeconds / def.tickInterval);

		// Eat: the refreshes stop, and the affliction runs out on its own.
		set.update(def.durationSeconds + 1);
		expect(set.has(DebuffType.STARVING)).toBe(false);
	});

	it('is cured outright by name, leaving other afflictions running', () => {
		const set = new DebuffSet();
		set.apply({ type: DebuffType.STARVING });
		set.apply({ type: DebuffType.BLEED });

		expect(set.remove(DebuffType.STARVING)).toBe(true);
		expect(set.has(DebuffType.STARVING)).toBe(false);
		// Eating is not first aid.
		expect(set.has(DebuffType.BLEED)).toBe(true);
		expect(set.remove(DebuffType.STARVING)).toBe(false);
	});

	it('never lets one consumable feed and heal at once', () => {
		// The whole point of the split: a loaf of bread and a syringe must not be the same item with a
		// different sprite. Nothing declares both meters.
		for (const def of Object.values(ITEM_REGISTRY)) {
			const m = def.metadata;
			if (!m?.hungerRestore) continue;
			expect(m.healAmount, `${def.id} both feeds and heals`).toBeUndefined();
			expect(
				def.consumable,
				`${def.id} restores hunger but is not consumable`,
			).toBe(true);
			expect(m.hungerRestore, `${def.id} restore out of range`).toBeGreaterThan(
				0,
			);
			expect(
				m.hungerRestore,
				`${def.id} restore out of range`,
			).toBeLessThanOrEqual(PLAYER_MAX_HUNGER);
		}
	});

	it('leaves healing to the medical items only', () => {
		// The other direction of the same rule, pinned as a set — a food item regaining `healAmount` is
		// exactly the regression this feature undid.
		const healers = Object.values(ITEM_REGISTRY).filter(
			(d) => d.metadata?.healAmount,
		);
		expect(healers.map((d) => d.id).sort()).toEqual(
			[ItemId.BANDAGE, ItemId.MED_KIT, ItemId.SYRINGE].sort(),
		);
	});

	it('gives every food and drink a way to feed you', () => {
		// A consumable that does nothing at all is a slot the player wastes; each of these must feed,
		// heal, buff, or cure. Guards a food item losing its restore in an edit rather than gaining one.
		const inert = Object.values(ITEM_REGISTRY).filter((d) => {
			const m = d.metadata;
			return (
				d.consumable &&
				!m?.hungerRestore &&
				!m?.healAmount &&
				!m?._buff &&
				!m?._cures
			);
		});
		expect(inert.map((d) => d.id)).toEqual([]);
	});
});

/**
 * Starving suspends the stamina refill, which is the mechanical bite of the hunger meter: the damage
 * is a nag, but losing the sprint is what the player actually feels. Worth pinning because the block
 * is a per-frame *argument* — nothing latches it, so a caller that stops passing it silently restores
 * free regen.
 */
describe('an empty stomach stops stamina regenerating', () => {
	/**
	 * The player's shape, in miniature: a pool that refills after a short delay. Note `drain` takes
	 * absolute points, not a rate — the caller has already multiplied by `dt`.
	 */
	const pool = () =>
		new StaminaPool({
			max: 100,
			regenPerSecond: 20,
			regenDelay: 0.5,
			exhaustionDuration: 0.5,
		});

	it('refills normally when not blocked', () => {
		const p = pool();
		p.drain(50);
		// Two calls: the first frame only walks the regen delay down (StaminaPool.update returns early
		// while it is pending), so a single long frame would refill nothing whether blocked or not.
		p.update(1);
		p.update(1);
		expect(p.fraction).toBeGreaterThan(0.5);
	});

	it('does not gain a single point while blocked, however long it waits', () => {
		const p = pool();
		p.drain(50);
		const spent = p.fraction;
		for (let i = 0; i < 600; i++) p.update(1 / 60, false, true);
		expect(p.fraction).toBe(spent);
	});

	it('does not bank the regen delay while blocked, so eating is not an instant refill', () => {
		const blocked = pool();
		blocked.drain(50);
		// Long enough that a delay ticking down underneath the block would have finished several times.
		for (let i = 0; i < 600; i++) blocked.update(1 / 60, false, true);

		const fresh = pool();
		fresh.drain(50);

		// One frame after the block lifts, the blocked pool is exactly where a just-spent one is: still
		// waiting out its delay rather than snapping back.
		blocked.update(1 / 60);
		fresh.update(1 / 60);
		expect(blocked.fraction).toBeCloseTo(fresh.fraction);
	});

	it('still counts the breather down, so starving cannot root the player in place', () => {
		// Being unable to sprint is the penalty; being unable to walk would be a soft lock.
		const p = pool();
		p.drain(100);
		expect(p.isExhausted).toBe(true);
		p.update(1, false, true);
		expect(p.isExhausted).toBe(false);
	});
});

/**
 * Exertion feeding the hunger meter. All arithmetic over the tuning constants rather than over a
 * running `PlayerSystem`, which needs a Pixi stage — what is worth pinning here isn't the wiring but
 * the *balance*, since every one of these numbers is a judgement that reads as plausible while being
 * badly wrong. "Sprinting costs a bit more" and "sprinting starves you in three minutes" look
 * identical in a diff.
 */
describe('exertion costs hunger', () => {
	/** Minutes to empty a full meter at a given points-per-second drain. */
	const minutesToEmpty = (perSecond: number) =>
		PLAYER_MAX_HUNGER / perSecond / 60;

	it('costs more to sprint than to walk, but never less', () => {
		expect(PLAYER_HUNGER_SPRINT_MULTIPLIER).toBeGreaterThan(1);
	});

	it('leaves a sprinter with a session, not a stopwatch', () => {
		// The lower bound is the honest worst case: sprinting every single second, which the stamina
		// pool does not actually permit (see below). Even that has to leave a quarter of an hour.
		const sprintDrain =
			PLAYER_HUNGER_DRAIN_PER_SECOND * PLAYER_HUNGER_SPRINT_MULTIPLIER;
		expect(minutesToEmpty(sprintDrain)).toBeGreaterThanOrEqual(15);
		// And it must be materially worse than not sprinting, or the surcharge is decoration.
		expect(minutesToEmpty(sprintDrain)).toBeLessThan(
			minutesToEmpty(PLAYER_HUNGER_DRAIN_PER_SECOND) * 0.75,
		);
	});

	it("is softened further by the stamina pool's own rationing", () => {
		// The real-play figure, and the reason a 2x surcharge is not a 2x cost: a full pool buys only so
		// many seconds of sprint, and then has to refill. This pins the duty cycle under 60%, which is
		// what makes the surcharge slight in practice rather than merely on paper.
		const sprintSeconds = PLAYER_STAMINA.max / PLAYER_SPRINT.drainPerSecond;
		const refillSeconds =
			PLAYER_STAMINA.max / PLAYER_STAMINA.regenPerSecond +
			PLAYER_STAMINA.regenDelay;
		expect(sprintSeconds / (sprintSeconds + refillSeconds)).toBeLessThan(0.6);
	});

	it('charges a dash a whisper, and the stamina pool the real price', () => {
		// Under 1% of the meter per dash, so hundreds of dashes are needed to matter — the dash's cost
		// is meant to be its stamina, not its calories.
		expect(PLAYER_HUNGER_DASH_COST).toBeGreaterThan(0);
		expect(PLAYER_HUNGER_DASH_COST).toBeLessThan(PLAYER_MAX_HUNGER / 100);
		// Sanity on the pairing: a dash is a large bite of stamina and a tiny one of hunger.
		expect(PLAYER_DASH_STAMINA_COST / PLAYER_STAMINA.max).toBeGreaterThan(
			PLAYER_HUNGER_DASH_COST / PLAYER_MAX_HUNGER,
		);
	});

	it('is fractional, or a frame of drain would round away to nothing', () => {
		// The whole reason the meter is a float in the store. At 60fps a sprinting frame owes well under
		// a point, and an integer meter would floor every frame to zero and never move.
		const perFrame =
			(PLAYER_HUNGER_DRAIN_PER_SECOND * PLAYER_HUNGER_SPRINT_MULTIPLIER) / 60;
		expect(perFrame).toBeGreaterThan(0);
		expect(perFrame).toBeLessThan(1);
	});
});

describe('status effect data', () => {
	const victim = () =>
		({ buffs: new BuffSet(), debuffs: new DebuffSet() }) as unknown as Entity;

	it('rolls an application chance, refusing at or above it', () => {
		vi.spyOn(Rng, 'simRandom').mockReturnValueOnce(0.5);
		expect(applyDebuff(victim(), { type: DebuffType.BURN, chance: 0.5 })).toBe(
			false,
		);
		vi.spyOn(Rng, 'simRandom').mockReturnValueOnce(0.49);
		expect(applyDebuff(victim(), { type: DebuffType.BURN, chance: 0.5 })).toBe(
			true,
		);
		vi.spyOn(Rng, 'simRandom').mockReturnValueOnce(0.99);
		const v = victim();
		expect(
			applyBuff(v, { type: BuffType.WATER, durationSeconds: 5, chance: 0.5 }),
		).toBe(false);
		expect(v.buffs.has(BuffType.WATER)).toBe(false);
		vi.restoreAllMocks();
	});

	it('switches an ability on only while a buff declaring it is up', () => {
		STATUS_EFFECTS.water.effects.push({
			type: 'ability',
			abilityId: 'double-shot',
		});
		try {
			// BUFF_DEFS was derived at load, so rebuild the one def the way Buffs.ts does.
			BUFF_DEFS[BuffType.WATER].abilities = abilitiesOf(STATUS_EFFECTS.water);
			const set = new BuffSet();
			expect(set.hasAbility('double-shot')).toBe(false);
			set.apply({ type: BuffType.WATER, durationSeconds: 1 });
			expect(set.hasAbility('double-shot')).toBe(true);
			set.update(2);
			expect(set.hasAbility('double-shot')).toBe(false);
		} finally {
			STATUS_EFFECTS.water.effects.pop();
			BUFF_DEFS[BuffType.WATER].abilities = undefined;
		}
	});

	it('reads the buff slot cap from config/game.yaml', () => {
		expect(MAX_ACTIVE_BUFFS).toBe(GAME_CONFIG.maxActiveBuffs);
	});
});

describe('ambient effects', () => {
	it("prefers an area's own effects, else the biome underneath", () => {
		// 001_overworld is the log cabin area, which lists none: the biome decides.
		expect(ambientEffectsAt('001_overworld', 'desert')).toEqual(['heat']);
		expect(ambientEffectsAt(null, 'tundra')).toEqual(['cold']);
		expect(ambientEffectsAt(null, 'forest')).toEqual([]);
		expect(ambientEffectsAt(null, null)).toEqual([]);
	});

	it('exposes every effect a biome or area lists as a debuff', () => {
		for (const id of ['cold', 'heat', 'radiation'])
			expect(DEBUFF_DEFS[id as DebuffType], id).toBeDefined();
	});

	it('costs stamina while overheated', () => {
		const set = new DebuffSet();
		expect(set.staminaDrainMultiplier).toBe(1);
		set.apply({ type: DebuffType.HEAT });
		expect(set.staminaDrainMultiplier).toBe(1.5);
	});

	it('slows while chilled and drains radiation as its own damage type', () => {
		const set = new DebuffSet();
		set.apply({ type: DebuffType.COLD });
		expect(set.multiplier(StatMultiplier.SPEED)).toBe(0.8);
		expect(DEBUFF_DEFS[DebuffType.RADIATION].damageType).toBe(
			DamageType.RADIATION,
		);
	});
});
