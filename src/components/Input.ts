/**
 * Input — controller-style input with modal state, driven by one `ControllerFrame` per loop.
 *
 * **The frame is the only way in.** `setFrame` is called once per loop iteration before any system
 * reads input; held state is that frame, and `justPressed` is what it holds that the previous one
 * didn't. The keyboard (`KeyboardFrameSource`, below), the gamepad (`GamepadInput`) and the AI bridge
 * are all just frame producers, so a frame alone can drive every in-game surface.
 *
 * Each `InputMode` maps buttons and d-pad directions (`Control`) to `Action`s, so systems keep asking
 * for actions and never learn where they came from. On a keyboard (`KEYBOARD_TO_CONTROL`):
 *
 * D-Pad: Arrow keys (movement in gameplay, grid nav in inventory)
 * A (KeyD, Enter): attack / confirm-equip
 * X (KeyW): consume/use/pickup/interact
 * Y (KeyA): open inventory
 * B (KeyX, Escape): roll in gameplay (equip when standing still), back/close in menus
 *   (Escape is the exception in live play, where it pauses — see `keyboardFrame`)
 * L (KeyQ, Shift+Tab): scroll slot left
 * R (KeyE, Tab): scroll slot right
 * ZL (KeyZ): hold to lock facing onto the crosshair target in gameplay; scroll slot left elsewhere
 * PLUS (KeyP, =): pause; in the map, zoom in
 * MINUS (KeyM, -): open the world map; in the map, zoom out
 *
 * This file stays the only place a raw key code appears.
 */
import { debugRuntime } from '../constants';
import { ContractInputMode } from '../contract/Categories';
import {
	Button,
	type ControllerFrame,
	Dpad,
	DPAD_AXES,
	dpadFromAxes,
} from '../contract/ControllerFrame';

/** Logical input an action key maps to, decoupled from the physical key code. */
export enum Action {
	UP = 'up',
	DOWN = 'down',
	LEFT = 'left',
	RIGHT = 'right',
	ATTACK = 'attack',
	CONSUME = 'consume',
	INVENTORY_OPEN = 'inventory_open',
	BACK = 'back',
	/** Context-dependent gameplay key: rolls in gameplay, exits build mode while placing. */
	MISC = 'misc',
	PAUSE = 'pause',
	SLOT_LEFT = 'slot_left',
	SLOT_RIGHT = 'slot_right',
	/** Opens the full-screen world map (`MapOverlay`) from gameplay. */
	MAP_OPEN = 'map_open',
	/** Inside the map only. */
	ZOOM_IN = 'zoom_in',
	ZOOM_OUT = 'zoom_out',
	/**
	 * Mounted only: the arrows steer the aiming cursor. Separate actions from UP/DOWN/LEFT/RIGHT so
	 * `getMovementVector` reads zero while mounted and nothing that walks the player has to check.
	 */
	AIM_UP = 'aim_up',
	AIM_DOWN = 'aim_down',
	AIM_LEFT = 'aim_left',
	AIM_RIGHT = 'aim_right',
	/** Gameplay only, held: the player keeps facing the crosshair target while in combat. */
	LOCK_ON = 'lock_on',
}

/**
 * Which control map is live. Each mode exposes a different subset of controls, so e.g. the d-pad
 * moves the player in GAMEPLAY but the grid cursor in INVENTORY, and gameplay buttons are inert
 * while a menu is open.
 */
export enum InputMode {
	GAMEPLAY = 'gameplay',
	INVENTORY = 'inventory',
	/** The pause menu: PLUS resumes, and the d-pad, L/R, A and B drive its button list. */
	PAUSE = 'pause',
	DIALOG = 'dialog',
	/** The full-screen world map: d-pad pans, MINUS/PLUS zoom, B closes. */
	MAP = 'map',
	/**
	 * Live gameplay on a mounted gun: d-pad aims the cursor, attack fires, use dismounts. A
	 * *gameplay* mode — see `Input.setGameplayMode` for how it survives menus and pauses.
	 */
	MOUNTED = 'mounted',
}

