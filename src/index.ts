import { Container, Graphics } from 'pixi.js';
import { RenderSystem } from './systems/render/RenderSystem';
import { TilesetSystem } from './systems/world/TilesetSystem';
import {
	MapLayerName,
	MapSystem,
	type MapChunk,
} from './systems/world/MapSystem';
import { TileCullingSystem } from './systems/world/TileCullingSystem';
import { resetColliderCounter } from './systems/world/ObjectCulling';
import { AnimationSystem } from './systems/render/AnimationSystem';
import { LightingSystem } from './systems/render/LightingSystem';
import { VoidDarkness } from './systems/render/VoidDarkness';
import { WeatherSystem } from './systems/world/WeatherSystem';
import type { LightMapSource } from './entities/world/LightMap';
import { TileClass } from './entities/world/LightingConfig';
import {
	arrivalTile,
	overlapsZone,
	type TransitionZone,
} from './entities/world/MapTransition';
import { weatherRuntime } from './entities/world/Weather';
import { PlayerSystem } from './systems/actors/PlayerSystem';
import {
	hydratePlayerBuffs,
	refreshPlayerAmbient,
	resetPlayerBuffs,
} from './systems/actors/PlayerBuffs';
import { ambientEffectsAt } from './content/ambientEffects';
import { weatherAllowedIn } from './content/biomes';
import { resetCamouflage } from './systems/actors/PlayerCamouflage';
import { EnemySystem } from './systems/actors/EnemySystem';
import { playerBuffs } from './entities/traits/Buffs';
import { playerDebuffs } from './entities/traits/Debuffs';
import { DogSystem } from './systems/actors/DogSystem';
import { RodentSystem } from './systems/actors/RodentSystem';
import { BatSystem } from './systems/actors/BatSystem';
import { CrowSystem } from './systems/actors/CrowSystem';
import { DeerSystem } from './systems/actors/DeerSystem';
import { CombatSystem } from './systems/gameplay/CombatSystem';
import { MountedWeaponSystem } from './systems/gameplay/MountedWeaponSystem';
import { SleepSystem } from './systems/gameplay/SleepSystem';
import { WorldEffectSystem } from './systems/gameplay/WorldEffectSystem';
import { ItemSystem } from './systems/gameplay/ItemSystem';
import { InteractableSystem } from './systems/gameplay/InteractableSystem';
import { PlacingSystem } from './systems/gameplay/PlacingSystem';
import {
	TRANSITION_TO_FADE_IN_MS,
	TransitionSystem,
} from './systems/world/TransitionSystem';
import { ThrowableSystem } from './systems/gameplay/ThrowableSystem';
import { BloodSystem } from './systems/feedback/BloodSystem';
import { DeathAnimationSystem } from './systems/feedback/DeathAnimationSystem';
import { DustSystem } from './systems/feedback/DustSystem';
import { DamageNumberSystem } from './systems/feedback/DamageNumberSystem';
import { HeatBar } from './systems/feedback/HeatBar';
import { ParticleSystem } from './systems/feedback/ParticleSystem';
import { hitStop } from './systems/feedback/HitStop';
import { worldTooltipSystem } from './systems/feedback/WorldTooltipSystem';
import { SoundSystem } from './systems/audio/SoundSystem';
import { MusicSystem } from './systems/audio/MusicSystem';
import { Howler } from 'howler';
import { Camera } from './components/Camera';
import { CollisionWorld } from './components/CollisionWorld';
import { GamepadInput } from './components/GamepadInput';
import {
	Action,
	boundKeyCode,
	Input,
	InputMode,
	installInputSourceTracking,
	KEYBOARD_TO_CONTROL,
	KeyboardFrameSource,
	setFrameInputLive,
} from './components/Input';
import { AgentBridge } from './contract/AgentBridge';
import {
	installNativeBridge,
	NativeFrameSource,
} from './platform/nativeBridge';
import {
	InventorySubMode,
	MenuCursorRegion,
	MenuSurface,
} from './contract/Categories';
import { Button, EMPTY_FRAME, mergeFrames } from './contract/ControllerFrame';
import {
	beginFrame,
	ContractEventType,
	drainEvents,
	emit,
} from './contract/Events';
import { buildHandle } from './contract/Api';
import { coreCommands, type TickResult } from './contract/CoreCommands';
import { debugCommands } from './contract/DebugCommands';
import { advanceWorldTime, FixedStepClock } from './FixedStep';
import { liveView, LLM_MODE_AVAILABLE, runMode, scriptDriven } from './RunMode';
import { BootOverlay, BootPhase } from './ui/overlays/BootOverlay';
import { loadGameFont } from './ui/styles/GameText';
import { MinimapHUD } from './ui/huds/MinimapHUD';
import { TouchControlsHUD } from './ui/huds/TouchControlsHUD';
import { GameKeyHintHUD } from './ui/huds/GameKeyHintHUD';
import { MountedWeaponHUD } from './ui/huds/MountedWeaponHUD';
import { PickupLogHUD } from './ui/huds/PickupLogHUD';
import { SlotBarHUD } from './ui/huds/SlotBarHUD';
import {
	setWarningPopupCombatProvider,
	updateHealPopups,
} from './ui/components/Popups';
import { MapDiscovery } from './ui/components/MapDiscovery';
import { StatHUD } from './ui/huds/StatHUD';
import { ChestOverlay } from './ui/overlays/ChestOverlay';
import { MapOverlay } from './ui/overlays/MapOverlay';
import { InventoryOverlay } from './ui/overlays/InventoryOverlay';
import { gameStore, setItemCutsceneHandler } from './state/gameStore';
import { globalStore } from './state/globalStore';
import type { StorySceneId } from './entities/world/StoryScenes';
import {
	debugRuntime,
	setDebugMode,
	isDebugMode,
	ENTITY_LAYER_Z,
	lightingRuntime,
	SIM_DT,
	setScreenShakeEnabled,
	TILE_SIZE,
	TOOLTIP_LAYER_Z,
	AIM_LAYER_Z,
} from './constants';
import { viewport } from './systems/render/ViewportSystem';
import { PLAYER_SOUNDS, PLAYER_STATS } from './entities/actors/PlayerConfig';
import { ActorKind } from './entities/actors/ActorCollision';
import { player } from './entities/actors/Player';
import { spriteAtlas } from './systems/render/SpriteAtlas';
import { screenManager, ScreenId } from './ui/ScreenManager';
import { TitleScreenUI } from './ui/screens/TitleScreenUI';
import { SaveDataScreenUI } from './ui/screens/SaveDataScreenUI';
import { ChooseSlotScreenUI } from './ui/screens/ChooseSlotScreenUI';
import { LANOptionsScreenUI } from './ui/screens/LANOptionsScreenUI';
import { GuideScreenUI } from './ui/screens/GuideScreenUI';
import { CreditsScreenUI } from './ui/screens/CreditsScreenUI';
import { SettingsScreenUI } from './ui/screens/SettingsScreenUI';
import { PauseScreenUI, PauseAction } from './ui/screens/PauseScreenUI';
import { DeathScreenUI } from './ui/screens/DeathScreenUI';
import { DialogOverlay } from './ui/overlays/DialogOverlay';
import { CutsceneOverlay } from './ui/overlays/CutsceneOverlay';
import { StoryDirector } from './ui/StoryDirector';
import { DebugHUD } from './ui/debug/DebugHUD';
import { InteractionPromptHUD } from './ui/huds/InteractionPromptHUD';
import { pumpMenuNavigation } from './ui/components/MenuNavigation';
import {
	ObservationSource,
	type ObservedMenu,
} from './systems/gameplay/ObservationSource';
import { PlayerDeathWatch } from './systems/actors/PlayerDeathWatch';
import { enterRoom } from './systems/world/RoomEntry';
import type { OverworldArea } from './systems/world/OverworldStream';

/** Least game time, in ticks of `SIM_DT`, between two walk-in location cards, so crossing an area's edge back and forth cannot keep flashing it (30 s). */
const AREA_CARD_COOLDOWN_TICKS = Math.round(30 / SIM_DT);
import { RoomMobSnapshots } from './systems/world/RoomMobSnapshots';

/** Menu open/close sounds for the inventory and map overlays. */
const INVENTORY_OPEN_SOUND = '/audio/ui/inventory-open.ogg';
const INVENTORY_CLOSE_SOUND = '/audio/ui/inventory-close.ogg';
const MAP_OPEN_SOUND = '/audio/ui/map-open.ogg';
const MAP_CLOSE_SOUND = '/audio/ui/map-close.ogg';

/**
 * One-shot music sting for the death screen. Played from `handleDeath` rather than as the
 * DEATH screen's `openSound`, because the death screen is shown directly, not through a
 * ScreenManager transition. It is music, so the music toggle silences it.
 */
const DEATH_STING = '/audio/music/death-sting.ogg';

/**
 * The DOM screens shown before an episode starts. While one is up the game loop idles and input
 * reaches them as `window` key events; everywhere else it arrives as controller frames.
 */
const PRE_GAME_SCREENS: ReadonlySet<ScreenId | null> = new Set([
	ScreenId.TITLE,
	ScreenId.LOAD_GAME,
	ScreenId.CHOOSE_SLOT,
	ScreenId.LAN_OPTIONS,
	ScreenId.GUIDE,
	ScreenId.CREDITS,
	ScreenId.SETTINGS,
]);

/** Milliseconds between debug-mode performance reports. */
const PERF_REPORT_INTERVAL_MS = 2000;

/** Milliseconds the loading screen takes to fade before it's removed from the DOM. */
const LOADING_SCREEN_FADE_MS = 400;

/**
 * Record mode only: CSS animations and transitions run on wall time, which a recorder capturing
 * slower or faster than real time would show at the wrong speed. They are switched off on every
 * surface instead; the fades that matter (doors, heal numbers) are stepped by ticks anyway.
 */
const RECORD_MODE_STYLES =
	'*, *::before, *::after { animation: none !important; transition: none !important; }';

let resolveBooted!: () => void;
const booted = new Promise<void>((resolve) => {
	resolveBooted = resolve;
});

/**
 * `window.__zdayAgent`, in a script-driven run only (`RunMode.ts`): every command its mode carries,
 * from the one registry in `contract/Api.ts`. Exposed from page load holding only `ready()`, so a
 * driver can wait on it before the engine exists; boot fills in the rest.
 */
const agentHandle: Record<string, unknown> | null = scriptDriven
	? { ready: () => booted }
	: null;
if (agentHandle)
	(window as unknown as { __zdayAgent: Record<string, unknown> }).__zdayAgent =
		agentHandle;

/**
 * Browsers suspend the audio context until the user interacts with the page, so
 * resume it on the first gesture and then stop listening.
 */
function unlockAudio() {
	if (Howler.ctx && Howler.ctx.state === 'suspended') {
		Howler.ctx.resume();
	}
	document.removeEventListener('pointerdown', unlockAudio);
	document.removeEventListener('keydown', unlockAudio);
}
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);

/**
 * Asks the browser not to evict the game's IndexedDB save under storage pressure.
 * Best-effort — a denied request just leaves the save evictable.
 */
async function requestPersistentStorage() {
	if (navigator.storage?.persist) {
		const persisted = await navigator.storage.persisted();
		if (!persisted) {
			const granted = await navigator.storage.persist();
			debugRuntime.log(
				`[Storage] Persistence ${granted ? 'granted' : 'best-effort'}`,
			);
		}
	}
}

