/**
 * Input — controller-style input with modal state.
 *
 * D-Pad: Arrow keys (movement in gameplay, grid nav in inventory)
 * D (KeyD): attack / confirm-equip
 * W (KeyW): consume/use/pickup/interact
 * A (KeyA): open inventory
 * X (KeyX): roll in gameplay (equip when standing still), back/close in menus
 * LZ (KeyQ): scroll slot left
 * RZ (KeyE): scroll slot right
 * M (KeyM) / controller -: open the world map; in the map, -/+ zoom
 */
import { debugRuntime } from '../constants';

/** Logical input an action key maps to, decoupled from the physical key code. */
export enum Action {
  UP = 'up',
  DOWN = 'down',
  LEFT = 'left',
  RIGHT = 'right',
  ATTACK = 'attack',
  CONSUME = 'consume',
  INVENTORY_OPEN = 'inventory_open',
  BACK = 'back',
  /** Context-dependent gameplay key: rolls in gameplay, exits build mode while placing. */
  MISC = 'misc',
  PAUSE = 'pause',
  SLOT_LEFT = 'slot_left',
  SLOT_RIGHT = 'slot_right',
  /** Opens the full-screen world map (`MapOverlay`) from gameplay. */
  MAP_OPEN = 'map_open',
  /** Inside the map only. */
  ZOOM_IN = 'zoom_in',
  ZOOM_OUT = 'zoom_out',
  /**
   * Mounted only: the arrows steer the aiming cursor. Separate actions from UP/DOWN/LEFT/RIGHT so
   * `getMovementVector` reads zero while mounted and nothing that walks the player has to check.
   */
  AIM_UP = 'aim_up',
  AIM_DOWN = 'aim_down',
  AIM_LEFT = 'aim_left',
  AIM_RIGHT = 'aim_right',
}

/**
 * Which key map is live. Each mode exposes a different subset of keys, so e.g.
 * arrow keys move the player in GAMEPLAY but the grid cursor in INVENTORY, and
 * gameplay keys are inert while a menu is open.
 */
export enum InputMode {
  GAMEPLAY = 'gameplay',
  INVENTORY = 'inventory',
  PAUSE = 'pause',
  DIALOG = 'dialog',
  /** The full-screen world map: arrows pan, -/+ zoom, Back closes. */
  MAP = 'map',
  /**
   * Live gameplay on a mounted gun: arrows aim the cursor, attack fires, use dismounts. A
   * *gameplay* mode — see `Input.setGameplayMode` for how it survives menus and pauses.
   */
  MOUNTED = 'mounted',
}

const ARROW_KEYS: Record<string, Action> = {
  ArrowUp: Action.UP,
  ArrowDown: Action.DOWN,
  ArrowLeft: Action.LEFT,
  ArrowRight: Action.RIGHT,
};

export const ACTION_KEYS: Record<string, Action> = {
  KeyD: Action.ATTACK,
  KeyW: Action.CONSUME,
  KeyA: Action.INVENTORY_OPEN,
  KeyX: Action.BACK,
};

const SCROLL_KEYS: Record<string, Action> = {
  KeyQ: Action.SLOT_LEFT,
  KeyE: Action.SLOT_RIGHT,
};

/**
 * Keys that only exist during gameplay. `KeyX` is a roll here rather than BACK —
 * there is nothing to back out of while playing. It doubles as the auto-equip key:
 * a roll requires movement, so a stationary player next to an interactable can only
 * mean equip, and the two uses can never both apply on the same frame.
 */
const GAMEPLAY_ONLY_KEYS: Record<string, Action> = {
  KeyX: Action.MISC,
  KeyM: Action.MAP_OPEN,
  // The controller's - button (see GamepadInput) — the one face-side button pause doesn't own.
  Minus: Action.MAP_OPEN,
};

/**
 * The map's zoom keys. `KeyP` is in here because a controller's + button arrives as `KeyP` (it is
 * pause everywhere else), so in the map + zooms in and pause is unreachable until it closes — a
 * keyboard P zooms too, which is harmless. Listed first-match for hint lookup, so the keyboard
 * hint reads `+` rather than `P`.
 */
const MAP_ONLY_KEYS: Record<string, Action> = {
  Minus: Action.ZOOM_OUT,
  NumpadSubtract: Action.ZOOM_OUT,
  Equal: Action.ZOOM_IN,
  NumpadAdd: Action.ZOOM_IN,
  KeyP: Action.ZOOM_IN,
};