/** Each mode as the AI contract reports it. A `Record`, so a new mode fails `tsc` until mapped. */
const CONTRACT_INPUT_MODES: Record<InputMode, ContractInputMode> = {
	[InputMode.GAMEPLAY]: ContractInputMode.GAMEPLAY,
	[InputMode.INVENTORY]: ContractInputMode.INVENTORY,
	[InputMode.PAUSE]: ContractInputMode.PAUSE,
	[InputMode.DIALOG]: ContractInputMode.DIALOG,
	[InputMode.MAP]: ContractInputMode.MAP,
	[InputMode.MOUNTED]: ContractInputMode.MOUNTED,
};

export function contractInputMode(mode: InputMode): ContractInputMode {
	return CONTRACT_INPUT_MODES[mode];
}

/** One d-pad axis direction. A diagonal frame holds two of these. */
export enum DpadDirection {
	UP = 'dpad_up',
	DOWN = 'dpad_down',
	LEFT = 'dpad_left',
	RIGHT = 'dpad_right',
}

/** One physical control a frame can hold: a button, or one d-pad direction. */
export type Control = Button | DpadDirection;

type ControlMap = Partial<Record<Control, Action>>;

const DPAD_WALK: ControlMap = {
	[DpadDirection.UP]: Action.UP,
	[DpadDirection.DOWN]: Action.DOWN,
	[DpadDirection.LEFT]: Action.LEFT,
	[DpadDirection.RIGHT]: Action.RIGHT,
};

const SHOULDERS: ControlMap = {
	[Button.L]: Action.SLOT_LEFT,
	[Button.ZL]: Action.SLOT_LEFT,
	[Button.R]: Action.SLOT_RIGHT,
	[Button.ZR]: Action.SLOT_RIGHT,
};

/**
 * B is a roll here rather than BACK — there is nothing to back out of while playing. It doubles as
 * the auto-equip key: a roll requires movement, so a stationary player next to an interactable can
 * only mean equip, and the two uses can never both apply on the same frame.
 */
const GAMEPLAY_MAP: ControlMap = {
	...DPAD_WALK,
	...SHOULDERS,
	[Button.ZL]: Action.LOCK_ON,
	[Button.A]: Action.ATTACK,
	[Button.X]: Action.CONSUME,
	[Button.Y]: Action.INVENTORY_OPEN,
	[Button.B]: Action.MISC,
	[Button.MINUS]: Action.MAP_OPEN,
	[Button.PLUS]: Action.PAUSE,
};

const INVENTORY_MAP: ControlMap = {
	...DPAD_WALK,
	...SHOULDERS,
	[Button.A]: Action.ATTACK,
	[Button.X]: Action.CONSUME,
	[Button.Y]: Action.INVENTORY_OPEN,
	[Button.B]: Action.BACK,
	[Button.PLUS]: Action.PAUSE,
};

/** The pause menu's button list is driven from here (see `MenuNavigation.handleInput`). */
const PAUSE_MAP: ControlMap = {
	...DPAD_WALK,
	...SHOULDERS,
	[Button.A]: Action.ATTACK,
	[Button.B]: Action.BACK,
	[Button.PLUS]: Action.PAUSE,
};

const DIALOG_MAP: ControlMap = {
	[Button.A]: Action.ATTACK,
	[Button.B]: Action.BACK,
};

/** In the map PLUS zooms in, so pause is unreachable until it closes. */
const MAP_MAP: ControlMap = {
	...DPAD_WALK,
	[Button.MINUS]: Action.ZOOM_OUT,
	[Button.PLUS]: Action.ZOOM_IN,
	[Button.B]: Action.BACK,
};

