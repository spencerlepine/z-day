// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { describe, expect, it } from 'vitest';
import { AgentBridge } from '../../contract/AgentBridge';
import {
	Button,
	Dpad,
	EMPTY_FRAME,
	type ControllerFrame,
} from '../../contract/ControllerFrame';
import {
	gamepadControls,
	GAMEPAD_BUTTON_CONTROLS,
} from '../../components/GamepadInput';
import {
	Action,
	CONTROL_MAPS_BY_MODE,
	type Control,
	DpadDirection,
	frameFromControls,
	Input,
	InputMode,
	KEYBOARD_TO_CONTROL,
	keyboardFrame,
} from '../../components/Input';
import { frame } from './fixtures';

/**
 * What each control does in each mode, written out literally. The d-pad is listed by direction;
 * a control absent from a mode does nothing there.
 */
const EXPECTED: Record<
	InputMode,
	Partial<Record<Button | 'up' | 'down' | 'left' | 'right', Action>>
> = {
	[InputMode.GAMEPLAY]: {
		up: Action.UP,
		down: Action.DOWN,
		left: Action.LEFT,
		right: Action.RIGHT,
		A: Action.ATTACK,
		B: Action.MISC,
		X: Action.CONSUME,
		Y: Action.INVENTORY_OPEN,
		L: Action.SLOT_LEFT,
		ZL: Action.LOCK_ON,
		R: Action.SLOT_RIGHT,
		ZR: Action.SLOT_RIGHT,
		PLUS: Action.PAUSE,
		MINUS: Action.MAP_OPEN,
	},
	[InputMode.INVENTORY]: {
		up: Action.UP,
		down: Action.DOWN,
		left: Action.LEFT,
		right: Action.RIGHT,
		A: Action.ATTACK,
		B: Action.BACK,
		X: Action.CONSUME,
		Y: Action.INVENTORY_OPEN,
		L: Action.SLOT_LEFT,
		ZL: Action.SLOT_LEFT,
		R: Action.SLOT_RIGHT,
		ZR: Action.SLOT_RIGHT,
		PLUS: Action.PAUSE,
	},
	[InputMode.PAUSE]: {
		up: Action.UP,
		down: Action.DOWN,
		left: Action.LEFT,
		right: Action.RIGHT,
		A: Action.ATTACK,
		B: Action.BACK,
		L: Action.SLOT_LEFT,
		ZL: Action.SLOT_LEFT,
		R: Action.SLOT_RIGHT,
		ZR: Action.SLOT_RIGHT,
		PLUS: Action.PAUSE,
	},
	[InputMode.DIALOG]: { A: Action.ATTACK, B: Action.BACK },
	[InputMode.MAP]: {
		up: Action.UP,
		down: Action.DOWN,
		left: Action.LEFT,
		right: Action.RIGHT,
		B: Action.BACK,
		L: Action.ZOOM_OUT,
		R: Action.ZOOM_IN,
		PLUS: Action.ZOOM_IN,
		MINUS: Action.ZOOM_OUT,
	},
	[InputMode.MOUNTED]: {
		up: Action.AIM_UP,
		down: Action.AIM_DOWN,
		left: Action.AIM_LEFT,
		right: Action.AIM_RIGHT,
		A: Action.ATTACK,
		X: Action.CONSUME,
		PLUS: Action.PAUSE,
	},
};

const DPAD_FOR: Record<'up' | 'down' | 'left' | 'right', Dpad> = {
	up: Dpad.UP,
	down: Dpad.DOWN,
	left: Dpad.LEFT,
	right: Dpad.RIGHT,
};

/** The frame that holds just one control from `EXPECTED`. */
function frameFor(control: string): ControllerFrame {
	return control in DPAD_FOR
		? frame(DPAD_FOR[control as keyof typeof DPAD_FOR])
		: frame(Dpad.NONE, control as Button);
}