// Pre-game screens (no engine required)
const titleScreen = new TitleScreenUI();
const saveDataScreen = new SaveDataScreenUI();
const chooseSlotScreen = new ChooseSlotScreenUI();
const lanOptionsScreen = new LANOptionsScreenUI();
const guideScreen = new GuideScreenUI();
const creditsScreen = new CreditsScreenUI();
const settingsScreen = new SettingsScreenUI();
const pauseUI = new PauseScreenUI();
const deathUI = new DeathScreenUI();

screenManager.register(titleScreen);
screenManager.register(saveDataScreen);
screenManager.register(chooseSlotScreen);
screenManager.register(lanOptionsScreen);
screenManager.register(guideScreen);
screenManager.register(creditsScreen);
screenManager.register(settingsScreen);
screenManager.register(pauseUI);
screenManager.register(deathUI);

let gameBooted = false;
let resumeGameCallback: (() => void) | null = null;

screenManager.setChangeCallback((_from, to) => {
	if (to === ScreenId.GAME && !gameBooted) {
		gameBooted = true;
		bootGame();
	} else if (to === ScreenId.GAME && gameBooted) {
		resumeGameCallback?.();
	}
});

// A script-driven run keeps its save in memory and has nothing to protect.
if (!scriptDriven) requestPersistentStorage();

/** Dismisses the loading screen and shows the title once state has rehydrated. */
function showTitleScreen() {
	// A save written while the player was dead (page refreshed on the death screen instead of
	// taking its Main Menu button, which is what normally calls clearSave) would rehydrate with
	// zero health and re-trigger the game loop's death check the moment Play is pressed. Reset
	// it here so a dead run is never resumable — same outcome as the death screen's own path.
	if (gameStore.getState().health <= 0) {
		gameStore.getState().clearSave();
	}
	const loadingScreen = document.getElementById('loading-screen');
	if (loadingScreen) {
		loadingScreen.classList.add('hidden');
		setTimeout(() => loadingScreen.remove(), LOADING_SCREEN_FADE_MS);
	}
	touchStick.setLoading(false);
	const { masterVolume, screenShake } = gameStore.getState();
	Howler.volume(masterVolume);
	setScreenShakeEnabled(screenShake);
	screenManager.switchTo(ScreenId.TITLE);
}

/**
 * A script-driven run's boot (see `RunMode.ts`): no title, load, guide or settings screen and no
 * loading fade — straight into the fresh game the in-memory store already holds. Unless `&live=1`,
 * it also mutes audio and pins every CSS animation (`RECORD_MODE_STYLES`).
 */
function startScriptDrivenGame() {
	document.getElementById('loading-screen')?.remove();
	if (!liveView) {
		Howler.mute(true);
		const style = document.createElement('style');
		style.textContent = RECORD_MODE_STYLES;
		document.head.appendChild(style);
	}
	Howler.volume(gameStore.getState().masterVolume);
	setScreenShakeEnabled(true);
	debugRuntime.setOverlay(false);
	screenManager.switchTo(ScreenId.GAME);
}

/**
 * Controller polling starts at page load, not in `bootGame`, so the pad drives the title
 * and settings menus too. It re-emits buttons as key events, leaving `Input` and every
 * screen unaware there's a third input source.
 */
const gamepadInput = new GamepadInput();
gamepadInput.start();
// The keyboard's half of the human controller frame, merged with the pad's each loop iteration.
const keyboardFrames = new KeyboardFrameSource();
const touchStick = new TouchControlsHUD();
// The native app's back button and lifecycle (packaging/mobile/); inert on the web and desktop.
const nativeFrames = new NativeFrameSource();
installNativeBridge(nativeFrames);
// Tracks whether the player last used keyboard or controller, so on-screen hints show the
// matching letters. Must be installed before any screen renders its hints.
installInputSourceTracking();

/**
 * Resolves once index.html's page-load studio splash has faded in and out (at once if it's gone),
 * or when the player skips it with A or B (D/Enter, X/Escape, or the pad's own). The skip fires
 * on release, so a held key can't auto-repeat into the title menu that replaces the splash. The
 * listener is installed at module load, so a press during hydration still counts.
 */
function waitForStudioSplash(): Promise<unknown> {
	const splash = document.querySelector('.studio-splash');
	if (!splash) return Promise.resolve();
	let onKeyUp: (e: KeyboardEvent) => void = () => {};
	const skipped = new Promise<void>((resolve) => {
		onKeyUp = (e) => {
			const control = KEYBOARD_TO_CONTROL[boundKeyCode(e)];
			if (control === Button.A || control === Button.B) resolve();
		};
		window.addEventListener('keyup', onKeyUp);
	});
	const played = Promise.all(splash.getAnimations().map((a) => a.finished));
	return Promise.race([played, skipped]).finally(() =>
		window.removeEventListener('keyup', onKeyUp),
	);
}
const studioSplashDone = scriptDriven ? null : waitForStudioSplash();

// Wait for IndexedDB rehydration of both save shards before showing title (so save detection works)
// The title waits for the studio splash and for its images to decode.
const afterHydration = scriptDriven
	? startScriptDrivenGame
	: () =>
			void Promise.all([studioSplashDone, titleScreen.imagesReady]).then(
				showTitleScreen,
			);
// Synchronous when both are already hydrated (the in-memory script-driven store), as before.
const hydrationStores = [gameStore.persist, globalStore.persist];
const runIfHydrated = () => {
	if (hydrationStores.every((p) => p.hasHydrated())) onHydrated();
};
// The Settings debug toggle is read here, once, so every later `isDebugMode()` sees the final answer.
const onHydrated = () => {
	if (gameStore.getState().debugMode === true) setDebugMode(true);
	afterHydration();
};
if (hydrationStores.every((p) => p.hasHydrated())) {
	onHydrated();
} else {
	for (const p of hydrationStores) {
		if (p.hasHydrated()) continue;
		const unsub = p.onFinishHydration(() => {
			unsub();
			runIfHydrated();
		});
	}
}

/**
 * One-time engine boot: creates the renderer, loads assets, constructs and wires every
 * system, then starts the game loop — or, in a script-driven run, hands the clock to the bridge.
 * Called the first time the GAME screen is entered; later returns to gameplay resume the
 * existing loop instead.
 */