/** Mounted: no walking, no inventory, map or slot scrolling — aim, fire, dismount, pause. */
const MOUNTED_MAP: ControlMap = {
	[DpadDirection.UP]: Action.AIM_UP,
	[DpadDirection.DOWN]: Action.AIM_DOWN,
	[DpadDirection.LEFT]: Action.AIM_LEFT,
	[DpadDirection.RIGHT]: Action.AIM_RIGHT,
	[Button.A]: Action.ATTACK,
	[Button.X]: Action.CONSUME,
	[Button.PLUS]: Action.PAUSE,
};

/** Exported for the contract tests, which pin each mode's bindings. */
export const CONTROL_MAPS_BY_MODE: Readonly<
	Record<InputMode, Readonly<ControlMap>>
> = {
	[InputMode.GAMEPLAY]: GAMEPLAY_MAP,
	[InputMode.INVENTORY]: INVENTORY_MAP,
	[InputMode.PAUSE]: PAUSE_MAP,
	[InputMode.DIALOG]: DIALOG_MAP,
	[InputMode.MAP]: MAP_MAP,
	[InputMode.MOUNTED]: MOUNTED_MAP,
};

/**
 * The keyboard's whole binding: key code → control. Where several keys share a control, the first
 * listed is the one a hint names and the one a synthetic key event uses (see `keyCodeForControl`).
 */
export const KEYBOARD_TO_CONTROL: Readonly<Record<string, Control>> = {
	ArrowUp: DpadDirection.UP,
	ArrowDown: DpadDirection.DOWN,
	ArrowLeft: DpadDirection.LEFT,
	ArrowRight: DpadDirection.RIGHT,
	KeyD: Button.A,
	Enter: Button.A,
	NumpadEnter: Button.A,
	KeyX: Button.B,
	Escape: Button.B,
	KeyW: Button.X,
	KeyA: Button.Y,
	KeyQ: Button.L,
	KeyE: Button.R,
	ShiftTab: Button.L,
	Tab: Button.R,
	// Escape pressed in live play, where B is a roll: it pauses instead (see `KeyboardFrameSource`).
	EscapePause: Button.PLUS,
	KeyZ: Button.ZL,
	KeyP: Button.PLUS,
	Equal: Button.PLUS,
	NumpadAdd: Button.PLUS,
	KeyM: Button.MINUS,
	Minus: Button.MINUS,
	NumpadSubtract: Button.MINUS,
};

/**
 * The key code to look up in a key map. Shift+Tab is its own code, `ShiftTab`, so it can step the
 * other way from Tab; every other key is its `code`.
 */
export function boundKeyCode(e: KeyboardEvent): string {
	return e.code === 'Tab' && e.shiftKey ? 'ShiftTab' : e.code;
}

/** The first key code bound to a control, or null when the keyboard has none (ZR). */
export function keyCodeForControl(control: Control): string | null {
	for (const [code, bound] of Object.entries(KEYBOARD_TO_CONTROL)) {
		if (bound === control) return code;
	}
	return null;
}

const DIRECTION_AXES: Record<DpadDirection, { x: number; y: number }> = {
	[DpadDirection.UP]: { x: 0, y: -1 },
	[DpadDirection.DOWN]: { x: 0, y: 1 },
	[DpadDirection.LEFT]: { x: -1, y: 0 },
	[DpadDirection.RIGHT]: { x: 1, y: 0 },
};

/**
 * The frame a set of held controls makes. Opposite directions cancel (left + right is no
 * horizontal), exactly as two held arrows always have.
 */
export function frameFromControls(
	controls: Iterable<Control>,
): ControllerFrame {
	const held = new Set(controls);
	let x = 0;
	let y = 0;
	for (const [direction, axes] of Object.entries(DIRECTION_AXES) as [
		DpadDirection,
		{ x: number; y: number },
	][]) {
		if (!held.has(direction)) continue;
		x += axes.x;
		y += axes.y;
	}
	return {
		dpad: dpadFromAxes(x, y),
		pressed: Object.values(Button).filter((b) => held.has(b)),
	};
}

