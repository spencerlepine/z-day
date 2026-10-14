import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GamepadInput } from '../components/GamepadInput';
import {
	Action,
	Input,
	InputMode,
	KeyboardFrameSource,
	setFrameInputLive,
} from '../components/Input';

/**
 * A fast display runs animation frames with no tick in them, so the frame sources must hold a press
 * until a tick reads it. A tick here is one `sample()` → `Input.setFrame`; frames with no tick
 * just let key events and pad polls happen.
 */

const key = (type: 'keydown' | 'keyup', code: string) =>
	Object.assign(new Event(type), { code });

/** Fake pads `navigator.getGamepads` reports; `pressA` holds button 0. */
let pressA = false;
const pads = () => [
	{ connected: true, buttons: [{ pressed: pressA }], axes: [0, 0] },
];

beforeAll(() => {
	vi.stubGlobal('window', new EventTarget());
	vi.stubGlobal('navigator', { getGamepads: pads });
	setFrameInputLive(true);
});
afterAll(() => {
	vi.unstubAllGlobals();
});

describe('input latching between ticks', () => {
	it('a held Escape that paused the game stays a pause press, not a back press', () => {
		const keyboard = new KeyboardFrameSource();
		const input = new Input();
		keyboard.isLivePlay = () => input.isGameplayMode();
		window.dispatchEvent(key('keydown', 'Escape'));
		input.setFrame(keyboard.sample());
		expect(input.justPressed(Action.PAUSE)).toBe(true);
		input.setMode(InputMode.PAUSE);
		input.clearJustPressed();

		// Held (and auto-repeating) through the pause menu: nothing may fire.
		for (let i = 0; i < 5; i++) {
			window.dispatchEvent(key('keydown', 'Escape'));
			input.setFrame(keyboard.sample());
			expect(input.justPressed(Action.BACK)).toBe(false);
			expect(input.justPressed(Action.PAUSE)).toBe(false);
		}
		window.dispatchEvent(key('keyup', 'Escape'));

		// A fresh press in the pause menu is back.
		window.dispatchEvent(key('keydown', 'Escape'));
		input.setFrame(keyboard.sample());
		input.setFrame(keyboard.sample());
		expect(input.isActive(Action.BACK) || input.justPressed(Action.BACK)).toBe(
			true,
		);
		window.dispatchEvent(key('keyup', 'Escape'));
	});

	it('a key pressed and released in a zero-tick frame is one press on the next tick', () => {
		const keyboard = new KeyboardFrameSource();
		const input = new Input();
		window.dispatchEvent(key('keydown', 'KeyD'));
		window.dispatchEvent(key('keyup', 'KeyD'));

		input.setFrame(keyboard.sample());
		expect(input.justPressed(Action.ATTACK)).toBe(true);
		input.clearJustPressed();

		input.setFrame(keyboard.sample());
		expect(input.justPressed(Action.ATTACK)).toBe(false);
		expect(input.isActive(Action.ATTACK)).toBe(false);
	});

	it('a key held across many zero-tick frames is one press', () => {
		const keyboard = new KeyboardFrameSource();
		const input = new Input();
		window.dispatchEvent(key('keydown', 'ArrowUp'));
		// Auto-repeat keydowns arrive while no tick runs.
		for (let i = 0; i < 5; i++) window.dispatchEvent(key('keydown', 'ArrowUp'));

		let presses = 0;
		for (let tick = 0; tick < 10; tick++) {
			input.setFrame(keyboard.sample());
			if (input.justPressed(Action.UP)) presses++;
			expect(input.isActive(Action.UP)).toBe(true);
			input.clearJustPressed();
		}
		expect(presses).toBe(1);
		window.dispatchEvent(key('keyup', 'ArrowUp'));
	});

	it('a pad press seen only by a between-ticks latch is one press on the next tick', () => {
		const pad = new GamepadInput();
		const input = new Input();
		pressA = true;
		pad.latch();
		pressA = false;
		pad.latch();

		input.setFrame(pad.readFrame());
		expect(input.justPressed(Action.ATTACK)).toBe(true);
		input.clearJustPressed();

		input.setFrame(pad.readFrame());
		expect(input.justPressed(Action.ATTACK)).toBe(false);
		expect(input.isActive(Action.ATTACK)).toBe(false);
	});

	it('a pad button held across many zero-tick frames is one press', () => {
		const pad = new GamepadInput();
		const input = new Input();
		pressA = true;
		let presses = 0;
		for (let tick = 0; tick < 10; tick++) {
			for (let frame = 0; frame < 3; frame++) pad.latch();
			input.setFrame(pad.readFrame());
			if (input.justPressed(Action.ATTACK)) presses++;
			input.clearJustPressed();
		}
		expect(presses).toBe(1);
		pressA = false;
	});

	it('a direction held through suppressHeld stays inert until released, then works again', () => {
		const keyboard = new KeyboardFrameSource();
		const input = new Input();
		window.dispatchEvent(key('keydown', 'ArrowUp'));
		input.setFrame(keyboard.sample());
		expect(input.getMovementVector().y).toBe(-1);

		input.suppressHeld();
		for (let tick = 0; tick < 5; tick++) {
			input.setFrame(keyboard.sample());
			expect(input.getMovementVector()).toEqual({ x: 0, y: 0 });
		}

		window.dispatchEvent(key('keyup', 'ArrowUp'));
		input.setFrame(keyboard.sample());
		window.dispatchEvent(key('keydown', 'ArrowUp'));
		input.setFrame(keyboard.sample());
		expect(input.getMovementVector().y).toBe(-1);
		window.dispatchEvent(key('keyup', 'ArrowUp'));
	});
});
