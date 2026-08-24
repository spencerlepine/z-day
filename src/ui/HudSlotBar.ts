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
import { Action, Input, InputMode, getKeyForAction, onInputSourceChange } from '../components/Input';
import { debugRuntime } from '../constants';
import { getPrimaryActionForItem, ItemId, ITEM_REGISTRY } from '../entities/ItemRegistry';
import { gameStore, WEAPON_SLOT_COUNT } from '../state/gameStore';
// Type-only: DogSystem imports showWarningPopup from this module, so a value import here
// would close a runtime cycle.
import type { DogSystem } from '../systems/DogSystem';
// Type-only for the same reason as DogSystem above — PlacingSystem imports
// showWarningPopup from this module.
import type { PlacingSystem } from '../systems/PlacingSystem';
import { consumeInventoryItem } from '../systems/ItemConsumption';
import { ItemSystem } from '../systems/ItemSystem';
import { SoundSystem } from '../systems/SoundSystem';
import { worldTooltipSystem } from '../systems/WorldTooltipSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';
import { resolveAssetPath } from '../utils/assetPath';
import { GAME_TEXT_CLASS } from './game-text';
import { UI_THEME } from './ui-styles';
import { UILayer } from './ui-layers';

/** Milliseconds the floating heal popup stays on screen; must match its CSS animation. */
const HEAL_POPUP_DURATION_MS = 800;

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
    color: ${UI_THEME.confirmText};
    pointer-events: none;
    z-index: ${UILayer.HUD_POPUP};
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
  worldTooltipSystem.setCombatStateProvider(provider);
}

/**
 * Shows a transient warning tooltip anchored above the player's head.
 *
 * Rendered in world space by WorldTooltipSystem (not as a DOM overlay) so the bubble tracks
 * the player every frame instead of being pinned to fixed screen coordinates, and so a
 * warning pre-empts whatever proximity prompt was showing.
 *
 * Suppressed during combat unless `hideWhileInCombat: false` — see the option's docs.
 */
