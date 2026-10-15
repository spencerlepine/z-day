/**
 * InventoryOverlay — full-screen overlay: a tab strip over one bordered frame.
 *
 * The tabs are swapped in place with no transition by the slot-scroll keys (Q/E), which do nothing
 * else, and the walk stops at both ends — there is no wrap, so Q on the first tab does nothing.
 * No key caps are drawn on the strip. Every tab always shows its icon *and*
 * its label; the active one takes the lit fill. The strip carries no chrome of its own, is exactly
 * as wide as the frame, and clips rather than shrinks, so a strip wider than the frame slides —
 * see `syncTabScroll`.
 *  - INVENTORY: the scrollable item grid (`GRID_COLS` wide, `VISIBLE_ROWS` tall) with a
 *    decorative scrollbar, and to its right the armor slots in their own box, one column. The
 *    weapon row is the live `SlotBarHUD` at the bottom of the screen — gameplay's own bar, which
 *    this menu borrows for its own cursor rather than drawing a second one — see `setSlotBarHud`.
 *  - There is no player tab. The live stat card (`StatHUD`) stays up over the inventory instead,
 *    with its numbers showing — see `setGameplayHudHidden` in index.ts.
 *  - JOURNAL: one card per enemy type the player has killed, in order of first kill
 *    (`gameStore.discoveredEnemies`). Always present, and read-only — no cursor, and UP/DOWN
 *    scroll it (`paneScroll`). The map is not a tab: it is its own full-screen `MapOverlay`.
 *  - SKILLS: an empty placeholder pane (`renderSkillsTab`); nothing to select.
 *  - A tab may be **gated on a held item** (`TABS.unlockedBy`): a locked tab is absent from the
 *    strip entirely, not greyed out. No tab uses it at the moment.
 *
 * ### One cursor over three regions
 *
 * The inventory tab has a single cursor. UP/DOWN walk it from the grid rows into the weapon slot
 * bar, wrapping back to the top; RIGHT off a row's last item crosses into the armor column beside
 * the grid, where UP/DOWN walk the slots and LEFT returns.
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
 * There is no fixed side detail panel, and nothing floats while the cursor just walks. Pressing `D`
 * on an item (ITEM_ACTION) shows two `AnchoredTooltip`s (`../components/ItemTooltip`) pinned to
 * that cell — a grid cell or a slot, whichever the cursor is on: the item's details on one flank and
 * the key popup (styled tighter) on the other. Each side is picked to fit the viewport, and the
 * boxes may overflow the frame.
 *
 * ### The three modes
 *
 * `InventoryMode` replaced a boolean `selectMode`, because confirming an item is now two steps
 * rather than one, and every action key used to be live on the grid at once:
 *
 *  - **DEFAULT** — the cursor walks the regions, with no tooltip. `W` consumes the highlighted
 *    item if it is consumable. `D` on the sort button (left of the grid) raises the sort
 *    confirmation (the shared `ConfirmModal`, which owns the keyboard while it is up), and on an
 *    empty cell does nothing at all.
 *  - **ITEM_ACTION** — entered by `D` on a cell holding something. The cell is force-selected
 *    (arrows are inert), everything else greys out, and the item tooltip appears beside a key popup
 *    offering only what applies: Consume/Equip/Drop for an inventory item, and Consume, **Unequip** and Drop
 *    for a slot in the player section. Consume/Drop decrement the stack and stay here while it
 *    still has items.
 *  - **SLOT_SELECT** — entered by `D` (Equip) from a *grid* ITEM_ACTION. Arrows drive one
 *    destination row and the item picks which: an item with an `_equipType` drives the armor row,
 *    an `_offhand` item is pinned to the slot bar's off-hand cell, and everything else drives the
 *    weapon slots. Everything but the pending item and the destination greys out.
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
import {
	InventorySubMode,
	ItemCategoryContract,
	MenuCursorRegion,
} from '../../contract/Categories';
import { itemContractCategoryOf } from '../../entities/ContractContent';
import {
	EquipType,
	ItemCategory,
	ITEM_REGISTRY,
	NEUTRAL_MULTIPLIER,
	Rarity,
	StatMultiplier,
} from '../../entities/items/ItemRegistry';
import { ItemId } from '../../entities/items/ItemId';
import { ENEMY_TYPES } from '../../entities/actors/EnemyTypes';
import {
	gameStore,
	InventorySlot,
	lastPickedUpItemId,
	WEAPON_SLOT_COUNT,
} from '../../state/gameStore';
import { HoldTap, HOLDING_CELL_CLASS } from '../components/HoldTap';
import { consumeInventoryItem } from '../../systems/gameplay/ItemConsumption';
import { SoundSystem } from '../../systems/audio/SoundSystem';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { resolveAssetPath } from '../../utils/assetPath';
import { createRng } from '../../Rng';
import { ConfirmModal } from '../components/ConfirmModal';
import {
	consumeGhostHtml,
	injectConsumeGhostStyles,
	spawnConsumeGhost,
} from '../components/ConsumeGhost';
import {
	injectScrollBarStyles,
	SCROLLBAR_WIDTH_U,
	scrollBarHtml,
	syncScrollBarToPane,
} from '../components/ScrollBar';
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
import { AnchoredTooltip, TooltipPlacement } from '../components/ItemTooltip';
import {
	OFFHAND_SLOT_INDEX,
	type SlotBarMenuHost,
	type SlotBarMenuState,
	slotIconHtml,
	slotRarityHtml,
	SLOT_CELL_U,
	slotSilhouetteHtml,
} from '../components/SlotCell';
import { menuKeyHint, HintSource } from '../MenuKeyHintHUD';
import { showWarningPopup } from '../components/Popups';
import { UILayer } from '../Layers';
import { BACKPACK_ICON_LEFT_INSET_U } from '../huds/GameKeyHintHUD';
import { safeAreaRoot } from '../SafeArea';
import {
	artPx,
	BUNKER_TEXTURE,
	bunkerBevelCss,
	injectBunkerStyles,
	steppedCorners,
} from '../styles/BunkerStyles';
import {
	cornerMarksHtml,
	keycapHtml,
	KeycapPlacement,
	UI_SIZE,
	uiPx,
	uiPxValue,
} from '../styles/SharedStyles';

/** The tabs of the menu, switched with the slot-scroll keys. */
enum InventoryTab {
	INVENTORY = 'inventory',
	/** Every enemy type killed so far, one read-only card each — see `renderJournalTab`. */
	JOURNAL = 'journal',
	/** Empty placeholder — see `renderSkillsTab`. */
	SKILLS = 'skills',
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

/** Each mode as the AI contract reports it. */
const CONTRACT_SUB_MODES: Record<InventoryMode, InventorySubMode> = {
	[InventoryMode.DEFAULT]: InventorySubMode.DEFAULT,
	[InventoryMode.ITEM_ACTION]: InventorySubMode.ITEM_ACTION,
	[InventoryMode.SLOT_SELECT]: InventorySubMode.SLOT_SELECT,
};

/**
 * Which destination SLOT_SELECT is driving. The item decides it — armor-typed gear goes in the
 * armor row, an `_offhand` item in the slot bar's off-hand cell, everything else in the weapon
 * slots — so this is derived, never chosen.
 */
enum SlotRow {
	WEAPON = 'weapon',
	ARMOR = 'armor',
	OFFHAND = 'offhand',
}

/**
 * Where the inventory tab's one cursor is. Listed top to bottom, which is the order UP/DOWN
 * walk them in — see `stepRegion`.
 */
enum CursorRegion {
	GRID = 'grid',
	ARMOR = 'armor',
	SLOT_BAR = 'slot_bar',
	/** The button column on the grid's left edge — `INVENTORY_BUTTONS`. */
	BUTTONS = 'buttons',
	/** The tab strip above the frame — LEFT/RIGHT switch tabs, DOWN returns to the tab's content. */
	TABS = 'tabs',
}

/**
 * The button column left of the grid, top to bottom. Sort is a one-press action; every button with
 * a `matches` is a filter toggle, pressed in or not. With any filter on, the grid shows only the
 * items matching *one or more* of them — the slot bar and armor slots are never filtered. Icons are
 * copies of the boots placeholder until they get their own art.
 */
const INVENTORY_BUTTONS: readonly {
	label: string;
	icon: string;
	matches?: (itemId: string) => boolean;
}[] = [
	{ label: 'Sort', icon: '/art/ui/icons/inventory-filters/sort.png' },
	{
		label: 'Healing',
		icon: '/art/ui/icons/inventory-filters/healing.png',
		matches: (id) =>
			[ItemCategoryContract.BANDAGE, ItemCategoryContract.MEDICINE].includes(
				itemContractCategoryOf(id),
			),
	},
	{
		label: 'Food',
		icon: '/art/ui/icons/inventory-filters/food.png',
		matches: (id) => itemContractCategoryOf(id) === ItemCategoryContract.FOOD,
	},
	{
		label: 'Weapon',
		icon: '/art/ui/icons/inventory-filters/weapon.png',
		matches: (id) =>
			[
				ItemCategoryContract.MELEE,
				ItemCategoryContract.FIREARM,
				ItemCategoryContract.THROWABLE,
				ItemCategoryContract.AMMO,
			].includes(itemContractCategoryOf(id)),
	},
	{
		label: 'Materials',
		icon: '/art/ui/icons/inventory-filters/materials.png',
		matches: (id) =>
			ITEM_REGISTRY[id]?.category === ItemCategory.MATERIAL ||
			!!ITEM_REGISTRY[id]?.metadata?._material,
	},
];

/** `INVENTORY_BUTTONS` index of the sort button. */
const SORT_BUTTON_INDEX = 0;

/** A side button's side: halfway between the tab strip's small key cap and a grid cell (UI units). */
const SIDE_BUTTON_U = (UI_SIZE.keycapSmall + SLOT_CELL_U) / 2;

/** The 24x24 side-button icons, drawn at 1.25 UI units per texel. */
const SIDE_BUTTON_ICON_U = 30;

/** The 24x24 empty-armor-slot silhouettes, drawn at ~1.8 UI units per texel. */
const ARMOR_SILHOUETTE_U = 44;

/** The backpack icon on the inventory tab's chip — the same frame the key-hint corner draws. */
const INVENTORY_TAB_ICON_FRAME = 'key-hint-backpack';

/** The open-book icon on the journal tab's chip. */
const JOURNAL_TAB_ICON_SRC = '/art/ui/hud/icons/book-icon.png';

/** The magnifying-glass icon on the skills tab's chip. */
const SKILLS_TAB_ICON_SRC = '/art/ui/hud/icons/search-icon.png';

/**
 * The tab strip, in cursor order left to right. Adding a tab here widens the strip and
 * extends the Q/E walk — the tab widths are derived from this length, not hardcoded. The icon
 * is markup rather than a path because tabs mix atlas frames and standalone images. It is built
 * on render rather than at module load, because an atlas frame resolves only once `spriteAtlas.load()` has run.
 */
const TABS: readonly {
	tab: InventoryTab;
	label: string;
	icon: () => string;
	/**
	 * The item that reveals this tab, or absent for one that is always there.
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
		icon: () =>
			`<div class="inv-tab__icon">${spriteIconHtml(INVENTORY_TAB_ICON_FRAME)}</div>`,
	},
	{
		tab: InventoryTab.JOURNAL,
		label: 'Journal',
		icon: () =>
			`<img class="inv-tab__icon" src="${resolveAssetPath(JOURNAL_TAB_ICON_SRC)}" alt="" />`,
	},
	{
		tab: InventoryTab.SKILLS,
		label: 'Skills',
		icon: () =>
			`<img class="inv-tab__icon" src="${resolveAssetPath(SKILLS_TAB_ICON_SRC)}" alt="" />`,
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
 * The pixel silhouette each empty gear slot draws as its hint — one per slot, so a new `EquipType`
 * shows up here. Generated by `.claude/tools/art/ui/textures/`.
 */
const GEAR_SLOT_SILHOUETTES: Record<(typeof EQUIPMENT_SLOTS)[number], string> =
	{
		[EquipType.HEADGEAR]: '/art/ui/icons/equip-slots/headgear.png',
		[EquipType.VEST]: '/art/ui/icons/equip-slots/vest.png',
		[EquipType.BOOTS]: '/art/ui/icons/equip-slots/boots.png',
		[EquipType.BACKPACK]: '/art/ui/icons/equip-slots/backpack.png',
	};

/** Capacity at or above this share of the pack reads as "nearly full" — see `capacityHtml`. */
const CAPACITY_NEAR_FULL = 0.9;

/** Sound played when the active tab changes. */
const PAGE_SCROLL_SOUND = '/audio/ui/page.ogg';

/**
 * The map tab keeps the map's own open/close stings rather than the page-scroll click —
 * it used to be a screen of its own, and unfolding a map is a louder act than flipping
 * a page.
 */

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

/*
 * The layout constants below are all UI units (see the "UI scale" docblock in SharedStyles.ts) —
 * emitted through `uiPx()`, never as bare px. Frame borders are hairlines (`--ui-line-2`), which
 * are whole device-ish px rather than units, so they stay out of these sums and are added in CSS.
 */

/** Outer height of the grid recess (UI units). */
const GRID_PANEL_HEIGHT_U =
	VISIBLE_ROWS * CELL_SIZE_U +
	(VISIBLE_ROWS - 1) * CELL_GAP_U +
	GRID_PANEL_CHROME_U * 2;

/**
 * A frame's bunker chrome per edge, in art pixels: outline 1 + metal band 4 + recess 1. It is painted
 * inside the padding (added to `SECTION_GAP_U`), so none of the u-geometry below changes.
 */
const FRAME_CHROME_ART = 6;

/** A frame's chamfer, in art-pixel steps. The top-left stays square for the tab strip. */
const FRAME_CHAMFER_ART = 4;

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
	GRID_COLS * CELL_SIZE_U +
	(GRID_COLS - 1) * CELL_GAP_U +
	GRID_PANEL_CHROME_U * 2;

/**
 * The gear box to the right of the grid box: shrink-wrapped to its one vertical column of armor
 * slots (UI units).
 */
const GEAR_WIDTH_U = CELL_SIZE_U;
const GEAR_HEIGHT_U =
	EQUIPMENT_SLOTS.length * CELL_SIZE_U +
	(EQUIPMENT_SLOTS.length - 1) * CELL_GAP_U;

/** SLOT_SELECT's floating item preview, as a fraction of the destination cell's side. */
const EQUIP_PREVIEW_SCALE = 0.6;
/** How far the preview is pushed further out from the cell's corner, in UI units. */
const EQUIP_PREVIEW_NUDGE_U = 4;

/**
 * Every main frame's inner width, fixed rather than derived per tab, so the overlay can't jump
 * sideways when the tab changes — a portrait sized to its own content used to do exactly that.
 * It is the grid's own width plus its scrollbar.
 */
const FRAME_WIDTH_U = GRID_PANEL_WIDTH_U + SECTION_GAP_U + SCROLLBAR_WIDTH_U;

/**
 * A frame's own vertical padding, both edges (UI units). Its border — a `--ui-line-2` hairline on
 * both edges — is the rest of its chrome, and is added in CSS since it isn't a unit multiple.
 */
const FRAME_PADDING_HEIGHT_U = SECTION_GAP_U * 2;

/**
 * The inventory tab's laid-out height — the grid box alone, since the gear box hangs beside it
 * out of flow (UI units). The short tabs pad themselves out to this; see `.inv-frame--short`'s margin-bottom.
 */
const INVENTORY_TAB_HEIGHT_U = GRID_PANEL_HEIGHT_U + FRAME_PADDING_HEIGHT_U;

/**
 * The single-frame tabs (Journal, Skills) are sized off the frame's width rather than the
 * inventory tab: two-thirds of it. The tab strip and the frame's top edge don't move — only the bottom edge comes up —
 * so switching tabs still can't shift anything the cursor is aiming at.
 */
const SHORT_FRAME_HEIGHT_U = Math.round((FRAME_WIDTH_U * 33) / 100) * 2;

/**
 * How far a scrollable pane — the Journal — moves per arrow press
 * (UI units; converted to real px on use).
 */
const PANE_SCROLL_STEP_U = 32;

/**
 * `count` as hand-drawn tally marks: groups of four strokes with a fifth slashed through, then
 * the remainder. Each stroke's wobble is seeded by its index, so the marks differ from one
 * another but hold still across re-renders.
 */
function tallyMarksHtml(count: number): string {
	const stroke = (index: number, cls: string) => {
		const rand = createRng(index + 1);
		const jitter = (amount: number) => (rand() * 2 - 1) * amount;
		const style = [
			`--tally-tilt: ${jitter(cls === 'inv-tally-slash' ? 6 : 5).toFixed(1)}deg`,
			`--tally-shift: ${jitter(6).toFixed(1)}%`,
			`--tally-length: ${(88 + jitter(10)).toFixed(1)}%`,
			`clip-path: polygon(${(rand() * 30).toFixed(0)}% 0, ${(70 + rand() * 30).toFixed(0)}% 0, 100% 100%, 0 100%)`,
		].join('; ');
		return `<span class="${cls}" style="${style}"></span>`;
	};
	const groups: string[] = [];
	for (let start = 0; start < count; start += 5) {
		const size = Math.min(5, count - start);
		let marks = '';
		for (let i = 0; i < Math.min(size, 4); i++)
			marks += stroke(start + i, 'inv-tally-stroke');
		if (size === 5) marks += stroke(start + 4, 'inv-tally-slash');
		groups.push(`<span class="inv-tally-group">${marks}</span>`);
	}
	return groups.join('');
}

/** The Journal card's portrait square (UI units). The 128×128 profile pics scale down into it. */
const DEX_PORTRAIT_U = 56;

/** The atlas frame marking a boss's Journal card — the minimap's boss marker. */
const DEX_BOSS_ICON_FRAME = 'map-marker-skull';
/** Stands in for a type's profile pic until it has one (content/art's `ui/icons/skills/sprite-placeholder`). */
const DEX_PORTRAIT_PLACEHOLDER_FRAME = 'PLACEHOLDER-SLUG';

/*
 * The rarity tiers the tooltip's tag is coloured for — the same `--ui-rarity-*` tokens as the slot
 * cell's ring (SlotCell.ts), so the two can't disagree. Common and unrated get the muted tag.
 */
const TINTED_RARITIES: ReadonlySet<Rarity> = new Set([
	Rarity.RARE,
	Rarity.EPIC,
	Rarity.LEGENDARY,
]);

/**
 * Which gear slot an item equips into, or null for a weapon-slot item. Gear is marked by
 * `_equipType`, and every equip type has its own slot — body armor can't land in the shoe
 * slot and footwear can't displace armor.
 */
function getEquipSlot(itemId: string): (typeof EQUIPMENT_SLOTS)[number] | null {
	const equipType = ITEM_REGISTRY[itemId]?.metadata?._equipType;
	if (!equipType) return null;
	return EQUIPMENT_SLOTS.find((slot) => slot === equipType) ?? null;
}

/** What slot bar cell `col` holds — a weapon slot, or the off-hand cell — or null when it's empty. */
function slotBarItemAt(
	state: ReturnType<typeof gameStore.getState>,
	col: number,
): string | null {
	return col === OFFHAND_SLOT_INDEX
		? state.equippedOffhand
		: (state.equippedSlots[col] ?? null);
}

/** The item worn in a gear slot, or null when it's empty. */
function equippedInSlot(
	state: ReturnType<typeof gameStore.getState>,
	slot: (typeof EQUIPMENT_SLOTS)[number],
): string | null {
	switch (slot) {
		case EquipType.HEADGEAR:
			return state.equippedHeadgear;
		case EquipType.VEST:
			return state.equippedArmor;
		case EquipType.BOOTS:
			return state.equippedShoes;
		case EquipType.BACKPACK:
			return state.equippedBackpack;
	}
}

export class InventoryOverlay {
	private hold = new HoldTap();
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
	/** Index into INVENTORY_BUTTONS, the same way `armorCursor` serves the armor column. */
	private buttonCursor = 0;
	/**
	 * The filter buttons pressed in, as INVENTORY_BUTTONS indices. Kept across open/close for the
	 * session, so the bag reopens the way the player left it; the pressed caps show it.
	 */
	private activeFilters = new Set<number>();
	/**
	 * Scroll position of the active tab's scroll pane, in px — today only the
	 * Journal's. One field, so a second scrolling tab shares it; `setTab` resets it.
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
	/** The selected item's details — shown only in ITEM_ACTION, beside the key popup. */
	private itemTooltip = new AnchoredTooltip();
	private actionPopup = new AnchoredTooltip('inv-action-popup');
	/**
	 * SLOT_SELECT's floating copy of the pending item, hung off the destination's outer corner on the
	 * side away from the key popup — a preview of what lands there, swaps included.
	 */
	private equipPreview: HTMLDivElement;
	private equipPreviewItemId: string | null = null;
	/**
	 * The highlighted item's name in the bottom-left corner, in the pickup log's text style — see
	 * `syncHighlightName`.
	 */
	private highlightName: HTMLDivElement;
	/** The "Sort inventory?" prompt. Owns the keyboard for as long as it is up — see `update`. */
	private confirmModal = new ConfirmModal();
	private static EQUIP_SOUND = '/audio/sfx/items/equip-weapon.ogg';
	private static UNEQUIP_SOUND = '/audio/sfx/items/unequip-weapon.ogg';
	private static EQUIP_ARMOR_SOUND = '/audio/sfx/items/equip-armor.ogg';
	private static UNEQUIP_ARMOR_SOUND = '/audio/sfx/items/unequip-armor.ogg';
	private static SORT_SOUND = '/audio/sfx/items/pickup.ogg';
	/** The live gameplay weapon bar this menu borrows for its own weapon row — see `setSlotBarHud`. */
	private slotBarHud: SlotBarMenuHost | null = null;

	constructor(input: Input, soundSystem: SoundSystem) {
		injectBunkerStyles();
		this.input = input;
		this.soundSystem = soundSystem;
		this.overlay = document.createElement('div');
		this.overlay.id = 'inventory-overlay';
		this.overlay.style.display = 'none';
		injectItemGridStyles();
		injectScrollBarStyles();
		injectConsumeGhostStyles();
		this.injectStyles();
		this.equipPreview = document.createElement('div');
		this.equipPreview.className = 'inv-equip-preview';
		this.equipPreview.style.display = 'none';
		const container =
			document.getElementById('game-container') || document.body;
		container.append(this.overlay, this.equipPreview);
		this.highlightName = document.createElement('div');
		this.highlightName.id = 'inv-highlight-name';
		this.highlightName.style.display = 'none';
		safeAreaRoot().appendChild(this.highlightName);
	}

	setOnDrop(cb: (drops: InventorySlot[]) => void) {
		this.onDrop = cb;
	}

	/**
	 * Hands this menu the live `SlotBarHUD` it draws its weapon row into — the same bar, and the
	 * same bottom-of-screen position, gameplay uses. See `weaponMenuState`/`cursorAnchorElement`.
	 */
	setSlotBarHud(hud: SlotBarMenuHost) {
		this.slotBarHud = hud;
	}

	/**
	 * Where the cursor is, for the AI contract's observation. Read-only. `storeIndex` is the inventory
	 * slot under a grid cursor (drawn cells skip equipped items, so it differs from row × cols + col),
	 * -1 elsewhere. The sort prompt, while up, owns the cursor as a list.
	 */
	getObservedCursor(): {
		region: MenuCursorRegion;
		row: number;
		col: number;
		storeIndex: number;
		subMode: InventorySubMode;
		tab: number;
	} {
		const subMode = !this.isOpen
			? InventorySubMode.NONE
			: CONTRACT_SUB_MODES[this.mode];
		const tab = this.isOpen
			? this.visibleTabs().findIndex((t) => t.tab === this.tab)
			: -1;
		const base = { row: -1, col: -1, storeIndex: -1, subMode, tab };
		if (!this.isOpen) return { ...base, region: MenuCursorRegion.NONE };
		if (this.confirmModal.getIsOpen())
			return {
				...base,
				region: MenuCursorRegion.LIST,
				row: this.confirmModal.getCursor(),
				col: 0,
			};
		if (this.tab !== InventoryTab.INVENTORY)
			return { ...base, region: MenuCursorRegion.NONE };
		switch (this.region) {
			case CursorRegion.TABS:
				return { ...base, region: MenuCursorRegion.NONE };
			case CursorRegion.GRID: {
				const cell = this.gridCells(gameStore.getState())[
					this.cursorCellIndex()
				];
				return {
					...base,
					region: MenuCursorRegion.GRID,
					row: this.cursorRow,
					col: this.cursorCol,
					storeIndex: cell?.storeIndex ?? -1,
				};
			}
			case CursorRegion.ARMOR:
				return {
					...base,
					region: MenuCursorRegion.ARMOR_ROW,
					row: 0,
					col: this.armorCursor,
				};
			case CursorRegion.SLOT_BAR:
				return {
					...base,
					region: MenuCursorRegion.WEAPON_ROW,
					row: 0,
					col: this.slotCursor,
				};
			// A one-button column; reported as a list rather than adding a region to the contract schema.
			case CursorRegion.BUTTONS:
				return {
					...base,
					region: MenuCursorRegion.LIST,
					row: this.buttonCursor,
					col: 0,
				};
		}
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
			const idx = gameStore
				.getState()
				.inventory.findIndex((s) => s?.itemId === lastPickedUpItemId);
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
		this.hideEquipPreview();
		this.highlightName.style.display = 'none';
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
	 * `Select` is offered only when the cursor is on something, and `Consume` only when that is
	 * consumable. A hint should never advertise a press that will be swallowed — the same rule the
	 * tame prompt follows. On the button column, confirm reads as that button's action.
	 */
	private syncGlobalKeyHint() {
		const inDefault = this.isOpen && this.mode === InventoryMode.DEFAULT;
		let hints = null;
		if (inDefault && this.tab === InventoryTab.INVENTORY) {
			const highlighted = this.highlightedItemId(gameStore.getState());
			const confirmLabel =
				this.region === CursorRegion.BUTTONS
					? this.buttonActionLabel()
					: highlighted
						? 'Select'
						: null;
			hints = [
				...(confirmLabel
					? [{ action: Action.ATTACK, label: confirmLabel }]
					: []),
				...(highlighted && ITEM_REGISTRY[highlighted]?.consumable
					? [{ action: Action.CONSUME, label: 'Consume' }]
					: []),
				{ action: Action.BACK, label: 'Close' },
			];
		} else if (inDefault) {
			hints = [{ action: Action.BACK, label: 'Close' }];
		}
		menuKeyHint.set(HintSource.INVENTORY, hints);
	}

	/**
	 * Returns to DEFAULT, handing the keys back to the cursor. The cursor itself is left exactly
	 * where it was — an equip or unequip moves it to where the item landed before calling this.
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
		return Math.max(
			VISIBLE_ROWS,
			Math.ceil(this.gridCells(gameStore.getState()).length / GRID_COLS),
		);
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
			case CursorRegion.GRID:
				return GRID_COLS;
			case CursorRegion.ARMOR:
				return EQUIPMENT_SLOTS.length;
			case CursorRegion.SLOT_BAR:
				return OFFHAND_SLOT_INDEX + 1;
			case CursorRegion.BUTTONS:
			case CursorRegion.TABS:
				return 1;
		}
	}

	/** The cursor's column within its current row. */
	private regionCol(): number {
		switch (this.region) {
			case CursorRegion.GRID:
				return this.cursorCol;
			case CursorRegion.ARMOR:
				return this.armorCursor;
			case CursorRegion.SLOT_BAR:
				return this.slotCursor;
			case CursorRegion.BUTTONS:
			case CursorRegion.TABS:
				return 0;
		}
	}

	private setRegionCol(col: number) {
		switch (this.region) {
			case CursorRegion.GRID:
				this.cursorCol = col;
				return;
			case CursorRegion.ARMOR:
				this.armorCursor = col;
				return;
			case CursorRegion.SLOT_BAR:
				this.slotCursor = col;
				return;
			case CursorRegion.BUTTONS:
			case CursorRegion.TABS:
				return;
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
	 * ═══ The grid cursor lands on every enabled cell, empty or not ═══
	 *
	 * A hole left by dropping or moving an item is still a cell the player owns, and the positional
	 * grid keeps it in place — so the cursor stops on it (confirm does nothing there, and the hint
	 * strip drops its Select line). What it can't reach is a *void* cell: capacity the player doesn't
	 * have, drawn past the last cell of `gridCells` and greyed out.
	 *
	 * The whole rule is expressed as "which flat cell indices are drawn", derived per press from
	 * `gridCells` rather than tracked — so a capacity change needs no bookkeeping here.
	 *
	 * A grid with *no* cells (a filter nothing matches) rests on cell 0 anyway rather than locking the
	 * cursor out of the region entirely.
	 */

	/** The enabled grid cells, as flat cell indices in drawn order. */
	private selectableCellIndices(): number[] {
		return this.gridCells(gameStore.getState()).map((_, i) => i);
	}

	/**
	 * The first row at or beyond `fromRow` in `dir`'s direction that has an occupied cell, or -1 if
	 * there is none — which is the signal to leave the grid region entirely.
	 */
	private findSelectableRow(fromRow: number, dir: 1 | -1): number {
		const occupied = this.selectableCellIndices();
		if (occupied.length === 0) return -1;
		const lastRow = this.getTotalRows() - 1;
		for (let row = fromRow; row >= 0 && row <= lastRow; row += dir) {
			if (occupied.some((i) => Math.floor(i / GRID_COLS) === row)) return row;
		}
		return -1;
	}

	/** The occupied column in `row` closest to `col` — the column the cursor keeps across a step. */
	private nearestSelectableCol(row: number, col: number): number {
		const cols = this.selectableCellIndices()
			.filter((i) => Math.floor(i / GRID_COLS) === row)
			.map((i) => i % GRID_COLS);
		if (cols.length === 0) return 0;
		return cols.reduce(
			(best, c) => (Math.abs(c - col) < Math.abs(best - col) ? c : best),
			cols[0],
		);
	}

	/**
	 * Moves the cursor into the grid, entering from `fromRow` and searching in `dir` for a row with
	 * something in it — so walking up out of the weapon bar lands on the *last* row that has items
	 * rather than on the empty tail below them.
	 */
	private enterGrid(fromRow: number, dir: 1 | -1) {
		const col = this.regionCol();
		this.region = CursorRegion.GRID;
		const row = this.findSelectableRow(fromRow, dir);
		this.cursorRow = row === -1 ? 0 : row;
		this.cursorCol = row === -1 ? 0 : this.nearestSelectableCol(row, col);
	}

	/**
	 * Pulls the cursor off an empty cell onto the nearest occupied one. Called before the grid reads
	 * its keys, so any *state* change that emptied the cell — a consume, a drop, an equip, a
	 * capacity shrink — is corrected without every one of those paths knowing about the cursor.
	 */
	private snapGridCursorToSelectable() {
		if (this.region !== CursorRegion.GRID) return;
		const occupied = this.selectableCellIndices();
		if (occupied.length === 0 || occupied.includes(this.cursorCellIndex()))
			return;
		const current = this.cursorCellIndex();
		const nearest = occupied.reduce(
			(best, i) =>
				Math.abs(i - current) < Math.abs(best - current) ? i : best,
			occupied[0],
		);
		this.cursorRow = Math.floor(nearest / GRID_COLS);
		this.cursorCol = nearest % GRID_COLS;
	}

	/** The item the cursor is on, wherever it is, or null for a cell that reads as empty. */
	private highlightedItemId(
		state: ReturnType<typeof gameStore.getState>,
	): string | null {
		switch (this.region) {
			case CursorRegion.GRID:
				return this.gridSlotAt(state, this.cursorCellIndex())?.itemId ?? null;
			case CursorRegion.ARMOR:
				return equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor]);
			case CursorRegion.SLOT_BAR:
				return slotBarItemAt(state, this.slotCursor);
			case CursorRegion.BUTTONS:
			case CursorRegion.TABS:
				return null;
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
	 * stack stays a visible empty cell. That is the positional-grid rule from AGENTS.md: nothing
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
		const cells = inventoryGridCells(state);
		if (this.activeFilters.size === 0) return cells;
		// A filtered grid is just the matching items, packed — holes and spare room are not "healing".
		// Each cell keeps its store index, so every write still lands on the right stack.
		const filters = [...this.activeFilters].map(
			(i) => INVENTORY_BUTTONS[i].matches,
		);
		return cells.filter(
			(c) => c.slot && filters.some((matches) => matches?.(c.slot!.itemId)),
		);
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
				showWarningPopup(
					`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`,
				);
			}
			this.cleanEquippedSlots();
			debugRuntime.log(
				`[DEBUG] inventory unequip backpack (evicted:${evicted.length})`,
			);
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
		this.moveGridCursorToItem(itemId);
		this.soundSystem.play(InventoryOverlay.UNEQUIP_ARMOR_SOUND);
	}

	/**
	 * Drives whichever cursor context is live for the tab and mode, then renders.
	 * Called once per frame while the menu is open.
	 */
	update(dt = 0) {
		if (!this.isOpen) return;

		/*
		 * While the sort prompt is up it owns the keyboard — it has its own `MenuNavigation` on the
		 * same keys. Bailing here is what stands this menu's cursor down for the duration, so a
		 * confirm press can't also drive the grid behind the modal.
		 */
		if (this.confirmModal.getIsOpen()) return;

		// Tab switching is the slot-scroll keys' only job. It stops at both ends, and it's suppressed
		// outside DEFAULT so a pending equip can't be stranded on the other tab.
		if (this.mode === InventoryMode.DEFAULT) {
			if (this.input.justPressed(Action.SLOT_LEFT)) this.stepTab(-1);
			if (this.input.justPressed(Action.SLOT_RIGHT)) this.stepTab(1);
		}

		// The cursor on the tab strip drives no tab's content, whichever tab is showing.
		if (
			this.mode === InventoryMode.DEFAULT &&
			this.region === CursorRegion.TABS
		) {
			this.updateTabStrip();
			return;
		}

		// The informational tab: nothing to select, only a pane to scroll.
		if (this.tab === InventoryTab.JOURNAL) {
			this.updateScrollTab();
			return;
		}

		// A stub tab drives no cursor of its own, so the frame ends here — the grid logic below must
		// not run for a tab that isn't showing a grid. Rendered every frame like the others, which is
		// what keeps the tab strip live.
		if (this.tab === InventoryTab.SKILLS) {
			if (this.input.justPressed(Action.UP)) this.region = CursorRegion.TABS;
			this.render();
			return;
		}

		// A drop press belongs to the ITEM_ACTION it started in.
		if (this.mode !== InventoryMode.ITEM_ACTION) this.hold.reset();

		switch (this.mode) {
			case InventoryMode.SLOT_SELECT:
				this.updateSlotSelect();
				return;
			case InventoryMode.ITEM_ACTION:
				this.updateItemAction(dt);
				return;
			case InventoryMode.DEFAULT:
				this.updateGrid();
				return;
		}
	}

	/**
	 * The Journal is informational, so its only input is the pane's scroll —
	 * driven from `justPressed` here rather than a `window` keydown listener, so it follows the same
	 * modal input path as every other cursor in the menu. Clamped after render, by `syncPaneScroll`.
	 */
	private updateScrollTab() {
		// UP with the pane already at its top climbs onto the tab strip.
		if (this.input.justPressed(Action.UP)) {
			if (this.paneScroll <= 0) this.region = CursorRegion.TABS;
			else this.paneScroll -= uiPxValue(PANE_SCROLL_STEP_U);
		}
		if (this.input.justPressed(Action.DOWN))
			this.paneScroll += uiPxValue(PANE_SCROLL_STEP_U);
		this.render();
	}

	/**
	 * The cursor on the tab strip: LEFT/RIGHT walk the tabs (stopping at both ends, like Q/E), DOWN
	 * drops back into the active tab's content — the grid's first row on the inventory tab, or a pane
	 * that has overflow to scroll; a tab with neither keeps the cursor on the strip.
	 */
	private updateTabStrip() {
		if (this.input.justPressed(Action.LEFT)) this.stepTab(-1);
		if (this.input.justPressed(Action.RIGHT)) this.stepTab(1);
		if (this.input.justPressed(Action.DOWN)) {
			if (this.tab === InventoryTab.INVENTORY) this.enterGrid(0, 1);
			else if (this.paneOverflows()) this.region = CursorRegion.GRID;
		}
		this.render();
	}

	/** Whether the showing tab has a pane with anything to scroll — else DOWN has nowhere to go. */
	private paneOverflows(): boolean {
		const pane = this.overlay.querySelector(
			'.inv-scroll-pane',
		) as HTMLElement | null;
		return !!pane && pane.scrollHeight > pane.clientHeight;
	}

	/**
	 * ITEM_ACTION: the cell is force-selected, so the arrow keys are deliberately not read at
	 * all. Each action is gated exactly as the hints are, and a stack that still has items
	 * keeps the mode — only the last one drops back to DEFAULT.
	 */
	private updateItemAction(dt: number) {
		const state = gameStore.getState();

		/*
		 * A slot in the player section offers exactly one action: take it off. It is already worn or
		 * slotted, so there is nothing to equip it into and nothing to drop from here.
		 */
		if (this.region !== CursorRegion.GRID) {
			const heldId = this.highlightedItemId(state);
			if (!heldId) this.exitToDefault();
			else if (
				this.input.justPressed(Action.CONSUME) &&
				ITEM_REGISTRY[heldId]?.consumable
			) {
				if (consumeInventoryItem(heldId, this.soundSystem)) {
					this.spawnCursorGhost(heldId);
					this.cleanEquippedSlots();
				}
				this.exitIfCellEmptied();
			} else {
				this.updateDropHold(
					dt,
					state.inventory.findIndex((s) => s?.itemId === heldId),
					heldId,
				);
				if (
					this.mode === InventoryMode.ITEM_ACTION &&
					this.input.justPressed(Action.ATTACK)
				) {
					if (this.region === CursorRegion.ARMOR) this.unequipHighlightedGear();
					else this.unequipHighlightedWeaponSlot();
					this.exitToDefault();
				}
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
				this.spawnCursorGhost(slot.itemId, slotIndex);
				this.cleanEquippedSlots();
			}
			this.exitIfCellEmptied();
			this.render();
			return;
		}

		this.updateDropHold(dt, slotIndex, slot.itemId);
		this.render();
	}

	/**
	 * The drop key, shared by the grid and the player-section slots: a tap drops one, holding drops
	 * the whole stack. The timing is `HoldTap`'s, the same as the chest's transfer key.
	 */
	private updateDropHold(dt: number, slotIndex: number, itemId: string) {
		const droppable = slotIndex >= 0 && !!ITEM_REGISTRY[itemId]?.droppable;
		this.hold.update(
			this.input.isActive(Action.INVENTORY_OPEN),
			this.input.justPressed(Action.INVENTORY_OPEN),
			droppable,
			dt,
			() => this.dropFromStack(slotIndex, itemId, 1),
			() =>
				this.dropFromStack(
					slotIndex,
					itemId,
					gameStore.getState().inventory[slotIndex]?.quantity ?? 1,
				),
		);
		this.exitIfCellEmptied();
	}

	/** Drops `quantity` from the stack at `slotIndex`. */
	private dropFromStack(slotIndex: number, itemId: string, quantity: number) {
		if (!gameStore.getState().inventory[slotIndex]) return;
		gameStore.getState().removeFromInventoryAt(slotIndex, quantity);
		// cleanEquippedSlots takes the pack off if that's what was just dropped, which
		// shrinks capacity — so evict the overflow before deciding what hits the ground.
		this.cleanEquippedSlots();
		const evicted = gameStore.getState().evictInventoryOverflow();
		// The dropped item goes last so it lands nearest the player and is the first
		// thing picked back up, rather than sitting behind the pile it displaced.
		this.dropSlots([...evicted, { itemId, quantity }]);
		if (evicted.length > 0) {
			showWarningPopup(
				`Dropped ${evicted.length} more item${evicted.length === 1 ? '' : 's'}`,
			);
		}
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
	 * Moves the cursor onto the grid cell holding `itemId` and scrolls the window to it. Unequipping
	 * sends the item to the back of the grid, usually below the window, so the cursor follows it to
	 * show where it landed. Left alone when a filter hides the item.
	 */
	private moveGridCursorToItem(itemId: string) {
		const cells = this.gridCells(gameStore.getState());
		const cellIndex = cells.findIndex((c) => c.slot?.itemId === itemId);
		if (cellIndex === -1) return;
		const row = Math.floor(cellIndex / GRID_COLS);
		this.region = CursorRegion.GRID;
		this.cursorRow = row;
		this.cursorCol = cellIndex % GRID_COLS;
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
		const itemId = slotBarItemAt(gameStore.getState(), this.slotCursor);
		if (!itemId) return;
		if (this.slotCursor === OFFHAND_SLOT_INDEX)
			gameStore.getState().unequipOffhand();
		else gameStore.getState().unequipSlot(this.slotCursor);
		// Back of the grid, for the same reason as gear — see `unequipHighlightedGear`.
		gameStore.getState().moveItemToEnd(itemId);
		this.moveGridCursorToItem(itemId);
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
			if (this.input.justPressed(Action.LEFT))
				this.slotCursor = Math.max(0, this.slotCursor - 1);
			if (this.input.justPressed(Action.RIGHT)) {
				this.slotCursor = Math.min(WEAPON_SLOT_COUNT - 1, this.slotCursor + 1);
			}
		}
		if (this.input.justPressed(Action.ATTACK)) {
			this.confirmSlotSelect();
		} else if (
			debugRuntime.overlayEnabled &&
			this.slotCursor !== prevSlotCursor
		) {
			this.logCursors();
		}
		this.render();
	}

	/**
	 * DEFAULT: the one cursor walks the grid and the slots and button around it, `D` commits to
	 * whatever it is on, and `W` consumes it.
	 */
	private updateGrid() {
		// Before the keys are read: whatever emptied the cell under the cursor last frame doesn't have
		// to know the cursor exists. See snapGridCursorToSelectable.
		this.snapGridCursorToSelectable();
		const prevRegion = this.region;
		const prevCol = this.regionCol();
		const prevRow = this.cursorRow;
		const prevButton = this.buttonCursor;
		const totalRows = this.getTotalRows();

		/*
		 * UP/DOWN walk the regions rather than just the grid rows: past the last grid row the cursor
		 * drops into the weapon bar, then wraps to the top of the grid; RIGHT reaches the armor. So every
		 * slot is reachable — and inspectable — without a mode of its own.
		 */
		if (this.input.justPressed(Action.UP)) this.stepRegion(-1, totalRows);
		if (this.input.justPressed(Action.DOWN)) this.stepRegion(1, totalRows);

		const cols = this.regionCols();
		// In the grid a step is one *occupied* cell in the row, not one column — see stepGridCellInRow.
		// Off a row's last item RIGHT enters the armor column on the grid's right, and off its first
		// item LEFT reaches the sort button on its left; each steps back the other way. The weapon bar
		// still wraps by column, because every one of its slots is always selectable.
		if (this.input.justPressed(Action.LEFT)) {
			if (this.region === CursorRegion.GRID) {
				if (!this.stepGridCellInRow(-1)) this.enterButtonsFromGrid();
			} else if (this.region === CursorRegion.ARMOR) {
				this.leaveArmorToGrid();
			} else if (this.region === CursorRegion.SLOT_BAR) {
				this.setRegionCol((this.regionCol() - 1 + cols) % cols);
			}
		}
		if (this.input.justPressed(Action.RIGHT)) {
			if (this.region === CursorRegion.GRID) {
				if (!this.stepGridCellInRow(1)) this.enterArmorFromGrid();
			} else if (this.region === CursorRegion.BUTTONS) {
				this.leaveButtonsToGrid();
			} else if (this.region === CursorRegion.SLOT_BAR) {
				this.setRegionCol((this.regionCol() + 1) % cols);
			}
		}

		if (this.region === CursorRegion.GRID) {
			// Keep the cursor off void cells past the last drawn one — snap back to it. Bounded by the
			// drawn count rather than raw capacity, since equipping shrinks the grid.
			const cellCount = this.gridCells(gameStore.getState()).length;
			// A filter can leave the grid with no cells at all (the last matching item consumed), and
			// then there is nowhere in it to stand — so the cursor goes back to the button column.
			if (cellCount === 0) this.region = CursorRegion.BUTTONS;
			else if (this.cursorCellIndex() >= cellCount) {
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

		const moved =
			this.region !== prevRegion ||
			this.regionCol() !== prevCol ||
			this.cursorRow !== prevRow ||
			this.buttonCursor !== prevButton;
		if (debugRuntime.overlayEnabled && moved) this.logCursors();

		if (this.input.justPressed(Action.CONSUME)) this.consumeHighlighted();

		if (
			this.region === CursorRegion.BUTTONS &&
			this.input.justPressed(Action.ATTACK)
		) {
			if (this.buttonCursor === SORT_BUTTON_INDEX) {
				// The sort confirmation now owns the keys, so nothing below should read this frame's presses.
				this.confirmSortInventory();
				this.render();
				return;
			}
			this.toggleFilter(this.buttonCursor);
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
				debugRuntime.log(
					`[DEBUG] inventory mode: item-action ${itemId} (${this.region})`,
				);
			}
		}

		this.render();
	}

	/**
	 * Steps the cursor one row in `delta`'s direction. The grid and the weapon bar below it wrap
	 * into each other, so holding DOWN eventually comes back to the top rather than sticking at the
	 * bottom. The armor column beside the grid is walked slot by slot and stops at its top; DOWN off
	 * its last slot drops to the weapon bar.
	 */
	private stepRegion(delta: number, totalRows: number) {
		if (delta < 0) {
			switch (this.region) {
				case CursorRegion.GRID: {
					// Rows with nothing in them are skipped rather than stepped through, and running out of
					// occupied rows is what carries the cursor out of the grid — see findSelectableRow.
					const row = this.findSelectableRow(this.cursorRow - 1, -1);
					if (row === -1) this.region = CursorRegion.TABS;
					else {
						this.cursorCol = this.nearestSelectableCol(row, this.cursorCol);
						this.cursorRow = row;
					}
					return;
				}
				case CursorRegion.ARMOR:
					if (this.armorCursor === 0) this.region = CursorRegion.TABS;
					else this.armorCursor -= 1;
					return;
				case CursorRegion.SLOT_BAR:
					this.enterGrid(totalRows - 1, -1);
					return;
				// The button column is walked button by button and stops at both ends.
				case CursorRegion.BUTTONS:
					if (this.buttonCursor === 0) this.region = CursorRegion.TABS;
					else this.buttonCursor -= 1;
					return;
				case CursorRegion.TABS:
					return;
			}
		}
		switch (this.region) {
			case CursorRegion.GRID: {
				const row = this.findSelectableRow(this.cursorRow + 1, 1);
				if (row === -1) this.enterRegion(CursorRegion.SLOT_BAR);
				else {
					this.cursorCol = this.nearestSelectableCol(row, this.cursorCol);
					this.cursorRow = row;
				}
				return;
			}
			case CursorRegion.ARMOR:
				if (this.armorCursor < EQUIPMENT_SLOTS.length - 1)
					this.armorCursor += 1;
				else this.enterRegion(CursorRegion.SLOT_BAR);
				return;
			case CursorRegion.SLOT_BAR:
				this.enterGrid(0, 1);
				return;
			case CursorRegion.BUTTONS:
				this.buttonCursor = Math.min(
					INVENTORY_BUTTONS.length - 1,
					this.buttonCursor + 1,
				);
				return;
			case CursorRegion.TABS:
				return;
		}
	}

	/**
	 * LEFT/RIGHT within the grid: the next occupied cell in `dir`'s direction in the cursor's own
	 * row. Returns false when there is none, which is the signal to cross out of the grid — into the
	 * armor column on the right, or the sort button on the left.
	 */
	private stepGridCellInRow(dir: 1 | -1): boolean {
		const cols = this.selectableCellIndices()
			.filter((i) => Math.floor(i / GRID_COLS) === this.cursorRow)
			.map((i) => i % GRID_COLS);
		const next =
			dir > 0
				? cols.find((c) => c > this.cursorCol)
				: cols.reverse().find((c) => c < this.cursorCol);
		if (next === undefined) return false;
		this.cursorCol = next;
		return true;
	}

	/**
	 * LEFT off a row's first item: into the button column, on the button with the same index as the
	 * cursor's on-screen row — the same straight-across mapping as the armor column on the right.
	 */
	private enterButtonsFromGrid() {
		const visibleRow = this.cursorRow - this.scrollOffset;
		this.region = CursorRegion.BUTTONS;
		this.buttonCursor = Math.max(
			0,
			Math.min(INVENTORY_BUTTONS.length - 1, visibleRow),
		);
	}

	/**
	 * RIGHT off a button: back to the grid row with the same on-screen index, on that row's leftmost
	 * item. An empty row searches downward, then upward, for one with items; a grid with none at all
	 * (everything filtered out) keeps the cursor on the button.
	 */
	private leaveButtonsToGrid() {
		const fromRow = Math.min(
			this.scrollOffset + this.buttonCursor,
			this.getTotalRows() - 1,
		);
		let row = this.findSelectableRow(fromRow, 1);
		if (row === -1) row = this.findSelectableRow(fromRow, -1);
		if (row === -1) return;
		this.region = CursorRegion.GRID;
		this.cursorRow = row;
		this.cursorCol = this.nearestSelectableCol(row, 0);
	}

	/**
	 * Presses a filter button in or lets it back out. The grid's scroll goes back to the top, since
	 * the cells it was scrolled to are no longer the ones drawn.
	 */
	private toggleFilter(index: number) {
		if (this.activeFilters.has(index)) this.activeFilters.delete(index);
		else this.activeFilters.add(index);
		this.scrollOffset = 0;
		this.soundSystem.play(PAGE_SCROLL_SOUND);
		debugRuntime.log(
			`[DEBUG] inventory filter: ${INVENTORY_BUTTONS[index].label} ${this.activeFilters.has(index) ? 'on' : 'off'}`,
		);
	}

	/** What confirm does on the highlighted button, for the hint strip. */
	private buttonActionLabel(): string {
		if (this.buttonCursor === SORT_BUTTON_INDEX) return 'Sort';
		return this.activeFilters.has(this.buttonCursor) ? 'Unfilter' : 'Filter';
	}

	/**
	 * `W` in DEFAULT: consumes the item under the cursor, wherever it is, if it is consumable — the
	 * same effect as ITEM_ACTION's Consume, without the two-step. A grid cell passes its store index,
	 * so the highlighted stack is the one that drains.
	 */
	private consumeHighlighted() {
		const state = gameStore.getState();
		const itemId = this.highlightedItemId(state);
		if (!itemId || !ITEM_REGISTRY[itemId]?.consumable) return;
		const storeIndex =
			this.region === CursorRegion.GRID
				? this.gridCells(state)[this.cursorCellIndex()]?.storeIndex
				: undefined;
		if (consumeInventoryItem(itemId, this.soundSystem, storeIndex)) {
			this.spawnCursorGhost(itemId, storeIndex);
			this.cleanEquippedSlots();
		}
	}

	/**
	 * Floats a consumed item's silhouette out of the cell the cursor is on — see `ConsumeGhost`. A
	 * grid cell is keyed by store index (the cell a consumed-out stack leaves behind keeps it), a
	 * weapon or off-hand slot by its index on the HUD bar, which draws it.
	 */
	private spawnCursorGhost(itemId: string, storeIndex?: number) {
		switch (this.region) {
			case CursorRegion.GRID:
				if (storeIndex !== undefined)
					spawnConsumeGhost(`grid:${storeIndex}`, itemId);
				return;
			case CursorRegion.SLOT_BAR:
				spawnConsumeGhost(`bar:${this.slotCursor}`, itemId);
				return;
			case CursorRegion.ARMOR:
				spawnConsumeGhost(`armor:${this.armorCursor}`, itemId);
				return;
			case CursorRegion.BUTTONS:
				return;
		}
	}

	/**
	 * Into the armor column at the slot level with the cursor's on-screen row — the grid shows
	 * `VISIBLE_ROWS` rows beside `EQUIPMENT_SLOTS.length` slots, so a row maps straight across.
	 */
	private enterArmorFromGrid() {
		const visibleRow = this.cursorRow - this.scrollOffset;
		this.region = CursorRegion.ARMOR;
		this.armorCursor = Math.max(
			0,
			Math.min(EQUIPMENT_SLOTS.length - 1, visibleRow),
		);
	}

	/**
	 * LEFT out of the armor column: back to the grid row level with the slot, landing on that row's
	 * rightmost item. An empty row searches upward, then downward, for one with something in it.
	 */
	private leaveArmorToGrid() {
		const fromRow = this.scrollOffset + this.armorCursor;
		let row = this.findSelectableRow(fromRow, -1);
		if (row === -1) row = this.findSelectableRow(fromRow, 1);
		this.region = CursorRegion.GRID;
		this.cursorRow = row === -1 ? 0 : row;
		this.cursorCol =
			row === -1 ? 0 : this.nearestSelectableCol(row, GRID_COLS - 1);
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
		this.confirmModal.open(
			'Sort inventory?',
			() => {
				gameStore.getState().sortInventory();
				// Sorting moves everything, so the cursor's cell is no longer the item it was on. Home it
				// rather than leaving it pointing at whatever slid underneath.
				this.cursorCol = 0;
				this.cursorRow = 0;
				this.scrollOffset = 0;
				this.soundSystem.play(InventoryOverlay.SORT_SOUND);
				debugRuntime.log('[DEBUG] inventory sort: applied');
			},
			() => {
				/*
				 * The press that dismissed the modal was recorded by `Input` too — its listener and the
				 * modal's are both on `window`, and the modal answers within the same keydown, before the
				 * next frame reads anything. Swallowing the frame is what stops that one press acting
				 * twice: Confirm would otherwise also open an item action, and Cancel would close the
				 * whole inventory on its way out.
				 */
				this.input.clearJustPressed();
				this.render();
			},
			true,
		);
	}

	/**
	 * The tabs the player has actually unlocked, in strip order — see `TABS.unlockedBy`.
	 *
	 * Resolved per call rather than cached, so finding the journal mid-run adds its chip the next
	 * time the menu renders. It is a one-item filter over a three-item list; there is nothing here
	 * worth invalidating a cache for.
	 */
	private visibleTabs(): readonly {
		tab: InventoryTab;
		label: string;
		icon: () => string;
	}[] {
		const state = gameStore.getState();
		return TABS.filter(
			(t) => t.unlockedBy === undefined || state.hasItem(t.unlockedBy),
		);
	}

	/**
	 * Moves the active tab by `delta`, stopping at both ends rather than wrapping — so the Q/E caps,
	 * drawn only toward a tab that exists, never advertise a press that does nothing (or a jump to
	 * the far end the cap doesn't point at).
	 */
	private stepTab(delta: number) {
		const tabs = this.visibleTabs();
		const index = Math.max(
			0,
			Math.min(tabs.length - 1, this.activeTabIndex() + delta),
		);
		this.setTab(tabs[index].tab);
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
		} else if (ITEM_REGISTRY[itemId]?.metadata?._offhand) {
			// Pinned like gear: the off-hand cell is an off-hand item's only home.
			this.slotRow = SlotRow.OFFHAND;
			this.slotCursor = OFFHAND_SLOT_INDEX;
		} else {
			this.slotRow = SlotRow.WEAPON;
			// First open weapon slot, or 0 when the bar is full.
			const { equippedSlots } = gameStore.getState();
			const firstOpen = Array.from(
				{ length: WEAPON_SLOT_COUNT },
				(_, i) => i,
			).find((i) => !equippedSlots[i]);
			this.slotCursor = firstOpen ?? 0;
		}
		debugRuntime.log(
			`[DEBUG] inventory mode: slot-select ${itemId} row:${this.slotRow}`,
		);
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
		} else if (this.slotRow === SlotRow.OFFHAND) {
			gameStore.getState().equipOffhand(this.pendingItemId);
			this.soundSystem.play(InventoryOverlay.EQUIP_SOUND);
			debugRuntime.log(
				`[DEBUG] inventory equip offhand: ${this.pendingItemId}`,
			);
		} else {
			gameStore.setState({ activeSlotIndex: this.slotCursor });
			gameStore.getState().equipToSlot(this.pendingItemId);
			this.soundSystem.play(InventoryOverlay.EQUIP_SOUND);
			if (debugRuntime.overlayEnabled) {
				const after = gameStore.getState();
				console.log(
					`[DEBUG] inventory equip: ${this.pendingItemId} → slot:${after.activeSlotIndex} (slots:[${after.equippedSlots.map((s) => s ?? '-').join(',')}])`,
				);
			}
		}
		// The cursor follows the item to the slot it just landed in.
		this.region =
			this.slotRow === SlotRow.ARMOR
				? CursorRegion.ARMOR
				: CursorRegion.SLOT_BAR;
		this.exitToDefault();
	}

	/**
	 * Wears a piece of gear. Swapping down to a smaller backpack shrinks capacity, so the
	 * overflow is evicted and spilled — and in that order, with the warning after the drop, so
	 * the count in the popup is the number that actually hit the ground.
	 */
	private equipGear(itemId: string, slot: (typeof EQUIPMENT_SLOTS)[number]) {
		const state = gameStore.getState();
		if (slot === EquipType.BACKPACK) {
			state.equipBackpack(itemId);
			const evicted = gameStore.getState().evictInventoryOverflow();
			if (evicted.length > 0) {
				this.dropSlots(evicted);
				showWarningPopup(
					`Dropped ${evicted.length} item${evicted.length === 1 ? '' : 's'}`,
				);
				this.cleanEquippedSlots();
			}
			debugRuntime.log(
				`[DEBUG] inventory equip backpack: ${itemId} (evicted:${evicted.length})`,
			);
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
			const target =
				this.slotRow === SlotRow.ARMOR
					? `${EQUIPMENT_SLOTS[this.armorCursor]}:${equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor]) ?? 'empty'}`
					: `${this.slotCursor}:${slotBarItemAt(state, this.slotCursor) ?? 'empty'}`;
			console.log(
				`[DEBUG] inventory cursor: tab:${this.tab} slot-select pending:${this.pendingItemId} target:${target}`,
			);
			return;
		}
		const highlighted = this.highlightedItemId(state) ?? 'empty';
		const where =
			this.region === CursorRegion.GRID
				? `grid:${this.cursorCellIndex()}/${this.gridCells(state).length - 1}`
				: this.region === CursorRegion.BUTTONS
					? `button:${INVENTORY_BUTTONS[this.buttonCursor].label}${this.activeFilters.has(this.buttonCursor) ? '(on)' : ''}`
					: `${this.region}:${this.regionCol()}`;
		console.log(
			`[DEBUG] inventory cursor: tab:${this.tab} mode:${this.mode} highlighted:${highlighted} ${where}`,
		);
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
		if (
			state.equippedArmor &&
			!state.inventory.some((s) => s?.itemId === state.equippedArmor)
		) {
			gameStore.getState().unequipArmor();
		}
		if (
			state.equippedShoes &&
			!state.inventory.some((s) => s?.itemId === state.equippedShoes)
		) {
			gameStore.getState().unequipShoes();
		}
		if (
			state.equippedOffhand &&
			!state.inventory.some((s) => s?.itemId === state.equippedOffhand)
		) {
			gameStore.getState().unequipOffhand();
		}
		/*
		 * A dropped backpack is gone whether or not capacity allows it, so this clears the
		 * slot directly rather than going through the guarded unequipBackpack action.
		 */
		if (
			state.equippedBackpack &&
			!state.inventory.some((s) => s?.itemId === state.equippedBackpack)
		) {
			gameStore.setState({ equippedBackpack: null });
		}
	}

	/** Rebuilds the overlay for whichever tab is active. */
	private render() {
		this.syncGlobalKeyHint();
		this.slotBarHud?.setMenuState(this.weaponMenuState());
		this.syncHighlightName();
		switch (this.tab) {
			case InventoryTab.JOURNAL:
				this.renderJournalTab();
				return;
			case InventoryTab.SKILLS:
				this.renderSkillsTab();
				return;
			case InventoryTab.INVENTORY:
				this.renderInventoryTab();
				return;
		}
	}

	/**
	 * The tab strip. Every tab shows its icon and label; the active one takes the lit background,
	 * so the current page is unmistakable. Widths follow the tab count.
	 */
	private renderTabBar(): string {
		const visible = this.visibleTabs();
		const tabs = visible
			.map(({ tab, label, icon }) => {
				const body = `${icon()}<span class="inv-tab__label">${label}</span>`;
				const marks =
					tab === this.tab &&
					this.mode === InventoryMode.DEFAULT &&
					this.region === CursorRegion.TABS
						? cornerMarksHtml()
						: '';
				return `<div class="inv-tab${tab === this.tab ? ' active' : ''}">${body}${marks}</div>`;
			})
			.join('');
		return (
			'<div class="inv-tab-bar">' +
			`<div class="inv-tab-strip"><div class="inv-tab-track">${tabs}</div></div>` +
			'</div>'
		);
	}

	/**
	 * Scrolls the active tab into view. Every tab carries its full label now, so the strip can grow
	 * wider than the frame; rather than shrinking the tabs (which would make the labels the first
	 * thing to go), the strip clips and slides, hiding whichever end the cursor has walked away from.
	 *
	 * **It moves only as far as the active tab needs**, from wherever it was left: a tab past the
	 * right edge is brought in flush with it, a tab past the left edge flush with that, and a tab
	 * already in view moves nothing. So walking right reveals tabs at the right edge and hides the
	 * leftmost, and walking back left does the reverse.
	 *
	 * Needs measurement, so it runs after the markup lands — the same reason `syncPaneScroll` does.
	 */
	private syncTabScroll() {
		const strip = this.overlay.querySelector(
			'.inv-tab-strip',
		) as HTMLElement | null;
		const active = this.overlay.querySelector(
			'.inv-tab.active',
		) as HTMLElement | null;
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
	 * Journal tab: one read-only card per enemy type killed, top to bottom in the order of first
	 * kill — exactly the stored order, which is append-only, so nothing here sorts. Nothing is
	 * selectable, so there is no cursor and no highlighted card; UP/DOWN only scroll.
	 *
	 * Every card's art comes off its type def: `portrait` (the placeholder sprite when a type has
	 * none yet, so the cards line up) and the boss skull whenever `boss` is declared.
	 */
	private renderJournalTab() {
		const discovered = gameStore.getState().discoveredEnemies ?? [];
		const cards = discovered
			.map((type) => {
				const def = ENEMY_TYPES[type];
				const portrait = def.portrait
					? `<img src="${resolveAssetPath(def.portrait)}" alt="" />`
					: `<div class="inv-dex-placeholder">${spriteIconHtml(DEX_PORTRAIT_PLACEHOLDER_FRAME)}</div>`;
				const skull = def.boss
					? `<div class="inv-dex-skull">${spriteIconHtml(DEX_BOSS_ICON_FRAME)}</div>`
					: '';
				const bossTag = def.boss ? '<span class="inv-dex-tag">Boss</span>' : '';
				return `
        <div class="ui-inset inv-dex-card${def.boss ? ' inv-dex-card--boss' : ''}">
          <div class="inv-dex-portrait">${portrait}</div>
          <div class="inv-dex-text">
            <div class="ui-panel-title">${def.name}${bossTag}</div>
            <div class="inv-dex-desc">${def.description}</div>
          </div>
          ${skull}
        </div>`;
			})
			.join('');
		const body =
			cards ||
			'<div class="ui-panel-content inv-dex-empty">No monsters recorded yet.</div>';
		const { daysAlive, killCount } = gameStore.getState();
		const header = `
      <div class="ui-panel-content inv-dex-header-row">
        <span class="inv-dex-stat-label">Days alive:</span>
        <span class="inv-tally">${tallyMarksHtml((daysAlive ?? 0) + 1)}</span>
      </div>
      <div class="ui-panel-content inv-dex-header-row">
        <span class="inv-dex-stat-label">Kills:</span>
        <span>${killCount ?? 0}</span>
      </div>`;

		this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--short">
          <div class="inv-dex-scroll inv-scroll-pane">
            <div class="inv-dex-header">${header}</div>
            ${body}
          </div>
          ${scrollBarHtml()}
        </div>
      </div>
    `;

		this.hideItemTooltip();
		this.actionPopup.hide();
		this.hideEquipPreview();
		this.syncTabScroll();
		this.syncPaneScroll();
	}

	/**
	 * The skills tab: an empty placeholder frame. Nothing on it is selectable, so `update` returns
	 * early on this tab, leaving Q/E and BACK with the menu.
	 */
	private renderSkillsTab() {
		this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--short">
          <div class="ui-panel-content inv-dex-empty">No skills yet.</div>
        </div>
      </div>
    `;

		this.hideItemTooltip();
		this.actionPopup.hide();
		this.hideEquipPreview();
		this.syncTabScroll();
	}

	/**
	 * Applies the active tab's pane scroll after the markup lands, and points the scrollbar's thumb
	 * at it. Both need measurement, so neither can be decided while building the HTML string. A tab
	 * opts in by marking its pane `.inv-scroll-pane` beside one `scrollBarHtml()`.
	 */
	private syncPaneScroll() {
		const pane = this.overlay.querySelector(
			'.inv-scroll-pane',
		) as HTMLElement | null;
		const bar = this.overlay.querySelector(
			'.ui-scrollbar',
		) as HTMLElement | null;
		if (!pane || !bar) return;
		const overflow = pane.scrollHeight - pane.clientHeight;
		this.paneScroll = Math.max(
			0,
			Math.min(this.paneScroll, Math.max(0, overflow)),
		);
		pane.scrollTop = this.paneScroll;
		syncScrollBarToPane(bar, pane);
	}

	/** Inventory tab: the item grid with its scrollbar, then the portrait and the two slot rows. */
	private renderInventoryTab() {
		const state = gameStore.getState();
		const totalRows = this.getTotalRows();
		/*
		 * Shrinking capacity (unequipping a backpack) can leave the viewport scrolled past
		 * the last real row, which would render nothing but void cells. Pull it back in.
		 */
		this.scrollOffset = Math.max(
			0,
			Math.min(this.scrollOffset, totalRows - VISIBLE_ROWS),
		);

		this.overlay.innerHTML = `
      <div class="inv-content">
        ${this.renderTabBar()}
        <div class="inv-frame inv-frame--grid">
          <div class="inv-grid-section">
            ${this.gridHtml(state)}
            ${scrollBarHtml(VISIBLE_ROWS / totalRows, this.scrollOffset / totalRows)}
            ${this.capacityHtml(state)}
          </div>
        </div>
        <div class="inv-frame inv-frame--gear">
          ${this.armorRowHtml(state)}
        </div>
        ${this.buttonColumnHtml()}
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
		const destRegion =
			this.slotRow === SlotRow.ARMOR
				? CursorRegion.ARMOR
				: CursorRegion.SLOT_BAR;
		const destCol =
			this.slotRow === SlotRow.ARMOR ? this.armorCursor : this.slotCursor;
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
				// SLOT_SELECT moves the highlight to the destination slot, so the source cell lets go of it.
				const isCursor =
					this.mode !== InventoryMode.SLOT_SELECT &&
					this.region === CursorRegion.GRID &&
					row === this.cursorRow &&
					col === this.cursorCol;
				const ring =
					isCursor && this.mode === InventoryMode.ITEM_ACTION
						? this.hold.ringHtml()
						: '';
				// Only the cursor's own row can be dimmed by column, so an off-cursor row is dimmed
				// wholesale in the action modes.
				html += itemCellHtml(cells[idx].slot, {
					cursor: isCursor,
					dimmed: !isCursor && this.mode !== InventoryMode.DEFAULT,
					// A hole stays flat under the cursor, which only lights its border. See the block above `selectableCellIndices`.
					className: cells[idx].slot
						? ring
							? HOLDING_CELL_CLASS
							: ''
						: 'inv-cell--inactive',
					overlay: ring + consumeGhostHtml(`grid:${cells[idx].storeIndex}`),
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
		const fill =
			used >= capacity
				? ' inv-capacity--full'
				: used >= capacity * CAPACITY_NEAR_FULL
					? ' inv-capacity--near'
					: '';
		return `<div class="inv-capacity${fill}">${used}/${capacity}</div>`;
	}

	/**
	 * The button column, left of the grid frame: one key cap (the tab strip's Q/E look) per
	 * INVENTORY_BUTTONS entry, holding its icon. Lit when the cursor is on it, pressed in while its
	 * filter is on, and dimmed with everything else in the action modes.
	 */
	private buttonColumnHtml(): string {
		const buttons = INVENTORY_BUTTONS.map(({ icon }, i) => {
			const cls = [
				'ui-keycap ui-keycap--static inv-side-button',
				this.mode === InventoryMode.DEFAULT &&
				this.region === CursorRegion.BUTTONS &&
				this.buttonCursor === i
					? 'cursor'
					: '',
				this.activeFilters.has(i) ? 'inv-side-button--on' : '',
				this.mode !== InventoryMode.DEFAULT ? 'dimmed' : '',
			]
				.filter(Boolean)
				.join(' ');
			return `<div class="${cls}">${slotSilhouetteHtml(icon)}</div>`;
		}).join('');
		return `<div class="inv-button-column">${buttons}</div>`;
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
			const inner = def
				? slotIconHtml(def) + slotRarityHtml(def)
				: slotSilhouetteHtml(silhouette);
			const isDestination =
				this.mode === InventoryMode.SLOT_SELECT &&
				this.slotRow === SlotRow.ARMOR &&
				i === this.armorCursor;
			const marks = isDestination ? cornerMarksHtml() : '';
			html += `<div class="${this.slotEntryClass(CursorRegion.ARMOR, i, 'gear-slot slot-cell--hollow')}">${inner}${this.slotHoldRing(CursorRegion.ARMOR, i)}${marks}${consumeGhostHtml(`armor:${i}`)}</div>`;
		});
		return html + '</div>';
	}

	/**
	 * The weapon row's state for the live `SlotBarHUD`, which draws it at the bottom of the screen —
	 * the same bar gameplay uses, rather than a second copy inside this menu. Mirrors `slotEntryClass`
	 * and `isDimmed`'s rules for the SLOT_BAR region, but by `slotRow`/mode rather than `region` —
	 * SLOT_SELECT doesn't move `region` off wherever the pending item was picked up from, so `region`
	 * alone can't say whether the weapon bar is the one being driven right now.
	 */
	private weaponMenuState(): SlotBarMenuState {
		if (this.tab !== InventoryTab.INVENTORY) {
			return {
				highlightIndex: null,
				isDestination: false,
				dimmed: false,
				holdRingHtml: '',
			};
		}
		const isDestination =
			this.mode === InventoryMode.SLOT_SELECT && this.slotRow !== SlotRow.ARMOR;
		const isFrozen =
			this.mode === InventoryMode.ITEM_ACTION &&
			this.region === CursorRegion.SLOT_BAR;
		const isCursor =
			this.mode === InventoryMode.DEFAULT &&
			this.region === CursorRegion.SLOT_BAR;
		return {
			highlightIndex:
				isDestination || isFrozen || isCursor ? this.slotCursor : null,
			isDestination,
			dimmed: this.mode !== InventoryMode.DEFAULT,
			holdRingHtml: isFrozen ? this.hold.ringHtml() : '',
		};
	}

	/**
	 * The cell the cursor is on, for the tooltip and key popup to anchor to — a grid or armor cell
	 * drawn inside this overlay, or (per the same region test as `weaponMenuState`) a cell on the
	 * live `SlotBarHUD`, which this overlay doesn't draw itself.
	 */
	private cursorAnchorElement(): HTMLElement | null {
		const onWeaponBar =
			this.mode === InventoryMode.SLOT_SELECT
				? this.slotRow !== SlotRow.ARMOR
				: this.region === CursorRegion.SLOT_BAR;
		if (onWeaponBar)
			return this.slotBarHud?.getSlotElement(this.slotCursor) ?? null;
		const selector =
			this.mode === InventoryMode.SLOT_SELECT ? '.destination' : '.cursor';
		return this.overlay.querySelector(selector) as HTMLElement | null;
	}

	/** The drop-hold ring for a player-section slot, when it is the one the popup belongs to. */
	private slotHoldRing(region: CursorRegion, col: number): string {
		const frozen =
			this.mode === InventoryMode.ITEM_ACTION &&
			this.region === region &&
			this.regionCol() === col;
		return frozen ? this.hold.ringHtml() : '';
	}

	/**
	 * One slot entry's classes. `cursor` is where the cursor is; `destination` is a pending equip's
	 * target, which reads as the cursor because in SLOT_SELECT that is exactly what the arrows are
	 * driving. Both take the lit slot art, so there is never more than one highlight on screen.
	 */
	private slotEntryClass(
		region: CursorRegion,
		col: number,
		extra = '',
	): string {
		const isCursor =
			this.mode === InventoryMode.DEFAULT
				? this.region === region && this.regionCol() === col
				: false;
		const destRegion =
			this.slotRow === SlotRow.ARMOR
				? CursorRegion.ARMOR
				: CursorRegion.SLOT_BAR;
		const destCol =
			this.slotRow === SlotRow.ARMOR ? this.armorCursor : this.slotCursor;
		const isDestination =
			this.mode === InventoryMode.SLOT_SELECT &&
			region === destRegion &&
			col === destCol;
		// ITEM_ACTION keeps the frozen cell marked, so the popup clearly belongs to it.
		const isFrozen =
			this.mode === InventoryMode.ITEM_ACTION &&
			this.region === region &&
			this.regionCol() === col;
		return [
			'inv-slot-entry slot-cell',
			extra,
			isCursor || isDestination || isFrozen ? 'cursor slot-cell--lit' : '',
			isDestination ? 'destination' : '',
			isFrozen && this.hold.showing ? HOLDING_CELL_CLASS : '',
			this.isDimmed(region, col) ? 'dimmed' : '',
		]
			.filter(Boolean)
			.join(' ');
	}

	/**
	 * Points the two anchored floaters at the highlighted cell, and shows at most one of them.
	 *
	 * Must run after `innerHTML`, since the anchor is a freshly-built cell — which is also why the
	 * floaters live outside the overlay rather than inside it: a child would be destroyed on every
	 * render, and would be clipped to the frame it is meant to overflow.
	 */
	private syncFloaters(state: ReturnType<typeof gameStore.getState>) {
		// A grid or armor cell carries `.cursor` inside this overlay; a weapon slot is a cell on the
		// live `SlotBarHUD` instead — see `cursorAnchorElement`.
		const cell = this.cursorAnchorElement();
		if (this.mode !== InventoryMode.SLOT_SELECT) this.hideEquipPreview();
		if (!cell) {
			this.hideEquipPreview();
			this.hideItemTooltip();
			this.actionPopup.hide();
			return;
		}
		const anchor = cell.getBoundingClientRect();

		if (this.mode === InventoryMode.DEFAULT) {
			this.hideItemTooltip();
			this.actionPopup.hide();
			return;
		}

		/*
		 * ITEM_ACTION shows the item's details beside its key popup, on opposite flanks of the cell. The
		 * details are placed first since they are the bigger box; the popup then takes the other side,
		 * or drops above/below when that side doesn't fit. SLOT_SELECT anchors on the destination slot,
		 * not the item, so it shows the key popup alone.
		 */
		const itemId =
			this.mode === InventoryMode.ITEM_ACTION
				? this.highlightedItemId(state)
				: null;
		const def = itemId ? ITEM_REGISTRY[itemId] : undefined;
		if (def) {
			const infoSide = this.itemTooltip.show(anchor, itemDetailHtml(def));
			const popupSide =
				infoSide === TooltipPlacement.LEFT
					? TooltipPlacement.RIGHT
					: TooltipPlacement.LEFT;
			this.actionPopup.show(anchor, this.actionPopupHtml(state), {
				prefer: popupSide,
				avoid: infoSide,
			});
		} else {
			this.hideItemTooltip();
			const popupSide = this.actionPopup.show(
				anchor,
				this.actionPopupHtml(state),
			);
			if (this.mode === InventoryMode.SLOT_SELECT)
				this.showEquipPreview(anchor, popupSide);
		}
	}

	/**
	 * Names the highlighted item in the bottom-left corner while the cursor just walks, so the title
	 * is readable without opening the full tooltip. The backpack key hint is gone under the menu, so
	 * the line sits flush on the safe area's bottom edge rather than above it as the pickup log does.
	 */
	private syncHighlightName() {
		const itemId =
			this.tab === InventoryTab.INVENTORY && this.mode === InventoryMode.DEFAULT
				? this.highlightedItemId(gameStore.getState())
				: null;
		const def = itemId ? ITEM_REGISTRY[itemId] : undefined;
		if (!itemId || !def) {
			this.highlightName.style.display = 'none';
			return;
		}
		const rarity = def.metadata?._rarity;
		this.highlightName.className =
			rarity && rarity !== Rarity.COMMON
				? `pickup-log__line pickup-log__line--${rarity}`
				: 'pickup-log__line';
		this.highlightName.textContent = def.name ?? itemId;
		this.highlightName.style.display = 'block';
	}

	private hideItemTooltip() {
		this.itemTooltip.hide();
	}

	/** Floats the pending item over the destination's top corner opposite `popupSide`. */
	private showEquipPreview(anchor: DOMRect, popupSide: TooltipPlacement) {
		const def = this.pendingItemId
			? ITEM_REGISTRY[this.pendingItemId]
			: undefined;
		if (!def) {
			this.hideEquipPreview();
			return;
		}
		if (this.equipPreviewItemId !== this.pendingItemId) {
			this.equipPreviewItemId = this.pendingItemId;
			this.equipPreview.innerHTML = spriteIconHtml(def.sprite || '');
		}
		const size = anchor.width * EQUIP_PREVIEW_SCALE;
		// Overlaps the corner by a quarter of its size, so it reads as attached to the cell.
		const overlap = size / 4 - uiPxValue(EQUIP_PREVIEW_NUDGE_U);
		const left =
			popupSide === TooltipPlacement.LEFT
				? anchor.right - overlap
				: anchor.left - size + overlap;
		this.equipPreview.style.display = 'block';
		this.equipPreview.style.width = `${Math.round(size)}px`;
		this.equipPreview.style.height = `${Math.round(size)}px`;
		this.equipPreview.style.left = `${Math.round(left)}px`;
		this.equipPreview.style.top = `${Math.round(anchor.top - size + overlap)}px`;
	}

	private hideEquipPreview() {
		this.equipPreview.style.display = 'none';
	}

	/**
	 * The keys live in the current mode, spelled out where the tooltip was. Only the actions that
	 * apply are listed, mirroring the guards in `updateItemAction` — a non-consumable shows no
	 * Consume line, an undroppable item no Drop line, and a slot in the player section offers
	 * Unequip in place of Equip.
	 */
	private actionPopupHtml(
		state: ReturnType<typeof gameStore.getState>,
	): string {
		const entries: { action: Action; label: string }[] = [];

		if (
			this.mode === InventoryMode.ITEM_ACTION &&
			this.region !== CursorRegion.GRID
		) {
			const heldId = this.highlightedItemId(state);
			if (heldId && ITEM_REGISTRY[heldId]?.consumable)
				entries.push({ action: Action.CONSUME, label: 'Consume' });
			entries.push({ action: Action.ATTACK, label: 'Unequip' });
			if (heldId && ITEM_REGISTRY[heldId]?.droppable)
				entries.push({ action: Action.INVENTORY_OPEN, label: 'Drop' });
		} else if (this.mode === InventoryMode.ITEM_ACTION) {
			const itemId = this.highlightedItemId(state);
			const def = itemId ? ITEM_REGISTRY[itemId] : undefined;
			if (def?.consumable)
				entries.push({ action: Action.CONSUME, label: 'Consume' });
			if (def) entries.push({ action: Action.ATTACK, label: 'Equip' });
			if (def?.droppable)
				entries.push({ action: Action.INVENTORY_OPEN, label: 'Drop' });
		} else {
			// "Replace" rather than "Select" once the destination already holds something, so the
			// press never silently overwrites gear the player forgot was there.
			const occupied =
				this.slotRow === SlotRow.ARMOR
					? !!equippedInSlot(state, EQUIPMENT_SLOTS[this.armorCursor])
					: !!slotBarItemAt(state, this.slotCursor);
			entries.push({
				action: Action.ATTACK,
				label: occupied ? 'Replace' : 'Select',
			});
		}
		entries.push({ action: Action.BACK, label: 'Cancel' });

		return entries
			.map(
				({ action, label }) =>
					'<div class="inv-action-popup__row">' +
					keycapHtml(action, {
						placement: KeycapPlacement.STATIC,
						small: true,
					}) +
					`<span class="inv-action-popup__label">${label}</span>` +
					'</div>',
			)
			.join('');
	}

	private injectStyles() {
		const style = document.createElement('style');
		style.textContent = `
      #inv-highlight-name {
        position: absolute;
        left: ${uiPx(BACKPACK_ICON_LEFT_INSET_U)};
        bottom: 0;
        z-index: ${UILayer.MENU_TOOLTIP};
        pointer-events: none;
      }
      .inv-equip-preview {
        position: fixed;
        z-index: ${UILayer.MENU_TOOLTIP};
        pointer-events: none;
        image-rendering: pixelated;
        /* A hard one-art-pixel outline around the sprite's silhouette, so it reads over any cell. */
        filter:
          drop-shadow(${artPx(1)} 0 0 var(--ui-text-secondary))
          drop-shadow(${artPx(-1)} 0 0 var(--ui-text-secondary))
          drop-shadow(0 ${artPx(1)} 0 var(--ui-text-secondary))
          drop-shadow(0 ${artPx(-1)} 0 var(--ui-text-secondary));
      }
      #inventory-overlay {
        position: fixed;
        inset: 0;
        background: var(--ui-dim-pause);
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
       * Sized by the main frame alone, so that frame is what the overlay centers on the screen. The
       * tab strip and the gear box hang off it absolutely — above, and to the right — and so can't
       * pull it off-center.
       */
      .inv-content {
        position: relative;
      }
      /*
       * A riveted plate a tab renders into. It owns the chrome; everything inside floats on it with
       * no surface of its own. Its width is fixed (see FRAME_WIDTH_U) so the overlay can't resize when
       * the tab changes, and each variant below states its own size — the inventory tab is TWO of
       * these side by side.
       *
       * The padding is the bevel's chrome (FRAME_CHROME_ART art pixels) plus the section gap, so the
       * u-geometry inside is exactly what it was. Square at the top-left: the tab strip sits flush on
       * that corner.
       */
      .inv-frame {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-metal-light);
        --bv-frame: var(--ui-metal);
        --bv-frame-shade: var(--ui-metal-shade);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-panel);
        --bv-face-shade: var(--ui-panel-shade);
        box-sizing: content-box;
        width: ${uiPx(FRAME_WIDTH_U)};
        display: flex;
        flex-direction: column;
        /* flex-start, not center: the armor row and the slot bar have to line up with the grid's
           left edge, and the two rows are different widths. */
        align-items: flex-start;
        gap: ${uiPx(SECTION_GAP_U)};
        padding: calc(${uiPx(SECTION_GAP_U)} + ${artPx(FRAME_CHROME_ART)});
      }
${bunkerBevelCss('.inv-frame', {
	chamfer: FRAME_CHAMFER_ART,
	frame: FRAME_CHROME_ART - 2,
	frameLayers: [
		...BUNKER_TEXTURE.windowRivets.slice(1),
		BUNKER_TEXTURE.grimeFrame,
		BUNKER_TEXTURE.rust,
		BUNKER_TEXTURE.grimeFrame,
	],
	faceLayers: [
		BUNKER_TEXTURE.rustBleed,
		BUNKER_TEXTURE.grimeFace,
		BUNKER_TEXTURE.grid,
	],
})}
      .inv-frame::before { clip-path: ${steppedCorners(FRAME_CHAMFER_ART, 0, { tr: true, br: true, bl: true })}; }
      .inv-frame::after { clip-path: ${steppedCorners(FRAME_CHAMFER_ART - 1, 0, { tr: true, br: true, bl: true })}; }
      /*
       * The inventory tab's two frames: the grid box, and the gear box to its right. Two surfaces
       * rather than one is what keeps "what I am carrying" and "what I have on" from reading as
       * one continuous matrix of cells.
       */
      .inv-frame--grid {
        height: ${uiPx(GRID_PANEL_HEIGHT_U)};
      }
      .inv-frame--gear {
        position: absolute;
        top: 0;
        left: calc(100% + ${uiPx(FRAME_SPLIT_GAP_U)});
        width: ${uiPx(GEAR_WIDTH_U)};
        height: ${uiPx(GEAR_HEIGHT_U)};
      }
      /*
       * No frame of its own: the column sits the same gap off the grid frame's left edge as the gear
       * box does off its right, its first button level with the grid's top row — the frame's padding
       * and chrome, plus the grid recess's own chrome.
       */
      .inv-button-column {
        position: absolute;
        right: calc(100% + ${uiPx(FRAME_SPLIT_GAP_U)});
        top: calc(${uiPx(SECTION_GAP_U + GRID_PANEL_CHROME_U)} + ${artPx(FRAME_CHROME_ART)});
        display: flex;
        flex-direction: column;
        gap: ${uiPx(CELL_GAP_U)};
      }
      .ui-keycap.inv-side-button {
        width: ${uiPx(SIDE_BUTTON_U)};
        height: ${uiPx(SIDE_BUTTON_U)};
      }
      /*
       * A filter that is on reads as pressed in: the lit top edge goes dark and the face sinks to the
       * recess shade, with the icon nudged down an art pixel. A brass frame says "on" at a glance.
       */
      .ui-keycap.inv-side-button--on {
        --bv-frame-top: var(--ui-metal-shade);
        --bv-frame: var(--ui-brass);
        --bv-frame-shade: var(--ui-brass-light);
        --bv-face: var(--ui-panel-dark);
        --bv-face-shade: var(--ui-panel-dark-shade);
      }
      .inv-side-button .slot-cell__silhouette {
        width: ${uiPx(SIDE_BUTTON_ICON_U)};
        height: ${uiPx(SIDE_BUTTON_ICON_U)};
      }
      .inv-armor-row .slot-cell__silhouette {
        width: ${uiPx(ARMOR_SILHOUETTE_U)};
        height: ${uiPx(ARMOR_SILHOUETTE_U)};
      }
      .inv-side-button--on .slot-cell__silhouette {
        transform: translateY(${artPx(1)});
      }
      /* Lit like a slot under the cursor — the same bone outline and frame. */
      .ui-keycap.inv-side-button.cursor {
        --bv-outline: var(--ui-text);
        --bv-frame-top: var(--ui-corner-mark);
        --bv-frame: var(--ui-corner-mark);
        --bv-frame-shade: var(--ui-text-dim);
      }
      .inv-side-button.cursor .slot-cell__silhouette {
        filter: brightness(1.35);
      }
      /* A single-frame tab: one box, sized off its width — see SHORT_FRAME_HEIGHT_U. */
      .inv-frame--short {
        flex-direction: row;
        align-items: stretch;
        height: ${uiPx(SHORT_FRAME_HEIGHT_U)};
        /*
         * The overlay centers its content vertically, so a tab of a different height would drift
         * and drag the tab strip with it. This margin (negative when the short tab is the taller)
         * evens the content box out against the inventory tab — so the tabs and the top edge hold
         * still and only the bottom edge moves.
         */
        margin-bottom: ${uiPx(INVENTORY_TAB_HEIGHT_U - (SHORT_FRAME_HEIGHT_U + FRAME_PADDING_HEIGHT_U))};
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
       * A hole in the grid: still a visible box, but flat — no lit bevel, the recess's own shade —
       * so it reads as "space you have" rather than "something you can act on". The cursor lights
       * only its border; the fill stays flat.
       */
      .slot-cell.inv-cell--inactive {
        --bv-frame-top: var(--ui-inset-shade);
        --bv-frame: var(--ui-inset-shade);
        --bv-frame-shade: var(--ui-inset-shade);
        --bv-face: var(--ui-inventory-recess);
      }
      .slot-cell.inv-cell--inactive.slot-cell--lit {
        --bv-frame-top: var(--ui-corner-mark);
        --bv-frame: var(--ui-corner-mark);
        --bv-frame-shade: var(--ui-text-dim);
      }
      /*
       * How full the pack is: a small plate pinned *across* the grid frame's bottom-right corner — a
       * badge on the box reads as a label for the panel, where the same chip tucked inside reads as one
       * more thing in the grid. Brass once nearly full, danger red when it is.
       */
      .inv-capacity {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-metal-light);
        --bv-frame: var(--ui-metal);
        --bv-frame-shade: var(--ui-metal-shade);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-panel-dark);
        --bv-face-shade: var(--ui-panel-dark-shade);
        position: absolute;
        right: ${uiPx(-14)};
        bottom: calc(${uiPx(-14)} - ${artPx(FRAME_CHROME_ART)});
        z-index: 2;
        padding: calc(${artPx(3)} + ${uiPx(1)}) calc(${artPx(3)} + ${uiPx(5)});
        font-size: var(--ui-font-caption);
        line-height: 1;
        letter-spacing: 0.08em;
        color: var(--ui-text-accent);
        pointer-events: none;
      }
