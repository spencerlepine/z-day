/**
 * InventoryMenu — full-screen overlay with a scrollable inventory grid (`GRID_COLS` wide).
 *
 * Visually shows 4 rows at a time. Cursor-driven scroll — no scrollbar.
 * When cursor moves below visible area, viewport shifts down (and vice versa).
 *
 * Two cursors are live at once and move independently:
 *  - the grid cursor (arrow keys) picks WHICH item to act on
 *  - the slot-bar cursor (slot-scroll keys) picks WHERE an equip lands
 *
 * The menu has two pages, swapped in place with no transition:
 *  - INVENTORY: the item grid, item detail panel, and the weapon slot bar
 *  - STATS: the player portrait (reflecting worn armor), stat/health bars, and the
 *    equipment slot bar — the armor and backpack slots side by side
 *
 * Scrolling the slot cursor left off weapon slot 0 swaps to the STATS page; on the stats page
 * the slot cursor moves between the armor and backpack slots and scrolling off either end
 * returns to INVENTORY.
 *
 * Equipping routes by the item's `_equipType`: armor goes to the armor slot, backpacks to the
 * backpack slot, everything else to the active weapon slot. Confirming on an empty grid cell
 * unequips the highlighted slot instead.
 *
 * The grid's row count follows the live inventory capacity, which is set by whichever backpack
 * is worn (`BASE_INVENTORY_SLOTS` bare-handed).
 */
import { Action, getKeyForAction, Input } from '../components/Input';
import { debugRuntime } from '../constants';
import { EquipType, ITEM_REGISTRY, ItemId, NEUTRAL_MULTIPLIER, Rarity, StatMultiplier, WeaponType } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore, InventorySlot, lastPickedUpItemId, WEAPON_SLOT_COUNT } from '../state/gameStore';
import { SoundSystem } from '../systems/SoundSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';
import { showHealPopup, showWarningPopup } from './HudSlotBar';
import { injectSharedUIStyles, UI_THEME } from './ui-styles';

/** Grid width in cells. Arrow-right wraps within a row, so reaching lower rows needs down. */
const GRID_COLS = 5;

/** Rows visible at once; the grid scrolls by cursor position rather than a scrollbar. */
const VISIBLE_ROWS = 4;

/** Slot-bar cursor positions on the inventory page — weapon slots only; armor lives on the stats page. */
const TOTAL_SLOT_POSITIONS = WEAPON_SLOT_COUNT;

/** The two interchangeable pages of the menu, swapped by scrolling the slot cursor off either end. */
enum InventoryPage {
  INVENTORY = 'inventory',
  STATS = 'stats',
}

/** The gear slots on the stats page, in cursor order left to right. */
const EQUIPMENT_SLOTS = [EquipType.ARMOR, EquipType.BACKPACK] as const;

/** Sound played when the page swaps between the inventory and stats views. */
const PAGE_SCROLL_SOUND = '/sfx/manually-added/ui/page-scroll.wav';

/** Full-body portraits keyed by equipped armor; `null` key is the unarmored default. */
const PORTRAIT_SPRITES: Record<string, string> = {
  [ItemId.BODY_ARMOR]: '/sprites/ui/player-portrait/body-armor.png',
  [ItemId.CHEM_SUIT]: '/sprites/ui/player-portrait/chem-suit.png',
  [ItemId.GHILLIE_SUIT]: '/sprites/ui/player-portrait/ghille-suit.png',
};

const DEFAULT_PORTRAIT_SPRITE = '/sprites/ui/player-portrait/default.png';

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
 * Width of the page-swap arrow column. `.inv-bottom` pads by the same amount so the
 * slot bar stays aligned with the grid, which sits after the arrow in `.inv-main`.
 */
const PAGE_ARROW_WIDTH_PX = 24;

/** How much of the portrait panel's height the figure fills. */
const PORTRAIT_HEIGHT_PCT = 88;

/** Rarity tier colors for the item detail panel. */
const RARITY_TEXT_COLORS: Record<string, string> = {
  [Rarity.EPIC]: '#a855f7',
  [Rarity.LEGENDARY]: '#ffd700',
  [Rarity.RARE]: '#4488ff',
};

