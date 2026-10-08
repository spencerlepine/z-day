/**
 * ItemGrid — the slot matrix itself: the recess, the cells, and what a cell draws.
 *
 * Promoted out of `InventoryOverlay` because the chest overlay shows the *same* grid — the same
 * cell ring, the same lit cursor frame, the same quantity badge and rarity ring. `src/ui/` forbids surface-to-surface imports, so the chest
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
import { artPx, bunkerBevelCss, steppedCorners } from '../styles/BunkerStyles';
import { uiPx } from '../styles/SharedStyles';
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
export const VISIBLE_ROWS = 4;

/**
 * Cell size (UI units) — the shared slot box, so a grid cell and a HUD slot are the same object.
 * Like every size exported here it is in UI units: do the arithmetic, then wrap in `uiPx()`.
 */
export const CELL_SIZE_U = SLOT_CELL_U;

/** Gap between grid cells, and between the slot-bar entries (UI units). */
export const CELL_GAP_U = SLOT_GAP_U;

/**
 * Grid panel chrome per side (UI units), from `.inv-grid-panel`: its padding. The sunken bevel's 2
 * art px are painted inside it, and fit 5u at every scale step.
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
  if (state.equippedOffhand) ids.add(state.equippedOffhand);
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
    /*
     * The grid recess — a sunken well, darker than any panel, lit along its bottom-right and shaded
     * top-left, so the matrix of cells reads as physically sunk into the console.
     */
    .inv-grid-panel {
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-bg-black);
      --bv-frame: var(--ui-bg-black);
      --bv-frame-shade: var(--ui-metal);
      --bv-recess: var(--ui-inventory-recess);
      --bv-face: var(--ui-inventory-recess);
      --bv-face-shade: var(--ui-inventory-recess);
      padding: ${uiPx(GRID_PANEL_CHROME_U)};
    }
${bunkerBevelCss('.inv-grid-panel', { chamfer: 2, frame: 1, recess: 0 })}
    .inv-grid {
      display: grid;
      grid-template-columns: repeat(var(--grid-cols, ${GRID_COLS}), ${uiPx(CELL_SIZE_U)});
      grid-template-rows: repeat(var(--grid-rows, ${VISIBLE_ROWS}), ${uiPx(CELL_SIZE_U)});
      gap: ${uiPx(CELL_GAP_U)};
    }
      /*
       * Centred inside its cell and inset, so the item under it stays readable while the ring
       * fills — the ring is a progress report, not a cover. The item is knocked back a little
       * (below) instead, which reads as "this stack is being moved".
       */
      .inv-cell--holding .slot-cell__icon,
      .inv-cell--holding .slot-cell__rarity {
        opacity: 0.45;
      }
      .inv-hold-ring {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: ${uiPx(CELL_SIZE_U - 16)};
        height: ${uiPx(CELL_SIZE_U - 16)};
        border-radius: 50%;
        pointer-events: none;
        z-index: 5;
        background-image: conic-gradient(
          var(--ui-text-accent) 0deg var(--sweep, 0deg),
          transparent var(--sweep, 0deg) 360deg
        );
        /* Hollow: the lit arc is the whole indicator, and a filled disc would hide the icon. */
        mask: radial-gradient(circle, transparent 58%, #000 60%);
        -webkit-mask: radial-gradient(circle, transparent 58%, #000 60%);
      }
    /*
     * Fill hierarchy on the cell face (SlotCell sets empty and occupied): hover lighter, the cursor
     * lightest. That, not an alternating checkerboard, is what makes the matrix legible at a glance.
     * An empty cell is never transparent: the visible empty box is the whole point of a grid that
     * shows the capacity a backpack bought you.
     */
    .inv-cell:hover {
      --bv-face: var(--ui-inventory-cell-hover);
    }
    /*
     * A cell beyond current capacity: no slot box, only a faint stepped hollow, so the grid keeps its
     * shape while reading as unavailable rather than as free room.
     */
    .inv-cell-void {
      position: relative;
    }
    .inv-cell-void::before {
      content: '';
      position: absolute;
      inset: ${artPx(2)};
      clip-path: ${steppedCorners(2)};
      background:
        linear-gradient(var(--ui-inventory-cell-empty), var(--ui-inventory-cell-empty)) top / 100% ${artPx(1)} no-repeat,
        linear-gradient(var(--ui-inventory-cell-empty), var(--ui-inventory-cell-empty)) bottom / 100% ${artPx(1)} no-repeat,
        linear-gradient(var(--ui-inventory-cell-empty), var(--ui-inventory-cell-empty)) left / ${artPx(1)} 100% no-repeat,
        linear-gradient(var(--ui-inventory-cell-empty), var(--ui-inventory-cell-empty)) right / ${artPx(1)} 100% no-repeat;
    }
    /*
     * The one "not your cursor right now" treatment, applied per *cell* — a grid cell, an armor
     * slot, a weapon slot. Never to a row, so a frozen row can still host the bright destination slot
     * a pending equip has to keep readable. Drained and darkened rather than faded: the frame stays
     * solid, and the player can still read what is there to decide.
     */
    .dimmed {
      filter: grayscale(1) brightness(0.5);
    }
  `;
  document.head.appendChild(style);
}
