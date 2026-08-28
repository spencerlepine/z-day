import { Container, Graphics } from 'pixi.js';
import { RenderSystem } from './systems/render/RenderSystem';
import { TilesetSystem } from './systems/world/TilesetSystem';
import { MapSystem, type MapChunk } from './systems/world/MapSystem';
import { TileCullingSystem } from './systems/world/TileCullingSystem';
import { resetColliderCounter } from './systems/world/ObjectCulling';
import { AnimationSystem } from './systems/render/AnimationSystem';
import { PlayerSystem } from './systems/actors/PlayerSystem';
import { hydratePlayerBuffs, resetPlayerBuffs } from './systems/actors/PlayerBuffs';
import { resetCamouflage } from './systems/actors/PlayerCamouflage';
import { EnemySystem } from './systems/actors/EnemySystem';
import { playerBuffs } from './entities/traits/Buffs';
import { playerDebuffs } from './entities/traits/Debuffs';
import { EnemyState } from './entities/actors/Enemy';
import { DogSystem } from './systems/actors/DogSystem';
import { RodentSystem } from './systems/actors/RodentSystem';
import { CombatSystem } from './systems/gameplay/CombatSystem';
import { ItemSystem } from './systems/gameplay/ItemSystem';
import { InteractableSystem } from './systems/gameplay/InteractableSystem';
import { PlacingSystem } from './systems/gameplay/PlacingSystem';
import { TransitionSystem } from './systems/world/TransitionSystem';
import { ThrowableSystem } from './systems/gameplay/ThrowableSystem';
import { BloodSystem } from './systems/feedback/BloodSystem';
import { DeathAnimationSystem } from './systems/feedback/DeathAnimationSystem';
import { DustSystem } from './systems/feedback/DustSystem';
import { DamageNumberSystem } from './systems/feedback/DamageNumberSystem';
import { hitStop } from './systems/feedback/HitStop';
import { worldTooltipSystem } from './systems/feedback/WorldTooltipSystem';
import { SoundSystem } from './systems/audio/SoundSystem';
import { MusicSystem } from './systems/audio/MusicSystem';
import { Howler } from 'howler';
import { Camera } from './components/Camera';
import { CollisionWorld } from './components/CollisionWorld';
import { GamepadInput } from './components/GamepadInput';
import { Action, Input, InputMode, installInputSourceTracking } from './components/Input';
import { BootOverlay, BootPhase } from './ui/overlays/BootOverlay';
import { loadGameFont } from './ui/styles/GameText';
import { RadarHUD } from './ui/huds/RadarHUD';
import { SlotBarHUD } from './ui/huds/SlotBarHUD';
import { setWarningPopupCombatProvider } from './ui/components/Popups';
import { PLAYER_PORTRAIT } from './ui/components/PlayerPortrait';
import { StatHUD, StatHUDAnchor, statHudHeightPx } from './ui/huds/StatHUD';
import { ChestOverlay } from './ui/overlays/ChestOverlay';
import { InventoryOverlay } from './ui/overlays/InventoryOverlay';
import { gameStore, setItemCutsceneHandler } from './state/gameStore';
import type { StorySceneId } from './entities/world/StoryScenes';
import { debugRuntime, ENTITY_LAYER_Z, setScreenShakeEnabled, TILE_SIZE, TOOLTIP_LAYER_Z } from './constants';
import { viewport } from './systems/render/ViewportSystem';
import { PLAYER_STATS } from './entities/actors/PlayerConfig';
import { player } from './entities/actors/Player';
import { spriteAtlas } from './systems/render/SpriteAtlas';
import { initTouchControlsOverlay } from './ui/overlays/TouchControlsOverlay';
import { screenManager, ScreenId } from './ui/ScreenManager';
import { TitleScreenUI } from './ui/screens/TitleScreenUI';
import { SaveDataScreenUI } from './ui/screens/SaveDataScreenUI';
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

/** Menu open/close sounds for the inventory and map overlays. */
const INVENTORY_OPEN_SOUND = '/sfx/ui/inventory-open.wav';
const INVENTORY_CLOSE_SOUND = '/sfx/ui/inventory-close.wav';

/** Milliseconds between DEBUG_MODE performance reports. */
const PERF_REPORT_INTERVAL_MS = 2000;

/** Milliseconds the loading screen takes to fade before it's removed from the DOM. */
const LOADING_SCREEN_FADE_MS = 400;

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
      debugRuntime.log(`[Storage] Persistence ${granted ? 'granted' : 'best-effort'}`);
    }
  }
}

// Pre-game screens (no engine required)
const titleScreen = new TitleScreenUI();
const saveDataScreen = new SaveDataScreenUI();
const guideScreen = new GuideScreenUI();
const creditsScreen = new CreditsScreenUI();
const settingsScreen = new SettingsScreenUI();
const pauseUI = new PauseScreenUI();
const deathUI = new DeathScreenUI();

screenManager.register(titleScreen);
screenManager.register(saveDataScreen);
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

initTouchControlsOverlay();
requestPersistentStorage();

