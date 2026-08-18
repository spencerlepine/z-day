/**
 * InventoryMenu — full-screen overlay with a scrollable inventory grid (`GRID_COLS` wide).
 *
 * Visually shows 4 rows at a time. Cursor-driven scroll — no scrollbar.
 * When cursor moves below visible area, viewport shifts down (and vice versa).
 *
 * The menu is a tab strip over three tabs, swapped in place with no transition by the
 * slot-scroll keys (Q/E), which do nothing else:
 *  - INVENTORY: the item grid, item detail panel, and the weapon slot bar
 *  - PLAYER: the player portrait (reflecting worn armor), stat/health bars, and the
 *    equipment slot bar — the armor, shoe, and backpack slots side by side
 *  - MAP: the world/room map, owned by `MapMenu` (`./MapMenu`) and sized to this frame.
 *    This is the only way into the map — it used to be its own screen off the pause menu.
 *
 * Exactly one cursor context is live at a time:
 *  - INVENTORY tab: the grid cursor (arrow keys) — the weapon slot bar is display-only
 *  - INVENTORY tab, select mode: the weapon slot bar; the grid is greyed out and frozen
 *  - PLAYER tab: the gear slot cursor (arrow keys) across armor, shoes, and backpack
 *  - MAP tab: the map's own cursor — arrows walk the room pins, confirm zooms in and out
 *
 * Equipping routes by the item's `_equipType`. Gear equips in a single confirm
 * press and jump to the PLAYER tab. Everything else is a two-press action: confirm on the
 * grid enters select mode, arrows pick the weapon slot, and a second confirm equips there
 * (BACK cancels — see `tryCancelSelectMode`). Confirming on an empty grid cell enters select
 * mode with no pending item, where confirming unequips the highlighted slot instead.
 *
 * The grid's row count follows the live inventory capacity, which is set by whichever backpack
 * is worn (`BASE_INVENTORY_SLOTS` bare-handed).
 */
import { Action, getKeyForAction, Input } from '../components/Input';
import { debugRuntime } from '../constants';
import { playerBuffs } from '../entities/Buffs';
import { playerDebuffs } from '../entities/Debuffs';
import { EquipType, ITEM_REGISTRY, NEUTRAL_MULTIPLIER, Rarity, StatMultiplier } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore, InventorySlot, lastPickedUpItemId, WEAPON_SLOT_COUNT } from '../state/gameStore';
import { consumeInventoryItem } from '../systems/ItemConsumption';
import { SoundSystem } from '../systems/SoundSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';
import { buffTableHtml, debuffRowHtml } from './BuffIcons';
import { globalKeyHint, HintSource } from './GlobalKeyHintHUD';
import { showWarningPopup } from './HudSlotBar';
import { MapMenu } from './MapMenu';
import { portraitForArmor } from './player-portrait';
import { UILayer } from './ui-layers';
import {
  injectSharedUIStyles,
  keycapHtml,
  KeycapPlacement,
  UI_BG_TILE,
  UI_BG_TILE_PROPS,
  UI_THEME,
} from './ui-styles';

/** Grid width in cells. Arrow-right wraps within a row, so reaching lower rows needs down. */
const GRID_COLS = 5;

/** Rows visible at once; the grid scrolls by cursor position rather than a scrollbar. */
const VISIBLE_ROWS = 4;

/** The tabs of the menu, switched with the slot-scroll keys. */
enum InventoryTab {
  INVENTORY = 'inventory',
  PLAYER = 'player',
  MAP = 'map',
}

/**
 * The tab strip, in cursor order left to right. Adding a tab here widens the strip and
 * extends the Q/E walk — the tab widths are derived from this length, not hardcoded.
 */
const TABS: readonly { tab: InventoryTab; label: string }[] = [
  { tab: InventoryTab.INVENTORY, label: 'Inventory' },
  { tab: InventoryTab.PLAYER, label: 'Player' },
  { tab: InventoryTab.MAP, label: 'Map' },
];

/**
 * The gear slots on the player tab, in cursor order left to right. One entry per
 * `EquipType`, so an item's `_equipType` *is* its slot — see `getEquipSlot`.
 */
const EQUIPMENT_SLOTS = [EquipType.ARMOR, EquipType.BOOTS, EquipType.BACKPACK] as const;

/** Sound played when the active tab changes. */
const PAGE_SCROLL_SOUND = '/sfx/ui/page-scroll.wav';

/**
 * The map tab keeps the map's own open/close stings rather than the page-scroll click —
 * it used to be a screen of its own, and unfolding a map is a louder act than flipping
 * to the player sheet.
 */
const MAP_OPEN_SOUND = '/sfx/ui/map-open.wav';
const MAP_CLOSE_SOUND = '/sfx/ui/map-close.wav';

/** Upper bounds used to scale the stat bars into a 0-100% fill. */
const STAT_BAR_MAX = {
  speed: PLAYER_STATS.speed * 2,
  strength: 100,
};

/** Player-facing name for each stat multiplier, used by the item detail lines. */
const MULTIPLIER_LABELS: Record<StatMultiplier, string> = {
  [StatMultiplier.SPEED]: 'Speed',
  [StatMultiplier.HEALTH]: 'Health',
  [StatMultiplier.ATTACK]: 'Attack',
};

/** Renders a multiplier as `\u00d71.5`. One decimal place, so 1.25 reads as \u00d71.3. */
function formatMultiplier(multiplier: number): string {
  return `\u00d7${multiplier.toFixed(1)}`;
}

/** Cell size and gap (px) — kept in sync with the injected grid CSS below. */
const CELL_SIZE_PX = 44;

/** Gap between grid cells (px). */
const CELL_GAP_PX = 2;

/** Grid panel padding + border per side (px), from `.inv-grid-panel`. */
const GRID_PANEL_CHROME_PX = 5;

/**
 * Outer height of the grid panel. The detail/stats panel is sized to this rather than
 * stretched, so the scroll arrows sitting below the grid don't stretch it taller.
 */
const GRID_PANEL_HEIGHT_PX =
  VISIBLE_ROWS * CELL_SIZE_PX + (VISIBLE_ROWS - 1) * CELL_GAP_PX + GRID_PANEL_CHROME_PX * 2;

/**
 * Outer width of the grid panel. The portrait panel takes the same width so the frame is
 * exactly as wide on both tabs — a portrait sized to its own content made the whole overlay
 * jump sideways when the tab changed.
 */
const GRID_PANEL_WIDTH_PX =
  GRID_COLS * CELL_SIZE_PX + (GRID_COLS - 1) * CELL_GAP_PX + GRID_PANEL_CHROME_PX * 2;

/** How much of the portrait panel's height the figure fills. */
const PORTRAIT_HEIGHT_PCT = 88;

/** Width of the detail/stats panel's text column (px), from `.inv-details` / `.inv-stats`. */
const DETAIL_PANEL_WIDTH_PX = 135;

/** Horizontal padding per side inside the detail/stats panel (px). */
const DETAIL_PANEL_PADDING_PX = 10;

/** Gap between the two columns of `.inv-main` (px), applied as a margin on each side. */
const COLUMN_GAP_PX = 8;

/** Vertical gap between the frame's stacked rows (px), from `.inv-content`. */
const CONTENT_GAP_PX = 8;

/**
 * Full width of the frame's content row — the grid/portrait panel, both column margins, and
 * the detail panel. The map tab is one panel spanning all of it, so it's derived here rather
 * than guessed: a tab that measured its own width would make the overlay jump on every Q/E.
 */