/** The controls a frame holds: its buttons, plus one direction per non-zero d-pad axis. */
export function controlsOfFrame(frame: ControllerFrame): Set<Control> {
	const controls = new Set<Control>(frame.pressed);
	const { x, y } = DPAD_AXES[frame.dpad] ?? DPAD_AXES[Dpad.NONE];
	if (x < 0) controls.add(DpadDirection.LEFT);
	if (x > 0) controls.add(DpadDirection.RIGHT);
	if (y < 0) controls.add(DpadDirection.UP);
	if (y > 0) controls.add(DpadDirection.DOWN);
	return controls;
}

/** The frame a set of held key codes makes. Unbound codes are ignored. */
export function keyboardFrame(codes: Iterable<string>): ControllerFrame {
	const controls: Control[] = [];
	for (const code of codes) {
		const control = KEYBOARD_TO_CONTROL[code];
		if (control) controls.push(control);
	}
	return frameFromControls(controls);
}

const ARROW_KEYS: Record<string, Action> = {
	ArrowUp: Action.UP,
	ArrowDown: Action.DOWN,
	ArrowLeft: Action.LEFT,
	ArrowRight: Action.RIGHT,
};

/**
 * Bindings for the DOM-based pre-game screens (`ui/MenuNavigation`), which listen for `keydown`
 * on `window` directly — they run before `bootGame` creates an `Input`, and while no game loop
 * builds frames. In-game menus (pause, death, the inventory's confirm prompt) read `Input` instead;
 * see `isFrameInputLive`.
 *
 * It lives here, not in the UI layer, so this file stays the only place a raw key code
 * appears and rebinding remains a one-line edit.
 *
 * Both the slot-scroll keys and the arrow keys step the cursor. Arrows are deliberately
 * mapped to the same prev/next step rather than to spatial up/down/left/right movement:
 * menu entries are a flat list, so any arrow direction resolving to ±1 lets a player use
 * the D-pad or stick without having to know the list's layout.
 */
export const MENU_KEY_MAP: Record<string, Action> = {
	KeyQ: Action.SLOT_LEFT,
	KeyE: Action.SLOT_RIGHT,
	ArrowUp: Action.SLOT_LEFT,
	ArrowLeft: Action.SLOT_LEFT,
	ArrowDown: Action.SLOT_RIGHT,
	ArrowRight: Action.SLOT_RIGHT,
	KeyD: Action.ATTACK,
	Enter: Action.ATTACK,
	NumpadEnter: Action.ATTACK,
	ShiftTab: Action.SLOT_LEFT,
	Tab: Action.SLOT_RIGHT,
	KeyX: Action.BACK,
	Escape: Action.BACK,
};

/**
 * Menu bindings minus the arrow keys, for screens that need arrows for their own purpose
 * (e.g. `GuideScreenUI` scrolls a long content pane with them).
 */
export const MENU_KEY_MAP_NO_ARROWS: Record<string, Action> = {
	KeyQ: Action.SLOT_LEFT,
	KeyE: Action.SLOT_RIGHT,
	KeyD: Action.ATTACK,
	Enter: Action.ATTACK,
	NumpadEnter: Action.ATTACK,
	ShiftTab: Action.SLOT_LEFT,
	Tab: Action.SLOT_RIGHT,
	KeyX: Action.BACK,
	Escape: Action.BACK,
};

/** Resolves a raw key code to a vertical scroll direction, or null if it isn't one. */
export function getScrollDirectionForKey(
	code: string,
): Action.UP | Action.DOWN | null {
	if (ARROW_KEYS[code] === Action.UP) return Action.UP;
	if (ARROW_KEYS[code] === Action.DOWN) return Action.DOWN;
	return null;
}