${bunkerBevelCss('.inv-capacity', { chamfer: 1, frame: 1, positioned: false })}
      .inv-capacity--near {
        --bv-frame-top: var(--ui-brass-light);
        --bv-frame: var(--ui-brass);
        color: var(--ui-brass-light);
      }
      .inv-capacity--full {
        --bv-frame-top: var(--ui-red-bright);
        --bv-frame: var(--ui-danger-border);
        --bv-face: var(--ui-danger-bg);
        color: var(--ui-danger-text-hover);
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
         * Exactly the frame's width, never wider, and sitting directly on its top edge like browser
         * tabs. Absolute, so the strip neither widens .inv-content nor pushes the frame down off
         * the screen's centre; the fixed width is what lets the strip clip.
         */
        position: absolute;
        z-index: 1;
        bottom: 100%;
        left: 0;
        width: 100%;
        display: flex;
        flex-direction: row;
        align-items: flex-end;
        justify-content: flex-start;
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
        /* Room for the cursor marks to hover outside the active tab; the negative margin cancels it. */
        padding: ${artPx(2)} ${artPx(2)} ${artPx(4)};
        margin: ${artPx(-2)} ${artPx(-2)} ${artPx(-4)};
      }
      .inv-tab-track {
        display: flex;
        flex-direction: row;
        align-items: flex-end;
        gap: ${artPx(1)};
        width: max-content;
      }
      /*
       * One tab chip: a plate stepped at its top corners only, its bottom flush on the frame's top
       * edge. Corner marks appear on the active tab only while the cursor is on the strip. Widths are
       * content-driven, because every tab shows its label.
       */
      .inv-tab {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-button-frame);
        --bv-frame: var(--ui-inner-line);
        --bv-frame-shade: var(--ui-inner-line);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-panel-dark);
        --bv-face-shade: var(--ui-panel-dark-shade);
        box-sizing: border-box;
        flex: none;
        display: flex;
        align-items: center;
        gap: ${uiPx(6)};
        padding: calc(${artPx(2)} + ${uiPx(5)}) calc(${artPx(2)} + ${uiPx(10)}) ${uiPx(5)};
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        white-space: nowrap;
        color: var(--ui-text-muted);
        user-select: none;
      }