const GAMEPLAY_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  ...ACTION_KEYS,
  ...SCROLL_KEYS,
  ...GAMEPLAY_ONLY_KEYS,
  KeyP: Action.PAUSE,
};

const INVENTORY_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  ...ACTION_KEYS,
  ...SCROLL_KEYS,
  Escape: Action.BACK,
  KeyP: Action.PAUSE,
};

const PAUSE_KEY_MAP: Record<string, Action> = {
  KeyP: Action.PAUSE,
};

const DIALOG_KEY_MAP: Record<string, Action> = {
  KeyD: Action.ATTACK,
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

/** M toggles the map shut as well as opening it. */
const MAP_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  ...MAP_ONLY_KEYS,
  KeyX: Action.BACK,
  Escape: Action.BACK,
  KeyM: Action.BACK,
};

/** Mounted: no walking, no inventory, map or slot scrolling — aim, fire, dismount, pause. */
const MOUNTED_KEY_MAP: Record<string, Action> = {
  ArrowUp: Action.AIM_UP,
  ArrowDown: Action.AIM_DOWN,
  ArrowLeft: Action.AIM_LEFT,
  ArrowRight: Action.AIM_RIGHT,
  KeyD: Action.ATTACK,
  KeyW: Action.CONSUME,
  KeyP: Action.PAUSE,
};

const KEY_MAPS_BY_MODE: Record<InputMode, Record<string, Action>> = {
  [InputMode.GAMEPLAY]: GAMEPLAY_KEY_MAP,
  [InputMode.INVENTORY]: INVENTORY_KEY_MAP,
  [InputMode.PAUSE]: PAUSE_KEY_MAP,
  [InputMode.DIALOG]: DIALOG_KEY_MAP,
  [InputMode.MAP]: MAP_KEY_MAP,
  [InputMode.MOUNTED]: MOUNTED_KEY_MAP,
};

/**
 * Bindings for the DOM-based menu screens (`ui/MenuNavigation`), which listen for
 * `keydown` on `window` directly rather than going through the `Input` instance — they
 * run before `bootGame` creates one.
 *
 * It lives here, not in the UI layer, so this file stays the only place a raw key code
 * appears and rebinding remains a one-line edit.
 *
 * Both the slot-scroll keys and the arrow keys step the cursor. Arrows are deliberately
 * mapped to the same prev/next step rather than to spatial up/down/left/right movement:
 * menu entries are a flat list, so any arrow direction resolving to ±1 lets a player use
 * the D-pad or stick without having to know the list's layout.
 */
