/**
 * HudSlotBar — the equipment slot bar rendered as a DOM overlay at bottom-center.
 *
 * The active slot determines the equipped weapon and its damage; the slot-scroll keys
 * cycle between slots. Slots hold item *references* — a slot whose item is gone from
 * the inventory renders blank and behaves as empty.
 *
 * Also owns the gameplay-mode consume action, healing the player and showing the
 * floating heal amount.
 */
import { Action, Input, InputMode } from '../components/Input';
import { debugRuntime } from '../constants';
import { ITEM_REGISTRY, WeaponType } from '../entities/ItemRegistry';
import { gameStore, WEAPON_SLOT_COUNT } from '../state/gameStore';
import { ItemSystem } from '../systems/ItemSystem';
import { SoundSystem } from '../systems/SoundSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';

/** Milliseconds each floating popup stays on screen; must match its CSS animation. */
const HEAL_POPUP_DURATION_MS = 800;
const WARNING_POPUP_DURATION_MS = 1200;

/** Sound used when a consumable declares none of its own. */
const DEFAULT_CONSUME_SOUND = '/sfx/inventory/bottle.wav';

/** Shows a floating "+N" over the player to confirm a heal landed. */
export function showHealPopup(amount: number) {
  const el = document.createElement('div');
  el.textContent = `+${amount}`;
  el.style.cssText = `
    position: fixed;
    top: 45%;
    left: 50%;
    transform: translate(-50%, 0);
    font-family: var(--font-game);
    font-size: 18px;
    font-weight: bold;
    color: #44ff44;
    text-shadow: 1px 1px 2px #000;
    pointer-events: none;
    z-index: 300;
    animation: heal-float 0.8s ease-out forwards;
  `;
  (document.getElementById('game-container') || document.body).appendChild(el);
  setTimeout(() => el.remove(), HEAL_POPUP_DURATION_MS);
}

/** Guard so overlapping warnings don't stack into an unreadable pile. */
let warningPopupActive = false;

/** Shows a transient speech-bubble warning above the player's head. */
export function showWarningPopup(message: string) {
  if (warningPopupActive) return;
  warningPopupActive = true;
  const el = document.createElement('div');
  el.textContent = message;
  el.style.cssText = `
    position: fixed;
    top: 44%;
    left: 50%;
    transform: translate(-50%, -100%);
    font-family: var(--font-game);
    font-size: 14px;
    font-weight: bold;
    color: #000;
    background: #fff;
    padding: 4px 10px;
    border: 2px solid #aaa;
    border-radius: 4px;
    pointer-events: none;
    z-index: 300;
    animation: warn-float 1.2s ease-out forwards;
  `;
  const triangleBorder = document.createElement('div');
  triangleBorder.style.cssText = `
    position: absolute;
    bottom: -10px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 8px solid transparent;
    border-right: 8px solid transparent;
    border-top: 8px solid #aaa;
  `;
  el.appendChild(triangleBorder);
  const triangle = document.createElement('div');
  triangle.style.cssText = `
    position: absolute;
    bottom: -6px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 6px solid transparent;
    border-right: 6px solid transparent;
    border-top: 6px solid #fff;
  `;
  el.appendChild(triangle);
  (document.getElementById('game-container') || document.body).appendChild(el);
  setTimeout(() => { el.remove(); warningPopupActive = false; }, WARNING_POPUP_DURATION_MS);
}

if (!document.getElementById('heal-float-style')) {
  const style = document.createElement('style');
  style.id = 'heal-float-style';
  style.textContent = `
    @keyframes heal-float {
      0% { opacity: 1; transform: translate(-50%, 0); }
      100% { opacity: 0; transform: translate(-50%, -30px); }
    }
    @keyframes warn-float {
      0% { opacity: 1; transform: translate(-50%, -100%); }
      70% { opacity: 1; transform: translate(-50%, calc(-100% - 3px)); }
      100% { opacity: 0; transform: translate(-50%, calc(-100% - 3px)); }
    }
  `;
  document.head.appendChild(style);
}

export class HudSlotBar {
  private container: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  private input: Input;
  private soundSystem: SoundSystem;
  private itemSystem: ItemSystem | null = null;
  private lastRenderKey = '';

