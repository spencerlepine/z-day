/**
 * PickupLogHUD — plain-text names of just-collected items, in the bottom-left corner, stacked
 * above the key hint's backpack icon so the two don't overlap, and left-aligned to the backpack
 * glyph itself rather than its icon box (see `BACKPACK_ICON_LEFT_INSET_U`).
 *
 * The loot tooltip shows only the key, so this is where the player reads what they picked up.
 * Each line is prefixed `+ `, so a stack of pickups reads as additions. Each pickup adds a line;
 * lines stack upward with the earliest at the bottom, and each expires on its own timer, so the
 * oldest leaves first. No chrome — the same plain text as the title screen's version string.
 *
 * Timed by `update(dt)` from the game loop rather than `setTimeout`, so a line doesn't expire
 * behind the inventory or a pause.
 */
import { ITEM_REGISTRY, Rarity } from '../../entities/items/ItemRegistry';
import { BACKPACK_ICON_LEFT_INSET_U, ICON_GAP_U, ICON_U } from './GameKeyHintHUD';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';
import { uiPx } from '../styles/SharedStyles';

/** Seconds a line stays up, the last `FADE_DURATION` of it fading out. */
const LINE_DURATION = 2;
const FADE_DURATION = 0.4;
/** Lines beyond this drop the oldest early, so a looted pile can't climb the screen. */
const MAX_LINES = 6;

interface LogLine {
  el: HTMLDivElement;
  remaining: number;
}

export class PickupLogHUD {
  private container: HTMLDivElement;
  /** Oldest first. */
  private lines: LogLine[] = [];

  constructor() {
    injectStyles();
    this.container = document.createElement('div');
    this.container.id = 'hud-pickup-log';
    safeAreaRoot().appendChild(this.container);
    this.setVisible(false);
  }

  /** Logs a pickup of `quantity` × `itemId`. */
  push(itemId: string, quantity: number) {
    const def = ITEM_REGISTRY[itemId];
    const name = def?.name ?? itemId;
    const rarity = def?.metadata?._rarity;
    const el = document.createElement('div');
    // Common and unrated stay white; the rest wear the slot ring's `--ui-rarity-*` colour.
    el.className = rarity && rarity !== Rarity.COMMON ? `pickup-log__line pickup-log__line--${rarity}` : 'pickup-log__line';
    el.textContent = quantity > 1 ? `+ ${name} x${quantity}` : `+ ${name}`;
    this.container.appendChild(el);
    this.lines.push({ el, remaining: LINE_DURATION });
    while (this.lines.length > MAX_LINES) this.lines.shift()!.el.remove();
  }

  update(dt: number) {
    for (const line of this.lines) {
      line.remaining -= dt;
      line.el.style.opacity = String(Math.max(0, Math.min(1, line.remaining / FADE_DURATION)));
    }
    while (this.lines.length && this.lines[0].remaining <= 0) this.lines.shift()!.el.remove();
  }

  /** Drops every line (map change, death, respawn). */
  clear() {
    for (const line of this.lines) line.el.remove();
    this.lines = [];
  }

  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'flex' : 'none';
  }
}

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /*
     * Flush with the safe area's bottom-left corner, lifted clear of the key hint's backpack
     * icon below it. Reversed, so the first line sits at the bottom.
     */
    #hud-pickup-log {
      position: absolute;
      left: ${uiPx(BACKPACK_ICON_LEFT_INSET_U)};
      bottom: ${uiPx(ICON_U + ICON_GAP_U)};
      display: none;
      flex-direction: column-reverse;
      align-items: flex-start;
      z-index: ${UILayer.HUD};
      pointer-events: none;
    }
    .pickup-log__line {
      font-family: var(--font-game);
      font-size: var(--ui-font-caption);
      color: var(--ui-text);
      white-space: nowrap;
    }
    .pickup-log__line--rare { color: var(--ui-rarity-rare); }
    .pickup-log__line--epic { color: var(--ui-rarity-epic); }
    .pickup-log__line--legendary { color: var(--ui-rarity-legendary); }
  `;
  document.head.appendChild(style);
}