export const MENU_KEY_MAP: Record<string, Action> = {
  KeyQ: Action.SLOT_LEFT,
  KeyE: Action.SLOT_RIGHT,
  ArrowUp: Action.SLOT_LEFT,
  ArrowLeft: Action.SLOT_LEFT,
  ArrowDown: Action.SLOT_RIGHT,
  ArrowRight: Action.SLOT_RIGHT,
  KeyD: Action.ATTACK,
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

/**
 * Menu bindings minus the arrow keys, for screens that need arrows for their own purpose
 * (e.g. `GuideScreenUI` scrolls a long content pane with them).
 */
export const MENU_KEY_MAP_NO_ARROWS: Record<string, Action> = {
  KeyQ: Action.SLOT_LEFT,
  KeyE: Action.SLOT_RIGHT,
  KeyD: Action.ATTACK,
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

/** Resolves a raw key code to a vertical scroll direction, or null if it isn't one. */
export function getScrollDirectionForKey(code: string): Action.UP | Action.DOWN | null {
  if (ARROW_KEYS[code] === Action.UP) return Action.UP;
  if (ARROW_KEYS[code] === Action.DOWN) return Action.DOWN;
  return null;
}

/**
 * Which physical device the player last used. Drives the letters shown in on-screen
 * hints, so a controller player reads `(X) to pick up` rather than the keyboard's `(W)`.
 */
export enum InputSource {
  KEYBOARD = 'keyboard',
  GAMEPAD = 'gamepad',
}

/**
 * Controller face-button label per action, for the Nintendo layout `GamepadInput` maps.
 *
 * Only the four face buttons differ meaningfully from their keyboard letters, and getting
 * this wrong is worse than showing nothing — `X` and `A` exist on both layouts but mean
 * different actions, so a half-applied swap would actively mislead. Actions absent here
 * fall back to the keyboard letter, which is correct for shoulders and D-pad.
 */
const GAMEPAD_LABELS: Partial<Record<Action, string>> = {
  [Action.ATTACK]: 'A',
  [Action.CONSUME]: 'X',
  [Action.INVENTORY_OPEN]: 'Y',
  [Action.BACK]: 'B',
  [Action.MISC]: 'B',
  [Action.PAUSE]: '+',
  [Action.MAP_OPEN]: '-',
  [Action.ZOOM_IN]: '+',
  [Action.ZOOM_OUT]: '-',
  [Action.SLOT_LEFT]: 'L',
  [Action.SLOT_RIGHT]: 'R',
};

/**
 * Last-input-wins, rather than sticky-once-connected: a connected-but-idle controller
 * must not relabel hints for someone typing, and many players use both.
 *
 * Module-level state, not a field on `Input`, because hint consumers are spread across
 * screens that render before `bootGame` constructs an `Input` — the same reason
 * `MENU_KEY_MAP` lives here.
 */
let activeInputSource = InputSource.KEYBOARD;
const sourceListeners = new Set<(source: InputSource) => void>();

/** Called by whichever layer observed real input. Notifies listeners only on a change. */
export function setActiveInputSource(source: InputSource) {
  if (activeInputSource === source) return;
  activeInputSource = source;
  for (const listener of sourceListeners) listener(source);
}


/**
 * Subscribes to source changes so hints rendered once on `show()` can re-render. Returns
 * an unsubscribe function.
 */
export function onInputSourceChange(listener: (source: InputSource) => void): () => void {
  sourceListeners.add(listener);
  return () => sourceListeners.delete(listener);
}

/**
 * Property stamped on the synthetic `KeyboardEvent`s `GamepadInput` dispatches.
 *
 * Needed because those events are indistinguishable from real key presses by design —
 * that is what makes the whole game controller-aware for free. Without this marker, a
 * controller press would be read as keyboard input and immediately flip hints back to
 * keyboard letters.
 */
export const SYNTHETIC_GAMEPAD_FLAG = '__zdayGamepad';

/** True if this event came from `GamepadInput` rather than a physical key. */
export function isGamepadEvent(e: KeyboardEvent): boolean {
  return (e as unknown as Record<string, unknown>)[SYNTHETIC_GAMEPAD_FLAG] === true;
}

/**
 * Starts tracking the active input source. Call once at page load.
 *
 * Installed as its own `window` listener rather than folded into `Input`'s handler,
 * because menus are driven before `bootGame` constructs an `Input` — a controller press
 * on the title screen must still relabel that screen's hints. Capture phase, so it runs
 * even where a handler calls `stopPropagation`.
 */
export function installInputSourceTracking() {
  window.addEventListener(
    'keydown',
    (e) => {
      setActiveInputSource(isGamepadEvent(e) ? InputSource.GAMEPAD : InputSource.KEYBOARD);
    },
    true,
  );
}

/**
 * Resolves the display label for an action's key (e.g. ATTACK → "D"), so on-screen
 * control hints stay correct if a binding above changes.
 *
 * Returns the controller label instead when a controller was used last, so every existing
 * caller adapts without changing — this is why hints resolve through here rather than
 * hardcoding letters.
 */
export function getKeyForAction(action: Action): string {
  if (activeInputSource === InputSource.GAMEPAD) {
    const label = GAMEPAD_LABELS[action];
    if (label) return label;
  }
  const code = getKeyCodeForAction(action);
  if (!code) return '?';
  return KEY_CODE_LABELS[code] ?? code.replace('Key', '');
}

/** Codes whose name isn't the character on the key. Letter codes just drop their `Key` prefix. */
const KEY_CODE_LABELS: Record<string, string> = {
  Minus: '-',
  Equal: '+',
};

/**
 * Resolves the raw key code bound to an action (e.g. ATTACK → "KeyD"), for the few
 * callers that must emit or match a real code.
 *
 * Prefer `getKeyForAction` for anything the player reads, and the `Action` enum for
 * anything the game reacts to. Returns null when the action has no bound key.
 */
export function getKeyCodeForAction(action: Action): string | null {
  // Searched as separate maps, not merged: KeyX is BACK in menus and MISC in gameplay,
  // and a merged object could only hold one of the two.
  const maps: Record<string, Action>[] = [
    ACTION_KEYS, SCROLL_KEYS, GAMEPLAY_ONLY_KEYS, MAP_ONLY_KEYS, { KeyP: Action.PAUSE },
  ];
  for (const map of maps) {
    for (const [code, act] of Object.entries(map)) {
      if (act === action) return code;
    }
  }
  return null;
}

export class Input {
  private activeActions = new Set<Action>();
  private justPressedActions = new Set<Action>();
  private mode: InputMode = InputMode.GAMEPLAY;
  /** Which mode "back to gameplay" means right now — GAMEPLAY, or MOUNTED while on a gun. */
  private gameplayMode: InputMode.GAMEPLAY | InputMode.MOUNTED = InputMode.GAMEPLAY;
  /**
   * Monotonic count of key-down events. Callers that want to know "has the player
   * done anything lately?" snapshot this and compare — a counter avoids needing a
   * clock here, and can't drift the way a stored timestamp would across pauses.
   */
  private activityCounter = 0;

  constructor() {
    window.addEventListener('keydown', (e) => {
      const action = KEY_MAPS_BY_MODE[this.mode][e.code];
      if (action) {
        e.preventDefault();
        if (!this.activeActions.has(action)) {
          this.justPressedActions.add(action);
        }
        this.activeActions.add(action);
        this.activityCounter++;
      }
      if (debugRuntime.overlayEnabled && action) {
        console.log(`[DEBUG] keydown: ${e.code} → action:${action}  (mode:${this.mode})`);
      }
    });

    window.addEventListener('keyup', (e) => {
      // Release the key in every mode's map, not just the current one — the mode can
      // change between keydown and keyup, which would otherwise leave the action stuck.
      for (const keyMap of Object.values(KEY_MAPS_BY_MODE)) {
        const action = keyMap[e.code];
        if (action) this.activeActions.delete(action);
      }
      if (debugRuntime.overlayEnabled && ARROW_KEYS[e.code]) {
        console.log(`[DEBUG] keyup: ${e.code}`);
      }
    });
  }

  /**
   * Switches the active key map, dropping any held/pending input from the old mode.
   *
   * `GAMEPLAY` means "back to live play", so it lands in whichever gameplay mode is current —
   * MOUNTED while the player is on a gun. That is what lets every menu, pause and dialog that
   * closes with `setMode(GAMEPLAY)` return a mounted player to the gun without knowing guns exist.
   */
  setMode(mode: InputMode) {
    this.mode = mode === InputMode.GAMEPLAY ? this.gameplayMode : mode;
    this.activeActions.clear();
    this.justPressedActions.clear();
  }

  /**
   * Sets what live gameplay is — mounting a gun switches it to MOUNTED, dismounting back. Takes
   * effect at once if live play is what's on now; otherwise when the open menu closes.
   */
  setGameplayMode(mode: InputMode.GAMEPLAY | InputMode.MOUNTED) {
    this.gameplayMode = mode;
    if (this.isGameplayMode()) this.setMode(mode);
  }

  /** True in either live-gameplay mode (on foot, or mounted). */
  isGameplayMode(): boolean {
    return this.mode === InputMode.GAMEPLAY || this.mode === InputMode.MOUNTED;
  }

  getMode(): InputMode {
    return this.mode;
  }

  /** True while the key is held — use for continuous actions like movement. */
  isActive(action: Action): boolean {
    return this.activeActions.has(action);
  }

  /** True only on the frame the key went down — use for one-shot actions like menus. */
  justPressed(action: Action): boolean {
    return this.justPressedActions.has(action);
  }

  /**
   * Snapshot of the key-down count. Compare successive reads to detect that the player
   * pressed something since the last check — see also `isAnyActionHeld`, since holding
   * a key fires only one key-down and would otherwise read as going idle.
   */
  getActivityCounter(): number {
    return this.activityCounter;
  }

  /** True while any mapped key is held down. */
  isAnyActionHeld(): boolean {
    return this.activeActions.size > 0;
  }

  /** Called at the end of every game-loop iteration so justPressed lasts exactly one frame. */
  clearJustPressed() {
    this.justPressedActions.clear();
  }

  /** Held aim keys (mounted only) as an unnormalized vector, like `getMovementVector`. */
  getAimVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isActive(Action.AIM_LEFT)) x -= 1;
    if (this.isActive(Action.AIM_RIGHT)) x += 1;
    if (this.isActive(Action.AIM_UP)) y -= 1;
    if (this.isActive(Action.AIM_DOWN)) y += 1;
    return { x, y };
  }

  /** Held direction keys as an unnormalized vector; diagonals have both axes set. */
  getMovementVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isActive(Action.LEFT)) x -= 1;
    if (this.isActive(Action.RIGHT)) x += 1;
    if (this.isActive(Action.UP)) y -= 1;
    if (this.isActive(Action.DOWN)) y += 1;
    return { x, y };
  }
}
