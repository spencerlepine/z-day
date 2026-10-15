/**
 * PlayerBuffs — the persistence half of the player's timed status: both the power-up buffs and the
 * damage-over-time afflictions, and the one place a buff is granted to the player.
 *
 * The runtime sets themselves are `playerBuffs` and `playerDebuffs` (entities/Buffs.ts and
 * Debuffs.ts), neither of which knows anything about saves. This module is the seam between them
 * and the store: hydrate once at boot, tick each frame, and write back only when something actually
 * changed. Both live here rather than in two near-identical modules — they are the same seam, and
 * splitting them is how one would end up hydrated and the other not.
 *
 * Modelled on PlayerCamouflage.ts — a small timed player-status module with an `update(dt)` and a
 * reset, driven from the game loop. The difference is that camouflage is transient and this is
 * persisted, so the store is involved.
 *
 * **Why the write is change-driven.** `BuffSet.revision` is bumped by an apply, a refresh and an
 * expiry, but never by ordinary ticking — so this writes on the handful of frames where the set
 * changes shape and not on the ~60 per second where it merely counts down. The store is backed by
 * IndexedDB; persisting a countdown every frame would be a save write per frame for no benefit,
 * since each record carries its own `elapsed` and can resume from it.
 */
import { debuffContractCategory } from '../../contract/Categories';
import { ContractEventType, emit } from '../../contract/Events';
import {
	applyBuff,
	BuffType,
	playerBuffs,
	updateEntityBuffs,
	type BuffApplication,
} from '../../entities/traits/Buffs';
import {
	applyDebuff,
	DEBUFF_DEFS,
	DebuffType,
	playerDebuffs,
	type DebuffApplication,
	type DebuffTick,
} from '../../entities/traits/Debuffs';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import { showHealPopup } from '../../ui/components/Popups';

/** Last persisted revision of each set, so a write happens on change and not per frame. */
let persistedBuffRevision = -1;
let persistedDebuffRevision = -1;

/**
 * The afflictions in force at the last `persist`, for the AI contract's `debuff_added` /
 * `debuff_removed`. `persist` is reached by every change to the set — an apply, a cure, an expiry, a
 * reset — so diffing there reports them all, at most a frame late for one applied by an enemy.
 */
let reportedDebuffs = new Set<DebuffType>();

function reportDebuffChanges() {
	const now = new Set(playerDebuffs.active.map((d) => d.type));
	for (const type of now) {
		if (!reportedDebuffs.has(type))
			emit(ContractEventType.DEBUFF_ADDED, {
				debuff: debuffContractCategory(type),
				debuff_type: type,
			});
	}
	for (const type of reportedDebuffs) {
		if (!now.has(type))
			emit(ContractEventType.DEBUFF_REMOVED, {
				debuff: debuffContractCategory(type),
				debuff_type: type,
			});
	}
	reportedDebuffs = now;
}

/** Copies the live sets into the store and remembers that we did. */
function persist() {
	reportDebuffChanges();
	persistedBuffRevision = playerBuffs.revision;
	persistedDebuffRevision = playerDebuffs.revision;
	gameStore.getState().setActiveBuffs(playerBuffs.snapshot());
	gameStore.getState().setActiveDebuffs(playerDebuffs.snapshot());
}

/**
 * Restores the saved buffs into the live set. Call once, after the store has rehydrated and
 * before the first frame — reading persisted state any earlier is unsafe (see gameStore's
 * docblock on async rehydration).
 *
 * `replaceAll` drops any record that has already run out, so this is also the cleanup: a save
 * left mid-buff resumes it with the right amount of time left, and one left with an expired buff
 * simply starts with none. The write-back is what prunes those from the save.
 */
export function hydratePlayerBuffs() {
	const state = gameStore.getState();
	playerBuffs.replaceAll(state.activeBuffs ?? []);
	// The afflictions matter *more* here than the buffs do: the cure for one is an item you have to
	// spend, so a reload must not be a free substitute. Resuming from the saved progress closes that.
	playerDebuffs.replaceAll(state.activeDebuffs ?? []);
	// A save resumed mid-affliction didn't just acquire it.
	reportedDebuffs = new Set(playerDebuffs.active.map((d) => d.type));
	persist();
}

/**
 * Advances the player's buffs and persists the set if this frame changed it.
 *
 * Called from `PlayerSystem.update`, which is reached only during live gameplay — so the timers
 * freeze while the game is paused, while the inventory or map is open, during a room transition
 * and while build mode is up, with no pause flag needed here. That is the whole of the
 * "a buff must not tick down while the game is paused" requirement.
 *
 * The deliberate call: a menu overlay counts as paused, not just a hard pause. Opening the
 * inventory to read how long is left on a boost must not spend the boost.
 */
export function updatePlayerBuffs(dt: number): readonly DebuffTick[] {
	// The shared tick, so the player's pool gets its buffed ceiling and costs by exactly the same
	// path an enemy's does — the only thing added here is the save.
	updateEntityBuffs(player, dt);
	applyRegeneration(dt);
	// Afflictions are ticked in the same call, so the two can't get out of step or be freed by one
	// caller forgetting the other. The damage owed is handed back rather than applied: this module
	// has no business knowing how the player takes damage, and `PlayerSystem` already does.
	const ticks = playerDebuffs.update(dt);

	if (
		playerBuffs.revision !== persistedBuffRevision ||
		playerDebuffs.revision !== persistedDebuffRevision
	) {
		persist();
	}
	return ticks;
}