const FRAME_WIDTH_PX =
  GRID_PANEL_WIDTH_PX + COLUMN_GAP_PX * 2 + DETAIL_PANEL_WIDTH_PX + DETAIL_PANEL_PADDING_PX * 2;

/**
 * Height of the map panel: the content row plus the slot bar the other tabs carry below it,
 * gap included. The map tab has no slot bar, so it spends that space on map instead and the
 * frame stays exactly as tall on all three tabs.
 */
const MAP_PANEL_HEIGHT_PX = GRID_PANEL_HEIGHT_PX + CONTENT_GAP_PX + CELL_SIZE_PX;

/*
 * Rarity tier colors for the item detail panel. Desaturated from the usual
 * purple/gold/blue so they sit inside the muted palette while keeping the tier order
 * players already recognise.
 */
const RARITY_TEXT_COLORS: Record<string, string> = {
  [Rarity.EPIC]: '#8b7bb0',
  [Rarity.LEGENDARY]: '#c3a34e',
  [Rarity.RARE]: '#6d8ba8',
};

const DEFAULT_RARITY_TEXT_COLOR = UI_THEME.textMuted;

/**
 * Which gear slot an item equips into, or null for a weapon-slot item. Gear is marked by
 * `_equipType`, and every equip type has its own slot — body armor can't land in the shoe
 * slot and footwear can't displace armor.
 */
function getEquipSlot(itemId: string): typeof EQUIPMENT_SLOTS[number] | null {
  const equipType = ITEM_REGISTRY[itemId]?.metadata?._equipType;
  if (!equipType) return null;
  return EQUIPMENT_SLOTS.find((slot) => slot === equipType) ?? null;
}

/** The item worn in a gear slot, or null when it's empty. */
function equippedInSlot(
  state: ReturnType<typeof gameStore.getState>,
  slot: typeof EQUIPMENT_SLOTS[number],
): string | null {
  switch (slot) {
    case EquipType.ARMOR: return state.equippedArmor;
    case EquipType.BOOTS: return state.equippedShoes;
    case EquipType.BACKPACK: return state.equippedBackpack;
  }
}

