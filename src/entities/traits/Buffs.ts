/**
 * Buffs — the timed power-up economy: a small set of effects an entity carries for a while,
 * granted by consuming an item, that modify stats on read and then simply stop.
 *
 * **Every buff comes from an item.** There is deliberately no way to grant one except by
 * consuming an item whose `_buff` metadata declares it (see `ItemMetadata._buff`), which is what
 * makes the whole feature data: a new power-up is a registry entry, and *who* can use it is
 * whoever can consume an item. That is the player today and the Sand Golem, which carries stimulants in
 * its starting `inventory` and tops one up when `onExpired` tells it that buff has lapsed.
 *
 * **This is `Entity` state, not player state** — `entity.buffs` hangs off `Entity` for the same
 * reason `stamina` does: being buffable is orthogonal to having health or being player-driven.
 * The player's set is the module singleton `playerBuffs` below rather than a field allocated by
 * `Player`, so `gameStore`'s stat getters can resolve it without importing `Player` (which
 * imports the store — see PlayerCamouflage.ts for the same shape).
 *
 * **What a buff *does* is declared, not coded.** A `BuffDef` names the `StatMultiplier`s it scales,
 * the stamina modifiers it applies, and the `DamageType`s it resists; nothing switches on
 * `BuffType`. So the player's speed, the player's melee damage, an enemy's damage, an enemy's chase
 * speed and both damage choke points each multiply one resolver in and get every present and future
 * buff for free — offensive and defensive alike.
 *
 * **Four slots, and the replacement rules are the interesting part** — see `apply`.
 *
 * Nothing here decides behaviour or draws anything: the owning system ticks the set and reads
 * the multipliers, and the HUD reads `active`. Same division `Stamina` and `AiShared` keep.
 */
import { GAME_CONFIG } from '../../content/gameConfig';
import { simRandom } from '../../Rng';
import {
	abilitiesOf,
	STATUS_EFFECTS,
	staminaMultiplier,
	statMultipliers,
	statusEffectName,
} from '../../content/statusEffects';
import { DamageType } from './DamageType';
import type { StatusIconTheme } from './StatusIconTheme';
import { NEUTRAL_MULTIPLIER, StatMultiplier } from './StatMultiplier';
// Type-only: `Entity` declares a `BuffSet` field, so a value import here would close a cycle.
import type { Entity } from '../Entity';

/**
 * How many buffs an entity can carry at once (`maxActiveBuffs` in config/game.yaml). Raising it
 * widens the stat card's boost row — check the row still fits inside the card's width (StatHUD.ts).
 */
export const MAX_ACTIVE_BUFFS = GAME_CONFIG.maxActiveBuffs;

export enum BuffType {
	/** Deepens the stamina pool and slows what drains it. The Wingbull Drink. */
	STAMINA_BOOST = 'staminaBoost',
	/** Multiplies the attack stat. Melee only for the player — see `getEquippedDamage`. */
	STRENGTH = 'strength',
	/**
	 * Health-related, and deliberately inert for now: the effect isn't specified yet.
	 *
	 * It cannot simply declare `StatMultiplier.HEALTH`. The player's max HP is *stored*
	 * (`gameStore.maxHealth`, recomputed only when gear changes) rather than resolved on read, so
	 * a timed health multiplier needs an explicit reclamp when it lands and again when it expires
	 * — otherwise it wouldn't take effect until the next armor swap, and on expiry current health
	 * would sit above the ceiling. Regeneration-over-time would be the other reading. Pick one
	 * before giving this def any effect; the icon and the slot machinery already work.
	 */
	HEALTH = 'health',
	/**
	 * Resistance to `DamageType.POISON` — it grants no offence at all.
	 *
	 * The first *defensive* buff, and the reason `BuffDef.resistances` exists. It is what lets a
	 * boss that fights in its own filth (a sewer dweller with a poison attack) be immune to the
	 * thing it throws, by carrying the same tube the player can drink. Armor could grant the same
	 * resistance later, but that belongs on the gear path, not here.
	 */
	POISON_RESIST = 'poisonResist',
	/** Charged reflexes — faster movement. */
	ELECTRICITY = 'electricity',
	/** Hydration: exertion costs less, without deepening the pool the way a stimulant does. */
	WATER = 'water',
	/**
	 * Regeneration — health returned in increments over the buff's life. The slow-acting medical
	 * items (morphine, painkillers) grant this instead of a flat `healAmount`.
	 *
	 * **Deliberately not `HEALTH`.** That one is about the *ceiling* and is inert for the reason given
	 * there; this is about the current value, and the two would need opposite implementations. The
	 * distinction is also the point of the item pass: a bandage is instant and this is a drip, so
	 * "patch me up now" and "keep me alive for the next minute" became different items rather than
	 * two sizes of the same number.
	 */
	REGENERATION = 'regeneration',
}

