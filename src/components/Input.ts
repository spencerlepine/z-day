/**
 * Input — controller-style input with modal state (mobile-friendly layout).
 *
 * D-Pad: WASD + Arrow keys (movement in gameplay, grid nav in inventory)
 * X (KeyX/Space): attack / confirm-equip
 * C (KeyC): consume/use
 * I (KeyI): open inventory
 * F (KeyF/Escape): back/close / interact-pickup
 * LZ (KeyQ): scroll slot left
 * RZ (KeyE): scroll slot right
 */
export type Action = 'up' | 'down' | 'left' | 'right'
  | 'attack' | 'consume' | 'inventory_open' | 'map_open' | 'back' | 'slot_left' | 'slot_right';

export type InputMode = 'gameplay' | 'inventory' | 'map';

const GAMEPLAY_KEY_MAP: Record<string, Action> = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyX: 'attack',
  Space: 'attack',
  KeyC: 'consume',
  KeyI: 'inventory_open',
  KeyM: 'map_open',
  KeyF: 'back',
  KeyQ: 'slot_left',
  KeyE: 'slot_right',
};

const INVENTORY_KEY_MAP: Record<string, Action> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyX: 'attack',
  Space: 'attack',
  KeyC: 'consume',
  KeyI: 'inventory_open',
  KeyF: 'back',
  Escape: 'back',
  KeyQ: 'slot_left',
  KeyE: 'slot_right',
};

const MAP_KEY_MAP: Record<string, Action> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyM: 'map_open',
  KeyF: 'back',
  Escape: 'back',
};

export class Input {
  private activeActions = new Set<Action>();
  private justPressedActions = new Set<Action>();
  private mode: InputMode = 'gameplay';

  constructor() {
    window.addEventListener('keydown', (e) => {
      const keyMap = this.mode === 'gameplay' ? GAMEPLAY_KEY_MAP
        : this.mode === 'inventory' ? INVENTORY_KEY_MAP : MAP_KEY_MAP;
      const action = keyMap[e.code];
      if (action) {
        e.preventDefault();
        if (!this.activeActions.has(action)) {
          this.justPressedActions.add(action);
        }
        this.activeActions.add(action);
      }
    });

    window.addEventListener('keyup', (e) => {
      const allActions = [GAMEPLAY_KEY_MAP[e.code], INVENTORY_KEY_MAP[e.code], MAP_KEY_MAP[e.code]];
      for (const action of allActions) {
        if (action) this.activeActions.delete(action);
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
