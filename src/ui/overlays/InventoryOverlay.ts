/**
 * InventoryOverlay — full-screen overlay: a tab strip over one bordered frame.
 *
 * The tabs are swapped in place with no transition by the slot-scroll keys (Q/E), which do nothing
 * else, and the walk wraps: past the last tab is the first. Every tab always shows its icon *and*
 * its label; the active one takes the lit fill. The strip carries no chrome of its own, is exactly
 * as wide as the frame, and clips rather than shrinks, so a strip wider than the frame slides —
 * see `syncTabScroll`.
 *  - INVENTORY: the scrollable item grid (`GRID_COLS` wide, `VISIBLE_ROWS` tall) with a
 *    decorative scrollbar, and beneath it the player section — the armor slot row and the weapon
 *    slot bar left-aligned under the grid, with one 1:2 portrait spanning both on their right.
 *  - PLAYER: the same portrait at full height beside a scrollable stat list (HP, stamina,
 *    attack, speed, active buffs, active afflictions). **Purely informational** — nothing on
 *    it is selectable, and the gear slots it used to own now live on the INVENTORY tab.
 *  - JOURNAL is **gated on a collectible** (the journal) and is still a placeholder page — a
 *    locked tab is absent from the strip entirely, not greyed out. See `TABS.unlockedBy` and
 *    `renderStubTab`. The map is not a tab: it is its own full-screen `MapOverlay`.
 *  - MONSTERDEX: one card per enemy type the player has killed, in order of first kill
 *    (`gameStore.discoveredEnemies`). Always present, and read-only like PLAYER — no cursor, and
 *    UP/DOWN scroll it through the same pane scroll the stat list uses (`paneScroll`).
 *
 * ### One cursor over three regions
 *
 * The inventory tab has a single cursor, and UP/DOWN walk it out of the grid and into the player
 * section — grid rows, then the armor row, then the weapon slot bar, wrapping back to the top.
 * `CursorRegion` says where it is. That is deliberately *one* cursor rather than a per-row one:
 * every slot is then inspectable the same way a grid cell is, which is what makes a worn suit
 * and a slotted weapon show their tooltip and offer Unequip with no separate mode to enter.
 *
 * **Nothing in the player section is highlighted until the cursor is actually on it.** The
 * weapon bar used to mark the live activeSlotIndex at all times, which read as a second cursor
 * competing with the real one.
 *
 * ### The item tooltip
 *
 * There is no fixed side detail panel. The highlighted item's details float in an
 * `AnchoredTooltip` (`../components/ItemTooltip`) pinned to the highlighted cell — a grid cell or
 * a slot, whichever the cursor is on — flipping side to stay inside the viewport and allowed to
 * overflow the frame. An empty cell shows nothing. The same component, styled tighter, is the
 * item-action key popup, so the keys appear exactly where the text they replace was.
 *
 * ### The three modes
 *
 * `InventoryMode` replaced a boolean `selectMode`, because confirming an item is now two steps
 * rather than one, and every action key used to be live on the grid at once:
 *
 *  - **DEFAULT** — the cursor walks the three regions and the tooltip follows it. `W` raises the
 *    sort confirmation (the shared `ConfirmModal`, which owns the keyboard while it is up).
 *    `D` on an empty cell does nothing at all.
 *  - **ITEM_ACTION** — entered by `D` on a cell holding something. The cell is force-selected
 *    (arrows are inert), everything else greys out, and the tooltip is replaced by a key popup
 *    offering only what applies: Consume/Equip/Drop for an inventory item, and **Unequip** alone
 *    for a slot in the player section. Consume/Drop decrement the stack and stay here while it
 *    still has items.
 *  - **SLOT_SELECT** — entered by `D` (Equip) from a *grid* ITEM_ACTION. Arrows drive one
 *    destination row and the item picks which: an item with an `_equipType` drives the armor row,
 *    everything else the weapon slot bar. Everything but the pending item and the destination
 *    greys out.
 *
 * **Unequip is reached by cursoring onto the slot itself** and pressing `D` — there is no
 * unequip flavour of SLOT_SELECT, so `pendingItemId` is always an item there.
 *
 * `X` steps back exactly one level — SLOT_SELECT → ITEM_ACTION → DEFAULT — and only closes the
 * menu from DEFAULT. `index.ts` gates its close on `tryCancelMode()` returning false, so there
 * is one cancel call site.
 *
 * The grid's row count follows the live inventory capacity — set by whichever backpack is worn
 * (`BASE_INVENTORY_SLOTS` bare-handed) — **minus whatever is currently equipped**, since an
 * equipped item is drawn in its slot instead of the grid and takes its cell with it. `gridCells`
 * owns that, and is the only place drawn order maps to store index.
 */
import { Action, Input } from '../../components/Input';
import { debugRuntime } from '../../constants';
import { playerBuffs } from '../../entities/traits/Buffs';
import { playerDebuffs } from '../../entities/traits/Debuffs';
import { EquipType, ITEM_REGISTRY, NEUTRAL_MULTIPLIER, Rarity, StatMultiplier } from '../../entities/items/ItemRegistry';
import { player } from '../../entities/actors/Player';
import { ItemId } from '../../entities/items/ItemId';
import { ENEMY_TYPES } from '../../entities/actors/EnemyTypes';
import { gameStore, InventorySlot, lastPickedUpItemId, WEAPON_SLOT_COUNT } from '../../state/gameStore';
import { consumeInventoryItem } from '../../systems/gameplay/ItemConsumption';
import { SoundSystem } from '../../systems/audio/SoundSystem';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { resolveAssetPath } from '../../utils/assetPath';
import { buffTableHtml, statusRowHtml } from '../components/BuffIcons';
import { StatMeterKind, statMeterHtml } from '../components/StatMeter';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  CELL_GAP_U,
  CELL_SIZE_U,
  GRID_COLS,
  type GridCell,
  GRID_PANEL_CHROME_U,
  injectItemGridStyles,
  inventoryGridCells,
  itemCellHtml,
  VISIBLE_ROWS,
  voidCellHtml,
} from '../components/ItemGrid';
import { AnchoredTooltip } from '../components/ItemTooltip';
import {
  equippedSlotCount,
  SLOT_ART_U,
  slotIconHtml,
  slotKeyHtml,
  slotQtyHtml,
  slotRarityHtml,
} from '../components/SlotCell';
import { menuKeyHint, HintSource } from '../MenuKeyHintHUD';
import { showWarningPopup } from '../components/Popups';
import { PLAYER_STANDING_PORTRAIT } from '../components/PlayerPortrait';
import { UILayer } from '../Layers';
import {
  injectSharedUIStyles,
  keycapHtml,
  KeycapPlacement,
  pixelCorners,
  UI_BG_TILE,
  UI_BG_TILE_PROPS,
  UI_THEME,
  uiPx,
  uiPxValue,
} from '../styles/SharedStyles';

/** The tabs of the menu, switched with the slot-scroll keys. */
enum InventoryTab {
  INVENTORY = 'inventory',
  PLAYER = 'player',
  /** Unlocked by the journal collectible. Still a stub — the monster list is MONSTERDEX's. */
  JOURNAL = 'journal',
  /** Every enemy type killed so far, one read-only card each — see `renderMonsterdexTab`. */
  MONSTERDEX = 'monsterdex',
}

/**
 * What the keys mean right now. Replaces the old boolean `selectMode`: confirming an item is a
 * two-step commitment, so "not selecting a slot" is no longer the same state as "walking the
 * grid" — see the docblock.
 */
enum InventoryMode {
  DEFAULT = 'default',
  ITEM_ACTION = 'item_action',
  SLOT_SELECT = 'slot_select',
}

/**
 * Which row of destination slots SLOT_SELECT is driving. The item decides it — armor-typed gear
 * goes in the armor row, everything else in the weapon bar — so this is derived, never chosen.
 */
enum SlotRow {
  WEAPON = 'weapon',
  ARMOR = 'armor',
}

/**
 * Where the inventory tab's one cursor is. Listed top to bottom, which is the order UP/DOWN
 * walk them in — see `stepRegion`.
 */
enum CursorRegion {
  GRID = 'grid',
  ARMOR = 'armor',
  SLOT_BAR = 'slot_bar',
}

/** The backpack icon on the inventory tab's chip — the same frame the key-hint corner draws. */
const INVENTORY_TAB_ICON_FRAME = 'key-hint-backpack';

/**
 * The tab strip, in cursor order left to right. Adding a tab here widens the strip and
 * extends the Q/E walk — the tab widths are derived from this length, not hardcoded. The icon
 * is markup rather than a path because not every tab has an image for one: the player tab
 * reuses the armor silhouette mask the empty gear slots draw. It is built on render rather than
 * at module load, because an atlas frame resolves only once `spriteAtlas.load()` has run.
 */
const TABS: readonly {
  tab: InventoryTab;
  label: string;
  icon: () => string;
  /**
   * The collectible that reveals this tab, or absent for one that is always there.
   *
   * A locked tab is **filtered out of the strip entirely** rather than greyed out or skipped by
   * the Q/E walk, because a visible-but-dead chip would advertise a feature and a per-site `if`
   * would have to be repeated at the walk, the index lookup and the strip. `visibleTabs()` is the
   * one seam; everything downstream still just reads a list. Absence is also the honest
   * presentation: the player has no way to know the journal exists until they find it.
   */
  unlockedBy?: ItemId;
}[] = [
  {
    tab: InventoryTab.INVENTORY,
    label: 'Inventory',
    icon: () => `<div class="inv-tab__icon">${spriteIconHtml(INVENTORY_TAB_ICON_FRAME)}</div>`,
  },
  {
    tab: InventoryTab.PLAYER,
    label: 'Player',
    icon: () => '<div class="inv-tab__icon armor-silhouette"></div>',
  },
  {
    tab: InventoryTab.JOURNAL,
    label: 'Journal',
    // TODO-HUMAN-ADD-ART: no chip icon yet, so it takes its label's initial. The strip sizes
    // itself from the markup, so real art is a one-field edit.
    icon: () => '<div class="inv-tab__icon inv-tab__icon--glyph">J</div>',
    unlockedBy: ItemId.JOURNAL,
  },
  {
    tab: InventoryTab.MONSTERDEX,
    label: 'Monsterdex',
    // TODO-HUMAN-ADD-ART: the same initial-glyph stand-in the journal chip uses.
    icon: () => '<div class="inv-tab__icon inv-tab__icon--glyph">M</div>',
  },
];

/**
 * The gear slots on the inventory tab's armor row, in cursor order left to right. One entry per
 * `EquipType`, so an item's `_equipType` *is* its slot — see `getEquipSlot`.
 */
const EQUIPMENT_SLOTS = [
  EquipType.HEADGEAR,
  EquipType.VEST,
  EquipType.BOOTS,
  EquipType.BACKPACK,
] as const;

/**
 * The CSS mask class each empty gear slot draws as its hint. Boots share the vest's shield rather
 * than carrying a mask of their own — one entry per slot, so a new `EquipType` shows up here.
 */
const GEAR_SLOT_SILHOUETTES: Record<typeof EQUIPMENT_SLOTS[number], string> = {
  [EquipType.HEADGEAR]: 'headgear-silhouette',
  [EquipType.VEST]: 'armor-silhouette',
  [EquipType.BOOTS]: 'armor-silhouette',
  [EquipType.BACKPACK]: 'backpack-silhouette',
};

/** Sound played when the active tab changes. */
const PAGE_SCROLL_SOUND = '/sfx/ui/page-scroll.wav';

/**
 * The map tab keeps the map's own open/close stings rather than the page-scroll click —
 * it used to be a screen of its own, and unfolding a map is a louder act than flipping
 * to the player sheet.
 */
// TODO-HUMAN: the map tab is disabled until fully implemented, so its two sounds are parked in
// `.dev/assets/unused-sfx/ui/` (map-open.wav, map-close.wav) rather than shipped — src/assets/sfx
// holds only what the game references. Move them back to `/sfx/ui/` when wiring the tab up.

/** Player-facing name for each stat multiplier, used by the tooltip's stat lines. */
const MULTIPLIER_LABELS: Record<StatMultiplier, string> = {
  [StatMultiplier.SPEED]: 'Speed',
  [StatMultiplier.HEALTH]: 'Health',
  [StatMultiplier.ATTACK]: 'Attack',
};

/** Renders a multiplier as `×1.5`. One decimal place, so 1.25 reads as ×1.3. */
function formatMultiplier(multiplier: number): string {
  return `×${multiplier.toFixed(1)}`;
}

/**
 * A multiplier as the percentage it adds — `×2` reads `+100%`. Used for the small badge over
 * a bar, where the interesting number is what the boost gave you rather than the product.
 */
function formatBoostPercent(multiplier: number): string {
  const delta = Math.round((multiplier - NEUTRAL_MULTIPLIER) * 100);
  return `${delta > 0 ? '+' : ''}${delta}%`;
}

/*
 * The layout constants below are all UI units (see the "UI scale" docblock in SharedStyles.ts) —
 * emitted through `uiPx()`, never as bare px. Frame borders are hairlines (`--ui-line-2`), which
 * are whole device-ish px rather than units, so they stay out of these sums and are added in CSS.
 */

