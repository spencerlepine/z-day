/**
 * MenuNavigation — keyboard cursor for the DOM-based menu screens.
 *
 * Attaches to a container, treats every `.ui-btn` inside it as a menu entry, and
 * drives selection from the keyboard alone (the game is fully keyboard-controlled).
 * Selection is delivered by synthesizing a click on the focused button, so screens
 * only need ordinary click handlers.
 *
 * Entries are stepped by both the slot-scroll keys (Q/E) and the arrow keys, so a
 * controller D-pad or stick works without any menu-specific mapping. The bindings
 * themselves live in `components/Input` — see `MENU_KEY_MAP` — so no raw key code
 * appears here.
 *
 * It is also the one place every menu's move/select click is played, for the same reason.
 *
 * **Two drivers, never both at once.** On the pre-game screens it listens for `keydown` on
 * `window`. In game (`isFrameInputLive()`), the window listener stands down and the game loop
 * calls `pumpMenuNavigation(input)` each frame instead, so the pause menu, the death screen and
 * the inventory's confirm prompt are driven by controller frames like every other in-game surface.
 */
import { Action, type Input, isFrameInputLive, MENU_KEY_MAP, MENU_KEY_MAP_NO_ARROWS } from '../../components/Input';
import { screenManager } from '../ScreenManager';

/** Cursor tick when the selection moves, and the firmer click when an entry is chosen. */
const MENU_MOVE_SOUND = '/sfx/ui/menu-move.ogg';
const MENU_SELECT_SOUND = '/sfx/ui/menu-select.ogg';

/** CSS class marking a focusable menu entry, and the class applied to the focused one. */
const MENU_BUTTON_CLASS = 'ui-btn';
const MENU_BUTTON_ACTIVE_CLASS = 'ui-btn--active';

/**
 * The press-feedback class and how long it stays on.
 *
 * A confirm keypress never triggers `:active`, so the 1px depress that a mouse click gets
 * for free has to be applied by hand here. Doing it in the one place every menu is driven
 * from is what gives every screen the feedback without a per-screen edit. ~90ms is long
 * enough to register at 60fps (5–6 frames) and short enough that it has already sprung back
 * by the time a screen transition finishes.
 */
const MENU_BUTTON_PRESSED_CLASS = 'ui-btn--pressed';
const PRESS_FEEDBACK_MS = 90;

/** Every attached navigation, in attach order, for `pumpMenuNavigation`. */
const attached = new Set<MenuNavigation>();

/**
 * Drives every attached menu from this frame's input. Called by the game loop once per iteration
 * while frames are live, after `Input.setFrame` and before anything else reads input — the same
 * moment a `window` keydown used to answer, so a prompt that swallows its press with
 * `clearJustPressed` still stops it acting twice.
 */
export function pumpMenuNavigation(input: Input) {
  for (const nav of [...attached]) nav.handleInput(input);
}

export class MenuNavigation {
  private buttons: HTMLElement[] = [];
  private cursor = 0;
  private active = false;
  private arrowKeysStepCursor = true;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private onBack: (() => void) | null = null;

  /**
   * Takes over keyboard navigation for a screen. Must be re-attached after any
   * re-render, since it captures the button elements as they exist at attach time.
   * The cursor starts on the first entry unless `startIndex` says otherwise.
   *
   * Pass `arrowKeysStepCursor: false` when the screen needs the arrow keys for something
   * else (a scrollable content pane, say); Q/E still step the cursor.
   */
  attach(
    container: HTMLElement,
    opts?: {
      onBack?: () => void;
      startIndex?: number;
      arrowKeysStepCursor?: boolean;
    },
  ) {
    this.detach();
    this.onBack = opts?.onBack ?? null;
    this.buttons = Array.from(container.querySelectorAll(`.${MENU_BUTTON_CLASS}`)).filter(
      (el) => !(el as HTMLButtonElement).disabled,
    ) as HTMLElement[];
    this.cursor = Math.min(Math.max(opts?.startIndex ?? 0, 0), Math.max(this.buttons.length - 1, 0));
    this.active = true;
    this.updateHighlight();

    this.arrowKeysStepCursor = opts?.arrowKeysStepCursor !== false;
    const keyMap = this.arrowKeysStepCursor ? MENU_KEY_MAP : MENU_KEY_MAP_NO_ARROWS;

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active || isFrameInputLive()) return;
      const action = keyMap[e.code];
      if (!action) return;

