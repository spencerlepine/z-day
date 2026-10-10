/**
 * Global tuning constants shared across every domain (rendering, world, camera).
 *
 * Domain-specific tuning lives next to the system that owns it — player stats in
 * `entities/PlayerConfig.ts`, enemy stats and spawn rates in `entities/EnemyTypes.ts`,
 * item stats in `entities/ItemRegistry.ts`, world object durability in
 * `entities/InteractableRegistry.ts`.
 */

export const GAME_VERSION = 'v0.6.1';

/** Pixel size of one world tile. All world distances are expressed as multiples of this. */
export const TILE_SIZE = 16;

/**
 * Longest wall-clock gap one animation frame may feed the fixed-step accumulator, in seconds
 * (20 fps, so at most 3 ticks of `SIM_DT`).
 *
 * `requestAnimationFrame` hands back whatever wall-clock gap actually elapsed, and that gap
 * is unbounded: a 100 ms hitch, a tab left in the background for a minute, a laptop lid
 * closed overnight. Every system integrates `dt`, so an unclamped gap moves a rolling player
 * 16 px in one step (through a 6 px building base), fires every cooldown at once and lets a
 * horde cross the room before the next collision test. Clamping here loses simulated time on
 * a long stall — deliberately: the world freezes for the gap instead of fast-forwarding
 * through it, which is what a player returning to the tab expects.
 *
 * Cross-domain because the clamp belongs to the loop itself, and `CollisionWorld.resolve`
 * sizes its sub-steps for the worst case this permits — the two have to agree.
 */
export const MAX_FRAME_DT = 1 / 20;
/**
 * The simulation step, in seconds. Game logic only ever advances in whole ticks of this, in
 * `runTick` (`index.ts`), however fast the display refreshes or a recorder captures — so every
 * per-second rate is the same in game time everywhere. See `FixedStep.ts`.
 */
export const SIM_DT = 1 / 60;
/**
 * The world zoom is no longer a constant — it's derived from the canvas size so the
 * visible tile count stays playable on both phones and large monitors. Read
 * `viewport.scale` from `systems/ViewportSystem.ts`, which also holds the tuning band.
 */
/**
 * Build-time switch for the dev testing world: boots straight into the flat `debug_001` map on a
 * wiped `play-testing` save slot with max health, a full inventory, every mounted weapon and one of
 * every mob (see `RunMode.ts`). Independent of in-game debug mode (`isDebugMode`).
 */
export const TOGGLE_DEV_TESTING_WORLD = false;

/**
 * Whether in-game debug mode is on *this page load*: `[DEBUG]` console logging, hitbox/radius
 * overlays, the FPS counter, the sound overlay and the map's pin teleport. Set by the Settings
 * toggle (`gameStore.debugMode`), which lives in IndexedDB and so only finishes loading after this
 * module: `index.ts` raises `enabled` once both stores have hydrated, before anything reads it.
 */
const debugMode = { enabled: false };
export const isDebugMode = (): boolean => debugMode.enabled;

/**
 * Mirrors the toggle outside the save: the dev testing world wipes its slot on every launch, which
 * would otherwise wipe the toggle with it, and the title screen reads a different slot again.
 */
const DEBUG_MODE_STORAGE_KEY = 'zday-debug-mode';
export const readDebugModeSetting = (): boolean =>
	typeof localStorage !== 'undefined' &&
	localStorage.getItem(DEBUG_MODE_STORAGE_KEY) === '1';

/** Turns debug mode on or off now, and remembers it for the next page load. */
export function setDebugMode(enabled: boolean): void {
	debugMode.enabled = enabled;
	if (typeof localStorage !== 'undefined')
		localStorage.setItem(DEBUG_MODE_STORAGE_KEY, enabled ? '1' : '0');
	debugRuntime.setOverlay(enabled);
}

/**
 * Radius (in tiles) around the player within which world objects — interactables and
 * ground loot — are drawn. Deliberately measured from the player in tile space, not
 * from the camera frustum: a frustum test scales with canvas size and zoom, so on a
 * large window the viewport can exceed a whole 40x30 room and cull nothing at all.
 */
export const OBJECT_CULL_RADIUS_TILES = 16;

/**
 * Stage zIndex of the depth-sorted entity layer, which holds the player's sprite and every
 * walk-behind tile (see `TilesetSystem.getDepthBaseline`).
 *
 * Shared because anything drawn on the stage has to declare whether it belongs above or
 * below the player, and a bare number at each site could not be checked against this one.
 * Inside the layer, zIndex means a world Y coordinate, so these two scales must not be
 * confused: this value orders the layer among its stage siblings, nothing more.
 */
export const ENTITY_LAYER_Z = 100;

/**
 * Stage zIndex of the world-tooltip layer (proximity prompts, warnings, floating loot
 * labels). Must sit above the entity layer — and every other world visual — so prompts are
 * never hidden behind walls or sprites; hence it is well above `ENTITY_LAYER_Z`.
 */
export const TOOLTIP_LAYER_Z = 600;

/**
 * World-space layer for a mounted gun's aiming cursor and heat bar — above every other layer
 * (tooltips, lighting), since the cursor is how the player aims and must never be hidden or dimmed.
 */
export const AIM_LAYER_Z = 99999;

