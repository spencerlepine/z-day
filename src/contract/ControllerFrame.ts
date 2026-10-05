/**
 * ControllerFrame — the one thing that can change the game: a d-pad position and the buttons held
 * this frame. Part of the frozen AI contract (see `meta.ts`).
 *
 * The keyboard, a gamepad and the AI bridge all produce one of these per loop iteration, and
 * `Input.setFrame` is the only consumer. Nothing in gameplay reads a key code or a gamepad index.
 *
 * **Every enum value here is frozen.** Never rename, reorder or remove one; the controller is
 * closed, so new mechanics map onto existing buttons rather than growing the list.
 */

/** D-pad position. The four diagonals set both axes, exactly like holding two arrows. */
export enum Dpad {
  NONE = 'none',
  UP = 'up',
  DOWN = 'down',
  LEFT = 'left',
  RIGHT = 'right',
  UP_LEFT = 'up_left',
  UP_RIGHT = 'up_right',
  DOWN_LEFT = 'down_left',
  DOWN_RIGHT = 'down_right',
}

/** Buttons, by their Nintendo label. Their order is the canonical order of a normalized frame. */
export enum Button {
  A = 'A',
  B = 'B',
  X = 'X',
  Y = 'Y',
  L = 'L',
  R = 'R',
  ZL = 'ZL',
  ZR = 'ZR',
  PLUS = 'PLUS',
  MINUS = 'MINUS',
}

export interface ControllerFrame {
  dpad: Dpad;
  /** Held buttons, each at most once, in `Button` declaration order once normalized. */
  pressed: Button[];
}

/** Nothing held. */
export const EMPTY_FRAME: ControllerFrame = Object.freeze({ dpad: Dpad.NONE, pressed: [] }) as ControllerFrame;

/** Each d-pad position as screen axes: x right, y down, each -1, 0 or 1. */
export const DPAD_AXES: Readonly<Record<Dpad, { readonly x: number; readonly y: number }>> = {
  [Dpad.NONE]: { x: 0, y: 0 },
  [Dpad.UP]: { x: 0, y: -1 },
  [Dpad.DOWN]: { x: 0, y: 1 },
  [Dpad.LEFT]: { x: -1, y: 0 },
  [Dpad.RIGHT]: { x: 1, y: 0 },
  [Dpad.UP_LEFT]: { x: -1, y: -1 },
  [Dpad.UP_RIGHT]: { x: 1, y: -1 },
  [Dpad.DOWN_LEFT]: { x: -1, y: 1 },
  [Dpad.DOWN_RIGHT]: { x: 1, y: 1 },
};

/** The d-pad position for a pair of axes; any non-zero value counts by its sign. */
export function dpadFromAxes(x: number, y: number): Dpad {
  const sx = Math.sign(x);
  const sy = Math.sign(y);
  for (const dpad of Object.values(Dpad)) {
    const axes = DPAD_AXES[dpad];
    if (axes.x === sx && axes.y === sy) return dpad;
  }
  return Dpad.NONE;
}

const DPAD_VALUES = new Set<string>(Object.values(Dpad));
const BUTTON_ORDER: readonly Button[] = Object.values(Button);
const BUTTON_VALUES = new Set<string>(BUTTON_ORDER);
const FRAME_KEYS = ['dpad', 'pressed'];

/** Thrown by `parseControllerFrame` for anything that isn't exactly a valid frame. */
export class InvalidControllerFrameError extends Error {
  constructor(message: string) {
    super(`Invalid controller frame: ${message}`);
    this.name = 'InvalidControllerFrameError';
  }
}

/** A copy of `pressed` in canonical button order. */
function sortButtons(pressed: Iterable<Button>): Button[] {
  const held = new Set(pressed);
  return BUTTON_ORDER.filter((b) => held.has(b));
}

/**
 * Validates untrusted input (the AI bridge, a replay file) into a normalized frame, or throws.
 *
 * Strict on purpose: an unknown button, an unknown d-pad value, a duplicate, a wrong type or an
 * extra key is an agent bug, and silently ignoring it would train against input the game never
 * saw. The result is a fresh object with `pressed` in canonical order.
 */
export function parseControllerFrame(raw: unknown): ControllerFrame {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidControllerFrameError('expected an object');
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!FRAME_KEYS.includes(key)) throw new InvalidControllerFrameError(`unknown key "${key}"`);
  }
  const { dpad, pressed } = record;
  if (typeof dpad !== 'string' || !DPAD_VALUES.has(dpad)) {
    throw new InvalidControllerFrameError(`unknown dpad ${JSON.stringify(dpad)}`);
  }
  if (!Array.isArray(pressed)) throw new InvalidControllerFrameError('"pressed" must be an array');
  const seen = new Set<string>();
  for (const button of pressed) {
    if (typeof button !== 'string' || !BUTTON_VALUES.has(button)) {
      throw new InvalidControllerFrameError(`unknown button ${JSON.stringify(button)}`);
    }
    if (seen.has(button)) throw new InvalidControllerFrameError(`duplicate button "${button}"`);
    seen.add(button);
  }
  return { dpad: dpad as Dpad, pressed: sortButtons(pressed as Button[]) };
}

/**
 * Combines two human sources: the union of their buttons, and the d-pad of whichever is non-none —
 * `preferred` (the gamepad) when both are.
 */
export function mergeFrames(other: ControllerFrame, preferred: ControllerFrame): ControllerFrame {
  return {
    dpad: preferred.dpad !== Dpad.NONE ? preferred.dpad : other.dpad,
    pressed: sortButtons([...other.pressed, ...preferred.pressed]),
  };
}