/**
 * Whether input currently flows through frames (a game loop is running a non-pre-game screen) or
 * through `window` key events (title, load, guide, credits, settings — which an episode never
 * reaches). Set by the game loop every iteration.
 *
 * **A press belongs to the path that was live when it went down.** Both frame sources drop
 * whatever is held when this flips, so a press that clicked a DOM menu button can't also land as a
 * frame press on the screen it opened, and the reverse.
 */
let frameInputLive = false;
const liveListeners = new Set<(live: boolean) => void>();

export function setFrameInputLive(live: boolean) {
	if (frameInputLive === live) return;
	frameInputLive = live;
	for (const listener of liveListeners) listener(live);
}

export function isFrameInputLive(): boolean {
	return frameInputLive;
}

/** Subscribes to `setFrameInputLive` changes. Returns an unsubscribe function. */
export function onFrameInputLiveChange(
	listener: (live: boolean) => void,
): () => void {
	liveListeners.add(listener);
	return () => liveListeners.delete(listener);
}

/**
 * Which physical device the player last used. Drives the letters shown in on-screen
 * hints, so a controller player reads `(X) to pick up` rather than the keyboard's `(W)`.
 */
export enum InputSource {
	KEYBOARD = 'keyboard',
	GAMEPAD = 'gamepad',
}

/** Controller label per button, for the Nintendo layout `GamepadInput` maps. */
const BUTTON_LABELS: Record<Button, string> = {
	[Button.A]: 'A',
	[Button.B]: 'B',
	[Button.X]: 'X',
	[Button.Y]: 'Y',
	[Button.L]: 'L',
	[Button.R]: 'R',
	[Button.ZL]: 'ZL',
	[Button.ZR]: 'ZR',
	[Button.PLUS]: '+',
	[Button.MINUS]: '-',
};

/**
 * Keys a keyboard hint names instead of the button's first key: the map's zoom reads `+`/`-`
 * rather than the `P`/`M` that pause and open the map with the same buttons.
 */
const KEYBOARD_HINT_KEYS: Partial<Record<Action, string>> = {
	[Action.ZOOM_IN]: 'Equal',
	[Action.ZOOM_OUT]: 'Minus',
};

/** Modes searched for an action's button, in order. Every action binds to one button across them. */
const HINT_MODE_ORDER: readonly InputMode[] = [
	InputMode.GAMEPLAY,
	InputMode.INVENTORY,
	InputMode.MAP,
	InputMode.DIALOG,
	InputMode.MOUNTED,
	InputMode.PAUSE,
];

/** The first button (never a d-pad direction) bound to an action, or null. */
function buttonForAction(action: Action): Button | null {
	for (const mode of HINT_MODE_ORDER) {
		const map = CONTROL_MAPS_BY_MODE[mode];
		for (const button of Object.values(Button)) {
			if (map[button] === action) return button;
		}
	}
	return null;
}

/**
 * Last-input-wins, rather than sticky-once-connected: a connected-but-idle controller
 * must not relabel hints for someone typing, and many players use both.
 *
 * Module-level state, not a field on `Input`, because hint consumers are spread across
 * screens that render before `bootGame` constructs an `Input` — the same reason
 * `MENU_KEY_MAP` lives here.
 */
let activeInputSource = InputSource.KEYBOARD;
const sourceListeners = new Set<(source: InputSource) => void>();

/** Called by whichever layer observed real input. Notifies listeners only on a change. */
export function setActiveInputSource(source: InputSource) {
	if (activeInputSource === source) return;
	activeInputSource = source;
	for (const listener of sourceListeners) listener(source);
}

/**
 * Subscribes to source changes so hints rendered once on `show()` can re-render. Returns
 * an unsubscribe function.
 */
export function onInputSourceChange(
	listener: (source: InputSource) => void,
): () => void {
	sourceListeners.add(listener);
	return () => sourceListeners.delete(listener);
}