${bunkerBevelCss('.inv-tab', { chamfer: 2, frame: 1, recess: 0, faceLayers: [BUNKER_TEXTURE.grimeFace] })}
      .inv-tab::before { clip-path: ${steppedCorners(2, 0, { tl: true, tr: true })}; }
      .inv-tab::after { clip-path: ${steppedCorners(1, 0, { tl: true, tr: true })}; }
      /*
       * The active tab is the frame's own plate pulled up: the panel face, a brass top line, and it
       * drops one art pixel over the frame's top outline so the two read as one piece.
       */
      .inv-tab.active {
        --bv-face: var(--ui-panel);
        --bv-face-shade: var(--ui-brass);
        --bv-frame-top: var(--ui-brass-light);
        --bv-frame: var(--ui-metal-light);
        --bv-frame-shade: var(--ui-metal-light);
        z-index: 1;
        margin-bottom: calc(${artPx(1)} * -1);
        padding-bottom: calc(${uiPx(5)} + ${artPx(1)});
        color: var(--ui-button-text-hover);
        text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
      }
      .inv-tab.active::after {
        inset: ${artPx(1)} ${artPx(1)} 0;
        border-bottom-width: 0;
      }
      /* Hovers just outside the chip, inside the strip's padding so the clip doesn't cut it. */
      .inv-tab > .ui-corner-marks__frame {
        inset: ${artPx(-2)};
      }
      .inv-tab__icon {
        width: ${uiPx(20)};
        height: ${uiPx(20)};
        flex: none;
        image-rendering: pixelated;
        opacity: 0.5;
        filter: grayscale(0.6);
      }
      .inv-tab.active .inv-tab__icon {
        opacity: 1;
        filter: none;
      }
      /*
       * The grid recess, its cells and the .dimmed treatment live in components/ItemGrid.ts — the
       * chest overlay draws the same matrix, and src/ui/ forbids it importing this surface. The slot
       * box itself — ring, icon, rarity, count — is components/SlotCell.ts, which the weapon and gear
       * rows below use too.
       */
      .inv-slot-row {
        display: flex;
        flex-direction: row;
        gap: ${uiPx(CELL_GAP_U)};
      }
      /* The armor slots stack in one column down the gear box. */
      .inv-armor-row {
        flex-direction: column;
      }
      /*
       * A pending equip's destination: lit like the cursor, plus a brass ring just inside its band —
       * there the arrows choose *where the item lands*, which deserves more weight than inspecting.
       * Scoped to .slot-cell rather than .inv-slot-entry so it also reaches the live SlotBarHUD's
       * cells when this menu borrows them for the weapon row.
       */
      .slot-cell.destination {
        --bv-recess: var(--ui-brass-light);
      }
      /* ═══ Journal tab ═══ */
      /* The card list. The short frame's row layout puts the shared scrollbar on its right,
         stretched to the frame's height. Scrolled from update() by paneScroll; native bar hidden. */
      .inv-dex-scroll {
        flex: 1;
        min-height: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        gap: ${uiPx(SECTION_GAP_U)};
      }
      /* Text rows, roughly a quarter of the pane tall, then a line break before the cards.
         Part of the scrolling content, so it scrolls away with the cards. */
      .inv-dex-header {
        flex: 0 0 auto;
        min-height: 25%;
        display: flex;
        flex-direction: column;
        gap: ${uiPx(SECTION_GAP_U)};
        padding-bottom: ${uiPx(SECTION_GAP_U)};
        border-bottom: ${artPx(1)} solid var(--ui-border-dark);
      }
      .inv-dex-header-row {
        flex: 1;
        display: flex;
        align-items: center;
        gap: ${uiPx(10)};
        padding-left: ${uiPx(12)};
        color: var(--ui-text-primary);
      }
      .inv-dex-stat-label {
        color: var(--ui-text-accent-light);
      }
      /* Days alive as pencilled tally marks — see tallyMarksHtml for the per-stroke wobble. */
      .inv-tally {
        display: flex;
        flex-wrap: wrap;
        gap: ${uiPx(4)} ${uiPx(12)};
      }
      .inv-tally-group {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: ${uiPx(5)};
        height: 1.4em;
      }
      .inv-tally-stroke,
      .inv-tally-slash {
        display: block;
        background: var(--ui-brass-light);
        border-radius: 40% / 8%;
        opacity: 0.92;
      }
      .inv-tally-stroke {
        width: ${uiPx(3)};
        height: var(--tally-length);
        transform: translateY(var(--tally-shift)) rotate(var(--tally-tilt));
      }
      /* The fifth mark, struck corner to corner across the four. */
      .inv-tally-slash {
        position: absolute;
        left: -15%;
        top: 50%;
        width: 130%;
        height: ${uiPx(3)};
        transform: translateY(var(--tally-shift)) rotate(calc(-28deg + var(--tally-tilt)));
      }
      .inv-dex-empty {
        margin: auto;
        color: var(--ui-text-dim);
      }
      /* One kill record on an inset plate: portrait, name over description, and the boss skull. */
      .ui-inset.inv-dex-card {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-border);
        --bv-frame: var(--ui-inner-line);
        --bv-frame-shade: var(--ui-inset-shade);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-panel-dark);
        --bv-face-shade: var(--ui-panel-dark-shade);
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: ${uiPx(10)};
        padding: calc(${artPx(3)} + ${uiPx(6)}) calc(${artPx(3)} + ${uiPx(10)});
      }
