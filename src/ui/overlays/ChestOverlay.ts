/**
 * ChestOverlay — the two-grid looting surface: a chest's contents above, the player's inventory
 * below, and one cursor that walks between them.
 *
 * Deliberately spare. Two bordered panels on a translucent backdrop, each with its name in bare
 * text above its top-left corner, and nothing else — no frame around the pair, no title bar, no
 * tab strip — because the player is comparing two matrices of the same kind of thing and any
 * chrome between them makes them read as two separate screens. The world stays faintly visible
 * behind, since the chest is a thing standing in front of the player rather than a menu they went
 * into.
 *
 * ### One cursor, two grids
 *
 * `ChestGrid` says which grid the cursor is in. DOWN off the chest's last row enters the
 * inventory's first, UP off the inventory's first returns to the chest; left/right wrap within
 * the current grid, exactly as the inventory menu does. Nothing about the grids is symmetric
 * beyond that: the chest is a fixed `chestSlots` window that never scrolls, while the inventory
 * scrolls its three rows by cursor position (no scrollbar, same as `InventoryOverlay`), because
 * a backpack can push capacity past 18.
 *
 * ### What the keys do, and why a tap is one item
 *
 * **Holding** the transfer key for {@link HoldTap} moves the whole stack, with a ring winding
 * up over the cell to show it coming; **releasing early** moves a single unit. Both intents are
 * then cheap on one key — splitting off two bandages is two taps, dumping 200 rounds into a stash
 * is one hold — with no modifier and no quantity prompt. Note the press resolves on *release*,
 * which is what stops a five-stack arriving as "one, then four". The hold is dynamic, not
 * all-or-nothing: it moves as much of the stack as there is room for and leaves the rest behind,
 * so a nearly-full inventory tops its partial stacks up rather than refusing.
 *
 * `Take All` sweeps the chest in slot order under the same rule, stopping when nothing more fits.
 *
 * **A transfer that can place nothing at all is the only failure**, and it warns through the
 * shared `showWarningPopup` rather than any mechanism of its own.
 *
 * ### What this surface does *not* own
 *
 * The placement maths (top up partial stacks, then claim the lowest hole) belongs to
 * `gameStore`'s `takeFromChest` / `depositToChest`, which write both grids in one `set` and report
 * how much moved. This file only decides which slot and how many, and draws the result — so the
 * chest's contents are never held in memory here: every render re-reads the store, and closing
 * keeps nothing.
 */