/**
 * Property stamped on the synthetic `KeyboardEvent`s `GamepadInput` dispatches while a pre-game
 * screen is up (in game, the gamepad builds frames instead).
 *
 * Needed because those events are indistinguishable from real key presses by design — that is
 * what makes the DOM menus controller-aware for free. Without this marker, a controller press
 * would be read as keyboard input and immediately flip hints back to keyboard letters, and
 * `KeyboardFrameSource` would count it as a key.
 */
export const SYNTHETIC_GAMEPAD_FLAG = '__zdayGamepad';

/** True if this event came from `GamepadInput` rather than a physical key. */
export function isGamepadEvent(e: KeyboardEvent): boolean {
	return (
		(e as unknown as Record<string, unknown>)[SYNTHETIC_GAMEPAD_FLAG] === true
	);
}

/**
 * Starts tracking the active input source. Call once at page load.
 *
 * Installed as its own `window` listener because menus are driven before `bootGame`
 * constructs an `Input` — a controller press on the title screen must still relabel that
 * screen's hints. Capture phase, so it runs even where a handler calls `stopPropagation`.
 * In game, `GamepadInput` reports controller presses itself, since it no longer emits events.
 */
export function installInputSourceTracking() {
	window.addEventListener(
		'keydown',
		(e) => {
			setActiveInputSource(
				isGamepadEvent(e) ? InputSource.GAMEPAD : InputSource.KEYBOARD,
			);
		},
		true,
	);
}

/**
 * Resolves the display label for an action's key (e.g. ATTACK → "D"), so on-screen
 * control hints stay correct if a binding above changes.
 *
 * Returns the controller label instead when a controller was used last, so every existing
 * caller adapts without changing — this is why hints resolve through here rather than
 * hardcoding letters. Both come from the one button an action is bound to.
 */
export function getKeyForAction(action: Action): string {
	if (activeInputSource === InputSource.GAMEPAD) {
		const button = buttonForAction(action);
		if (button) return BUTTON_LABELS[button];
	}
	const code = getKeyCodeForAction(action);
	if (!code) return '?';
	return KEY_CODE_LABELS[code] ?? code.replace('Key', '');
}

/** Codes whose name isn't the character on the key. Letter codes just drop their `Key` prefix. */
const KEY_CODE_LABELS: Record<string, string> = {
	Minus: '-',
	Equal: '+',
};

/**
 * Resolves the raw key code bound to an action (e.g. ATTACK → "KeyD"), for the few
 * callers that must emit or match a real code.
 *
 * Prefer `getKeyForAction` for anything the player reads, and the `Action` enum for
 * anything the game reacts to. Returns null when the action has no bound key.
 */
export function getKeyCodeForAction(action: Action): string | null {
	const preferred = KEYBOARD_HINT_KEYS[action];
	if (preferred) return preferred;
	const button = buttonForAction(action);
	return button ? keyCodeForControl(button) : null;
}

/**
 * The keyboard as a frame producer: tracks which bound keys are down and hands `Input` a frame per
 * loop iteration.
 *
 * A key that goes down and up between two samples still shows in the next one, so a quick tap is
 * never lost between frames. Keys pressed while frames aren't live (a pre-game screen — see
 * `isFrameInputLive`) are ignored until released.
 */
export class KeyboardFrameSource {
	private held = new Set<string>();
	private tapped = new Set<string>();
	private suppressed = new Set<string>();

	/**
	 * Says whether a press now would land in live play (on foot or mounted). Escape is
	 * B (back) everywhere else, but in live play B is a roll, so there it is pressed as PLUS (pause).
	 * That is decided when the key goes down and kept until it is released: a held Escape that
	 * paused the game must not turn into a back press the moment the pause menu is up.
	 *
	 * Set once the game's `Input` exists; until then (pre-game screens) nothing is live play.
	 */
	isLivePlay: () => boolean = () => false;

	constructor() {
		window.addEventListener('keydown', (e) => this.keyDown(e));
		window.addEventListener('keyup', (e) => this.keyUp(e));
		onFrameInputLiveChange(() => {
			for (const code of this.held) this.suppressed.add(code);
			this.tapped.clear();
		});
	}