/** Outer height of the grid recess (UI units). */
const GRID_PANEL_HEIGHT_U =
  VISIBLE_ROWS * CELL_SIZE_U + (VISIBLE_ROWS - 1) * CELL_GAP_U + GRID_PANEL_CHROME_U * 2;

/** Width of the decorative scrollbar track beside the grid (UI units). */
const SCROLLBAR_WIDTH_U = 8;

/** Gap between the columns and rows inside the frame, and the frame's padding (UI units). */
const SECTION_GAP_U = 8;

/**
 * Air between the inventory tab's two frames (UI units). The grid and the gear rows are different
 * kinds of thing, so they get a bordered box each and this gap between them rather than sharing
 * one surface — which read as a single continuous matrix.
 */
const FRAME_SPLIT_GAP_U = 8;

/** Outer width of the grid recess (UI units). */
const GRID_PANEL_WIDTH_U =
  GRID_COLS * CELL_SIZE_U + (GRID_COLS - 1) * CELL_GAP_U + GRID_PANEL_CHROME_U * 2;

/** The weapon slot bar's outer width — the widest row in the player section (UI units). */
const SLOT_BAR_WIDTH_U =
  WEAPON_SLOT_COUNT * CELL_SIZE_U + (WEAPON_SLOT_COUNT - 1) * CELL_GAP_U;

/** The small portrait on the inventory tab: 1:2, exactly as tall as the two slot rows (UI units). */
const SMALL_PORTRAIT_HEIGHT_U = CELL_SIZE_U * 2 + CELL_GAP_U;
const SMALL_PORTRAIT_WIDTH_U = Math.round(SMALL_PORTRAIT_HEIGHT_U / 2);

/**
 * Every frame's inner width, fixed rather than derived per tab, so the overlay can't jump
 * sideways when the tab changes — a portrait sized to its own content used to do exactly that.
 *
 * The width is the *wider* of the inventory tab's two rows — the grid plus its scrollbar, or the
 * portrait plus the weapon slot bar — because which one wins depends on `GRID_COLS` against
 * `WEAPON_SLOT_COUNT` and both have changed before. A `max` here is what keeps a column count
 * edit from silently overflowing the frame.
 */
const FRAME_WIDTH_U = Math.max(
  GRID_PANEL_WIDTH_U + SECTION_GAP_U + SCROLLBAR_WIDTH_U,
  // The player section is indented to line its slots up with the grid cells — see its margin-left.
  GRID_PANEL_CHROME_U + SLOT_BAR_WIDTH_U + SECTION_GAP_U + SMALL_PORTRAIT_WIDTH_U,
);

/**
 * A frame's own vertical padding, both edges (UI units). Its border — a `--ui-line-2` hairline on
 * both edges — is the rest of its chrome, and is added in CSS since it isn't a unit multiple.
 */
const FRAME_PADDING_HEIGHT_U = SECTION_GAP_U * 2;

/**
 * The inventory tab's total height across both of its frames — the grid box, the gap, and the
 * gear box — excluding their borders (UI units). It is the taller tab, so this is what the player
 * tab pads itself out to; see `.inv-frame--player`'s margin-bottom.
 */
const INVENTORY_TAB_HEIGHT_U =
  GRID_PANEL_HEIGHT_U + FRAME_PADDING_HEIGHT_U
  + FRAME_SPLIT_GAP_U
  + SMALL_PORTRAIT_HEIGHT_U + FRAME_PADDING_HEIGHT_U;

/** Fraction of the frame's width the player tab's portrait column takes. */
const PLAYER_TAB_PORTRAIT_PCT = 33;

/**
 * The player tab's frame is shorter than the inventory tab's, and it is the *portrait* that sets
 * the height: the standing figure is 1:2, so a frame as tall as the item grid left a band of dead
 * air above and below it. The tab strip and the frame's top edge don't move — only the bottom
 * edge comes up — so switching tabs still can't shift anything the cursor is aiming at.
 */
const PLAYER_FRAME_HEIGHT_U =
  Math.round((FRAME_WIDTH_U * PLAYER_TAB_PORTRAIT_PCT) / 100) * 2;

/**
 * How long the item tooltip stays up on one cell before fading out (ms). It is a reminder, not a
 * panel — so it shows itself unprompted and then gets out of the way, and moving the cursor onto
 * another item is what brings it back.
 */
const TOOLTIP_LIFETIME_MS = 1800;

/**
 * How far a scrollable pane — the player tab's stat list, the Monsterdex — moves per arrow press
 * (UI units; converted to real px on use).
 */
const PANE_SCROLL_STEP_U = 32;

/** The Monsterdex card's portrait square (UI units). The 128×128 profile pics scale down into it. */
const DEX_PORTRAIT_U = 56;

/** The atlas frame marking a boss's Monsterdex card — the minimap's boss marker. */
const DEX_BOSS_ICON_FRAME = 'map-marker-skull';