/**
 * Stage zIndex of the screen-space lighting layer (day tint, vignette, rain); the world-space
 * light map sits one below it. Above every world visual so the grade reaches the player and the
 * enemies, but deliberately *below* `TOOLTIP_LAYER_Z`: a proximity prompt is HUD text, and a
 * night tint over it would cost legibility for no mood.
 */
export const LIGHTING_LAYER_Z = 500;

/**
 * Runtime-mutable debug overlay toggle. Off until the Settings debug toggle is read at load.
 *
 * `setOverlay` is the single entry point — call it and nothing else. It does two things:
 * flips `visible` on every registered Graphics, then notifies `onChange` subscribers.
 *
 * The subscriber hook exists because flipping `visible` is not enough for overlays whose
 * geometry is drawn lazily (tile colliders, interactable colliders): those are only
 * populated on a chunk load or cache rebuild, so toggling the overlay on mid-session
 * would reveal an empty or stale Graphics. Any system that draws its debug geometry
 * outside the per-frame update must subscribe and redraw.
 */
export const debugRuntime = {
	overlayEnabled: false,
	_graphics: new Set<{ visible: boolean }>(),
	_listeners: new Set<(enabled: boolean) => void>(),

	register(g: { visible: boolean }) {
		g.visible = this.overlayEnabled;
		this._graphics.add(g);
	},
	deregister(g: { visible: boolean }) {
		this._graphics.delete(g);
	},
	/** Subscribes a redraw callback, invoked after every toggle. Returns an unsubscribe fn. */
	onChange(fn: (enabled: boolean) => void): () => void {
		this._listeners.add(fn);
		return () => this._listeners.delete(fn);
	},
	setOverlay(enabled: boolean) {
		this.overlayEnabled = enabled;
		for (const g of this._graphics) g.visible = enabled;
		// After the visibility pass, so a subscriber's redraw wins over the blanket flip.
		for (const fn of this._listeners) fn(enabled);
	},
	log(...args: unknown[]) {
		if (this.overlayEnabled) console.log(...args);
	},
};

/**
 * Default for the day/night lighting and weather pass (`systems/render/LightingSystem.ts`).
 * Read only through `lightingRuntime.enabled` below.
 */
export const LIGHTING_ENABLED = true;

/**
 * Runtime-mutable lighting toggle. Seeded from LIGHTING_ENABLED.
 *
 * `setEnabled` is the single entry point — call it and nothing else. `LightingSystem`
 * deliberately has no `setEnabled` of its own: it subscribes here, builds its display objects
 * lazily on the way on and destroys them on the way off. Off means nothing constructed — no
 * container, sprite or texture on the stage — not quads at alpha 0, so a game with lighting off
 * renders exactly as it did before the feature existed.
 */
export const lightingRuntime = {
	enabled: LIGHTING_ENABLED,
	_listeners: new Set<(enabled: boolean) => void>(),

	/** Subscribes to every toggle. Returns an unsubscribe fn. */
	onChange(fn: (enabled: boolean) => void): () => void {
		this._listeners.add(fn);
		return () => this._listeners.delete(fn);
	},
	setEnabled(enabled: boolean) {
		if (enabled === this.enabled) return;
		this.enabled = enabled;
		for (const fn of this._listeners) fn(enabled);
	},
};

// Smooth camera follow — when true, the camera eases toward the player instead of
// snapping 1:1, giving a short "catch-up" buffer where the player can start moving
// before the view slides after them. Set false to restore the rigid follow.
export const SMOOTH_CAMERA = true;
// Catch-up rate (exponential decay, units: 1/second). Higher = snappier / less lag.
export const CAMERA_FOLLOW_SPEED = 8;
// Hard cap (world units) on how far the camera may trail the player, so no matter
// the framerate the player can never run out of view.
export const CAMERA_MAX_LAG = 4;

// Screen shake toggle — when false, Camera.shake() is a no-op.
export let screenShakeEnabled = true;
export function setScreenShakeEnabled(enabled: boolean) {
	screenShakeEnabled = enabled;
}

// Camera shake defaults (used by explosions and any future trigger).
// Intensity is the max displacement in world units; duration is in seconds.
export const CAMERA_SHAKE_INTENSITY = 3;
export const CAMERA_SHAKE_DURATION = 0.3;
// Range beyond which a positional shake is fully suppressed. Mirrors the audio
// falloff in SOUND_CONFIG.maxHearingDistance so a blast you can't hear can't rock
// the screen either — intensity scales linearly to zero at this distance.
export const CAMERA_SHAKE_MAX_DISTANCE = 10 * TILE_SIZE;

/**
 * Looping-music playback tuning, shared by the in-game MusicSystem and the
 * menu background tracks in ScreenManager so every crossfade feels the same.
 */
export const MUSIC_VOLUME = 0.3;
export const MUSIC_FADE_MS = 1500;

/** Seconds a health bar stays visible after the entity last took or gained health. */
export const HEALTH_BAR_VISIBLE_DURATION = 0.5;

/**
 * Red "!" alert icon that pops above an enemy the moment it first spots the player.
 * The cooldown keeps players from farming the pop by stepping in and out of the
 * awareness radius.
 */
export const ALERT_ICON_COLORS = {
	fill: 0xdd2222,
	border: 0x551111,
};
export const ALERT_ICON_VISIBLE_DURATION = 0.8;
export const ALERT_ICON_COOLDOWN = 8;