const DEFAULT_RARITY_TEXT_COLOR = '#aaa';

/** Sound used when a consumable declares none of its own. */
const DEFAULT_CONSUME_SOUND = '/sfx/manually-added/items/bottle-drink.wav';

/**
 * Which gear slot an item equips into, or null for a weapon-slot item. Gear is marked
 * by `_equipType`; boots have no slot of their own yet and fall in with armor.
 */
function getEquipSlot(itemId: string): typeof EQUIPMENT_SLOTS[number] | null {
  const equipType = ITEM_REGISTRY[itemId]?.metadata?._equipType;
  if (!equipType) return null;
  return equipType === EquipType.BACKPACK ? EquipType.BACKPACK : EquipType.ARMOR;
}

export class InventoryMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private soundSystem: SoundSystem;
  private cursorCol = 0;
  private cursorRow = 0;
  private scrollOffset = 0;
  private slotCursor = 0;
  /** Index into EQUIPMENT_SLOTS — which gear slot is highlighted on the stats page. */
  private equipCursor = 0;
  private page = InventoryPage.INVENTORY;
  /**
   * Puts items on the ground. Takes a list rather than one item because unequipping a
   * backpack can evict several at once, and the order matters — see `dropSlots`.
   */
  private onDrop: ((drops: InventorySlot[]) => void) | null = null;
  private isOpen = false;

  // TODO-HUMAN-ADD-SFX: replace with real equip/unequip sounds
  private static EQUIP_SOUND = '/sfx/manually-added/items/equip-weapon.wav';
  private static UNEQUIP_SOUND = '/sfx/manually-added/items/unequip-weapon.wav';
  private static EQUIP_ARMOR_SOUND = '/sfx/manually-added/items/equip-armor.wav';
  private static UNEQUIP_ARMOR_SOUND = '/sfx/manually-added/items/unequip-armor.wav';

  constructor(input: Input, soundSystem: SoundSystem) {
    injectSharedUIStyles();
    this.input = input;
    this.soundSystem = soundSystem;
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

  /** Opens the menu with the slot cursor synced to the live active slot. */
  open() {
    this.isOpen = true;
    this.overlay.style.display = 'flex';
    this.page = InventoryPage.INVENTORY;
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
    this.overlay.style.display = 'none';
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
    if (EQUIPMENT_SLOTS[this.equipCursor] === EquipType.BACKPACK) {
      if (!state.equippedBackpack) return;
      const evicted = state.unequipBackpack();
      if (!evicted) return;
      if (evicted.length > 0) {
        this.dropSlots(evicted);
        showWarningPopup(`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`);
      }
      this.cleanEquippedSlots();
      debugRuntime.log(`[DEBUG] inventory unequip backpack (evicted:${evicted.length})`);
    } else {
      if (!state.equippedArmor) return;
      state.unequipArmor();
      debugRuntime.log('[DEBUG] inventory unequip armor');
    }
    this.soundSystem.play(InventoryMenu.UNEQUIP_ARMOR_SOUND);
  }

  /**
   * Drives both cursors, then handles equip/unequip, drop, and consume for the
   * highlighted item. Called once per frame while the menu is open.
   */
  update() {
    if (!this.isOpen) return;

    const prevCol = this.cursorCol;
    const prevRow = this.cursorRow;
    const prevSlotCursor = this.slotCursor;

    /*
     * The stats page walks the gear slots with the slot-scroll keys; scrolling past
     * either end leaves for the grid. Confirming unequips whatever is in the
     * highlighted slot — these slots are only reachable from here.
     */
    if (this.page === InventoryPage.STATS) {
      if (this.input.justPressed(Action.SLOT_LEFT)) {
        if (this.equipCursor === 0) {
          this.setPage(InventoryPage.INVENTORY);
          this.render();
          return;
        }
        this.equipCursor--;
      }
      if (this.input.justPressed(Action.SLOT_RIGHT)) {
        if (this.equipCursor === EQUIPMENT_SLOTS.length - 1) {
          this.setPage(InventoryPage.INVENTORY);
          this.render();
          return;
        }
        this.equipCursor++;
      }
      if (this.input.justPressed(Action.ATTACK)) {
        this.unequipHighlightedGear();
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

    // Scrolling left off the first weapon slot leaves the grid entirely for the stats page.
    if (this.input.justPressed(Action.SLOT_LEFT)) {
      if (this.slotCursor === 0) {
        this.setPage(InventoryPage.STATS);
        this.render();
        return;
      }
      this.slotCursor--;
      gameStore.setState({ activeSlotIndex: this.slotCursor });
    }
    if (this.input.justPressed(Action.SLOT_RIGHT)) {
      if (this.slotCursor === TOTAL_SLOT_POSITIONS - 1) {
        this.setPage(InventoryPage.STATS);
        this.render();
        return;
      }
      this.slotCursor++;
      gameStore.setState({ activeSlotIndex: this.slotCursor });
    }

    const slotIndex = this.cursorRow * GRID_COLS + this.cursorCol;
    const state = gameStore.getState();
    const slot = state.inventory[slotIndex];

    if (debugRuntime.overlayEnabled && (this.cursorCol !== prevCol || this.cursorRow !== prevRow || this.slotCursor !== prevSlotCursor)) {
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
            } else {
              state.equipArmor(slot.itemId);
              debugRuntime.log(`[DEBUG] inventory equip armor: ${slot.itemId}`);
            }
            this.soundSystem.play(InventoryMenu.EQUIP_ARMOR_SOUND);
            // Jump to the stats page so the new gear shows on the portrait right away.
            this.equipCursor = EQUIPMENT_SLOTS.indexOf(equipSlot);
            this.setPage(InventoryPage.STATS, false);
            this.render();
            return;
          } else {
            state.equipToSlot(slot.itemId);
            this.soundSystem.play(InventoryMenu.EQUIP_SOUND);
            if (debugRuntime.overlayEnabled) {
              const after = gameStore.getState();
              console.log(`[DEBUG] inventory equip: ${slot.itemId} → slot:${after.activeSlotIndex} (slots:[${after.equippedSlots.map((s) => s ?? '-').join(',')}])`);
            }
          }
        }
      } else {
        state.unequipSlot(this.slotCursor);
        this.soundSystem.play(InventoryMenu.UNEQUIP_SOUND);
        debugRuntime.log(`[DEBUG] inventory unequip slot:${this.slotCursor}`);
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

      if (this.input.justPressed(Action.CONSUME) && def?.consumable) {
        const consumed = state.consumeItem(slot.itemId);
        if (consumed) {
          this.soundSystem.play(def.metadata?._consumeSound ?? DEFAULT_CONSUME_SOUND);
          const healAmount = def.metadata?.healAmount ?? 0;
          if (healAmount > 0 && gameStore.getState().health < state.maxHealth) {
            const before = gameStore.getState().health;
            gameStore.getState().modifyHealth(healAmount);
            const after = gameStore.getState().health;
            showHealPopup(after - before);
          }
          this.cleanEquippedSlots();
        }
      }
    }

    this.render();
  }

  /**
   * Swaps the visible page in place (no transition). `playSound` is off when the swap
   * rides along with another action that already plays its own sound.
   */
  private setPage(page: InventoryPage, playSound = true) {
    if (this.page === page) return;
    this.page = page;
    if (playSound) this.soundSystem.play(PAGE_SCROLL_SOUND);
    debugRuntime.log(`[DEBUG] inventory page: ${page}`);
  }

  /**
   * Play-test debug log for the inventory's two independent cursors: the grid cell
   * (arrow keys) and the slot-bar position (Q/E). Both are always selected, so an
   * agent driving the menu blind needs to see each one after every move.
   *
   * Logs the highlighted item by name only — grid geometry is an implementation
   * detail, so an agent should navigate by watching the name change, not by
   * counting cells to a hard-coded coordinate.
   */
  private logCursors() {
    const state = gameStore.getState();
    const gridIdx = this.cursorRow * GRID_COLS + this.cursorCol;
    const gridItem = state.inventory[gridIdx]?.itemId ?? 'empty';
    const slotItem = state.equippedSlots[this.slotCursor] ?? 'empty';
    const slotLabel = `slot:${this.slotCursor}`;
    console.log(`[DEBUG] inventory cursor: highlighted:${gridItem} grid:${gridIdx}/${state.inventory.length - 1} | ${slotLabel} item:${slotItem}`);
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
    /*
     * A dropped backpack is gone whether or not capacity allows it, so this clears the
     * slot directly rather than going through the guarded unequipBackpack action.
     */
    if (state.equippedBackpack && !state.inventory.some((s) => s.itemId === state.equippedBackpack)) {
      gameStore.setState({ equippedBackpack: null });
    }
  }

  /** Rebuilds the overlay for whichever page is active. */
  private render() {
    if (this.page === InventoryPage.STATS) {
      this.renderStatsPage();
      return;
    }
    this.renderInventoryPage();
  }

  /**
   * Stats page: full-body portrait reflecting the worn armor on the left, stat and health
   * bars on the right, and the lone armor slot in the stats panel's bottom-left corner.
   */
  private renderStatsPage() {
    const state = gameStore.getState();
    const { equippedArmor } = state;

    const portrait = (equippedArmor && PORTRAIT_SPRITES[equippedArmor]) ?? DEFAULT_PORTRAIT_SPRITE;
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
     * The armor and backpack slots sit side by side in the bottom row, mirroring the weapon
     * slot bar on the inventory page — they are a slot bar, not a stat, so they live outside
     * the stats panel.
     */
    let gearHtml = '<div class="inv-slots-panel">';
    EQUIPMENT_SLOTS.forEach((gearSlot, i) => {
      const isBackpack = gearSlot === EquipType.BACKPACK;
      const equipped = isBackpack ? state.equippedBackpack : equippedArmor;
      const cls = `inv-slot-entry gear-slot${this.equipCursor === i ? ' active' : ''}`;
      const silhouette = isBackpack ? 'backpack-silhouette' : 'armor-silhouette';
      const inner = equipped
        ? `<div class="item-icon small">${spriteIconHtml(ITEM_REGISTRY[equipped]?.sprite || '')}</div>`
        : `<div class="${silhouette}"></div>`;
      gearHtml += `<div class="${cls}">${inner}</div>`;
    });
    gearHtml += '</div>';

    // Unequip is only offered when the highlighted gear slot actually holds something.
    const highlightedGear = EQUIPMENT_SLOTS[this.equipCursor] === EquipType.BACKPACK
      ? state.equippedBackpack
      : equippedArmor;
    const gearHints = this.hintList([
      ...(highlightedGear ? [`[${getKeyForAction(Action.ATTACK)}] Unequip`] : []),
      ...this.globalHintLines(),
    ]);

    this.overlay.innerHTML = `
      <div class="inv-content">
        <div class="inv-main">
          <div class="inv-portrait-panel"><img class="inv-portrait" src="${portrait}" alt="player" /></div>
          <div class="inv-right-col">
            <div class="inv-right">
              <div class="inv-stats">
                <div class="detail-name">Rambo</div>
                ${bar('HP', state.health, healthPct, '#c0392b', state.getArmorMultiplier(StatMultiplier.HEALTH))}
                ${bar('Attack', strength, (strength / STAT_BAR_MAX.strength) * 100, '#d68910', state.getArmorMultiplier(StatMultiplier.ATTACK))}
                ${bar('Speed', speed, (speed / STAT_BAR_MAX.speed) * 100, '#2e86c1', state.getArmorMultiplier(StatMultiplier.SPEED))}
              </div>
            </div>
            ${gearHints}
          </div>
          <div class="inv-page-arrow">&gt;</div>
        </div>
        <div class="inv-bottom inv-bottom-stats">
          ${gearHtml}
        </div>
      </div>
    `;
  }

  /** Inventory page: item grid, detail panel for the highlighted item, weapon slot bar. */
  private renderInventoryPage() {
    const state = gameStore.getState();
    const { inventory, equippedSlots } = state;
    const totalRows = this.getTotalRows();

    const capacity = state.getInventoryCapacity();
    /*
     * Shrinking capacity (unequipping a backpack) can leave the viewport scrolled past
     * the last real row, which would render nothing but void cells. Pull it back in.
     */
    this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, totalRows - VISIBLE_ROWS));

    let gridHtml = '<div class="inv-grid-panel"><div class="inv-grid">';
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
          gridHtml += `<div class="${cls}">${icon}${outline}${qtyBadge}</div>`;
        } else {
          gridHtml += `<div class="${cls}"></div>`;
        }
      }
    }
    gridHtml += '</div></div>';

    const canScrollUp = this.scrollOffset > 0;
    const canScrollDown = this.scrollOffset + VISIBLE_ROWS < totalRows;
    let scrollIndicator = '<div class="inv-scroll-hint">';
    scrollIndicator += canScrollUp ? '▲' : ' ';
    scrollIndicator += canScrollDown ? ' ▼' : '';
    scrollIndicator += '</div>';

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

    let slotsHtml = '<div class="inv-slots-panel">';
    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const itemId = equippedSlots[i];
      const isActive = this.slotCursor === i;
      const cls = 'inv-slot-entry' + (isActive ? ' active' : '');
      if (itemId) {
        const def = ITEM_REGISTRY[itemId];
        const icon = `<div class="item-icon small">${spriteIconHtml(def?.sprite || '')}</div>`;
        let qtyBadge = '';
        if (def?.metadata?._weaponType === WeaponType.RANGED && def.metadata._ammoType) {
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
        <div class="inv-main">
          <div class="inv-page-arrow">&lt;</div>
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
   */
  private renderActionHints(highlighted: InventorySlot | undefined): string {
    const lines: string[] = [];

    if (highlighted) {
      const def = ITEM_REGISTRY[highlighted.itemId];
      if (def?.consumable) lines.push(`[${getKeyForAction(Action.CONSUME)}] Use`);
      if (def) lines.push(`[${getKeyForAction(Action.ATTACK)}] Equip`);
      if (def?.droppable) lines.push(`[${getKeyForAction(Action.INVENTORY_OPEN)}] Drop`);
    } else if (gameStore.getState().equippedSlots[this.slotCursor]) {
      lines.push(`[${getKeyForAction(Action.ATTACK)}] Unequip`);
    }

    return this.hintList([...lines, ...this.globalHintLines()]);
  }

  /** The hints that hold on both pages: slot scrolling and closing the menu. */
  private globalHintLines(): string[] {
    const scrollLeft = getKeyForAction(Action.SLOT_LEFT);
    const scrollRight = getKeyForAction(Action.SLOT_RIGHT);
    return [
      `[${scrollLeft}/${scrollRight}] Scroll`,
      `[${getKeyForAction(Action.BACK)}] Close`,
    ];
  }

  /** Wraps hint lines in the out-of-flow hint block; empty in, empty out. */
  private hintList(lines: string[]): string {
    if (lines.length === 0) return '';
    return `<div class="inv-action-hints">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #inventory-overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.85);
        z-index: 200;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 16px;
        font-family: var(--font-game);
        color: #ddd;
        image-rendering: pixelated;
      }
      .inv-content {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }
      .inv-main {
        display: flex;
        align-items: stretch;
      }
      .inv-left {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        margin-right: 8px;
      }
      .inv-right {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        height: ${GRID_PANEL_HEIGHT_PX}px;
        margin-left: 8px;
        background: #181818 url(/sprites/ui/tactical-background-tile.png) repeat;
        background-size: 100px 100px;
        image-rendering: pixelated;
        border: 2px solid #1b1406;
        outline: 3px solid #464030;
        outline-offset: -2px;
        padding: 2px;
      }
      .inv-bottom {
        display: flex;
        flex-direction: row;
        align-items: center;
        /* Offset past the page arrow column in .inv-main so the slots line up with the grid. */
        padding-left: ${PAGE_ARROW_WIDTH_PX}px;
      }
      /*
       * Stats-page variant: no left offset, because the page arrow sits on the right on that
       * page rather than ahead of the content — so the gear slots line up with the portrait
       * panel above them.
       */
      .inv-bottom-stats {
        padding-left: 0;
      }
      .inv-grid-panel {
        background: #1d1806;
        border: 3px solid #1b1406;
        outline: 3px solid #464030;
        outline-offset: -2px;
        padding: 2px;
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
        background-image: url(/sprites/ui/inventory-slots.png);
        background-size: 200% 100%;
        background-position: 0% 0%;
        background-repeat: no-repeat;
      }
      .inv-cell.cursor {
        background-position: 100% 0%;
      }
      /* A cell beyond current capacity: no slot box, just the panel backdrop showing through. */
      .inv-cell-void {
        background-image: none;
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
      .inv-cell.cursor::after {
        content: '';
        position: absolute;
        inset: 2px;
        border: 2px solid rgba(200, 200, 200, 0.5);
        border-radius: 3px;
        pointer-events: none;
        z-index: 2;
      }
      .inv-cell .qty-badge {
        position: absolute;
        bottom: 1px;
        right: 2px;
        font-size: 9px;
        color: #fff;
        text-shadow: 1px 1px 0 #000;
      }
      /*
       * Read-only page-swap indicator: "<" on the inventory page, ">" on the armor page.
       * Bobs vertically like a ground item drop so it reads as interactive.
       */
      .inv-page-arrow {
        align-self: center;
        width: ${PAGE_ARROW_WIDTH_PX}px;
        text-align: center;
        font-size: 22px;
        color: #888;
        text-shadow: 1px 1px 0 #000;
        animation: inv-arrow-bob 2s ease-in-out infinite;
        pointer-events: none;
        user-select: none;
      }
      @keyframes inv-arrow-bob {
        0%, 100% { transform: translateY(-4px); }
        50% { transform: translateY(4px); }
      }
      .inv-scroll-hint {
        font-size: 10px;
        color: #666;
        height: 12px;
      }
      .inv-details {
        padding: 6px 10px;
        min-height: 50px;
        width: 135px;
        word-wrap: break-word;
        align-self: flex-start;
      }
      .detail-name {
        font-size: 13px;
        font-weight: bold;
        margin-bottom: 2px;
      }
      .detail-rarity {
        font-size: 11px;
        margin-bottom: 4px;
      }
      .detail-description {
        font-size: 10px;
        color: #ccc;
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
        padding: 6px 0 0 10px;
        font-size: 10px;
        line-height: 1.6;
        color: ${UI_THEME.textMuted};
        letter-spacing: 1px;
        pointer-events: none;
      }
      .detail-meta-divider {
        border-top: 1px solid #444;
        margin: 4px 0;
      }
      .detail-stat {
        font-size: 10px;
        color: #aaa;
      }
      .inv-slots-panel {
        display: flex;
        flex-direction: row;
        gap: 4px;
      }
      .inv-portrait-panel {
        width: ${Math.round(GRID_COLS * (CELL_SIZE_PX + 2) * 0.8)}px;
        height: ${GRID_PANEL_HEIGHT_PX}px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #1d1806;
        border: 3px solid #1b1406;
        outline: 3px solid #464030;
        outline-offset: -2px;
        margin-right: 8px;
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
        padding: 6px 10px;
        width: 135px;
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
        font-size: 9px;
        color: #888;
        width: 24px;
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
        color: #fff;
        text-shadow: -1px 0 black, 0 1px black, 1px 0 black, 0 -1px black;
        white-space: nowrap;
        pointer-events: none;
      }
      .stat-track {
        position: relative;
        flex: 1;
        height: 8px;
        background: #000;
        border: 1px solid #464030;
      }
      .stat-fill {
        height: 100%;
      }
      /*
       * Boosted stats get a light rim on the filled portion only. An inset shadow keeps it
       * within the fill's own width so it traces the value, not the whole track.
       */
      .stat-fill.boosted {
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.85);
      }
      .stat-value {
        font-size: 9px;
        color: #ccc;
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
      /* Empty-slot hints: a shield for armor, a rucksack for the backpack. */
      .armor-silhouette,
      .backpack-silhouette {
        width: 20px;
        height: 22px;
        opacity: 0.3;
        background-color: #888;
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
        color: #fff;
        text-shadow: 1px 1px 0 #000;
      }
      .inv-slot-entry span {
        position: absolute;
        top: 1px;
        left: 2px;
        font-size: 8px;
        color: #888;
      }
    `;
    document.head.appendChild(style);
  }
}
