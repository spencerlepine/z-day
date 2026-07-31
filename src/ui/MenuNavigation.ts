/**
 * MenuNavigation — keyboard cursor for the DOM-based menu screens.
 *
 * Attaches to a container, treats every `.ui-btn` inside it as a menu entry, and
 * drives selection from the keyboard alone (the game is fully keyboard-controlled).
 * Selection is delivered by synthesizing a click on the focused button, so screens
 * only need ordinary click handlers.
 *
 * Menus deliberately use the slot-scroll keys rather than the arrow keys to move
 * between entries, keeping arrows free for gameplay and grid cursors.
 */
import { Action } from '../components/Input';

const MENU_KEY_MAP: Record<string, Action> = {
  KeyQ: Action.SLOT_LEFT,
  KeyE: Action.SLOT_RIGHT,
  KeyD: Action.ATTACK,
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

/** CSS class marking a focusable menu entry, and the class applied to the focused one. */
const MENU_BUTTON_CLASS = 'ui-btn';
const MENU_BUTTON_ACTIVE_CLASS = 'ui-btn--active';

export class MenuNavigation {
  private buttons: HTMLElement[] = [];
  private cursor = 0;
  private active = false;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private onSelect: ((btn: HTMLElement) => void) | null = null;
  private onBack: (() => void) | null = null;

  /**
   * Takes over keyboard navigation for a screen. Must be re-attached after any
   * re-render, since it captures the button elements as they exist at attach time.
   * The cursor starts on the first entry unless `startIndex` says otherwise.
   */
  attach(
    container: HTMLElement,
    opts?: { onSelect?: (btn: HTMLElement) => void; onBack?: () => void; startIndex?: number },
  ) {
    this.detach();
    this.onSelect = opts?.onSelect ?? null;
    this.onBack = opts?.onBack ?? null;
    this.buttons = Array.from(container.querySelectorAll(`.${MENU_BUTTON_CLASS}`));
    this.cursor = Math.min(Math.max(opts?.startIndex ?? 0, 0), Math.max(this.buttons.length - 1, 0));
    this.active = true;
    this.updateHighlight();

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
      const action = MENU_KEY_MAP[e.code];
      if (!action) return;

      e.preventDefault();
      if (action === Action.SLOT_LEFT) {
        this.cursor = (this.cursor - 1 + this.buttons.length) % this.buttons.length;
        this.updateHighlight();
      } else if (action === Action.SLOT_RIGHT) {
        this.cursor = (this.cursor + 1) % this.buttons.length;
        this.updateHighlight();
      } else if (action === Action.ATTACK) {
        const btn = this.buttons[this.cursor];
        if (btn) {
          btn.click();
          this.onSelect?.(btn);
        }
      } else if (action === Action.BACK) {
        this.onBack?.();
      }
    };

    window.addEventListener('keydown', this.keyHandler);
  }

  /** Releases the key listener and clears highlighting. Safe to call when not attached. */
  detach() {
    this.active = false;
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    for (const btn of this.buttons) {
      btn.classList.remove(MENU_BUTTON_ACTIVE_CLASS);
    }
    this.buttons = [];
  }

  private updateHighlight() {
    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i].classList.toggle(MENU_BUTTON_ACTIVE_CLASS, i === this.cursor);
    }
  }
}
