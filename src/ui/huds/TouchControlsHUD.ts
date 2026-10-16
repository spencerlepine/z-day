/**
 * TouchControlsHUD — the on-screen controls for phones and tablets, drawn in CSS alone: a movement
 * stick bottom-left, the four face buttons bottom-right, L and R bars above each, and a home
 * (pause) button top-centre.
 *
 * ```
 *    ┌─ ring: the touch zone, with eight tick marks        X
 *    │   ┌─ knob: follows the thumb, clamped to the ring  Y   A    face buttons, Switch layout
 *                                                           B
 * ```
 *
 * It is a frame producer like the keyboard and the gamepad. `frame()` quantizes the stick to the
 * eight-way d-pad, so menus, mounted aiming and every mode map keep working unchanged; `vector()`
 * is the same stick unquantized, which `Input.setAnalogMove` uses so walking and facing are fluid
 * rather than eight-way.
 *
 * Pointer capture keeps a drag steering after the thumb leaves the ring, and release, cancel and
 * hiding all centre the stick, so a direction can never stick. The face buttons are the controller's
 * own A/B/X/Y, so rebinding keys never touches them; like the keyboard, a tap shorter than one tick
 * still shows in the next frame.
 *
 * Shown over every screen, title and menus included, while the Settings "Mobile Controls" toggle
 * (`gameStore.mobileControls`) is on, except while a loading screen is up (`setLoading`). In a game its frame goes to `Input`; on the pre-game screens, which
 * read key events, it dispatches those instead (`applySynthetic`).
 */
import {
	Button,
	Dpad,
	type ControllerFrame,
	EMPTY_FRAME,
} from '../../contract/ControllerFrame';
import {
	type Control,
	controlsOfFrame,
	isFrameInputLive,
	keyCodeForControl,
	onFrameInputLiveChange,
	SYNTHETIC_GAMEPAD_FLAG,
} from '../../components/Input';
import { gameStore } from '../../state/gameStore';
import { axisSigns } from '../../entities/Direction';
import { UILayer } from '../Layers';
import { SCREEN_EDGE_INSET_U } from '../SafeArea';
import { uiPx } from '../styles/SharedStyles';

/** Ring diameter: the smaller of a share of the screen height and of its width, so it fits any phone. */
const RING_SIZE = 'min(32vh, 40vw)';
/** Gap between each control and its screen corner. */
const RING_MARGIN = 'min(6vh, 6vw)';
/** Knob diameter as a share of the ring. */
const KNOB_RATIO = 0.4;
/** Stick travel (0-1) below which nothing moves. */
const DEADZONE = 0.2;
/** An axis counts as a d-pad press past this share of full travel. */
const DPAD_THRESHOLD = 0.4;
const TICK_COUNT = 8;

/** Face buttons as a diamond, in Switch layout: centre of each as a share of the cluster. */
const FACE_BUTTONS: readonly { button: Button; x: number; y: number }[] = [
	{ button: Button.X, x: 50, y: 20 },
	{ button: Button.Y, x: 20, y: 50 },
	{ button: Button.A, x: 80, y: 50 },
	{ button: Button.B, x: 50, y: 80 },
];
/** Face button diameter as a share of the cluster. */
const FACE_BUTTON_RATIO = 0.35;
/** Home button diameter: the stick's sizing rule, smaller. */
const HOME_SIZE = 'min(12vh, 15vw)';
const HOME_ICON_SRC = '/art/ui/hud/icons/home-icon.png';
/** Shoulder bar size as shares of the stick's diameter, and its gap above the stick. */
const SHOULDER_WIDTH_RATIO = 0.59;
const SHOULDER_HEIGHT_RATIO = 0.3;
const SHOULDER_GAP = 'min(4vh, 4vw)';
const FACE_IDLE_BG = 'rgba(0, 0, 0, 0.35)';
const FACE_HELD_BG = 'rgba(255, 255, 255, 0.35)';

const IDLE_FRAME = EMPTY_FRAME;

export class TouchControlsHUD {
	private readonly ring = document.createElement('div');
	private readonly knob = document.createElement('div');
	private visible = false;
	/** True while the studio splash or a loading screen is up. The page opens on the splash. */
	private loading = true;
	private syntheticHeld = new Set<Control>();
	private readonly cluster = document.createElement('div');
	/** Buttons placed on the screen itself rather than inside the cluster: shoulders and home. */
	private readonly screenButtons: HTMLElement[];
	/** Home (pause) is the one control that only exists in a game, so it is shown apart from the rest. */
	private readonly home: HTMLElement;
	private readonly buttonEls = new Map<Button, HTMLElement>();
	private readonly held = new Set<Button>();
	private readonly tapped = new Set<Button>();
	private pointerId: number | null = null;
	private x = 0;
	private y = 0;