	/** This loop iteration's frame. */
	sample(): ControllerFrame {
		const codes = new Set([...this.held, ...this.tapped]);
		for (const code of this.suppressed) codes.delete(code);
		this.tapped.clear();
		return keyboardFrame(codes);
	}

	private keyDown(e: KeyboardEvent) {
		let code = boundKeyCode(e);
		if (isGamepadEvent(e) || !KEYBOARD_TO_CONTROL[code]) return;
		const wasHeld = this.held.has(code);
		if (!frameInputLive) {
			this.held.add(code);
			this.suppressed.add(code);
			return;
		}
		if (code === 'Escape') {
			if (this.held.has('EscapePause')) code = 'EscapePause';
			else if (!wasHeld && this.isLivePlay()) code = 'EscapePause';
		}
		this.held.add(code);
		e.preventDefault();
		this.tapped.add(code);
	}

	private keyUp(e: KeyboardEvent) {
		if (isGamepadEvent(e)) return;
		// Shift+Tab and live-play Escape are tracked as `ShiftTab` / `EscapePause`; releasing the key ends either.
		const codes =
			e.code === 'Tab'
				? ['Tab', 'ShiftTab']
				: e.code === 'Escape'
					? ['Escape', 'EscapePause']
					: [e.code];
		for (const code of codes) {
			this.held.delete(code);
			this.suppressed.delete(code);
		}
	}
}

export class Input {
	private activeActions = new Set<Action>();
	private justPressedActions = new Set<Action>();
	/** Controls in the last frame, after suppression. */
	private heldControls = new Set<Control>();
	/** Controls held when the mode last changed; ignored until released, then usable again. */
	private suppressedControls = new Set<Control>();
	private mode: InputMode = InputMode.GAMEPLAY;
	/** Which mode "back to gameplay" means right now — GAMEPLAY, or MOUNTED while on a gun. */
	private gameplayMode: InputMode.GAMEPLAY | InputMode.MOUNTED =
		InputMode.GAMEPLAY;
	/**
	 * Monotonic count of control presses. Callers that want to know "has the player
	 * done anything lately?" snapshot this and compare — a counter avoids needing a
	 * clock here, and can't drift the way a stored timestamp would across pauses.
	 */
	private activityCounter = 0;
	private analogMove = { x: 0, y: 0 };

	/**
	 * Applies this loop iteration's frame. Call once, before anything reads input.
	 *
	 * An action is just pressed when a newly held control maps to it and it wasn't already held
	 * through another control (L then ZL is one SLOT_LEFT press).
	 */
	setFrame(frame: ControllerFrame) {
		const raw = controlsOfFrame(frame);
		for (const control of this.suppressedControls) {
			if (!raw.has(control)) this.suppressedControls.delete(control);
		}
		const now = new Set<Control>();
		for (const control of raw)
			if (!this.suppressedControls.has(control)) now.add(control);

		const map = CONTROL_MAPS_BY_MODE[this.mode];
		const wasActive = this.activeActions;
		this.activeActions = new Set();
		this.justPressedActions = new Set();
		for (const control of now) {
			const action = map[control];
			if (action) this.activeActions.add(action);
		}
		for (const control of now) {
			if (this.heldControls.has(control)) continue;
			const action = map[control];
			if (!action) continue;
			this.activityCounter++;
			if (!wasActive.has(action)) this.justPressedActions.add(action);
			if (debugRuntime.overlayEnabled) {
				console.log(
					`[DEBUG] press: ${control} → action:${action}  (mode:${this.mode})`,
				);
			}
		}
		this.heldControls = now;
	}

