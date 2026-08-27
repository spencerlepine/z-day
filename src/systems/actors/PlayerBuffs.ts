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
import { playerBuffs, updateEntityBuffs, type BuffApplication } from '../../entities/traits/Buffs';
import { DebuffType, playerDebuffs, type DebuffTick } from '../../entities/traits/Debuffs';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';

/** Last persisted revision of each set, so a write happens on change and not per frame. */
let persistedBuffRevision = -1;
let persistedDebuffRevision = -1;

/** Copies the live sets into the store and remembers that we did. */
function persist() {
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
  // Afflictions are ticked in the same call, so the two can't get out of step or be freed by one
  // caller forgetting the other. The damage owed is handed back rather than applied: this module
  // has no business knowing how the player takes damage, and `PlayerSystem` already does.
  const ticks = playerDebuffs.update(dt);

  if (playerBuffs.revision !== persistedBuffRevision || playerDebuffs.revision !== persistedDebuffRevision) {
    persist();
  }
  return ticks;
}

/**
 * Grants the player a buff and saves it. The only way one is applied to the player — called from
 * the unified consume path (`consumeInventoryItem`), which is in turn the only place an item's
 * `_buff` metadata is read.
 */
export function applyPlayerBuff(application: BuffApplication) {
  playerBuffs.apply(application);
  persist();
}

/**
 * Cures the player's bleeding and saves it, reporting whether they were actually bleeding.
 *
 * The counterpart to `applyPlayerBuff`, and the only cure in the game — called from the unified
 * consume path, which is the only place an item's `_stopsBleeding` is read. Named for the one
 * affliction it ends rather than taking a `DebuffType`, so it can't quietly become a general
 * cleanse; see `DebuffSet.remove`.
 *
 * It persists immediately rather than waiting for the next frame's `updatePlayerBuffs` to notice the
 * revision change, because a bandage is exactly the moment a player might close the game.
 */
export function stopPlayerBleeding(): boolean {
  if (!playerDebuffs.remove(DebuffType.BLEED)) return false;
  persist();
  return true;
}

/**
 * Drops every buff *and* every affliction. Used on the player's death and on a new game — the only
 * two things that clear an affliction *wholesale*. Curing one is per-type and needs an item that
 * answers it; see `stopPlayerBleeding`.
 */
export function resetPlayerBuffs() {
  playerBuffs.clear();
  playerDebuffs.clear();
  persist();
}
