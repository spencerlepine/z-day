/**
 * Input — controller-style input with modal state (mobile-friendly layout).
 *
 * D-Pad: Arrow keys (movement in gameplay, grid nav in inventory)
 * D (KeyD): attack / confirm-equip
 * W (KeyW): consume/use/pickup/interact
 * A (KeyA): open inventory
 * X (KeyX): roll in gameplay (equip when standing still), back/close in menus
 * LZ (KeyQ): scroll slot left
 * RZ (KeyE): scroll slot right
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
  /** Context-dependent gameplay key: rolls when moving, auto-equips when stationary. */
  MISC = 'misc',
  PAUSE = 'pause',
  SLOT_LEFT = 'slot_left',
  SLOT_RIGHT = 'slot_right',
}

/**
 * Which key map is live. Each mode exposes a different subset of keys, so e.g.
 * arrow keys move the player in GAMEPLAY but the grid cursor in INVENTORY, and
 * gameplay keys are inert while a menu is open.
 */
export enum InputMode {
  GAMEPLAY = 'gameplay',
  INVENTORY = 'inventory',
  MAP = 'map',
  PAUSE = 'pause',
  DIALOG = 'dialog',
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
  KeyA: Action.INVENTORY_OPEN,
};

const DIALOG_KEY_MAP: Record<string, Action> = {
  KeyD: Action.ATTACK,
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

const MAP_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  KeyD: Action.ATTACK, // Toggles the map between room view and world view.
  KeyX: Action.BACK,
  Escape: Action.BACK,
};

const KEY_MAPS_BY_MODE: Record<InputMode, Record<string, Action>> = {
  [InputMode.GAMEPLAY]: GAMEPLAY_KEY_MAP,
  [InputMode.INVENTORY]: INVENTORY_KEY_MAP,
  [InputMode.PAUSE]: PAUSE_KEY_MAP,
  [InputMode.DIALOG]: DIALOG_KEY_MAP,
  [InputMode.MAP]: MAP_KEY_MAP,
};

/**
 * Resolves the display label for an action's key (e.g. ATTACK → "D"), so on-screen
 * control hints stay correct if a binding above changes.
 */
export function getKeyForAction(action: Action): string {
  // Searched as separate maps, not merged: KeyX is BACK in menus and MISC in gameplay,
  // and a merged object could only hold one of the two.
  const maps: Record<string, Action>[] = [ACTION_KEYS, SCROLL_KEYS, GAMEPLAY_ONLY_KEYS, { KeyP: Action.PAUSE }];
  for (const map of maps) {
    for (const [code, act] of Object.entries(map)) {
      if (act === action) return code.replace('Key', '');
    }
  }
  return '?';
}

export class Input {
  private activeActions = new Set<Action>();
  private justPressedActions = new Set<Action>();
  private mode: InputMode = InputMode.GAMEPLAY;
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

  /** Switches the active key map, dropping any held/pending input from the old mode. */
  setMode(mode: InputMode) {
    this.mode = mode;
    this.activeActions.clear();
    this.justPressedActions.clear();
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