	/**
	 * Switches the active control map, dropping any held/pending input from the old mode. A control
	 * still held across the switch stays inert until it is released, so the press that opened a menu
	 * can't also act inside it.
	 *
	 * `GAMEPLAY` means "back to live play", so it lands in whichever gameplay mode is current —
	 * MOUNTED while the player is on a gun. That is what lets every menu, pause and dialog that
	 * closes with `setMode(GAMEPLAY)` return a mounted player to the gun without knowing guns exist.
	 */
	setMode(mode: InputMode) {
		this.mode = mode === InputMode.GAMEPLAY ? this.gameplayMode : mode;
		this.suppressHeld();
	}

	/** Drops held/pending input; every control held now stays inert until it is released. */
	suppressHeld() {
		this.activeActions.clear();
		this.justPressedActions.clear();
		for (const control of this.heldControls)
			this.suppressedControls.add(control);
		this.heldControls.clear();
	}

	/**
	 * Sets what live gameplay is — mounting a gun switches it to MOUNTED, dismounting back. Takes
	 * effect at once if live play is what's on now; otherwise when the open menu closes.
	 */
	setGameplayMode(mode: InputMode.GAMEPLAY | InputMode.MOUNTED) {
		this.gameplayMode = mode;
		if (this.isGameplayMode()) this.setMode(mode);
	}

	/** True in either live-gameplay mode (on foot, or mounted). */
	isGameplayMode(): boolean {
		return this.mode === InputMode.GAMEPLAY || this.mode === InputMode.MOUNTED;
	}

	getMode(): InputMode {
		return this.mode;
	}

	/** True while the control is held — use for continuous actions like movement. */
	isActive(action: Action): boolean {
		return this.activeActions.has(action);
	}

	/** True only on the frame the control went down — use for one-shot actions like menus. */
	justPressed(action: Action): boolean {
		return this.justPressedActions.has(action);
	}

	/**
	 * Snapshot of the press count. Compare successive reads to detect that the player
	 * pressed something since the last check — see also `isAnyActionHeld`, since holding
	 * a control is one press and would otherwise read as going idle.
	 */
	getActivityCounter(): number {
		return this.activityCounter;
	}

	/** True while any mapped control is held down. */
	isAnyActionHeld(): boolean {
		return this.activeActions.size > 0;
	}

	/**
	 * Swallows this frame's presses. Called at the end of every game-loop iteration, and by a
	 * surface that has consumed a press and must stop it acting twice.
	 */
	clearJustPressed() {
		this.justPressedActions.clear();
	}

	/** Held aim directions (mounted only) as an unnormalized vector, like `getMovementVector`. */
	getAimVector(): { x: number; y: number } {
		let x = 0;
		let y = 0;
		if (this.isActive(Action.AIM_LEFT)) x -= 1;
		if (this.isActive(Action.AIM_RIGHT)) x += 1;
		if (this.isActive(Action.AIM_UP)) y -= 1;
		if (this.isActive(Action.AIM_DOWN)) y += 1;
		return { x, y };
	}

	/**
	 * The touch stick, unquantized (x right, y down, length 0-1; zero when idle). Set once per loop
	 * iteration with the frame. Only steers where the frame's d-pad already does: the stick also
	 * feeds that d-pad, so menus and mounted aiming never read it.
	 */
	setAnalogMove(vector: { x: number; y: number }) {
		this.analogMove = vector;
	}

	/**
	 * Held directions as an unnormalized vector; diagonals have both axes set. A touch stick that is
	 * held gives its own fluid vector instead of the eight-way one.
	 */
	getMovementVector(): { x: number; y: number } {
		let x = 0;
		let y = 0;
		if (this.isActive(Action.LEFT)) x -= 1;
		if (this.isActive(Action.RIGHT)) x += 1;
		if (this.isActive(Action.UP)) y -= 1;
		if (this.isActive(Action.DOWN)) y += 1;
		if (
			(x !== 0 || y !== 0) &&
			(this.analogMove.x !== 0 || this.analogMove.y !== 0)
		)
			return this.analogMove;
		return { x, y };
	}
}
