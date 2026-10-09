/**
 * ConsumeGhost — the "it's gone" cue when an item is consumed: a fully dark silhouette of its
 * sprite that rises half a cell out of the slot and fades, drawn *behind* the slot's own icon so a
 * stack that still has items keeps its art on top.
 *
 * Both surfaces that show slots rebuild their markup — the inventory every frame, the HUD bar on
 * any change — so a ghost can't be a DOM node someone appends once. Instead this module is a
 * registry of live ghosts keyed by cell (`grid:<storeIndex>`, `bar:<slotIndex>`), and each surface
 * bakes `consumeGhostHtml(key)` into the cell it draws. The markup carries a negative
 * `animation-delay` of the ghost's age, so a rebuild resumes the float exactly where it was.
 */
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { uiPx } from '../styles/SharedStyles';
import { SLOT_CELL_U, SLOT_ICON_INSET_U } from './SlotCell';

/** How long a ghost floats before it's gone (ms). */
const GHOST_MS = 600;

/** How far it rises: half a slot (UI units). */
const GHOST_RISE_U = SLOT_CELL_U / 2;

const ghosts = new Map<string, { sprite: string; start: number }[]>();

/** Bumped on every spawn, so a surface with a render guard knows to redraw. */
let version = 0;

/** Starts a ghost of `itemId` in cell `key`. */
export function spawnConsumeGhost(key: string, itemId: string): void {
  const sprite = ITEM_REGISTRY[itemId]?.sprite;
  if (!sprite) return;
  const now = performance.now();
  const live = (ghosts.get(key) ?? []).filter((g) => now - g.start < GHOST_MS);
  live.push({ sprite, start: now });
  ghosts.set(key, live);
  version++;
}

/** The live ghosts for cell `key`, as markup to put inside the cell. Drops expired ones. */
export function consumeGhostHtml(key: string): string {
  const live = ghosts.get(key);
  if (!live) return '';
  const now = performance.now();
  const current = live.filter((g) => now - g.start < GHOST_MS);
  if (current.length === 0) {
    ghosts.delete(key);
    return '';
  }
  ghosts.set(key, current);
  return current.map((g) =>
    `<div class="slot-cell__ghost" style="animation-delay:${-(now - g.start)}ms">${spriteIconHtml(g.sprite)}</div>`,
  ).join('');
}

/** Changes whenever a ghost spawns — fold it into a render guard's key. */
export function consumeGhostVersion(): number {
  return version;
}

let stylesInjected = false;

/** Registers the ghost CSS. Idempotent. */
export function injectConsumeGhostStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    /* Over the cell's face (z -1) and under its icon (z 1) — see the docblock. */
    .slot-cell__ghost {
      position: absolute;
      inset: ${uiPx(SLOT_ICON_INSET_U)};
      z-index: 0;
      image-rendering: pixelated;
      pointer-events: none;
      filter: brightness(0);
      animation: slot-cell-ghost ${GHOST_MS}ms ease-out both;
    }
    @keyframes slot-cell-ghost {
      from { transform: translateY(0); opacity: 0.85; }
      to   { transform: translateY(calc(${uiPx(GHOST_RISE_U)} * -1)); opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .slot-cell__ghost { animation-name: slot-cell-ghost-fade; }
      @keyframes slot-cell-ghost-fade {
        from { opacity: 0.85; }
        to   { opacity: 0; }
      }
    }
  `;
  document.head.appendChild(style);
}