async function bootGame() {
	debugRuntime.log('[DEBUG] Game boot started');

	// Restores any power-up that was still running when the game was closed, and drops the ones
	// that have since finished. Safe here and not earlier: boot is only reached from the title
	// screen, which itself waits for the store to rehydrate. See PlayerBuffs.ts.
	hydratePlayerBuffs();

	// Shows real progress while the engine initializes — see BootOverlay.ts for how the bar
	// is driven. Each `progress.begin` below names the stage that follows it.
	const progress = new BootOverlay(document.getElementById('game-container')!);
	const bootOverlay = progress.element;
	touchStick.setLoading(true);

	progress.begin(BootPhase.RENDERER);
	const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
	const renderer = new RenderSystem();
	await renderer.init(canvas);

	progress.begin(BootPhase.ASSETS);
	const tilesetSystem = new TilesetSystem();
	// These share no dependency, so they load together rather than in a chain — this batch is
	// the bulk of a cold boot. The font must still be resolved before anything can create a
	// PixiJS Text: Pixi rasterizes a Text once, at construction, with whatever font resolves at
	// that moment — a damage number spawned before the pixel font arrives would be permanently
	// baked in the monospace fallback. The first Text is created by a system constructor further
	// down, well after this await.
	await Promise.all([
		loadGameFont(),
		tilesetSystem.loadRegistry('/art/world/tilesets.json'),
		spriteAtlas.load().then(() => spriteAtlas.preloadAll()),
	]);

	const mapSystem = new MapSystem(tilesetSystem);
	// The single authority on "what is solid here" — static tiles plus every registered
	// dynamic collider source. Providers are registered below, once each system exists.
	const collisionWorld = new CollisionWorld(mapSystem);
	const tileCulling = new TileCullingSystem(tilesetSystem);
	// Streamed overworld chunks land after the tiles on screen were placed: redraw what they cover.
	mapSystem.onRegionLoaded = (_chunk, region) => tileCulling.refresh(region);

	const animationSystem = new AnimationSystem();
	// Seed the zoom before anything reads it — every layer scale and the camera viewport
	// below are derived from it, so a stale default here would misize the whole stage.
	viewport.recompute(renderer.app.screen.width, renderer.app.screen.height);
	const camera = new Camera(
		renderer.app.screen.width / viewport.scale,
		renderer.app.screen.height / viewport.scale,
	);
	const input = new Input();
	keyboardFrames.isLivePlay = () => input.isGameplayMode();
	nativeFrames.isLivePlay = () => input.isGameplayMode();
	const soundSystem = new SoundSystem();
	const musicSystem = new MusicSystem();

	progress.begin(BootPhase.MAP);
	const chunk = await mapSystem.loadChunk(gameStore.getState().currentMap);
	// The overworld arrives empty: bring in the chunks round the saved position before anything reads it.
	if (chunk?.streamed) {
		const { x, y } = gameStore.getState().playerPosition;
		await mapSystem.streamAround(
			Math.floor(x / TILE_SIZE),
			Math.floor(y / TILE_SIZE),
		);
	}

	const worldContainer = new Container();
	worldContainer.scale.set(viewport.scale);
	renderer.stage.addChild(worldContainer);

	const groundLayer = new Container();
	const decorationsLayer = new Container();
	const effectsLayer = new Container();
	const wallLayer = new Container();
	worldContainer.addChild(groundLayer);
	worldContainer.addChild(decorationsLayer);
	worldContainer.addChild(effectsLayer);
	worldContainer.addChild(wallLayer);

	renderer.stage.sortableChildren = true;

	// Depth-sorted layer: the player's and enemies' sprites plus every tile that can be
	// walked behind (walls, fences, ledges), y-sorted against each other by `zIndex` — the
	// feet, i.e. the hitbox's bottom edge — so a wall or a zombie draws in front of the
	// player only when its base is below the player's feet. See
	// `TilesetSystem.getDepthBaseline` for how a tile earns a place in here.
	//
	// It sits on the stage rather than inside worldContainer because it has to outrank
	// worldContainer's contents wholesale, and a child can never outrank its parent's
	// siblings. That keeps loot and effects — and the enemies' alert icons — at exactly
	// the depth they had before: they stay in worldContainer and so remain below this layer, as
	// they were below the overhead layer this replaced. Dogs are the exception: their sprites
	// live in here and y-sort with the enemies (DogSystem), as do an enemy's health bar and a
	// boss's name, at their enemy's own depth (EnemySystem). It
	// mirrors worldContainer's transform, the same trick tooltipLayer uses, so its children
	// stay in world coordinates.
	const entityLayer = new Container();
	entityLayer.scale.set(viewport.scale);
	entityLayer.zIndex = ENTITY_LAYER_Z;
	entityLayer.sortableChildren = true;
	renderer.stage.addChild(entityLayer);

	// World tooltips (proximity prompts and warnings) must sit above every other world
	// visual — enemies, walls, walk-behind tiles — so they get their own stage layer with the
	// highest zIndex. It mirrors worldContainer's transform, the same trick entityLayer uses,
	// so its children stay in world coordinates. This layer also replaced the separate loot
	// label layer, whose floating item names the tooltip now draws.
	const tooltipLayer = new Container();
	tooltipLayer.scale.set(viewport.scale);
	tooltipLayer.zIndex = TOOLTIP_LAYER_Z;
	renderer.stage.addChild(tooltipLayer);

	// The mounted gun's aiming cursor and heat bar: world-space UI above everything, tooltips and
	// lighting included, mirrored to the camera like the two layers above.
	const aimLayer = new Container();
	aimLayer.scale.set(viewport.scale);
	aimLayer.zIndex = AIM_LAYER_Z;
	renderer.stage.addChild(aimLayer);

	// Day/night grade, vignette and rain — blended quads between the entity layer and the
	// tooltips. Builds nothing at all while `lightingRuntime.enabled` is false.
	const lighting = new LightingSystem(
		renderer.stage,
		renderer.app.screen.width,
		renderer.app.screen.height,
		viewport.scale,
	);
	// A `_void` map's pitch dark, above the grade — gameplay, so not behind `lightingRuntime`.
	// `_shadeColor` re-shades the world and the entity layer, not the tooltips or the HUD.
	const voidDarkness = new VoidDarkness(
		renderer.stage,
		renderer.app.screen.width,
		viewport.scale,
		[worldContainer, entityLayer],
	);
	const weatherSystem = new WeatherSystem();

	/**
	 * What the light map needs from a chunk. The tile-id judgements live here rather than in
	 * `LightMap.ts`, so `entities/` never learns a gid: a barrier is anything on the objects or
	 * structures layer, water is whatever the tileset flags `liquid`, and any other ground
	 * overlay (dirt, gravel) is a path.
	 */
	function lightSourceFor(c: MapChunk): LightMapSource {
		if (c.streamed) {
			return {
				width: 1,
				height: 1,
				span: { width: c.width, height: c.height },
				indoor: false,
				isBarrier: () => false,
				classify: () => TileClass.FIELD,
			};
		}
		const layer = (name: MapLayerName) =>
			c.layers.find((l) => l.name === name)?.data ?? [];
		const objects = layer(MapLayerName.OBJECTS);
		const structures = layer(MapLayerName.STRUCTURES);
		const overlay = layer(MapLayerName.GROUND_OVERLAY);
		return {
			width: c.width,
			height: c.height,
			indoor: c.indoor === true,
			isBarrier: (i) => (objects[i] ?? 0) !== 0 || (structures[i] ?? 0) !== 0,
			classify: (i) => {
				if (mapSystem.isLiquidTile(c, i % c.width, Math.floor(i / c.width)))
					return TileClass.WATER;
				return (overlay[i] ?? 0) !== 0 ? TileClass.PATH : TileClass.FIELD;
			},
		};
	}

	// Mirror the camera transform onto worldContainer and the stage layers that track it
	// by hand (entityLayer, tooltipLayer and the light map sit on the stage, not inside
	// worldContainer).
	const syncCameraTransform = () => {
		worldContainer.x = -camera.x * viewport.scale;
		worldContainer.y = -camera.y * viewport.scale;
		entityLayer.x = worldContainer.x;
		entityLayer.y = worldContainer.y;
		tooltipLayer.x = worldContainer.x;
		tooltipLayer.y = worldContainer.y;
		aimLayer.x = worldContainer.x;
		aimLayer.y = worldContainer.y;
		lighting.syncTransform(worldContainer.x, worldContainer.y);
		voidDarkness.syncTransform(worldContainer.x, worldContainer.y);
	};

	const debugTileColliders = new Graphics();
	worldContainer.addChild(debugTileColliders);
	debugRuntime.register(debugTileColliders);

	/**
	 * Tile collider outlines are static per chunk, so they're only redrawn on a chunk
	 * change — and on a debug toggle, since enabling the overlay mid-session would
	 * otherwise reveal an empty Graphics until the next map transition.
	 */
	let debugCollidersChunk: MapChunk | null = null;
	function redrawDebugTileColliders(newChunk?: MapChunk) {
		if (newChunk) debugCollidersChunk = newChunk;
		if (debugCollidersChunk)
			mapSystem.drawDebugColliders(debugTileColliders, debugCollidersChunk);
	}
	debugRuntime.onChange(() => redrawDebugTileColliders());

	if (chunk) {
		tileCulling.setChunk(
			chunk,
			groundLayer,
			wallLayer,
			decorationsLayer,
			entityLayer,
		);
		lighting.setMap(lightSourceFor(chunk));
		voidDarkness.setMap(chunk._void === true);
		redrawDebugTileColliders(chunk);
		musicSystem.setAmbience(chunk);
	}

	progress.begin(BootPhase.ENTITIES);
	const enemySystem = new EnemySystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
		entityLayer,
	);

	const dogSystem = new DogSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
		entityLayer,
		enemySystem,
		input,
	);
	// Ambient rodents: decoration only. Deliberately given no reference to the player,
	// combat, or collision registration beyond the read-only queries it needs — see
	// RodentSystem's docblock.
	const rodentSystem = new RodentSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
	);
	// Ambient crows, decoration on the same terms. They take the entity layer (not the rodents'
	// worldContainer) so a perched crow y-sorts behind walls and an airborne one draws over them.
	const crowSystem = new CrowSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
		entityLayer,
	);
	// Ambient bats: the crow's sibling, roosting against walls — and, unlike it, in mine rooms too.
	const batSystem = new BatSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
		entityLayer,
	);
	// Forest deer: ambient like the rodents, but shootable — the player's attacks reach them through
	// `DeerSystem.damageDeer` (wired to combat, throwables and placed objects below).
	const deerSystem = new DeerSystem(
		animationSystem,
		mapSystem,
		collisionWorld,
		camera,
		soundSystem,
		worldContainer,
		entityLayer,
	);
	const playerSystem = new PlayerSystem(
		animationSystem,
		collisionWorld,
		camera,
		input,
		viewport.scale,
		soundSystem,
	);
	playerSystem.setIndoor(chunk?.indoor === true);

	// They all load their animation sets together — every constructor above is pure, and the
	// sets register under disjoint keys, so the only ordering that matters is that they all
	// finish before the spawns below. Serially these were the other half of a slow boot.
	await Promise.all([
		enemySystem.init(),
		dogSystem.init(),
		rodentSystem.init(),
		crowSystem.init(),
		batSystem.init(),
		deerSystem.init(),
		playerSystem.init(renderer.stage, entityLayer),
	]);

	playerSystem.setEnemySystem(enemySystem);
	dogSystem.setPlayerSystem(playerSystem);

	progress.begin(BootPhase.WIRING);
	const itemSystem = new ItemSystem(
		worldContainer,
		mapSystem,
		collisionWorld,
		input,
		soundSystem,
	);
	itemSystem.setPlayerSystem(playerSystem);

	const dialogUI = new DialogOverlay();
	screenManager.register(dialogUI);
	const cutsceneUI = new CutsceneOverlay();
	screenManager.register(cutsceneUI);

	// `entityLayer` is passed for the same reason the tile culling system gets it: a fence
	// rail leaves standable ground in its own cell, so it has to y-sort against the player
	// rather than always drawing beneath them.
	const interactableSystem = new InteractableSystem(
		worldContainer,
		input,
		soundSystem,
		itemSystem,
		entityLayer,
	);
	interactableSystem.setFacingGetter(() => playerSystem.getFacingDirection());
	interactableSystem.setPlayerSystem(playerSystem);
	const placingSystem = new PlacingSystem(
		worldContainer,
		input,
		mapSystem,
		tilesetSystem,
		interactableSystem,
		soundSystem,
	);
	const transitionSystem = new TransitionSystem();

	if (chunk?.interactables) {
		interactableSystem.spawnForChunk(
			chunk.id,
			chunk.interactables,
			chunk.difficulty,
		);
	}
	placingSystem.spawnForChunk(gameStore.getState().currentMap);
	itemSystem.spawnForChunk(gameStore.getState().currentMap);

	// Every dynamic obstacle source registers exactly once. Collision, pathfinding, and
	// line-of-sight all read the merged list, so adding a source later is a one-line change
	// here rather than an edit at each collision call site.
	collisionWorld.registerColliderProvider('interactables', () =>
		interactableSystem.getColliders(),
	);
	collisionWorld.registerColliderProvider('placedObjects', () =>
		placingSystem.getColliders(),
	);
	collisionWorld.registerActorBlockerProvider('transitions', () =>
		interactableSystem.getActorBlockers(),
	);

	// Actor bodies register the same way, one provider per ActorKind; who blocks whom is the
	// table in entities/actors/ActorCollision.ts, read through `bodiesFor` / `separation`.
	// The dead player has no body at all — that is the one runtime exception not in the table
	// (the roll is the other, and it is a mover flag), so neither a dog nor the boss ever
	// treats the corpse as solid.
	collisionWorld.registerBodyProvider(ActorKind.PLAYER, (sink) => {
		if (gameStore.getState().health <= 0) return;
		sink.add(player, player.x, player.y, player.hitboxW, player.hitboxH);
	});
	collisionWorld.registerBodyProvider(ActorKind.ENEMY, (sink) => {
		for (const e of enemySystem.getEnemies()) {
			if (e.bossId === null) sink.add(e, e.x, e.y, e.hitboxW, e.hitboxH);
		}
	});
	collisionWorld.registerBodyProvider(ActorKind.BOSS, (sink) => {
		const boss = enemySystem.getBoss();
		if (boss) sink.add(boss, boss.x, boss.y, boss.hitboxW, boss.hitboxH);
	});
	collisionWorld.registerBodyProvider(ActorKind.DOG, (sink) => {
		for (const dog of dogSystem.getDogs())
			sink.add(dog, dog.x, dog.y, dog.hitboxW, dog.hitboxH);
	});
	if (chunk) collisionWorld.setActiveChunk(chunk);

	// Actors spawn only once the collision world knows the chunk and the interactables exist:
	// every spawn clearance test reads both, and before this point there was no geometry at
	// all, so a dog could land inside a wall or a crate on boot.
	// A room left (or a page reloaded) under ROOM_MOB_SNAPSHOT_TTL ago comes back as it was — see
	// RoomMobSnapshots. Restored at all three population sites; a null snapshot rolls fresh.
	const roomMobs = new RoomMobSnapshots(
		mapSystem,
		enemySystem,
		dogSystem,
		rodentSystem,
		crowSystem,
		batSystem,
		deerSystem,
	);
	if (chunk) {
		collisionWorld.refresh();
		const savedMobs = roomMobs.restoreFor(chunk.id);
		enemySystem.spawnForChunk(chunk, savedMobs);
		dogSystem.spawnForChunk(chunk, savedMobs);
		rodentSystem.spawnForChunk(chunk, savedMobs);
		crowSystem.spawnForChunk(chunk, savedMobs);
		batSystem.spawnForChunk(chunk, savedMobs);
		deerSystem.spawnForChunk(chunk, savedMobs);
	}

	placingSystem.setEnemySystem(enemySystem);
	placingSystem.setDeerSystem(deerSystem);

	const combatSystem = new CombatSystem(
		input,
		soundSystem,
		enemySystem,
		animationSystem,
		itemSystem,
		mapSystem,
		collisionWorld,
		() => {
			itemSystem.clearAll();
			const currentChunk = mapSystem.getChunk(gameStore.getState().currentMap);
			if (currentChunk) {
				enemySystem.spawnForChunk(currentChunk);
				dogSystem.spawnForChunk(currentChunk);
				rodentSystem.spawnForChunk(currentChunk);
				crowSystem.spawnForChunk(currentChunk);
				batSystem.spawnForChunk(currentChunk);
				deerSystem.spawnForChunk(currentChunk);
			}
		},
		worldContainer,
		entityLayer,
	);
	combatSystem.setPlayerSystem(playerSystem);
	playerSystem.setMoveSpeedScale(() => combatSystem.moveSpeedScale);
	combatSystem.setDeerSystem(deerSystem);
	combatSystem.setInteractableSystem(interactableSystem);
	combatSystem.setPlacingSystem(placingSystem);
	// The overheat bar for `_overheat` hand weapons; on the aim layer, like the mounted gun's own.
	combatSystem.setHeatBar(new HeatBar(aimLayer, animationSystem));

	// Heavy guns fixed in the world. Spawned per chunk like the actors (boot here; resume and door
	// transitions below), after the collision world knows the chunk.
	const mountedWeaponSystem = new MountedWeaponSystem(
		entityLayer,
		decorationsLayer,
		aimLayer,
		input,
		animationSystem,
		soundSystem,
		collisionWorld,
	);
	mountedWeaponSystem.setCombatSystem(combatSystem);
	mountedWeaponSystem.setCamera(camera);
	mountedWeaponSystem.setPlayerSystem(playerSystem);
	await mountedWeaponSystem.init();
	if (chunk) mountedWeaponSystem.spawnForChunk(chunk);
	collisionWorld.registerColliderProvider('mountedWeapons', () =>
		mountedWeaponSystem.getColliders(),
	);

	// Beds and sleeping bags. Its rim draws in the decorations layer, under the bed's own tiles.
	const sleepSystem = new SleepSystem(
		decorationsLayer,
		input,
		tilesetSystem,
		soundSystem,
		transitionSystem,
		playerSystem,
		enemySystem,
	);
	if (chunk) sleepSystem.spawnForChunk(chunk);
	combatSystem.setSleepSystem(sleepSystem);

	// Ambient world effects: the map's smoulders and steam. Purely visual and never saved;
	// populated per chunk at the same three sites as the guns. Its sheets load with the other
	// effect sheets below; a chunk handed in before then waits.
	const worldEffectSystem = new WorldEffectSystem(
		entityLayer,
		animationSystem,
		camera,
	);
	if (chunk) worldEffectSystem.spawnForChunk(chunk);

	const throwableSystem = new ThrowableSystem(
		worldContainer,
		mapSystem,
		collisionWorld,
		enemySystem,
		soundSystem,
		animationSystem,
	);
	throwableSystem.setEffectsLayer(effectsLayer);
	// The effect sheets (explosion, fire, blood, dust) are started here and awaited once, below,
	// just before the loop starts. Nothing between this point and there spawns an effect, and
	// each system already no-ops until its own sheet has arrived, so overlapping the three loads
	// with the remaining wiring is free.
	const effectAssetsReady: Promise<void>[] = [
		throwableSystem.init(),
		worldEffectSystem.init(),
	];
	combatSystem.setThrowableSystem(throwableSystem);

	const bloodSystem = new BloodSystem(entityLayer, animationSystem);
	effectAssetsReady.push(bloodSystem.init());
	throwableSystem.setInteractableSystem(interactableSystem);
	throwableSystem.setCamera(camera);
	throwableSystem.setDogSystem(dogSystem);
	throwableSystem.setDeerSystem(deerSystem);
	deerSystem.setBloodSystem(bloodSystem);
	// Lets a blast cook off placed fuel cans, which chain into further blasts.
	throwableSystem.setPlacingSystem(placingSystem);
	placingSystem.setThrowableSystem(throwableSystem);
	enemySystem.setBloodSystem(bloodSystem);
	enemySystem.setThrowableSystem(throwableSystem);

	const damageNumbers = new DamageNumberSystem(worldContainer);
	enemySystem.setDamageNumberSystem(damageNumbers);
	deerSystem.setDamageNumberSystem(damageNumbers);
	// Required by EnemySystem.damageEnemy — the single choke point every damage source now
	// routes through — so a kill from any source drops loot.
	enemySystem.setItemSystem(itemSystem);
	deerSystem.setLootDropper(itemSystem);
	// Boss battle music: EnemySystem owns the trigger, because it is the boss noticing the
	// player — a transition its state machine already detects.
	enemySystem.setMusicSystem(musicSystem);

	worldTooltipSystem.init(tooltipLayer);

	// Parented to the depth-sorted entity layer, like the enemy sprites it replaces, so a corpse
	// sorts against the living exactly as its owner did.
	const deathAnimationSystem = new DeathAnimationSystem(
		animationSystem,
		entityLayer,
	);
	effectAssetsReady.push(deathAnimationSystem.init());
	enemySystem.setDeathAnimationSystem(deathAnimationSystem);
	deerSystem.setDeathAnimationSystem(deathAnimationSystem);

	const dustSystem = new DustSystem(worldContainer, animationSystem);
	dustSystem.setEffectsLayer(effectsLayer);
	effectAssetsReady.push(dustSystem.init());
	combatSystem.setDustSystem(dustSystem);
	enemySystem.setDustSystem(dustSystem);
	playerSystem.setDustSystem(dustSystem);
	throwableSystem.setDustSystem(dustSystem);

	// Weapon trails — rocket smoke, flare sparks, the spray streams. Ground effects layer, like dust.
	const particleSystem = new ParticleSystem(effectsLayer, animationSystem);
	effectAssetsReady.push(particleSystem.init());
	combatSystem.setParticleSystem(particleSystem);
	throwableSystem.setParticleSystem(particleSystem);
	interactableSystem.setParticleSystem(particleSystem);
	playerSystem.setParticleSystem(particleSystem);

	// Warning bubbles stay quiet mid-fight unless they opt out — see WarningPopupOptions.
	setWarningPopupCombatProvider(() => enemySystem.isInCombat());

	const hudSlotBar = new SlotBarHUD(input, soundSystem);
	hudSlotBar.setItemSystem(itemSystem);
	hudSlotBar.setDogSystem(dogSystem);
	hudSlotBar.setPlacingSystem(placingSystem);
	hudSlotBar.setMountedWeaponSystem(mountedWeaponSystem);

	/**
	 * The player's stat card, top-left. The provider is re-read every frame, so nothing here
	 * caches a copy of the store.
	 *
	 * `boosts` is the player's live buff set — see Buffs.ts. StatHUD reserves the row's space
	 * whether or not anything is in it, so an icon appearing never shifts the card.
	 */
	const statHud = new StatHUD({
		// Shown only once boot completes — the card's z-index outranks #loading-screen's, so a
		// visible default draws it over the loading overlay.
		initiallyVisible: false,
		// The only card whose healing is an event rather than a trickle — see StatHUDOptions.
		healFlash: true,
		statsProvider: () => {
			const st = gameStore.getState();
			return {
				health: st.health,
				maxHealth: st.maxHealth,
				// "Stamina" is one pool shared by the dash and the sprint — see
				// PlayerSystem.staminaFraction.
				staminaFraction: playerSystem.staminaFraction,
				// The breather's tell — see StatHUDStats.staminaExhausted for why it's on the bar and not
				// on the sprite.
				staminaExhausted: playerSystem.staminaExhausted,
				// The Wingbull Drink's deeper pool, as the badge over the stamina bar.
				staminaBoost: playerBuffs.staminaMaxMultiplier,
				// The third meter, and the only one read straight from the store — hunger is persisted
				// precisely because stamina is not.
				hunger: st.hunger,
				maxHunger: st.maxHunger,
				// Already ordered least-remaining-first by the buff set, which is what puts the icon
				// about to vanish on the left and a freshly drunk one on the right.
				boosts: playerBuffs.active,
				debuffs: playerDebuffs.active,
			};
		},
	});
	/**
	 * The minimap, top-right — the only HUD element that samples the world rather than the store.
	 * Its sources are injected after construction so `index.ts` stays free to build systems in
	 * dependency order. Its terrain is re-decoded by `setMap` at each of the three places a chunk
	 * is populated (here, resume, door transition) rather than by polling the store.
	 */
	const minimapHud = new MinimapHUD();
	minimapHud.setEnemySystem(enemySystem);
	// A tap on the minimap asks for the map; the tick answers it with the same checks as the map key.
	let mapRequestedByTap = false;
	minimapHud.onClick = () => {
		mapRequestedByTap = true;
	};
	minimapHud.setInteractableSystem(interactableSystem);
	minimapHud.setDogSystem(dogSystem);
	minimapHud.setMountedWeaponSystem(mountedWeaponSystem);
	minimapHud.setMap(gameStore.getState().currentMap, chunk?._void === true);

	const inventoryMenu = new InventoryOverlay(input, soundSystem);
	// Lets the menu draw its weapon row as the live HUD bar, bottom-of-screen, instead of a
	// second copy of its own — see InventoryOverlay.weaponMenuState.
	inventoryMenu.setSlotBarHud(hudSlotBar);
	/*
	 * Shown and hidden DIRECTLY, never through `pushOverlay`/`popOverlay` — the same rule the pause
	 * menu follows (see `ScreenManager.setKeyHintsFor`). Popping an overlay reports the screen now in
	 * focus through the change callback, and for anything stacked over live gameplay that screen is
	 * GAME — which runs `resumeGameCallback`, tearing the map down and respawning every enemy. So a
	 * chest is registered for its id and its audio entry, and driven by hand like the pause screen.
	 */
	const chestOverlay = new ChestOverlay(input, soundSystem);
	const mapOverlay = new MapOverlay(input);
	const mapDiscovery = new MapDiscovery(gameStore);
	mapOverlay.setMapDiscovery(mapDiscovery);
	mapOverlay.setEnemySystem(enemySystem);
	mapOverlay.setDogSystem(dogSystem);
	mapOverlay.setInteractableSystem(interactableSystem);
	if (isDebugMode()) {
		mapOverlay.setOnDebugTeleport((mapId) => {
			closeMap();
			travelTo(mapId, null);
		});
	}
	screenManager.register(chestOverlay);
	inventoryMenu.setOnDrop((drops) => {
		const pos = gameStore.getState().playerPosition;
		itemSystem.spawnDropBatch(drops, pos.x + 6, pos.y + 7);
	});

	const interactionPrompt = new InteractionPromptHUD(
		itemSystem,
		interactableSystem,
	);
	interactionPrompt.setPlacingSystem(placingSystem);
	interactionPrompt.setDogSystem(dogSystem);
	interactionPrompt.setMountedWeaponSystem(mountedWeaponSystem);
	interactionPrompt.setSleepSystem(sleepSystem);
	const gameKeyHint = new GameKeyHintHUD();
	gameKeyHint.setPlacingSystem(placingSystem);
	gameKeyHint.setCombatSystem(combatSystem);
	const pickupLog = new PickupLogHUD();
	const mountedWeaponHud = new MountedWeaponHUD();
	itemSystem.setOnPickup((itemId, quantity) =>
		pickupLog.push(itemId, quantity),
	);

	/**
	 * Steps the whole gameplay HUD aside for a full-screen surface, and back afterwards. **The one
	 * place that knows what "the HUD" is**, so a new overlay cannot half-hide it: the inventory and
	 * the chest both go through here, and each had its own copy of this list before — which is how the
	 * chest ended up leaving part of it on screen. Entering or leaving gameplay itself — booting a
	 * run, dying, quitting to the title — goes through here too.
	 *
	 * Nothing is restored on the way back except the two permanent cards — the interaction prompt
	 * decides its own visibility every frame from what is in reach, so forcing it back on would
	 * advertise a prompt for whatever the player happened to be standing next to.
	 *
	 * `keepStatCard` is the inventory's: it hides everything else but leaves the stat card up, in
	 * its values mode — that card, with its numbers, is the inventory's stat readout. Every other
	 * call turns values mode back off, so no exit path (Back, pause, quit) can leave it on.
	 *
	 * `keepSlotBar` is the inventory's too: the menu draws its weapon row as this same bar rather
	 * than a copy of its own (see `InventoryOverlay.setSlotBarHud`), so the bar has to stay up and
	 * lifted over the inventory's backdrop instead of hiding like it does for every other overlay.
	 */
	const setGameplayHudHidden = (
		hidden: boolean,
		keepStatCard = false,
		keepSlotBar = false,
	) => {
		hudSlotBar.setVisible(!hidden || keepSlotBar);
		hudSlotBar.setLifted(hidden && keepSlotBar);
		statHud.setVisible(!hidden || keepStatCard);
		statHud.setShowValues(hidden && keepStatCard);
		minimapHud.setVisible(!hidden);
		gameKeyHint.setVisible(!hidden);
		pickupLog.setVisible(!hidden);
		mountedWeaponHud.setVisible(!hidden);
		transitionSystem.setCardVisible(!hidden);
		if (hidden) interactionPrompt.setVisible(false);
	};

	enterMap(chunk, gameStore.getState().currentMap);
	gameStore.getState().touchSaveTimestamp();

	let inventoryOpen = false;
	let chestOpen = false;
	let mapOpen = false;
	let paused = false;
	const deathWatch = new PlayerDeathWatch();

	/**
	 * Every full-screen story pause — signs, conversations, cutscenes — goes through here. The
	 * loop's only involvement is freezing on `isOpen` and paging on `update()`; the played-once
	 * rule and the input mode belong to the director. See StoryDirector.ts.
	 */
	// A story pause shows only itself: the dialog box's dim would otherwise sit over a HUD that
	// competes with it, and a cutscene is opaque anyway. The director restores the input mode.
	const storyDirector = new StoryDirector(
		dialogUI,
		cutsceneUI,
		input,
		() => setGameplayHudHidden(true),
		() => setGameplayHudHidden(false),
	);

	interactableSystem.setOnDialog((pages) => storyDirector.showSign(pages));

	/**
	 * Acquiring an item that declares a `_cutscene` — a progression item, or a Legendary
	 * weapon — plays its find-it scene. Injected into the store because the moment that counts as
	 * "acquired" is the inventory transfer itself (see `addToInventory`), and the store must not
	 * reach into `ui/`.
	 */
	setItemCutsceneHandler((sceneId) => storyDirector.playCutscene(sceneId));

	/**
	 * Opening a chest. `InteractableSystem` decides *that* a chest was opened (and has already
	 * rolled and persisted its contents by this point); everything here is the screen change, which
	 * is the same one the inventory makes — the world stops, the HUD steps aside, and the arrow keys
	 * belong to a grid. It reuses `InputMode.INVENTORY` for exactly that reason: the key map it
	 * needs is the inventory's, so a fifth mode would be a duplicate.
	 */
	interactableSystem.setOnOpenChest((mapId, chestId, def) => {
		chestOpen = true;
		input.setMode(InputMode.INVENTORY);
		chestOverlay.openChest(mapId, chestId, def);
		chestOverlay.show();
		setGameplayHudHidden(true);
		debugRuntime.log('[DEBUG] screen: gameplay → chest');
	});

	/** Back to gameplay from a chest. The store already holds every transfer, so nothing is saved here. */
	const closeChest = () => {
		if (!chestOpen) return;
		chestOpen = false;
		input.setMode(InputMode.GAMEPLAY);
		chestOverlay.hide();
		setGameplayHudHidden(false);
		debugRuntime.log('[DEBUG] screen: chest → gameplay');
	};

	/**
	 * The world map: the same screen change as the chest — the world stops and the HUD steps aside —
	 * in a mode of its own, since arrows pan and -/+ zoom there rather than walking a grid.
	 */
	const openMap = () => {
		mapOpen = true;
		soundSystem.play(MAP_OPEN_SOUND);
		input.setMode(InputMode.MAP);
		mapOverlay.open();
		setGameplayHudHidden(true);
		debugRuntime.log('[DEBUG] screen: gameplay → map');
	};

	const closeMap = () => {
		if (!mapOpen) return;
		mapOpen = false;
		soundSystem.play(MAP_CLOSE_SOUND);
		input.setMode(InputMode.GAMEPLAY);
		mapOverlay.close();
		setGameplayHudHidden(false);
		debugRuntime.log('[DEBUG] screen: map → gameplay');
	};

	enemySystem.setOnDialogScene((scene) => storyDirector.playDialogScene(scene));
	let frameCount = 0;
	let fpsLastReport = performance.now();

	pauseUI.setOnAction((action: PauseAction) => {
		switch (action) {
			case PauseAction.RESUME:
				paused = false;
				// Pause hides the HUD (see the PAUSE branch in the game loop), so every way *out* of
				// pause back into gameplay has to put it up again — this is the second one.
				setGameplayHudHidden(false);
				input.setMode(InputMode.GAMEPLAY);
				pauseUI.hide();
				break;
			case PauseAction.GUIDE:
				pauseUI.hide();
				guideScreen.setOnBack(() => {
					screenManager.switchTo(ScreenId.PAUSE);
				});
				screenManager.switchTo(ScreenId.GUIDE);
				break;
			case PauseAction.SETTINGS:
				pauseUI.hide();
				settingsScreen.setOnBack(() => {
					screenManager.switchTo(ScreenId.PAUSE);
				});
				screenManager.switchTo(ScreenId.SETTINGS);
				break;
			case PauseAction.QUIT:
				paused = false;
				closeChest();
				closeMap();
				inventoryOpen = false;
				inventoryMenu.close();
				pauseUI.hide();
				setGameplayHudHidden(true);
				musicSystem.stopAll();
				screenManager.switchTo(ScreenId.TITLE);
				break;
		}
	});

	deathUI.setOnMainMenu(() => {
		deathWatch.reset();
		deathUI.hide();
		playerSystem.setVisible(true);
		enemySystem.setPlayerDead(false);
		setGameplayHudHidden(true);
		musicSystem.stopAll();
		// Before clearSave, and that order is load-bearing: `clearAll` flushes every live boss's
		// health into the store (its "leaving the map" write point), so clearing the save first
		// would see that write land afterwards and resurrect the bar the reset just wiped.
		enemySystem.clearAll();
		// Same ordering reason: `clearAll` flushes the batch of drops the death itself queued
		// (`dropPlayerItems`), so leaving it until the resume would land those records in the
		// *fresh* save and litter a new game with the last one's loot.
		itemSystem.clearAll();
		gameStore.getState().clearSave();
		resetCamouflage();
		// clearSave already drops the buffs; this writes the now-empty set back so the save on disk
		// agrees with the runtime one.
		resetPlayerBuffs();
		screenManager.switchTo(ScreenId.TITLE);
	});

	resumeGameCallback = async () => {
		paused = false;
		deathWatch.reset();
		playerSystem.setVisible(true);
		input.setMode(InputMode.GAMEPLAY);
		setGameplayHudHidden(false);

		// Reload the current map from state (handles clearSave resetting to spawn map)
		const state = gameStore.getState();
		interactableSystem.clearAll();
		enemySystem.clearAll();
		dogSystem.clearAll();
		rodentSystem.clearAll();
		crowSystem.clearAll();
		batSystem.clearAll();
		deerSystem.clearAll();
		combatSystem.clearAll();
		mountedWeaponSystem.clearAll();
		sleepSystem.clearAll();
		worldEffectSystem.clearAll();
		itemSystem.clearAll();
		placingSystem.clearAll();
		throwableSystem.clearAll();
		bloodSystem.clearAll();
		damageNumbers.clearAll();
		worldTooltipSystem.clear();
		pickupLog.clear();
		dustSystem.clearAll();
		particleSystem.clearAll();
		deathAnimationSystem.clearAll();
		tileCulling.clear();
		lighting.clear();
		voidDarkness.clear();
		effectsLayer.removeChildren();

		const newChunk = await mapSystem.loadChunk(state.currentMap);
		if (newChunk?.streamed) {
			await mapSystem.streamAround(
				Math.floor(state.playerPosition.x / TILE_SIZE),
				Math.floor(state.playerPosition.y / TILE_SIZE),
			);
		}
		if (newChunk) {
			tileCulling.setChunk(
				newChunk,
				groundLayer,
				wallLayer,
				decorationsLayer,
				entityLayer,
			);
			lighting.setMap(lightSourceFor(newChunk));
			voidDarkness.setMap(newChunk._void === true);
			// Same as boot and door transitions — without it, a resume that lands on a
			// different map (Quit → New Game → resume) would collide against the old chunk.
			collisionWorld.setActiveChunk(newChunk);
			redrawDebugTileColliders(newChunk);
			if (newChunk.interactables) {
				interactableSystem.spawnForChunk(
					newChunk.id,
					newChunk.interactables,
					newChunk.difficulty,
				);
			}
			minimapHud.setMap(newChunk.id, newChunk._void === true);
			placingSystem.spawnForChunk(newChunk.id);
			itemSystem.spawnForChunk(newChunk.id);
			const savedMobs = roomMobs.restoreFor(newChunk.id);
			enemySystem.spawnForChunk(newChunk, savedMobs);
			dogSystem.spawnForChunk(newChunk, savedMobs);
			rodentSystem.spawnForChunk(newChunk, savedMobs);
			crowSystem.spawnForChunk(newChunk, savedMobs);
			batSystem.spawnForChunk(newChunk, savedMobs);
			deerSystem.spawnForChunk(newChunk, savedMobs);
			mountedWeaponSystem.spawnForChunk(newChunk);
			sleepSystem.spawnForChunk(newChunk);
			worldEffectSystem.spawnForChunk(newChunk);
			playerSystem.setIndoor(newChunk.indoor === true);
			musicSystem.setAmbience(newChunk);
			camera.follow(player.centerX, player.centerY);
			syncCameraTransform();
			tileCulling.update(camera);
		}
		enterMap(newChunk, state.currentMap);
		gameStore.getState().touchSaveTimestamp();
	};

	/** Entering a map: a room is entered whole, the overworld one area at a time (`trackOverworld`). */
	function enterMap(entered: MapChunk | null | undefined, mapId: string) {
		if (!entered?.streamed) {
			weatherRuntime.setAllowed(null); // a room has no biome: the scheduled weather shows (never indoors)
			enterRoom(mapId);
		}
	}

	/** Ticks since the walk-in location card last showed; see `AREA_CARD_COOLDOWN_TICKS`. Counted in `simulate`, so a paused game holds it. */
	let ticksSinceAreaCard = AREA_CARD_COOLDOWN_TICKS;

	/**
	 * The player has walked (or arrived) into an overworld area: records it as the area they are in,
	 * enters it, and shows its name and danger level. Gated on the store's `lastAreaId`, which is
	 * persisted, so a reload or a door back into the same area does not announce it twice; leaving
	 * an area (`null`) is recorded too, so walking back in announces it again. `announce` is false
	 * on arrival through a door, where the transition's own card already names the area.
	 */
	function enterOverworldArea(area: OverworldArea | null, announce = true) {
		const store = gameStore.getState();
		if ((area?.id ?? null) === store.lastAreaId) return;
		store.setLastArea(area?.id ?? null);
		if (!area) return;
		enterRoom(area.id);
		if (!announce) return;
		// Pacing a player back and forth over an area's edge would flash the card every crossing.
		if (ticksSinceAreaCard < AREA_CARD_COOLDOWN_TICKS) return;
		ticksSinceAreaCard = 0;
		transitionSystem.announce(area.name, area.difficulty);
	}

	/** Each frame on the overworld: streams chunks in round the player, keeps the ambient effects and the weather of where they stand running, and enters the area they walk into. */
	function trackOverworld(tileX: number, tileY: number) {
		mapSystem.overworld.update(tileX, tileY);
		const area = mapSystem.overworld.areaAt(tileX, tileY);
		const biome = mapSystem.overworld.biomeAt(tileX, tileY);
		refreshPlayerAmbient(ambientEffectsAt(area?.id ?? null, biome));
		weatherRuntime.setAllowed(weatherAllowedIn(biome));
		enterOverworldArea(area);
	}

	/**
	 * Fades to a new chunk and populates it — the door path, and the map's debug-mode pin
	 * teleport. `fromMap` picks the destination's door back to arrive on; null lands on its spawn.
	 */
	function travelTo(destination: string, fromMap: string | null) {
		transitionSystem.transition(
			destination,
			() => {
				// The one last snapshot of the room being left, before its mobs are torn down.
				roomMobs.capture(gameStore.getState().currentMap);
				interactableSystem.clearAll();
				enemySystem.clearAll();
				dogSystem.clearAll();
				rodentSystem.clearAll();
				crowSystem.clearAll();
				batSystem.clearAll();
				deerSystem.clearAll();
				combatSystem.clearAll();
				mountedWeaponSystem.clearAll();
				sleepSystem.clearAll();
				itemSystem.clearAll();
				placingSystem.clearAll();
				throwableSystem.clearAll();
				bloodSystem.clearAll();
				damageNumbers.clearAll();
				dustSystem.clearAll();
				particleSystem.clearAll();
				deathAnimationSystem.clearAll();
				worldEffectSystem.clearAll();
				worldTooltipSystem.clear();
				tileCulling.clear();
				lighting.clear();
				voidDarkness.clear();
				effectsLayer.removeChildren();
			},
			async (mapId) => {
				const newChunk = await mapSystem.loadChunk(mapId);
				if (!newChunk) return undefined;
				if (newChunk.streamed) {
					const at = arrivalTile(newChunk, fromMap);
					await mapSystem.streamAround(at.x, at.y);
				}
				tileCulling.setChunk(
					newChunk,
					groundLayer,
					wallLayer,
					decorationsLayer,
					entityLayer,
				);
				lighting.setMap(lightSourceFor(newChunk));
				voidDarkness.setMap(newChunk._void === true);
				collisionWorld.setActiveChunk(newChunk);
				redrawDebugTileColliders(newChunk);
				if (newChunk.interactables) {
					interactableSystem.spawnForChunk(
						newChunk.id,
						newChunk.interactables,
						newChunk.difficulty,
						fromMap,
					);
				}
				minimapHud.setMap(newChunk.id, newChunk._void === true);
				placingSystem.spawnForChunk(newChunk.id);
				itemSystem.spawnForChunk(newChunk.id);
				// The player moves first: every actor spawn measures its safety radius from the
				// player and refreshes the body lists from their box, so spawning before this
				// placed the first wave against the OLD map's player position. They land beside the new
				// map's door back to the old one, on the side it faces (or the nearest open tile beside a
				// hatch or hole), else on its spawn — see `arrivalTile`.
				const solid = mapSystem.getSolidGrid(newChunk);
				const arrival = arrivalTile(
					newChunk,
					fromMap,
					(x, y) => solid[y * newChunk.width + x] !== 1,
				);
				gameStore.getState().updatePosition({
					x: arrival.x * TILE_SIZE,
					y: arrival.y * TILE_SIZE,
				});
				// Facing into the map, away from the door they came through. Presentation state on the
				// façade (`Entity.direction`), not the save — the next step overrides it as ever.
				if (arrival.facing) player.direction = arrival.facing;
				// A direction held through the door would walk them straight back into the one they came out of.
				input.suppressHeld();
				const savedMobs = roomMobs.restoreFor(newChunk.id);
				enemySystem.spawnForChunk(
					newChunk,
					savedMobs,
					newChunk.indoor === true && roomMobs.isPrewarmed(newChunk.id),
				);
				// As if the room had started spawning when the player hit the door, not at black.
				enemySystem.advanceEmergence(TRANSITION_TO_FADE_IN_MS / 1000);
				dogSystem.spawnForChunk(newChunk, savedMobs);
				rodentSystem.spawnForChunk(newChunk, savedMobs);
				crowSystem.spawnForChunk(newChunk, savedMobs);
				batSystem.spawnForChunk(newChunk, savedMobs);
				deerSystem.spawnForChunk(newChunk, savedMobs);
				mountedWeaponSystem.spawnForChunk(newChunk);
				sleepSystem.spawnForChunk(newChunk);
				worldEffectSystem.spawnForChunk(newChunk);
				playerSystem.setIndoor(newChunk.indoor === true);
				musicSystem.setAmbience(newChunk);
				gameStore.getState().setCurrentMap(newChunk.id);
				enterMap(newChunk, newChunk.id);
				// Arriving on the overworld lands in an area (or between them): the card names that
				// area, not the world, and `trackOverworld` then sees it as already entered.
				const area = newChunk.streamed
					? mapSystem.overworld.areaAt(arrival.x, arrival.y)
					: null;
				if (newChunk.streamed) enterOverworldArea(area, false);
				// Discovers the door walked through and the one back, for the map markers. A debug
				// teleport (`fromMap` null) came through no door.
				if (fromMap)
					gameStore.getState().markPassageTraversed(fromMap, newChunk.id);
				debugRuntime.log(
					`[DEBUG] map transition: ${fromMap} → ${newChunk.id} arrival tile:(${arrival.x},${arrival.y})`,
				);
				camera.follow(
					arrival.x * TILE_SIZE + PLAYER_STATS.hitboxW / 2,
					arrival.y * TILE_SIZE + PLAYER_STATS.hitboxH / 2,
				);
				// entityLayer/tooltipLayer sit on the stage and mirror worldContainer's
				// transform by hand. The loop's sync is skipped while `transitioning`, so
				// without this the depth-sorted wall tiles, interactables and the player
				// draw at the OLD camera offset for the whole fade-in and then snap.
				syncCameraTransform();
				tileCulling.update(camera);
				return {
					name: area?.name ?? newChunk.name,
					difficulty: area?.difficulty ?? newChunk.difficulty,
					cutscene: newChunk.cutscene,
					indoor: newChunk.indoor === true,
				};
			},
			async (info) => {
				if (info?.cutscene)
					await storyDirector.playCutsceneAndWait(info.cutscene);
			},
		);
	}

	/** AABB test of the player against a door's tile rectangle, used to trigger map transitions. */
	function playerOverlapsDoor(door: TransitionZone): boolean {
		const { x, y } = gameStore.getState().playerPosition;
		return overlapsZone(
			{ x, y, width: PLAYER_STATS.hitboxW, height: PLAYER_STATS.hitboxH },
			door,
			TILE_SIZE,
		);
	}

	/** Drops the player's items, hides them, and shows the death screen. Called once per death, via `deathWatch`. */
	function handleDeath() {
		mountedWeaponSystem.dismount();
		// Power-ups die with the player, like camouflage: they are a transient status, and carrying a
		// half-spent energy drink through a respawn would be a stranger outcome than losing it.
		resetPlayerBuffs();
		itemSystem.dropPlayerItems();
		// Spawned before the live sprite is hidden, so the corpse takes over from the exact
		// position and facing the player died in.
		deathAnimationSystem.play(player);
		soundSystem.play(PLAYER_SOUNDS.deathSound);
		if (gameStore.getState().musicEnabled) soundSystem.play(DEATH_STING);
		playerSystem.setVisible(false);
		enemySystem.setPlayerDead(true);
		setGameplayHudHidden(true);
		deathUI.show();
	}

	// The effect sheets started further up. Awaiting them here rather than at each construction
	// is what let the three loads overlap the wiring in between.
	progress.begin(BootPhase.EFFECTS);
	await Promise.all(effectAssetsReady);
	progress.complete();

	// Dismiss boot loading overlay, then show the HUD.
	//
	// A boot that finishes inside the 120ms fade-in leaves that animation still running, and a
	// running animation outranks #loading-screen's own opacity transition — so `hidden` would be
	// ignored until the fade-in ended and the overlay would snap to fully opaque for a frame
	// first, which is the flash this was meant to remove. Pinning the opacity it has reached
	// right now, and dropping the class, hands the fade-out a correct starting point.
	touchStick.setLoading(false);
	if (scriptDriven) {
		// No fade: a recorder's first frame is already the game.
		bootOverlay.remove();
	} else {
		bootOverlay.style.opacity = getComputedStyle(bootOverlay).opacity;
		bootOverlay.classList.remove('ui-screen');
		// Two frames, not one: the pinned value has to be *rendered* before it changes, or the
		// browser folds the pin and the 0 into one style recalculation and the fade-out becomes an
		// instant jump. Measured — one frame jumps, two frames ease.
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				// `hidden` is still what kills pointer-events, but the fade itself is driven by the inline
				// opacity. Clearing it instead of setting 0 would hand the transition `hidden`'s own 0 in
				// the same recalculation, which is the jump described above.
				bootOverlay.classList.add('hidden');
				bootOverlay.style.opacity = '0';
			}),
		);
		setTimeout(() => bootOverlay.remove(), LOADING_SCREEN_FADE_MS);
	}

	// Decide this before exposing gameplay. `playCutscene` is synchronous, so a first-entry scene
	// is already active before the browser can paint a gameplay frame; completed scenes simply
	// return false and gameplay starts normally.
	// A scene interrupted by a refresh takes priority over the map's own first-entry scene: it was
	// already on screen, and for a progression item's unlock it is the only time it will ever play.
	// `playCutscene` re-checks `isSceneComplete` itself, so a stale pending id — one written by a
	// build that died before clearing it — is refused here rather than replaying forever.
	const pendingSceneId = gameStore.getState()
		.pendingSceneId as StorySceneId | null;
	const resumedCutscene = pendingSceneId
		? storyDirector.playCutscene(pendingSceneId)
		: false;
	// Refused — already complete, or a dialog scene rather than a cutscene (a boss taunt retriggers
	// on proximity and needs no resume). Drop the id so the check doesn't run again every boot.
	if (pendingSceneId && !resumedCutscene)
		gameStore.getState().setPendingScene(null);
	// TODO: re-enable commentary — intro cutscene disabled temporarily
	// const initialCutsceneOpened = resumedCutscene || (chunk?.cutscene
	//   ? storyDirector.playCutscene(chunk.cutscene)
	//   : false);
	const initialCutsceneOpened = resumedCutscene;
	// Only when no scene opened — an open one has already stepped the HUD aside, and its close
	// brings it back.
	if (!initialCutsceneOpened) {
		setGameplayHudHidden(false);
		input.setMode(InputMode.GAMEPLAY);
	}

	/**
	 * Which surface owns the controller, for the AI contract. One precedence, so the observation and
	 * the menu events can't disagree about what is open.
	 */
	const currentSurface = (): MenuSurface => {
		if (deathWatch.isDead) return MenuSurface.DEAD;
		if (paused) return MenuSurface.PAUSE;
		if (storyDirector.isOpen) return MenuSurface.DIALOG;
		if (chestOpen) return MenuSurface.CHEST;
		if (mapOpen) return MenuSurface.MAP;
		if (inventoryOpen) return MenuSurface.INVENTORY;
		if (placingSystem.isActive()) return MenuSurface.BUILD;
		if (input.getMode() === InputMode.MOUNTED) return MenuSurface.MOUNTED;
		return MenuSurface.NONE;
	};

	/**
	 * Emits `menu_closed`/`menu_opened` whenever the surface changed this iteration. Diffed here,
	 * once per iteration, rather than at each open and close site, so no path in or out is missed.
	 */
	let lastSurface = MenuSurface.NONE;
	const trackMenuSurface = () => {
		const surface = currentSurface();
		if (surface === lastSurface) return;
		if (lastSurface !== MenuSurface.NONE)
			emit(ContractEventType.MENU_CLOSED, { surface: lastSurface });
		if (surface !== MenuSurface.NONE)
			emit(ContractEventType.MENU_OPENED, { surface });
		lastSurface = surface;
	};

	/** The open surface's cursor, for the observation. */
	const observedMenu = (): ObservedMenu => {
		const surface = currentSurface();
		const none: ObservedMenu = {
			surface,
			cursorRegion: MenuCursorRegion.NONE,
			cursorRow: -1,
			cursorCol: -1,
			cursorSlot: -1,
			subMode: InventorySubMode.NONE,
			tab: -1,
		};
		switch (surface) {
			case MenuSurface.INVENTORY: {
				const c = inventoryMenu.getObservedCursor();
				return {
					surface,
					cursorRegion: c.region,
					cursorRow: c.row,
					cursorCol: c.col,
					cursorSlot: c.storeIndex,
					subMode: c.subMode,
					tab: c.tab,
				};
			}
			case MenuSurface.CHEST: {
				const c = chestOverlay.getObservedCursor();
				return {
					...none,
					cursorRegion: c.region,
					cursorRow: c.row,
					cursorCol: c.col,
				};
			}
			case MenuSurface.PAUSE:
				return {
					...none,
					cursorRegion: MenuCursorRegion.LIST,
					cursorRow: pauseUI.getCursor(),
					cursorCol: 0,
				};
			case MenuSurface.DEAD:
				return {
					...none,
					cursorRegion: MenuCursorRegion.LIST,
					cursorRow: 0,
					cursorCol: 0,
				};
			default:
				return none;
		}
	};

	const observationSource = new ObservationSource({
		input,
		mapSystem,
		collisionWorld,
		playerSystem,
		enemySystem,
		dogSystem,
		deerSystem,
		rodentSystem,
		crowSystem,
		batSystem,
		itemSystem,
		interactableSystem,
		placingSystem,
		sleepSystem,
		mountedWeaponSystem,
		menu: observedMenu,
		isDead: () => deathWatch.isDead,
	});
	/** While attached, its frames replace human input (`AgentBridge.select`). */
	const agentBridge = new AgentBridge();

	/**
	 * This iteration's controller frame: every human source merged, unless the bridge is attached.
	 * Both human sources are sampled either way, so a tap made during an AI run can't surface the
	 * moment it detaches.
	 */
	const nextControllerFrame = () =>
		agentBridge.select(
			mergeFrames(
				mergeFrames(
					mergeFrames(nativeFrames.frame(), touchStick.frame()),
					keyboardFrames.sample(),
				),
				gamepadInput.readFrame(),
			),
		);

	/**
	 * One tick of game logic, at exactly `SIM_DT`. Each tick takes exactly one path depending on
	 * the current mode, and most modes early-return: death, pause, map, dialog, and transitions
	 * each run only what they need and skip gameplay entirely. Only the final branch ticks the
	 * full simulation, and only it advances world time (`advanceWorldTime`).
	 */
	function simulate() {
		beginFrame();
		// This iteration's controller frame, before anything reads input. The in-game DOM menus
		// (pause, death, a confirm prompt) are driven from it here too — the moment a window keydown
		// used to reach them.
		const preGame = PRE_GAME_SCREENS.has(screenManager.getActive());
		setFrameInputLive(!preGame);
		input.setAnalogMove(touchStick.vector());
		input.setFrame(preGame ? EMPTY_FRAME : nextControllerFrame());
		if (!preGame) pumpMenuNavigation(input);
		// Tick-timed presentation that runs whatever the mode, as its wall-clock timers used to: the
		// door fade and its waits, and the floating heal numbers.
		transitionSystem.update();
		if (ticksSinceAreaCard < AREA_CARD_COOLDOWN_TICKS) ticksSinceAreaCard++;
		updateHealPopups(SIM_DT);

		// Re-merge the dynamic collider sources for this frame. Must run before any system
		// resolves movement, pathfinds, or casts a line of sight.
		collisionWorld.refresh();
		// If we're on a non-game screen (perhaps one a menu press just opened), keep the loop alive
		// but skip everything
		if (PRE_GAME_SCREENS.has(screenManager.getActive())) {
			input.clearJustPressed();
			return;
		}

		// Death check
		if (
			deathWatch.check(
				gameStore.getState().health,
				enemySystem.lastPlayerDamageSource,
			)
		) {
			handleDeath();
		}

		// Single choke point for roll cancellation: anything that isn't live gameplay ends an
		// in-progress roll, so a mode added later can't leave a roll running across the gap
		// where its branch early-returns before playerSystem.update(). The player keeps
		// whatever position the roll reached — no rewind, no snap to a tile.
		if (
			deathWatch.isDead ||
			paused ||
			inventoryOpen ||
			chestOpen ||
			mapOpen ||
			storyDirector.isOpen ||
			transitionSystem.transitioning ||
			placingSystem.isActive() ||
			!input.isGameplayMode()
		) {
			playerSystem.cancelRoll();
			// Same reasoning as the roll: a freeze belongs to live gameplay only, so anything that
			// isn't live gameplay ends it here rather than letting it thaw into a later frame.
			hitStop.clear();
		}

		if (deathWatch.isDead) {
			enemySystem.update(SIM_DT);
			dogSystem.update(SIM_DT);
			rodentSystem.update(SIM_DT);
			crowSystem.update(SIM_DT);
			batSystem.update(SIM_DT);
			deerSystem.update(SIM_DT);
			bloodSystem.update(SIM_DT);
			dustSystem.update(SIM_DT);
			particleSystem.update(SIM_DT);
			// Kept ticking while dead: the player's own death animation plays over the death screen.
			deathAnimationSystem.update(SIM_DT);
			// Or the death screen would render un-graded.
			lighting.update(SIM_DT);
			voidDarkness.update(
				player.centerX,
				player.centerY,
				gameStore.getState().getVoidLightItem(),
			);
			tileCulling.animate(SIM_DT);
			camera.updateShake(SIM_DT);
			tileCulling.update(camera);
			syncCameraTransform();
			input.clearJustPressed();
			return;
		}

		// No pause in a script-driven run: its Quit leads to the title screen, which a driver has no
		// way back out of. PLUS still zooms the map, which reads its own action.
		if (!scriptDriven && input.justPressed(Action.PAUSE)) {
			paused = !paused;
			if (paused) {
				closeChest();
				closeMap();
				if (inventoryOpen) {
					inventoryOpen = false;
					soundSystem.play(INVENTORY_CLOSE_SOUND);
					inventoryMenu.close();
				}
				// The pause menu draws *over* the HUD rather than replacing it, so before the radar it
				// never needed clearing. But a latched radar left on screen behind a menu is a frozen
				// readout the player can study at leisure, which is the one thing the sweep exists to
				// deny — so pause now steps the whole HUD aside like any other full-screen surface.
				setGameplayHudHidden(true);
				input.setMode(InputMode.PAUSE);
				pauseUI.show();
			} else {
				setGameplayHudHidden(false);
				input.setMode(InputMode.GAMEPLAY);
				pauseUI.hide();
			}
			debugRuntime.log(
				`[DEBUG] screen: ${paused ? 'gameplay → pause' : 'pause → gameplay'}`,
			);
			input.clearJustPressed();
			return;
		}

		if (paused) {
			input.clearJustPressed();
			return;
		}

		if (storyDirector.isOpen) {
			storyDirector.update();
			input.clearJustPressed();
			return;
		}

		if (transitionSystem.transitioning) {
			input.clearJustPressed();
			return;
		}

		/*
		 * The chest overlay owns the frame while it is up — no world simulation, and the inventory
		 * can't be opened over it. Placed above the inventory's own branch so its BACK press is
		 * claimed here rather than falling through to a menu that isn't open.
		 */
		if (chestOpen) {
			if (input.justPressed(Action.BACK)) closeChest();
			else chestOverlay.update(SIM_DT);
			input.clearJustPressed();
			return;
		}

		// The map owns the frame while it is up, like the chest above.
		if (mapOpen) {
			if (input.justPressed(Action.BACK)) closeMap();
			else mapOverlay.update(SIM_DT);
			input.clearJustPressed();
			return;
		}

		// MAP_OPEN is bound in GAMEPLAY mode only, so it can't fire over the inventory or build mode's
		// own keys — but build mode is still live gameplay, and the map shouldn't open over it.
		const tappedMap =
			mapRequestedByTap && input.getMode() === InputMode.GAMEPLAY;
		mapRequestedByTap = false;
		if (
			(input.justPressed(Action.MAP_OPEN) || tappedMap) &&
			!inventoryOpen &&
			!placingSystem.isActive()
		) {
			openMap();
			input.clearJustPressed();
			return;
		}

		if (input.justPressed(Action.INVENTORY_OPEN) && !inventoryOpen) {
			inventoryOpen = true;
			soundSystem.play(INVENTORY_OPEN_SOUND);
			input.setMode(InputMode.INVENTORY);
			inventoryMenu.open();
			setGameplayHudHidden(true, true, true);
			debugRuntime.log('[DEBUG] screen: gameplay → inventory');
		}

		// The menu claims the Back press while it is in one of its action modes, so stepping back
		// out of an item action or a slot selection doesn't also tear the whole inventory down.
		if (
			inventoryOpen &&
			input.justPressed(Action.BACK) &&
			!inventoryMenu.tryCancelMode()
		) {
			inventoryOpen = false;
			soundSystem.play(INVENTORY_CLOSE_SOUND);
			input.setMode(InputMode.GAMEPLAY);
			inventoryMenu.close();
			setGameplayHudHidden(false);
			debugRuntime.log('[DEBUG] screen: inventory → gameplay');
		}

		if (inventoryOpen) {
			inventoryMenu.update(SIM_DT);
			hudSlotBar.update();
			statHud.update(SIM_DT);
		} else {
			// Hit-stop: the world holds still for a few frames after the player is hit, but the
			// camera keeps shaking — a fully frozen screen reads as a stutter, not as an impact.
			// Placed at the top of this branch, so the freeze covers the whole simulation and
			// cannot be reached by the branches above, which have already returned.
			if (hitStop.consume(SIM_DT)) {
				camera.updateShake(SIM_DT);
				tileCulling.update(camera);
				syncCameraTransform();
				input.clearJustPressed();
				return;
			}

			// The t0..t6 stamps feed the [PERF] line below, which only prints when the
			// overlay is on — so skip the clock reads entirely when it's off.
			const perf = debugRuntime.overlayEnabled;
			const stamp = () => (perf ? performance.now() : 0);
			const t0 = stamp();
			placingSystem.update(SIM_DT);
			if (placingSystem.isActive()) {
				interactionPrompt.update();
				gameKeyHint.update(interactionPrompt.getActivePrompt());
				worldTooltipSystem.update(SIM_DT);
				hudSlotBar.update();
				statHud.update(SIM_DT);
				input.clearJustPressed();
				return;
			}
			if (input.justPressed(Action.ATTACK) && placingSystem.tryCutBarbwire()) {
				input.clearJustPressed();
				return;
			}
			if (sleepSystem.trySleep()) {
				input.clearJustPressed();
				return;
			}
			// The world simulates this tick — the only ticks the contract counts, and the world clock.
			advanceWorldTime();
			combatSystem.update(SIM_DT);
			throwableSystem.update(SIM_DT);
			damageNumbers.update(SIM_DT);
			bloodSystem.update(SIM_DT);
			dustSystem.update(SIM_DT);
			particleSystem.update(SIM_DT);
			deathAnimationSystem.update(SIM_DT);
			const t1 = stamp();
			interactableSystem.update();
			const t2 = stamp();
			// Before the player: a mounted gun sets the gunner's facing for this frame's sprite.
			mountedWeaponSystem.update(SIM_DT);
			sleepSystem.update();
			playerSystem.setAttacking(combatSystem.playerIsAttacking);
			playerSystem.setLockOnPoint(combatSystem.getLockOnPoint());
			playerSystem.update(SIM_DT);
			const t3 = stamp();
			enemySystem.update(SIM_DT);
			dogSystem.update(SIM_DT);
			rodentSystem.update(SIM_DT);
			crowSystem.update(SIM_DT);
			batSystem.update(SIM_DT);
			deerSystem.update(SIM_DT);
			roomMobs.update(gameStore.getState().currentMap);
			// After every mover has stepped, so the observation's velocities describe this tick.
			observationSource.trackMotion(SIM_DT);
			const t4 = stamp();
			itemSystem.update(SIM_DT);
			pickupLog.update(SIM_DT);
			mountedWeaponHud.setWeaponName(mountedWeaponSystem.getMountedName());
			interactionPrompt.update();
			gameKeyHint.update(interactionPrompt.getActivePrompt());
			// After playerSystem and itemSystem so the tooltip re-anchors to this frame's
			// player and loot positions, and after the driver so a new prompt shows the same frame.
			worldTooltipSystem.update(SIM_DT);
			const t5 = stamp();
			hudSlotBar.update();
			statHud.update(SIM_DT);
			// Only ticked here, in the live-gameplay branch: build mode, the inventory, a chest and
			// hit-stop all return before this point, which is what freezes the radar sweep with no
			// pause flag reaching MinimapHUD. After the actor systems, so it samples this frame.
			minimapHud.update(SIM_DT);
			// The full-screen map's fog of war — here for the same reason: only live play uncovers it.
			mapDiscovery.update(
				gameStore.getState().currentMap,
				player.centerX,
				player.centerY,
			);
			const t6 = stamp();

			frameCount++;
			if (debugRuntime.overlayEnabled) {
				const now2 = performance.now();
				if (now2 - fpsLastReport >= PERF_REPORT_INTERVAL_MS) {
					const tps = frameCount / ((now2 - fpsLastReport) / 1000);
					console.log(
						`[PERF] TPS=${tps.toFixed(1)} | combat=${(t1 - t0).toFixed(2)} interact=${(t2 - t1).toFixed(2)} player=${(t3 - t2).toFixed(2)} enemy=${(t4 - t3).toFixed(2)} item=${(t5 - t4).toFixed(2)} hud=${(t6 - t5).toFixed(2)} logic=${(t6 - t0).toFixed(2)}ms | sprites=${worldContainer.children.length}`,
					);
					frameCount = 0;
					fpsLastReport = now2;
				}
			}

			// Ticked only here and in the death branch, so every menu, cutscene and transition
			// freezes the clock with no pause flag reaching LightingSystem.
			lighting.update(SIM_DT);
			voidDarkness.update(
				player.centerX,
				player.centerY,
				gameStore.getState().getVoidLightItem(),
			);
			weatherSystem.update();
			tileCulling.animate(SIM_DT);
			// After the player and camera moved, so the cull reads this frame's view.
			worldEffectSystem.update(SIM_DT);
			camera.updateShake(SIM_DT);
			tileCulling.update(camera);
			syncCameraTransform();
			if (mapSystem.getChunk(gameStore.getState().currentMap)?.streamed) {
				trackOverworld(
					Math.floor(player.centerX / TILE_SIZE),
					Math.floor(player.centerY / TILE_SIZE),
				);
			}

			const openedDoors = interactableSystem.getOpenedDoorsWithDestination();
			for (const door of openedDoors) {
				if (playerOverlapsDoor(door)) {
					// Read now: the store's `currentMap` is still the map being left.
					travelTo(door.destination, gameStore.getState().currentMap);
					break;
				}
			}
		}

		input.clearJustPressed();
	}

	/**
	 * One tick: the logic itself, then what it told the contract — the menu surface it ended on,
	 * and the events it emitted, handed to the bridge (dropped when none is attached). Nothing else
	 * advances game time.
	 */
	function runTick() {
		simulate();
		trackMenuSurface();
		agentBridge.record(drainEvents());
	}

	/** Once per displayed frame: the debug readout of the ticks since the last one, then the draw. */
	function renderFrame(now: number) {
		// Read the collider tally of the ticks since the last frame into the HUD, then zero it so
		// the next frame's per-entity broadphase queries accumulate cleanly.
		DebugHUD.update(now);
		resetColliderCounter();
		renderer.render();
	}

	/**
	 * The browser driver: banks each animation frame's wall-clock gap and runs the whole ticks it
	 * buys (see FixedStep.ts), then draws. The pad is latched every frame, since a fast display
	 * can show several frames between two ticks. A script-driven run only has it while
	 * `debug.time.realtime(true)` is on; turning that off ends the chain at the next frame.
	 */
	let clock = new FixedStepClock();
	let realtime = !scriptDriven;
	function browserFrame(now: number) {
		if (!realtime) return;
		gamepadInput.latch();
		const ticks = clock.advance(now);
		for (let i = 0; i < ticks; i++) runTick();
		renderFrame(now);
		requestAnimationFrame(browserFrame);
	}

	/** The bridge's `tick(n)`: the only clock a script-driven run has. */
	const tick = (n: number, options: { render?: boolean } = {}): TickResult => {
		if (realtime)
			throw new Error(
				'tick(n): the browser loop is running (debug.time.realtime(true)); turn it off first',
			);
		if (!Number.isInteger(n) || n < 1)
			throw new Error(`tick(n): n must be a positive integer, got ${n}`);
		for (let i = 0; i < n; i++) runTick();
		if (options.render !== false) renderFrame(performance.now());
		const observation = observationSource.observe();
		return {
			observation,
			events: agentBridge.drainEvents(),
			done: observation.done,
		};
	};
	if (agentHandle)
		Object.assign(
			agentHandle,
			buildHandle(
				[
					...coreCommands({
						bridge: agentBridge,
						ready: () => booted,
						observe: () => observationSource.observe(),
						tick,
					}),
					// A compile-time false outside the dev server, so a release bundle drops debug.* entirely.
					...(LLM_MODE_AVAILABLE
						? debugCommands({
								bridge: agentBridge,
								tick,
								realtime: {
									get: () => realtime,
									set: (on) => {
										if (on === realtime) return;
										realtime = on;
										if (on) {
											clock = new FixedStepClock();
											requestAnimationFrame(browserFrame);
										}
									},
								},
								travel: (mapId) => travelTo(mapId, null),
								transitionSettled: () => transitionSystem.settled,
								snapCamera: () => {
									camera.follow(player.centerX, player.centerY);
									syncCameraTransform();
								},
								enemySystem,
								map: () => {
									const chunk = collisionWorld.chunk;
									if (!chunk) return null;
									return {
										id: chunk.id,
										name: chunk.name ?? null,
										width: chunk.width,
										height: chunk.height,
										indoor: chunk.indoor === true,
										spawn: { x: chunk.spawnX, y: chunk.spawnY },
										interactables: (chunk.interactables ?? []).map((i) => ({
											id: i.id,
											type: i.type,
											x: i.x,
											y: i.y,
											width: i.width ?? 1,
											height: i.height ?? 1,
											destination: i.destination ?? null,
										})),
										tileAt: observationSource.tileLookup(),
									};
								},
								internals: {
									gameStore,
									globalStore,
									debugRuntime,
									lightingRuntime,
									weatherRuntime,
									player,
									camera,
									lighting,
									enemySystem,
									animationSystem,
									crowSystem,
									batSystem,
									deerSystem,
									itemSystem,
									mountedWeaponSystem,
									particleSystem,
									throwableSystem,
								},
							})
						: []),
				],
				runMode,
			),
		);

	// Every layer and system that bakes in the zoom is re-synced here. Order matters:
	// the scale must be recomputed before the camera viewport is derived from it.
	viewport.onScaleChange((scale) => {
		worldContainer.scale.set(scale);
		entityLayer.scale.set(scale);
		tooltipLayer.scale.set(scale);
		aimLayer.scale.set(scale);
		playerSystem.setScale(scale);
		lighting.setScale(scale);
		voidDarkness.setScale(scale);
		// Static per-chunk debug collider outlines still reflect the old zoom until the next
		// chunk load. Left alone deliberately: they're dev-only, and forcing a rebuild here
		// would mean a second entry point into debugRuntime beyond setOverlay.
	});

	window.addEventListener('resize', () => {
		renderer.resize();
		lighting.resize(renderer.app.screen.width, renderer.app.screen.height);
		voidDarkness.resize(renderer.app.screen.width);
		viewport.recompute(renderer.app.screen.width, renderer.app.screen.height);
		camera.viewportWidth = renderer.app.screen.width / viewport.scale;
		camera.viewportHeight = renderer.app.screen.height / viewport.scale;
	});

	if (scriptDriven) {
		// Frames from the bridge only, from the first tick, so no human input reaches the run.
		agentBridge.attach();
	} else {
		requestAnimationFrame(browserFrame);
	}
	debugRuntime.log('[DEBUG] Game loop started');
	resolveBooted();
}
