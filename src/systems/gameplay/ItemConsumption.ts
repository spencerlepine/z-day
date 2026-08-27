/**
 * ItemConsumption — the one function that knows what consuming an item *does*.
 *
 * The player can consume from two surfaces (the HUD slot bar in gameplay, and the inventory
 * grid), and both used to read `healAmount` and call `modifyHealth` themselves. That duplication
 * was already the reason to unify: adding the power-up effect to two places is how the two drift,
 * and a power-up is usable from both. Now each surface decides only *which* item and whether it
 * claimed the key press; every effect an item declares is applied here.
 *
 * **Effects compose rather than exclude.** An item that declares both `healAmount` and `_buff`
 * does both, so a future stim-pack that patches you up *and* steadies your hands is a registry
 * entry and no code change. A new kind of effect is one more block in `applyConsumeEffects`.
 */
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { gameStore } from '../../state/gameStore';
import { showHealPopup } from '../../ui/components/Popups';
import { applyPlayerBuff, stopPlayerBleeding } from '../actors/PlayerBuffs';
import { SoundSystem } from '../audio/SoundSystem';

/** Sound used when a consumable declares none of its own. */
export const DEFAULT_CONSUME_SOUND = '/sfx/items/bottle-drink.wav';

/**
 * Consumes one of `itemId` from the player's inventory and applies everything it does.
 *
 * Returns false — changing nothing — when the item isn't consumable or isn't actually in the
 * inventory, so a caller can treat it as "the press wasn't claimed". Note it deliberately does
 * *not* refuse a heal-only item at full health: the quantity is still spent, matching the
 * pre-existing behaviour of both call sites (the heal itself is skipped, see below).
 *
 * Slot-bar bookkeeping stays with the caller: the two surfaces clean up an emptied slot
 * differently, and that is presentation rather than an effect of eating something.
 *
 * `slotIndex` names which stack to spend from, and the inventory grid passes the cell under its
 * cursor: with two stacks of bread, eating from the second must not decrement the first. The slot
 * bar omits it — it holds an item id, not a grid position — and takes the first stack found.
 */
export function consumeInventoryItem(
  itemId: string,
  soundSystem: SoundSystem,
  slotIndex?: number,
): boolean {
  const def = ITEM_REGISTRY[itemId];
  if (!def || !def.consumable) return false;

  const state = gameStore.getState();
  if (!state.inventory.some((s) => s?.itemId === itemId)) return false;
  if (!state.consumeItem(itemId, slotIndex)) return false;

  soundSystem.play(def.metadata?._consumeSound ?? DEFAULT_CONSUME_SOUND);
  applyConsumeEffects(itemId);
  return true;
}

/**
 * Applies every effect the item's metadata declares. Split out from the consume above so the
 * list of effects is readable as a list, and so a non-inventory source of the same effects (a
 * scripted pickup, an enemy drinking its own stimulant) could reuse it.
 */
function applyConsumeEffects(itemId: string) {
  const metadata = ITEM_REGISTRY[itemId]?.metadata;
  if (!metadata) return;

  // Heal. Skipped at full health so the floating "+0" isn't shown for a wasted top-up; the
  // quantity is spent either way, which is how both call sites already behaved.
  const healAmount = metadata.healAmount ?? 0;
  if (healAmount > 0) {
    const before = gameStore.getState().health;
    gameStore.getState().modifyHealth(healAmount);
    const after = gameStore.getState().health;
    if (after > before) showHealPopup(after - before);
  }

  // Timed power-up. `applyPlayerBuff` handles the four-slot contention and the save.
  if (metadata._buff) applyPlayerBuff(metadata._buff);

  // Cure. The one effect that *removes* something rather than granting it, and the only answer to a
  // damage-over-time affliction anywhere in the game — see `ItemMetadata._stopsBleeding`. Ordered
  // after the heal so a bandage used at 1 HP mid-bleed patches up first and then stops the tick that
  // would otherwise finish the job.
  if (metadata._stopsBleeding) stopPlayerBleeding();
}
