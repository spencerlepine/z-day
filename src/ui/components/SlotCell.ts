/**
 * SlotCell — the one item slot box, drawn identically by the HUD slot bar, the inventory grid,
 * the inventory's weapon and gear rows, and the chest.
 *
 * Layout is on a 16-pixel grid of `SLOT_ART_U` UI units per cell pixel: 64u square, 8u apart, the
 * icon inset 8u. Every scale step is a quarter-multiple, so those land on whole screen pixels. The
 * exported sizes are in UI units: write them through `uiPx()`, and do layout arithmetic on them before
 * wrapping, never after.
 *
 * The ring itself is the bunker bevel in `--ui-art` pixels (see BunkerStyles.ts) — outline, one lit
 * band, one recess, then the face — so it matches every other bunker frame rather than the slot
 * sheet's twice-as-coarse pixel. Its 3 art px always fit inside the 8u icon inset. The HUD and every
 * menu share the one box.
 *
 * What lives here is only the box and what sits in it: the ring, the item icon, the rarity ring,
 * the quantity badge, and the slot number. What a cell *means* — cursor, dimmed, a pending
 * equip — is each surface's call; they opt in by adding `slot-cell--lit` and their own classes beside `slot-cell`.
 */
import {
	ITEM_REGISTRY,
	Rarity,
	type ItemDef,
} from '../../entities/items/ItemRegistry';
import { type gameStore, WEAPON_SLOT_COUNT } from '../../state/gameStore';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { resolveAssetPath } from '../../utils/assetPath';
import {
	artPx,
	BUNKER_TEXTURE,
	bunkerBevelCss,
	injectBunkerStyles,
	steppedCorners,
} from '../styles/BunkerStyles';
import { uiPx } from '../styles/SharedStyles';

/** UI units per art pixel. Must stay a multiple of 4 — see the docblock. */
export const SLOT_ART_U = 4;

/** One slot's side on its 16-pixel layout grid. */
const SLOT_ART_PX = 16;
/** Space between neighbouring slots (grid px). */
const SLOT_GAP_ART_PX = 2;
/**
 * From the slot's outer edge to the icon (grid px). The icon is stretched to fill what is left
 * whatever the sprite's native size — item frames range from 16px to 1024px, all square.
 */
const ICON_INSET_ART_PX = 2;

/** A slot's side: 64u — 112px (~10% of height) at 1080p; see the table in SharedStyles.ts. */
export const SLOT_CELL_U = SLOT_ART_PX * SLOT_ART_U;
export const SLOT_GAP_U = SLOT_GAP_ART_PX * SLOT_ART_U;
export const SLOT_ICON_INSET_U = ICON_INSET_ART_PX * SLOT_ART_U;

/** An empty typed slot's silhouette art size, in art pixels — one texel per `--ui-art`. */
const SILHOUETTE_ART_PX = 16;

/**
 * The slot bar's off-hand cell, drawn after the weapon slots. It holds `gameStore.equippedOffhand`
 * rather than an `equippedSlots` entry, so it is never the active slot.
 */
export const OFFHAND_SLOT_INDEX = WEAPON_SLOT_COUNT;
/** The off-hand cell's empty-slot silhouette. */
export const OFFHAND_SILHOUETTE_SRC =
	'/sprites/ui/24x24-silhouette-offhand.png';

/**
 * The inventory menu's borrowed state for the HUD slot bar — see `InventoryOverlay`'s "One cursor
 * over three regions". `highlightIndex` is the one slot the menu's cursor (or a pending equip's
 * destination) is on, or null when the menu's cursor is elsewhere entirely, in which case nothing
 * on the bar lights up. `OFFHAND_SLOT_INDEX` is the off-hand cell.
 */
export interface SlotBarMenuState {
	highlightIndex: number | null;
	/** The destination of a pending equip — the lit slot plus the brass "destination" ring. */
	isDestination: boolean;
	/** Outside DEFAULT every slot but the highlighted one dims, same rule as the grid and armor row. */
	dimmed: boolean;
	/** The drop-hold ring markup, drawn over the highlighted slot while a hold is in flight. */
	holdRingHtml: string;
}

