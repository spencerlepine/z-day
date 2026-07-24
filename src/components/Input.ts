/**
 * Input — keyboard event capture and action mapping.
 *
 * Key bindings:
 *  - WASD / Arrow keys: movement (up/down/left/right)
 *  - E: interact
 *  - Space: attack
 *
 * getMovementVector() returns a normalized {x, y} direction from active keys.
 */
export type Action = 'up' | 'down' | 'left' | 'right' | 'interact' | 'attack';

const KEY_MAP: Record<string, Action> = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyE: 'interact',
  Space: 'attack',
  KeyX: 'attack',
};

export class Input {
  private activeActions = new Set<Action>();

  constructor() {
    window.addEventListener('keydown', (e) => {
      const action = KEY_MAP[e.code];
      if (action) this.activeActions.add(action);
    });

    window.addEventListener('keyup', (e) => {
      const action = KEY_MAP[e.code];
      if (action) this.activeActions.delete(action);
    });
  }

  isActive(action: Action): boolean {
    return this.activeActions.has(action);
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
