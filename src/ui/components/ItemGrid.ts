/**
 * ItemGrid — the slot matrix itself: the recess, the cells, and what a cell draws.
 *
 * Promoted out of `InventoryOverlay` because the chest overlay shows the *same* grid — the same
 * cell art from `/sprites/hud/16x16-inventory-slots.png`, the same lit cursor frame over it, the
 * same quantity badge and rarity outline. `src/ui/` forbids surface-to-surface imports, so the chest
 * overlay could not have reached into the inventory for them, and a second copy of the CSS is
 * exactly how the two grids would drift apart a sprite or a shade at a time.
 *
 * What lives here is only the part that is genuinely shared: geometry, the cell rules, and one
 * cell renderer. Everything a *surface* decides — how many rows it shows, whether it scrolls,
 * where the cursor may go, what a confirm press does — stays with that surface.
 *
 * The slot box itself — ring art, icon inset, rarity ring, count — is `components/SlotCell`,
 * shared with the HUD slot bar and the inventory's weapon and gear rows. A cell here is a
 * `slot-cell` plus the grid's own `inv-cell` fill hierarchy and states.
 */
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { gameStore, type InventorySlot } from '../../state/gameStore';
import { UI_THEME, uiPx } from '../styles/SharedStyles';
import {
  injectSlotCellStyles,
  SLOT_CELL_U,
  SLOT_GAP_U,
  slotIconHtml,
  slotQtyHtml,
  slotRarityHtml,
} from './SlotCell';

/**
 * Grid width in cells, shared by the inventory and the chest. Arrow-right wraps within a row, so
 * reaching lower rows needs down.
 */
export const GRID_COLS = 6;

/**
 * Rows visible at once. The inventory scrolls this window by cursor position; the chest is exactly
 * this tall and so never scrolls — `CHEST_SLOTS` is `GRID_COLS * VISIBLE_ROWS`.
 */
export const VISIBLE_ROWS = 3;

/**
 * Cell size (UI units) — the shared slot box, so a grid cell and a HUD slot are the same object.
 * Like every size exported here it is in UI units: do the arithmetic, then wrap in `uiPx()`.
 */
export const CELL_SIZE_U = SLOT_CELL_U;

/** Gap between grid cells, and between the slot-bar entries (UI units). */
export const CELL_GAP_U = SLOT_GAP_U;

/**
 * Grid panel padding + border per side (UI units), from `.inv-grid-panel`. The border is a
 * `--ui-line-2` hairline and the padding makes up the rest, so the chrome is exactly this.
 */
export const GRID_PANEL_CHROME_U = 5;

/** Outer size of a grid recess `cols` × `rows` cells big, including its chrome (UI units). */
export function gridPanelSizeU(cols: number, rows: number): { width: number; height: number } {
  return {
    width: cols * CELL_SIZE_U + (cols - 1) * CELL_GAP_U + GRID_PANEL_CHROME_U * 2,
    height: rows * CELL_SIZE_U + (rows - 1) * CELL_GAP_U + GRID_PANEL_CHROME_U * 2,
  };
}

/** How a cell is drawn. Every field is the surface's decision — see the module docblock. */
export interface CellOptions {
  /** The cursor is on this cell: the lit ring plus the brightest fill. */
  cursor?: boolean;
  /** Not what the keys can affect right now — dimmed and desaturated, never hidden. */
  dimmed?: boolean;
  /**
   * Markup drawn *inside* the cell, over the item — a hold-progress ring, say. A passenger rather
   * than a sibling, because the cells are laid out by a CSS grid and anything placed beside them
   * has to claim a track of its own, which is how an extra row appears out of nowhere.
   */
  overlay?: string;
  /** Extra class on the cell, for a state only one surface has. */
  className?: string;
}

/**
 * One drawn cell of the player's inventory, and the store index behind it.
 *
 * The two are **not** the same number, which is the whole reason this type exists: an equipped
 * item is drawn in its own gear or weapon slot, not in the grid, so it takes its cell out of the
 * drawn order while keeping its place in `state.inventory`. Anything that acts on a cell has to
 * act through `storeIndex`.
 *
 * `storeIndex` is -1 for a padding cell — spare room a backpack bought that nothing has landed in
 * yet. `addToInventory` decides what index that becomes, not this view.
 */
export interface GridCell {
  slot: InventorySlot | null;
  storeIndex: number;
}

