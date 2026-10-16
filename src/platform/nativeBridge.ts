/**
 * nativeBridge — the game's only contact with the Capacitor mobile wrapper (packaging/mobile/).
 *
 * Everything Capacitor-specific stays in this file. `installNativeBridge` does nothing unless the
 * game runs inside the native app, so web and NW.js builds are unaffected.
 *
 * - **Android back button** — pressed as Escape is: B (back / close) in a menu, PLUS (pause) in
 *   live play, where B is a roll. Listening for it also stops Capacitor's default, which would
 *   exit the app.
 * - **App backgrounded** — opens the pause menu if the player was in live play, and suspends
 *   audio until the app returns. The save needs no flush: the store writes IndexedDB on every
 *   change.
 */
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Howler } from 'howler';
import {
	Button,
	Dpad,
	EMPTY_FRAME,
	type ControllerFrame,
} from '../contract/ControllerFrame';
import {
	isFrameInputLive,
	keyCodeForControl,
	onFrameInputLiveChange,
	SYNTHETIC_GAMEPAD_FLAG,
} from '../components/Input';

/**
 * The native app's buttons as a controller frame source, merged with the others each loop
 * iteration. Each press is held for exactly one `frame()`, which is one tick, so `justPressed`
 * sees it once — the same way a key tapped between two ticks is.
 */
export class NativeFrameSource {
	private queued: Button | null = null;

	/** Says whether a press now would land in live play. Set once the game's `Input` exists. */
	isLivePlay: () => boolean = () => false;

	constructor() {
		// A press queued for a game that has since left (or not yet reached) live input is stale.
		onFrameInputLiveChange(() => {
			this.queued = null;
		});
	}

	/** The Android back button. */
	back() {
		if (isFrameInputLive()) {
			this.queued = this.isLivePlay() ? Button.PLUS : Button.B;
			return;
		}
		// The pre-game screens are DOM menus with no game loop to read frames, so B reaches them
		// as key events, marked controller-originated like `TouchControlsHUD`'s.
		for (const type of ['keydown', 'keyup'] as const) {
			const event = new KeyboardEvent(type, {
				code: keyCodeForControl(Button.B)!,
				bubbles: true,
			});
			Object.defineProperty(event, SYNTHETIC_GAMEPAD_FLAG, { value: true });
			window.dispatchEvent(event);
		}
	}

	/** The app went to the background. The pause menu is up when the player comes back. */
	backgrounded() {
		if (isFrameInputLive() && this.isLivePlay()) this.queued = Button.PLUS;
	}

	/** This loop iteration's frame. */
	frame(): ControllerFrame {
		const button = this.queued;
		this.queued = null;
		return button ? { dpad: Dpad.NONE, pressed: [button] } : EMPTY_FRAME;
	}
}

/** Wires the native app events to `frames`. A no-op outside the native app. */
export function installNativeBridge(frames: NativeFrameSource) {
	if (!Capacitor.isNativePlatform()) return;
	// Only resume audio this bridge suspended: one still locked waits for the first gesture.
	let audioSuspended = false;
	App.addListener('backButton', () => frames.back());
	App.addListener('pause', () => {
		frames.backgrounded();
		if (Howler.ctx?.state === 'running') {
			audioSuspended = true;
			Howler.ctx.suspend();
		}
	});
	App.addListener('resume', () => {
		if (audioSuspended) {
			audioSuspended = false;
			Howler.ctx?.resume();
		}
	});
}