/** What a buff is and what it does. Purely declarative — nothing switches on `BuffType`. */
export interface BuffDef {
	type: BuffType;
	/** Shown in the inventory's boost row. */
	name: string;
	/** SpriteAtlas frame name (not a file path), from `hud/buff-icons-*.json`. */
	sprite: string;
	/**
	 * The cell's border and fill, behind the icon — see StatusIconTheme. Sampled from the reference
	 * sheets in `.dev/assets/hud-icon-art/`, which show each icon on its intended square.
	 */
	theme: StatusIconTheme;
	/**
	 * Stat scaling while the buff is up, resolved through `buffMultiplier`. Multiplicative with
	 * the worn-gear multipliers rather than replacing them, so a speed buff stacks on top of the
	 * crocs. Absent entries mean `NEUTRAL_MULTIPLIER`.
	 */
	multipliers?: Partial<Record<StatMultiplier, number>>;
	/**
	 * Scales the owner's `StaminaPool` ceiling — 2 is twice the reserves. Applied as a modifier on
	 * the pool rather than by editing `StaminaConfig`, because the config object is shared by
	 * every entity of a type and must stay immutable. See `StaminaPool.setModifiers`.
	 */
	staminaMaxMultiplier?: number;
	/** Scales every stamina cost — 0.5 is half-price sprinting. See `StaminaPool.setModifiers`. */
	staminaDrainMultiplier?: number;
	/**
	 * Fraction of incoming damage of a given `DamageType` this buff cancels — `0.7` is "takes 70%
	 * less poison damage". Per type, so resisting poison does nothing against a bullet.
	 *
	 * **A resistance is not a `StatMultiplier`.** Those scale a stat the entity *has* (its speed,
	 * its attack); this scales damage arriving from somewhere else, and is applied at the two
	 * damage choke points (`EnemySystem.damagePlayer` and `damageEnemy`) rather than at a stat
	 * getter. Resolved through `BuffSet.damageTaken`.
	 *
	 * Two buffs resisting the same type compound as fractions *remaining* (0.7 and 0.5 leave
	 * 0.3 × 0.5 = 15% getting through), never as a sum — summing reaches total immunity at two
	 * buffs, and immunity should be a deliberate `1.0`, not an accident of stacking.
	 */
	resistances?: Partial<Record<DamageType, number>>;
	/**
	 * Health returned per second while this buff is up — the **first buff with a per-frame effect**
	 * rather than a value resolved on read.
	 *
	 * Everything above is a multiplier some getter reaches for when it happens to be asked; this has
	 * to *happen*, so it is resolved through `healPerSecond` below and paid by the owning system's
	 * tick (`updatePlayerBuffs`). That is the only structural difference, and it is why this is a
	 * declared field like the rest instead of a `BuffType` the tick switches on.
	 *
	 * Stacks additively across buffs, unlike the multipliers: two drips deliver both drips, which is
	 * the arithmetic a rate wants — multiplying two rates together is meaningless.
	 */
	healPerSecond?: number;
	/**
	 * Ability ids this buff switches on while it is up, read through `BuffSet.hasAbility`. The
	 * behaviour is code at the ability's own call site; data only decides who has it and when.
	 */
	abilities?: readonly string[];
}

/**
 * The catalogue, built from `content/data/status-effects/buffs.yaml`. Which *item* grants which of
 * these, and for how long, is the item's business (`ItemMetadata._buff`) — the same buff could be
 * granted by a cheap 10s pill and an expensive 60s injector without anything here changing.
 *
 * A general DEFENSE buff — one that blunts *every* damage type rather than a named one — would be
 * a `damageReduction` field beside `resistances`, read at the same two choke points and composing
 * with armor's own `damageReduction`. Still not a `StatMultiplier`, for the reason given there.
 */