	constructor() {
		const { ring, knob } = this;
		Object.assign(ring.style, {
			position: 'absolute',
			left: RING_MARGIN,
			bottom: RING_MARGIN,
			width: RING_SIZE,
			aspectRatio: '1',
			boxSizing: 'border-box',
			borderRadius: '50%',
			border: 'calc(0.04 * ' + RING_SIZE + ') solid rgba(255, 255, 255, 0.18)',
			background: 'rgba(0, 0, 0, 0.35)',
			touchAction: 'none',
			userSelect: 'none',
			webkitUserSelect: 'none',
			pointerEvents: 'auto',
			display: 'none',
			zIndex: String(UILayer.TOUCH_CONTROLS),
		});
		ring.setAttribute('aria-hidden', 'true');

		for (let i = 0; i < TICK_COUNT; i++) {
			const spoke = document.createElement('div');
			Object.assign(spoke.style, {
				position: 'absolute',
				inset: '0',
				transform: `rotate(${(360 / TICK_COUNT) * i}deg)`,
				pointerEvents: 'none',
			});
			const tick = document.createElement('div');
			Object.assign(tick.style, {
				position: 'absolute',
				left: '50%',
				top: '0',
				width: '2px',
				height: '7%',
				marginLeft: '-1px',
				background: 'rgba(255, 255, 255, 0.3)',
			});
			spoke.appendChild(tick);
			ring.appendChild(spoke);
		}

		Object.assign(knob.style, {
			position: 'absolute',
			left: `${50 - (KNOB_RATIO * 100) / 2}%`,
			top: `${50 - (KNOB_RATIO * 100) / 2}%`,
			width: `${KNOB_RATIO * 100}%`,
			height: `${KNOB_RATIO * 100}%`,
			borderRadius: '50%',
			background:
				'radial-gradient(circle, rgba(255,255,255,0.22) 0 45%, rgba(255,255,255,0.4) 46%)',
			pointerEvents: 'none',
		});
		ring.appendChild(knob);

		ring.addEventListener('pointerdown', (e) => this.onDown(e));
		ring.addEventListener('pointermove', (e) => this.onMove(e));
		ring.addEventListener('pointerup', (e) => this.onEnd(e));
		ring.addEventListener('pointercancel', (e) => this.onEnd(e));
		ring.addEventListener('contextmenu', (e) => e.preventDefault());
		window.addEventListener('blur', () => this.release());

		const { cluster } = this;
		Object.assign(cluster.style, {
			position: 'absolute',
			right: RING_MARGIN,
			bottom: RING_MARGIN,
			width: RING_SIZE,
			aspectRatio: '1',
			display: 'none',
			zIndex: String(UILayer.TOUCH_CONTROLS),
			userSelect: 'none',
			webkitUserSelect: 'none',
			pointerEvents: 'none',
		});
		cluster.setAttribute('aria-hidden', 'true');
		for (const { button, x, y } of FACE_BUTTONS) {
			cluster.appendChild(this.buildFaceButton(button, x, y));
		}
		this.screenButtons = [
			this.buildShoulderButton(Button.L, 'left'),
			this.buildShoulderButton(Button.R, 'right'),
		];
		this.home = this.buildHomeButton();
		window.addEventListener('blur', () => this.releaseFaces());

		const root = document.getElementById('game-container') || document.body;
		root.appendChild(ring);
		root.appendChild(cluster);
		for (const el of this.screenButtons) root.appendChild(el);
		root.appendChild(this.home);

		// Shown whenever the setting is on, over every screen but the loading ones, title included.
		gameStore.subscribe(() => this.syncVisible());
		this.syncVisible();
		this.syncHome();
		onFrameInputLiveChange((live) => {
			this.syncHome();
			if (live) this.applySynthetic(new Set());
		});
		const tick = () => {
			if (!isFrameInputLive())
				this.applySynthetic(controlsOfFrame(this.frame()));
			requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	}

	/** A button that holds `button` while touched. The caller shapes, sizes and places it. */
	private buildButton(button: Button): HTMLElement {
		const el = document.createElement('div');
		Object.assign(el.style, {
			position: 'absolute',
			boxSizing: 'border-box',
			borderRadius: '50%',
			border: `calc(0.015 * ${RING_SIZE}) solid rgba(255, 255, 255, 0.18)`,
			background: FACE_IDLE_BG,
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'center',
			fontFamily: 'var(--font-game)',
			fontSize: `calc(0.14 * ${RING_SIZE})`,
			color: 'rgba(255, 255, 255, 0.75)',
			touchAction: 'none',
			pointerEvents: 'auto',
		});
		this.buttonEls.set(button, el);
		el.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			el.setPointerCapture(e.pointerId);
			this.held.add(button);
			this.tapped.add(button);
			el.style.background = FACE_HELD_BG;
		});
		const up = (e: PointerEvent) => {
			e.preventDefault();
			this.releaseFace(button);
		};
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
		el.addEventListener('contextmenu', (e) => e.preventDefault());
		return el;
	}

	private buildFaceButton(button: Button, x: number, y: number): HTMLElement {
		const el = this.buildButton(button);
		Object.assign(el.style, {
			left: `${x - (FACE_BUTTON_RATIO * 100) / 2}%`,
			top: `${y - (FACE_BUTTON_RATIO * 100) / 2}%`,
			width: `${FACE_BUTTON_RATIO * 100}%`,
			height: `${FACE_BUTTON_RATIO * 100}%`,
		});
		el.textContent = button;
		return el;
	}

	/** A shoulder button: a rounded bar above the stick (left) or the face buttons (right). */
	private buildShoulderButton(
		button: Button,
		side: 'left' | 'right',
	): HTMLElement {
		const el = this.buildButton(button);
		Object.assign(el.style, {
			[side]: RING_MARGIN,
			bottom: `calc(${RING_MARGIN} + ${RING_SIZE} + ${SHOULDER_GAP})`,
			width: `calc(${SHOULDER_WIDTH_RATIO} * ${RING_SIZE})`,
			height: `calc(${SHOULDER_HEIGHT_RATIO} * ${RING_SIZE})`,
			borderRadius: `calc(0.05 * ${RING_SIZE})`,
			display: 'none',
			zIndex: String(UILayer.TOUCH_CONTROLS),
		});
		el.setAttribute('aria-hidden', 'true');
		el.textContent = button;
		return el;
	}

	/** The home button: PLUS, which pauses in play. Top-centre, its top on the HUD's screen-edge inset. */
	private buildHomeButton(): HTMLElement {
		const el = this.buildButton(Button.PLUS);
		Object.assign(el.style, {
			left: '50%',
			top: uiPx(SCREEN_EDGE_INSET_U),
			marginLeft: `calc(${HOME_SIZE} / -2)`,
			width: HOME_SIZE,
			height: HOME_SIZE,
			display: 'none',
			zIndex: String(UILayer.TOUCH_CONTROLS),
		});
		el.setAttribute('aria-hidden', 'true');
		const icon = document.createElement('div');
		Object.assign(icon.style, {
			width: '55%',
			height: '55%',
			background: 'rgba(255, 255, 255, 0.75)',
			webkitMask: `url(${HOME_ICON_SRC}) center / contain no-repeat`,
			mask: `url(${HOME_ICON_SRC}) center / contain no-repeat`,
			pointerEvents: 'none',
		});
		el.appendChild(icon);
		return el;
	}

	private releaseFace(button: Button) {
		this.held.delete(button);
		const el = this.buttonEls.get(button);
		if (el) el.style.background = FACE_IDLE_BG;
	}

	private releaseFaces() {
		for (const button of [...this.held]) this.releaseFace(button);
	}

	/**
	 * Diffs the held controls against the previous poll and dispatches one key event per change, the
	 * way `GamepadInput` does. The pre-game screens are DOM menus listening for keys on `window`, and
	 * run before (or without) a game loop to build frames, so this is how touch reaches them.
	 */
	private applySynthetic(now: Set<Control>) {
		for (const control of now)
			if (!this.syntheticHeld.has(control))
				this.dispatchKey('keydown', control);
		for (const control of this.syntheticHeld)
			if (!now.has(control)) this.dispatchKey('keyup', control);
		this.syntheticHeld = now;
	}

	private dispatchKey(type: 'keydown' | 'keyup', control: Control) {
		const code = keyCodeForControl(control);
		if (!code) return;
		const event = new KeyboardEvent(type, { code, bubbles: true });
		// Marks it controller-originated, so hint labels show button letters and the keyboard source ignores it.
		Object.defineProperty(event, SYNTHETIC_GAMEPAD_FLAG, { value: true });
		window.dispatchEvent(event);
	}

	/** Home shows only while the controls are on and a game is running; hiding it lets go of PLUS. */
	private syncHome() {
		const show = this.visible && isFrameInputLive();
		this.home.style.display = show ? 'flex' : 'none';
		if (!show) this.releaseFace(Button.PLUS);
	}

	/** Hides every control while the studio splash or a loading screen is up. */
	setLoading(loading: boolean) {
		this.loading = loading;
		this.syncVisible();
	}

	private syncVisible() {
		this.setVisible(gameStore.getState().mobileControls && !this.loading);
	}

	/** Shows or hides every control. Hiding lets go of all of them, so nothing stays held. */
	private setVisible(visible: boolean) {
		if (visible === this.visible) return;
		this.visible = visible;
		this.ring.style.display = visible ? 'block' : 'none';
		this.cluster.style.display = visible ? 'block' : 'none';
		for (const el of this.screenButtons)
			el.style.display = visible ? 'flex' : 'none';
		this.syncHome();
		if (!visible) {
			this.release();
			this.releaseFaces();
		}
	}

	/** The stick as screen axes (x right, y down), length 0-1; zero inside the deadzone. */
	vector(): { x: number; y: number } {
		return { x: this.x, y: this.y };
	}

	/** This loop iteration's frame: the stick as an eight-way d-pad, plus the face buttons held or tapped since the last one. */
	frame(): ControllerFrame {
		const pressed = [...this.buttonEls.keys()].filter(
			(b) => this.held.has(b) || this.tapped.has(b),
		);
		this.tapped.clear();
		const signs = axisSigns(this.x, this.y);
		const sx = Math.abs(this.x) > DPAD_THRESHOLD ? signs.sx : 0;
		const sy = Math.abs(this.y) > DPAD_THRESHOLD ? signs.sy : 0;
		if (sx === 0 && sy === 0 && pressed.length === 0) return IDLE_FRAME;
		const dpad = sx === 0 && sy === 0 ? Dpad.NONE : DPAD_BY_AXES[`${sx},${sy}`];
		return { dpad, pressed };
	}

	private onDown(e: PointerEvent) {
		e.preventDefault();
		if (this.pointerId !== null) return;
		this.pointerId = e.pointerId;
		this.ring.setPointerCapture(e.pointerId);
		this.track(e);
	}

	private onMove(e: PointerEvent) {
		if (e.pointerId !== this.pointerId) return;
		e.preventDefault();
		this.track(e);
	}

	private onEnd(e: PointerEvent) {
		if (e.pointerId !== this.pointerId) return;
		e.preventDefault();
		this.release();
	}

	private release() {
		if (this.pointerId !== null && this.ring.hasPointerCapture(this.pointerId))
			this.ring.releasePointerCapture(this.pointerId);
		this.pointerId = null;
		this.set(0, 0);
	}

	/** Reads the thumb's offset from the ring's centre as a share of the knob's travel. */
	private track(e: PointerEvent) {
		const rect = this.ring.getBoundingClientRect();
		const travel = (rect.width * (1 - KNOB_RATIO)) / 2;
		const dx = (e.clientX - (rect.left + rect.width / 2)) / travel;
		const dy = (e.clientY - (rect.top + rect.height / 2)) / travel;
		const len = Math.hypot(dx, dy);
		const clamped = Math.min(1, len);
		this.set((dx / (len || 1)) * clamped, (dy / (len || 1)) * clamped);
	}

	private set(x: number, y: number) {
		const travel = Math.hypot(x, y);
		this.knob.style.transform = `translate(${x * ((1 - KNOB_RATIO) / KNOB_RATIO) * 50}%, ${
			y * ((1 - KNOB_RATIO) / KNOB_RATIO) * 50
		}%)`;
		if (travel < DEADZONE) {
			this.x = 0;
			this.y = 0;
			return;
		}
		// Rescale so movement starts from zero at the edge of the deadzone rather than jumping to DEADZONE.
		const scale = (travel - DEADZONE) / (1 - DEADZONE) / travel;
		this.x = x * scale;
		this.y = y * scale;
	}
}

const DPAD_BY_AXES: Record<string, Dpad> = {
	'0,-1': Dpad.UP,
	'0,1': Dpad.DOWN,
	'-1,0': Dpad.LEFT,
	'1,0': Dpad.RIGHT,
	'-1,-1': Dpad.UP_LEFT,
	'1,-1': Dpad.UP_RIGHT,
	'-1,1': Dpad.DOWN_LEFT,
	'1,1': Dpad.DOWN_RIGHT,
};