${bunkerBevelCss('.ui-inset.inv-dex-card', { chamfer: 2, frame: 1, faceLayers: [BUNKER_TEXTURE.grimeFace] })}
      /* A boss record wears the rusted danger plate, so it reads as different before the skull does. */
      .ui-inset.inv-dex-card--boss {
        --bv-frame-top: var(--ui-red-bright);
        --bv-frame: var(--ui-danger-frame);
        --bv-frame-shade: var(--ui-danger-frame);
        --bv-face: var(--ui-danger-bg);
      }
      /* Always drawn, art or not, so a card with no profile pic yet still lines up with the rest. */
      .inv-dex-portrait {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-bg-black);
        --bv-frame: var(--ui-bg-black);
        --bv-frame-shade: var(--ui-metal);
        --bv-recess: var(--ui-inventory-recess);
        --bv-face: var(--ui-inventory-recess);
        --bv-face-shade: var(--ui-inventory-recess);
        flex: 0 0 auto;
        width: ${uiPx(DEX_PORTRAIT_U)};
        height: ${uiPx(DEX_PORTRAIT_U)};
      }
${bunkerBevelCss('.inv-dex-portrait', { chamfer: 2, frame: 1, recess: 0 })}
      .inv-dex-portrait img {
        position: absolute;
        inset: ${artPx(2)};
        display: block;
        width: calc(100% - ${artPx(4)});
        height: calc(100% - ${artPx(4)});
        clip-path: ${steppedCorners(1)};
        image-rendering: pixelated;
      }
      .inv-dex-placeholder {
        position: absolute;
        inset: ${artPx(2)};
        clip-path: ${steppedCorners(1)};
      }
      .inv-dex-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: ${uiPx(4)};
      }
      .inv-dex-text .ui-panel-title {
        letter-spacing: 0.06em;
        color: var(--ui-text-accent-light);
        text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
      }
      .inv-dex-card--boss .ui-panel-title {
        color: var(--ui-danger-text-hover);
      }
      /* A stepped chip after a boss's name. */
      .inv-dex-tag {
        margin-left: ${uiPx(6)};
        padding: 0 ${artPx(2)};
        font-size: var(--ui-font-caption);
        vertical-align: middle;
        color: var(--ui-bg-black);
        background: var(--ui-danger-text);
        clip-path: ${steppedCorners(1)};
        text-shadow: none;
      }
      .inv-dex-desc {
        font-size: var(--ui-font-caption);
        line-height: 1.35;
        color: var(--ui-text-primary);
      }
      /* The 9×9 skull at four UI units per art pixel — --ui-slot-art is a whole pixel at every
         scale step, so the art stays crisp. */
      .inv-dex-skull {
        flex: 0 0 auto;
        width: calc(var(--ui-slot-art) * 9);
        height: calc(var(--ui-slot-art) * 9);
      }
      /* ═══ Item tooltip / action popup content ═══ */
      .detail-name {
        font-size: var(--ui-font-heading);
        color: var(--ui-text-accent-light);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        margin-bottom: ${uiPx(4)};
        text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
      }
      /* The rarity tag: a stepped chip in the tier's colour — the same token as its slot ring. */
      .detail-rarity {
        display: inline-block;
        margin-bottom: ${uiPx(6)};
        padding: ${artPx(1)} ${artPx(3)};
        font-size: var(--ui-font-caption);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--ui-bg-black);
        background: var(--rarity, var(--ui-text-muted));
        clip-path: ${steppedCorners(1)};
      }
      .detail-rarity--rare { --rarity: var(--ui-rarity-rare); }
      .detail-rarity--epic { --rarity: var(--ui-rarity-epic); }
      .detail-rarity--legendary { --rarity: var(--ui-rarity-legendary); }
      .detail-description {
        font-size: var(--ui-font-body);
        color: var(--ui-text-primary);
        margin-bottom: ${uiPx(4)};
        line-height: 1.3;
      }
      /* A multiplier line is a buff, so it takes the confirm green. */
      .detail-description--stat {
        color: var(--ui-confirm-text);
      }
      /* An engraved divider: a dark art pixel over a lit one. */
      .detail-meta-divider {
        height: ${artPx(2)};
        margin: ${uiPx(6)} 0;
        background: linear-gradient(to bottom, var(--ui-bg-black) 0 ${artPx(1)}, var(--ui-inner-line) ${artPx(1)});
      }
      .detail-stat {
        font-size: var(--ui-font-body);
        color: var(--ui-text-muted);
      }
      /* The action popup is a list of key rows, so it is tighter than the text tooltip. */
      .inv-action-popup .ui-atip__body {
        padding: calc(${artPx(4)} + ${uiPx(4)}) calc(${artPx(4)} + ${uiPx(6)});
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

/**
 * The item tooltip's content — the same lines the old side detail panel showed, now anchored to
 * the cell they describe. A free function because it reads nothing but the definition.
 */
function itemDetailHtml(def: (typeof ITEM_REGISTRY)[string]): string {
	const rarity = def.metadata?._rarity;
	let html = `<div class="detail-name">${def.name}</div>`;
	if (rarity) {
		const tint = TINTED_RARITIES.has(rarity) ? ` detail-rarity--${rarity}` : '';
		html += `<div class="detail-rarity${tint}">${rarity}</div>`;
	}
	html += `<div class="detail-description">${def.description}</div>`;
	// Multipliers get their own readable lines ("Speed ×1.5") ahead of the raw metadata dump
	// below, so gear can be compared before it's equipped.
	for (const stat of Object.values(StatMultiplier)) {
		const multiplier = def.metadata?.[stat];
		if (multiplier === undefined || multiplier === NEUTRAL_MULTIPLIER) continue;
		html += `<div class="detail-description detail-description--stat">${MULTIPLIER_LABELS[stat]} ${formatMultiplier(multiplier)}</div>`;
	}
	if (def.metadata) {
		// Multipliers are excluded here — they're already shown as formatted lines above, and
		// would otherwise repeat as raw `speedMultiplier: 1.5` entries.
		const multiplierKeys = Object.values(StatMultiplier) as string[];
		const visibleEntries = Object.entries(def.metadata).filter(
			([key]) => !key.startsWith('_') && !multiplierKeys.includes(key),
		);
		if (visibleEntries.length > 0) {
			html += '<div class="detail-meta-divider"></div>';
			for (const [key, value] of visibleEntries) {
				html += `<div class="detail-stat">${key}: ${value}</div>`;
			}
		}
	}
	return html;
}
