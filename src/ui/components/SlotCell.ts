/**
 * SlotCell — the one item slot box, drawn identically by the HUD slot bar, the inventory grid,
 * the inventory's weapon and gear rows, and the chest.
 *
 * Every measurement is taken on the slot sheet's own 16px art grid and multiplied by
 * `SLOT_ART_U` UI units per art pixel (`--ui-slot-art`). That is 4u, and every UI scale step is a
 * quarter-multiple, so an art pixel is a whole number of screen pixels at every step and each
 * border, gap and inset lands exactly — a fractional scale is what made the old 44px cells smear
 * their 1px ring across two pixels. The exported sizes are in UI units: write them through
 * `uiPx()`, and do layout arithmetic on them before wrapping, never after.
 *
 * What lives here is only the box and what sits in it: the bevelled ring
 * (`16x16-inventory-slots.png`, frame 0 normally, frame 1 lit), the item icon, the rarity ring,
 * the quantity badge, and the slot number. What a cell *means* — cursor, dimmed, a pending
 * equip — is each surface's call; they opt in by adding `slot-cell--lit` and their own classes beside `slot-cell`.
 */
import { ITEM_REGISTRY, Rarity, type ItemDef } from '../../entities/items/ItemRegistry';
import type { gameStore } from '../../state/gameStore';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { UI_THEME, uiPx } from '../styles/SharedStyles';

/** UI units per art pixel. Must stay a multiple of 4 — see the docblock. */
export const SLOT_ART_U = 4;

/** One slot: the 1px bevelled ring plus its 14px interior (art px). */
const SLOT_ART_PX = 16;
/** Space between neighbouring slots (art px). */
const SLOT_GAP_ART_PX = 2;
/**
 * Ring plus a 1px gap, from the slot's outer edge to the icon (art px). The icon is stretched to
 * fill what is left (12 art px) whatever the sprite's native size — item frames range from 16px
 * to 1024px, all square.
 */
const ICON_INSET_ART_PX = 2;

/** A slot's side: 64u — 112px (~10% of height) at 1080p; see the table in SharedStyles.ts. */
export const SLOT_CELL_U = SLOT_ART_PX * SLOT_ART_U;
export const SLOT_GAP_U = SLOT_GAP_ART_PX * SLOT_ART_U;
export const SLOT_ICON_INSET_U = ICON_INSET_ART_PX * SLOT_ART_U;

/** The item's sprite, inset inside the ring. */
export function slotIconHtml(def: ItemDef | undefined): string {
  return `<div class="slot-cell__icon">${spriteIconHtml(def?.sprite || '')}</div>`;
}

/** A non-common item's rarity ring, drawn over the slot's own. Empty for common or unrated. */
export function slotRarityHtml(def: ItemDef | undefined): string {
  const rarity = def?.metadata?._rarity;
  return rarity && rarity !== Rarity.COMMON
    ? spriteIconHtml(`outline-${rarity}`, 'slot-cell__rarity') : '';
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

  const style = document.createElement('style');
  style.textContent = `
    .slot-cell {
      width: ${uiPx(SLOT_CELL_U)};
      height: ${uiPx(SLOT_CELL_U)};
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      image-rendering: pixelated;
      background-color: ${UI_THEME.inventoryCell};
      background-image: url(/sprites/hud/16x16-inventory-slots.png);
      background-size: 200% 100%;
      background-position: 0% 0%;
      background-repeat: no-repeat;
    }
    /* The lit ring. Its interior is transparent, so the surface's own fill shows through. */
    .slot-cell.slot-cell--lit {
      background-position: 100% 0%;
    }
    .slot-cell__icon {
      position: absolute;
      inset: ${uiPx(SLOT_ICON_INSET_U)};
      image-rendering: pixelated;
    }
    /*
     * A non-common item's rarity takes over the slot's ring. A lit ring still wins — "where the
     * cursor is" / "which slot is live" is the one thing a slot must never let the player lose.
     */
    .slot-cell__rarity {
      position: absolute;
      inset: 0;
      image-rendering: pixelated;
      pointer-events: none;
    }
    .slot-cell--lit .slot-cell__rarity {
      display: none;
    }
    /*
     * Hard 1px drop shadow, no blur, so the digits stay legible over any icon. Pinned so the
     * number sits mostly inside the box, its shadow just grazing the ring.
     */
    .slot-cell__qty {
      position: absolute;
      bottom: var(--ui-line);
      right: ${uiPx(SLOT_ART_U)};
      z-index: 4;
      font-size: var(--ui-font-body);
      line-height: 1;
      font-family: var(--font-game);
      color: ${UI_THEME.text};
      text-shadow: var(--ui-line) var(--ui-line) 0 ${UI_THEME.bgBlack};
      pointer-events: none;
    }
    .slot-cell__key {
      position: absolute;
      top: ${uiPx(SLOT_ART_U + 2)};
      left: ${uiPx(SLOT_ART_U + 3)};
      z-index: 4;
      font-size: var(--ui-font-caption);
      line-height: 1;
      font-family: var(--font-game);
      color: ${UI_THEME.textDim};
      text-shadow: var(--ui-line) var(--ui-line) 0 ${UI_THEME.bgBlack};
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}