/** Every item id currently worn or slotted, and so drawn outside the grid. */
export function equippedItemIds(state: ReturnType<typeof gameStore.getState>): Set<string> {
  const ids = new Set<string>();
  for (const itemId of state.equippedSlots) if (itemId) ids.add(itemId);
  if (state.equippedHeadgear) ids.add(state.equippedHeadgear);
  if (state.equippedArmor) ids.add(state.equippedArmor);
  if (state.equippedShoes) ids.add(state.equippedShoes);
  if (state.equippedBackpack) ids.add(state.equippedBackpack);
  return ids;
}

/**
 * The player's inventory as drawn: capacity-many cells, with everything equipped left out and the
 * remainder padded back out to the room the player actually has.
 *
 * Shared by the inventory menu and the chest, so the two can't disagree about whether a worn suit
 * is in the grid — one of them showing it would let the player deposit the armor off their back.
 */
export function inventoryGridCells(state: ReturnType<typeof gameStore.getState>): GridCell[] {
  const capacity = state.getInventoryCapacity();
  const equipped = equippedItemIds(state);
  const cells: GridCell[] = [];
  let hidden = 0;
  for (let i = 0; i < capacity; i++) {
    const slot = state.inventory[i] ?? null;
    if (slot && equipped.has(slot.itemId)) {
      hidden++;
      continue;
    }
    cells.push({ slot, storeIndex: i });
  }
  while (cells.length < capacity - hidden) cells.push({ slot: null, storeIndex: -1 });
  return cells;
}

/**
 * One grid cell: the slot box, and the item in it if there is one.
 *
 * `slot` being null renders an *empty but available* cell, which is deliberately not the same
 * thing as {@link voidCellHtml} — the visible empty box is how a grid shows the capacity the
 * player has, so it is never transparent.
 */
export function itemCellHtml(slot: InventorySlot | null, opts: CellOptions = {}): string {
  const cls = 'inv-cell slot-cell' + (opts.cursor ? ' cursor slot-cell--lit' : '')
    + (opts.dimmed ? ' dimmed' : '') + (opts.className ? ` ${opts.className}` : '');
  const overlay = opts.overlay ?? '';
  if (!slot) return `<div class="${cls}">${overlay}</div>`;

  const def = ITEM_REGISTRY[slot.itemId];
  const qtyBadge = def && def.stackable && slot.quantity > 1 ? slotQtyHtml(slot.quantity) : '';
  return `<div class="${cls}">${slotIconHtml(def)}${slotRarityHtml(def)}${qtyBadge}${overlay}</div>`;
}

/**
 * A cell past the grid's capacity: no slot box, just the recess showing through, so it reads as
 * unavailable rather than as free room. Still an element, because the CSS grid needs the cell.
 */
export function voidCellHtml(): string {
  return '<div class="inv-cell inv-cell-void"></div>';
}

let stylesInjected = false;

/**
 * Registers the grid CSS. Idempotent, so every surface that draws cells can call it from its
 * constructor without coordinating with the others.
 *
 * `.inv-grid` takes its shape from `--grid-cols` / `--grid-rows`, defaulting to the constants
 * above — that is what lets one class serve a scrolling window and a fixed chest.
 */
export function injectItemGridStyles() {
  if (stylesInjected) return;
  stylesInjected = true;
  injectSlotCellStyles();

  const style = document.createElement('style');
  style.textContent = `
    /* The grid recess — deliberately darker than any panel, so the matrix of cells inside
       it reads as physically sunk into the console rather than laid on top of it. */
    .inv-grid-panel {
      background: ${UI_THEME.inventoryRecess};
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
      padding: calc(${uiPx(GRID_PANEL_CHROME_U)} - var(--ui-line-2));
    }
    .inv-grid {
      display: grid;
      grid-template-columns: repeat(var(--grid-cols, ${GRID_COLS}), ${uiPx(CELL_SIZE_U)});
      grid-template-rows: repeat(var(--grid-rows, ${VISIBLE_ROWS}), ${uiPx(CELL_SIZE_U)});
      gap: ${uiPx(CELL_GAP_U)};
    }
    .inv-cell {
      background-color: ${UI_THEME.inventoryCellEmpty};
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
    .inv-cell:has(.slot-cell__icon) {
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
    /*
     * The one "not your cursor right now" treatment, applied per *cell* — a grid cell, an armor
     * slot, a weapon slot. Never to a row: opacity applies to the whole subtree, so a dimmed row
     * could not host the bright destination slot a pending equip has to keep readable.
     * Dimmed and desaturated rather than hidden, since the player still has to read what is
     * there to decide.
     */
    .dimmed {
      opacity: 0.35;
      filter: grayscale(1);
    }
  `;
  document.head.appendChild(style);
}