import { MenuCursorRegion } from '../../contract/Categories';
import { Action, Input } from '../../components/Input';
import { debugRuntime } from '../../constants';
import type { InteractableDef } from '../../entities/world/InteractableRegistry';
import { gameStore, InventoryGrid, InventorySlot } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { SoundSystem } from '../../systems/audio/SoundSystem';
import {
  CELL_GAP_U,
  GRID_COLS,
  type GridCell,
  gridPanelSizeU,
  injectItemGridStyles,
  inventoryGridCells,
  itemCellHtml,
  VISIBLE_ROWS,
  voidCellHtml,
} from '../components/ItemGrid';
import { HoldTap, HOLDING_CELL_CLASS } from '../components/HoldTap';
import { showWarningPopup } from '../components/Popups';
import { menuKeyHint, HintSource } from '../MenuKeyHintHUD';
import { UILayer } from '../Layers';
import { Screen, ScreenId } from '../ScreenManager';
import { uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

/** Which grid the one cursor is in. Listed top to bottom, the order UP/DOWN walk them. */
enum ChestGrid {
  CHEST = 'chest',
  INVENTORY = 'inventory',
}

/**
 * What each grid is called, above it. Named per `ChestGrid` rather than written into the markup, so
 * the label and the cursor's notion of which grid it is in cannot disagree.
 */
const GRID_LABELS: Record<ChestGrid, string> = {
  [ChestGrid.CHEST]: 'Chest',
  [ChestGrid.INVENTORY]: 'Inventory',
};

/** What a tap moves, when the hold never matured. */
const TAP_QUANTITY = 1;

const TAKE_SOUND = '/sfx/items/pickup.ogg';
const DEPOSIT_SOUND = '/sfx/items/drop.ogg';

/** The chest being looted. Resolved on open and never held past `close()`. */
interface OpenChest {
  mapId: string;
  chestId: string;
  slots: number;
  /** From the def's `chestSounds`, so a chest and a cabinet can sound different. */
  closeSound: string;
}

export class ChestOverlay implements Screen {
  readonly id = ScreenId.CHEST;

  private overlay: HTMLDivElement;
  private input: Input;
  private soundSystem: SoundSystem;
  private chest: OpenChest | null = null;
  private grid = ChestGrid.CHEST;
  private cursorRow = 0;
  private cursorCol = 0;
  /** Top visible row of the *inventory* grid. The chest is exactly its window tall. */
  private scrollOffset = 0;
  private hold = new HoldTap();

  constructor(input: Input, soundSystem: SoundSystem) {
    this.input = input;
    this.soundSystem = soundSystem;
    injectBunkerStyles();
    injectItemGridStyles();
    this.injectStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'chest-overlay';
    this.overlay.style.display = 'none';
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  /**
   * Points the overlay at one chest. `def` supplies the slot count and the sound pair, so both
   * stay per-type data — see `chestSlots`.
   */
  openChest(mapId: string, chestId: string, def: InteractableDef) {
    this.chest = {
      mapId,
      chestId,
      slots: def.chestSlots ?? 0,
      closeSound: def.chestSounds?.close ?? '',
    };
    // An empty chest has nothing to take, so the cursor starts in the inventory instead — the only
    // thing left to do here is deposit. Safe to read the contents already: the roll happens in
    // `InteractableSystem.openChest`, before this is called.
    this.grid = this.chestCells().some((slot) => slot) ? ChestGrid.CHEST : ChestGrid.INVENTORY;
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.scrollOffset = 0;
    this.hold.reset();
    if (def.chestSounds?.open) this.soundSystem.play(def.chestSounds.open);
  }

  /**
   * `Screen`'s half of opening. Called **directly** by `index.ts`, not through
   * `ScreenManager.pushOverlay` — see the comment where this overlay is constructed for why that
   * distinction is load-bearing.
   */
  show() {
    this.overlay.style.display = 'flex';
    this.render();
  }

  hide() {
    if (this.chest?.closeSound) this.soundSystem.play(this.chest.closeSound);
    this.chest = null;
    // Closing doesn't render, so the strip has to be released explicitly.
    menuKeyHint.set(HintSource.INVENTORY, null);
    this.overlay.style.display = 'none';
  }

  // ── Reading the two grids ──

  /**
   * The chest's contents, padded to its slot count. Padding here rather than in the save keeps the
   * store sparse: a chest holding one item persists one entry, not eighteen nulls.
   */
  private chestCells(): InventoryGrid {
    if (!this.chest) return [];
    const stored = globalStore.getState().getChestContents(this.chest.mapId, this.chest.chestId) ?? [];
    const cells: InventoryGrid = [];
    for (let i = 0; i < this.chest.slots; i++) cells.push(stored[i] ?? null);
    return cells;
  }

  /**
   * The player's grid as drawn — `inventoryGridCells`, the same derivation the inventory menu uses,
   * so **an equipped item is not in it**. That is what makes depositing the armor off your back
   * impossible by construction rather than by a guard: a worn suit is drawn in its gear slot, and
   * this grid never offers it.
   *
   * Each cell carries its own `storeIndex`, because the drawn order is not the store order once
   * anything is equipped. Every transfer goes through that index, never the cell position.
   */
  private inventoryCells(): GridCell[] {
    return inventoryGridCells(gameStore.getState());
  }

  /** Both grids as drawn cells. The chest's store index *is* its position, so it maps 1:1. */
  private cells(grid: ChestGrid): GridCell[] {
    if (grid === ChestGrid.CHEST) {
      return this.chestCells().map((slot, storeIndex) => ({ slot, storeIndex }));
    }
    return this.inventoryCells();
  }

  /** Rows the inventory grid has in total; the window shows `VISIBLE_ROWS` of them. */
  private inventoryRows(): number {
    return Math.max(VISIBLE_ROWS, Math.ceil(this.inventoryCells().length / GRID_COLS));
  }

  private rowsIn(grid: ChestGrid): number {
    return grid === ChestGrid.CHEST
      ? Math.ceil(this.chestCells().length / GRID_COLS)
      : this.inventoryRows();
  }

  /** The store index the cursor is on, within its own grid. */
  private cursorIndex(): number {
    return this.cursorRow * GRID_COLS + this.cursorCol;
  }

  /** The drawn cell under the cursor, or null when the cursor is on padding past the last one. */
  private cursorCell(): GridCell | null {
    return this.cells(this.grid)[this.cursorIndex()] ?? null;
  }

  private cursorSlot(): InventorySlot | null {
    return this.cursorCell()?.slot ?? null;
  }

  // ── Input ──

  /**
   * Drives the cursor and the transfers for one frame. Takes `dt` because the hold timer is
   * frame-time driven, like every other countdown in the game — a wall-clock deadline would keep
   * running while the tab is in the background.
   */
  /** Where the cursor is, for the AI contract's observation. Read-only. */
  getObservedCursor(): { region: MenuCursorRegion; row: number; col: number } {
    if (!this.chest) return { region: MenuCursorRegion.NONE, row: -1, col: -1 };
    const region = this.grid === ChestGrid.CHEST ? MenuCursorRegion.CHEST_GRID : MenuCursorRegion.CHEST_INVENTORY;
    return { region, row: this.cursorRow, col: this.cursorCol };
  }

  update(dt: number) {
    if (!this.chest) return;

    const moved = this.moveCursor();
    // Moving the cursor abandons a hold in progress: the ring belongs to the cell it started on.
    if (moved) this.hold.reset();

    this.handleTransfer(dt);
    if (this.input.justPressed(Action.CONSUME)) this.takeAll();

    this.render();
  }

  /** Arrow handling. Returns whether the cursor actually went somewhere. */
  private moveCursor(): boolean {
    const before = `${this.grid}:${this.cursorRow}:${this.cursorCol}`;

    if (this.input.justPressed(Action.LEFT)) this.stepCol(-1);
    if (this.input.justPressed(Action.RIGHT)) this.stepCol(1);
    if (this.input.justPressed(Action.UP)) this.stepRow(-1);
    if (this.input.justPressed(Action.DOWN)) this.stepRow(1);

    this.clampCursor();
    return `${this.grid}:${this.cursorRow}:${this.cursorCol}` !== before;
  }

  /** Wraps within the current row, the same way the inventory menu's columns do. */
  private stepCol(delta: number) {
    this.cursorCol = (this.cursorCol + delta + GRID_COLS) % GRID_COLS;
  }

  /**
   * Walks a row, crossing between the grids at their shared edge: down off the chest's last row
   * enters the inventory, up off the inventory's first returns to the chest. The column carries
   * across, so the cursor tracks straight down the screen rather than jumping to a corner.
   *
   * Neither outer edge wraps around to the other grid — the chest's top row and the inventory's
   * last row are the ends of one continuous column, and wrapping them would teleport the cursor
   * past whichever grid the player was working in.
   */
  private stepRow(delta: number) {
    const next = this.cursorRow + delta;
    if (next < 0) {
      if (this.grid === ChestGrid.INVENTORY) {
        this.grid = ChestGrid.CHEST;
        this.cursorRow = this.rowsIn(ChestGrid.CHEST) - 1;
      }
      return;
    }
    if (next >= this.rowsIn(this.grid)) {
      if (this.grid === ChestGrid.CHEST) {
        this.grid = ChestGrid.INVENTORY;
        this.cursorRow = 0;
        this.scrollOffset = 0;
      }
      return;
    }
    this.cursorRow = next;
  }

  /**
   * Keeps the cursor off cells past the last one a grid has, and slides the inventory window to
   * wherever it ended up. Same snap-back `InventoryOverlay.update` does against capacity.
   */
  private clampCursor() {
    const cells = this.cells(this.grid);
    const last = cells.length - 1;
    if (this.cursorIndex() > last && last >= 0) {
      this.cursorRow = Math.floor(last / GRID_COLS);
      this.cursorCol = last % GRID_COLS;
    }
    this.syncScroll();
  }

  /** Brings the inventory window onto `cursorRow`. Inert while the cursor is in the chest. */
  private syncScroll() {
    if (this.grid !== ChestGrid.INVENTORY) return;
    if (this.cursorRow >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = this.cursorRow - VISIBLE_ROWS + 1;
    }
    if (this.cursorRow < this.scrollOffset) this.scrollOffset = this.cursorRow;
  }

  /** The tap-or-hold transfer on the cursor's cell; the timing lives in {@link HoldTap}. */
  private handleTransfer(dt: number) {
    this.hold.update(
      this.input.isActive(Action.ATTACK),
      this.input.justPressed(Action.ATTACK),
      !!this.cursorSlot(),
      dt,
      () => this.transfer(TAP_QUANTITY),
      () => this.transfer(Infinity),
    );
  }

  /**
   * Moves up to `quantity` out of the cursor's cell, in whichever direction the cursor implies —
   * the chest grid takes, the inventory grid deposits. `Infinity` means the whole stack; the store
   * clamps it to what is actually there and to what fits.
   */
  private transfer(quantity: number) {
    if (!this.chest) return;
    const cell = this.cursorCell();
    const slot = cell?.slot;
    if (!cell || !slot) return;

    const state = gameStore.getState();
    const { mapId, chestId, slots } = this.chest;

    if (this.grid === ChestGrid.CHEST) {
      const before = state.inventory;
      const moved = state.takeFromChest(mapId, chestId, cell.storeIndex, quantity);
      if (moved <= 0) {
        showWarningPopup('Inventory full');
        return;
      }
      this.soundSystem.play(TAKE_SOUND);
      // Scroll the inventory window onto wherever it landed — including a stack that merely grew.
      // The only visual confirmation a take worked is seeing the destination cell change, so the
      // destination has to be on screen for it.
      this.revealInventoryChange(before, gameStore.getState().inventory);
      debugRuntime.log(`[DEBUG] chest: took ${moved}× ${slot.itemId} from ${chestId}`);
      return;
    }

    const moved = state.depositToChest(mapId, chestId, slots, cell.storeIndex, quantity);
    if (moved <= 0) {
      showWarningPopup('Chest full');
      return;
    }
    this.soundSystem.play(DEPOSIT_SOUND);
    debugRuntime.log(`[DEBUG] chest: deposited ${moved}× ${slot.itemId} into ${chestId}`);
  }

  /**
   * Scrolls the inventory window onto the first cell that changed between two snapshots — the only
   * confirmation a take worked is seeing the destination change, so the destination has to be on
   * screen. Called for a single take and for a Take All alike; the latter reveals the *first* slot
   * it filled, which is where the sweep started.
   *
   * Diffing is what makes this work for a **merge** as well as for a fresh stack: topping up a
   * partial stack five rows down has no new slot to point at, only a quantity that grew.
   *
   * The changed index is a *store* index and has to be translated through the drawn cells, since
   * equipped items are missing from the grid and shift everything after them up.
   */
  private revealInventoryChange(before: InventoryGrid, after: InventoryGrid) {
    let changed = -1;
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      const a = before[i] ?? null;
      const b = after[i] ?? null;
      if (a?.itemId === b?.itemId && a?.quantity === b?.quantity) continue;
      changed = i;
      break;
    }
    if (changed === -1) return;

    const cellIndex = this.inventoryCells().findIndex((c) => c.storeIndex === changed);
    if (cellIndex === -1) return;
    const row = Math.floor(cellIndex / GRID_COLS);
    const maxOffset = Math.max(0, this.inventoryRows() - VISIBLE_ROWS);
    // Clamped both ways: bring the row into the window from below, and never scroll past the end.
    if (row >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = Math.min(row - VISIBLE_ROWS + 1, maxOffset);
    } else if (row < this.scrollOffset) {
      this.scrollOffset = row;
    }
  }

  /**
   * Empties as much of the chest as will fit, in slot order.
   *
   * Every slot is offered, not just those before the first refusal: a full inventory can still
   * have room for something stackable it already holds, so bailing out on the first failure would
   * leave takeable ammo behind. Sticky positions come for free — the store nulls a drained slot
   * rather than closing the gap, so nothing shifts under the cursor mid-sweep.
   */
  private takeAll() {
    if (!this.chest) return;
    const state = gameStore.getState();
    const before = state.inventory;
    const count = this.chestCells().length;
    let moved = 0;
    let left = false;
    for (let i = 0; i < count; i++) {
      // Re-read per slot: each transfer writes the store, so a stale snapshot would take twice.
      if (!globalStore.getState().getChestContents(this.chest.mapId, this.chest.chestId)?.[i]) continue;
      const got = state.takeFromChest(this.chest.mapId, this.chest.chestId, i, Infinity);
      moved += got;
      if (got === 0) left = true;
    }

    if (moved === 0) {
      showWarningPopup('Inventory full');
      return;
    }
    this.soundSystem.play(TAKE_SOUND);
    this.revealInventoryChange(before, gameStore.getState().inventory);
    // Said only when something was genuinely left behind, so a clean sweep stays silent.
    if (left) showWarningPopup('Inventory full');
    debugRuntime.log(`[DEBUG] chest: took all — ${moved} item(s), leftovers:${left}`);
  }

  // ── Rendering ──

  private render() {
    if (!this.chest) return;
    this.overlay.innerHTML =
      this.sectionHtml(ChestGrid.CHEST) + this.sectionHtml(ChestGrid.INVENTORY);
    this.syncKeyHints();
  }

  /** One labelled section: a window whose plate names the grid. */
  private sectionHtml(grid: ChestGrid): string {
    return windowHtml({ title: GRID_LABELS[grid], body: this.gridHtml(grid), extraClass: 'chest-section' });
  }

  /**
   * One panel. The chest draws every slot it has; the inventory draws its `VISIBLE_ROWS` window
   * onto a taller grid, so the two share a height however big a backpack is.
   */
  private gridHtml(grid: ChestGrid): string {
    const cells = this.cells(grid);
    const isChest = grid === ChestGrid.CHEST;
    const rows = isChest ? this.rowsIn(ChestGrid.CHEST) : VISIBLE_ROWS;
    const firstRow = isChest ? 0 : this.scrollOffset;

    let html = `<div class="inv-grid-panel"><div class="inv-grid" style="--grid-rows:${rows}">`;
    for (let visRow = 0; visRow < rows; visRow++) {
      const row = visRow + firstRow;
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = row * GRID_COLS + col;
        if (idx >= cells.length) {
          html += voidCellHtml();
          continue;
        }
        const isCursor = this.grid === grid && row === this.cursorRow && col === this.cursorCol;
        const ring = isCursor ? this.hold.ringHtml() : '';
        html += itemCellHtml(cells[idx].slot, {
          cursor: isCursor,
          overlay: ring,
          className: ring ? HOLDING_CELL_CLASS : undefined,
        });
      }
    }
    return html + '</div></div>';
  }

  /**
   * Publishes the key strip. Every render passes through here, so the hints can't disagree with
   * what the cursor is actually on — an action is only ever advertised when it would do something.
   */
  private syncKeyHints() {
    const slot = this.cursorSlot();
    const inChest = this.grid === ChestGrid.CHEST;
    const hints = [
      ...(slot ? [{ action: Action.ATTACK, label: inChest ? 'Take' : 'Deposit' }] : []),
      ...(inChest && this.chestCells().some((s) => s) ? [{ action: Action.CONSUME, label: 'Take All' }] : []),
      { action: Action.BACK, label: 'Close' },
    ];
    menuKeyHint.set(HintSource.INVENTORY, hints);
  }

  private injectStyles() {
    const panel = gridPanelSizeU(GRID_COLS, VISIBLE_ROWS);
    const style = document.createElement('style');
    style.textContent = `
      /*
       * A dim rather than a blackout: the chest is an object the player is standing in front of, so
       * the world it is standing in should still be there behind the panels.
       */
      #chest-overlay {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.MENU};
        display: none;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        /*
         * Two 3-row panels plus their labels already fill most of the 500u fit budget, so the gap
         * between the sections is 2 cell gaps, not more.
         */
        gap: ${uiPx(CELL_GAP_U * 2)};
        background: var(--ui-dim-overlay);
      }
      /*
       * Both panels take the same fixed width, so the pair stays a column of two even when the
       * chest and the inventory have different row counts.
       */
      #chest-overlay .inv-grid-panel {
        width: ${uiPx(panel.width)};
        box-sizing: border-box;
      }
      /*
       * No body padding: the grid panel brings its own chrome, and two 3-row windows must still fit
       * the 500u-tall phone budget (844×390) with the top plate's overhang.
       */
      .chest-section .ui-window__body {
        padding: 0;
      }
    `;
    document.head.appendChild(style);
  }
}