/** What the inventory menu needs of the HUD slot bar it borrows — `SlotBarHUD` implements it. */
export interface SlotBarMenuHost {
	setMenuState(state: SlotBarMenuState): void;
	/** The DOM element behind slot `index`, so the menu can anchor its tooltip to it. */
	getSlotElement(index: number): HTMLElement | null;
}

/** The pixel silhouette an empty typed slot (a gear slot, the off-hand) draws as its hint. */
export function slotSilhouetteHtml(src: string): string {
	return `<div class="slot-cell__silhouette" style="background-image:url(${resolveAssetPath(src)})"></div>`;
}

/** The item's sprite, inset inside the ring. */
export function slotIconHtml(def: ItemDef | undefined): string {
	return `<div class="slot-cell__icon">${spriteIconHtml(def?.sprite || '')}</div>`;
}

/** A non-common item's rarity ring, drawn over the slot's own. Empty for common or unrated. */
export function slotRarityHtml(def: ItemDef | undefined): string {
	const rarity = def?.metadata?._rarity;
	return rarity && rarity !== Rarity.COMMON
		? `<span class="slot-cell__rarity slot-cell__rarity--${rarity}"></span>`
		: '';
}

/** The count in the bottom-right corner. `extraClass` is for a surface's own effect on it. */
export function slotQtyHtml(count: number, extraClass = ''): string {
	return `<span class="slot-cell__qty${extraClass ? ` ${extraClass}` : ''}">${count}</span>`;
}

/** The slot number in the top-left corner. */
export function slotKeyHtml(label: string | number): string {
	return `<span class="slot-cell__key">${label}</span>`;
}

/**
 * What an equipped weapon slot counts: the ammo it feeds on for any weapon that takes ammo (guns,
 * the grenade launcher), the whole stack for a stackable, and nothing for a single item.
 */
export function equippedSlotCount(
	state: ReturnType<typeof gameStore.getState>,
	itemId: string,
): number | null {
	const def = ITEM_REGISTRY[itemId];
	if (def?.metadata?._weaponType !== undefined && def.metadata._ammoType) {
		return state.getItemCount(def.metadata._ammoType as string);
	}
	return def?.stackable ? state.getItemCount(itemId) : null;
}

let stylesInjected = false;

