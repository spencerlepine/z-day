/**
 * InventoryMenu — full-screen overlay with scrollable 4-column inventory grid.
 *
 * Visually shows 4 rows at a time. Cursor-driven scroll — no scrollbar.
 * When cursor moves below visible area, viewport shifts down (and vice versa).
 *
 * Two cursors are live at once and move independently:
 *  - the grid cursor (arrow keys) picks WHICH item to act on
 *  - the slot-bar cursor (slot-scroll keys) picks WHERE an equip lands
 *
 * The slot bar spans every weapon slot plus a trailing armor slot. Equipping routes by
 * the item's `_equipType`: armor always goes to the armor slot, everything else to the
 * active weapon slot. Confirming on an empty grid cell unequips the highlighted slot
 * instead.
 *
 * Note the asymmetry: weapon equips target `activeSlotIndex`, which only tracks weapon
 * positions — so with the slot cursor parked on armor, a weapon equip lands in whatever
 * weapon slot was last active.
 */
import { Action, getKeyForAction, Input } from '../components/Input';
import { DEBUG_MODE } from '../constants';
import { ITEM_REGISTRY, Rarity, WeaponType } from '../entities/ItemRegistry';
import { gameStore, WEAPON_SLOT_COUNT } from '../state/gameStore';
import { SoundSystem } from '../systems/SoundSystem';
import { spriteIconHtml } from '../systems/SpriteAtlas';
import { showHealPopup } from './HudSlotBar';

/** Grid width in cells. Arrow-right wraps within a row, so reaching lower rows needs down. */
const GRID_COLS = 4;

/** Rows visible at once; the grid scrolls by cursor position rather than a scrollbar. */
const VISIBLE_ROWS = 4;

/** Slot-bar cursor positions: every weapon slot plus the armor slot at the end. */
const TOTAL_SLOT_POSITIONS = WEAPON_SLOT_COUNT + 1;

/** Cell size and gap (px) — kept in sync with the injected grid CSS below. */
const CELL_SIZE_PX = 44;

/** Rarity tier colors for the item detail panel. */
const RARITY_TEXT_COLORS: Record<string, string> = {
  [Rarity.EPIC]: '#a855f7',
  [Rarity.LEGENDARY]: '#ffd700',
  [Rarity.RARE]: '#4488ff',
};

const DEFAULT_RARITY_TEXT_COLOR = '#aaa';

/** Sound used when a consumable declares none of its own. */
const DEFAULT_CONSUME_SOUND = '/sfx/inventory/bottle.wav';

/** Armor occupies its own slot rather than a weapon slot; `_equipType` marks it. */
function isArmorItem(itemId: string): boolean {
  const def = ITEM_REGISTRY[itemId];
  return !!def?.metadata?._equipType;
}