export class InventoryMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private soundSystem: SoundSystem;
  private cursorCol = 0;
  private cursorRow = 0;
  private scrollOffset = 0;
  private slotCursor = 0;
  /** Index into EQUIPMENT_SLOTS — which gear slot is highlighted on the player tab. */
  private equipCursor = 0;
  private tab = InventoryTab.INVENTORY;
  /**
   * True while the weapon slot bar owns the cursor and the grid is frozen, waiting for
   * the player to pick a destination slot.
   */
  private selectMode = false;
  /**
   * The item the pending select-mode confirm will equip, or null when select mode was
   * entered from an empty cell — in which case confirming unequips instead.
   */
  private pendingItemId: string | null = null;
  /**
   * Puts items on the ground. Takes a list rather than one item because unequipping a
   * backpack can evict several at once, and the order matters — see `dropSlots`.
   */
  private onDrop: ((drops: InventorySlot[]) => void) | null = null;
  private isOpen = false;
  /**
   * The map tab's content. Constructed here rather than injected, because the panel's size
   * is this frame's business — the map is a component of this menu, not a peer system.
   */
  private mapPanel: MapMenu;

  // TODO-HUMAN-ADD-SFX: replace with real equip/unequip sounds
  private static EQUIP_SOUND = '/sfx/items/equip-weapon.wav';
  private static UNEQUIP_SOUND = '/sfx/items/unequip-weapon.wav';
  private static EQUIP_ARMOR_SOUND = '/sfx/items/equip-armor.wav';
  private static UNEQUIP_ARMOR_SOUND = '/sfx/items/unequip-armor.wav';

  constructor(input: Input, soundSystem: SoundSystem) {
    injectSharedUIStyles();
    this.input = input;
    this.soundSystem = soundSystem;
    this.mapPanel = new MapMenu(input, FRAME_WIDTH_PX, MAP_PANEL_HEIGHT_PX);
    this.overlay = document.createElement('div');
    this.overlay.id = 'inventory-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnDrop(cb: (drops: InventorySlot[]) => void) {
    this.onDrop = cb;
  }

  /** Hands a batch of slots to the drop callback, if one is wired up. */
  private dropSlots(drops: InventorySlot[]) {
    if (drops.length > 0) this.onDrop?.(drops);
  }

  /** Opens the menu on the Inventory tab, with the slot cursor synced to the live active slot. */
  open() {
    this.isOpen = true;
    this.overlay.style.display = 'flex';
    this.tab = InventoryTab.INVENTORY;
    this.exitSelectMode();
    this.slotCursor = gameStore.getState().activeSlotIndex;
    if (lastPickedUpItemId) {
      const idx = gameStore.getState().inventory.findIndex((s) => s.itemId === lastPickedUpItemId);
      if (idx !== -1) {
        this.cursorRow = Math.floor(idx / GRID_COLS);
        this.cursorCol = idx % GRID_COLS;
        this.scrollOffset = this.cursorRow;
      }
    }
    this.render();
    if (debugRuntime.overlayEnabled) this.logCursors();
  }

  close() {
    this.isOpen = false;
    this.exitSelectMode();
    // Closing doesn't re-render, so the strip has to be released explicitly.
    this.syncGlobalKeyHint();
    this.overlay.style.display = 'none';
  }

  /**
   * Claims the BACK press when it means "cancel select mode" rather than "close the menu".
   * `index.ts` gates its close on this returning false — the same claim-the-press pattern
   * the W-press chain uses. Cancelling leaves `activeSlotIndex` untouched.
   */
  tryCancelSelectMode(): boolean {
    if (!this.isOpen || !this.selectMode) return false;
    this.exitSelectMode();
    debugRuntime.log('[DEBUG] inventory select mode: cancelled');
    this.render();
    return true;
  }

  /**
   * Claims the global hint strip while the menu is open. Every render passes through here,
   * so the strip can't disagree with the state that's on screen.
   *
   * Select mode releases it: the whole strip would be wrong there — Back means "cancel the
   * slot pick", not "close the inventory" — and the in-panel action hints already spell out
   * both keys for that mode, so a second, contradictory prompt is worse than none.
   */
  private syncGlobalKeyHint() {
    const hints = this.isOpen && !this.selectMode
      ? [{ action: Action.BACK, label: 'Close' }]
      : null;
    globalKeyHint.set(HintSource.INVENTORY, hints);
  }

  /** Leaves select mode, handing the cursor back to the grid. */
  private exitSelectMode() {
    this.selectMode = false;
    this.pendingItemId = null;
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  /**
   * Row count for the grid — enough rows to show the player's whole capacity, so empty
   * slots earned by a backpack are visible rather than implied.
   */
  private getTotalRows(): number {
    const capacity = gameStore.getState().getInventoryCapacity();
    return Math.max(VISIBLE_ROWS, Math.ceil(capacity / GRID_COLS));
  }

  /**
   * Unequips whatever occupies the highlighted gear slot on the stats page. Taking a
   * backpack off shrinks capacity, so anything that no longer fits is spilled onto the
   * ground — the player has nowhere else to put it.
   */
  private unequipHighlightedGear() {
    const state = gameStore.getState();
    const slot = EQUIPMENT_SLOTS[this.equipCursor];
    if (!equippedInSlot(state, slot)) return;
    if (slot === EquipType.BACKPACK) {
      const evicted = state.unequipBackpack();
      if (!evicted) return;
      if (evicted.length > 0) {
        this.dropSlots(evicted);
        showWarningPopup(`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`);
      }
      this.cleanEquippedSlots();
      debugRuntime.log(`[DEBUG] inventory unequip backpack (evicted:${evicted.length})`);
    } else if (slot === EquipType.BOOTS) {
      state.unequipShoes();
      debugRuntime.log('[DEBUG] inventory unequip shoes');
    } else {
      state.unequipArmor();
      debugRuntime.log('[DEBUG] inventory unequip armor');
    }
    this.soundSystem.play(InventoryMenu.UNEQUIP_ARMOR_SOUND);
  }

  /**
   * Drives whichever cursor context is live, then handles equip/unequip, drop, and
   * consume for the highlighted item. Called once per frame while the menu is open.
   */
  update() {
    if (!this.isOpen) return;

    const prevCol = this.cursorCol;
    const prevRow = this.cursorRow;
    const prevSlotCursor = this.slotCursor;

    // Tab switching is the slot-scroll keys' only job now. It doesn't wrap, and it's
    // suppressed mid-select so a pending equip can't be stranded on the other tab.
    if (!this.selectMode) {
      if (this.input.justPressed(Action.SLOT_LEFT)) this.stepTab(-1);
      if (this.input.justPressed(Action.SLOT_RIGHT)) this.stepTab(1);
    }

    /*
     * The map tab hands its whole cursor context to the panel: arrows walk the room pins and
     * confirm zooms between room and world view. Only Q/E and BACK stay with the menu.
     */
    if (this.tab === InventoryTab.MAP) {
      this.mapPanel.update();
      this.render();
      return;
    }

    /*
     * The player tab walks the gear slots with the arrow keys, clamped at both ends —
     * Q/E is the only way off the tab. Confirming unequips whatever is in the highlighted
     * slot; these slots are only reachable from here.
     */
    if (this.tab === InventoryTab.PLAYER) {
      if (this.input.justPressed(Action.LEFT)) {
        this.equipCursor = Math.max(0, this.equipCursor - 1);
      }
      if (this.input.justPressed(Action.RIGHT)) {
        this.equipCursor = Math.min(EQUIPMENT_SLOTS.length - 1, this.equipCursor + 1);
      }
      if (this.input.justPressed(Action.ATTACK)) {
        this.unequipHighlightedGear();
      }
      this.render();
      return;
    }

    /*
     * Select mode: the weapon slot bar owns the arrow keys and the grid is frozen, so the
     * confirm below lands in a slot the player actually chose. `activeSlotIndex` is only
     * written on confirm — cancelling has to leave the live slot alone.
     */
    if (this.selectMode) {
      if (this.input.justPressed(Action.LEFT)) {
        this.slotCursor = Math.max(0, this.slotCursor - 1);
      }
      if (this.input.justPressed(Action.RIGHT)) {
        this.slotCursor = Math.min(WEAPON_SLOT_COUNT - 1, this.slotCursor + 1);
      }
      if (this.input.justPressed(Action.ATTACK)) {
        this.confirmSelectMode();
      } else if (debugRuntime.overlayEnabled && this.slotCursor !== prevSlotCursor) {
        this.logCursors();
      }
      this.render();
      return;
    }

    const totalRows = this.getTotalRows();

    if (this.input.justPressed(Action.UP)) {
      this.cursorRow--;
      if (this.cursorRow < 0) this.cursorRow = totalRows - 1;
    }
    if (this.input.justPressed(Action.DOWN)) {
      this.cursorRow++;
      if (this.cursorRow >= totalRows) this.cursorRow = 0;
    }
    if (this.input.justPressed(Action.LEFT)) {
      this.cursorCol = (this.cursorCol - 1 + GRID_COLS) % GRID_COLS;
    }
    if (this.input.justPressed(Action.RIGHT)) {
      this.cursorCol = (this.cursorCol + 1) % GRID_COLS;
    }

    // Keep the cursor off void cells past capacity — snap back to the last real slot.
    const capacity = gameStore.getState().getInventoryCapacity();
    if (this.cursorRow * GRID_COLS + this.cursorCol >= capacity) {
      const lastIdx = capacity - 1;
      this.cursorRow = Math.floor(lastIdx / GRID_COLS);
      this.cursorCol = lastIdx % GRID_COLS;
    }

    if (this.cursorRow >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = this.cursorRow - VISIBLE_ROWS + 1;
    }
    if (this.cursorRow < this.scrollOffset) {
      this.scrollOffset = this.cursorRow;
    }

    const slotIndex = this.cursorRow * GRID_COLS + this.cursorCol;
    const state = gameStore.getState();
    const slot = state.inventory[slotIndex];

    if (debugRuntime.overlayEnabled && (this.cursorCol !== prevCol || this.cursorRow !== prevRow)) {
      this.logCursors();
    }

    if (this.input.justPressed(Action.ATTACK)) {
      if (slot) {
        const def = ITEM_REGISTRY[slot.itemId];
        if (def) {
          const equipSlot = getEquipSlot(slot.itemId);
          if (equipSlot) {
            if (equipSlot === EquipType.BACKPACK) {
              state.equipBackpack(slot.itemId);
              // Swapping down to a smaller pack shrinks capacity, so spill the overflow.
              const evicted = gameStore.getState().evictInventoryOverflow();
              if (evicted.length > 0) {
                this.dropSlots(evicted);
                showWarningPopup(`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`);
                this.cleanEquippedSlots();
              }
              debugRuntime.log(`[DEBUG] inventory equip backpack: ${slot.itemId} (evicted:${evicted.length})`);
            } else if (equipSlot === EquipType.BOOTS) {
              state.equipShoes(slot.itemId);
              debugRuntime.log(`[DEBUG] inventory equip shoes: ${slot.itemId}`);
            } else {
              state.equipArmor(slot.itemId);
              debugRuntime.log(`[DEBUG] inventory equip armor: ${slot.itemId}`);
            }
            this.soundSystem.play(InventoryMenu.EQUIP_ARMOR_SOUND);
            // Jump to the player tab so the new gear shows on the portrait right away,
            // with the cursor on the slot it landed in rather than the default first slot.
            this.setTab(InventoryTab.PLAYER, false);
            this.equipCursor = EQUIPMENT_SLOTS.indexOf(equipSlot);
            this.render();
            return;
          }
          // Non-gear items pick their destination slot first — see `confirmSelectMode`.
          this.enterSelectMode(slot.itemId);
          this.render();
          return;
        }
      } else {
        // An empty cell still means "unequip", but which slot is now an explicit choice.
        this.enterSelectMode(null);
        this.render();
        return;
      }
    }

    if (slot) {
      const def = ITEM_REGISTRY[slot.itemId];

      if (this.input.justPressed(Action.INVENTORY_OPEN) && def?.droppable) {
        state.removeFromInventoryAt(slotIndex, 1);
        // cleanEquippedSlots takes the pack off if that's what was just dropped, which
        // shrinks capacity — so evict the overflow before deciding what hits the ground.
        this.cleanEquippedSlots();
        const evicted = gameStore.getState().evictInventoryOverflow();
        // The dropped item goes last so it lands nearest the player and is the first
        // thing picked back up, rather than sitting behind the pile it displaced.
        this.dropSlots([...evicted, { itemId: slot.itemId, quantity: 1 }]);
        if (evicted.length > 0) {
          showWarningPopup(`Dropped ${evicted.length} more item${evicted.length === 1 ? '' : 's'}`);
        }
      }

      // Every effect lives in `consumeInventoryItem`, shared with the slot bar's consume press —
      // this surface only supplies the item and tidies an emptied slot afterwards.
      if (this.input.justPressed(Action.CONSUME) && def?.consumable) {
        if (consumeInventoryItem(slot.itemId, this.soundSystem)) {
          this.cleanEquippedSlots();
        }
      }
    }

    this.render();
  }

  /** Moves the active tab by `delta`, clamped at both ends rather than wrapping. */
  private stepTab(delta: number) {
    const next = TABS[Math.min(TABS.length - 1, Math.max(0, this.activeTabIndex() + delta))];
    this.setTab(next.tab);
  }

  private activeTabIndex(): number {
    return TABS.findIndex((t) => t.tab === this.tab);
  }

  /**
   * Swaps the visible tab in place (no transition). `playSound` is off when the swap
   * rides along with another action that already plays its own sound. Arriving on the
   * player tab seeds the gear cursor on the first (armor) slot; the gear-equip path
   * overrides that afterwards with the slot it actually filled.
   */
  private setTab(tab: InventoryTab, playSound = true) {
    if (this.tab === tab) return;
    const leavingMap = this.tab === InventoryTab.MAP;
    this.tab = tab;
    if (tab === InventoryTab.PLAYER) this.equipCursor = 0;
    // Arriving on the map re-seeds it on the player's room, so a walk away and back doesn't
    // leave the view parked on wherever the pin cursor was left.
    if (tab === InventoryTab.MAP) this.mapPanel.open();
    if (playSound) {
      if (tab === InventoryTab.MAP) this.soundSystem.play(MAP_OPEN_SOUND);
      else if (leavingMap) this.soundSystem.play(MAP_CLOSE_SOUND);
      else this.soundSystem.play(PAGE_SCROLL_SOUND);
    }
    debugRuntime.log(`[DEBUG] inventory tab: ${tab}`);
  }

  /**
   * Hands the cursor to the weapon slot bar, seeded from the live active slot. A null
   * `itemId` is the unequip flavour, entered from an empty grid cell.
   */
  private enterSelectMode(itemId: string | null) {
    this.selectMode = true;
    this.pendingItemId = itemId;
    this.slotCursor = gameStore.getState().activeSlotIndex;
    debugRuntime.log(`[DEBUG] inventory select mode: ${itemId ?? 'unequip'}`);
  }

  /**
   * Commits the highlighted slot. `equipToSlot` writes into `activeSlotIndex` rather than
   * a slot passed to it, so the chosen slot has to become the active one first — which
   * also matches the old behaviour of the live slot following an equip.
   */
  private confirmSelectMode() {
    const state = gameStore.getState();
    if (this.pendingItemId) {
      gameStore.setState({ activeSlotIndex: this.slotCursor });
      gameStore.getState().equipToSlot(this.pendingItemId);
      this.soundSystem.play(InventoryMenu.EQUIP_SOUND);
      if (debugRuntime.overlayEnabled) {
        const after = gameStore.getState();
        console.log(`[DEBUG] inventory equip: ${this.pendingItemId} → slot:${after.activeSlotIndex} (slots:[${after.equippedSlots.map((s) => s ?? '-').join(',')}])`);
      }
    } else {
      state.unequipSlot(this.slotCursor);
      this.soundSystem.play(InventoryMenu.UNEQUIP_SOUND);
      debugRuntime.log(`[DEBUG] inventory unequip slot:${this.slotCursor}`);
    }
    this.exitSelectMode();
  }

  /**
   * Play-test debug log for whichever cursor context is live. Only one is at a time now,
   * so this reports the active tab and, in select mode, the item awaiting a slot — an
   * agent driving the menu blind needs to know which keys are doing what.
   *
   * Logs the highlighted item by name only — grid geometry is an implementation
   * detail, so an agent should navigate by watching the name change, not by
   * counting cells to a hard-coded coordinate.
   */
  private logCursors() {
    const state = gameStore.getState();
    const gridIdx = this.cursorRow * GRID_COLS + this.cursorCol;
    const gridItem = state.inventory[gridIdx]?.itemId ?? 'empty';
    if (this.selectMode) {
      const slotItem = state.equippedSlots[this.slotCursor] ?? 'empty';
      const pending = this.pendingItemId ?? 'unequip';
      console.log(`[DEBUG] inventory cursor: tab:${this.tab} select-mode pending:${pending} slot:${this.slotCursor} item:${slotItem}`);
      return;
    }
    console.log(`[DEBUG] inventory cursor: tab:${this.tab} highlighted:${gridItem} grid:${gridIdx}/${state.inventory.length - 1}`);
  }

  /**
   * Clears slot references to items no longer in the inventory, so a used-up stack
   * doesn't leave a phantom equipped weapon behind.
   */
  private cleanEquippedSlots() {
    const state = gameStore.getState();
    const slots = [...state.equippedSlots];
    let changed = false;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] && !state.inventory.some((s) => s.itemId === slots[i])) {
        slots[i] = null;
        changed = true;
      }
    }
    if (changed) {
      gameStore.setState({ equippedSlots: slots });
    }
    if (state.equippedArmor && !state.inventory.some((s) => s.itemId === state.equippedArmor)) {
      gameStore.getState().unequipArmor();
    }
    if (state.equippedShoes && !state.inventory.some((s) => s.itemId === state.equippedShoes)) {
      gameStore.getState().unequipShoes();
    }
    /*
     * A dropped backpack is gone whether or not capacity allows it, so this clears the
     * slot directly rather than going through the guarded unequipBackpack action.
     */
    if (state.equippedBackpack && !state.inventory.some((s) => s.itemId === state.equippedBackpack)) {
      gameStore.setState({ equippedBackpack: null });
    }
  }

  /** Rebuilds the overlay for whichever tab is active. */
  private render() {
    this.syncGlobalKeyHint();
    switch (this.tab) {
      case InventoryTab.PLAYER: this.renderPlayerTab(); return;
      case InventoryTab.MAP: this.renderMapTab(); return;
      case InventoryTab.INVENTORY: this.renderInventoryTab(); return;
    }
  }

  /**
   * Map tab: the map panel spanning the frame's full width, with the panel's own key hints
   * hung beneath it. The panel is a single row rather than the two-column-plus-slot-bar
   * layout of the other tabs, and is sized to match their combined footprint so the frame
   * doesn't resize as the player scrolls onto it.
   *
   * `paint()` has to follow the innerHTML write, not precede it — the canvas it blits into
   * only exists once the markup is live.
   */
  private renderMapTab() {
    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-map-tab">
          ${this.mapPanel.renderHtml()}
          ${this.hintList([...this.mapPanel.hintLines(), ...this.globalHintLines()], true)}
        </div>
      </div>
    `;
    this.mapPanel.paint(this.overlay);
  }

  /**
   * The tab strip, highlighting the active tab. Widths follow the tab count.
   *
   * The Q/E keycaps hang off the two ends, overlapping the outermost tabs in the direction
   * each key travels — they are the strip's only affordance, since Q/E do nothing else in
   * this menu and the tabs aren't clickable. Unlike a menu entry's cap these are always
   * visible: the keys are live on every tab, not just a selected one.
   */
  private renderTabBar(): string {
    const tabs = TABS.map(({ tab, label }) => {
      const cls = 'inv-tab ui-corner-marks' + (tab === this.tab ? ' active' : '');
      return `<div class="${cls}" style="width:${(100 / TABS.length).toFixed(4)}%">${label}</div>`;
    }).join('');
    const scrollLeft = keycapHtml(Action.SLOT_LEFT, { placement: KeycapPlacement.EDGE_LEFT, small: true });
    const scrollRight = keycapHtml(Action.SLOT_RIGHT, { placement: KeycapPlacement.EDGE_RIGHT, small: true });
    return `<div class="inv-tab-bar">${tabs}${scrollLeft}${scrollRight}</div>`;
  }

  /**
   * Player tab: full-body portrait reflecting the worn armor on the left, stat and health
   * bars on the right, and the gear slot bar beneath.
   */
  private renderPlayerTab() {
    const state = gameStore.getState();
    const { equippedArmor } = state;

    const portrait = portraitForArmor(equippedArmor);
    const speed = state.getPlayerSpeed();
    const strength = state.getEquippedDamage();
    const healthPct = Math.max(0, Math.min(100, (state.health / state.maxHealth) * 100));

    /**
     * One stat row. `multiplier` is only labelled when it actually changes the stat, so
     * a neutral 1 renders no badge rather than a noise-adding "\u00d71.0". The badge is
     * absolutely positioned above the track's right edge so it overlays the row without
     * shifting the label, the bar, or the row's height. A multiplier above 1 also outlines
     * the filled part of the bar, so a boosted stat is readable from the bar alone.
     */
    const bar = (label: string, value: number, pct: number, color: string, multiplier?: number) => {
      const isModified = multiplier !== undefined && multiplier !== NEUTRAL_MULTIPLIER;
      const badge = isModified ? `<div class="stat-multiplier">${formatMultiplier(multiplier!)}</div>` : '';
      const fillCls = isModified && multiplier! > NEUTRAL_MULTIPLIER ? 'stat-fill boosted' : 'stat-fill';
      return `
      <div class="stat-row">
        <div class="stat-label">${label}</div>
        <div class="stat-track">${badge}<div class="${fillCls}" style="width:${Math.max(0, Math.min(100, pct))}%;background:${color}"></div></div>
        <div class="stat-value">${Math.round(value)}</div>
      </div>`;
    };

    /*
     * Active power-ups, below the stat bars: a `BOOSTS` heading on its own line and then a
     * vertical table (`29s (icon) Stamina Boost`) beneath it, rather than the stat card's bare
     * icon strip. Same records, same cells, same renderer; the card has no room for names and
     * this screen was opened to read them.
     *
     * A static snapshot, and that is correct rather than a shortcut — opening the inventory
     * freezes the game loop, which is what ticks the buff timers, so nothing is counting down
     * while this panel is on screen and there is nothing to animate. The rings show exactly the
     * time that will still be there on closing.
     *
     * The row collapses entirely when nothing is active (unlike the stat card, which reserves its
     * space because its frame art has a fixed hole for it).
     */
    const buffs = playerBuffs.active;
    const buffsHtml = buffs.length > 0
      ? `<div class="inv-buffs"><div class="stat-label">Buffs</div>${buffTableHtml(buffs)}</div>`
      : '';

    /*
     * Afflictions get a plain strip of tiny icons rather than the buffs' named table: they last a
     * second or two, so by the time the player has read a name it is over — the icon answers the
     * only question worth asking ("what is hurting me?"). No flashing here; the loop is frozen while
     * this panel is up, and a blinking icon on a still screen reads as a fault.
     */
    const debuffs = playerDebuffs.active;
    const debuffsHtml = debuffs.length > 0
      ? `<div class="inv-debuffs"><div class="stat-label">Status</div>${debuffRowHtml(debuffs)}</div>`
      : '';

    /*
     * The armor, shoe, and backpack slots sit side by side in the bottom row, mirroring the
     * weapon slot bar on the inventory tab — they are a slot bar, not a stat, so they live
     * outside the stats panel. The shoe slot reuses the armor silhouette for now.
     */
    let gearHtml = '<div class="inv-slots-panel">';
    EQUIPMENT_SLOTS.forEach((gearSlot, i) => {
      const equipped = equippedInSlot(state, gearSlot);
      const cls = `inv-slot-entry gear-slot${this.equipCursor === i ? ' active' : ''}`;
      const silhouette = gearSlot === EquipType.BACKPACK ? 'backpack-silhouette' : 'armor-silhouette';
      const inner = equipped
        ? `<div class="item-icon small">${spriteIconHtml(ITEM_REGISTRY[equipped]?.sprite || '')}</div>`
        : `<div class="${silhouette}"></div>`;
      gearHtml += `<div class="${cls}">${inner}</div>`;
    });
    gearHtml += '</div>';

    // Unequip is only offered when the highlighted gear slot actually holds something.
    const highlightedGear = equippedInSlot(state, EQUIPMENT_SLOTS[this.equipCursor]);
    const gearHints = this.hintList([
      ...(highlightedGear ? [`[${getKeyForAction(Action.ATTACK)}] Unequip`] : []),
      ...this.globalHintLines(),
    ]);

    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-main">
          <div class="inv-portrait-panel"><img class="inv-portrait" src="${portrait}" alt="player" /></div>
          <div class="inv-right-col">
            <div class="inv-right">
              <div class="inv-stats">
                <div class="detail-name">Rambo</div>
                ${bar('HP', state.health, healthPct, UI_THEME.health, state.getArmorMultiplier(StatMultiplier.HEALTH))}
                ${bar('Attack', strength, (strength / STAT_BAR_MAX.strength) * 100, UI_THEME.damage, state.getArmorMultiplier(StatMultiplier.ATTACK))}
                ${bar('Speed', speed, (speed / STAT_BAR_MAX.speed) * 100, UI_THEME.textAccent, state.getArmorMultiplier(StatMultiplier.SPEED))}
                ${buffsHtml}
                ${debuffsHtml}
              </div>
            </div>
            ${gearHints}
          </div>
        </div>
        <div class="inv-bottom">
          ${gearHtml}
        </div>
      </div>
    `;
  }

  /** Inventory tab: item grid, detail panel for the highlighted item, weapon slot bar. */
  private renderInventoryTab() {
    const state = gameStore.getState();
    const { inventory, equippedSlots } = state;
    const totalRows = this.getTotalRows();

    const capacity = state.getInventoryCapacity();
    /*
     * Shrinking capacity (unequipping a backpack) can leave the viewport scrolled past
     * the last real row, which would render nothing but void cells. Pull it back in.
     */
    this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, totalRows - VISIBLE_ROWS));

    // Select mode freezes the grid, so it's greyed out to show the cursor has moved on.
    const gridPanelCls = 'inv-grid-panel' + (this.selectMode ? ' disabled' : '');
    let gridHtml = `<div class="${gridPanelCls}"><div class="inv-grid">`;
    for (let visRow = 0; visRow < VISIBLE_ROWS; visRow++) {
      const row = visRow + this.scrollOffset;
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = row * GRID_COLS + col;
        // Cells past the current capacity aren't real slots — keep an empty div for grid
        // layout, but without the slot-box background so they read as unavailable.
        if (idx >= capacity) {
          gridHtml += '<div class="inv-cell inv-cell-void"></div>';
          continue;
        }
        const slot = inventory[idx];
        const isCursor = row === this.cursorRow && col === this.cursorCol;
        const cls = 'inv-cell' + (isCursor ? ' cursor' : '');

        if (slot) {
          const def = ITEM_REGISTRY[slot.itemId];
          const qtyBadge = def && def.stackable && slot.quantity > 1
            ? `<span class="qty-badge">${slot.quantity}</span>` : '';
          const icon = `<div class="item-icon">${spriteIconHtml(def?.sprite || '')}</div>`;
          const rarity = def?.metadata?._rarity;
          const outline = rarity && rarity !== Rarity.COMMON
            ? spriteIconHtml(`outline-${rarity}`, 'rarity-outline') : '';
          const isArmorEquipped =
            slot.itemId === state.equippedArmor ||
            slot.itemId === state.equippedShoes ||
            slot.itemId === state.equippedBackpack;
          const equippedBadge = isArmorEquipped ? '<div class="equipped-overlay"></div>' : '';
          const cursorOverlay = isCursor ? '<div class="cell-cursor-overlay"></div>' : '';
          gridHtml += `<div class="${cls}">${icon}${outline}${qtyBadge}${equippedBadge}${cursorOverlay}</div>`;
        } else {
          const cursorOverlay = isCursor ? '<div class="cell-cursor-overlay"></div>' : '';
          gridHtml += `<div class="${cls}">${cursorOverlay}</div>`;
        }
      }
    }
    gridHtml += '</div></div>';

    /*
     * Hung off the grid panel's top-left corner and out of flow, so the panel sits flush
     * against the slot bar below it — the same edge-to-edge fit the portrait panel has with
     * the gear slots. Stacked vertically because the column beside the grid is narrow.
     */
    const canScrollUp = this.scrollOffset > 0;
    const canScrollDown = this.scrollOffset + VISIBLE_ROWS < totalRows;
    const scrollIndicator = '<div class="inv-scroll-hint">'
      + `<div>${canScrollUp ? '▲' : ''}</div>`
      + `<div>${canScrollDown ? '▼' : ''}</div>`
      + '</div>';

    const cursorIdx = this.cursorRow * GRID_COLS + this.cursorCol;
    const highlighted = inventory[cursorIdx];
    let detailsHtml = '<div class="inv-details">';
    if (highlighted) {
      const def = ITEM_REGISTRY[highlighted.itemId];
      if (def) {
        const rarityColor = (def.metadata?._rarity && RARITY_TEXT_COLORS[def.metadata._rarity])
          ?? DEFAULT_RARITY_TEXT_COLOR;
        detailsHtml += `<div class="detail-name">${def.name}</div>`;
        if (def.metadata?._rarity) {
          detailsHtml += `<div class="detail-rarity" style="color:${rarityColor}">[${def.metadata._rarity}]</div>`;
        }
        detailsHtml += `<div class="detail-description">${def.description}</div>`;
        // Multipliers get their own readable lines ("Speed \u00d71.5") ahead of the raw
        // metadata dump below, so gear can be compared before it's equipped.
        for (const stat of Object.values(StatMultiplier)) {
          const multiplier = def.metadata?.[stat];
          if (multiplier === undefined || multiplier === NEUTRAL_MULTIPLIER) continue;
          detailsHtml += `<div class="detail-description">${MULTIPLIER_LABELS[stat]} ${formatMultiplier(multiplier)}</div>`;
        }
        if (def.metadata) {
          // Multipliers are excluded here — they're already shown as formatted lines
          // above, and would otherwise repeat as raw `speedMultiplier: 1.5` entries.
          const multiplierKeys = Object.values(StatMultiplier) as string[];
          const visibleEntries = Object.entries(def.metadata)
            .filter(([key]) => !key.startsWith('_') && !multiplierKeys.includes(key));
          if (visibleEntries.length > 0) {
            detailsHtml += '<div class="detail-meta-divider"></div>';
            for (const [key, value] of visibleEntries) {
              detailsHtml += `<div class="detail-stat">${key}: ${value}</div>`;
            }
          }
        }
      }
    }
    detailsHtml += '</div>';

    const hintsHtml = this.renderActionHints(highlighted);

    /*
     * Outside select mode the bar is display-only and just marks the live active slot;
     * in select mode it is the cursor, and `selecting` gives the highlight extra weight
     * so it reads as the thing arrow keys are driving.
     */
    let slotsHtml = `<div class="inv-slots-panel${this.selectMode ? ' selecting' : ''}">`;
    const highlightedSlot = this.selectMode ? this.slotCursor : state.activeSlotIndex;
    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const itemId = equippedSlots[i];
      const isActive = highlightedSlot === i;
      const cls = 'inv-slot-entry' + (isActive ? ' active' : '');
      if (itemId) {
        const def = ITEM_REGISTRY[itemId];
        const icon = `<div class="item-icon small">${spriteIconHtml(def?.sprite || '')}</div>`;
        let qtyBadge = '';
        // Any weapon that feeds on ammo (guns, the grenade launcher) shows its ammo count.
        if (def?.metadata?._weaponType !== undefined && def.metadata._ammoType) {
          const ammoCount = state.getItemCount(def.metadata._ammoType as string);
          qtyBadge = `<span class="qty-badge">${ammoCount}</span>`;
        } else if (def?.stackable) {
          const totalQty = state.getItemCount(itemId);
          qtyBadge = `<span class="qty-badge">${totalQty}</span>`;
        }
        slotsHtml += `<div class="${cls}">${icon}${qtyBadge}<span>${i + 1}</span></div>`;
      } else {
        slotsHtml += `<div class="${cls}"><span>${i + 1}</span></div>`;
      }
    }
    slotsHtml += '</div>';

    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-main">
          <div class="inv-left">
            ${gridHtml}
            ${scrollIndicator}
          </div>
          <div class="inv-right-col">
            <div class="inv-right">
              ${detailsHtml}
            </div>
            ${hintsHtml}
          </div>
        </div>
        <div class="inv-bottom">
          ${slotsHtml}
        </div>
      </div>
    `;
  }

  /**
   * The action hints for the highlighted cell, one line each, rendered under the item
   * detail panel and left-aligned with it. This is the menu's only key-hint surface —
   * there is no hint bar above or below the content.
   *
   * The item-specific lines are gated on the press actually doing something for this item,
   * mirroring the guards in `update()` — a non-consumable shows no Use line, an undroppable
   * item no Drop line. An empty cell offers Unequip instead, since that is what confirm
   * does there. Scroll and Close always apply, so they always render.
   *
   * Select mode replaces the list outright: Drop and Use do nothing there, and Back means
   * cancel rather than close, so advertising them would be a lie.
   */
  private renderActionHints(highlighted: InventorySlot | undefined): string {
    const lines: string[] = [];

    if (this.selectMode) {
      const confirm = this.pendingItemId ? 'Select slot' : 'Unequip';
      return this.hintList([
        `[${getKeyForAction(Action.ATTACK)}] ${confirm}`,
        `[${getKeyForAction(Action.BACK)}] Cancel`,
      ]);
    }

    if (highlighted) {
      const def = ITEM_REGISTRY[highlighted.itemId];
      if (def?.consumable) lines.push(`[${getKeyForAction(Action.CONSUME)}] Use`);
      if (def) lines.push(`[${getKeyForAction(Action.ATTACK)}] Equip`);
      if (def?.droppable) lines.push(`[${getKeyForAction(Action.INVENTORY_OPEN)}] Drop`);
    } else if (gameStore.getState().equippedSlots.some((s) => s)) {
      // Confirm here opens select mode to pick which slot to clear, so only offer it
      // while at least one slot actually holds something.
      lines.push(`[${getKeyForAction(Action.ATTACK)}] Unequip`);
    }

    return this.hintList([...lines, ...this.globalHintLines()]);
  }

  /**
   * The hints that hold on every tab. Tab switching isn't among them: the Q/E keycaps on
   * the tab strip say it in place, right next to the tabs they move between, so a text
   * line would repeat what the strip already shows.
   */
  private globalHintLines(): string[] {
    return []; // TODO - delete this
  }

  /**
   * Wraps hint lines in the out-of-flow hint block; empty in, empty out. `alignRight` hangs
   * the block off the frame's right edge instead of its left — used by the map tab, whose
   * panel spans the whole frame and so has no narrow column to sit under.
   */
  private hintList(lines: string[], alignRight = false): string {
    if (lines.length === 0) return '';
    const cls = 'inv-action-hints' + (alignRight ? ' align-right' : '');
    return `<div class="${cls}">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #inventory-overlay {
        position: fixed;
        inset: 0;
        background: rgba(7, 8, 4, 0.9);
        z-index: ${UILayer.MENU};
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 16px;
        font-family: var(--font-game);
        color: var(--ui-text);
        image-rendering: pixelated;
      }
      .inv-content {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: ${CONTENT_GAP_PX}px;
      }
      /*
       * The map tab's only row. Relative so the shared out-of-flow hint block hangs off its
       * bottom edge, exactly as it does off the detail column on the other tabs.
       */
      .inv-map-tab {
        position: relative;
      }
      .inv-main {
        display: flex;
        align-items: stretch;
      }
      /* Positioning context for the out-of-flow scroll arrows; no gap, so the grid panel's
         bottom edge is the row's bottom edge and the slot bar sits flush under it. */
      .inv-left {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        margin-right: ${COLUMN_GAP_PX}px;
      }
      .inv-right {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        height: ${GRID_PANEL_HEIGHT_PX}px;
        margin-left: ${COLUMN_GAP_PX}px;
        background: var(--ui-panel) ${UI_BG_TILE};${UI_BG_TILE_PROPS}
        border: 2px solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 1px var(--ui-border),
          inset 0 1px 0 var(--ui-border-light);
        padding: 2px;
      }
      .inv-bottom {
        display: flex;
        flex-direction: row;
        align-items: center;
      }
      /*
       * Tab strip across the top of the frame, sharing the panel chrome so it reads as part
       * of the same window. Tab widths come from the tab count, not a hardcoded fraction.
       */
      /* Relative so the Q/E keycaps position against the strip; they are absolute, so
         they stay out of the flex flow and can't disturb the tab widths. */
      .inv-tab-bar {
        position: relative;
        display: flex;
        flex-direction: row;
        align-self: stretch;
        width: 100%;
        border: 2px solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 1px var(--ui-border);
        background: var(--ui-panel-dark);
      }
      /*
       * Relative so the shared corner marks position against the tab. They are tucked
       * *inside* it (a positive --corner-inset) because the tabs sit flush against each
       * other — an outside frame would spill over its neighbours — and shortened to suit a
       * control this small.
       */
      .inv-tab {
        position: relative;
        --corner-inset: 2px;
        --corner-arm: 6px;
        box-sizing: border-box;
        padding: 5px 0;
        text-align: center;
        font-size: 11px;
        letter-spacing: 1px;
        text-transform: uppercase;
        color: var(--ui-text-muted);
        background: var(--ui-panel-dark);
        user-select: none;
      }
      /* The active tab lifts out of the strip like a browser tab: lit fill and accent text. */
      .inv-tab.active {
        color: var(--ui-text-accent-light);
        background: var(--ui-panel);
        box-shadow: inset 0 2px 0 var(--ui-border-light);
      }
      /* The tab strip is the menu's cursor, so the active tab carries the same corner
         marks a selected button does. */
      .inv-tab.active::before {
        opacity: 1;
      }
      /* The grid recess — deliberately darker than any panel, so the matrix of cells inside
         it reads as physically sunk into the console rather than laid on top of it. */
      .inv-grid-panel {
        background: ${UI_THEME.inventoryRecess};
        border: 2px solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 1px var(--ui-inner-line);
        padding: 3px;
      }
      .inv-grid {
        display: grid;
        grid-template-columns: repeat(${GRID_COLS}, ${CELL_SIZE_PX}px);
        grid-template-rows: repeat(${VISIBLE_ROWS}, ${CELL_SIZE_PX}px);
        gap: 2px;
      }
      .inv-cell {
        width: ${CELL_SIZE_PX}px;
        height: ${CELL_SIZE_PX}px;
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
        image-rendering: pixelated;
        background-color: ${UI_THEME.inventoryCellEmpty};
        background-image: url(/sprites/ui/inventory-slots.png);
        background-size: 200% 100%;
        background-position: 0% 0%;
        background-repeat: no-repeat;
      }
      /*
       * Fill hierarchy behind the slot art: an occupied cell reads a shade lighter than an
       * empty one, hover lighter again, and the cursor cell lightest. That, not an
       * alternating checkerboard, is what makes the matrix legible at a glance — a
       * checkerboard would fight the item icons sitting on top of it.
       *
       * An empty cell is never transparent: the visible empty box is the whole point of a
       * grid that shows the capacity a backpack bought you.
       */
      .inv-cell:has(.item-icon) {
        background-color: ${UI_THEME.inventoryCell};
      }
      .inv-cell:hover {
        background-color: ${UI_THEME.inventoryCellHover};
      }
      .inv-cell.cursor {
        background-color: ${UI_THEME.inventoryCellSelected};
      }
      /* A cell beyond current capacity: no slot box, just the recess showing through. */
      .inv-cell-void {
        background-image: none;
        background-color: transparent;
      }
      .item-icon {
        width: 28px;
        height: 28px;
        image-rendering: pixelated;
      }
      .item-icon.small {
        width: 24px;
        height: 24px;
      }
      .item-icon img {
        width: 100%;
        height: 100%;
        image-rendering: pixelated;
      }
      .inv-cell .rarity-outline {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        image-rendering: pixelated;
        pointer-events: none;
      }
      .cell-cursor-overlay {
        position: absolute;
        inset: 0;
        background-image: url(/sprites/ui/inventory-slots.png);
        background-size: 200% 100%;
        background-position: 100% 0%;
        background-repeat: no-repeat;
        pointer-events: none;
        z-index: 3;
      }
      .inv-cell .qty-badge {
        position: absolute;
        bottom: 1px;
        right: 2px;
        font-size: 9px;
        color: var(--ui-text);
        text-shadow: 1px 1px 0 var(--ui-bg-black);
        z-index: 4;
      }
      .equipped-overlay {
        position: absolute;
        inset: 0;
        background: rgba(219, 218, 189, 0.16);
        pointer-events: none;
        z-index: 1;
      }
      /* Select mode: the grid is frozen, so it dims and desaturates out of the way.
         The cursor cell stays full color so the pending item remains readable. */
      .inv-grid-panel.disabled .inv-cell:not(.cursor) {
        opacity: 0.35;
        filter: grayscale(1);
      }
      .inv-scroll-hint {
        position: absolute;
        right: 100%;
        top: 0;
        margin-right: 6px;
        display: flex;
        flex-direction: column;
        align-items: center;
        line-height: 1;
        font-size: 10px;
        color: var(--ui-text-dim);
        pointer-events: none;
        user-select: none;
      }
      .inv-details {
        padding: 6px ${DETAIL_PANEL_PADDING_PX}px;
        min-height: 50px;
        width: ${DETAIL_PANEL_WIDTH_PX}px;
        word-wrap: break-word;
        align-self: flex-start;
      }
      .detail-name {
        font-size: 14px;
        color: var(--ui-text);
        text-transform: uppercase;
        margin-bottom: 2px;
      }
      .detail-rarity {
        font-size: 11px;
        margin-bottom: 4px;
      }
      .detail-description {
        font-size: 11px;
        color: var(--ui-text-primary);
        margin-bottom: 4px;
        line-height: 1.3;
      }
      /* Stacks the item detail panel and the bare action-hint list beneath it. */
      /*
       * Positioning context for the action hints. Only the detail panel contributes height
       * here — see .inv-action-hints.
       */
      .inv-right-col {
        position: relative;
        /* flex-start, not the row's default stretch, so top:100% is the panel's own bottom. */
        align-self: flex-start;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
      }
      /*
       * Action hints, one per line, sitting outside the detail panel with no background or
       * border of its own.
       *
       * Taken out of flow and hung off the bottom of the column, so a list that grows by a
       * line can't change .inv-main's height and shove the slot bar below it down. The hint
       * count varies per item, and the slot bar has to stay put.
       */
      .inv-action-hints {
        position: absolute;
        top: 100%;
        left: 0;
        padding: 6px 0 0 ${DETAIL_PANEL_PADDING_PX}px;
        font-size: 10px;
        line-height: 1.6;
        color: var(--ui-text-muted);
        letter-spacing: 1px;
        pointer-events: none;
      }
      .inv-action-hints.align-right {
        left: auto;
        right: 0;
        padding: 6px ${DETAIL_PANEL_PADDING_PX}px 0 0;
        text-align: right;
      }
      .detail-meta-divider {
        border-top: 1px solid var(--ui-inner-line);
        margin: 4px 0;
      }
      .detail-stat {
        font-size: 10px;
        color: var(--ui-text-muted);
      }
      .inv-slots-panel {
        display: flex;
        flex-direction: row;
        gap: 4px;
      }
      .inv-portrait-panel {
        box-sizing: border-box;
        width: ${GRID_PANEL_WIDTH_PX}px;
        height: ${GRID_PANEL_HEIGHT_PX}px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${UI_THEME.inventoryRecess};
        border: 2px solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 1px var(--ui-inner-line);
        margin-right: ${COLUMN_GAP_PX}px;
      }
      /*
       * Capped a little short of the panel so the figure sits inside its frame with some
       * breathing room, rather than filling it edge to edge. The panel keeps its full height
       * so it stays flush with the stats panel beside it.
       */
      .inv-portrait {
        max-width: 100%;
        max-height: ${PORTRAIT_HEIGHT_PCT}%;
        image-rendering: pixelated;
      }
      .inv-stats {
        padding: 6px ${DETAIL_PANEL_PADDING_PX}px;
        width: ${DETAIL_PANEL_WIDTH_PX}px;
        min-height: 50px;
      }
      .stat-row {
        display: flex;
        align-items: center;
        gap: 4px;
        /* Leaves room for the multiplier badge, which overlays the gap above the bar. */
        margin-top: 9px;
      }
      .stat-label {
        font-size: 10px;
        color: var(--ui-text-accent);
        text-transform: uppercase;
        width: 26px;
      }
      /*
       * The active-power-up row, laid out like a stat row (same label column, same top margin) so
       * it reads as the last line of the stats block rather than as a separate panel. The cells
       * are the shared .ui-buff component; only their size is set here.
       */
      /*
       * A block, not a row: the BOOSTS heading takes a full line of its own and the table starts
       * underneath it, both flush to the panel's left edge. The stat rows above put their label in
       * a fixed 26px column, which is right when a bar has to line up beside it and wrong here —
       * a table of three columns squeezed into the remaining width would wrap.
       */
      .inv-buffs {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        margin-top: 9px;
        --buff-size: 18px;
      }
      /* Deliberately tinier than the buffs: an affliction is a passing state, not a stat. */
      .inv-debuffs {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        margin-top: 9px;
        --buff-size: 14px;
      }
      /* Full-width heading: overrides the stat rows' 26px label column. */
      .inv-buffs .stat-label,
      .inv-debuffs .stat-label {
        width: 100%;
      }
      /*
       * Sits just above the track, right edges flush. Taken out of flow entirely so it
       * can't shift the label, the bar, or the row height — it overlays whatever is above
       * it. Outlined to stay legible against both the panel and the portrait.
       */
      .stat-multiplier {
        position: absolute;
        right: 0;
        bottom: 100%;
        /* A touch smaller than the row labels so it clears the row above it. */
        font-size: 7px;
        line-height: 1;
        color: var(--ui-text);
        text-shadow: -1px 0 black, 0 1px black, 1px 0 black, 0 -1px black;
        white-space: nowrap;
        pointer-events: none;
      }
      /* Recessed track, matching .ui-meter — the fill color is the semantic part. */
      .stat-track {
        position: relative;
        flex: 1;
        height: 9px;
        background: var(--ui-bg-deep);
        border: 1px solid var(--ui-bg-black);
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.7);
      }
      .stat-fill {
        height: 100%;
      }
      /*
       * Boosted stats get a light rim on the filled portion only. An inset shadow keeps it
       * within the fill's own width so it traces the value, not the whole track.
       */
      .stat-fill.boosted {
        box-shadow: inset 0 0 0 1px rgba(235, 236, 215, 0.85);
      }
      .stat-value {
        font-size: 10px;
        color: var(--ui-text-primary);
        width: 24px;
        text-align: right;
      }
      .inv-slot-entry {
        width: ${CELL_SIZE_PX}px;
        height: ${CELL_SIZE_PX}px;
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
      .inv-slot-entry.active {
        background-position: 100% 0%;
      }
      .inv-slot-entry.gear-slot.active {
        background-position: 100% 0%;
      }
      /*
       * Select mode: the bar has the cursor, so the highlighted slot gets the same rim the
       * grid cursor uses — the display-only highlight alone doesn't read as "you are here".
       */
      .inv-slots-panel.selecting .inv-slot-entry.active::after {
        content: '';
        position: absolute;
        inset: 2px;
        border: 1px solid var(--ui-border-highlight);
        pointer-events: none;
        z-index: 2;
      }
      /* Empty-slot hints: a shield for armor, a rucksack for the backpack. */
      .armor-silhouette,
      .backpack-silhouette {
        width: 20px;
        height: 22px;
        opacity: 0.35;
        background-color: ${UI_THEME.textDim};
        -webkit-mask-size: contain;
        mask-size: contain;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
        -webkit-mask-position: center;
        mask-position: center;
      }
      .armor-silhouette {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 0L3 3v6c0 5 3 9 7 11 4-2 7-6 7-11V3L10 0z'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 0L3 3v6c0 5 3 9 7 11 4-2 7-6 7-11V3L10 0z'/%3E%3C/svg%3E");
      }
      .backpack-silhouette {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M7 0h6a3 3 0 013 3v1h1a3 3 0 013 3v12a3 3 0 01-3 3H3a3 3 0 01-3-3V7a3 3 0 013-3h1V3a3 3 0 013-3zm0 4h6V3H7v1zm-1 6h8v3H6v-3z'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M7 0h6a3 3 0 013 3v1h1a3 3 0 013 3v12a3 3 0 01-3 3H3a3 3 0 01-3-3V7a3 3 0 013-3h1V3a3 3 0 013-3zm0 4h6V3H7v1zm-1 6h8v3H6v-3z'/%3E%3C/svg%3E");
      }
      .inv-slot-entry img {
        width: 28px;
        height: 28px;
        image-rendering: pixelated;
      }
      .inv-slot-entry .qty-badge {
        position: absolute;
        top: auto;
        left: auto;
        bottom: 1px;
        right: 2px;
        font-size: 9px;
        font-family: var(--font-game);
        color: var(--ui-text);
        text-shadow: 1px 1px 0 var(--ui-bg-black);
      }
      .inv-slot-entry span {
        position: absolute;
        top: 1px;
        left: 2px;
        font-size: 8px;
        color: var(--ui-text-dim);
      }
    `;
    document.head.appendChild(style);
  }
}
