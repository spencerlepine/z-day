/**
 * GamepadInput — physical game controller support via the browser Gamepad API.
 *
 * **In game it is a frame producer**: `readFrame` turns the pads' held buttons and left stick into
 * a `ControllerFrame`, which the loop merges with the keyboard's and hands to `Input.setFrame`.
 * Frames are read once per simulation tick, which a fast display can outpace, so the browser driver
 * also calls `latch` every animation frame: a press seen there shows in the next frame even if it
 * was released before the tick.
 *
 * **On the pre-game screens it synthesizes key events instead.** Title, load, guide, credits and
 * settings are DOM menus that listen for `keydown` on `window` (see `MenuNavigation`) and run when
 * no game loop builds frames — before `bootGame`, or over a paused game. While one is up
 * (`isFrameInputLive()` false), `start`'s own animation-frame poll diffs the pads and dispatches
 * keydown/keyup on edges, using each control's keyboard code (`keyCodeForControl`). That path is
 * kept for those screens only; an episode never reaches them.
 *
 * With no pad connected both are no-ops, and hot-plugging works because `navigator.getGamepads()`
 * is re-read every poll.
 */

import { debugRuntime } from '../constants';
import { Button, type ControllerFrame } from '../contract/ControllerFrame';
import {
	type Control,
	DpadDirection,
	frameFromControls,
	InputSource,
	isFrameInputLive,
	keyCodeForControl,
	onFrameInputLiveChange,
	setActiveInputSource,
	SYNTHETIC_GAMEPAD_FLAG,
} from './Input';

/**
 * Button index → control, verified on a **Nintendo Joy-Con pair on macOS**, which the OS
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
export const GAMEPAD_BUTTON_CONTROLS: Readonly<Record<number, Control>> = {
	0: Button.A, // A (east)   attack / confirm
	1: Button.B, // B (south)  roll / back
	2: Button.X, // X (north)  use / interact / tame
	3: Button.Y, // Y (west)   inventory
	4: Button.L,
	5: Button.R,
	6: Button.ZL,
	7: Button.ZR,
	8: Button.MINUS, // - / Select: map (zoom out inside it)
	9: Button.PLUS, // + / Start: pause (zoom in inside the map)
	12: DpadDirection.UP,
	13: DpadDirection.DOWN,
	14: DpadDirection.LEFT,
	15: DpadDirection.RIGHT,
	16: Button.PLUS, // Home (some browsers expose this instead of +)
};

/** Face buttons as the fused Joy-Con pad reports them in the browser's standard mapping. */
const FUSED_JOYCON_FACE_BUTTONS: Readonly<Record<number, Button>> = {
	0: Button.B,
	1: Button.A,
	2: Button.Y,
	3: Button.X,
};

/** The pre-game screens don't read ZL's key and the keyboard has no ZR, so they send L/R's keys, as they always have. */
const SYNTHETIC_ALIASES: Partial<Record<Control, Control>> = {
	[Button.ZL]: Button.L,
	[Button.ZR]: Button.R,
};

/** Left-stick axis indices in the standard mapping. */
const AXIS_LEFT_X = 0;
const AXIS_LEFT_Y = 1;

/** How far the left stick must travel before it counts as a digital direction press. */
const STICK_DEADZONE = 0.5;

/** What `gamepadControls` reads from one pad. */
export interface PadState {
	id?: string;
	buttons: readonly { pressed: boolean }[];
	axes: readonly number[];
}

/** The OS exposes a fused Joy-Con pair and one of its individual halves as separate pads. */
function isJoyConPair(pads: readonly PadState[]): boolean {
	return (
		pads.some((pad) => /Joy-Con L\+R/i.test(pad.id ?? '')) &&
		pads.some((pad) => /Joy-Con \(L\/R\)/i.test(pad.id ?? ''))
	);
}

/**
 * The controls held across a set of pads. All pads are unioned rather than just the first, so a
 * Joy-Con pair — which the browser reports as two devices — behaves as one controller. A direction
 * reachable from both the D-pad and the stick is a single entry, so it can't double-fire.
 */
export function gamepadControls(pads: Iterable<PadState>): Set<Control> {
	const states = [...pads];
	const joyConPair = isJoyConPair(states);
	const held = new Set<Control>();
	for (const pad of states) {
		pad.buttons.forEach((button, index) => {
			if (!button.pressed) return;
			const individualJoyCon = /Joy-Con \(L\/R\)/i.test(pad.id ?? '');
			// The individual half echoes the fused pad's face buttons, so use only the
			// fused pad's face signals. Its standard mapping labels each physical face
			// button as its opposite (A↔B, X↔Y), which we normalize here.
			if (joyConPair && individualJoyCon && index < 4) return;
			const fusedJoyConFaceButton =
				joyConPair && /Joy-Con L\+R/i.test(pad.id ?? '') && index < 4;
			const control = fusedJoyConFaceButton
				? FUSED_JOYCON_FACE_BUTTONS[index]
				: GAMEPAD_BUTTON_CONTROLS[index];
			if (control) held.add(control);
		});
		const x = pad.axes[AXIS_LEFT_X] ?? 0;
		const y = pad.axes[AXIS_LEFT_Y] ?? 0;
		if (x < -STICK_DEADZONE) held.add(DpadDirection.LEFT);
		if (x > STICK_DEADZONE) held.add(DpadDirection.RIGHT);
		if (y < -STICK_DEADZONE) held.add(DpadDirection.UP);
		if (y > STICK_DEADZONE) held.add(DpadDirection.DOWN);
	}
	return held;
}