/** An `Input` in `mode`, with one empty frame behind it. */
function inputIn(mode: InputMode): Input {
	const input = new Input();
	if (mode === InputMode.MOUNTED) input.setGameplayMode(InputMode.MOUNTED);
	else input.setMode(mode);
	input.setFrame(EMPTY_FRAME);
	return input;
}

describe('each mode maps each control to its action', () => {
	for (const mode of Object.values(InputMode)) {
		it(`${mode}`, () => {
			const controls = [
				...Object.values(Button),
				'up',
				'down',
				'left',
				'right',
			];
			for (const control of controls) {
				const input = inputIn(mode);
				input.setFrame(frameFor(control));
				const expected =
					EXPECTED[mode][control as keyof (typeof EXPECTED)[InputMode]];
				const fired = Object.values(Action).filter((a) => input.justPressed(a));
				expect(fired, `${mode}: ${control}`).toEqual(
					expected ? [expected] : [],
				);
				for (const action of Object.values(Action)) {
					expect(
						input.isActive(action),
						`${mode}: ${control} holds ${action}`,
					).toBe(action === expected);
				}
			}
		});
	}
});

describe('frame edges', () => {
	it('fires justPressed exactly once on the first frame held, and again after a release', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		const hits: boolean[] = [];
		for (const f of [
			frame(Dpad.NONE, Button.A),
			frame(Dpad.NONE, Button.A),
			frame(Dpad.NONE, Button.A),
			frame(),
			frame(Dpad.NONE, Button.A),
		]) {
			input.setFrame(f);
			hits.push(input.justPressed(Action.ATTACK));
		}
		expect(hits).toEqual([true, false, false, false, true]);
	});

	it('keeps held state across frames until the control is released', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		for (let i = 0; i < 5; i++) {
			input.setFrame(frame(Dpad.RIGHT, Button.X));
			expect(input.isActive(Action.RIGHT)).toBe(true);
			expect(input.isActive(Action.CONSUME)).toBe(true);
		}
		input.setFrame(frame());
		expect(input.isActive(Action.RIGHT)).toBe(false);
		expect(input.isActive(Action.CONSUME)).toBe(false);
	});

	it('counts a second control bound to a held action as no new press', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		input.setFrame(frame(Dpad.NONE, Button.L));
		input.setFrame(frame(Dpad.NONE, Button.L, Button.ZL));
		expect(input.justPressed(Action.SLOT_LEFT)).toBe(false);
		expect(input.isActive(Action.SLOT_LEFT)).toBe(true);
	});

	it('lets clearJustPressed swallow the frame', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		input.setFrame(frame(Dpad.NONE, Button.A));
		input.clearJustPressed();
		expect(input.justPressed(Action.ATTACK)).toBe(false);
		expect(input.isActive(Action.ATTACK)).toBe(true);
	});
});

describe('the d-pad', () => {
	const vectors: [Dpad, number, number][] = [
		[Dpad.NONE, 0, 0],
		[Dpad.UP, 0, -1],
		[Dpad.DOWN, 0, 1],
		[Dpad.LEFT, -1, 0],
		[Dpad.RIGHT, 1, 0],
		[Dpad.UP_LEFT, -1, -1],
		[Dpad.UP_RIGHT, 1, -1],
		[Dpad.DOWN_LEFT, -1, 1],
		[Dpad.DOWN_RIGHT, 1, 1],
	];
	for (const [dpad, x, y] of vectors) {
		it(`${dpad} moves (${x}, ${y}) on foot and aims the same way when mounted`, () => {
			const onFoot = inputIn(InputMode.GAMEPLAY);
			onFoot.setFrame(frame(dpad));
			expect(onFoot.getMovementVector()).toEqual({ x, y });
			expect(onFoot.getAimVector()).toEqual({ x: 0, y: 0 });
			const mounted = inputIn(InputMode.MOUNTED);
			mounted.setFrame(frame(dpad));
			expect(mounted.getAimVector()).toEqual({ x, y });
			expect(mounted.getMovementVector()).toEqual({ x: 0, y: 0 });
		});
	}

	it('fires both axes on a diagonal', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		input.setFrame(frame(Dpad.DOWN_LEFT));
		expect(input.justPressed(Action.DOWN)).toBe(true);
		expect(input.justPressed(Action.LEFT)).toBe(true);
		expect(input.isActive(Action.UP) || input.isActive(Action.RIGHT)).toBe(
			false,
		);
	});
});

