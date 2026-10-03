/**
 * ScrollBar — the decorative scrollbar: a recessed track with a thumb sized and placed by the
 * visible window. Shared by the inventory grid (which scrolls by cursor row) and the Monsterdex
 * pane (which scrolls by px), so the two read as the same control.
 *
 * Deliberately not clickable — every pane that carries one scrolls from the keyboard, and a
 * draggable bar would be a second, disagreeing way to move the viewport. It stretches to its
 * flex row's height, so the surface sizes it by sizing the pane beside it.
 */
import { UI_THEME, uiPx } from '../styles/SharedStyles';

/** Width of the track (UI units). */
export const SCROLLBAR_WIDTH_U = 8;

/**
 * The bar's markup. `viewFraction` is the share of the content visible at once (the thumb's
 * height) and `offsetFraction` how far down the window starts (its top), both of the full content.
 */
export function scrollBarHtml(viewFraction = 1, offsetFraction = 0): string {
  return '<div class="ui-scrollbar">'
    + `<div class="ui-scrollbar__thumb" style="${thumbStyle(viewFraction, offsetFraction)}"></div>`
    + '</div>';
}

/** Points a rendered bar at a pane's live scroll position — for panes that need measuring. */
export function syncScrollBarToPane(bar: HTMLElement, pane: HTMLElement) {
  const thumb = bar.querySelector('.ui-scrollbar__thumb') as HTMLElement | null;
  if (!thumb) return;
  const total = pane.scrollHeight || 1;
  thumb.style.cssText = thumbStyle(pane.clientHeight / total, pane.scrollTop / total);
}

function thumbStyle(viewFraction: number, offsetFraction: number): string {
  const height = Math.min(1, viewFraction) * 100;
  const top = Math.max(0, Math.min(1 - Math.min(1, viewFraction), offsetFraction)) * 100;
  return `height:${height}%;top:${top}%`;
}

let stylesInjected = false;

/** Registers the bar's CSS. Idempotent, so every surface can call it from its constructor. */
export function injectScrollBarStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    .ui-scrollbar {
      position: relative;
      flex: 0 0 auto;
      align-self: stretch;
      width: ${uiPx(SCROLLBAR_WIDTH_U)};
      background: ${UI_THEME.inventoryRecess};
      border: var(--ui-line) solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
    }
    .ui-scrollbar__thumb {
      position: absolute;
      left: 0;
      right: 0;
      min-height: ${uiPx(10)};
      background: var(--ui-border-light);
    }
  `;
  document.head.appendChild(style);
}