  constructor(input: Input, soundSystem: SoundSystem) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.container = document.createElement('div');
    this.container.id = 'hud-slot-bar';
    this.container.innerHTML = `
      <style>
        #hud-slot-bar {
          position: fixed;
          bottom: 12px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          gap: 4px;
          z-index: 100;
          pointer-events: none;
        }
        .hud-slot {
          width: 40px;
          height: 40px;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          image-rendering: pixelated;
          background-image: url(/sprites/ui/inventory-slots.png);
          background-size: 200% 100%;
          background-position: 0% 0%;
          background-repeat: no-repeat;
        }
        .hud-slot.active {
          background-position: 100% 0%;
        }
        .hud-item-icon {
          width: 28px;
          height: 28px;
          image-rendering: pixelated;
        }
        .hud-item-icon img {
          width: 100%;
          height: 100%;
          image-rendering: pixelated;
        }
        .hud-slot .qty-badge {
          position: absolute;
          bottom: 2px;
          right: 4px;
          font-size: 9px;
          font-family: var(--font-game);
          color: #fff;
          text-shadow: 1px 1px 0 #000;
        }
        .hud-slot .slot-key {
          position: absolute;
          top: 3px;
          left: 4px;
          font-size: 8px;
          font-family: var(--font-game);
          color: #888;
        }
      </style>
    `;

    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const slot = document.createElement('div');
      slot.className = 'hud-slot';
      slot.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      this.container.appendChild(slot);
      this.slots.push(slot);
    }

    (document.getElementById('game-container') || document.body).appendChild(this.container);
    this.render();
  }

  setItemSystem(sys: ItemSystem) { this.itemSystem = sys; }

  /** Handles slot cycling and the consume action, then re-renders if anything changed. */
  update() {
    if (this.input.getMode() !== InputMode.GAMEPLAY) return;

    if (this.input.justPressed(Action.SLOT_LEFT)) {
      gameStore.getState().cycleActiveSlot(-1);
      if (debugRuntime.overlayEnabled) this.logActiveSlot();
    }
    if (this.input.justPressed(Action.SLOT_RIGHT)) {
      gameStore.getState().cycleActiveSlot(1);
      if (debugRuntime.overlayEnabled) this.logActiveSlot();
    }

    // Loot takes priority over eating: a press with items underfoot picks them up, and a
    // hold that's sweeping up a pile never spills into consuming the active slot. Unlike
    // interactables, consuming needs a genuine new press — silently eating food the moment
    // the ground runs dry would waste a scarce item.
    const lootHasPriority = this.itemSystem?.didPickupThisFrame
      || this.itemSystem?.pickupHoldActive
      || this.itemSystem?.hasLootInRange();

    if (this.input.justPressed(Action.CONSUME) && !lootHasPriority) {
      this.tryConsume();
    }

    this.render();
  }

  /** Play-test debug log for the gameplay-mode active slot (Q/E scroll). */
  private logActiveSlot() {
    const state = gameStore.getState();
    const itemId = state.equippedSlots[state.activeSlotIndex] ?? 'empty';
    console.log(`[DEBUG] active slot: ${state.activeSlotIndex} item:${itemId}`);
  }

  /**
   * Consumes the item in the active slot, if it's consumable and still in the
   * inventory. Healing is skipped at full health so a scarce item isn't wasted, and
   * the slot is cleared once the last one is used up.
   */
  private tryConsume() {
    const state = gameStore.getState();
    const itemId = state.equippedSlots[state.activeSlotIndex];
    if (!itemId) return;

    const def = ITEM_REGISTRY[itemId];
    if (!def || !def.consumable) return;
    if (!state.inventory.some((s) => s.itemId === itemId)) return;

    const consumed = state.consumeItem(itemId);
    if (!consumed) return;

    this.soundSystem.play(def.metadata?._consumeSound ?? DEFAULT_CONSUME_SOUND);

    const healAmount = def.metadata?.healAmount ?? 0;
    if (healAmount > 0 && gameStore.getState().health < state.maxHealth) {
      const before = gameStore.getState().health;
      gameStore.getState().modifyHealth(healAmount);
      const after = gameStore.getState().health;
      showHealPopup(after - before);
    }

    if (!gameStore.getState().inventory.some((s) => s.itemId === itemId)) {
      const slots = [...gameStore.getState().equippedSlots];
      for (let i = 0; i < slots.length; i++) {
        if (slots[i] === itemId) slots[i] = null;
      }
      gameStore.setState({ equippedSlots: slots });
    }
  }

  /**
   * Redraws the slot bar. Guarded by a key built from the rendered state, since this
   * runs every frame and rebuilding the DOM needlessly is wasteful.
   */
  private render() {
    const state = gameStore.getState();
    const { equippedSlots, activeSlotIndex, inventory } = state;

    const key = activeSlotIndex + '|' + equippedSlots.join(',') + '|' + inventory.map(s => s.itemId + s.quantity).join(',');
    if (key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const slot = this.slots[i];
      const itemId = equippedSlots[i];
      slot.className = i === activeSlotIndex ? 'hud-slot active' : 'hud-slot';

      const keySpan = `<span class="slot-key">${i + 1}</span>`;

      if (!itemId) {
        slot.innerHTML = keySpan;
        continue;
      }

      const def = ITEM_REGISTRY[itemId];
      const invSlot = inventory.find((s) => s.itemId === itemId);

      if (!def || !invSlot) {
        slot.innerHTML = keySpan;
        continue;
      }

      let html = keySpan;
      html += `<div class="hud-item-icon">${spriteIconHtml(def.sprite)}</div>`;
      if (def.metadata?._weaponType === WeaponType.RANGED && def.metadata._ammoType) {
        const ammoCount = state.getItemCount(def.metadata._ammoType as string);
        html += `<span class="qty-badge">${ammoCount}</span>`;
      } else if (def.stackable) {
        const totalQty = state.getItemCount(itemId);
        html += `<span class="qty-badge">${totalQty}</span>`;
      }
      slot.innerHTML = html;
    }
  }

  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'flex' : 'none';
  }
}
