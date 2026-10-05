/**
 * PlayerVitals — one frame of the player's status upkeep: buffs and afflictions tick, hunger
 * drains, and whatever the afflictions owe is paid through `damagePlayer`.
 *
 * Split out of `PlayerSystem.update`, which is still its only caller in the game, so the core
 * survival mechanics run without the player's sprite — the AI contract tests drive them directly,
 * and a headless run will too. Called from live gameplay only, which is what freezes all of it
 * while the game is paused, a menu is open, a room is loading or build mode is up.
 */
import {
  PLAYER_HUNGER_DRAIN_PER_SECOND,
  PLAYER_HUNGER_SPRINT_MULTIPLIER,
} from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import type { EnemySystem } from './EnemySystem';
import { refreshPlayerStarving, updatePlayerBuffs } from './PlayerBuffs';

/**
 * Advances the player's vitals by `dt`.
 *
 * `sprinting` is last frame's verdict, because `PlayerSystem` settles the sprint later in its update
 * than this runs. A frame of lag on a rate this slow is not worth restructuring the update order
 * for: it costs a sprint its first frame and refunds its last. `extraHungerCost` is whatever
 * discrete efforts (a dash) queued since the last frame.
 */
export function tickPlayerVitals(
  dt: number,
  sprinting: boolean,
  extraHungerCost: number,
  enemySystem: Pick<EnemySystem, 'damagePlayer'> | null,
) {
  const debuffTicks = updatePlayerBuffs(dt);
  drainHunger(dt, sprinting, extraHungerCost);
  // Afflictions are paid through `damagePlayer`, the same choke point an enemy's swing uses, so a
  // burn tick gets the floating number, the blood and the hit flash — and is subject to the
  // player's resistances, which is how an antitoxin drunk mid-poisoning blunts the rest of it.
  // The hurt cry is silenced: a tick every 0.3s would be a stream of yelps.
  if (debuffTicks.length > 0 && enemySystem) {
    for (const tick of debuffTicks) {
      enemySystem.damagePlayer(tick.damage, player.centerX, player.centerY, {
        sound: null,
        damageType: tick.damageType,
        source: tick.type,
      });
    }
  }
}

/**
 * Drains the hunger meter and keeps starvation in force while it is empty.
 *
 * The baseline drain is unconditional: unlike stamina there is nothing to earn a reprieve from it,
 * and unlike health there is no armor against it. It runs while standing still. **Exertion adds to
 * it and never replaces it** — sprinting is a multiplier on the baseline and a dash is a flat
 * charge, so the two economies share one number and can't drift apart. See PlayerConfig.ts.
 *
 * Starvation is *refreshed* rather than applied once, which is what lets an open-ended condition
 * use an affliction with a finite duration — see `refreshPlayerStarving`, which also keeps that
 * from becoming a save write per frame.
 */
function drainHunger(dt: number, sprinting: boolean, extraCost: number) {
  const rate = PLAYER_HUNGER_DRAIN_PER_SECOND * (sprinting ? PLAYER_HUNGER_SPRINT_MULTIPLIER : 1);
  // One store write a frame, whatever the player is doing — the meter is fractional precisely so
  // these sub-point amounts accumulate rather than rounding away to nothing.
  gameStore.getState().modifyHunger(-(rate * dt) - extraCost);
  if (gameStore.getState().hunger <= 0) refreshPlayerStarving();
}