describe('setMode', () => {
	it('clears held and pending input, and ignores a control held across it until released', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		input.setFrame(frame(Dpad.UP, Button.Y));
		expect(input.justPressed(Action.INVENTORY_OPEN)).toBe(true);
		input.setMode(InputMode.INVENTORY);
		expect(input.justPressed(Action.INVENTORY_OPEN)).toBe(false);
		expect(input.isActive(Action.UP)).toBe(false);
		expect(input.isAnyActionHeld()).toBe(false);
		// Still held: Y must not drop an item in the menu it just opened.
		input.setFrame(frame(Dpad.UP, Button.Y));
		expect(input.justPressed(Action.INVENTORY_OPEN)).toBe(false);
		expect(input.isActive(Action.INVENTORY_OPEN)).toBe(false);
		expect(input.isActive(Action.UP)).toBe(false);
		// Released, then pressed again: live in the new mode.
		input.setFrame(frame());
		input.setFrame(frame(Dpad.UP, Button.Y));
		expect(input.justPressed(Action.INVENTORY_OPEN)).toBe(true);
		expect(input.justPressed(Action.UP)).toBe(true);
	});

	it('returns a mounted player to MOUNTED when a menu closes with GAMEPLAY', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		input.setGameplayMode(InputMode.MOUNTED);
		expect(input.getMode()).toBe(InputMode.MOUNTED);
		input.setMode(InputMode.PAUSE);
		expect(input.isGameplayMode()).toBe(false);
		input.setMode(InputMode.GAMEPLAY);
		expect(input.getMode()).toBe(InputMode.MOUNTED);
		input.setGameplayMode(InputMode.GAMEPLAY);
		expect(input.getMode()).toBe(InputMode.GAMEPLAY);
	});

	it('defers a gameplay-mode change made behind a menu until the menu closes', () => {
		const input = inputIn(InputMode.INVENTORY);
		input.setGameplayMode(InputMode.MOUNTED);
		expect(input.getMode()).toBe(InputMode.INVENTORY);
		input.setMode(InputMode.GAMEPLAY);
		expect(input.getMode()).toBe(InputMode.MOUNTED);
	});

	it('counts presses on the activity counter', () => {
		const input = inputIn(InputMode.GAMEPLAY);
		const before = input.getActivityCounter();
		input.setFrame(frame(Dpad.NONE, Button.A));
		input.setFrame(frame(Dpad.NONE, Button.A));
		input.setFrame(frame());
		input.setFrame(frame(Dpad.RIGHT));
		expect(input.getActivityCounter() - before).toBe(2);
	});
});