export const BUFF_DEFS = Object.fromEntries(
	Object.values(BuffType).map((type): [BuffType, BuffDef] => {
		const def = STATUS_EFFECTS[type];
		const resistances: Partial<Record<DamageType, number>> = {};
		let healPerSecond = 0;
		for (const e of def.effects) {
			if (e.type === 'resist')
				resistances[e.damageType] =
					1 - (1 - (resistances[e.damageType] ?? 0)) * (1 - e.fraction);
			else if (e.type === 'tick' && e.amount > 0)
				healPerSecond += e.amount / e.interval;
		}
		return [
			type,
			{
				type,
				name: statusEffectName(def),
				sprite: def.sprite,
				theme: def.theme as StatusIconTheme,
				multipliers: statMultipliers(def),
				staminaMaxMultiplier: staminaMultiplier(def, 'staminaMax'),
				staminaDrainMultiplier: staminaMultiplier(def, 'staminaDrain'),
				resistances: Object.keys(resistances).length ? resistances : undefined,
				healPerSecond: healPerSecond || undefined,
				abilities: abilitiesOf(def),
			},
		];
	}),
) as Record<BuffType, BuffDef>;

/**
 * What an item's `_buff` metadata declares: which buff, and for how long. Duration is per
 * *item* rather than per buff type, so the same effect can come in different strengths of dose.
 */
export interface BuffApplication {
	type: BuffType;
	/** Seconds the buff lasts, counted in game time — see `BuffSet.update`. */
	durationSeconds: number;
	/** Odds 0..1 that it takes hold, rolled by `applyBuff`; absent is certain. */
	chance?: number;
}

/** The buffs an item's `_buff` metadata declares — one application or a list, always as a list. */
export function buffsOf(
	buff: BuffApplication | readonly BuffApplication[] | undefined,
): readonly BuffApplication[] {
	if (!buff) return [];
	return 'type' in buff ? [buff] : buff;
}

/**
 * One active buff, and the shape that is persisted for the player.
 *
 * `elapsed` counts *up* rather than storing a deadline. That is the whole answer to the
 * pause requirement: it only advances when a system hands it a `dt`, and the game loop stops
 * doing that the moment anything other than live gameplay is on screen — so a buff cannot tick
 * down while the game is paused or the inventory is open, with no special-casing anywhere. A
 * wall-clock start timestamp would have needed exactly that special-casing, since the wall clock
 * keeps running while the game does not.
 *
 * It also keeps the cleanup property that matters for the save: a persisted record carries its
 * own progress, so `hydratePlayerBuffs` can drop anything already finished and expired buffs can
 * never accumulate.
 */
export interface BuffRecord {
	type: BuffType;
	/** Seconds of game time this buff has been up. */
	elapsed: number;
	/** Seconds it lasts in total, copied from the granting item so a re-tune can't retro-apply. */
	duration: number;
}

/** Seconds left on a record, floored at 0. */
export function buffRemaining(record: BuffRecord): number {
	return Math.max(0, record.duration - record.elapsed);
}

/**
 * The buffs one entity is carrying. Bounded at `MAX_ACTIVE_BUFFS` and ordered for display by
 * time left, so the icon about to disappear is always the leftmost one.
 */
export class BuffSet {
	private records: BuffRecord[] = [];

	/**
	 * Bumped by every *structural* change — a buff applied, refreshed, or expired — but never by
	 * ordinary ticking. The player's persistence watches this so the save is written when
	 * something happens rather than on every frame, which matters because the store is backed by
	 * IndexedDB. See PlayerBuffs.ts.
	 */
	revision = 0;

	/**
	 * Called once per buff that runs out, with the type that ended.
	 *
	 * This is what makes restocking event-driven instead of polled. An enemy carrying stimulants
	 * would otherwise have to ask "is my poison resist still up?" on every frame of every enemy;
	 * with this it is told, sets a jittered retry timer, and does nothing at all in between. The
	 * owning system decides what to do about it — `EnemySystem` schedules a refill, and the player's
	 * set leaves it unset because a player restocks by pressing a key.
	 *
	 * Deliberately *not* called by `clear()` or `replaceAll()`: those are a death, a new game or a
	 * save load, none of which is "your buff wore off".
	 */
	onExpired: ((type: BuffType) => void) | null = null;

