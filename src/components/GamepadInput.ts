/**
 * GamepadInput — physical game controller support via the browser Gamepad API.
 *
 * Takes the same approach as MobileTouchOverlay: rather than teaching `Input` about a
 * second input source, it synthesizes real `KeyboardEvent`s with the mapped `code`. The
 * whole game — every mode, screen, and system — gets controller support for free.
 *
 * The Gamepad API reports *held* state, not events, so this module diffs each poll
 * against the previous one and emits keydown/keyup only on edges. That keeps
 * `Input.justPressed` semantics intact.
 *
 * Polled once per frame from the game loop in `index.ts`. With no pad connected it is a
 * no-op, and hot-plugging works because `navigator.getGamepads()` is re-read every poll.
 */

import { debugRuntime } from '../constants';
import { SYNTHETIC_GAMEPAD_FLAG } from './Input';

/** Key codes this module can emit. Mirrors the bindings in `Input.ts`. */
enum GamepadKeyCode {
  UP = 'ArrowUp',
  DOWN = 'ArrowDown',
  LEFT = 'ArrowLeft',
  RIGHT = 'ArrowRight',
  ATTACK = 'KeyD',
  CONSUME = 'KeyW',
  INVENTORY = 'KeyA',
  MISC = 'KeyX',
  PAUSE = 'KeyP',
  SLOT_LEFT = 'KeyQ',
  SLOT_RIGHT = 'KeyE',
}

/**
 * Button index → key code, verified on a **Nintendo Joy-Con pair on macOS**, which the OS
 * fuses into one virtual pad reporting `id: "Joy-Con (L/R) (STANDARD GAMEPAD)"` and
 * `mapping: "standard"`.
 *
 * Face buttons are indexed by their *Nintendo label*, not by physical position:
 * `buttons[0..3]` are A, B, X, Y. Note that this puts A at index 0 and B at index 1 —
 * the same indices an Xbox pad uses, but Nintendo's A and B sit in mirrored physical
 * positions (A east, B south), so labels line up while positions do not.
 *
 * If a different pad comes out wrong, only the four face-button lines below need
 * changing; the shoulder, D-pad, and start indices are position-independent in the
 * standard mapping and were verified working as-is.
 */
const BUTTON_KEY_MAP: Record<number, GamepadKeyCode> = {
  0: GamepadKeyCode.ATTACK,      // A (east)   → KeyD: attack
  1: GamepadKeyCode.MISC,        // B (south)  → KeyX: roll / back
  2: GamepadKeyCode.CONSUME,     // X (north)  → KeyW: use / interact / tame
  3: GamepadKeyCode.INVENTORY,   // Y (west)   → KeyA: inventory
  4: GamepadKeyCode.SLOT_LEFT,   // L
  5: GamepadKeyCode.SLOT_RIGHT,  // R
  6: GamepadKeyCode.SLOT_LEFT,   // ZL
  7: GamepadKeyCode.SLOT_RIGHT,  // ZR
  9: GamepadKeyCode.PAUSE,       // + / Start
  12: GamepadKeyCode.UP,         // D-pad up
  13: GamepadKeyCode.DOWN,       // D-pad down
  14: GamepadKeyCode.LEFT,       // D-pad left
  15: GamepadKeyCode.RIGHT,      // D-pad right
  16: GamepadKeyCode.PAUSE,      // Home (some browsers expose this instead of +)
};

/** Left-stick axis indices in the standard mapping. */
const AXIS_LEFT_X = 0;
const AXIS_LEFT_Y = 1;

/** How far the left stick must travel before it counts as a digital direction press. */
const STICK_DEADZONE = 0.5;

export class GamepadInput {
  /** Key codes held as of the previous poll, used for edge detection. */
  private held = new Set<GamepadKeyCode>();
  private connected = false;
  /** Button indices already logged once, so the console shows each button one time. */
  private rawSeen = new Set<number>();

  constructor() {
    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      const pad = (e as GamepadEvent).gamepad;
      debugRuntime.log(`[GAMEPAD] connected: id="${pad.id}" mapping="${pad.mapping}" buttons=${pad.buttons.length}`);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      this.connected = false;
      debugRuntime.log(`[GAMEPAD] disconnected: id="${(e as GamepadEvent).gamepad.id}"`);
      // Release anything still down, or a direction held at unplug would stick forever.
      this.applyHeld(new Set());
    });
  }

  /** True once a pad has announced itself — useful for UI that adapts to the input source. */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Drives `poll` on its own animation frame loop, independent of the game loop.
   *
   * This is deliberately not folded into `gameLoop`: that loop only exists after
   * `bootGame()` runs, which happens the first time the GAME screen is entered — so a
   * pad would be dead on the title, load, guide, and settings screens. Menus listen for
   * `keydown` on `window` (see `MenuNavigation`), so polling from here makes the
   * controller work on every screen, before and after boot.
   */
  start() {
    const tick = () => {
      this.poll();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Polls every connected pad and dispatches synthetic key events for any state change. */
  poll() {
    if (typeof navigator.getGamepads !== 'function') return;

    const nowHeld = new Set<GamepadKeyCode>();
    // All pads are unioned rather than just the first, so a Joy-Con pair — which the
    // browser reports as two devices — behaves as one controller.
    for (const pad of navigator.getGamepads()) {
      if (!pad || !pad.connected) continue;

      pad.buttons.forEach((button, index) => {
        if (!button.pressed) return;
        const code = BUTTON_KEY_MAP[index];
        if (code) nowHeld.add(code);
        if (debugRuntime.overlayEnabled && !this.rawSeen.has(index)) {
          this.rawSeen.add(index);
          console.log(`[GAMEPAD] pad ${pad.index} button ${index} → ${code ?? 'UNMAPPED'}`);
        }
      });

      const x = pad.axes[AXIS_LEFT_X] ?? 0;
      const y = pad.axes[AXIS_LEFT_Y] ?? 0;
      if (x < -STICK_DEADZONE) nowHeld.add(GamepadKeyCode.LEFT);
      if (x > STICK_DEADZONE) nowHeld.add(GamepadKeyCode.RIGHT);
      if (y < -STICK_DEADZONE) nowHeld.add(GamepadKeyCode.UP);
      if (y > STICK_DEADZONE) nowHeld.add(GamepadKeyCode.DOWN);
    }

    this.applyHeld(nowHeld);
  }

  /**
   * Diffs the new held set against the previous one, emitting one keydown per newly
   * pressed code and one keyup per released code. A direction reachable from both the
   * D-pad and the stick is a single set entry, so it can't double-fire.
   */
  private applyHeld(nowHeld: Set<GamepadKeyCode>) {
    for (const code of nowHeld) {
      if (!this.held.has(code)) this.dispatch('keydown', code);
    }
    for (const code of this.held) {
      if (!nowHeld.has(code)) this.dispatch('keyup', code);
    }
    this.held = nowHeld;
  }

  private dispatch(type: 'keydown' | 'keyup', code: GamepadKeyCode) {
    if (debugRuntime.overlayEnabled) {
      console.log(`[GAMEPAD] dispatch ${type} code=${code}`);
    }
    const event = new KeyboardEvent(type, { code, bubbles: true });
    // Marks the event as controller-originated so hint labels can show button letters.
    // `KeyboardEvent` fields are read-only, hence defining an own property instead.
    Object.defineProperty(event, SYNTHETIC_GAMEPAD_FLAG, { value: true });
    window.dispatchEvent(event);
  }
}
