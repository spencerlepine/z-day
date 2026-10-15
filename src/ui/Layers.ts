/**
 * UILayer — the one stacking order for every screen-space element.
 *
 * Every DOM overlay in the game (HUD, menus, screens, fades, debug) lives in the same
 * stacking context under `#game-container`, so its `z-index` is only meaningful relative to
 * the others. Hand-picked numbers scattered across a dozen files is how a full-screen fade
 * ends up *underneath* the HUD it is supposed to cover — so **take every screen-space
 * `z-index` from this enum and add a member rather than inventing a number.**
 *
 * The order encodes three rules:
 *
 * 1. **HUD is the floor.** It is part of the world view, so anything deliberately shown
 *    *over* the world outranks it.
 * 2. **A scene fade covers all of it.** `SCENE_FADE` sits above every menu and screen
 *    because a fade to black exists precisely to hide the whole frame — the boot overlay and
 *    the map-transition fade share it. This is the rule that is easy to get wrong: the fade
 *    is drawn last, not first.
 * 3. **Debug is outside the game's UI entirely.** It belongs to the developer, not to the
 *    fiction, and stays on top of even a fade.
 */
export enum UILayer {
	/** Slot bar, stat cards — the persistent gameplay readout. */
	HUD = 100,
	/** Transient floaters anchored to the player (heal/damage numbers). */
	HUD_POPUP = 150,
	/** Inventory and other overlays opened over live gameplay. */
	MENU = 200,
	/**
	 * A HUD card lifted over a MENU overlay's backdrop because that menu shows it — the stat card
	 * with its values, over the inventory. Below MENU_TOOLTIP, so an item tooltip still covers it.
	 */
	MENU_HUD = 225,
	/**
	 * A tooltip or key popup anchored to something inside a MENU overlay. Above the menu
	 * because it is deliberately allowed to overflow that menu's frame — see AnchoredTooltip.
	 */
	MENU_TOOLTIP = 250,
	/** Pause menu — over the inventory, since pausing from it must be visible. */
	PAUSE = 300,
	/** Death and dialog: blocking, story-level overlays. */
	MODAL = 400,
	/** Base screens (title, settings, credits, guide, load game). */
	SCREEN = 500,
	/** A confirm prompt raised by a base screen or a menu overlay (e.g. "delete this save?"). */
	SCREEN_POPUP = 600,
	/** Global key hints, which advertise controls over whichever screen is up. */
	KEY_HINT = 700,
	/** Full-screen fades to black: the boot overlay and map transitions. See rule 2. */
	SCENE_FADE = 800,
	/** The location card riding on top of a transition fade. */
	SCENE_FADE_LABEL = 801,
	/** On-screen touch controls: the device's input, not the fiction's, so usable over every menu and fade. */
	TOUCH_CONTROLS = 900,
	/** Debug overlays. Always last, so they can never be hidden by what they inspect. */
	DEBUG = 9999,
}