	/** True when nothing is active — the cheap early-out every per-frame resolver takes. */
	get isEmpty(): boolean {
		return this.records.length === 0;
	}

	/**
	 * The active buffs, **sorted by time left, ascending** — least remaining first.
	 *
	 * That single rule gives both display requirements at once: the icon nearest to expiring sits
	 * leftmost, and a freshly applied buff (which has the most time left of anything of its dose)
	 * lands on the right. Freshly allocated, so the caller may not retain it.
	 */
	get active(): BuffRecord[] {
		return [...this.records].sort(
			(a, b) => buffRemaining(a) - buffRemaining(b),
		);
	}

	has(type: BuffType): boolean {
		return this.records.some((r) => r.type === type);
	}

	/** Seconds left on a buff of this type, or 0 when it isn't active. */
	remainingOf(type: BuffType): number {
		const record = this.records.find((r) => r.type === type);
		return record ? buffRemaining(record) : 0;
	}

	/**
	 * Grants a buff, resolving contention for the four slots in this order:
	 *
	 * 1. **An existing buff of the same type is refilled** — its timer restarts at the new dose.
	 *    First because it is the only outcome that never costs the player another effect, and
	 *    because a second drink should extend the drink rather than displace something else.
	 * 2. **A free slot is filled.**
	 * 3. **The buff with the least time left is replaced** — the cheapest thing to lose, and the
	 *    one the player is closest to losing anyway.
	 *
	 * Always succeeds, which is deliberate: the item is consumed by the caller before this runs,
	 * and an item that vanished without doing anything would read as a bug.
	 */
	apply(application: BuffApplication): void {
		const { type, durationSeconds } = application;

		const existing = this.records.find((r) => r.type === type);
		if (existing) {
			existing.elapsed = 0;
			existing.duration = durationSeconds;
			this.revision++;
			return;
		}

		const record: BuffRecord = { type, elapsed: 0, duration: durationSeconds };

		if (this.records.length < MAX_ACTIVE_BUFFS) {
			this.records.push(record);
		} else {
			let weakest = 0;
			for (let i = 1; i < this.records.length; i++) {
				if (
					buffRemaining(this.records[i]) < buffRemaining(this.records[weakest])
				)
					weakest = i;
			}
			this.records[weakest] = record;
		}
		this.revision++;
	}

	/**
	 * Advances every buff by a frame of game time and drops the finished ones.
	 *
	 * `dt` is the ordinary frame delta, so this freezes wherever the game loop does — which is
	 * what satisfies "the timer must not run while paused" without a pause flag reaching this file.
	 */
	update(dt: number): void {
		if (this.records.length === 0) return;
		let expired = false;
		for (const record of this.records) {
			record.elapsed += dt;
			if (record.elapsed >= record.duration) expired = true;
		}
		if (!expired) return;

		const finished = this.records.filter((r) => r.elapsed >= r.duration);
		this.records = this.records.filter((r) => r.elapsed < r.duration);
		this.revision++;
		// After the list is settled, so a listener that applies a fresh buff (an enemy with a spare
		// tube) is writing into the set the expiry has already left rather than one mid-edit.
		for (const record of finished) this.onExpired?.(record.type);
	}

	/** The combined multiplier the active buffs apply to a stat, or 1 when none of them touch it. */
	multiplier(stat: StatMultiplier): number {
		if (this.records.length === 0) return NEUTRAL_MULTIPLIER;
		return this.records.reduce(
			(product, record) =>
				product *
				(BUFF_DEFS[record.type].multipliers?.[stat] ?? NEUTRAL_MULTIPLIER),
			NEUTRAL_MULTIPLIER,
		);
	}

	/** True while any active buff turns the named ability on (`ability` effects in status-effects/). */
	hasAbility(abilityId: string): boolean {
		return this.records.some((r) =>
			BUFF_DEFS[r.type].abilities?.includes(abilityId),
		);
	}

	/** Combined scaling of the owner's stamina ceiling. See `StaminaPool.setModifiers`. */
	get staminaMaxMultiplier(): number {
		return this.records.reduce(
			(product, r) =>
				product *
				(BUFF_DEFS[r.type].staminaMaxMultiplier ?? NEUTRAL_MULTIPLIER),
			NEUTRAL_MULTIPLIER,
		);
	}

