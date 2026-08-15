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
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import { gameStore, WEAPON_SLOT_COUNT } from '../state/gameStore';
// Type-only: DogSystem imports showWarningPopup from this module, so a value import here
// would close a runtime cycle.
import type { DogSystem } from '../systems/DogSystem';
// Type-only for the same reason as DogSystem above — PlacingSystem imports
// showWarningPopup from this module.
import type { PlacingSystem } from '../systems/PlacingSystem';
import { ItemSystem } from '../systems/ItemSystem';
import { SoundSystem } from '../systems/SoundSystem';
import { speechBubbleSystem } from '../systems/SpeechBubbleSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';
import { GAME_TEXT_CLASS } from './game-text';

/** Milliseconds each floating popup stays on screen; must match its CSS animation. */
const HEAL_POPUP_DURATION_MS = 800;
const WARNING_POPUP_DURATION_MS = 1200;

/** Sound used when a consumable declares none of its own. */
const DEFAULT_CONSUME_SOUND = '/sfx/items/bottle-drink.wav';

/** Shows a floating "+N" over the player to confirm a heal landed. */
export function showHealPopup(amount: number) {
  const el = document.createElement('div');
  el.textContent = `+${amount}`;
  // Font, size, and outline come from GAME_TEXT_CLASS; the green fill overrides its white.
  el.className = GAME_TEXT_CLASS;
  el.style.cssText = `
    position: fixed;
    top: 45%;
    left: 50%;
    transform: translate(-50%, 0);
    font-weight: bold;
    color: #44ff44;
    pointer-events: none;
    z-index: 300;
    animation: heal-float 0.8s ease-out forwards;
  `;
  (document.getElementById('game-container') || document.body).appendChild(el);
  setTimeout(() => el.remove(), HEAL_POPUP_DURATION_MS);
}

/** Options for {@link showWarningPopup}. */
export interface WarningPopupOptions {
  /**
   * Suppress the bubble while enemies are actively fighting the player. Defaults to
   * `true`: warnings are informational chatter ("Requires crowbar") and reading them
   * mid-fight is noise, since the same key doubles as the attack. Pass `false` for a
   * warning that explains why a deliberate action was refused *because* of combat.
   */
  hideWhileInCombat?: boolean;
}

/**
 * Reads whether the player is currently in combat. Registered by `index.ts` rather than
 * imported, so this module doesn't depend on EnemySystem (which would close a cycle).
 */
let combatStateProvider: (() => boolean) | null = null;

/** Wires the combat check used to suppress warnings mid-fight. Called once from `index.ts`. */
export function setWarningPopupCombatProvider(provider: () => boolean) {
  combatStateProvider = provider;
}

/**
 * Shows a transient speech-bubble warning anchored above the player's head.
 *
 * Rendered in world space by SpeechBubbleSystem (not as a DOM overlay) so the bubble
 * tracks the player every frame instead of being pinned to fixed screen coordinates.
 *
 * Suppressed during combat unless `hideWhileInCombat: false` — see the option's docs.
 */
export function showWarningPopup(message: string, options: WarningPopupOptions = {}) {
  const { hideWhileInCombat = true } = options;
  if (hideWhileInCombat && combatStateProvider?.()) return;
  speechBubbleSystem.showOnPlayer(message, WARNING_POPUP_DURATION_MS / 1000);
}

if (!document.getElementById('heal-float-style')) {
  const style = document.createElement('style');
  style.id = 'heal-float-style';
  style.textContent = `
    @keyframes heal-float {
      0% { opacity: 1; transform: translate(-50%, 0); }
      100% { opacity: 0; transform: translate(-50%, -30px); }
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
  private dogSystem: DogSystem | null = null;
  private placingSystem: PlacingSystem | null = null;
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
          background-color: #1d1806;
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

  setDogSystem(sys: DogSystem) { this.dogSystem = sys; }

  setPlacingSystem(sys: PlacingSystem) { this.placingSystem = sys; }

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

    // Taming outranks eating: a bone is both consumable and the taming item, so without
    // this a press next to a dog would eat the bone instead of befriending the dog. The
    // dog system owns the press when it takes it (it also warns when no bone is held).
    const tamed = !lootHasPriority && this.dogSystem?.tryTameNearbyDog();

    // Build mode outranks eating: a press with a placeable held opens placement instead,
    // and while it's open the placing system owns the press entirely (it reads its own
    // keys) so W can't also consume the held item.
    const building = !lootHasPriority && !tamed && this.placingSystem?.tryEnterBuildMode();

    if (this.input.justPressed(Action.CONSUME) && !lootHasPriority && !tamed && !building) {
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
      // Any weapon that feeds on ammo (guns, the grenade launcher) shows its ammo count.
      if (def.metadata?._weaponType !== undefined && def.metadata._ammoType) {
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
