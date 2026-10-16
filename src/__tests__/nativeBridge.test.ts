import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	isGamepadEvent,
	keyCodeForControl,
	setFrameInputLive,
} from '../components/Input';
import { Button, Dpad, EMPTY_FRAME } from '../contract/ControllerFrame';
import { NativeFrameSource } from '../platform/nativeBridge';

/** Key events the pre-game path dispatched on `window`. */
const dispatched: KeyboardEvent[] = [];

beforeAll(() => {
	const target = new EventTarget();
	vi.stubGlobal('window', target);
	// Node has no KeyboardEvent; the bridge only needs `code` and the dispatch.
	vi.stubGlobal(
		'KeyboardEvent',
		class extends Event {
			code: string;
			constructor(type: string, init: { code: string }) {
				super(type);
				this.code = init.code;
			}
		},
	);
	for (const type of ['keydown', 'keyup'])
		target.addEventListener(type, (e) => dispatched.push(e as KeyboardEvent));
});

describe('NativeFrameSource', () => {
	let frames: NativeFrameSource;
	let livePlay: boolean;

	beforeEach(() => {
		setFrameInputLive(true);
		frames = new NativeFrameSource();
		livePlay = true;
		frames.isLivePlay = () => livePlay;
		dispatched.length = 0;
	});

	it('is empty until something happens', () => {
		expect(frames.frame()).toBe(EMPTY_FRAME);
	});

	it('presses back as PLUS (pause) in live play, for exactly one frame', () => {
		frames.back();
		expect(frames.frame()).toEqual({ dpad: Dpad.NONE, pressed: [Button.PLUS] });
		expect(frames.frame()).toBe(EMPTY_FRAME);
	});

	it('presses back as B in a menu', () => {
		livePlay = false;
		frames.back();
		expect(frames.frame().pressed).toEqual([Button.B]);
	});

	it('opens pause when backgrounded in live play', () => {
		frames.backgrounded();
		expect(frames.frame().pressed).toEqual([Button.PLUS]);
	});

	it('leaves an open menu alone when backgrounded', () => {
		livePlay = false;
		frames.backgrounded();
		expect(frames.frame()).toBe(EMPTY_FRAME);
	});

	it('reaches pre-game screens as a controller-marked B key tap', () => {
		setFrameInputLive(false);
		frames.back();
		expect(dispatched.map((e) => e.type)).toEqual(['keydown', 'keyup']);
		for (const e of dispatched) {
			expect(e.code).toBe(keyCodeForControl(Button.B));
			expect(isGamepadEvent(e)).toBe(true);
		}
		expect(frames.frame()).toBe(EMPTY_FRAME);
	});

	it('drops a queued press when live input switches off', () => {
		frames.back();
		setFrameInputLive(false);
		expect(frames.frame()).toBe(EMPTY_FRAME);
	});
});