	/** Combined scaling of every stamina cost. See `StaminaPool.setModifiers`. */
	get staminaDrainMultiplier(): number {
		return this.records.reduce(
			(product, r) =>
				product *
				(BUFF_DEFS[r.type].staminaDrainMultiplier ?? NEUTRAL_MULTIPLIER),
			NEUTRAL_MULTIPLIER,
		);
	}

	/**
	 * The fraction of incoming `type` damage that still gets through — 1 with no resistance, 0.3
	 * against a single 70% resistance, 0 at total immunity. Multiply damage by it.
	 *
	 * Compounds as fractions remaining rather than summing the resistances, so stacking can approach
	 * immunity without ever reaching it by accident. See `BuffDef.resistances`.
	 */
	damageTaken(type: DamageType): number {
		if (this.records.length === 0) return 1;
		return this.records.reduce(
			(through, r) =>
				through * (1 - (BUFF_DEFS[r.type].resistances?.[type] ?? 0)),
			1,
		);
	}

	/**
	 * Combined health-per-second the active buffs are dripping, or 0 when none of them heal.
	 *
	 * **Summed, not multiplied** — see `BuffDef.healPerSecond`. Read generically like every other
	 * resolver here, so nothing has to know that `REGENERATION` is the type that happens to declare it.
	 */
	get healPerSecond(): number {
		if (this.records.length === 0) return 0;
		return this.records.reduce(
			(total, r) => total + (BUFF_DEFS[r.type].healPerSecond ?? 0),
			0,
		);
	}

	/** Drops everything. Used on a new game and on the player's death. */
	clear(): void {
		if (this.records.length === 0) return;
		this.records = [];
		this.revision++;
	}

	/**
	 * Replaces the whole set from persisted records — the load path. Copies each record and
	 * enforces both the slot cap and the "already finished" filter here rather than trusting the
	 * save, since a save written under a smaller `MAX_ACTIVE_BUFFS` (or against a buff type that
	 * has since been removed) has to stay loadable.
	 */
	replaceAll(records: readonly BuffRecord[]): void {
		this.records = records
			.filter(
				(r) =>
					BUFF_DEFS[r.type] !== undefined &&
					r.duration > 0 &&
					r.elapsed < r.duration,
			)
			.slice(0, MAX_ACTIVE_BUFFS)
			.map((r) => ({ type: r.type, elapsed: r.elapsed, duration: r.duration }));
		this.revision++;
	}

	/** A persistable copy — plain data, safe to hand to the store. */
	snapshot(): BuffRecord[] {
		return this.records.map((r) => ({ ...r }));
	}
}

/**
 * The player's buff set.
 *
 * A module singleton rather than a field on `Player`, so `gameStore`'s stat getters can resolve
 * buffs without importing `Player` — which imports the store, and would close a cycle. `Player`
 * points its inherited `buffs` field at this same object, so `player.buffs` and `playerBuffs` are
 * one set and neither can go stale. Its persistence lives in systems/PlayerBuffs.ts.
 */
export const playerBuffs = new BuffSet();

/**
 * Ticks an entity's buffs and pushes the resulting stamina modifiers into its pool.
 *
 * Call it once per frame, **before** the entity's `stamina.update(dt)`, so the pool's ceiling
 * and costs for this frame are the ones the buffs currently in force imply — and so a buff that
 * expires this frame has already shrunk the ceiling by the time the pool clamps to it.
 *
 * Shared by `PlayerSystem` and `EnemySystem` because the two halves — advance the timers, apply
 * the modifiers — must not be done in one place and forgotten in the other.
 */
export function updateEntityBuffs(entity: Entity, dt: number): void {
	entity.buffs.update(dt);
	entity.stamina?.setModifiers(
		entity.buffs.staminaMaxMultiplier,
		entity.buffs.staminaDrainMultiplier * entity.debuffs.staminaDrainMultiplier,
	);
}

/**
 * Grants an entity a buff, rolling the application's `chance` first, and reports whether it took
 * hold. The single gate for every source, the way `applyDebuff` is for afflictions.
 */
export function applyBuff(
	entity: Entity,
	application: BuffApplication,
): boolean {
	if (application.chance !== undefined && simRandom() >= application.chance)
		return false;
	entity.buffs.apply(application);
	return true;
}