/**
 * Fractional health owed by a regeneration buff but not yet paid, because health is an integer.
 *
 * Not persisted, and deliberately: it is at most one HP of rounding, and the buff record it belongs
 * to carries all the state that matters. Reset with the sets, so a new game can't inherit a
 * fraction of a heal from the last one.
 */
let regenCarry = 0;

/**
 * Pays out any regeneration buff, in whole health points.
 *
 * **The accumulator is the whole reason this isn't a one-liner.** At 6 HP/s a 60fps frame owes 0.1
 * HP, and `modifyHealth(0.1)` sixty times over would either leave health fractional or — with the
 * bar and the floating number reading a change every frame — turn a drip into a permanent heal
 * flash and a stream of "+0"s. Banking the fraction and spending whole points means a regen buff
 * reads as increments, which is what a drip should look like.
 *
 * Resolved through `BuffSet.healPerSecond`, so nothing here knows which buff type heals.
 */
function applyRegeneration(dt: number) {
	const rate = playerBuffs.healPerSecond;
	// The common case, and the reason the carry can be left alone rather than decayed: with no drip
	// running there is nothing to owe.
	if (rate <= 0) return;

	regenCarry += rate * dt;
	const whole = Math.floor(regenCarry);
	if (whole <= 0) return;
	regenCarry -= whole;

	const before = gameStore.getState().health;
	gameStore.getState().modifyHealth(whole);
	const after = gameStore.getState().health;
	// Silent at full health, matching the consume path's flat heal: an increment that healed nothing
	// is not worth a number, but the buff keeps running in case damage arrives before it ends.
	if (after > before) {
		showHealPopup(after - before);
		emit(ContractEventType.HEALED, {
			amount: after - before,
			source: BuffType.REGENERATION,
		});
	}
}

/**
 * Applies or refreshes starvation, and is the *only* thing that inflicts it.
 *
 * **Refresh-while-the-condition-holds, the same mechanism a molotov uses** — hunger can sit at zero
 * for minutes, and rather than teaching `DebuffSet` about an endless affliction, the caller keeps
 * re-applying and the finite duration keeps being pushed back. Eating stops the refreshes, which is
 * what starts the clock (and the explicit `stopPlayerStarving` ends it at once).
 *
 * **Not refreshed every frame, though.** `DebuffSet.apply` bumps its revision on a refresh too, so a
 * per-frame re-apply would be a per-frame IndexedDB write for as long as the player went hungry. It
 * instead tops the affliction up only once it has burned through half its duration, so the cost is a
 * write every second or so — the same coarse-interval trick the boss's auto-heal save uses.
 */
export function refreshPlayerStarving() {
	const def = DEBUFF_DEFS[DebuffType.STARVING];
	if (playerDebuffs.remainingOf(DebuffType.STARVING) > def.durationSeconds / 2)
		return;
	playerDebuffs.apply({ type: DebuffType.STARVING });
	persist();
}

/**
 * Keeps the ambient afflictions of the player's surroundings running: each named effect is applied
 * when absent and topped up once it has burned through half its duration, so stepping out of the
 * zone lets it lapse. Called each frame on the overworld; the half-duration top-up (the same
 * trick as `refreshPlayerStarving`) keeps this a save every second or so, not every frame.
 * `applyDebuff` is the gate, so resistance still refuses an effect it covers.
 */
export function refreshPlayerAmbient(effects: readonly string[]) {
	for (const id of effects) {
		const type = id as DebuffType;
		const def = DEBUFF_DEFS[type];
		if (!def) throw new Error(`ambient effect '${id}' is not a debuff`);
		if (playerDebuffs.remainingOf(type) > def.durationSeconds / 2) continue;
		applyPlayerDebuff({ type });
	}
}

/**
 * Ends starvation, reporting whether the player was actually starving.
 *
 * The counterpart to `refreshPlayerStarving`, and the second cure in the game — but unlike
 * `_cures` it is **mechanical rather than a declared item flag**: any item that restores
 * hunger cures it, because the affliction is a consequence of the meter being empty rather than a
 * wound some specific supply answers. So there is no `_curesStarving` to forget on a new food item.
 */
export function stopPlayerStarving(): boolean {
	if (!playerDebuffs.remove(DebuffType.STARVING)) return false;
	persist();
	return true;
}

/**
 * Grants the player a buff and saves it. The only way one is applied to the player — called from
 * the unified consume path (`consumeInventoryItem`), which is in turn the only place an item's
 * `_buff` metadata is read.
 */
export function applyPlayerBuff(application: BuffApplication) {
	if (applyBuff(player, application)) persist();
}

/** Inflicts an affliction on the player (unless resisted) and saves it. */
export function applyPlayerDebuff(application: DebuffApplication) {
	if (applyDebuff(player, application)) persist();
}

/**
 * Cures one of the player's afflictions and saves it, reporting whether they actually had it.
 *
 * The counterpart to `applyPlayerBuff` — called from the unified consume path, which is the only
 * place an item's `_cures` is read. One named type per call, never a cleanse; see `DebuffSet.remove`.
 *
 * It persists immediately rather than waiting for the next frame's `updatePlayerBuffs` to notice the
 * revision change, because a bandage is exactly the moment a player might close the game.
 */
export function curePlayerDebuff(type: DebuffType): boolean {
	if (!playerDebuffs.remove(type)) return false;
	persist();
	return true;
}

/**
 * Drops every buff *and* every affliction. Used on the player's death and on a new game — the only
 * two things that clear an affliction *wholesale*. Curing one is per-type and needs an item that
 * answers it; see `curePlayerDebuff`.
 */
export function resetPlayerBuffs() {
	playerBuffs.clear();
	playerDebuffs.clear();
	regenCarry = 0;
	persist();
}