export function showWarningPopup(message: string, options: WarningPopupOptions = {}) {
  const { hideWhileInCombat = true } = options;
  if (hideWhileInCombat && combatStateProvider?.()) return;
  worldTooltipSystem.showWarning(message);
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

/**
 * The slot bar's backing panel art (`ui/slot-bar-hud-frame.png`), drawn as a `border-image`
 * so the decorated corners stay intact while the middle stretches to however many slots the
 * bar has. `FRAME_SLICE_PX` is the border thickness measured in the PNG's own pixels;
 * `FRAME_BORDER_PX` is what it renders at on screen. Re-measure both together.
 */
const FRAME_SRC = '/sprites/ui/slot-bar-hud-frame.png';
const FRAME_SLICE_PX = 40;
const FRAME_BORDER_PX = 7;
const BACKPACK_ICON_SRC = '/sprites/ui/backpack-icon.png';

/** Gap between the frame's inner edge and the slot cells, matching the source mockup's inset. */
const FRAME_PADDING_PX = 5;

export class HudSlotBar {
  private container: HTMLDivElement;
  private row: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  private input: Input;
  private soundSystem: SoundSystem;
  private itemSystem: ItemSystem | null = null;
  private dogSystem: DogSystem | null = null;
  private placingSystem: PlacingSystem | null = null;
  private lastRenderKey = '';
  /**
   * What each slot's count badge said last render, keyed by slot index, so the *direction* of
   * a change is known. `lastRenderKey` only reports that something changed, not what — and
   * only a rise gets the pop.
   *
   * The itemId is stored alongside the count because a slot swapping to a different item is
   * not a quantity change: equipping 30 rounds over a stack of 2 bandages would otherwise
   * pop as though something had been picked up. Absent means "nothing to compare against",
   * which is what keeps the first render after boot or a save load silent.
   */
  private lastSlotCounts = new Map<number, { itemId: string; count: number }>();

  constructor(input: Input, soundSystem: SoundSystem) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.container = document.createElement('div');
    this.container.id = 'hud-slot-bar';
    this.container.innerHTML = `
      <style>
        /*
         * The panel. It sits FRAME_BORDER_PX below the viewport edge so its bottom border —
         * and the rounded bottom corners with it — is clipped away, leaving the panel reading
         * as flush with the bottom of the screen; only the top corners round.
         */
        #hud-slot-bar {
          position: fixed;
          bottom: -${FRAME_BORDER_PX}px;
          left: 50%;
          transform: translateX(-50%);
          padding: ${FRAME_PADDING_PX}px;
          border: ${FRAME_BORDER_PX}px solid transparent;
          border-image: url(${resolveAssetPath(FRAME_SRC)}) ${FRAME_SLICE_PX} fill stretch;
          z-index: ${UILayer.HUD};
          pointer-events: none;
        }
        #hud-slot-bar .hud-slot-row {
          display: flex;
          gap: 4px;
        }
        #hud-slot-bar .inventory-control {
          position: absolute;
          right: calc(100% + 8px);
          top: ${FRAME_PADDING_PX}px;
          width: 40px;
          height: 40px;
          display: grid;
          place-items: center;
          image-rendering: pixelated;
        }
        #hud-slot-bar .inventory-control img {
          width: 32px;
          height: 32px;
          object-fit: contain;
          image-rendering: pixelated;
        }
        .hud-slot {
          width: 40px;
          height: 40px;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          image-rendering: pixelated;
          background-color: ${UI_THEME.inventoryCell};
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
          color: ${UI_THEME.text};
          text-shadow: 1px 1px 0 ${UI_THEME.bgBlack};
        }
        /*
         * A one-shot pop when the count goes UP, so a pickup that stacks into a slot the
         * player isn't looking at still registers. The class is baked into the badge's
         * markup by render(), and the badge is rebuilt from scratch on every render — so
         * the animation replays with no timer to own and nothing to clean up.
         *
         * Transform-origin is bottom-right: the badge is pinned to that corner and scaling
         * from the centre would push it off the slot.
         */
        .hud-slot .qty-badge.qty-bump {
          transform-origin: bottom right;
          animation: qty-bump 260ms ease-out;
        }
        @keyframes qty-bump {
          0%   { transform: scale(1);   color: ${UI_THEME.text}; }
          30%  { transform: scale(1.6); color: ${UI_THEME.confirmText}; }
          100% { transform: scale(1);   color: ${UI_THEME.text}; }
        }
        @media (prefers-reduced-motion: reduce) {
          .hud-slot .qty-badge.qty-bump { animation: none; }
        }
        .hud-slot .slot-key {
          position: absolute;
          top: 3px;
          left: 4px;
          font-size: 8px;
          font-family: var(--font-game);
          color: ${UI_THEME.textDim};
        }
        /*
         * The item's primary key, hung off the top-right corner — the one corner not
         * already taken by the index number (top-left) or the quantity/ammo count
         * (bottom-right). Round, so it reads as a distinct badge from the
         * chamfered-square menu keycap.
         */
        .action-key {
          position: absolute;
          top: -4px;
          right: -4px;
          width: 13px;
          height: 13px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          box-sizing: border-box;
          background: ${UI_THEME.buttonHover};
          border: 1px solid ${UI_THEME.borderDark};
          box-shadow: inset 0 0 0 1px ${UI_THEME.borderHighlight};
          color: ${UI_THEME.textAccentLight};
          font-family: var(--font-game);
          font-size: 8px;
          line-height: 1;
          text-transform: uppercase;
        }
        #hud-slot-bar .inventory-control .action-key {
          top: auto;
          right: auto;
          bottom: -4px;
          left: -4px;
        }
      </style>
    `;

    const inventoryControl = document.createElement('div');
    inventoryControl.className = 'inventory-control';
    inventoryControl.innerHTML = `
      <img src="${resolveAssetPath(BACKPACK_ICON_SRC)}" alt="Inventory">
      <span class="action-key">${getKeyForAction(Action.INVENTORY_OPEN)}</span>
    `;
    this.container.appendChild(inventoryControl);

    this.row = document.createElement('div');
    this.row.className = 'hud-slot-row';
    this.container.appendChild(this.row);

    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const slot = document.createElement('div');
      slot.className = 'hud-slot';
      slot.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      this.row.appendChild(slot);
      this.slots.push(slot);
    }

    (document.getElementById('game-container') || document.body).appendChild(this.container);

    // The render key is built from store state only, so a keyboard→gamepad switch would
    // leave stale key letters on the badges. Invalidate it so the next update() redraws.
    onInputSourceChange(() => { this.lastRenderKey = ''; });

    this.render();
    // Hidden until `index.ts` finishes booting and calls setVisible(true). The bar is built
    // mid-boot and its z-index outranks #loading-screen's, so a visible default paints the
    // HUD over the loading overlay.
    this.setVisible(false);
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
   * Consumes the item in the active slot, and clears the slot once the last one is used up.
   *
   * *What* consuming does — heal, power-up buff, and whatever comes next — belongs to
   * `consumeInventoryItem`, shared with the inventory menu's consume press. This method only
   * picks the item and tidies the slot afterwards.
   */
  private tryConsume() {
    const state = gameStore.getState();
    const itemId = state.equippedSlots[state.activeSlotIndex];
    if (!itemId) return;

    if (!consumeInventoryItem(itemId, this.soundSystem)) return;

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
        this.lastSlotCounts.delete(i);
        continue;
      }

      const def = ITEM_REGISTRY[itemId];
      const invSlot = inventory.find((s) => s.itemId === itemId);

      if (!def || !invSlot) {
        slot.innerHTML = keySpan;
        this.lastSlotCounts.delete(i);
        continue;
      }

      let html = keySpan;
      // Only the active slot is badged: the key applies to whatever is equipped right
      // now, so labelling every slot would advertise presses that do nothing yet.
      const primaryAction = i === activeSlotIndex ? getPrimaryActionForItem(itemId as ItemId) : null;
      if (primaryAction !== null) {
        html += `<span class="action-key">${getKeyForAction(primaryAction)}</span>`;
      }
      html += `<div class="hud-item-icon">${spriteIconHtml(def.sprite)}</div>`;
      // Any weapon that feeds on ammo (guns, the grenade launcher) shows its ammo count.
      if (def.metadata?._weaponType !== undefined && def.metadata._ammoType) {
        const ammoCount = state.getItemCount(def.metadata._ammoType as string);
        html += this.qtyBadgeHtml(i, itemId, ammoCount);
      } else if (def.stackable) {
        const totalQty = state.getItemCount(itemId);
        html += this.qtyBadgeHtml(i, itemId, totalQty);
      } else {
        this.lastSlotCounts.delete(i);
      }
      slot.innerHTML = html;
    }
  }

  /**
   * The count badge for slot `index`, popping when the count has risen since the last render.
   *
   * Only a rise on a slot that already held *this same item* pops. A slot changing item, a
   * count falling, and the very first render each pass silently — the effect is there to
   * confirm a pickup landed, and firing it on an equip or a reload would spend its meaning.
   */
  private qtyBadgeHtml(index: number, itemId: string, count: number): string {
    const previous = this.lastSlotCounts.get(index);
    const increased = previous?.itemId === itemId && count > previous.count;
    this.lastSlotCounts.set(index, { itemId, count });
    return `<span class="qty-badge${increased ? ' qty-bump' : ''}">${count}</span>`;
  }

  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'block' : 'none';
  }
}
