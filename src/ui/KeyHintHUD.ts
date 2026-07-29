import { Action, getKeyForAction } from '../components/Input';
import { InteractAction } from '../entities/InteractableRegistry';
import { InteractableSystem } from '../systems/InteractableSystem';
import { ItemSystem } from '../systems/ItemSystem';

export enum HintType {
  PICKUP = 'pickup',
  OPEN_DOOR = 'open_door',
  SMASH = 'smash',
}

interface HintDef {
  action: Action;
  label: string;
}

const HINT_DEFS: Record<HintType, HintDef> = {
  [HintType.PICKUP]: { action: Action.CONSUME, label: 'to pick up' },
  [HintType.OPEN_DOOR]: { action: Action.CONSUME, label: 'to open' },
  [HintType.SMASH]: { action: Action.ATTACK, label: 'to smash' },
};

export class KeyPressLegendHUD {
  private el: HTMLDivElement;
  private currentHint: HintType | null = null;
  private itemSystem: ItemSystem;
  private interactableSystem: InteractableSystem;

  constructor(itemSystem: ItemSystem, interactableSystem: InteractableSystem) {
    this.itemSystem = itemSystem;
    this.interactableSystem = interactableSystem;

    const div = document.createElement('div');
    div.style.cssText = [
      'position:fixed',
      'bottom:60px',
      'left:50%',
      'transform:translateX(-50%)',
      'color:#fff',
      'font-family:monospace',
      'font-size:12px',
      'pointer-events:none',
      'z-index:100',
      'text-shadow:-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
      'white-space:nowrap',
      'display:none',
    ].join(';');
    (document.getElementById('game-container') || document.body).appendChild(div);
    this.el = div;
  }

  update() {
    const hint = this.resolveHint();
    if (hint === this.currentHint) return;
    this.currentHint = hint;

    if (!hint) {
      this.el.style.display = 'none';
      return;
    }

    const def = HINT_DEFS[hint];
    const key = getKeyForAction(def.action);
    this.el.textContent = `(${key}) ${def.label}`;
    this.el.style.display = 'block';
  }

  private resolveHint(): HintType | null {
    if (this.itemSystem.hasLootInRange()) return HintType.PICKUP;

    const interactHint = this.interactableSystem.getPlayerProximityHint();
    if (interactHint === InteractAction.CONSUME) return HintType.OPEN_DOOR;
    if (interactHint === InteractAction.ATTACK) return HintType.SMASH;

    return null;
  }

  setVisible(visible: boolean) {
    if (!visible) {
      this.el.style.display = 'none';
      this.currentHint = null;
    }
  }
}