// Test hook: lets the perf harness in tools/play-tester toggle the debug overlay
// before entering the game. Read-only handle on the store — mutations still go
// through store actions.
(window as unknown as { __gameStore: typeof gameStore }).__gameStore = gameStore;
(window as unknown as { __debugRuntime: typeof debugRuntime }).__debugRuntime = debugRuntime;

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
  const { masterVolume, screenShake } = gameStore.getState();
  Howler.volume(masterVolume);
  setScreenShakeEnabled(screenShake);
  screenManager.switchTo(ScreenId.TITLE);
}

/**
 * Controller polling starts at page load, not in `bootGame`, so the pad drives the title
 * and settings menus too. It re-emits buttons as key events, leaving `Input` and every
 * screen unaware there's a third input source.
 */
const gamepadInput = new GamepadInput();
gamepadInput.start();
// Tracks whether the player last used keyboard or controller, so on-screen hints show the
// matching letters. Must be installed before any screen renders its hints.
installInputSourceTracking();

// Wait for IndexedDB rehydration before showing title (so save detection works)
if (gameStore.persist.hasHydrated()) {
  showTitleScreen();
} else {
  const unsub = gameStore.persist.onFinishHydration(() => {
    unsub();
    showTitleScreen();
  });
}

/**
 * One-time engine boot: creates the renderer, loads assets, constructs and wires every
 * system, then starts the game loop. Called the first time the GAME screen is entered;
 * later returns to gameplay resume the existing loop instead.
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
    tilesetSystem.loadRegistry('/sprites/tiles/ground/tilesets.json'),
    spriteAtlas.load().then(() => spriteAtlas.preloadAll()),
  ]);

  const mapSystem = new MapSystem(tilesetSystem);
  // The single authority on "what is solid here" — static tiles plus every registered
  // dynamic collider source. Providers are registered below, once each system exists.
  const collisionWorld = new CollisionWorld(mapSystem);
  const tileCulling = new TileCullingSystem(tilesetSystem);
  const animationSystem = new AnimationSystem();
  // Seed the zoom before anything reads it — every layer scale and the camera viewport
  // below are derived from it, so a stale default here would misize the whole stage.
  viewport.recompute(renderer.app.screen.width, renderer.app.screen.height);
  const camera = new Camera(renderer.app.screen.width / viewport.scale, renderer.app.screen.height / viewport.scale);
  const input = new Input();
  const soundSystem = new SoundSystem();
  const musicSystem = new MusicSystem();

  progress.begin(BootPhase.MAP);
  const chunk = await mapSystem.loadChunk(gameStore.getState().currentMap);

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
  // siblings. That keeps dogs, loot and effects — and the enemies' own health bars and
  // alert icons — at exactly the depth they had before: they stay in worldContainer and
  // so remain below this layer, as they were below the overhead layer this replaced. It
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

  // Mirror the camera transform onto worldContainer and the stage layers that track it
  // by hand (entityLayer, tooltipLayer sit on the stage, not inside worldContainer).
  const syncCameraTransform = () => {
    worldContainer.x = -camera.x * viewport.scale;
    worldContainer.y = -camera.y * viewport.scale;
    entityLayer.x = worldContainer.x;
    entityLayer.y = worldContainer.y;
    tooltipLayer.x = worldContainer.x;
    tooltipLayer.y = worldContainer.y;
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
    if (debugCollidersChunk) mapSystem.drawDebugColliders(debugTileColliders, debugCollidersChunk);
  }
  debugRuntime.onChange(() => redrawDebugTileColliders());

  if (chunk) {
    tileCulling.setChunk(chunk, groundLayer, wallLayer, decorationsLayer, entityLayer);
    redrawDebugTileColliders(chunk);
    musicSystem.playMusic(chunk.ambientMusic ?? null);
    musicSystem.setAmbientSounds(chunk.ambientSounds ?? []);
  }

  progress.begin(BootPhase.ENTITIES);
  const enemySystem = new EnemySystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, worldContainer, entityLayer);

  // Test hooks: let the perf harness stress-spawn enemies past the difficulty cap
  // and sample the animation-state count for leak detection.
  (window as unknown as { __enemySystem: EnemySystem }).__enemySystem = enemySystem;
  (window as unknown as { __animationSystem: AnimationSystem }).__animationSystem = animationSystem;

  const dogSystem = new DogSystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, worldContainer, enemySystem, input);
  // Ambient rodents: decoration only. Deliberately given no reference to the player,
  // combat, or collision registration beyond the read-only queries it needs — see
  // RodentSystem's docblock.
  const rodentSystem = new RodentSystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, worldContainer);
  const playerSystem = new PlayerSystem(animationSystem, collisionWorld, camera, input, viewport.scale, soundSystem);

  // They all load their animation sets together — every constructor above is pure, and the
  // sets register under disjoint keys, so the only ordering that matters is that they all
  // finish before the spawns below. Serially these were the other half of a slow boot.
  await Promise.all([
    enemySystem.init(),
    dogSystem.init(),
    rodentSystem.init(),
    playerSystem.init(renderer.stage, entityLayer),
  ]);

  if (chunk) {
    enemySystem.spawnForChunk(chunk);
    dogSystem.spawnForChunk(chunk);
    rodentSystem.spawnForChunk(chunk);
  }

  playerSystem.setEnemySystem(enemySystem);
  dogSystem.setPlayerSystem(playerSystem);

  progress.begin(BootPhase.WIRING);
  const itemSystem = new ItemSystem(worldContainer, mapSystem, collisionWorld, input, soundSystem);
  // Test hook: lets the perf harness drop loot at a known position to verify pickup.
  (window as unknown as { __itemSystem: ItemSystem }).__itemSystem = itemSystem;
  itemSystem.setPlayerSystem(playerSystem);

  const dialogUI = new DialogOverlay();
  screenManager.register(dialogUI);
  const cutsceneUI = new CutsceneOverlay();
  screenManager.register(cutsceneUI);

  // `entityLayer` is passed for the same reason the tile culling system gets it: a fence
  // rail leaves standable ground in its own cell, so it has to y-sort against the player
  // rather than always drawing beneath them.
  const interactableSystem = new InteractableSystem(worldContainer, input, soundSystem, itemSystem, entityLayer);
  interactableSystem.setFacingGetter(() => playerSystem.getFacingDirection());
  interactableSystem.setPlayerSystem(playerSystem);
  const placingSystem = new PlacingSystem(worldContainer, input, mapSystem, interactableSystem, soundSystem);
  const transitionSystem = new TransitionSystem();

  if (chunk?.interactables) {
    interactableSystem.spawnForChunk(chunk.id, chunk.interactables);
  }
  placingSystem.spawnForChunk(gameStore.getState().currentMap);
  itemSystem.spawnForChunk(gameStore.getState().currentMap);

  // Every dynamic obstacle source registers exactly once. Collision, pathfinding, and
  // line-of-sight all read the merged list, so adding a source later is a one-line change
  // here rather than an edit at each collision call site.
  collisionWorld.registerColliderProvider('interactables', () => interactableSystem.getColliders());
  collisionWorld.registerColliderProvider('placedObjects', () => placingSystem.getColliders());
  if (chunk) collisionWorld.setActiveChunk(chunk);

  placingSystem.setEnemySystem(enemySystem);

  const combatSystem = new CombatSystem(input, soundSystem, enemySystem, animationSystem, itemSystem, mapSystem, collisionWorld, () => {
    itemSystem.clearAll();
    const currentChunk = mapSystem.getChunk(gameStore.getState().currentMap);
    if (currentChunk) {
      enemySystem.spawnForChunk(currentChunk);
      dogSystem.spawnForChunk(currentChunk);
      rodentSystem.spawnForChunk(currentChunk);
    }
  }, worldContainer, entityLayer);
  combatSystem.setPlayerSystem(playerSystem);
  combatSystem.setInteractableSystem(interactableSystem);

  const throwableSystem = new ThrowableSystem(worldContainer, mapSystem, collisionWorld, enemySystem, soundSystem, animationSystem);
  throwableSystem.setEffectsLayer(effectsLayer);
  // The effect sheets (explosion, fire, blood, dust) are started here and awaited once, below,
  // just before the loop starts. Nothing between this point and there spawns an effect, and
  // each system already no-ops until its own sheet has arrived, so overlapping the three loads
  // with the remaining wiring is free.
  const effectAssetsReady: Promise<void>[] = [throwableSystem.init()];
  combatSystem.setThrowableSystem(throwableSystem);

  const bloodSystem = new BloodSystem(entityLayer, animationSystem);
  effectAssetsReady.push(bloodSystem.init());
  throwableSystem.setInteractableSystem(interactableSystem);
  throwableSystem.setCamera(camera);
  // Lets a blast cook off placed fuel cans, which chain into further blasts.
  throwableSystem.setPlacingSystem(placingSystem);
  placingSystem.setThrowableSystem(throwableSystem);
  enemySystem.setBloodSystem(bloodSystem);
  enemySystem.setThrowableSystem(throwableSystem);

  const damageNumbers = new DamageNumberSystem(worldContainer);
  enemySystem.setDamageNumberSystem(damageNumbers);
  // Required by EnemySystem.damageEnemy — the single choke point every damage source now
  // routes through — so a kill from any source drops loot.
  enemySystem.setItemSystem(itemSystem);
  // Boss battle music: EnemySystem owns the trigger, because it is the boss noticing the
  // player — a transition its state machine already detects.
  enemySystem.setMusicSystem(musicSystem);

  worldTooltipSystem.init(tooltipLayer);

  // Parented to the depth-sorted entity layer, like the enemy sprites it replaces, so a corpse
  // sorts against the living exactly as its owner did.
  const deathAnimationSystem = new DeathAnimationSystem(animationSystem, entityLayer);
  effectAssetsReady.push(deathAnimationSystem.init());
  enemySystem.setDeathAnimationSystem(deathAnimationSystem);

  const dustSystem = new DustSystem(worldContainer, animationSystem);
  dustSystem.setEffectsLayer(effectsLayer);
  effectAssetsReady.push(dustSystem.init());
  combatSystem.setDustSystem(dustSystem);
  enemySystem.setDustSystem(dustSystem);
  playerSystem.setDustSystem(dustSystem);
  throwableSystem.setDustSystem(dustSystem);

  // Warning bubbles stay quiet mid-fight unless they opt out — see WarningPopupOptions.
  setWarningPopupCombatProvider(() => enemySystem.isInCombat());

  const hudSlotBar = new SlotBarHUD(input, soundSystem);
  hudSlotBar.setItemSystem(itemSystem);
  hudSlotBar.setDogSystem(dogSystem);
  hudSlotBar.setPlacingSystem(placingSystem);

  /**
   * Boss stat card — hidden unless the current map's boss is alive and awake.
   *
   * Both providers read `enemySystem.getBoss()` fresh each frame and hold no reference, so the
   * card cannot outlive the boss or show a stale bar: the frame after a kill or a room
   * transition there is no boss, and `syncBossStatHud` hides it. It reads the boss's health
   * rather than keeping a copy, per the store-vs-entity split documented on `bossHealth`.
   *
   * DORMANT is excluded on purpose — the card appearing is part of the same "a hard fight
   * starts now" beat as the music, so it waits for the boss to actually wake up.
   */
  const bossStatHud = new StatHUD({
    anchor: StatHUDAnchor.TOP_LEFT,
    // Stacks directly beneath the player's card, derived from its actual rendered height so the
    // gap stays 4px if the art or the card width changes.
    topOffsetPx: statHudHeightPx() + 4,
    initiallyVisible: false,
    // Slides in from the left edge when the fight starts and back out when it ends — the boss
    // card's arrival is an event, unlike the player's permanent card. See StatHUDOptions.slide.
    slide: true,
    // Hand-authored per type — see EnemyTypeDef.portrait. Empty leaves the hole dark.
    portraitProvider: () => enemySystem.getBoss()?.typeDef.portrait ?? '',
    statsProvider: () => {
      const boss = enemySystem.getBoss();
      return {
        health: boss?.health ?? 0,
        maxHealth: boss?.maxHealth ?? 1,
        // The boss's own exertion pool, the same `StaminaPool` the player carries — so the card
        // shows the player when its heavy attacks have priced themselves out and a swing is all
        // it can afford. A type declaring no stamina block reads as a full bar, not an empty one.
        staminaFraction: boss?.stamina?.fraction ?? 1,
        // A boss shows its own power-ups: the Brute drinks poison tubes from its `inventory`, so
        // the player can see the +damage buff land and watch its ring run out before it doses
        // again. Same field, same renderer, same set — see Buffs.ts.
        boosts: boss?.buffs.active ?? [],
        // A boss shows what is eating it too: set a Brute alight and the burn badge sits on its
        // health bar, flashing out as the fire dies.
        debuffs: boss?.debuffs.active ?? [],
      };
    },
  });

  /**
   * Shows or hides the boss card and ticks it. Called from every place the player's card is
   * updated, so the two can never disagree about whether the HUD is up.
   */
  const syncBossStatHud = (dt: number) => {
    const boss = enemySystem.getBoss();
    const visible = boss !== null && boss.state !== EnemyState.DORMANT;
    bossStatHud.setVisible(visible);
    if (visible) bossStatHud.update(dt);
  };

  /**
   * The player's stat card, top-left. Both providers are re-read every frame: the portrait so
   * it tracks a change of armor, the stats so nothing here caches a copy of the store.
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
    portraitProvider: () => PLAYER_PORTRAIT,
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
        // The third meter, and the only one read straight from the store — hunger is persisted
        // precisely because stamina is not. Supplied only here: the boss card omits it and so
        // doesn't draw the bar at all.
        hungerFraction: st.maxHunger > 0 ? st.hunger / st.maxHunger : 0,
        // Already ordered least-remaining-first by the buff set, which is what puts the icon
        // about to vanish on the left and a freshly drunk one on the right.
        boosts: playerBuffs.active,
        debuffs: playerDebuffs.active,
      };
    },
  });
  /**
   * The tactical scope, top-right — the only HUD element that samples the world rather than the
   * store. Its three sources are injected after construction so `index.ts` stays free to build
   * systems in dependency order.
   */
  const radarHud = new RadarHUD();
  radarHud.setEnemySystem(enemySystem);
  radarHud.setDogSystem(dogSystem);
  radarHud.setRodentSystem(rodentSystem);

  const inventoryMenu = new InventoryOverlay(input, soundSystem);
  /*
   * Shown and hidden DIRECTLY, never through `pushOverlay`/`popOverlay` — the same rule the pause
   * menu follows (see `ScreenManager.setKeyHintsFor`). Popping an overlay reports the screen now in
   * focus through the change callback, and for anything stacked over live gameplay that screen is
   * GAME — which runs `resumeGameCallback`, tearing the map down and respawning every enemy. So a
   * chest is registered for its id and its audio entry, and driven by hand like the pause screen.
   */
  const chestOverlay = new ChestOverlay(input, soundSystem);
  screenManager.register(chestOverlay);
  inventoryMenu.setOnDrop((drops) => {
    const pos = gameStore.getState().playerPosition;
    itemSystem.spawnDropBatch(drops, pos.x + 6, pos.y + 7);
  });

  const interactionPrompt = new InteractionPromptHUD(itemSystem, interactableSystem);
  interactionPrompt.setPlacingSystem(placingSystem);
  interactionPrompt.setDogSystem(dogSystem);

  /**
   * Steps the whole gameplay HUD aside for a full-screen surface, and back afterwards. **The one
   * place that knows what "the HUD" is**, so a new overlay cannot half-hide it: the inventory and
   * the chest both go through here, and each had its own copy of this list before — which is how the
   * chest ended up leaving the boss card on screen.
   *
   * The boss card is **suppressed, not hidden**, and that distinction is load-bearing:
   * `setVisible(false)` means "this card's subject is gone" and animates, so a menu that hid it
   * would replay the slide-in on every close. See `StatHUD.setSuppressed`.
   *
   * Nothing is restored on the way back except the two permanent cards — the interaction prompt
   * decides its own visibility every frame from what is in reach, so forcing it back on would
   * advertise a prompt for whatever the player happened to be standing next to.
   */
  const setGameplayHudHidden = (hidden: boolean) => {
    hudSlotBar.setVisible(!hidden);
    statHud.setVisible(!hidden);
    radarHud.setVisible(!hidden);
    bossStatHud.setSuppressed(hidden);
    if (hidden) interactionPrompt.setVisible(false);
  };

  /**
   * Puts the HUD up or takes it down for **entering or leaving gameplay itself** — booting a run,
   * dying, quitting to the title, resuming.
   *
   * Deliberately a second helper rather than a flag on the one above, because the boss card is
   * handled the opposite way: leaving gameplay really does mean its subject is gone, so it *hides*
   * and animates out. Coming back it is left alone — `syncBossStatHud` decides from the frame it
   * resumes into, so a map with no boss never flashes a card.
   */
  const setGameplayHudActive = (active: boolean) => {
    hudSlotBar.setVisible(active);
    statHud.setVisible(active);
    radarHud.setVisible(active);
    // Entering gameplay must never inherit a suppression from the *last* session. Suppression is
    // a sticky class that only `setGameplayHudHidden(false)` clears, and quitting from the pause
    // menu leaves pause's suppression set while exiting through this helper instead — which hid
    // the boss card for every subsequent run. Clearing it here covers every entry path at once.
    if (active) bossStatHud.setSuppressed(false);
    else bossStatHud.hide();
  };

  gameStore.getState().markLocationVisited(gameStore.getState().currentMap);
  gameStore.getState().touchSaveTimestamp();

  let lastTime = performance.now();
  let inventoryOpen = false;
  let chestOpen = false;
  let paused = false;
  let dead = false;

  /**
   * Every full-screen story pause — signs, conversations, cutscenes — goes through here. The
   * loop's only involvement is freezing on `isOpen` and paging on `update()`; the played-once
   * rule and the input mode belong to the director. See StoryDirector.ts.
   */
  const storyDirector = new StoryDirector(dialogUI, cutsceneUI, input, () => {
    // Nothing to restore beyond the input mode the director already sets: a story overlay
    // hides no HUD, so the frame it resumes into is the one it froze.
  });

  interactableSystem.setOnDialog((pages) => storyDirector.showSign(pages));

  /**
   * Acquiring an item that declares a `_cutscene` — a progression collectible, or a Legendary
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

  enemySystem.setOnDialogScene((scene) => storyDirector.playDialogScene(scene));
  let frameCount = 0;
  let fpsAccum = 0;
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
        inventoryOpen = false;
        inventoryMenu.close();
        pauseUI.hide();
        setGameplayHudActive(false);
        musicSystem.playMusic(null);
        musicSystem.setAmbientSounds([]);
        screenManager.switchTo(ScreenId.TITLE);
        break;
    }
  });

  deathUI.setOnMainMenu(() => {
    dead = false;
    deathUI.hide();
    playerSystem.setVisible(true);
    enemySystem.setPlayerDead(false);
    setGameplayHudActive(false);
    musicSystem.playMusic(null);
    musicSystem.setAmbientSounds([]);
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
    dead = false;
    playerSystem.setVisible(true);
    input.setMode(InputMode.GAMEPLAY);
    setGameplayHudActive(true);

    // Reload the current map from state (handles clearSave resetting to spawn map)
    const state = gameStore.getState();
    interactableSystem.clearAll();
    enemySystem.clearAll();
    dogSystem.clearAll();
    rodentSystem.clearAll();
    combatSystem.clearAll();
    itemSystem.clearAll();
    placingSystem.clearAll();
    throwableSystem.clearAll();
    bloodSystem.clearAll();
    damageNumbers.clearAll();
    worldTooltipSystem.clear();
    dustSystem.clearAll();
    deathAnimationSystem.clearAll();
    tileCulling.clear();
    effectsLayer.removeChildren();

    const newChunk = await mapSystem.loadChunk(state.currentMap);
    if (newChunk) {
      tileCulling.setChunk(newChunk, groundLayer, wallLayer, decorationsLayer, entityLayer);
      // Same as boot and door transitions — without it, a resume that lands on a
      // different map (Quit → New Game → resume) would collide against the old chunk.
      collisionWorld.setActiveChunk(newChunk);
      redrawDebugTileColliders(newChunk);
      if (newChunk.interactables) {
        interactableSystem.spawnForChunk(newChunk.id, newChunk.interactables);
      }
      placingSystem.spawnForChunk(newChunk.id);
      itemSystem.spawnForChunk(newChunk.id);
      enemySystem.spawnForChunk(newChunk);
      dogSystem.spawnForChunk(newChunk);
      rodentSystem.spawnForChunk(newChunk);
      musicSystem.playMusic(newChunk.ambientMusic ?? null);
      musicSystem.setAmbientSounds(newChunk.ambientSounds ?? []);
      camera.follow(
        player.centerX,
        player.centerY,
      );
      syncCameraTransform();
      tileCulling.update(camera);
    }
    gameStore.getState().markLocationVisited(state.currentMap);
    gameStore.getState().touchSaveTimestamp();
  };

  /** AABB test of the player against a door tile, used to trigger map transitions. */
  function playerOverlapsDoor(door: { x: number; y: number }): boolean {
    const state = gameStore.getState();
    const px = state.playerPosition.x;
    const py = state.playerPosition.y;
    const pw = PLAYER_STATS.hitboxW;
    const ph = PLAYER_STATS.hitboxH;
    const dx = door.x * TILE_SIZE;
    const dy = door.y * TILE_SIZE;
    return px < dx + TILE_SIZE && px + pw > dx && py < dy + TILE_SIZE && py + ph > dy;
  }

  /** Drops the player's items, hides them, and shows the death screen. Idempotent. */
  function handleDeath() {
    if (dead) return;
    dead = true;
    // Power-ups die with the player, like camouflage: they are a transient status, and carrying a
    // half-spent energy drink through a respawn would be a stranger outcome than losing it.
    resetPlayerBuffs();
    itemSystem.dropPlayerItems();
    // Spawned before the live sprite is hidden, so the corpse takes over from the exact
    // position and facing the player died in.
    deathAnimationSystem.play(player);
    playerSystem.setVisible(false);
    enemySystem.setPlayerDead(true);
    setGameplayHudActive(false);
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
  bootOverlay.style.opacity = getComputedStyle(bootOverlay).opacity;
  bootOverlay.classList.remove('ui-screen');
  // Two frames, not one: the pinned value has to be *rendered* before it changes, or the
  // browser folds the pin and the 0 into one style recalculation and the fade-out becomes an
  // instant jump. Measured — one frame jumps, two frames ease.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    // `hidden` is still what kills pointer-events, but the fade itself is driven by the inline
    // opacity. Clearing it instead of setting 0 would hand the transition `hidden`'s own 0 in
    // the same recalculation, which is the jump described above.
    bootOverlay.classList.add('hidden');
    bootOverlay.style.opacity = '0';
  }));
  setTimeout(() => bootOverlay.remove(), LOADING_SCREEN_FADE_MS);

  // Decide this before exposing gameplay. `playCutscene` is synchronous, so a first-entry scene
  // is already active before the browser can paint a gameplay frame; completed scenes simply
  // return false and gameplay starts normally.
  // A scene interrupted by a refresh takes priority over the map's own first-entry scene: it was
  // already on screen, and for a collectible's unlock it is the only time it will ever play.
  // `playCutscene` re-checks `isSceneComplete` itself, so a stale pending id — one written by a
  // build that died before clearing it — is refused here rather than replaying forever.
  const pendingSceneId = gameStore.getState().pendingSceneId as StorySceneId | null;
  const resumedCutscene = pendingSceneId
    ? storyDirector.playCutscene(pendingSceneId)
    : false;
  // Refused — already complete, or a dialog scene rather than a cutscene (a boss taunt retriggers
  // on proximity and needs no resume). Drop the id so the check doesn't run again every boot.
  if (pendingSceneId && !resumedCutscene) gameStore.getState().setPendingScene(null);
  const initialCutsceneOpened = resumedCutscene || (chunk?.cutscene
    ? storyDirector.playCutscene(chunk.cutscene)
    : false);
  setGameplayHudActive(true);
  if (!initialCutsceneOpened) input.setMode(InputMode.GAMEPLAY);

  /**
   * Main loop. Each frame takes exactly one path depending on the current mode, and most
   * modes early-return: death, pause, map, dialog, and transitions each run only what
   * they need and skip gameplay entirely. Only the final branch ticks the full
   * simulation.
   */
  function gameLoop(now: number) {
    // Read last frame's collider tally into the HUD, then zero it so this frame's
    // per-entity broadphase queries accumulate cleanly.
    DebugHUD.update(now);
    resetColliderCounter();
    // Re-merge the dynamic collider sources for this frame. Must run before any system
    // resolves movement, pathfinds, or casts a line of sight.
    collisionWorld.refresh();
    // If we're on a non-game screen, keep the loop alive but skip everything
    const activeScreen = screenManager.getActive();
    if (activeScreen === ScreenId.TITLE || activeScreen === ScreenId.LOAD_GAME || activeScreen === ScreenId.GUIDE || activeScreen === ScreenId.CREDITS || activeScreen === ScreenId.SETTINGS) {
      lastTime = now;
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;

    // Death check
    if (!dead && gameStore.getState().health <= 0) {
      handleDeath();
    }

    // Single choke point for roll cancellation: anything that isn't live gameplay ends an
    // in-progress roll, so a mode added later can't leave a roll running across the gap
    // where its branch early-returns before playerSystem.update(). The player keeps
    // whatever position the roll reached — no rewind, no snap to a tile.
    if (dead || paused || inventoryOpen || chestOpen || storyDirector.isOpen || transitionSystem.transitioning
        || placingSystem.isActive() || input.getMode() !== InputMode.GAMEPLAY) {
      playerSystem.cancelRoll();
      // Same reasoning as the roll: a freeze belongs to live gameplay only, so anything that
      // isn't live gameplay ends it here rather than letting it thaw into a later frame.
      hitStop.clear();
    }

    if (dead) {
      enemySystem.update(rawDt);
      dogSystem.update(rawDt);
      rodentSystem.update(rawDt);
      bloodSystem.update(rawDt);
      dustSystem.update(rawDt);
      // Kept ticking while dead: the player's own death animation plays over the death screen.
      deathAnimationSystem.update(rawDt);
      camera.updateShake(rawDt);
      tileCulling.update(camera);
      syncCameraTransform();
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (input.justPressed(Action.PAUSE)) {
      paused = !paused;
      if (paused) {
        closeChest();
        if (inventoryOpen) {
          inventoryOpen = false;
          soundSystem.play(INVENTORY_CLOSE_SOUND);
          inventoryMenu.close();
        }
        // The pause menu draws *over* the HUD rather than replacing it, so before the radar it
        // never needed clearing. But a latched scope left on screen behind a menu is a frozen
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
      debugRuntime.log(`[DEBUG] screen: ${paused ? 'gameplay → pause' : 'pause → gameplay'}`);
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (paused) {
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (storyDirector.isOpen) {
      storyDirector.update();
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (transitionSystem.transitioning) {
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    /*
     * The chest overlay owns the frame while it is up — no world simulation, and the inventory
     * can't be opened over it. Placed above the inventory's own branch so its BACK press is
     * claimed here rather than falling through to a menu that isn't open.
     */
    if (chestOpen) {
      if (input.justPressed(Action.BACK)) closeChest();
      else chestOverlay.update(rawDt);
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (input.justPressed(Action.INVENTORY_OPEN) && !inventoryOpen) {
      inventoryOpen = true;
      soundSystem.play(INVENTORY_OPEN_SOUND);
      input.setMode(InputMode.INVENTORY);
      inventoryMenu.open();
      setGameplayHudHidden(true);
      debugRuntime.log('[DEBUG] screen: gameplay → inventory');
    }

    // The menu claims the Back press while it is in one of its action modes, so stepping back
    // out of an item action or a slot selection doesn't also tear the whole inventory down.
    if (inventoryOpen && input.justPressed(Action.BACK) && !inventoryMenu.tryCancelMode()) {
      inventoryOpen = false;
      soundSystem.play(INVENTORY_CLOSE_SOUND);
      input.setMode(InputMode.GAMEPLAY);
      inventoryMenu.close();
      setGameplayHudHidden(false);
      debugRuntime.log('[DEBUG] screen: inventory → gameplay');
    }

    if (inventoryOpen) {
      inventoryMenu.update();
      hudSlotBar.update();
      statHud.update(rawDt);
    } else {
      // Hit-stop: the world holds still for a few frames after the player is hit, but the
      // camera keeps shaking — a fully frozen screen reads as a stutter, not as an impact.
      // Placed at the top of this branch, so the freeze covers the whole simulation and
      // cannot be reached by the branches above, which have already returned.
      if (hitStop.consume(rawDt)) {
        camera.updateShake(rawDt);
        tileCulling.update(camera);
        syncCameraTransform();
        input.clearJustPressed();
        requestAnimationFrame(gameLoop);
        return;
      }

      // The t0..t6 stamps feed the [PERF] line below, which only prints when the
      // overlay is on — so skip the clock reads entirely when it's off.
      const perf = debugRuntime.overlayEnabled;
      const stamp = () => (perf ? performance.now() : 0);
      const t0 = stamp();
      placingSystem.update(rawDt);
      if (placingSystem.isActive()) {
        interactionPrompt.update();
        worldTooltipSystem.update(rawDt);
        hudSlotBar.update();
        statHud.update(rawDt);
        syncBossStatHud(rawDt);
        input.clearJustPressed();
        requestAnimationFrame(gameLoop);
        return;
      }
      if (input.justPressed(Action.ATTACK) && placingSystem.tryCutBarbwire()) {
        input.clearJustPressed();
        requestAnimationFrame(gameLoop);
        return;
      }
      combatSystem.update(rawDt);
      throwableSystem.update(rawDt);
      damageNumbers.update(rawDt);
      bloodSystem.update(rawDt);
      dustSystem.update(rawDt);
      deathAnimationSystem.update(rawDt);
      const t1 = stamp();
      interactableSystem.update(rawDt);
      const t2 = stamp();
      playerSystem.setAttacking(combatSystem.playerIsAttacking);
      playerSystem.update(rawDt);
      const t3 = stamp();
      enemySystem.update(rawDt);
      dogSystem.update(rawDt);
      rodentSystem.update(rawDt);
      const t4 = stamp();
      itemSystem.update(rawDt);
      interactionPrompt.update();
      // After playerSystem and itemSystem so the tooltip re-anchors to this frame's
      // player and loot positions, and after the driver so a new prompt shows the same frame.
      worldTooltipSystem.update(rawDt);
      const t5 = stamp();
      hudSlotBar.update();
      statHud.update(rawDt);
      // Only ticked here, in the live-gameplay branch: build mode, the inventory, a chest and
      // hit-stop all return before this point, which is what freezes the sweep with no pause
      // flag reaching RadarHUD. After the three actor systems, so it samples this frame.
      radarHud.update(rawDt);
      syncBossStatHud(rawDt);
      const t6 = stamp();

      frameCount++;
      fpsAccum += rawDt;
      if (debugRuntime.overlayEnabled) {
        const now2 = performance.now();
        if (now2 - fpsLastReport >= PERF_REPORT_INTERVAL_MS) {
          const fps = frameCount / fpsAccum;
          console.log(`[PERF] FPS=${fps.toFixed(1)} frameTime=${(fpsAccum/frameCount*1000).toFixed(1)}ms | combat=${(t1-t0).toFixed(2)} interact=${(t2-t1).toFixed(2)} player=${(t3-t2).toFixed(2)} enemy=${(t4-t3).toFixed(2)} item=${(t5-t4).toFixed(2)} hud=${(t6-t5).toFixed(2)} logic=${(t6-t0).toFixed(2)}ms | sprites=${worldContainer.children.length}`);
          frameCount = 0;
          fpsAccum = 0;
          fpsLastReport = now2;
        }
      }

      camera.updateShake(rawDt);
      tileCulling.update(camera);
      syncCameraTransform();

      const openedDoors = interactableSystem.getOpenedDoorsWithDestination();
      for (const door of openedDoors) {
        if (playerOverlapsDoor(door)) {
          transitionSystem.transition(
            door.destination,
            () => {
              interactableSystem.clearAll();
              enemySystem.clearAll();
              dogSystem.clearAll();
              rodentSystem.clearAll();
              combatSystem.clearAll();
              itemSystem.clearAll();
              placingSystem.clearAll();
              throwableSystem.clearAll();
              bloodSystem.clearAll();
              damageNumbers.clearAll();
              dustSystem.clearAll();
              deathAnimationSystem.clearAll();
              worldTooltipSystem.clear();
              tileCulling.clear();
              effectsLayer.removeChildren();
            },
            async (mapId) => {
              const newChunk = await mapSystem.loadChunk(mapId);
              if (!newChunk) return undefined;
              tileCulling.setChunk(newChunk, groundLayer, wallLayer, decorationsLayer, entityLayer);
              collisionWorld.setActiveChunk(newChunk);
              redrawDebugTileColliders(newChunk);
              if (newChunk.interactables) {
                interactableSystem.spawnForChunk(newChunk.id, newChunk.interactables);
              }
              placingSystem.spawnForChunk(newChunk.id);
              itemSystem.spawnForChunk(newChunk.id);
              enemySystem.spawnForChunk(newChunk);
              gameStore.getState().updatePosition({
                x: newChunk.spawnX * TILE_SIZE,
                y: newChunk.spawnY * TILE_SIZE,
              });
              dogSystem.spawnForChunk(newChunk);
              rodentSystem.spawnForChunk(newChunk);
              musicSystem.playMusic(newChunk.ambientMusic ?? null);
              musicSystem.setAmbientSounds(newChunk.ambientSounds ?? []);
              gameStore.getState().setCurrentMap(newChunk.id);
              gameStore.getState().markLocationVisited(newChunk.id);
              debugRuntime.log(`[DEBUG] map transition: → ${newChunk.id} spawn tile:(${newChunk.spawnX},${newChunk.spawnY})`);
              camera.follow(
                newChunk.spawnX * TILE_SIZE + PLAYER_STATS.hitboxW / 2,
                newChunk.spawnY * TILE_SIZE + PLAYER_STATS.hitboxH / 2,
              );
              // entityLayer/tooltipLayer sit on the stage and mirror worldContainer's
              // transform by hand. The loop's sync is skipped while `transitioning`, so
              // without this the depth-sorted wall tiles, interactables and the player
              // draw at the OLD camera offset for the whole fade-in and then snap.
              syncCameraTransform();
              tileCulling.update(camera);
              return { name: newChunk.name, difficulty: newChunk.difficulty, cutscene: newChunk.cutscene };
            },
            async (info) => {
              if (info?.cutscene) await storyDirector.playCutsceneAndWait(info.cutscene);
            },
          );
          break;
        }
      }
    }

    input.clearJustPressed();
    requestAnimationFrame(gameLoop);
  }

  // Every layer and system that bakes in the zoom is re-synced here. Order matters:
  // the scale must be recomputed before the camera viewport is derived from it.
  viewport.onScaleChange((scale) => {
    worldContainer.scale.set(scale);
    entityLayer.scale.set(scale);
    tooltipLayer.scale.set(scale);
    playerSystem.setScale(scale);
    // Static per-chunk debug collider outlines still reflect the old zoom until the next
    // chunk load. Left alone deliberately: they're dev-only, and forcing a rebuild here
    // would mean a second entry point into debugRuntime beyond setOverlay.
  });

  window.addEventListener('resize', () => {
    renderer.resize();
    viewport.recompute(renderer.app.screen.width, renderer.app.screen.height);
    camera.viewportWidth = renderer.app.screen.width / viewport.scale;
    camera.viewportHeight = renderer.app.screen.height / viewport.scale;
  });

  debugRuntime.log('[DEBUG] Game loop started');
  requestAnimationFrame(gameLoop);
}
