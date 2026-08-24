/**
 * InteractionPromptDriver — the priority chain behind the world-space interaction prompt.
 *
 * It owns no rendering. Every frame it asks each proximity source, in a fixed order,
 * whether it has something to offer, and hands the winner to `worldTooltipSystem` as a
 * prompt anchored over whatever produced it. The order is the point: one item can be valid
 * for several actions at once (a bone is both consumable and the taming item), so the chain
 * — not each system independently — decides who gets to speak.
 *
 * It also owns two things that aren't the prompt, for want of a better home:
 *  - `syncBuildModeHint()`, which pushes build mode's two-key legend into the persistent
 *    bottom-right strip (`globalKeyHint`).
 *  - the auto-equip side-effect: resolving the equip prompt records *which* item it names,
 *    and `index.ts` reads that back via `getAutoEquipItemId()` to perform the equip on the
 *    press. The prompt and the press therefore can never name different items.
 */
import { Action } from '../components/Input';
import { TAME_HINT_LABEL } from '../entities/DogTypes';
import { EquipType, ITEM_REGISTRY } from '../entities/ItemRegistry';
import { DogSystem } from '../systems/DogSystem';
import { InteractableSystem } from '../systems/InteractableSystem';
import { ItemSystem } from '../systems/ItemSystem';
import { PlacingSystem } from '../systems/PlacingSystem';
import { playerHeadAnchor, type TooltipPrompt, worldTooltipSystem } from '../systems/WorldTooltipSystem';
import { globalKeyHint, HintSource, type KeyHint } from './GlobalKeyHintHUD';

/** Build mode's corner hint. Static — both presses are always available while placing. */
const BUILD_MODE_HINTS: KeyHint[] = [
  { action: Action.ATTACK, label: 'Place/Pickup' },
  { action: Action.MISC, label: 'Exit' },
];

export function getLootPromptLabel(itemId: string): string {
  const def = ITEM_REGISTRY[itemId];
  if (!def) return itemId;

  const metadata = def.metadata;
  if (metadata?._equipType === EquipType.BACKPACK && metadata.inventorySize !== undefined) {
    return `${def.name} [${metadata.inventorySize}]`;
  }
  return def.name;
}

export class InteractionPromptDriver {
  private autoEquipItemId: string | null = null;
  private itemSystem: ItemSystem;
  private interactableSystem: InteractableSystem;
  private placingSystem: PlacingSystem | null = null;
  private dogSystem: DogSystem | null = null;

  constructor(itemSystem: ItemSystem, interactableSystem: InteractableSystem) {
    this.itemSystem = itemSystem;
    this.interactableSystem = interactableSystem;
  }

  setPlacingSystem(placingSystem: PlacingSystem) {
    this.placingSystem = placingSystem;
  }

  setDogSystem(dogSystem: DogSystem) {
    this.dogSystem = dogSystem;
  }

  update() {
    this.syncBuildModeHint();
    // Re-asserted every frame: the tooltip diffs on the composed text, so repeating an
    // unchanged prompt rebuilds nothing.
    worldTooltipSystem.setPrompt(this.resolveHint());
  }

  /** Returns the itemId that should be auto-equipped, or null if no auto-equip hint is active. */
  getAutoEquipItemId(): string | null {
    return this.autoEquipItemId;
  }

  /**
   * Build mode is a *mode*, not a proximity prompt: it needs two keys spelled out and it
   * holds for as long as the mode is live, so it belongs in the persistent corner strip
   * rather than in a bubble over the player. `update()` already runs every frame in both
   * the build-mode and the normal game-loop paths.
   */
  private syncBuildModeHint() {
    globalKeyHint.set(HintSource.GAMEPLAY, this.placingSystem?.isActive() ? BUILD_MODE_HINTS : null);
  }

  private resolveHint(): TooltipPrompt | null {
    this.autoEquipItemId = null;

    // Build mode's own hint is in the corner strip, and none of the proximity prompts below
    // apply while placing — so nothing is offered rather than advertising a stale press.
    if (this.placingSystem?.isActive()) return null;

    if (this.placingSystem?.canCutBarbwireInRange()) {
      return { action: Action.ATTACK, label: 'to cut', anchor: playerHeadAnchor };
    }

    // Auto-equip: player is near an interactable needing an equipped tool they own but
    // haven't equipped — or next to a tameable dog with a bone stowed rather than held.
    // The interactable knows which object matched, so its prompt sits over the object; the
    // dog case has no such target and speaks from the player.
    const objectEquip = this.interactableSystem.getAutoEquipRequirement();
    const autoEquipId = objectEquip?.itemId ?? this.dogSystem?.getTameAutoEquipRequirement() ?? null;
    if (autoEquipId) {
      this.autoEquipItemId = autoEquipId;
      const itemDef = ITEM_REGISTRY[autoEquipId];
      return {
        action: Action.MISC,
        label: `to equip ${itemDef?.name ?? autoEquipId}`,
        anchor: objectEquip?.anchor ?? playerHeadAnchor,
      };
    }

    // Loot names itself: the tooltip replaced the separate floating label that used to do it.
    const loot = this.itemSystem.getPickupTarget();
    if (loot) {
      return {
        action: Action.CONSUME,
        label: getLootPromptLabel(loot.itemId),
        anchor: () => loot.tooltipAnchor(),
      };
    }

    // Untamed dog in reach (the getter returns null once the tamed-dog cap is reached, so
    // an action that would fail is never offered).
    if (this.dogSystem?.getTameableDogInRange()) {
      return { action: Action.CONSUME, label: TAME_HINT_LABEL, anchor: playerHeadAnchor };
    }

    // Interactable proximity hint — label comes directly from the def
    return this.interactableSystem.getPlayerProximityHint();
  }

  setVisible(visible: boolean) {
    if (!visible) worldTooltipSystem.setPrompt(null);
  }
}
