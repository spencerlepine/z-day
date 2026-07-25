/**
 * InventoryMenu — full-screen overlay with scrollable 5-column inventory grid.
 *
 * Visually shows 4 rows at a time. Cursor-driven scroll — no scrollbar.
 * When cursor moves below visible area, viewport shifts down (and vice versa).
 */
import { Input } from '../components/Input';
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import { gameStore } from '../state/gameStore';
import { showHealPopup } from './HudSlotBar';

const GRID_COLS = 5;
const VISIBLE_ROWS = 4;

export class InventoryMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private cursorCol = 0;
  private cursorRow = 0;
  private scrollOffset = 0;
  private onDrop: ((itemId: string) => void) | null = null;
  private isOpen = false;

  constructor(input: Input) {
    this.input = input;
    this.overlay = document.createElement('div');
    this.overlay.id = 'inventory-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    document.body.appendChild(this.overlay);
  }

  setOnDrop(cb: (itemId: string) => void) {
    this.onDrop = cb;
  }

  open() {
    this.isOpen = true;
    this.overlay.style.display = 'flex';
    this.render();
  }

  close() {
    this.isOpen = false;
    this.overlay.style.display = 'none';
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  private getTotalRows(): number {
    const state = gameStore.getState();
    const occupied = state.inventory.length;
    return Math.max(VISIBLE_ROWS, Math.ceil(occupied / GRID_COLS) + 1);
  }

  update() {
    if (!this.isOpen) return;

    const totalRows = this.getTotalRows();

    if (this.input.justPressed('up')) {
      this.cursorRow--;
      if (this.cursorRow < 0) this.cursorRow = totalRows - 1;
    }
    if (this.input.justPressed('down')) {
      this.cursorRow++;
      if (this.cursorRow >= totalRows) this.cursorRow = 0;
    }
    if (this.input.justPressed('left')) {
      this.cursorCol = (this.cursorCol - 1 + GRID_COLS) % GRID_COLS;
    }
    if (this.input.justPressed('right')) {
      this.cursorCol = (this.cursorCol + 1) % GRID_COLS;
    }

    if (this.cursorRow >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = this.cursorRow - VISIBLE_ROWS + 1;
    }
    if (this.cursorRow < this.scrollOffset) {
      this.scrollOffset = this.cursorRow;
    }

    if (this.input.justPressed('slot_left')) {
      gameStore.getState().cycleActiveSlot(-1);
    }
    if (this.input.justPressed('slot_right')) {
      gameStore.getState().cycleActiveSlot(1);
    }

    const slotIndex = this.cursorRow * GRID_COLS + this.cursorCol;
    const state = gameStore.getState();
    const slot = state.inventory[slotIndex];

    if (slot) {
      const def = ITEM_REGISTRY[slot.itemId];

      if (this.input.justPressed('attack') && def) {
        state.equipToSlot(slot.itemId);
      }

      if (this.input.justPressed('back') && def?.droppable) {
        if (this.onDrop) this.onDrop(slot.itemId);
        state.removeFromInventory(slot.itemId, 1);
        this.cleanEquippedSlots();
      }

      if (this.input.justPressed('consume') && def?.consumable) {
        const consumed = state.consumeItem(slot.itemId);
        if (consumed) {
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
  }

  private render() {
    const state = gameStore.getState();
    const { inventory, equippedSlots, activeSlotIndex } = state;
    const totalRows = this.getTotalRows();

    let gridHtml = '<div class="inv-grid">';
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
          const icon = `<div class="item-icon"><img src="${def?.sprite}" alt="${def?.name}"></div>`;
          const rarity = def?.metadata?.rarity;
          const outline = rarity && rarity !== 'common'
            ? `<img class="rarity-outline" src="/sprites/items/outline-${rarity}.png">` : '';
          gridHtml += `<div class="${cls}">${icon}${outline}${qtyBadge}</div>`;
        } else {
          gridHtml += `<div class="${cls}"></div>`;
        }
      }
    }
    gridHtml += '</div>';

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
        const rarityColor = def.metadata?.rarity === 'legendary' ? '#ffd700'
          : def.metadata?.rarity === 'rare' ? '#4488ff' : '#aaa';
        detailsHtml += `<div class="detail-name">${def.name}</div>`;
        if (def.metadata?.rarity) {
          detailsHtml += `<div class="detail-rarity" style="color:${rarityColor}">[${def.metadata.rarity}]</div>`;
        }
        if (def.metadata) {
          for (const [key, value] of Object.entries(def.metadata)) {
            if (key === 'rarity') continue;
            detailsHtml += `<div class="detail-stat">${key}: ${value}</div>`;
          }
        }
      }
    }
    detailsHtml += '</div>';

    let slotsHtml = '<div class="inv-slots-panel">';
    for (let i = 0; i < 5; i++) {
      const itemId = equippedSlots[i];
      const isActive = i === activeSlotIndex;
      const cls = 'inv-slot-entry' + (isActive ? ' active' : '');
      if (itemId) {
        const def = ITEM_REGISTRY[itemId];
        const icon = `<div class="item-icon small"><img src="${def?.sprite}" alt="${def?.name}"></div>`;
        slotsHtml += `<div class="${cls}">${icon}<span>${i + 1}</span></div>`;
      } else {
        slotsHtml += `<div class="${cls}"><span>${i + 1}</span></div>`;
      }
    }
    slotsHtml += '</div>';

    this.overlay.innerHTML = `
      <div class="inv-controls-legend">
        <div class="ctrl-group">
          <div class="ctrl-group-row"><div class="ctrl-btn">▲</div></div>
          <div class="ctrl-group-row"><div class="ctrl-btn">◄</div><div class="ctrl-btn-spacer"></div><div class="ctrl-btn">►</div></div>
          <div class="ctrl-group-row"><div class="ctrl-btn">▼</div></div>
        </div>
        <div class="inv-controls-divider"></div>
        <div class="ctrl-group">
          <div class="ctrl-group-row"><span class="ctrl-label invisible">Close</span><div class="ctrl-btn">C</div><span class="ctrl-label">Use</span></div>
          <div class="ctrl-group-row"><span class="ctrl-label">Close</span><div class="ctrl-btn">I</div><div class="ctrl-btn-spacer"></div><div class="ctrl-btn">X</div><span class="ctrl-label">Equip</span></div>
          <div class="ctrl-group-row"><span class="ctrl-label invisible">Close</span><div class="ctrl-btn">F</div><span class="ctrl-label">Drop</span></div>
        </div>
      </div>
      <div class="inv-main">
        <div class="inv-left">
          ${gridHtml}
          ${scrollIndicator}
          ${detailsHtml}
        </div>
        <div class="inv-right">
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
        font-family: monospace;
        color: #ddd;
        image-rendering: pixelated;
      }
      .inv-main {
        display: flex;
        align-items: flex-start;
        justify-content: center;
      }
      .inv-controls-legend {
        display: flex;
        align-items: center;
        gap: 16px;
        border: 1px solid #555;
        background: rgba(10, 10, 10, 0.95);
        padding: 10px 16px;
        border-radius: 4px;
      }
      .ctrl-group {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .ctrl-group-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .ctrl-btn-spacer {
        width: 22px;
        height: 22px;
      }
      .ctrl-label.invisible {
        visibility: hidden;
      }
      .inv-controls-divider {
        width: 1px;
        height: 56px;
        background: #444;
      }
      .ctrl-btn {
        width: 22px;
        height: 22px;
        border: 1px solid #888;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        color: #fff;
        background: #222;
      }
      .ctrl-label {
        font-size: 9px;
        color: #aaa;
        margin-right: 8px;
      }
      .inv-left {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        margin-right: 24px;
      }
      .inv-right {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }
      .inv-grid {
        display: grid;
        grid-template-columns: repeat(5, 44px);
        grid-template-rows: repeat(${VISIBLE_ROWS}, 44px);
        gap: 2px;
      }
      .inv-cell {
        width: 44px;
        height: 44px;
        border: 2px solid #444;
        background: rgba(30, 30, 30, 0.9);
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
      }
      .inv-cell.cursor {
        border-color: #ffcc00;
        background: rgba(60, 50, 0, 0.9);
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
        border: 1px solid #555;
        padding: 6px 10px;
        min-height: 50px;
        max-width: 228px;
        width: 228px;
        background: rgba(20, 20, 20, 0.9);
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
      .detail-stat {
        font-size: 10px;
        color: #aaa;
      }
      .inv-slots-panel {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .inv-slot-entry {
        width: 44px;
        height: 44px;
        border: 2px solid #555;
        background: rgba(30, 30, 30, 0.9);
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
      }
      .inv-slot-entry.active {
        border-color: #ffcc00;
        box-shadow: 0 0 4px #ffcc00;
      }
      .inv-slot-entry img {
        width: 28px;
        height: 28px;
        image-rendering: pixelated;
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