export class InventoryMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private soundSystem: SoundSystem;
  private cursorCol = 0;
  private cursorRow = 0;
  private scrollOffset = 0;
  private slotCursor = 0;
  private onDrop: ((itemId: string) => void) | null = null;
  private isOpen = false;

  // TODO-HUMAN: replace with real equip/unequip sounds
  private static EQUIP_SOUND = '/sfx/inventory/equip.wav';
  private static UNEQUIP_SOUND = '/sfx/inventory/unequip.wav';
  private static EQUIP_ARMOR_SOUND = '/sfx/inventory/equip-armor.wav';
  private static UNEQUIP_ARMOR_SOUND = '/sfx/inventory/unequip-armor.wav';

  constructor(input: Input, soundSystem: SoundSystem) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.overlay = document.createElement('div');
    this.overlay.id = 'inventory-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnDrop(cb: (itemId: string) => void) {
    this.onDrop = cb;
  }

  /** Opens the menu with the slot cursor synced to the live active slot. */
  open() {
    this.isOpen = true;
    this.overlay.style.display = 'flex';
    this.slotCursor = gameStore.getState().activeSlotIndex;
    this.render();
    if (DEBUG_MODE) this.logCursors();
  }

  close() {
    this.isOpen = false;
    this.overlay.style.display = 'none';
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  /** Row count including empties, so the cursor can wrap over a stable grid. */
  private getTotalRows(): number {
    const state = gameStore.getState();
    const occupied = state.inventory.length;
    return Math.max(VISIBLE_ROWS, Math.ceil(occupied / GRID_COLS));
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

    if (this.cursorRow >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = this.cursorRow - VISIBLE_ROWS + 1;
    }
    if (this.cursorRow < this.scrollOffset) {
      this.scrollOffset = this.cursorRow;
    }

    if (this.input.justPressed(Action.SLOT_LEFT)) {
      this.slotCursor = (this.slotCursor - 1 + TOTAL_SLOT_POSITIONS) % TOTAL_SLOT_POSITIONS;
      if (this.slotCursor < WEAPON_SLOT_COUNT) {
        gameStore.setState({ activeSlotIndex: this.slotCursor });
      }
    }
    if (this.input.justPressed(Action.SLOT_RIGHT)) {
      this.slotCursor = (this.slotCursor + 1) % TOTAL_SLOT_POSITIONS;
      if (this.slotCursor < WEAPON_SLOT_COUNT) {
        gameStore.setState({ activeSlotIndex: this.slotCursor });
      }
    }

    const slotIndex = this.cursorRow * GRID_COLS + this.cursorCol;
    const state = gameStore.getState();
    const slot = state.inventory[slotIndex];

    if (DEBUG_MODE && (this.cursorCol !== prevCol || this.cursorRow !== prevRow || this.slotCursor !== prevSlotCursor)) {
      this.logCursors();
    }

    if (this.input.justPressed(Action.ATTACK)) {
      if (slot) {
        const def = ITEM_REGISTRY[slot.itemId];
        if (def) {
          if (isArmorItem(slot.itemId)) {
            state.equipArmor(slot.itemId);
            this.soundSystem.play(InventoryMenu.EQUIP_ARMOR_SOUND);
            if (DEBUG_MODE) console.log(`[DEBUG] inventory equip armor: ${slot.itemId}`);
          } else {
            state.equipToSlot(slot.itemId);
            this.soundSystem.play(InventoryMenu.EQUIP_SOUND);
            if (DEBUG_MODE) {
              // equipToSlot targets activeSlotIndex, which only tracks slotCursor
              // positions 0-4 — parking the cursor on armor leaves it unchanged.
              const after = gameStore.getState();
              console.log(`[DEBUG] inventory equip: ${slot.itemId} → slot:${after.activeSlotIndex} (slots:[${after.equippedSlots.map((s) => s ?? '-').join(',')}])`);
            }
          }
        }
      } else {
        if (this.slotCursor < WEAPON_SLOT_COUNT) {
          state.unequipSlot(this.slotCursor);
          this.soundSystem.play(InventoryMenu.UNEQUIP_SOUND);
          if (DEBUG_MODE) console.log(`[DEBUG] inventory unequip slot:${this.slotCursor}`);
        } else {
          state.unequipArmor();
          this.soundSystem.play(InventoryMenu.UNEQUIP_ARMOR_SOUND);
          if (DEBUG_MODE) console.log('[DEBUG] inventory unequip armor');
        }
      }
    }

    if (slot) {
      const def = ITEM_REGISTRY[slot.itemId];

      if (this.input.justPressed(Action.BACK) && def?.droppable) {
        if (this.onDrop) this.onDrop(slot.itemId);
        state.removeFromInventoryAt(slotIndex, 1);
        this.cleanEquippedSlots();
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
    const slotItem = this.slotCursor < WEAPON_SLOT_COUNT
      ? (state.equippedSlots[this.slotCursor] ?? 'empty')
      : (state.equippedArmor ?? 'empty');
    const slotLabel = this.slotCursor < WEAPON_SLOT_COUNT ? `slot:${this.slotCursor}` : 'slot:armor';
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
  }

  /** Rebuilds the overlay: item grid, detail panel for the highlighted item, slot bar. */
  private render() {
    const state = gameStore.getState();
    const { inventory, equippedSlots, equippedArmor } = state;
    const totalRows = this.getTotalRows();

    let gridHtml = '<div class="inv-grid-panel"><div class="inv-grid">';
    for (let visRow = 0; visRow < VISIBLE_ROWS; visRow++) {
      const row = visRow + this.scrollOffset;
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = row * GRID_COLS + col;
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
        if (def.metadata) {
          const visibleEntries = Object.entries(def.metadata).filter(([key]) => !key.startsWith('_'));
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
    slotsHtml += '<div class="inv-armor-divider"></div>';
    const armorActive = this.slotCursor === WEAPON_SLOT_COUNT;
    const armorCls = 'inv-slot-entry armor-slot' + (armorActive ? ' active' : '');
    if (equippedArmor) {
      const def = ITEM_REGISTRY[equippedArmor];
      const icon = `<div class="item-icon small">${spriteIconHtml(def?.sprite || '')}</div>`;
      slotsHtml += `<div class="${armorCls}">${icon}</div>`;
    } else {
      slotsHtml += `<div class="${armorCls}"><div class="armor-silhouette"></div></div>`;
    }
    slotsHtml += '</div>';

    const closeKey = getKeyForAction(Action.INVENTORY_OPEN);
    const useKey = getKeyForAction(Action.CONSUME);
    const equipKey = getKeyForAction(Action.ATTACK);
    const dropKey = getKeyForAction(Action.BACK);

    this.overlay.innerHTML = `
      <div class="inv-hint-bar">[${closeKey}] Close [${useKey}] Use [${equipKey}] Equip [${dropKey}] Drop</div>
      <div class="inv-content">
        <div class="inv-main">
          <div class="inv-left">
            ${gridHtml}
            ${scrollIndicator}
          </div>
          <div class="inv-right">
            ${detailsHtml}
          </div>
        </div>
        <div class="inv-bottom">
          ${slotsHtml}
        </div>
      </div>
    `;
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
        align-items: flex-start;
      }
      .inv-hint-bar {
        font-size: 12px;
        color: #888;
        letter-spacing: 1px;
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
      .inv-cell .qty-badge {
        position: absolute;
        bottom: 1px;
        right: 2px;
        font-size: 9px;
        color: #fff;
        text-shadow: 1px 1px 0 #000;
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
      .inv-armor-divider {
        width: 8px;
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
      .inv-slot-entry.armor-slot.active {
        background-position: 100% 0%;
      }
      .armor-silhouette {
        width: 20px;
        height: 22px;
        opacity: 0.3;
        background-color: #888;
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 0L3 3v6c0 5 3 9 7 11 4-2 7-6 7-11V3L10 0z'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 0L3 3v6c0 5 3 9 7 11 4-2 7-6 7-11V3L10 0z'/%3E%3C/svg%3E");
        -webkit-mask-size: contain;
        mask-size: contain;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
        -webkit-mask-position: center;
        mask-position: center;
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
