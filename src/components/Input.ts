/**
 * Input — controller-style input with modal state (mobile-friendly layout).
 *
 * D-Pad: Arrow keys (movement in gameplay, grid nav in inventory)
 * D (KeyD): attack / confirm-equip
 * W (KeyW): consume/use/pickup/interact
 * A (KeyA): open inventory
 * X (KeyX/Escape): back/close
 * LZ (KeyQ): scroll slot left
 * RZ (KeyE): scroll slot right
 */
import { DEBUG_MODE } from '../constants';

export type Action = 'up' | 'down' | 'left' | 'right'
  | 'attack' | 'consume' | 'inventory_open' | 'back' | 'pause' | 'slot_left' | 'slot_right';

export enum InputMode {
  GAMEPLAY = 'gameplay',
  INVENTORY = 'inventory',
  MAP = 'map',
  PAUSE = 'pause',
  DIALOG = 'dialog',
}

const ARROW_KEYS: Record<string, Action> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export const ACTION_KEYS: Record<string, Action> = {
  KeyD: 'attack',
  KeyW: 'consume',
  KeyA: 'inventory_open',
  KeyX: 'back',
};

const SCROLL_KEYS: Record<string, Action> = {
  KeyQ: 'slot_left',
  KeyE: 'slot_right',
};

const GAMEPLAY_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  ...ACTION_KEYS,
  ...SCROLL_KEYS,
  KeyP: 'pause',
};

const INVENTORY_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  ...ACTION_KEYS,
  ...SCROLL_KEYS,
  Escape: 'back',
  KeyP: 'pause',
};

const PAUSE_KEY_MAP: Record<string, Action> = {
  KeyP: 'pause',
  KeyA: 'inventory_open',
};

const DIALOG_KEY_MAP: Record<string, Action> = {
  KeyD: 'attack',
  KeyX: 'back',
  Escape: 'back',
};

const MAP_KEY_MAP: Record<string, Action> = {
  ...ARROW_KEYS,
  KeyX: 'back',
  Escape: 'back',
};

export function getKeyForAction(action: Action): string {
  const allMaps = { ...ACTION_KEYS, ...SCROLL_KEYS, KeyP: 'pause' as Action };
  for (const [code, act] of Object.entries(allMaps)) {
    if (act === action) return code.replace('Key', '');
  }
  return '?';
}

export class Input {
  private activeActions = new Set<Action>();
  private justPressedActions = new Set<Action>();
  private mode: InputMode = InputMode.GAMEPLAY;

  constructor() {
    window.addEventListener('keydown', (e) => {
      const keyMap = this.mode === InputMode.GAMEPLAY ? GAMEPLAY_KEY_MAP
        : this.mode === InputMode.INVENTORY ? INVENTORY_KEY_MAP
        : this.mode === InputMode.PAUSE ? PAUSE_KEY_MAP
        : this.mode === InputMode.DIALOG ? DIALOG_KEY_MAP : MAP_KEY_MAP;
      const action = keyMap[e.code];
      if (action) {
        e.preventDefault();
        if (!this.activeActions.has(action)) {
          this.justPressedActions.add(action);
        }
        this.activeActions.add(action);
      }
      if (DEBUG_MODE && action) {
        console.log(`[DEBUG] keydown: ${e.code} → action:${action}  (mode:${this.mode})`);
      }
    });

    window.addEventListener('keyup', (e) => {
      const allActions = [GAMEPLAY_KEY_MAP[e.code], INVENTORY_KEY_MAP[e.code], PAUSE_KEY_MAP[e.code], DIALOG_KEY_MAP[e.code], MAP_KEY_MAP[e.code]];
      for (const action of allActions) {
        if (action) this.activeActions.delete(action);
      }
      if (DEBUG_MODE && ARROW_KEYS[e.code]) {
        console.log(`[DEBUG] keyup: ${e.code}`);
      }
    });
  }

  setMode(mode: InputMode) {
    this.mode = mode;
    this.activeActions.clear();
    this.justPressedActions.clear();
  }

  getMode(): InputMode {
    return this.mode;
  }

  isActive(action: Action): boolean {
    return this.activeActions.has(action);
  }

  justPressed(action: Action): boolean {
    return this.justPressedActions.has(action);
  }

  clearJustPressed() {
    this.justPressedActions.clear();
  }

  getMovementVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isActive('left')) x -= 1;
    if (this.isActive('right')) x += 1;
    if (this.isActive('up')) y -= 1;
    if (this.isActive('down')) y += 1;
    return { x, y };
  }
}