/** Registers the slot CSS. Idempotent, so every surface calls it from its constructor. */
export function injectSlotCellStyles() {
	if (stylesInjected) return;
	stylesInjected = true;

	injectBunkerStyles();

	const style = document.createElement('style');
	style.textContent = `
    .slot-cell {
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-border);
      --bv-frame: var(--ui-border);
      --bv-frame-shade: var(--ui-slot-frame-shade);
      --bv-recess: var(--ui-bg-black);
      --bv-face: var(--ui-inventory-cell-empty);
      --bv-face-shade: var(--ui-inventory-recess);
      width: ${uiPx(SLOT_CELL_U)};
      height: ${uiPx(SLOT_CELL_U)};
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      image-rendering: pixelated;
    }
${bunkerBevelCss('.slot-cell', { chamfer: 2, frame: 1, frameLayers: [BUNKER_TEXTURE.grimeFrame] })}
    /* Occupied reads a shade lighter than empty — the fill hierarchy that makes the matrix legible. */
    .slot-cell:has(.slot-cell__icon) {
      --bv-face: var(--ui-inventory-cell);
      --bv-frame-top: var(--ui-border-light);
    }
    /*
     * Lit — the grid cursor, a slot-bar cursor, the frozen action cell, the HUD's active slot. One
     * treatment, so there is never more than one kind of highlight on screen. Bone rather than brass,
     * so it can't be mistaken for the legendary ring; the ivory outline still reads over bright grass
     * because the recess keeps a dark line between it and the icon.
     */
    .slot-cell.slot-cell--lit {
      --bv-outline: var(--ui-text);
      --bv-frame-top: var(--ui-corner-mark);
      --bv-frame: var(--ui-corner-mark);
      --bv-frame-shade: var(--ui-text-dim);
      --bv-face: var(--ui-inventory-cell-selected);
      --bv-face-shade: var(--ui-inventory-cell);
    }
    /* A gear or off-hand slot with nothing in it lights only its border; the fill stays the empty one. */
    .slot-cell.slot-cell--lit.slot-cell--hollow:not(:has(.slot-cell__icon)) {
      --bv-face: var(--ui-inventory-cell-empty);
      --bv-face-shade: var(--ui-inventory-recess);
    }
    .slot-cell__icon {
      position: absolute;
      inset: ${uiPx(SLOT_ICON_INSET_U)};
      z-index: 1;
      image-rendering: pixelated;
    }
    /*
     * A non-common item's rarity: a one-art-pixel band in the tier's colour over the ring's band.
     * Legendary adds a pip in each corner, so the top tier doesn't rest on colour alone. A lit ring
     * still wins — "where the cursor is" is the one thing a slot must never let the player lose.
     */
    .slot-cell__rarity {
      position: absolute;
      inset: ${artPx(1)};
      z-index: 1;
      box-sizing: border-box;
      border: ${artPx(1)} solid var(--rarity);
      clip-path: ${steppedCorners(1)};
      pointer-events: none;
    }
    .slot-cell__rarity--rare { --rarity: var(--ui-rarity-rare); }
    .slot-cell__rarity--epic { --rarity: var(--ui-rarity-epic); }
    .slot-cell__rarity--legendary {
      --rarity: var(--ui-rarity-legendary);
      background:
        linear-gradient(var(--rarity), var(--rarity)) left ${artPx(1)} top ${artPx(1)} / ${artPx(1)} ${artPx(1)} no-repeat,
        linear-gradient(var(--rarity), var(--rarity)) right ${artPx(1)} top ${artPx(1)} / ${artPx(1)} ${artPx(1)} no-repeat,
        linear-gradient(var(--rarity), var(--rarity)) left ${artPx(1)} bottom ${artPx(1)} / ${artPx(1)} ${artPx(1)} no-repeat,
        linear-gradient(var(--rarity), var(--rarity)) right ${artPx(1)} bottom ${artPx(1)} / ${artPx(1)} ${artPx(1)} no-repeat;
    }
    .slot-cell--lit .slot-cell__rarity {
      display: none;
    }
    /* Hard drop line, no blur, so the digits stay legible over any icon. */
    .slot-cell__qty {
      position: absolute;
      bottom: ${artPx(2)};
      right: ${artPx(3)};
      z-index: 4;
      font-size: ${uiPx(14)};
      line-height: 1;
      font-family: var(--font-game);
      color: var(--ui-text);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black), 0 var(--ui-line) 0 var(--ui-bg-black);
      pointer-events: none;
    }
    .slot-cell__key {
      position: absolute;
      top: ${artPx(3)};
      left: ${artPx(4)};
      z-index: 4;
      font-size: var(--ui-font-caption);
      line-height: 1;
      font-family: var(--font-game);
      color: var(--ui-text-dim);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
      pointer-events: none;
    }
    .slot-cell--lit .slot-cell__key {
      color: var(--ui-button-text-hover);
    }
    .slot-cell__silhouette {
      width: ${artPx(SILHOUETTE_ART_PX)};
      height: ${artPx(SILHOUETTE_ART_PX)};
      background: center / 100% 100% no-repeat;
      image-rendering: pixelated;
    }
    .slot-cell--lit .slot-cell__silhouette {
      filter: brightness(1.35);
    }
    /* Gear and off-hand hints stay dim, lit or not, so an empty slot never reads as the active one. */
    .slot-cell--hollow .slot-cell__silhouette {
      filter: brightness(0.6);
    }
  `;
	document.head.appendChild(style);
}