export class GamepadInput {
	/** Controls held as of the previous poll, for edge detection on both paths. */
	private held = new Set<Control>();
	/** Controls held when the live path flipped; ignored until released (see `isFrameInputLive`). */
	private suppressed = new Set<Control>();
	/** Controls seen by `latch` since the last `readFrame`. */
	private latched = new Set<Control>();
	/** Button indices already logged once, so the console shows each button one time. */
	private rawSeen = new Set<number>();

	constructor() {
		window.addEventListener('gamepadconnected', (e) => {
			const pad = (e as GamepadEvent).gamepad;
			debugRuntime.log(
				`[GAMEPAD] connected: id="${pad.id}" mapping="${pad.mapping}" buttons=${pad.buttons.length}`,
			);
		});
		window.addEventListener('gamepaddisconnected', (e) => {
			debugRuntime.log(
				`[GAMEPAD] disconnected: id="${(e as GamepadEvent).gamepad.id}"`,
			);
			// Release anything still down, or a direction held at unplug would stick forever.
			if (!isFrameInputLive()) this.applySynthetic(new Set());
		});
		onFrameInputLiveChange((live) => {
			const wasHeld = [...this.held];
			// Synthetic keys still down are released for the DOM menus' sake before frames take over.
			if (live) this.applySynthetic(new Set());
			for (const control of wasHeld) this.suppressed.add(control);
			this.latched.clear();
		});
	}

	/**
	 * Drives the pre-game synthetic-key path on its own animation frame loop. Deliberately not the
	 * game loop: that only exists after `bootGame()`, so a pad would be dead on the title screen.
	 */
	start() {
		const tick = () => {
			if (!isFrameInputLive()) this.applySynthetic(this.poll());
			requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	}

	/**
	 * This loop iteration's frame. A new press marks the controller as the active input source, so
	 * hints relabel exactly as they did when the pad drove key events.
	 */
	readFrame(): ControllerFrame {
		const now = this.poll();
		for (const control of this.latched) now.add(control);
		this.latched.clear();
		for (const control of this.suppressed)
			if (!now.has(control)) this.suppressed.delete(control);
		for (const control of now) {
			if (!this.held.has(control) && !this.suppressed.has(control))
				setActiveInputSource(InputSource.GAMEPAD);
		}
		this.held = now;
		return frameFromControls([...now].filter((c) => !this.suppressed.has(c)));
	}

	/** Notes the pads' held controls between ticks, so a press shorter than a tick isn't lost. */
	latch() {
		if (!isFrameInputLive()) return;
		for (const control of this.poll()) this.latched.add(control);
	}

	/** Every connected pad's held controls. */
	private poll(): Set<Control> {
		if (typeof navigator.getGamepads !== 'function') return new Set();
		const pads: Gamepad[] = [];
		for (const pad of navigator.getGamepads()) {
			if (!pad || !pad.connected) continue;
			pads.push(pad);
			if (debugRuntime.overlayEnabled) {
				pad.buttons.forEach((button, index) => {
					if (!button.pressed || this.rawSeen.has(index)) return;
					this.rawSeen.add(index);
					console.log(
						`[GAMEPAD] pad ${pad.index} button ${index} → ${GAMEPAD_BUTTON_CONTROLS[index] ?? 'UNMAPPED'}`,
					);
				});
			}
		}
		return gamepadControls(
			pads.map((pad) => ({ id: pad.id, buttons: pad.buttons, axes: pad.axes })),
		);
	}

	/**
	 * Diffs the new held set against the previous one, emitting one keydown per newly pressed
	 * control and one keyup per released one. A control held when the path flipped stays silent.
	 */
	private applySynthetic(nowHeld: Set<Control>) {
		for (const control of this.suppressed)
			if (!nowHeld.has(control)) this.suppressed.delete(control);
		for (const control of nowHeld) {
			if (!this.held.has(control) && !this.suppressed.has(control))
				this.dispatch('keydown', control);
		}
		for (const control of this.held) {
			if (!nowHeld.has(control) && !this.suppressed.has(control))
				this.dispatch('keyup', control);
		}
		this.held = nowHeld;
	}

	private dispatch(type: 'keydown' | 'keyup', control: Control) {
		const code = keyCodeForControl(SYNTHETIC_ALIASES[control] ?? control);
		if (!code) return;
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