describe('keyboard and gamepad produce the same frames', () => {
	/** The gamepad frame for one button index held. */
	const padFrame = (index: number) =>
		frameFromControls(
			gamepadControls([
				{
					buttons: Array.from({ length: 17 }, (_, i) => ({
						pressed: i === index,
					})),
					axes: [],
				},
			]),
		);
	const padIndexFor = (control: Control) =>
		Number(
			Object.entries(GAMEPAD_BUTTON_CONTROLS).find(
				([, c]) => c === control,
			)?.[0] ?? NaN,
		);

	it('for every key: the pad button bound to the same control gives the identical frame', () => {
		for (const [code, control] of Object.entries(KEYBOARD_TO_CONTROL)) {
			const index = padIndexFor(control);
			expect(
				Number.isNaN(index),
				`${code} → ${control} has no pad button`,
			).toBe(false);
			expect(keyboardFrame([code]), code).toEqual(padFrame(index));
		}
	});

	it('for every action in every mode: some key and some pad button reach it with the same frame', () => {
		for (const mode of Object.values(InputMode)) {
			const map = CONTROL_MAPS_BY_MODE[mode];
			const actions = new Set(Object.values(map));
			for (const action of actions) {
				const controls = (Object.keys(map) as Control[]).filter(
					(c) => map[c] === action,
				);
				const reachable = controls.some((control) => {
					const code = Object.keys(KEYBOARD_TO_CONTROL).find(
						(k) => KEYBOARD_TO_CONTROL[k] === control,
					);
					const index = padIndexFor(control);
					return (
						code !== undefined &&
						!Number.isNaN(index) &&
						JSON.stringify(keyboardFrame([code])) ===
							JSON.stringify(padFrame(index))
					);
				});
				expect(reachable, `${mode}: ${action}`).toBe(true);
			}
		}
	});

	it('turns the left stick into the d-pad through the deadzone', () => {
		const stick = (x: number, y: number) =>
			frameFromControls(gamepadControls([{ buttons: [], axes: [x, y] }]));
		expect(stick(0.3, -0.3).dpad).toBe(Dpad.NONE);
		expect(stick(0.9, 0).dpad).toBe(Dpad.RIGHT);
		expect(stick(-0.9, -0.9).dpad).toBe(Dpad.UP_LEFT);
	});

	it('holds two arrows as a diagonal, and cancels opposite ones', () => {
		expect(keyboardFrame(['ArrowUp', 'ArrowRight']).dpad).toBe(Dpad.UP_RIGHT);
		expect(keyboardFrame(['ArrowLeft', 'ArrowRight']).dpad).toBe(Dpad.NONE);
		expect(keyboardFrame(['KeyS']).pressed).toEqual([]);
	});

	it('maps Enter to A and Tab / Shift+Tab to R / L', () => {
		expect(keyboardFrame(['Enter']).pressed).toEqual([Button.A]);
		expect(keyboardFrame(['Tab']).pressed).toEqual([Button.R]);
		expect(keyboardFrame(['ShiftTab']).pressed).toEqual([Button.L]);
		expect(keyboardFrame(['EscapePause']).pressed).toEqual([Button.PLUS]);
	});

	it('binds a d-pad direction only through the d-pad', () => {
		expect(
			Object.values(KEYBOARD_TO_CONTROL).filter((c) =>
				Object.values(DpadDirection).includes(c as DpadDirection),
			),
		).toHaveLength(4);
	});
});

describe('the AI bridge', () => {
	const human = frame(Dpad.LEFT, Button.A);

	it('passes human frames through while detached', () => {
		const bridge = new AgentBridge();
		bridge.setFrame({ dpad: 'up', pressed: [] });
		expect(bridge.select(human)).toBe(human);
	});

	it('replaces human frames entirely while attached, holding its last frame', () => {
		const bridge = new AgentBridge();
		bridge.attach();
		expect(bridge.select(human)).toEqual(EMPTY_FRAME);
		bridge.setFrame({ dpad: 'up', pressed: ['X'] });
		bridge.setFrame({ dpad: 'none', pressed: [] });
		const input = inputIn(InputMode.GAMEPLAY);
		input.setFrame(bridge.select(human));
		expect(input.justPressed(Action.CONSUME)).toBe(true);
		expect(input.isActive(Action.UP)).toBe(true);
		expect(input.isActive(Action.ATTACK)).toBe(false);
		input.setFrame(bridge.select(human));
		expect(input.isActive(Action.UP)).toBe(false);
		// The queue is empty: the last frame is held, and the human frame still never gets through.
		expect(bridge.select(human)).toEqual({ dpad: Dpad.NONE, pressed: [] });
		bridge.detach();
		expect(bridge.select(human)).toBe(human);
	});

	it('rejects an invalid frame', () => {
		const bridge = new AgentBridge();
		expect(() => bridge.setFrame({ dpad: 'up', pressed: ['START'] })).toThrow();
	});
});
