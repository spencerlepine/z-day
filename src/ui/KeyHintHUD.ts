import { Action, getKeyForAction } from '../components/Input';
import { TAME_HINT_LABEL } from '../entities/DogTypes';
import { ITEM_REGISTRY, ThrowType } from '../entities/ItemRegistry';
import { gameStore } from '../state/gameStore';
import { DogSystem } from '../systems/DogSystem';
import { InteractableSystem } from '../systems/InteractableSystem';
import { ItemSystem } from '../systems/ItemSystem';
import { PlacingSystem } from '../systems/PlacingSystem';
import { GAME_TEXT_CLASS } from './game-text';

interface ResolvedHint {
  action: Action;
  label: string;
}

export class KeyPressLegendHUD {
  private el: HTMLDivElement;
  private currentText: string | null = null;
  private autoEquipItemId: string | null = null;
  private itemSystem: ItemSystem;
  private interactableSystem: InteractableSystem;
  private placingSystem: PlacingSystem | null = null;
  private dogSystem: DogSystem | null = null;

  constructor(itemSystem: ItemSystem, interactableSystem: InteractableSystem) {
    this.itemSystem = itemSystem;
    this.interactableSystem = interactableSystem;

    const div = document.createElement('div');
    // Font, size, and outline come from GAME_TEXT_CLASS — only the placement is local.
    div.className = GAME_TEXT_CLASS;
    div.style.cssText = [
      'position:fixed',
      'bottom:60px',
      'left:50%',
      'transform:translateX(-50%)',
      'pointer-events:none',
      'z-index:100',
      'white-space:nowrap',
      'display:none',
    ].join(';');
    (document.getElementById('game-container') || document.body).appendChild(div);
    this.el = div;
  }

  setPlacingSystem(placingSystem: PlacingSystem) {
    this.placingSystem = placingSystem;
  }

  setDogSystem(dogSystem: DogSystem) {
    this.dogSystem = dogSystem;
  }

  update() {
    const hint = this.resolveHint();
    const text = hint ? `(${getKeyForAction(hint.action)}) ${hint.label}` : null;

    if (text === this.currentText) return;
    this.currentText = text;

    if (!text) {
      this.el.style.display = 'none';
      return;
    }

    this.el.textContent = text;
    this.el.style.display = 'block';
  }

  /** Returns the itemId that should be auto-equipped, or null if no auto-equip hint is active. */
  getAutoEquipItemId(): string | null {
    return this.autoEquipItemId;
  }

  private resolveHint(): ResolvedHint | null {
    this.autoEquipItemId = null;

    if (this.placingSystem?.isActive()) {
      // Build mode is the one hint that shows two keys: without the exit key spelled out
      // the player has no way to discover how to leave the mode.
      const label = this.placingSystem.isCursorOnExisting() ? 'Remove' : 'Place';
      return { action: Action.ATTACK, label: `${label}   (${getKeyForAction(Action.MISC)}) Exit` };
    }

    if (this.placingSystem?.canCutBarbwireInRange()) {
      return { action: Action.ATTACK, label: 'to cut' };
    }

    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (equipped) {
      const def = ITEM_REGISTRY[equipped];
      if (def?.metadata?._throwType === ThrowType.C4) {
        return { action: Action.ATTACK, label: 'Place C4' };
      }
    }

    // Auto-equip: player is near an interactable needing an equipped tool they own but
    // haven't equipped — or next to a tameable dog with a bone stowed rather than held.
    const autoEquipId = this.interactableSystem.getAutoEquipRequirement()
      ?? this.dogSystem?.getTameAutoEquipRequirement()
      ?? null;
    if (autoEquipId) {
      this.autoEquipItemId = autoEquipId;
      const itemDef = ITEM_REGISTRY[autoEquipId];
      return { action: Action.MISC, label: `Equip ${itemDef?.name ?? autoEquipId}` };
    }

    if (this.itemSystem.hasLootInRange()) {
      return { action: Action.CONSUME, label: 'to pick up' };
    }

    // Untamed dog in reach (the getter returns null once the tamed-dog cap is reached, so
    // an action that would fail is never offered).
    if (this.dogSystem?.getTameableDogInRange()) {
      return { action: Action.CONSUME, label: TAME_HINT_LABEL };
    }

    // Placeable held and combat quiet — the use press opens build mode.
    if (this.placingSystem?.canEnterBuildMode()) {
      return { action: Action.CONSUME, label: 'to build' };
    }

    // Interactable proximity hint — label comes directly from the def
    const interactHint = this.interactableSystem.getPlayerProximityHint();
    if (interactHint) return interactHint;

    return null;
  }

  setVisible(visible: boolean) {
    if (!visible) {
      this.el.style.display = 'none';
      this.currentText = null;
    }
  }
}
