/**
 * HudSlotBar — 5 equipment slots rendered as a DOM overlay at bottom-center.
 *
 * The active slot determines equipped weapon damage. Q/E cycle between slots.
 * Slot contents are references to items in the inventory array.
 */
import { gameStore } from '../state/gameStore';
import { ITEM_REGISTRY, ITEM_COLORS } from '../entities/ItemRegistry';
import { Input } from '../components/Input';

export class HudSlotBar {
  private container: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  private input: Input;
  private lastRenderKey = '';

  constructor(input: Input) {
    this.input = input;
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
          border: 2px solid #555;
          background: rgba(0, 0, 0, 0.7);
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          image-rendering: pixelated;
        }
        .hud-slot.active {
          border-color: #ffcc00;
          box-shadow: 0 0 6px #ffcc00;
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
          bottom: 1px;
          right: 2px;
          font-size: 9px;
          font-family: monospace;
          color: #fff;
          text-shadow: 1px 1px 0 #000;
        }
        .hud-slot .slot-key {
          position: absolute;
          top: 1px;
          left: 2px;
          font-size: 8px;
          font-family: monospace;
          color: #888;
        }
      </style>
    `;

    for (let i = 0; i < 5; i++) {
      const slot = document.createElement('div');
      slot.className = 'hud-slot';
      slot.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      this.container.appendChild(slot);
      this.slots.push(slot);
    }

    document.body.appendChild(this.container);
    this.render();
  }

  update() {
    if (this.input.getMode() !== 'gameplay') return;

    if (this.input.justPressed('slot_left')) {
      gameStore.getState().cycleActiveSlot(-1);
    }
    if (this.input.justPressed('slot_right')) {
      gameStore.getState().cycleActiveSlot(1);
    }

    this.render();
  }

  private render() {
    const state = gameStore.getState();
    const { equippedSlots, activeSlotIndex, inventory } = state;

    const key = activeSlotIndex + '|' + equippedSlots.join(',') + '|' + inventory.map(s => s.itemId + s.quantity).join(',');
    if (key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    for (let i = 0; i < 5; i++) {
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

      const color = ITEM_COLORS[itemId] || '#555';
      let html = keySpan;
      html += `<div class="hud-item-icon" style="background:${color}"><img src="${def.sprite}" alt="${def.name}" onerror="this.style.display='none'"></div>`;
      if (def.stackable && invSlot.quantity > 1) {
        html += `<span class="qty-badge">${invSlot.quantity}</span>`;
      }
      slot.innerHTML = html;
    }
  }

  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'flex' : 'none';
  }
}