      e.preventDefault();
      this.apply(action);
    };

    window.addEventListener('keydown', this.keyHandler);
    attached.add(this);
  }

  /**
   * The frame-driven twin of the key handler: reads this frame's presses from `Input` and applies
   * the first that means something here. The d-pad steps like the arrow keys do.
   */
  handleInput(input: Input) {
    if (!this.active) return;
    const arrows = this.arrowKeysStepCursor;
    if (input.justPressed(Action.SLOT_LEFT) || (arrows && (input.justPressed(Action.UP) || input.justPressed(Action.LEFT)))) {
      this.apply(Action.SLOT_LEFT);
    } else if (input.justPressed(Action.SLOT_RIGHT) || (arrows && (input.justPressed(Action.DOWN) || input.justPressed(Action.RIGHT)))) {
      this.apply(Action.SLOT_RIGHT);
    } else if (input.justPressed(Action.ATTACK)) {
      this.apply(Action.ATTACK);
    } else if (input.justPressed(Action.BACK)) {
      this.apply(Action.BACK);
    }
  }

  private apply(action: Action) {
    if (action === Action.SLOT_LEFT) {
      this.step(-1);
    } else if (action === Action.SLOT_RIGHT) {
      this.step(1);
    } else if (action === Action.ATTACK) {
      const btn = this.buttons[this.cursor];
      if (btn) {
        this.flashPress(btn);
        screenManager.playSfx(MENU_SELECT_SOUND);
        btn.click();
      }
    } else if (action === Action.BACK) {
      this.onBack?.();
    }
  }

  /**
   * Index of the focused entry. Pass it back as `startIndex` when re-attaching after a
   * re-render, so a rebuild (e.g. hints relabelling for a new input source) doesn't throw
   * the player back to the first entry.
   */
  getCursor(): number {
    return this.cursor;
  }

  /** Releases the key listener and clears highlighting. Safe to call when not attached. */
  detach() {
    this.active = false;
    attached.delete(this);
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    for (const btn of this.buttons) {
      btn.classList.remove(MENU_BUTTON_ACTIVE_CLASS);
    }
    this.buttons = [];
  }

  /**
   * Moves the cursor by `delta` entries, wrapping at both ends. Every key that changes
   * the selection goes through here, so arrow keys and Q/E can never drift apart.
   */
  private step(delta: number) {
    if (this.buttons.length === 0) return;
    let nextCursor = this.cursor;
    for (let i = 0; i < this.buttons.length; i++) {
      nextCursor = (nextCursor + delta + this.buttons.length) % this.buttons.length;
      if (!(this.buttons[nextCursor] as HTMLButtonElement).disabled) {
        if (nextCursor !== this.cursor) screenManager.playSfx(MENU_MOVE_SOUND);
        this.cursor = nextCursor;
        break;
      }
    }
    this.updateHighlight();
  }

  /**
   * Depresses a button for a few frames so a keyboard confirm feels like a press.
   *
   * The class is removed on a timer rather than on keyup: a menu entry usually tears its own
   * screen down on the click below, and a keyup handler on a detached element would never
   * run — leaving the next screen's button stuck in the pressed state.
   */
  private flashPress(btn: HTMLElement) {
    btn.classList.add(MENU_BUTTON_PRESSED_CLASS);
    setTimeout(() => btn.classList.remove(MENU_BUTTON_PRESSED_CLASS), PRESS_FEEDBACK_MS);
  }

  private updateHighlight() {
    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i].classList.toggle(MENU_BUTTON_ACTIVE_CLASS, i === this.cursor);
    }
  }
}