/*
 * Rarity tier colors for the item tooltip. Desaturated from the usual purple/gold/blue so
 * they sit inside the muted palette while keeping the tier order players already recognise.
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
    case EquipType.HEADGEAR: return state.equippedHeadgear;
    case EquipType.VEST: return state.equippedArmor;
    case EquipType.BOOTS: return state.equippedShoes;
    case EquipType.BACKPACK: return state.equippedBackpack;
  }
}

export class InventoryOverlay {
  private overlay: HTMLDivElement;
  private input: Input;
  private soundSystem: SoundSystem;
  private cursorCol = 0;
  private cursorRow = 0;
  private scrollOffset = 0;
  /** Where the cursor is — the grid, the armor row, or the weapon bar. */
  private region = CursorRegion.GRID;
  /**
   * Index into the weapon slot bar. Doubles as the cursor when `region` is SLOT_BAR and as the
   * destination cursor for a non-gear equip in SLOT_SELECT — they are the same row, so one field.
   */
  private slotCursor = 0;
  /** Index into EQUIPMENT_SLOTS, the same way `slotCursor` serves the weapon bar. */
  private armorCursor = 0;
  /**
   * Scroll position of the active tab's scroll pane, in px — the player tab's stat list or the
   * Monsterdex. One field, since only one is ever on screen and `setTab` resets it.
   */
  private paneScroll = 0;
  private tab = InventoryTab.INVENTORY;
  /**
   * How far the tab strip is slid, in px. Kept across renders — every render rebuilds the strip,
   * so its own `scrollLeft` starts at 0 each time — because `syncTabScroll` moves it only as far
   * as the active tab needs, and that needs to know where it was.
   */
  private tabScroll = 0;
  /** What the keys mean right now — see `InventoryMode`. */
  private mode = InventoryMode.DEFAULT;
  /** Which slot row SLOT_SELECT is driving. Meaningless outside that mode. */
  private slotRow = SlotRow.WEAPON;
  /**
   * The item the pending equip will place, or null when the two-step was entered from an empty
   * cell — in which case confirming unequips instead.
   */
  private pendingItemId: string | null = null;
  /**
   * Puts items on the ground. Takes a list rather than one item because unequipping a
   * backpack can evict several at once, and the order matters — see `dropSlots`.
   */
  private onDrop: ((drops: InventorySlot[]) => void) | null = null;
  private isOpen = false;
  /** The highlighted item's details, and — in the two action modes — the key popup replacing them. */
  private itemTooltip = new AnchoredTooltip();
  /**
   * Which cell the tooltip is currently timing, and when that timing started — see `syncFloaters`.
   * `null` means nothing has been highlighted yet, so the next frame starts a fresh countdown.
   */
  private tooltipKey: string | null = null;
  private tooltipShownAt = 0;
  private actionPopup = new AnchoredTooltip('inv-action-popup');
  /** The "Sort inventory?" prompt. Owns the keyboard for as long as it is up — see `update`. */
  private confirmModal = new ConfirmModal();
  // TODO-HUMAN-ADD-SFX: replace with real equip/unequip sounds
  private static EQUIP_SOUND = '/sfx/items/equip-weapon.wav';
  private static UNEQUIP_SOUND = '/sfx/items/unequip-weapon.wav';
  private static EQUIP_ARMOR_SOUND = '/sfx/items/equip-armor.wav';
  private static UNEQUIP_ARMOR_SOUND = '/sfx/items/unequip-armor.wav';
  // TODO-HUMAN-ADD-SFX: replace with a real "shuffling the pack" sort sound
  private static SORT_SOUND = '/sfx/items/cloth-rustle.wav';

  constructor(input: Input, soundSystem: SoundSystem) {
    injectSharedUIStyles();
    this.input = input;
    this.soundSystem = soundSystem;
    this.overlay = document.createElement('div');
    this.overlay.id = 'inventory-overlay';
    this.overlay.style.display = 'none';
    injectItemGridStyles();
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
    this.tabScroll = 0;
    this.exitToDefault();
    this.region = CursorRegion.GRID;
    this.paneScroll = 0;
    this.slotCursor = gameStore.getState().activeSlotIndex;
    if (lastPickedUpItemId) {
      const idx = gameStore.getState().inventory.findIndex((s) => s?.itemId === lastPickedUpItemId);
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
    this.exitToDefault();
    // A prompt left up would keep its keyboard cursor attached over live gameplay.
    this.confirmModal.close();
    // Closing doesn't re-render, so the strip and both floaters have to be released explicitly.
    this.syncGlobalKeyHint();
    this.hideItemTooltip();
    this.actionPopup.hide();
    this.overlay.style.display = 'none';
  }

  /**
   * Claims the BACK press when it means "step back one mode" rather than "close the menu".
   * `index.ts` gates its close on this returning false — the same claim-the-press pattern
   * the W-press chain uses. Stepping back leaves `activeSlotIndex` untouched.
   *
   * SLOT_SELECT returns to ITEM_ACTION, since that is where it was entered from — except the
   * unequip flavour, which was entered straight from the grid and so has no ITEM_ACTION to
   * return to. DEFAULT claims nothing, so the menu closes.
   */
  tryCancelMode(): boolean {
    if (!this.isOpen) return false;
    switch (this.mode) {
      case InventoryMode.SLOT_SELECT:
        if (this.pendingItemId) this.mode = InventoryMode.ITEM_ACTION;
        else this.exitToDefault();
        break;
      case InventoryMode.ITEM_ACTION:
        this.exitToDefault();
        break;
      case InventoryMode.DEFAULT:
        return false;
    }
    debugRuntime.log(`[DEBUG] inventory mode: cancelled → ${this.mode}`);
    this.render();
    return true;
  }

  /**
   * Claims the global hint strip while the menu is open. Every render passes through here,
   * so the strip can't disagree with the state that's on screen.
   *
   * The two action modes release it: the whole strip would be wrong there — Back means "step
   * back", not "close the inventory" — and the anchored key popup already spells out every key
   * for that mode, so a second, contradictory prompt is worse than none.
   *
   * `Select` is offered only when the cursor is on something. Confirm does nothing on an empty
   * cell, and a hint should never advertise a press that will be swallowed — the same rule the
   * tame prompt follows.
   */
  private syncGlobalKeyHint() {
    const inDefault = this.isOpen && this.mode === InventoryMode.DEFAULT;
    let hints = null;
    if (inDefault && this.tab === InventoryTab.INVENTORY) {
      const highlighted = this.highlightedItemId(gameStore.getState());
      hints = [
        ...(highlighted ? [{ action: Action.ATTACK, label: 'Select' }] : []),
        { action: Action.CONSUME, label: 'Sort' },
        { action: Action.BACK, label: 'Close' },
      ];
    } else if (inDefault) {
      hints = [{ action: Action.BACK, label: 'Close' }];
    }
    menuKeyHint.set(HintSource.INVENTORY, hints);
  }

  /**
   * Returns to DEFAULT, handing the keys back to the cursor. The cursor itself is left exactly
   * where it was — after unequipping a slot, the player is still looking at that slot.
   */
  private exitToDefault() {
    this.mode = InventoryMode.DEFAULT;
    this.pendingItemId = null;
    this.slotRow = SlotRow.WEAPON;
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  /**
   * Row count for the grid — enough rows to show every drawn cell, so the spare room a backpack
   * bought is visible rather than implied.
   */
  private getTotalRows(): number {
    return Math.max(VISIBLE_ROWS, Math.ceil(this.gridCells(gameStore.getState()).length / GRID_COLS));
  }

  /**
   * Which *drawn* cell the cursor is on. Only meaningful while `region` is GRID, and deliberately
   * not a store index — see `gridCells`, which is the only thing that maps one to the other.
   */
  private cursorCellIndex(): number {
    return this.cursorRow * GRID_COLS + this.cursorCol;
  }

  /** How many cells the cursor's current row has. */
  private regionCols(): number {
    switch (this.region) {
      case CursorRegion.GRID: return GRID_COLS;
      case CursorRegion.ARMOR: return EQUIPMENT_SLOTS.length;
      case CursorRegion.SLOT_BAR: return WEAPON_SLOT_COUNT;
    }
  }

  /** The cursor's column within its current row. */
  private regionCol(): number {
    switch (this.region) {
      case CursorRegion.GRID: return this.cursorCol;
      case CursorRegion.ARMOR: return this.armorCursor;
      case CursorRegion.SLOT_BAR: return this.slotCursor;
    }
  }

  private setRegionCol(col: number) {
    switch (this.region) {
      case CursorRegion.GRID: this.cursorCol = col; return;
      case CursorRegion.ARMOR: this.armorCursor = col; return;
      case CursorRegion.SLOT_BAR: this.slotCursor = col; return;
    }
  }

  /**
   * Moves the cursor into `region`, carrying the column across and clamping it to the new row's
   * width — the rows are different lengths, so walking down from grid column 5 has to land
   * somewhere real in the shorter gear row.
   */
  private enterRegion(region: CursorRegion, gridRow = 0) {
    const col = this.regionCol();
    this.region = region;
    if (region === CursorRegion.GRID) this.cursorRow = gridRow;
    this.setRegionCol(Math.min(col, this.regionCols() - 1));
  }

  /*
   * ═══ The grid cursor only lands on cells that hold something ═══
   *
   * An empty cell offers no action — confirm is swallowed and the hint strip drops its Select line
   * — so walking the cursor through the spare room a backpack bought was pressing arrow keys to
   * inspect nothing. The empty boxes are still *drawn* (that is how the player sees the room they
   * have), just greyed out and unreachable, which is what `inv-cell--inactive` says.
   *
   * The whole rule is expressed as "which flat cell indices are occupied", derived per press from
   * `gridCells` rather than tracked — so taking an item out of a chest or unequipping a rifle
   * reactivates its cell with no bookkeeping, and consuming the last of a stack retires one.
   *
   * The one deliberate exception is a grid with *nothing* in it: the cursor rests on cell 0 anyway
   * rather than being locked out of the region entirely, because a cursor with nowhere legal to be
   * is worse than one sitting on an inert cell.
   */

  /** The drawn grid cells that hold something, as flat cell indices in drawn order. */
  private occupiedCellIndices(): number[] {
    const cells = this.gridCells(gameStore.getState());
    const indices: number[] = [];
    cells.forEach((cell, i) => { if (cell.slot) indices.push(i); });
    return indices;
  }

  /**
   * The first row at or beyond `fromRow` in `dir`'s direction that has an occupied cell, or -1 if
   * there is none — which is the signal to leave the grid region entirely.
   */
  private findRowWithItems(fromRow: number, dir: 1 | -1): number {
    const occupied = this.occupiedCellIndices();
    if (occupied.length === 0) return -1;
    const lastRow = this.getTotalRows() - 1;
    for (let row = fromRow; row >= 0 && row <= lastRow; row += dir) {
      if (occupied.some((i) => Math.floor(i / GRID_COLS) === row)) return row;
    }
    return -1;
  }

  /** The occupied column in `row` closest to `col` — the column the cursor keeps across a step. */
  private nearestOccupiedCol(row: number, col: number): number {
    const cols = this.occupiedCellIndices()
      .filter((i) => Math.floor(i / GRID_COLS) === row)
      .map((i) => i % GRID_COLS);
    if (cols.length === 0) return 0;
    return cols.reduce((best, c) => (Math.abs(c - col) < Math.abs(best - col) ? c : best), cols[0]);
  }

  /**
   * Moves the cursor into the grid, entering from `fromRow` and searching in `dir` for a row with
   * something in it — so walking up out of the weapon bar lands on the *last* row that has items
   * rather than on the empty tail below them.
   */
  private enterGrid(fromRow: number, dir: 1 | -1) {
    const col = this.regionCol();
    this.region = CursorRegion.GRID;
    const row = this.findRowWithItems(fromRow, dir);
    this.cursorRow = row === -1 ? 0 : row;
    this.cursorCol = row === -1 ? 0 : this.nearestOccupiedCol(row, col);
  }

  /**
   * LEFT/RIGHT within the grid: one step through the occupied cells in drawn order, wrapping. It
   * walks the flat order rather than staying inside the row, because a row can be entirely empty
   * and a cursor that refused to leave its row would then have nowhere to go.
   */
  private stepGridCell(delta: 1 | -1) {
    const occupied = this.occupiedCellIndices();
    if (occupied.length === 0) return;
    const current = this.cursorCellIndex();
    // Not `indexOf`: the cursor can be sitting on an emptied cell this frame, so step from the
    // nearest occupied one instead of failing to find itself.
    let at = occupied.findIndex((i) => i >= current);
    if (at === -1) at = occupied.length - 1;
    else if (occupied[at] !== current && delta < 0) at -= 1;
    const next = occupied[(at + delta + occupied.length) % occupied.length];
    this.cursorRow = Math.floor(next / GRID_COLS);
    this.cursorCol = next % GRID_COLS;
  }

  /**
   * Pulls the cursor off an empty cell onto the nearest occupied one. Called before the grid reads
   * its keys, so any *state* change that emptied the cell — a consume, a drop, an equip, a
   * capacity shrink — is corrected without every one of those paths knowing about the cursor.
   */
  private snapGridCursorToOccupied() {
    if (this.region !== CursorRegion.GRID) return;
    const occupied = this.occupiedCellIndices();
    if (occupied.length === 0 || occupied.includes(this.cursorCellIndex())) return;
    const current = this.cursorCellIndex();
    const nearest = occupied.reduce(
      (best, i) => (Math.abs(i - current) < Math.abs(best - current) ? i : best),
      occupied[0],
    );
    this.cursorRow = Math.floor(nearest / GRID_COLS);
    this.cursorCol = nearest % GRID_COLS;
  }

  /** The item the cursor is on, wherever it is, or null for a cell that reads as empty. */
  private highlightedItemId(state: ReturnType<typeof gameStore.getState>): string | null {
    switch (this.region) {
      case CursorRegion.GRID: return this.gridSlotAt(state, this.cursorCellIndex())?.itemId ?? null;
      case CursorRegion.ARMOR: return equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor]);
      case CursorRegion.SLOT_BAR: return state.equippedSlots[this.slotCursor] ?? null;
    }
  }

  /**
   * The cells the grid actually draws, in order, each carrying the store index it came from.
   *
   * **An item appears exactly once in this menu.** Equipping moves nothing: the store still holds
   * the stack at its own index, and nothing about capacity, stacking or persistence changes. All
   * that changes is where it is *drawn* — the slot it went into instead of the grid — because the
   * same rifle in two places invites the player to act on it twice and makes the grid's "what do I
   * still have spare?" unreadable.
   *
   * **A hidden item takes its cell with it.** Its entry is dropped from this list rather than
   * drawn as a blank, and the drawn capacity shrinks by one to match — otherwise equipping five
   * weapons would leave five empty boxes scattered through the grid, which read as free room that
   * isn't free. Unequipping restores both the entry and the cell.
   *
   * **A `null` hole is kept, deliberately** — the gap left by consuming or dropping the last of a
   * stack stays a visible empty cell. That is the positional-grid rule from CLAUDE.md: nothing
   * slides under the cursor while the player is draining a stack. The two cases differ because
   * equipping is a deliberate, occasional act the player is watching, and eating the last bandage
   * is not.
   *
   * Every read of a grid cell goes through here, so the drawn cell, the tooltip, the confirm
   * press, and the store write can't disagree about what is where.
   */
  private gridCells(state: ReturnType<typeof gameStore.getState>): GridCell[] {
    // The derivation itself lives in `components/ItemGrid.ts`: the chest overlay draws the same
    // grid, and a second copy of this rule is how one of the two would end up showing the armor
    // off the player's back as a spare.
    return inventoryGridCells(state);
  }

  /** What the drawn cell at `cellIndex` holds, or null when it reads as empty. */
  private gridSlotAt(
    state: ReturnType<typeof gameStore.getState>,
    cellIndex: number,
  ): InventorySlot | null {
    return this.gridCells(state)[cellIndex]?.slot ?? null;
  }

  /**
   * Unequips whatever occupies the highlighted gear slot. Taking a backpack off shrinks
   * capacity, so anything that no longer fits is spilled onto the ground — the player has
   * nowhere else to put it.
   */
  private unequipHighlightedGear() {
    const state = gameStore.getState();
    const slot = EQUIPMENT_SLOTS[this.armorCursor];
    const itemId = equippedInSlot(state, slot);
    if (!itemId) return;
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
    } else if (slot === EquipType.HEADGEAR) {
      state.unequipHeadgear();
      debugRuntime.log('[DEBUG] inventory unequip headgear');
    } else {
      state.unequipArmor();
      debugRuntime.log('[DEBUG] inventory unequip armor');
    }
    /*
     * Sent to the back of the grid rather than left at the index it kept while worn — the cell it
     * came from is somewhere in the middle of the pack, and the player is looking at where things
     * they just took off end up. After the backpack branch's evict, so a shrunk capacity is
     * already settled before anything is placed. See `moveItemToEnd`.
     */
    gameStore.getState().moveItemToEnd(itemId);
    this.soundSystem.play(InventoryOverlay.UNEQUIP_ARMOR_SOUND);
  }

  /**
   * Drives whichever cursor context is live for the tab and mode, then renders.
   * Called once per frame while the menu is open.
   */
  update() {
    if (!this.isOpen) return;

    /*
     * While the sort prompt is up it owns the keyboard — it has its own `MenuNavigation` on the
     * same keys. Bailing here is what stands this menu's cursor down for the duration, so a
     * confirm press can't also drive the grid behind the modal.
     */
    if (this.confirmModal.getIsOpen()) return;

    // Tab switching is the slot-scroll keys' only job. It wraps at both ends, and it's suppressed
    // outside DEFAULT so a pending equip can't be stranded on the other tab.
    if (this.mode === InventoryMode.DEFAULT) {
      if (this.input.justPressed(Action.SLOT_LEFT)) this.stepTab(-1);
      if (this.input.justPressed(Action.SLOT_RIGHT)) this.stepTab(1);
    }

    // The two informational tabs: nothing to select, only a pane to scroll.
    if (this.tab === InventoryTab.PLAYER || this.tab === InventoryTab.MONSTERDEX) {
      this.updateScrollTab();
      return;
    }

    // A stub tab drives no cursor of its own, so the frame ends here — the grid logic below must
    // not run for a tab that isn't showing a grid. Rendered every frame like the others, which is
    // what keeps the tab strip live.
    if (this.tab === InventoryTab.JOURNAL) {
      this.render();
      return;
    }

    switch (this.mode) {
      case InventoryMode.SLOT_SELECT: this.updateSlotSelect(); return;
      case InventoryMode.ITEM_ACTION: this.updateItemAction(); return;
      case InventoryMode.DEFAULT: this.updateGrid(); return;
    }
  }

  /**
   * The player tab and the Monsterdex are informational, so their only input is the pane's scroll —
   * driven from `justPressed` here rather than a `window` keydown listener, so it follows the same
   * modal input path as every other cursor in the menu. Clamped after render, by `syncPaneScroll`.
   */
  private updateScrollTab() {
    if (this.input.justPressed(Action.UP)) this.paneScroll -= uiPxValue(PANE_SCROLL_STEP_U);
    if (this.input.justPressed(Action.DOWN)) this.paneScroll += uiPxValue(PANE_SCROLL_STEP_U);
    this.render();
  }

  /**
   * ITEM_ACTION: the cell is force-selected, so the arrow keys are deliberately not read at
   * all. Each action is gated exactly as the hints are, and a stack that still has items
   * keeps the mode — only the last one drops back to DEFAULT.
   */
  private updateItemAction() {
    const state = gameStore.getState();

    /*
     * A slot in the player section offers exactly one action: take it off. It is already worn or
     * slotted, so there is nothing to equip it into and nothing to drop from here.
     */
    if (this.region !== CursorRegion.GRID) {
      if (!this.highlightedItemId(state)) this.exitToDefault();
      else if (this.input.justPressed(Action.ATTACK)) {
        if (this.region === CursorRegion.ARMOR) this.unequipHighlightedGear();
        else this.unequipHighlightedWeaponSlot();
        this.exitToDefault();
      }
      this.render();
      return;
    }

    /*
     * The drawn cell, and the store index behind it — they differ, because an equipped item's
     * entry is skipped in the drawn order. Every write below uses `storeIndex`.
     */
    const cell = this.gridCells(state)[this.cursorCellIndex()];
    const slot = cell?.slot ?? null;
    const slotIndex = cell?.storeIndex ?? -1;
    // The cell can only empty through this method, but a store change elsewhere shouldn't
    // strand the mode on nothing.
    if (!slot || slotIndex < 0) {
      this.exitToDefault();
      this.render();
      return;
    }
    const def = ITEM_REGISTRY[slot.itemId];

    if (this.input.justPressed(Action.ATTACK)) {
      this.enterSlotSelect(slot.itemId);
      this.render();
      return;
    }

    if (this.input.justPressed(Action.CONSUME) && def?.consumable) {
      // Pass the cursor's cell so the highlighted stack is the one that drains, rather
      // than whichever stack of the same item happens to come first. Every effect lives in
      // `consumeInventoryItem`, shared with the slot bar's consume press.
      if (consumeInventoryItem(slot.itemId, this.soundSystem, slotIndex)) {
        this.cleanEquippedSlots();
      }
      this.exitIfCellEmptied();
      this.render();
      return;
    }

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
      this.exitIfCellEmptied();
      this.render();
      return;
    }

    this.render();
  }

  /**
   * Drops back to DEFAULT once the cell the cursor is on has nothing left in it. Re-reads the
   * cursor rather than taking the store index it just wrote, so it stays correct after a drop that
   * shrank capacity and reshuffled which cells are drawn at all.
   */
  private exitIfCellEmptied() {
    if (!this.highlightedItemId(gameStore.getState())) this.exitToDefault();
  }

  /**
   * Scrolls the grid window so the cell holding `itemId` is visible, and touches nothing else —
   * not `cursorRow`/`cursorCol`, not `region`, not `slotCursor`. Unequipping sends the item to the
   * back of the grid, which is usually below the window; without this the player sees no sign of
   * where it went, and moving the cursor there instead would silently abandon the slot they are
   * still looking at.
   */
  private scrollGridToItem(itemId: string) {
    const cells = this.gridCells(gameStore.getState());
    const cellIndex = cells.findIndex((c) => c.slot?.itemId === itemId);
    if (cellIndex === -1) return;
    const row = Math.floor(cellIndex / GRID_COLS);
    const totalRows = this.getTotalRows();
    const maxOffset = Math.max(0, totalRows - VISIBLE_ROWS);
    if (row >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = Math.min(maxOffset, row - VISIBLE_ROWS + 1);
    } else if (row < this.scrollOffset) {
      this.scrollOffset = row;
    }
  }

  /** Clears the highlighted weapon slot, leaving the item itself in the inventory. */
  private unequipHighlightedWeaponSlot() {
    const itemId = gameStore.getState().equippedSlots[this.slotCursor];
    if (!itemId) return;
    gameStore.getState().unequipSlot(this.slotCursor);
    // Back of the grid, for the same reason as gear — see `unequipHighlightedGear`.
    gameStore.getState().moveItemToEnd(itemId);
    this.scrollGridToItem(itemId);
    this.soundSystem.play(InventoryOverlay.UNEQUIP_SOUND);
    debugRuntime.log(`[DEBUG] inventory unequip slot:${this.slotCursor}`);
  }

  /**
   * SLOT_SELECT: one slot row owns the arrow keys and everything else is frozen, so the confirm
   * below lands in a slot the player actually chose. `activeSlotIndex` is only written on
   * confirm — cancelling has to leave the live slot alone.
   *
   * UP/DOWN are inert: the destination row is decided by the pending item's `_equipType`, so
   * offering the other row would advertise a placement that can't happen. For the same reason the
   * armor row's arrows are inert too — gear has exactly one home, and `enterSlotSelect` has
   * already pinned the cursor to it.
   */
  private updateSlotSelect() {
    const prevSlotCursor = this.slotCursor;
    if (this.slotRow === SlotRow.WEAPON) {
      if (this.input.justPressed(Action.LEFT)) this.slotCursor = Math.max(0, this.slotCursor - 1);
      if (this.input.justPressed(Action.RIGHT)) {
        this.slotCursor = Math.min(WEAPON_SLOT_COUNT - 1, this.slotCursor + 1);
      }
    }
    if (this.input.justPressed(Action.ATTACK)) {
      this.confirmSlotSelect();
    } else if (debugRuntime.overlayEnabled && this.slotCursor !== prevSlotCursor) {
      this.logCursors();
    }
    this.render();
  }

  /**
   * DEFAULT: the one cursor walks the grid and the two slot rows beneath it, `D` commits to
   * whatever it is on, and `W` sorts.
   */
  private updateGrid() {
    // Before the keys are read: whatever emptied the cell under the cursor last frame doesn't have
    // to know the cursor exists. See snapGridCursorToOccupied.
    this.snapGridCursorToOccupied();
    const prevRegion = this.region;
    const prevCol = this.regionCol();
    const prevRow = this.cursorRow;
    const totalRows = this.getTotalRows();

    /*
     * UP/DOWN walk the regions rather than just the grid rows: past the last grid row the cursor
     * drops into the armor row, then the weapon bar, then wraps to the top of the grid. So every
     * slot is reachable — and inspectable — without a mode of its own.
     */
    if (this.input.justPressed(Action.UP)) this.stepRegion(-1, totalRows);
    if (this.input.justPressed(Action.DOWN)) this.stepRegion(1, totalRows);

    const cols = this.regionCols();
    // In the grid a step is one *occupied* cell, not one column — see stepGridCell. The slot rows
    // still wrap by column, because every one of their slots is always selectable.
    if (this.input.justPressed(Action.LEFT)) {
      if (this.region === CursorRegion.GRID) this.stepGridCell(-1);
      else this.setRegionCol((this.regionCol() - 1 + cols) % cols);
    }
    if (this.input.justPressed(Action.RIGHT)) {
      if (this.region === CursorRegion.GRID) this.stepGridCell(1);
      else this.setRegionCol((this.regionCol() + 1) % cols);
    }

    if (this.region === CursorRegion.GRID) {
      // Keep the cursor off void cells past the last drawn one — snap back to it. Bounded by the
      // drawn count rather than raw capacity, since equipping shrinks the grid.
      const cellCount = this.gridCells(gameStore.getState()).length;
      if (this.cursorCellIndex() >= cellCount) {
        const lastIdx = cellCount - 1;
        this.cursorRow = Math.floor(lastIdx / GRID_COLS);
        this.cursorCol = lastIdx % GRID_COLS;
      }
      if (this.cursorRow >= this.scrollOffset + VISIBLE_ROWS) {
        this.scrollOffset = this.cursorRow - VISIBLE_ROWS + 1;
      }
      if (this.cursorRow < this.scrollOffset) {
        this.scrollOffset = this.cursorRow;
      }
    }

    const moved = this.region !== prevRegion || this.regionCol() !== prevCol || this.cursorRow !== prevRow;
    if (debugRuntime.overlayEnabled && moved) this.logCursors();

    if (this.input.justPressed(Action.CONSUME)) {
      this.confirmSortInventory();
      // The prompt now owns the keys, so nothing below should read this frame's presses.
      this.render();
      return;
    }

    /*
     * Confirm only means something where there is something to act on. An empty cell — a hole in
     * the grid or a slot with nothing in it — does nothing at all, which is why the global hint
     * drops its Select line there.
     */
    if (this.input.justPressed(Action.ATTACK)) {
      const itemId = this.highlightedItemId(gameStore.getState());
      if (itemId && ITEM_REGISTRY[itemId]) {
        this.mode = InventoryMode.ITEM_ACTION;
        this.pendingItemId = itemId;
        debugRuntime.log(`[DEBUG] inventory mode: item-action ${itemId} (${this.region})`);
      }
    }

    this.render();
  }

  /**
   * Steps the cursor one row in `delta`'s direction, crossing between the grid and the two slot
   * rows and wrapping around the ends — so holding DOWN eventually comes back to the top rather
   * than sticking at the bottom, which is how the grid alone always behaved.
   */
  private stepRegion(delta: number, totalRows: number) {
    if (delta < 0) {
      switch (this.region) {
        case CursorRegion.GRID: {
          // Rows with nothing in them are skipped rather than stepped through, and running out of
          // occupied rows is what carries the cursor out of the grid — see findRowWithItems.
          const row = this.findRowWithItems(this.cursorRow - 1, -1);
          if (row === -1) this.enterRegion(CursorRegion.SLOT_BAR);
          else {
            this.cursorCol = this.nearestOccupiedCol(row, this.cursorCol);
            this.cursorRow = row;
          }
          return;
        }
        case CursorRegion.ARMOR:
          this.enterGrid(totalRows - 1, -1);
          return;
        case CursorRegion.SLOT_BAR:
          this.enterRegion(CursorRegion.ARMOR);
          return;
      }
    }
    switch (this.region) {
      case CursorRegion.GRID: {
        const row = this.findRowWithItems(this.cursorRow + 1, 1);
        if (row === -1) this.enterRegion(CursorRegion.ARMOR);
        else {
          this.cursorCol = this.nearestOccupiedCol(row, this.cursorCol);
          this.cursorRow = row;
        }
        return;
      }
      case CursorRegion.ARMOR:
        this.enterRegion(CursorRegion.SLOT_BAR);
        return;
      case CursorRegion.SLOT_BAR:
        this.enterGrid(0, 1);
        return;
    }
  }

  /**
   * Asks before compacting and ordering the grid, because a sort is one press that rearranges
   * every cell and there is no undo — the same reason wiping a save asks. The sort itself is
   * `gameStore.sortInventory`, which owns the ordering rules.
   *
   * The confirmation owns the keyboard while it is up (see `update`, which stands this menu's
   * cursor down), so nothing here has to freeze the cursor by hand.
   */
  private confirmSortInventory() {
    this.confirmModal.open('Sort inventory?', () => {
      gameStore.getState().sortInventory();
      // Sorting moves everything, so the cursor's cell is no longer the item it was on. Home it
      // rather than leaving it pointing at whatever slid underneath.
      this.cursorCol = 0;
      this.cursorRow = 0;
      this.scrollOffset = 0;
      this.soundSystem.play(InventoryOverlay.SORT_SOUND);
      debugRuntime.log('[DEBUG] inventory sort: applied');
    }, () => {
      /*
       * The press that dismissed the modal was recorded by `Input` too — its listener and the
       * modal's are both on `window`, and the modal answers within the same keydown, before the
       * next frame reads anything. Swallowing the frame is what stops that one press acting
       * twice: Confirm would otherwise also open an item action, and Cancel would close the
       * whole inventory on its way out.
       */
      this.input.clearJustPressed();
      this.render();
    });
  }

  /**
   * The tabs the player has actually unlocked, in strip order — see `TABS.unlockedBy`.
   *
   * Resolved per call rather than cached, so finding the journal mid-run adds its chip the next
   * time the menu renders. It is a one-item filter over a three-item list; there is nothing here
   * worth invalidating a cache for.
   */
  private visibleTabs(): readonly { tab: InventoryTab; label: string; icon: () => string }[] {
    const state = gameStore.getState();
    return TABS.filter((t) => t.unlockedBy === undefined || state.hasCollected(t.unlockedBy));
  }

  /** Moves the active tab by `delta`, wrapping at both ends — past the last tab is the first. */
  private stepTab(delta: number) {
    const tabs = this.visibleTabs();
    const next = tabs[(((this.activeTabIndex() + delta) % tabs.length) + tabs.length) % tabs.length];
    this.setTab(next.tab);
  }

  private activeTabIndex(): number {
    return this.visibleTabs().findIndex((t) => t.tab === this.tab);
  }

  /** Swaps the visible tab in place (no transition), resetting the scroll pane. */
  private setTab(tab: InventoryTab) {
    if (this.tab === tab) return;
    this.tab = tab;
    this.paneScroll = 0;
    this.soundSystem.play(PAGE_SCROLL_SOUND);
    debugRuntime.log(`[DEBUG] inventory tab: ${tab}`);
  }

  /**
   * Hands the cursor to the destination slot row the item belongs in.
   *
   * With gear the armor cursor is *pinned* to that gear's own slot: an `_equipType` has exactly
   * one destination, so letting the arrows roam the row would offer placements the equip can't
   * honour. The other two slots grey out to say so.
   */
  private enterSlotSelect(itemId: string) {
    this.mode = InventoryMode.SLOT_SELECT;
    this.pendingItemId = itemId;
    const equipSlot = getEquipSlot(itemId);
    if (equipSlot) {
      this.slotRow = SlotRow.ARMOR;
      this.armorCursor = EQUIPMENT_SLOTS.indexOf(equipSlot);
    } else {
      this.slotRow = SlotRow.WEAPON;
      this.slotCursor = gameStore.getState().activeSlotIndex;
    }
    debugRuntime.log(`[DEBUG] inventory mode: slot-select ${itemId} row:${this.slotRow}`);
  }

  /**
   * Commits the highlighted destination and returns to DEFAULT.
   *
   * For a weapon slot, `equipToSlot` writes into `activeSlotIndex` rather than a slot passed to
   * it, so the chosen slot has to become the active one first — which also matches the old
   * behaviour of the live slot following an equip.
   */
  private confirmSlotSelect() {
    // Unreachable in practice — SLOT_SELECT is only entered with an item — but the field is
    // nullable across the other modes, so the guard keeps the equip calls honest.
    if (!this.pendingItemId) {
      this.exitToDefault();
      return;
    }

    if (this.slotRow === SlotRow.ARMOR) {
      this.equipGear(this.pendingItemId, EQUIPMENT_SLOTS[this.armorCursor]);
    } else {
      gameStore.setState({ activeSlotIndex: this.slotCursor });
      gameStore.getState().equipToSlot(this.pendingItemId);
      this.soundSystem.play(InventoryOverlay.EQUIP_SOUND);
      if (debugRuntime.overlayEnabled) {
        const after = gameStore.getState();
        console.log(`[DEBUG] inventory equip: ${this.pendingItemId} → slot:${after.activeSlotIndex} (slots:[${after.equippedSlots.map((s) => s ?? '-').join(',')}])`);
      }
    }
    this.exitToDefault();
  }

  /**
   * Wears a piece of gear. Swapping down to a smaller backpack shrinks capacity, so the
   * overflow is evicted and spilled — and in that order, with the warning after the drop, so
   * the count in the popup is the number that actually hit the ground.
   */
  private equipGear(itemId: string, slot: typeof EQUIPMENT_SLOTS[number]) {
    const state = gameStore.getState();
    if (slot === EquipType.BACKPACK) {
      state.equipBackpack(itemId);
      const evicted = gameStore.getState().evictInventoryOverflow();
      if (evicted.length > 0) {
        this.dropSlots(evicted);
        showWarningPopup(`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`);
        this.cleanEquippedSlots();
      }
      debugRuntime.log(`[DEBUG] inventory equip backpack: ${itemId} (evicted:${evicted.length})`);
    } else if (slot === EquipType.BOOTS) {
      state.equipShoes(itemId);
      debugRuntime.log(`[DEBUG] inventory equip shoes: ${itemId}`);
    } else if (slot === EquipType.HEADGEAR) {
      state.equipHeadgear(itemId);
      debugRuntime.log(`[DEBUG] inventory equip headgear: ${itemId}`);
    } else {
      state.equipArmor(itemId);
      debugRuntime.log(`[DEBUG] inventory equip armor: ${itemId}`);
    }
    this.soundSystem.play(InventoryOverlay.EQUIP_ARMOR_SOUND);
  }

  /**
   * Play-test debug log for whichever cursor context is live. Only one is at a time, so this
   * reports the tab, the mode, and in SLOT_SELECT the item awaiting a destination — an agent
   * driving the menu blind needs to know which keys are doing what.
   *
   * Logs the highlighted item by name only — grid geometry is an implementation
   * detail, so an agent should navigate by watching the name change, not by
   * counting cells to a hard-coded coordinate.
   */
  private logCursors() {
    const state = gameStore.getState();
    if (this.mode === InventoryMode.SLOT_SELECT) {
      const target = this.slotRow === SlotRow.ARMOR
        ? `${EQUIPMENT_SLOTS[this.armorCursor]}:${equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor]) ?? 'empty'}`
        : `${this.slotCursor}:${state.equippedSlots[this.slotCursor] ?? 'empty'}`;
      console.log(`[DEBUG] inventory cursor: tab:${this.tab} slot-select pending:${this.pendingItemId} target:${target}`);
      return;
    }
    const highlighted = this.highlightedItemId(state) ?? 'empty';
    const where = this.region === CursorRegion.GRID
      ? `grid:${this.cursorCellIndex()}/${this.gridCells(state).length - 1}`
      : `${this.region}:${this.regionCol()}`;
    console.log(`[DEBUG] inventory cursor: tab:${this.tab} mode:${this.mode} highlighted:${highlighted} ${where}`);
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
      if (slots[i] && !state.inventory.some((s) => s?.itemId === slots[i])) {
        slots[i] = null;
        changed = true;
      }
    }
    if (changed) {
      gameStore.setState({ equippedSlots: slots });
    }
    if (state.equippedArmor && !state.inventory.some((s) => s?.itemId === state.equippedArmor)) {
      gameStore.getState().unequipArmor();
    }
    if (state.equippedShoes && !state.inventory.some((s) => s?.itemId === state.equippedShoes)) {
      gameStore.getState().unequipShoes();
    }
    /*
     * A dropped backpack is gone whether or not capacity allows it, so this clears the
     * slot directly rather than going through the guarded unequipBackpack action.
     */
    if (state.equippedBackpack && !state.inventory.some((s) => s?.itemId === state.equippedBackpack)) {
      gameStore.setState({ equippedBackpack: null });
    }
  }

  /** Rebuilds the overlay for whichever tab is active. */
  private render() {
    this.syncGlobalKeyHint();
    switch (this.tab) {
      case InventoryTab.PLAYER: this.renderPlayerTab(); return;
      // TODO-HUMAN: the journal is a placeholder (the monster list is the Monsterdex tab's). Only
      // the unlock is implemented — see `TABS.unlockedBy`.
      case InventoryTab.JOURNAL: this.renderStubTab('Journal'); return;
      case InventoryTab.MONSTERDEX: this.renderMonsterdexTab(); return;
      case InventoryTab.INVENTORY: this.renderInventoryTab(); return;
    }
  }

  /**
   * The tab strip. Every tab shows its icon; only the active one expands its text label and
   * takes the lit background, so the strip stays narrow and the current page is unmistakable.
   * Widths follow the tab count.
   *
   * The Q/E keycaps hang off the two ends, overlapping the outermost tabs in the direction
   * each key travels — they are the strip's only affordance, since Q/E do nothing else in
   * this menu and the tabs aren't clickable. Unlike a menu entry's cap these are always
   * visible: the keys are live on every tab, not just a selected one.
   */
  private renderTabBar(): string {
    const tabs = this.visibleTabs().map(({ tab, label, icon }) => {
      const cls = 'inv-tab' + (tab === this.tab ? ' active' : '');
      return `<div class="${cls}">${icon()}<span class="inv-tab__label">${label}</span></div>`;
    }).join('');
    /*
     * The Q/E caps are siblings of the strip rather than badges positioned over its ends: they
     * label the strip as a whole, and an overlapping cap covered the very tab it was pointing at.
     * So each sits just past its end of the run of tabs, which is what makes them read as "one more
     * this way" rather than as chrome pinned to the frame's edge.
     */
    const scrollLeft = keycapHtml(Action.SLOT_LEFT, { placement: KeycapPlacement.STATIC, small: true });
    const scrollRight = keycapHtml(Action.SLOT_RIGHT, { placement: KeycapPlacement.STATIC, small: true });
    /*
     * The group is what the caps are positioned against, and it exists because the strip itself
     * clips: a cap inside the strip would be cut off by the very overflow rule that lets the tabs
     * slide. So the group shrink-wraps the strip, the caps hang off its two outer edges, and the
     * group's left edge is what gets flushed to the frame's.
     */
    return '<div class="inv-tab-bar"><div class="inv-tab-group">'
      + scrollLeft
      + `<div class="inv-tab-strip"><div class="inv-tab-track">${tabs}</div></div>`
      + scrollRight
      + '</div></div>';
  }

  /**
   * Scrolls the active tab into view. Every tab carries its full label now, so the strip can grow
   * wider than the frame; rather than shrinking the tabs (which would make the labels the first
   * thing to go), the strip clips and slides, hiding whichever end the cursor has walked away from.
   *
   * **It moves only as far as the active tab needs**, from wherever it was left: a tab past the
   * right edge is brought in flush with it, a tab past the left edge flush with that, and a tab
   * already in view moves nothing. So walking right reveals tabs at the right edge and hides the
   * leftmost, walking back left does the reverse, and wrapping from the last tab to the first
   * slides the strip straight back to 0.
   *
   * Needs measurement, so it runs after the markup lands — the same reason `syncPaneScroll` does.
   */
  private syncTabScroll() {
    const strip = this.overlay.querySelector('.inv-tab-strip') as HTMLElement | null;
    const active = this.overlay.querySelector('.inv-tab.active') as HTMLElement | null;
    if (!strip || !active) return;
    const view = strip.clientWidth;
    const left = active.offsetLeft;
    const right = left + active.offsetWidth;
    let scroll = this.tabScroll;
    if (right > scroll + view) scroll = right - view;
    if (left < scroll) scroll = left;
    this.tabScroll = Math.max(0, Math.min(scroll, strip.scrollWidth - view));
    strip.scrollLeft = this.tabScroll;
  }

  /**
   * Player tab: the portrait at full frame height on the left, a scrollable stat list on the
   * right. Nothing here is selectable — see the docblock.
   *
   * A static snapshot, and that is correct rather than a shortcut: opening the inventory freezes
   * the game loop, which is what ticks the buff and affliction timers, so nothing is counting
   * down while this panel is on screen. The times shown are exactly what will still be there on
   * closing.
   */
  private renderPlayerTab() {
    const state = gameStore.getState();
    const portrait = PLAYER_STANDING_PORTRAIT;

    const healthFraction = state.maxHealth > 0 ? state.health / state.maxHealth : 0;
    const healthBoost =
      state.getArmorMultiplier(StatMultiplier.HEALTH) * playerBuffs.multiplier(StatMultiplier.HEALTH);

    /*
     * Stamina is read off the player's own pool rather than the store: it is transient by
     * design and deliberately never persisted, so there is nothing in `gameStore` to read.
     */
    const pool = player.stamina;
    const staminaMax = pool?.max ?? 0;
    const staminaNow = pool ? pool.fraction * staminaMax : 0;
    const staminaFraction = pool ? pool.fraction : 0;
    const staminaBoost = playerBuffs.staminaMaxMultiplier;

    /*
     * Hunger, straight from the store — the reverse of stamina above, and the reason both are worth
     * a row: one is transient and never saved, the other is the only meter that survives a reload.
     * A static row is correct here, as it is for the buffs: the game loop is frozen while this tab is
     * open, so nothing it shows can change under the player. Passed `NEUTRAL_MULTIPLIER` because
     * nothing boosts the hunger ceiling, so the badge would never render anyway.
     */
    const hungerFraction = state.maxHunger > 0 ? state.hunger / state.maxHunger : 0;

    const attackMultiplier =
      state.getArmorMultiplier(StatMultiplier.ATTACK) * playerBuffs.multiplier(StatMultiplier.ATTACK);
    const speedMultiplier =
      state.getArmorMultiplier(StatMultiplier.SPEED) * playerBuffs.multiplier(StatMultiplier.SPEED);

    /*
     * The status row under the meters is the stat card's own — buffs, then afflictions, the same
     * cells in the same order — so this tab reads as the HUD card enlarged. Afflictions appear only
     * there: a debuff is damage over time and never a stat multiplier, so it would not show up in
     * Attack or Speed at all. The named table further down is the one thing the card has no room
     * for — what each buff is called and how many seconds it has left.
     */
    const buffs = playerBuffs.active;
    const statusHtml = statusRowHtml(buffs, playerDebuffs.active, 'ui-status-row--meter-aligned inv-status-row');
    const buffsHtml = buffs.length > 0
      ? `<div class="inv-buffs"><div class="stat-label">Buffs</div>${buffTableHtml(buffs)}</div>`
      : '';

    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--player">
          <div class="inv-portrait-col">
            <img class="inv-portrait-large" src="${portrait}" alt="player" />
          </div>
          <div class="inv-stat-col">
            <div class="inv-stat-scroll inv-scroll-pane">
              ${this.statMeterRowHtml(StatMeterKind.HEALTH, staminaLabel(state.health, state.maxHealth), healthFraction, healthBoost)}
              ${this.statMeterRowHtml(StatMeterKind.HUNGER, staminaLabel(state.hunger, state.maxHunger), hungerFraction, NEUTRAL_MULTIPLIER)}
              ${this.statMeterRowHtml(StatMeterKind.STAMINA, staminaLabel(staminaNow, staminaMax), staminaFraction, staminaBoost)}
              ${statusHtml}
              ${this.statValueHtml('Attack', formatMultiplier(attackMultiplier))}
              ${this.statValueHtml('Speed', formatMultiplier(speedMultiplier))}
              ${buffsHtml}
            </div>
            <div class="inv-scroll-indicator"><span class="up">▲</span><span class="down">▼</span></div>
          </div>
        </div>
      </div>
    `;

    this.hideItemTooltip();
    this.actionPopup.hide();
    this.syncTabScroll();
    this.syncPaneScroll();
  }

  /**
   * Monsterdex tab: one read-only card per enemy type killed, top to bottom in the order of first
   * kill — exactly the stored order, which is append-only, so nothing here sorts. Nothing is
   * selectable, so there is no cursor and no highlighted card; UP/DOWN only scroll.
   *
   * Every card's art comes off its type def: `portrait` (an empty square of the same size when a
   * type has none yet, so the cards line up) and the boss skull whenever `boss` is declared.
   */
  private renderMonsterdexTab() {
    const discovered = gameStore.getState().discoveredEnemies ?? [];
    const cards = discovered.map((type) => {
      const def = ENEMY_TYPES[type];
      const portrait = def.portrait
        ? `<img src="${resolveAssetPath(def.portrait)}" alt="" />`
        : '';
      const skull = def.boss
        ? `<div class="inv-dex-skull">${spriteIconHtml(DEX_BOSS_ICON_FRAME)}</div>`
        : '';
      return `
        <div class="ui-panel--nested inv-dex-card">
          <div class="inv-dex-portrait">${portrait}</div>
          <div class="inv-dex-text">
            <div class="ui-panel-title">${def.name}</div>
            <div class="inv-dex-desc">${def.description}</div>
          </div>
          ${skull}
        </div>`;
    }).join('');
    const body = cards || '<div class="ui-panel-content inv-dex-empty">No monsters recorded yet.</div>';

    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--player inv-frame--dex">
          <div class="inv-dex-scroll inv-scroll-pane">${body}</div>
          <div class="inv-scroll-indicator"><span class="up">▲</span><span class="down">▼</span></div>
        </div>
      </div>
    `;

    this.hideItemTooltip();
    this.actionPopup.hide();
    this.syncTabScroll();
    this.syncPaneScroll();
  }

  /**
   * A placeholder page for an unlocked-but-unbuilt tab (Map, Journal).
   *
   * It exists so the *unlock* is testable and shippable ahead of the content: reaching the tab is
   * the feature delivered here, and an empty frame saying so is more honest than a chip that
   * silently shows the inventory. Nothing on it is selectable, so it needs no cursor context —
   * `update` returns early on these tabs, leaving Q/E and BACK with the menu.
   */
  private renderStubTab(title: string) {
    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--player">
          <div class="ui-panel ui-panel--inner inv-stub">
            <div class="ui-panel-title">${title}</div>
            <div class="ui-panel-content">Not yet available.</div>
          </div>
        </div>
      </div>
    `;

    this.hideItemTooltip();
    this.actionPopup.hide();
    this.syncTabScroll();
  }

  /**
   * One meter row: the stat card's own icon-and-bar meter (StatMeter.ts), an optional boost badge
   * over the bar's top-left, and the raw `95/100` after it. The icon is the label — the same one
   * the HUD card uses, so the two screens name each meter identically. The badge is only drawn
   * when the stat is actually boosted, so a neutral 1 renders nothing rather than a noise-adding
   * `+0%`.
   */
  private statMeterRowHtml(kind: StatMeterKind, value: string, fraction: number, multiplier: number): string {
    const boosted = multiplier !== NEUTRAL_MULTIPLIER;
    return `
      <div class="inv-stat-row inv-stat-row--meter">
        ${statMeterHtml(kind, {
          fraction,
          fillClass: boosted ? 'boosted' : '',
          barExtraHtml: boosted ? `<div class="stat-boost">${formatBoostPercent(multiplier)}</div>` : '',
          trailingHtml: `<div class="stat-value">${value}</div>`,
        })}
      </div>`;
  }

  /** One plain stat row: a label and a value, full width and left-aligned. */
  private statValueHtml(label: string, value: string): string {
    return `
      <div class="inv-stat-row">
        <div class="stat-label">${label}</div>
        <div class="stat-value stat-value--wide">${value}</div>
      </div>`;
  }

  /**
   * Applies the active tab's pane scroll after the markup lands, and shows the `▲ ▼` marks only
   * when the pane genuinely overflows. Both need measurement, so neither can be decided while
   * building the HTML string. A tab opts in by marking its pane `.inv-scroll-pane` beside one
   * `.inv-scroll-indicator`.
   */
  private syncPaneScroll() {
    const pane = this.overlay.querySelector('.inv-scroll-pane') as HTMLElement | null;
    const indicator = this.overlay.querySelector('.inv-scroll-indicator') as HTMLElement | null;
    if (!pane || !indicator) return;
    const overflow = pane.scrollHeight - pane.clientHeight;
    this.paneScroll = Math.max(0, Math.min(this.paneScroll, Math.max(0, overflow)));
    pane.scrollTop = this.paneScroll;
    indicator.style.display = overflow > 0 ? 'flex' : 'none';
  }

  /** Inventory tab: the item grid with its scrollbar, then the portrait and the two slot rows. */
  private renderInventoryTab() {
    const state = gameStore.getState();
    const totalRows = this.getTotalRows();
    /*
     * Shrinking capacity (unequipping a backpack) can leave the viewport scrolled past
     * the last real row, which would render nothing but void cells. Pull it back in.
     */
    this.scrollOffset = Math.max(0, Math.min(this.scrollOffset, totalRows - VISIBLE_ROWS));

    this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--grid">
          <div class="inv-grid-section">
            ${this.gridHtml(state)}
            ${this.scrollbarHtml(totalRows)}
            ${this.capacityHtml(state)}
          </div>
        </div>
        <div class="inv-frame inv-frame--gear">
          <div class="inv-player-section">
            <img class="inv-portrait-small" src="${PLAYER_STANDING_PORTRAIT}" alt="player" />
            ${this.armorRowHtml(state)}
            ${this.weaponRowHtml(state)}
          </div>
        </div>
      </div>
    `;

    this.syncTabScroll();
    this.syncFloaters(state);
  }

  /**
   * Whether a cell is dimmed — the one rule behind every greyed-out thing on this tab.
   *
   * In DEFAULT nothing is dimmed: the cursor is free, so the whole page is live. In either action
   * mode only the cells the keys can still affect stay bright — the focused cell, plus (in
   * SLOT_SELECT) the destination it is about to fly to. Expressed as one predicate rather than a
   * `dimmed` class per row, because opacity applies to a subtree: a dimmed row cannot host a
   * bright child, and the destination slot has to stay readable inside a frozen row.
   */
  private isDimmed(region: CursorRegion, col: number): boolean {
    if (this.mode === InventoryMode.DEFAULT) return false;
    // The cell the cursor is frozen on. Called for slot rows only — a grid cell has a row as
    // well as a column, so `gridHtml` decides its own.
    if (region === this.region && col === this.regionCol()) return false;
    if (this.mode !== InventoryMode.SLOT_SELECT) return true;
    // The destination the pending item is headed for.
    const destRegion = this.slotRow === SlotRow.ARMOR ? CursorRegion.ARMOR : CursorRegion.SLOT_BAR;
    const destCol = this.slotRow === SlotRow.ARMOR ? this.armorCursor : this.slotCursor;
    return !(region === destRegion && col === destCol);
  }

  /** The grid recess and its `VISIBLE_ROWS` × `GRID_COLS` window onto the inventory. */
  private gridHtml(state: ReturnType<typeof gameStore.getState>): string {
    // Built once per frame rather than per cell — it is the same list for the whole grid, and it
    // is what decides both the drawn order and how many cells there are.
    const cells = this.gridCells(state);
    let html = '<div class="inv-grid-panel"><div class="inv-grid">';
    for (let visRow = 0; visRow < VISIBLE_ROWS; visRow++) {
      const row = visRow + this.scrollOffset;
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = row * GRID_COLS + col;
        // Past the last drawn cell there is no slot at all — keep an empty div for grid layout,
        // but without the slot-box background so it reads as unavailable rather than as free room.
        if (idx >= cells.length) {
          html += voidCellHtml();
          continue;
        }
        const isCursor = this.region === CursorRegion.GRID
          && row === this.cursorRow && col === this.cursorCol;
        // Only the cursor's own row can be dimmed by column, so an off-cursor row is dimmed
        // wholesale in the action modes.
        html += itemCellHtml(cells[idx].slot, {
          cursor: isCursor,
          dimmed: !isCursor && this.mode !== InventoryMode.DEFAULT,
          // Free room the cursor deliberately can't reach — still drawn, so the player can see the
          // space they have. See the block above `occupiedCellIndices`.
          className: cells[idx].slot ? '' : 'inv-cell--inactive',
        });
      }
    }
    return html + '</div></div>';
  }

  /**
   * `18/24` over the grid's bottom-right corner — how full the pack is.
   *
   * It exists because the cursor no longer walks the empty tail of the grid, so scrolling to the
   * bottom to count the spare boxes is no longer how the player learns their capacity.
   *
   * Counted off the **store**, not off the drawn cells: equipping moves nothing, so a worn suit is
   * still filling one of the pack's slots even though it is drawn in its gear slot rather than in
   * the grid. Deriving it from the grid instead shrank *both* numbers by whatever was equipped and
   * reported a capacity the backpack never had.
   */
  private capacityHtml(state: ReturnType<typeof gameStore.getState>): string {
    const capacity = state.getInventoryCapacity();
    const used = state.inventory.slice(0, capacity).filter(Boolean).length;
    return `<div class="inv-capacity">${used}/${capacity}</div>`;
  }

  /**
   * The decorative scrollbar beside the grid: a recessed track with a thumb sized and offset by
   * the visible window. Deliberately not clickable — the grid scrolls by cursor position, and a
   * draggable bar would be a second, disagreeing way to move the viewport.
   */
  private scrollbarHtml(totalRows: number): string {
    const thumbPct = (VISIBLE_ROWS / totalRows) * 100;
    const offsetPct = (this.scrollOffset / totalRows) * 100;
    return '<div class="inv-scrollbar">'
      + `<div class="inv-scrollbar__thumb" style="height:${thumbPct}%;top:${offsetPct}%"></div>`
      + '</div>';
  }

  /**
   * The headgear, vest, boot, and backpack slots. Highlighted only when the cursor is actually on
   * one, or when it is a pending gear equip's destination — see `isDimmed`.
   */
  private armorRowHtml(state: ReturnType<typeof gameStore.getState>): string {
    let html = '<div class="inv-slot-row inv-armor-row">';
    EQUIPMENT_SLOTS.forEach((gearSlot, i) => {
      const equipped = equippedInSlot(state, gearSlot);
      const silhouette = GEAR_SLOT_SILHOUETTES[gearSlot];
      const def = equipped ? ITEM_REGISTRY[equipped] : undefined;
      const inner = def ? slotIconHtml(def) + slotRarityHtml(def) : `<div class="${silhouette}"></div>`;
      html += `<div class="${this.slotEntryClass(CursorRegion.ARMOR, i, 'gear-slot')}">${inner}</div>`;
    });
    return html + '</div>';
  }

  /** The weapon slot bar, highlighted on the same rule as the armor row. */
  private weaponRowHtml(state: ReturnType<typeof gameStore.getState>): string {
    const { equippedSlots } = state;
    let html = '<div class="inv-slot-row">';
    for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
      const itemId = equippedSlots[i];
      const cls = this.slotEntryClass(CursorRegion.SLOT_BAR, i);
      if (!itemId) {
        html += `<div class="${cls}">${slotKeyHtml(i + 1)}</div>`;
        continue;
      }
      const def = ITEM_REGISTRY[itemId];
      const count = equippedSlotCount(state, itemId);
      const qtyBadge = count !== null ? slotQtyHtml(count) : '';
      html += `<div class="${cls}">${slotKeyHtml(i + 1)}${slotIconHtml(def)}${slotRarityHtml(def)}${qtyBadge}</div>`;
    }
    return html + '</div>';
  }

  /**
   * One slot entry's classes. `cursor` is where the cursor is; `destination` is a pending equip's
   * target, which reads as the cursor because in SLOT_SELECT that is exactly what the arrows are
   * driving. Both take the lit slot art, so there is never more than one highlight on screen.
   */
  private slotEntryClass(region: CursorRegion, col: number, extra = ''): string {
    const isCursor = this.mode === InventoryMode.DEFAULT
      ? this.region === region && this.regionCol() === col
      : false;
    const destRegion = this.slotRow === SlotRow.ARMOR ? CursorRegion.ARMOR : CursorRegion.SLOT_BAR;
    const destCol = this.slotRow === SlotRow.ARMOR ? this.armorCursor : this.slotCursor;
    const isDestination = this.mode === InventoryMode.SLOT_SELECT
      && region === destRegion && col === destCol;
    // ITEM_ACTION keeps the frozen cell marked, so the popup clearly belongs to it.
    const isFrozen = this.mode === InventoryMode.ITEM_ACTION
      && this.region === region && this.regionCol() === col;
    return ['inv-slot-entry slot-cell', extra,
      isCursor || isDestination || isFrozen ? 'cursor slot-cell--lit' : '',
      isDestination ? 'destination' : '',
      this.isDimmed(region, col) ? 'dimmed' : '',
    ].filter(Boolean).join(' ');
  }

  /**
   * Points the two anchored floaters at the highlighted cell, and shows at most one of them.
   *
   * Must run after `innerHTML`, since the anchor is a freshly-built cell — which is also why the
   * floaters live outside the overlay rather than inside it: a child would be destroyed on every
   * render, and would be clipped to the frame it is meant to overflow.
   */
  private syncFloaters(state: ReturnType<typeof gameStore.getState>) {
    // Whichever region the cursor is in, its cell carries `.cursor` — so one selector covers a
    // grid cell, an armor slot and a weapon slot.
    const cell = this.overlay.querySelector('.cursor') as HTMLElement | null;
    if (!cell) {
      this.hideItemTooltip();
      this.actionPopup.hide();
      return;
    }
    const anchor = cell.getBoundingClientRect();

    if (this.mode === InventoryMode.DEFAULT) {
      this.actionPopup.hide();
      const itemId = this.highlightedItemId(state);
      const def = itemId ? ITEM_REGISTRY[itemId] : undefined;
      if (def) {
        /*
         * The countdown is keyed on *what* is highlighted, not on the fact that a key was pressed:
         * walking onto a different cell restarts it, while re-rendering in place (a stack shrinking,
         * a window resize) does not, so the fade can't be held off by anything but a real move.
         */
        const key = `${this.region}:${this.cursorRow}:${this.regionCol()}:${itemId}`;
        if (key !== this.tooltipKey) {
          this.tooltipKey = key;
          this.tooltipShownAt = performance.now();
        }
        this.itemTooltip.setFaded(performance.now() - this.tooltipShownAt > TOOLTIP_LIFETIME_MS);
        this.itemTooltip.show(anchor, itemDetailHtml(def));
      } else {
        // An empty cell isn't "the same item still highlighted", so it releases the key too.
        this.hideItemTooltip();
      }
      return;
    }

    this.hideItemTooltip();
    this.actionPopup.show(anchor, this.actionPopupHtml(state));
  }

  /**
   * The only way the item tooltip goes away, so every path that drops it also forgets which cell it
   * was timing. That's what makes it come back at full opacity — closing the menu, stepping into an
   * item action, or passing over an empty cell all restart the countdown on the next item shown.
   */
  private hideItemTooltip() {
    this.tooltipKey = null;
    this.itemTooltip.setFaded(false);
    this.itemTooltip.hide();
  }

  /**
   * The keys live in the current mode, spelled out where the tooltip was. Only the actions that
   * apply are listed, mirroring the guards in `updateItemAction` — a non-consumable shows no
   * Consume line, an undroppable item no Drop line, and a slot in the player section offers
   * Unequip alone.
   */
  private actionPopupHtml(state: ReturnType<typeof gameStore.getState>): string {
    const entries: { action: Action; label: string }[] = [];

    if (this.mode === InventoryMode.ITEM_ACTION && this.region !== CursorRegion.GRID) {
      entries.push({ action: Action.ATTACK, label: 'Unequip' });
    } else if (this.mode === InventoryMode.ITEM_ACTION) {
      const itemId = this.highlightedItemId(state);
      const def = itemId ? ITEM_REGISTRY[itemId] : undefined;
      if (def?.consumable) entries.push({ action: Action.CONSUME, label: 'Consume' });
      if (def) entries.push({ action: Action.ATTACK, label: 'Equip' });
      if (def?.droppable) entries.push({ action: Action.INVENTORY_OPEN, label: 'Drop' });
    } else {
      // "Replace" rather than "Select" once the destination already holds something, so the
      // press never silently overwrites gear the player forgot was there.
      const occupied = this.slotRow === SlotRow.ARMOR
        ? !!equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor])
        : !!state.equippedSlots[this.slotCursor];
      entries.push({ action: Action.ATTACK, label: occupied ? 'Replace' : 'Select' });
    }
    entries.push({ action: Action.BACK, label: 'Cancel' });

    return entries.map(({ action, label }) =>
      '<div class="inv-action-popup__row">'
      + keycapHtml(action, { placement: KeycapPlacement.STATIC, small: true })
      + `<span class="inv-action-popup__label">${label}</span>`
      + '</div>').join('');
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
        gap: ${uiPx(16)};
        font-family: var(--font-game);
        color: var(--ui-text);
        image-rendering: pixelated;
      }
      /*
       * Stretch, so the tab bar spans the frame's full width and can flush its tabs to the frame's
       * right edge. No gap: the tabs sit directly on the frame's top edge like browser tabs, which
       * is what makes them read as belonging to the panel rather than floating above it.
       */
      .inv-content {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 0;
      }
      /*
       * A bordered rectangle a tab renders into. It owns the background and the border;
       * everything inside floats on it with no surface of its own. Its width is fixed (see
       * FRAME_WIDTH_U) so the overlay can't resize when the tab changes, and each variant
       * below states its own height — the inventory tab is TWO of these stacked, the player
       * tab one.
       */
      .inv-frame {
        box-sizing: content-box;
        width: ${uiPx(FRAME_WIDTH_U)};
        display: flex;
        flex-direction: column;
        /* flex-start, not center: the armor row and the slot bar have to line up with the grid's
           left edge, and the two rows are different widths. */
        align-items: flex-start;
        gap: ${uiPx(SECTION_GAP_U)};
        padding: ${uiPx(SECTION_GAP_U)};
        background: var(--ui-panel) ${UI_BG_TILE};${UI_BG_TILE_PROPS}
        border: var(--ui-line-2) solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 var(--ui-line) var(--ui-border),
          inset 0 var(--ui-line) 0 var(--ui-border-light);
      }
      /*
       * The inventory tab's two frames: the grid box, then the gear box below it. Two surfaces
       * rather than one is what keeps "what I am carrying" and "what I have on" from reading as
       * one continuous matrix of cells. Only the first sits under the tab strip, so only it
       * suppresses the gap the strip would otherwise leave.
       */
      .inv-frame--grid {
        height: ${uiPx(GRID_PANEL_HEIGHT_U)};
      }
      .inv-frame--gear {
        height: ${uiPx(SMALL_PORTRAIT_HEIGHT_U)};
        margin-top: ${uiPx(FRAME_SPLIT_GAP_U)};
      }
      /* The player tab is two columns instead of stacked rows, and shorter — see
         PLAYER_FRAME_HEIGHT_U. */
      .inv-frame--player {
        flex-direction: row;
        align-items: stretch;
        height: ${uiPx(PLAYER_FRAME_HEIGHT_U)};
        /*
         * The overlay centers its content vertically, so a shorter tab would otherwise drift *up*
         * and drag the tab strip with it. This reserves the height the player tab gives up against
         * the inventory tab's two frames as empty space below, keeping the content box the same
         * size on both — so the tabs and the top edge hold still and only the bottom edge moves.
         * The two hairlines are the second frame's top and bottom borders, which the player tab
         * doesn't have.
         */
        margin-bottom: calc(${uiPx(INVENTORY_TAB_HEIGHT_U - (PLAYER_FRAME_HEIGHT_U + FRAME_PADDING_HEIGHT_U))} + var(--ui-line-2) * 2);
      }
      /* Grid plus its scrollbar, side by side. Relative so the capacity readout can hang over the
         grid's bottom-right corner. */
      .inv-grid-section {
        position: relative;
        display: flex;
        flex-direction: row;
        align-items: stretch;
        gap: ${uiPx(SECTION_GAP_U)};
      }
      /*
       * Free room the cursor can't reach: still a visible slot box, just recessed and drained of
       * contrast, so it reads as "space you have" rather than "something you can act on".
       */
      .inv-cell--inactive {
        opacity: 0.45;
        filter: saturate(0.4);
      }
      /*
       * How full the pack is, sitting *over* the grid's bottom-right corner and reaching across the
       * scrollbar — it labels the whole grid rather than belonging to any one cell, and the corner
       * is the one place no cell's contents are ever hidden by it.
       *
       * The negative offsets hang it past the frame's own padding and border (about 8u of each edge), so
       * it straddles the bottom-right corner rather than sitting inside it — a badge pinned *on*
       * the box reads as a label for the panel, where the same chip tucked inside reads as one more
       * thing in the grid.
       */
      .inv-capacity {
        position: absolute;
        right: ${uiPx(-10)};
        bottom: ${uiPx(-22)};
        padding: ${uiPx(1)} ${uiPx(5)};
        font-size: var(--ui-font-caption);
        letter-spacing: 0.08em;
        color: var(--ui-text-accent);
        background: var(--ui-panel-dark);
        border: var(--ui-line) solid var(--ui-border-dark);
        pointer-events: none;
      }
      /*
       * Portrait beside two rows of slots, the portrait spanning both — one 1:2 figure rather
       * than a copy per row, so the armor a player is wearing is shown next to the slots that
       * hold it.
       */
      .inv-player-section {
        display: grid;
        /* Slots first, portrait second — the rows read left to right off the grid above them, and
           the figure closes the block on the right. */
        grid-template-columns: auto ${uiPx(SMALL_PORTRAIT_WIDTH_U)};
        grid-template-rows: ${uiPx(CELL_SIZE_U)} ${uiPx(CELL_SIZE_U)};
        column-gap: ${uiPx(SECTION_GAP_U)};
        row-gap: ${uiPx(CELL_GAP_U)};
        /*
         * Indented by the grid recess's own border + padding, so the slot boxes line up with the
         * grid *cells* rather than with the panel that contains them — the cells are what the eye
         * follows down the column.
         */
        margin-left: ${uiPx(GRID_PANEL_CHROME_U)};
      }
      .inv-portrait-small {
        grid-column: 2;
        grid-row: 1 / span 2;
        width: ${uiPx(SMALL_PORTRAIT_WIDTH_U)};
        height: ${uiPx(SMALL_PORTRAIT_HEIGHT_U)};
        object-fit: contain;
        image-rendering: pixelated;
      }
      /*
       * The tab strip. Deliberately *unchromed*: no background, no border, no bar behind the tabs —
       * the tabs are the only thing there, so a container added a second rectangle above the frame
       * and made the strip read as a panel of its own.
       *
       * Full width and left-justified, so the tabs are flush with the frame's top-left corner and
       * the whole thing reads as one window rather than two stacked shapes.
       */
      .inv-tab-bar {
        /*
         * Exactly the frame's width, never wider. .inv-content shrink-wraps its widest child, so a
         * bar sized by its tabs used to widen the whole overlay and leave the strip hanging past the
         * frame's right edge with nothing clipped. Zero width + a 100% minimum takes the content
         * box's width without contributing to it, which is what lets the strip clip.
         */
        width: 0;
        min-width: 100%;
        display: flex;
        flex-direction: row;
        align-items: flex-end;
        justify-content: flex-start;
      }
      /*
       * Shrink-wraps the strip and anchors the two keycaps — see renderTabBar(). Its left edge is
       * the frame's left edge, so the Q cap hangs just outside the frame.
       */
      .inv-tab-group {
        position: relative;
        display: flex;
        min-width: 0;
      }
      /*
       * The caps sit *entirely* outside the strip — right:100% and left:100% put them past its
       * edges rather than overlapping them. An overlapping badge covered the very tab it pointed
       * at, and these label the strip as a whole rather than any one tab. Absolute here, which
       * overrides the in-flow STATIC placement they are rendered with.
       */
      .inv-tab-group > .ui-keycap {
        position: absolute;
        top: 50%;
        bottom: auto;
        transform: translateY(-50%);
      }
      .inv-tab-group > .ui-keycap:first-child {
        right: 100%;
        left: auto;
        margin-right: ${uiPx(6)};
      }
      .inv-tab-group > .ui-keycap:last-child {
        left: 100%;
        right: auto;
        margin-left: ${uiPx(6)};
      }
      /*
       * Clips the tabs, and slides — see syncTabScroll(). Every tab keeps its full label and icon,
       * so with enough tabs the strip outgrows the frame; sliding hides whichever end the cursor
       * has walked away from, where shrinking would eat the labels the tabs exist to show. A
       * shrinkable flex item, so it takes only the width it needs and gives it back under pressure.
       */
      .inv-tab-strip {
        /* Relative so each tab's offsetLeft is measured from the strip — see syncTabScroll(). */
        position: relative;
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
      }
      .inv-tab-track {
        display: flex;
        flex-direction: row;
        width: max-content;
      }
      /* No gap at all, and adjacent borders overlapped into a single hairline divider. */
      .inv-tab-track > .inv-tab + .inv-tab {
        margin-left: calc(var(--ui-line-2) * -1);
      }
      /*
       * One tab chip. Carries its own chrome now that the bar has none, and no corner marks: the
       * active tab is already the lit one of two, so brackets on top of that was a third signal for
       * the same fact — and they framed the label in a box that looked like a text field.
       *
       * Widths are content-driven, because every tab always shows its label.
       */
      .inv-tab {
        box-sizing: border-box;
        flex: none;
        display: flex;
        align-items: center;
        gap: ${uiPx(6)};
        padding: ${uiPx(6)} ${uiPx(10)};
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        white-space: nowrap;
        color: var(--ui-text-muted);
        background: var(--ui-panel-dark);
        border: var(--ui-line-2) solid var(--ui-border-dark);
        /* No bottom border: the chip sits flush on the frame's top border, which supplies it. */
        border-bottom: none;
        box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
        user-select: none;
      }
      .inv-tab__icon {
        width: ${uiPx(20)};
        height: ${uiPx(20)};
        flex: none;
        image-rendering: pixelated;
        opacity: 0.55;
      }
      .inv-tab.active .inv-tab__icon {
        opacity: 1;
      }
      /*
       * Stand-in for a chip with no art yet: the label's initial, sized and dimmed exactly like a
       * real icon so the strip's metrics don't shift when the art lands. TODO-HUMAN-ADD-ART.
       */
      .inv-tab__icon--glyph {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: var(--ui-font-caption);
        line-height: 1;
      }
      /* The placeholder page behind a gated tab — see renderStubTab. */
      .inv-stub {
        margin: auto;
        text-align: center;
      }
      /* The active tab lifts out of the strip like a browser tab: lit fill and accent text. */
      .inv-tab.active {
        color: var(--ui-text-accent-light);
        background: var(--ui-panel);
        box-shadow:
          inset 0 0 0 var(--ui-line) var(--ui-border),
          inset 0 var(--ui-line-2) 0 var(--ui-border-light);
      }
      /*
       * The grid recess, its cells, the cursor frame over one, and the .dimmed treatment now live
       * in components/ItemGrid.ts — the chest overlay draws the same matrix, and src/ui/ forbids
       * it importing this surface. The slot box itself — ring, icon, rarity, count — is
       * components/SlotCell.ts, which the weapon and gear rows below use too.
       */
      /*
       * The decorative scrollbar: a recess exactly as tall as the grid, with a thumb reporting
       * the visible window. Not clickable — see scrollbarHtml().
       */
      .inv-scrollbar {
        position: relative;
        width: ${uiPx(SCROLLBAR_WIDTH_U)};
        height: ${uiPx(GRID_PANEL_HEIGHT_U)};
        background: ${UI_THEME.inventoryRecess};
        border: var(--ui-line) solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
      }
      .inv-scrollbar__thumb {
        position: absolute;
        left: 0;
        right: 0;
        min-height: ${uiPx(10)};
        background: var(--ui-border-light);
      }
      .inv-slot-row {
        display: flex;
        flex-direction: row;
        gap: ${uiPx(CELL_GAP_U)};
      }
      /* ═══ Player tab ═══ */
      .inv-portrait-col {
        flex: 0 0 ${PLAYER_TAB_PORTRAIT_PCT}%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${UI_THEME.inventoryRecess};
        border: var(--ui-line-2) solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
      }
      .inv-portrait-large {
        max-width: 100%;
        max-height: 100%;
        image-rendering: pixelated;
      }
      /* Relative so the scroll marks hang in its bottom-right corner. */
      .inv-stat-col {
        position: relative;
        flex: 1;
        min-width: 0;
      }
      /*
       * The scrollable stat list. Arrow keys drive scrollTop from update(); the native
       * scrollbar is hidden because the ▲▼ marks are the affordance and a browser bar would
       * be the only non-pixel chrome on screen.
       */
      .inv-stat-scroll {
        height: 100%;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        padding: 0 ${uiPx(10)};
      }
      /* Each stat is its own full-width row, left-aligned. */
      .inv-stat-row {
        display: flex;
        align-items: center;
        gap: ${uiPx(8)};
        /* Leaves room for the boost badge, which overlays the space above the bar. */
        margin-top: ${uiPx(12)};
      }
      .stat-label {
        font-size: var(--ui-font-body);
        color: var(--ui-text-accent);
        text-transform: uppercase;
        flex: none;
        width: ${uiPx(80)};
      }
      /*
       * Sits just above the track's left end. Taken out of flow entirely so it can't shift the
       * label, the bar, or the row height. Outlined to stay legible against the tiled panel.
       */
      .stat-boost {
        position: absolute;
        left: 0;
        bottom: 100%;
        font-size: var(--ui-font-caption);
        line-height: 1;
        color: var(--ui-text);
        text-shadow:
          calc(var(--ui-line) * -1) 0 black, 0 var(--ui-line) black,
          var(--ui-line) 0 black, 0 calc(var(--ui-line) * -1) black;
        white-space: nowrap;
        pointer-events: none;
      }
      /*
       * A meter row is the shared StatMeter, stretched across the row. Tighter than the text rows'
       * margin: the meter's icon already gives each meter its own height, and the boost badge fits
       * in the icon-height band above the bar.
       */
      .inv-stat-row--meter {
        margin-top: ${uiPx(6)};
      }
      .inv-stat-row--meter .ui-stat-meter {
        flex: 1;
      }
      .inv-stat-row--meter .stat-value {
        margin-left: ${uiPx(8)};
      }
      /* Clear of the icon, which overlaps the bar's first few pixels, and of the bar's outer ring. */
      .inv-stat-row--meter .stat-boost {
        left: ${uiPx(6)};
        bottom: calc(100% + ${uiPx(2)});
      }
      /*
       * A boosted bar gets a lit line along the top of its filled portion, so it reads from the bar
       * alone. The top edge only, not a full rim: the stamina bar's fill is a few px, and a rim took half
       * of it, washing the whole bar out to ivory.
       */
      .ui-stat-meter__fill.boosted {
        box-shadow: inset 0 var(--ui-line) 0 rgba(235, 236, 215, 0.85);
      }
      /* The stat card's status row, at the shared buff-cell size — this tab is the card enlarged. */
      .inv-status-row {
        margin-top: ${uiPx(8)};
        --buff-size: var(--ui-size-buff);
      }
      .stat-value {
        font-size: var(--ui-font-body);
        color: var(--ui-text-primary);
        flex: none;
        width: ${uiPx(76)};
        text-align: right;
      }
      /* A row with no bar has nothing to right-align against, so its value reads left. */
      .stat-value--wide {
        text-align: left;
        width: auto;
      }
      /*
       * A block, not a row: the heading takes a full line of its own and the table starts
       * underneath it, both flush left. The stat rows above put their label in a fixed column,
       * which is right when a bar has to line up beside it and wrong here.
       */
      .inv-buffs {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: ${uiPx(6)};
        margin-top: ${uiPx(12)};
        --buff-size: ${uiPx(26)};
      }
      /* Full-width heading: overrides the stat rows' fixed label column. */
      .inv-buffs .stat-label {
        width: 100%;
      }
      /* Shown only when the pane actually overflows — see syncPaneScroll. */
      .inv-scroll-indicator {
        position: absolute;
        right: ${uiPx(2)};
        bottom: 0;
        display: none;
        gap: ${uiPx(6)};
        font-size: var(--ui-font-caption);
        line-height: 1;
        color: var(--ui-text-dim);
        pointer-events: none;
        user-select: none;
      }
      /* ═══ Monsterdex tab ═══ */
      /* The player tab's frame and height, holding one full-width scroll pane instead of two
         columns. Relative so the scroll marks hang in its bottom-right corner. */
      .inv-frame--dex {
        position: relative;
        flex-direction: column;
      }
      /* The card list. Scrolled from update() like the stat pane, native bar hidden likewise. */
      .inv-dex-scroll {
        flex: 1;
        min-height: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        gap: ${uiPx(SECTION_GAP_U)};
      }
      .inv-dex-empty {
        margin: auto;
        color: var(--ui-text-dim);
      }
      /* One kill record: portrait, name over description, and the boss skull on the right. */
      .inv-dex-card {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: ${uiPx(10)};
        clip-path: ${pixelCorners(3)};
      }
      /* Always drawn, art or not, so a card with no profile pic yet still lines up with the rest. */
      .inv-dex-portrait {
        flex: 0 0 auto;
        width: ${uiPx(DEX_PORTRAIT_U)};
        height: ${uiPx(DEX_PORTRAIT_U)};
        background: var(--ui-inventory-recess);
        border: var(--ui-line-2) solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
      }
      .inv-dex-portrait img {
        display: block;
        width: 100%;
        height: 100%;
        image-rendering: pixelated;
      }
      .inv-dex-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: ${uiPx(4)};
      }
      .inv-dex-desc {
        font-size: var(--ui-font-caption);
        line-height: 1.3;
        color: var(--ui-text-primary);
      }
      /* The 9×9 skull at four UI units per art pixel — --ui-slot-art is a whole pixel at every
         scale step, so the art stays crisp. */
      .inv-dex-skull {
        flex: 0 0 auto;
        width: calc(var(--ui-slot-art) * 9);
        height: calc(var(--ui-slot-art) * 9);
      }
      /* ═══ Slot entries (weapon bar and armor row) ═══ */
      .inv-slot-entry {
        background-color: ${UI_THEME.inventoryCell};
      }
      /*
       * The cursor on a slot, and the only highlight this row ever gets — the bar used to mark the
       * live activeSlotIndex at all times, which read as a second cursor competing with the real
       * one. Lit slot art plus the brighter fill, matching a cursored grid cell.
       */
      .inv-slot-entry.cursor {
        background-color: ${UI_THEME.inventoryCellSelected};
      }
      /*
       * A pending equip's destination gets a rim on top, because there the arrows are choosing
       * *where the item lands* rather than what to inspect, and that deserves more weight than an
       * ordinary cursor.
       */
      .inv-slot-entry.destination::after {
        content: '';
        position: absolute;
        inset: ${uiPx(SLOT_ART_U)};
        border: var(--ui-line) solid var(--ui-border-highlight);
        pointer-events: none;
        z-index: 2;
      }
      /* Empty-slot hints: a helmet for headgear, a shield for the vest, a rucksack for the
         backpack. Also the player tab's own icon, which is why the mask isn't scoped to a slot. */
      .armor-silhouette,
      .headgear-silhouette,
      .backpack-silhouette {
        width: ${uiPx(26)};
        height: ${uiPx(28)};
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
      .headgear-silhouette {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 2a8 8 0 018 8v6h-4v-4a4 4 0 00-8 0v4H2v-6a8 8 0 018-8z'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M10 2a8 8 0 018 8v6h-4v-4a4 4 0 00-8 0v4H2v-6a8 8 0 018-8z'/%3E%3C/svg%3E");
      }
      .backpack-silhouette {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M7 0h6a3 3 0 013 3v1h1a3 3 0 013 3v12a3 3 0 01-3 3H3a3 3 0 01-3-3V7a3 3 0 013-3h1V3a3 3 0 013-3zm0 4h6V3H7v1zm-1 6h8v3H6v-3z'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'%3E%3Cpath d='M7 0h6a3 3 0 013 3v1h1a3 3 0 013 3v12a3 3 0 01-3 3H3a3 3 0 01-3-3V7a3 3 0 013-3h1V3a3 3 0 013-3zm0 4h6V3H7v1zm-1 6h8v3H6v-3z'/%3E%3C/svg%3E");
      }
      /* The tab chip's silhouette is an icon, not an empty-slot hint, so it keeps the icon size. */
      .inv-tab__icon.armor-silhouette {
        width: ${uiPx(20)};
        height: ${uiPx(20)};
        background-color: var(--ui-text-accent-light);
        opacity: 0.55;
      }
      .inv-tab.active .inv-tab__icon.armor-silhouette {
        opacity: 1;
      }
      /* ═══ Item tooltip / action popup content ═══ */
      .detail-name {
        font-size: var(--ui-font-heading);
        color: var(--ui-text);
        text-transform: uppercase;
        margin-bottom: ${uiPx(2)};
      }
      .detail-rarity {
        font-size: var(--ui-font-body);
        margin-bottom: ${uiPx(6)};
      }
      .detail-description {
        font-size: var(--ui-font-body);
        color: var(--ui-text-primary);
        margin-bottom: ${uiPx(4)};
        line-height: 1.3;
      }
      .detail-meta-divider {
        border-top: var(--ui-line) solid var(--ui-inner-line);
        margin: ${uiPx(6)} 0;
      }
      .detail-stat {
        font-size: var(--ui-font-body);
        color: var(--ui-text-muted);
      }
      /* The action popup is a list of key rows, so it is tighter than the text tooltip. */
      .inv-action-popup .ui-atip__body {
        padding: ${uiPx(6)} ${uiPx(8)};
      }
      .inv-action-popup__row {
        display: flex;
        align-items: center;
        gap: ${uiPx(8)};
        padding: ${uiPx(3)} 0;
      }
      .inv-action-popup__label {
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--ui-text-secondary);
        white-space: nowrap;
      }
    `;
    document.head.appendChild(style);
  }
}

/** `95/100`, rounded so a fractional stamina point doesn't print six decimals. */
function staminaLabel(current: number, max: number): string {
  return `${Math.round(current)}/${Math.round(max)}`;
}

/**
 * The item tooltip's content — the same lines the old side detail panel showed, now anchored to
 * the cell they describe. A free function because it reads nothing but the definition.
 */
function itemDetailHtml(def: typeof ITEM_REGISTRY[string]): string {
  const rarityColor = (def.metadata?._rarity && RARITY_TEXT_COLORS[def.metadata._rarity])
    ?? DEFAULT_RARITY_TEXT_COLOR;
  let html = `<div class="detail-name">${def.name}</div>`;
  if (def.metadata?._rarity) {
    html += `<div class="detail-rarity" style="color:${rarityColor}">[${def.metadata._rarity}]</div>`;
  }
  html += `<div class="detail-description">${def.description}</div>`;
  // Multipliers get their own readable lines ("Speed ×1.5") ahead of the raw metadata dump
  // below, so gear can be compared before it's equipped.
  for (const stat of Object.values(StatMultiplier)) {
    const multiplier = def.metadata?.[stat];
    if (multiplier === undefined || multiplier === NEUTRAL_MULTIPLIER) continue;
    html += `<div class="detail-description">${MULTIPLIER_LABELS[stat]} ${formatMultiplier(multiplier)}</div>`;
  }
  if (def.metadata) {
    // Multipliers are excluded here — they're already shown as formatted lines above, and
    // would otherwise repeat as raw `speedMultiplier: 1.5` entries.
    const multiplierKeys = Object.values(StatMultiplier) as string[];
    const visibleEntries = Object.entries(def.metadata)
      .filter(([key]) => !key.startsWith('_') && !multiplierKeys.includes(key));
    if (visibleEntries.length > 0) {
      html += '<div class="detail-meta-divider"></div>';
      for (const [key, value] of visibleEntries) {
        html += `<div class="detail-stat">${key}: ${value}</div>`;
      }
    }
  }
  return html;
}
