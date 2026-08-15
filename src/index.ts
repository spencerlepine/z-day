import { Container, Graphics } from 'pixi.js';
import { RenderSystem } from './systems/RenderSystem';
import { TilesetSystem } from './systems/TilesetSystem';
import { MapSystem, type MapChunk } from './systems/MapSystem';
import { TileCullingSystem } from './systems/TileCullingSystem';
import { resetColliderCounter } from './systems/ObjectCulling';
import { AnimationSystem } from './systems/AnimationSystem';
import { PlayerSystem } from './systems/PlayerSystem';
import { resetCamouflage } from './systems/PlayerCamouflage';
import { EnemySystem } from './systems/EnemySystem';
import { DogSystem } from './systems/DogSystem';
import { CombatSystem } from './systems/CombatSystem';
import { ItemSystem } from './systems/ItemSystem';
import { InteractableSystem } from './systems/InteractableSystem';
import { PlacingSystem } from './systems/PlacingSystem';
import { TransitionSystem } from './systems/TransitionSystem';
import { ThrowableSystem } from './systems/ThrowableSystem';
import { BloodSystem } from './systems/BloodSystem';
import { DustSystem } from './systems/DustSystem';
import { DamageNumberSystem } from './systems/DamageNumberSystem';
import { speechBubbleSystem } from './systems/SpeechBubbleSystem';
import { SoundSystem } from './systems/SoundSystem';
import { MusicSystem } from './systems/MusicSystem';
import { Howler } from 'howler';
import { Camera } from './components/Camera';
import { CollisionWorld } from './components/CollisionWorld';
import { GamepadInput } from './components/GamepadInput';
import { Action, Input, InputMode, installInputSourceTracking } from './components/Input';
import { loadGameFont } from './ui/game-text';
import { HudSlotBar } from './ui/HudSlotBar';
import { InventoryMenu } from './ui/InventoryMenu';
import { MapMenu } from './ui/MapMenu';
import { gameStore } from './state/gameStore';
import { debugRuntime, setScreenShakeEnabled, TILE_SIZE } from './constants';
import { viewport } from './systems/ViewportSystem';
import { PLAYER_STATS } from './entities/PlayerConfig';
import { player } from './entities/Player';
import { spriteAtlas } from './systems/SpriteAtlas';
import { initMobileTouchOverlay } from './ui/MobileTouchOverlay';
import { screenManager, ScreenId } from './ui/ScreenManager';
import { TitleScreenUI } from './ui/TitleScreenUI';
import { LoadGameUI } from './ui/LoadGameUI';
import { GuideUI } from './ui/GuideUI';
import { CreditsUI } from './ui/CreditsUI';
import { SettingsUI } from './ui/SettingsUI';
import { PauseUI, PauseAction } from './ui/PauseUI';
import { DeathUI } from './ui/DeathUI';
import { DialogUI } from './ui/DialogUI';
import { DebugHud } from './ui/DebugHud';
import { KeyPressLegendHUD } from './ui/KeyHintHUD';

/** Menu open/close sounds for the inventory and map overlays. */
const INVENTORY_OPEN_SOUND = '/sfx/manually-added/ui/inventory-open.wav';
const INVENTORY_CLOSE_SOUND = '/sfx/manually-added/ui/inventory-close.wav';
const MAP_OPEN_SOUND = '/sfx/manually-added/ui/map-open.wav';
const MAP_CLOSE_SOUND = '/sfx/manually-added/ui/map-close.wav';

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
const loadGameScreen = new LoadGameUI();
const guideScreen = new GuideUI();
const creditsScreen = new CreditsUI();
const settingsScreen = new SettingsUI();
const pauseUI = new PauseUI();
const deathUI = new DeathUI();

screenManager.register(titleScreen);
screenManager.register(loadGameScreen);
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

initMobileTouchOverlay();
requestPersistentStorage();

// Test hook: lets the perf harness in tools/play-tester toggle the debug overlay
// before entering the game. Read-only handle on the store — mutations still go
// through store actions.
(window as unknown as { __gameStore: typeof gameStore }).__gameStore = gameStore;
(window as unknown as { __debugRuntime: typeof debugRuntime }).__debugRuntime = debugRuntime;

/** Dismisses the loading screen and shows the title once state has rehydrated. */
function showTitleScreen() {
  const loadingScreen = document.getElementById('loading-screen');
  if (loadingScreen) {
    loadingScreen.classList.add('hidden');
    setTimeout(() => loadingScreen.remove(), LOADING_SCREEN_FADE_MS);
  }
  const { masterVolume, screenShake, debugOverlay } = gameStore.getState();
  Howler.volume(masterVolume);
  setScreenShakeEnabled(screenShake);
  debugRuntime.setOverlay(debugOverlay);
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

  // Show a loading overlay while the engine initializes
  const bootOverlay = document.createElement('div');
  bootOverlay.id = 'loading-screen';
  bootOverlay.innerHTML = '<div class="loading-sprite"></div><div class="loading-bar"><div class="loading-fill"></div></div>';
  document.getElementById('game-container')!.appendChild(bootOverlay);

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const renderer = new RenderSystem();
  await renderer.init(canvas);

  // Before anything can create a PixiJS Text. Pixi rasterizes a Text once, at construction,
  // with whatever font resolves at that moment — a damage number spawned before the pixel
  // font arrives would be permanently baked in the monospace fallback.
  await loadGameFont();

  const tilesetSystem = new TilesetSystem();
  await tilesetSystem.loadRegistry('/sprites/world/map-tiles/tilesets.json');

  await spriteAtlas.load();
  await spriteAtlas.preloadAll();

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

  // Loot label layer lives on the stage (above the player sprite) but mirrors
  // worldContainer's scroll and scale so labels track world coordinates.
  renderer.stage.sortableChildren = true;
  const lootLabelLayer = new Container();
  lootLabelLayer.scale.set(viewport.scale);
  lootLabelLayer.zIndex = 500;
  renderer.stage.addChild(lootLabelLayer);

  // Walk-behind tiles (walls, fences) draw above the player and enemies, which are
  // stage children, so this layer must sit on the stage too — a child of
  // worldContainer can never outrank them. It mirrors worldContainer's transform,
  // the same trick lootLabelLayer uses, so tiles stay in world coordinates.
  const overheadLayer = new Container();
  overheadLayer.scale.set(viewport.scale);
  overheadLayer.zIndex = 100;
  renderer.stage.addChild(overheadLayer);

  // Speech bubbles (warning popups) must sit above every other world visual, including
  // loot labels, so they get their own stage layer with the highest zIndex — same
  // transform-mirroring trick as lootLabelLayer.
  const speechBubbleLayer = new Container();
  speechBubbleLayer.scale.set(viewport.scale);
  speechBubbleLayer.zIndex = 600;
  renderer.stage.addChild(speechBubbleLayer);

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
    tileCulling.setChunk(chunk, groundLayer, wallLayer, decorationsLayer, overheadLayer);
    redrawDebugTileColliders(chunk);
    musicSystem.playMusic(chunk.ambientMusic ?? null);
    musicSystem.setAmbientSounds(chunk.ambientSounds ?? []);
  }

  const enemySystem = new EnemySystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, worldContainer);
  await enemySystem.init();

  // Test hooks: let the perf harness stress-spawn enemies past the difficulty cap
  // and sample the animation-state count for leak detection.
  (window as unknown as { __enemySystem: EnemySystem }).__enemySystem = enemySystem;
  (window as unknown as { __animationSystem: AnimationSystem }).__animationSystem = animationSystem;

  const dogSystem = new DogSystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, worldContainer, enemySystem, input);
  await dogSystem.init();

  if (chunk) {
    enemySystem.spawnForChunk(chunk);
    dogSystem.spawnForChunk(chunk);
  }

  const playerSystem = new PlayerSystem(animationSystem, collisionWorld, camera, input, viewport.scale, soundSystem);
  await playerSystem.init(renderer.stage);

  playerSystem.setEnemySystem(enemySystem);
  dogSystem.setPlayerSystem(playerSystem);

  const itemSystem = new ItemSystem(worldContainer, mapSystem, collisionWorld, input, soundSystem, lootLabelLayer);
  // Test hook: lets the perf harness drop loot at a known position to verify pickup.
  (window as unknown as { __itemSystem: ItemSystem }).__itemSystem = itemSystem;
  itemSystem.setPlayerSystem(playerSystem);

  const dialogUI = new DialogUI();
  screenManager.register(dialogUI);

  const interactableSystem = new InteractableSystem(worldContainer, input, soundSystem, itemSystem);
  interactableSystem.setFacingGetter(() => playerSystem.getFacingDirection());
  interactableSystem.setPlayerSystem(playerSystem);
  const placingSystem = new PlacingSystem(worldContainer, input, mapSystem, interactableSystem, soundSystem);
  const transitionSystem = new TransitionSystem();

  if (chunk?.interactables) {
    interactableSystem.spawnForChunk(chunk.id, chunk.interactables);
  }
  placingSystem.spawnForChunk(gameStore.getState().currentMap);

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
    }
  }, worldContainer);
  combatSystem.setPlayerSystem(playerSystem);
  combatSystem.setInteractableSystem(interactableSystem);

  const throwableSystem = new ThrowableSystem(worldContainer, mapSystem, enemySystem, soundSystem, animationSystem);
  throwableSystem.setEffectsLayer(effectsLayer);
  await throwableSystem.init();
  combatSystem.setThrowableSystem(throwableSystem);

  const bloodSystem = new BloodSystem(renderer.stage, worldContainer, camera, animationSystem, viewport.scale);
  await bloodSystem.init();
  throwableSystem.setInteractableSystem(interactableSystem);
  throwableSystem.setCamera(camera);
  // Lets a blast cook off placed fuel cans, which chain into further blasts.
  throwableSystem.setPlacingSystem(placingSystem);
  enemySystem.setBloodSystem(bloodSystem);
  enemySystem.setThrowableSystem(throwableSystem);
  placingSystem.setBloodSystem(bloodSystem);

  const damageNumbers = new DamageNumberSystem(worldContainer);
  throwableSystem.setDamageNumberSystem(damageNumbers);
  enemySystem.setDamageNumberSystem(damageNumbers);
  // Required by EnemySystem.damageEnemy — the single choke point every damage source now
  // routes through — so a kill from any source drops loot.
  enemySystem.setItemSystem(itemSystem);

  speechBubbleSystem.init(speechBubbleLayer);

  const dustSystem = new DustSystem(worldContainer, animationSystem);
  dustSystem.setEffectsLayer(effectsLayer);
  await dustSystem.init();
  combatSystem.setDustSystem(dustSystem);
  enemySystem.setDustSystem(dustSystem);
  playerSystem.setDustSystem(dustSystem);
  throwableSystem.setDustSystem(dustSystem);

  const hudSlotBar = new HudSlotBar(input, soundSystem);
  hudSlotBar.setItemSystem(itemSystem);
  hudSlotBar.setDogSystem(dogSystem);
  hudSlotBar.setPlacingSystem(placingSystem);
  const inventoryMenu = new InventoryMenu(input, soundSystem);
  inventoryMenu.setOnDrop((drops) => {
    const pos = gameStore.getState().playerPosition;
    itemSystem.spawnDropBatch(drops, pos.x + 6, pos.y + 7);
  });

  const keyPressLegend = new KeyPressLegendHUD(itemSystem, interactableSystem);
  keyPressLegend.setPlacingSystem(placingSystem);
  keyPressLegend.setDogSystem(dogSystem);

  const mapMenu = new MapMenu(input, mapSystem);

  gameStore.getState().markLocationVisited(gameStore.getState().currentMap);
  gameStore.getState().touchSaveTimestamp();

  let lastTime = performance.now();
  let inventoryOpen = false;
  let mapOpen = false;
  let paused = false;
  let dead = false;
  let dialogOpen = false;

  interactableSystem.setOnDialog((pages, image) => {
    dialogOpen = true;
    input.setMode(InputMode.DIALOG);
    dialogUI.show(pages, image);
  });

  dialogUI.setOnClose(() => {
    dialogOpen = false;
    input.setMode(InputMode.GAMEPLAY);
  });
  let frameCount = 0;
  let fpsAccum = 0;
  let fpsLastReport = performance.now();

  pauseUI.setOnAction((action: PauseAction) => {
    switch (action) {
      case PauseAction.RESUME:
        paused = false;
        input.setMode(InputMode.GAMEPLAY);
        pauseUI.hide();
        break;
      case PauseAction.MAP:
        mapOpen = true;
        soundSystem.play(MAP_OPEN_SOUND);
        input.setMode(InputMode.MAP);
        pauseUI.hide();
        mapMenu.open();
        debugRuntime.log('[DEBUG] screen: pause → map');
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
        inventoryOpen = false;
        mapOpen = false;
        inventoryMenu.close();
        mapMenu.close();
        pauseUI.hide();
        hudSlotBar.setVisible(false);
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
    hudSlotBar.setVisible(false);
    musicSystem.playMusic(null);
    musicSystem.setAmbientSounds([]);
    gameStore.getState().clearSave();
    resetCamouflage();
    screenManager.switchTo(ScreenId.TITLE);
  });

  resumeGameCallback = async () => {
    paused = false;
    dead = false;
    playerSystem.setVisible(true);
    input.setMode(InputMode.GAMEPLAY);
    hudSlotBar.setVisible(true);

    // Reload the current map from state (handles clearSave resetting to spawn map)
    const state = gameStore.getState();
    interactableSystem.clearAll();
    enemySystem.clearAll();
    dogSystem.clearAll();
    combatSystem.clearAll();
    itemSystem.clearAll();
    placingSystem.clearAll();
    throwableSystem.clearAll();
    bloodSystem.clearAll();
    damageNumbers.clearAll();
    speechBubbleSystem.clear();
    dustSystem.clearAll();
    tileCulling.clear();
    effectsLayer.removeChildren();

    const newChunk = await mapSystem.loadChunk(state.currentMap);
    if (newChunk) {
      tileCulling.setChunk(newChunk, groundLayer, wallLayer, decorationsLayer, overheadLayer);
      redrawDebugTileColliders(newChunk);
      if (newChunk.interactables) {
        interactableSystem.spawnForChunk(newChunk.id, newChunk.interactables);
      }
      placingSystem.spawnForChunk(newChunk.id);
      enemySystem.spawnForChunk(newChunk);
      dogSystem.spawnForChunk(newChunk);
      musicSystem.playMusic(newChunk.ambientMusic ?? null);
      musicSystem.setAmbientSounds(newChunk.ambientSounds ?? []);
      camera.follow(
        player.centerX,
        player.centerY,
      );
      worldContainer.x = -camera.x * viewport.scale;
      worldContainer.y = -camera.y * viewport.scale;
      lootLabelLayer.x = worldContainer.x;
      lootLabelLayer.y = worldContainer.y;
      overheadLayer.x = worldContainer.x;
      overheadLayer.y = worldContainer.y;
      speechBubbleLayer.x = worldContainer.x;
      speechBubbleLayer.y = worldContainer.y;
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
    itemSystem.dropPlayerItems();
    playerSystem.setVisible(false);
    enemySystem.setPlayerDead(true);
    hudSlotBar.setVisible(false);
    deathUI.show();
  }

  // Dismiss boot loading overlay, then show the HUD
  bootOverlay.classList.add('hidden');
  setTimeout(() => bootOverlay.remove(), LOADING_SCREEN_FADE_MS);

  hudSlotBar.setVisible(true);
  input.setMode(InputMode.GAMEPLAY);

  /**
   * Main loop. Each frame takes exactly one path depending on the current mode, and most
   * modes early-return: death, pause, map, dialog, and transitions each run only what
   * they need and skip gameplay entirely. Only the final branch ticks the full
   * simulation.
   */
  function gameLoop(now: number) {
    // Read last frame's collider tally into the HUD, then zero it so this frame's
    // per-entity broadphase queries accumulate cleanly.
    DebugHud.update(now);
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
    if (dead || paused || mapOpen || inventoryOpen || dialogOpen || transitionSystem.transitioning
        || placingSystem.isActive() || input.getMode() !== InputMode.GAMEPLAY) {
      playerSystem.cancelRoll();
    }

    if (dead) {
      enemySystem.update(rawDt);
      dogSystem.update(rawDt);
      bloodSystem.update(rawDt);
      dustSystem.update(rawDt);
      camera.updateShake(rawDt);
      tileCulling.update(camera);
      worldContainer.x = -camera.x * viewport.scale;
      worldContainer.y = -camera.y * viewport.scale;
      lootLabelLayer.x = worldContainer.x;
      lootLabelLayer.y = worldContainer.y;
      overheadLayer.x = worldContainer.x;
      overheadLayer.y = worldContainer.y;
      speechBubbleLayer.x = worldContainer.x;
      speechBubbleLayer.y = worldContainer.y;
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (input.justPressed(Action.PAUSE)) {
      if (mapOpen) {
        mapOpen = false;
        mapMenu.close();
      }
      paused = !paused;
      if (paused) {
        input.setMode(InputMode.PAUSE);
        pauseUI.show();
      } else {
        input.setMode(InputMode.GAMEPLAY);
        pauseUI.hide();
      }
      debugRuntime.log(`[DEBUG] screen: ${paused ? 'gameplay → pause' : 'pause → gameplay'}`);
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (mapOpen && input.justPressed(Action.BACK)) {
      mapOpen = false;
      soundSystem.play(MAP_CLOSE_SOUND);
      input.setMode(InputMode.PAUSE);
      mapMenu.close();
      pauseUI.show();
      debugRuntime.log('[DEBUG] screen: map → pause');
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (paused) {
      if (mapOpen) {
        mapMenu.update();
      } else if (input.justPressed(Action.INVENTORY_OPEN)) {
        mapOpen = true;
        soundSystem.play(MAP_OPEN_SOUND);
        input.setMode(InputMode.MAP);
        pauseUI.hide();
        mapMenu.open();
        debugRuntime.log('[DEBUG] screen: pause → map');
      }
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (dialogOpen) {
      if (input.justPressed(Action.ATTACK)) {
        if (dialogUI.isOnLastPage()) {
          dialogUI.hide();
        } else {
          dialogUI.nextPage();
        }
      }
      if (input.justPressed(Action.BACK)) {
        dialogUI.hide();
      }
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (transitionSystem.transitioning) {
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (input.justPressed(Action.INVENTORY_OPEN) && !inventoryOpen) {
      inventoryOpen = true;
      soundSystem.play(INVENTORY_OPEN_SOUND);
      input.setMode(InputMode.INVENTORY);
      inventoryMenu.open();
      hudSlotBar.setVisible(false);
      keyPressLegend.setVisible(false);
      debugRuntime.log('[DEBUG] screen: gameplay → inventory');
    }

    // The menu claims the Back press while it's mid-equip, so cancelling a slot selection
    // doesn't also tear the whole inventory down.
    if (inventoryOpen && input.justPressed(Action.BACK) && !inventoryMenu.tryCancelSelectMode()) {
      inventoryOpen = false;
      soundSystem.play(INVENTORY_CLOSE_SOUND);
      input.setMode(InputMode.GAMEPLAY);
      inventoryMenu.close();
      hudSlotBar.setVisible(true);
      debugRuntime.log('[DEBUG] screen: inventory → gameplay');
    }

    if (inventoryOpen) {
      inventoryMenu.update();
      hudSlotBar.update();
    } else if (mapOpen) {
      mapMenu.update();
    } else {
      // The t0..t6 stamps feed the [PERF] line below, which only prints when the
      // overlay is on — so skip the clock reads entirely when it's off.
      const perf = debugRuntime.overlayEnabled;
      const stamp = () => (perf ? performance.now() : 0);
      const t0 = stamp();
      placingSystem.update(rawDt);
      if (placingSystem.isActive()) {
        keyPressLegend.update();
        hudSlotBar.update();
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
      const t1 = stamp();
      interactableSystem.update(rawDt);
      const t2 = stamp();
      playerSystem.setAttacking(combatSystem.playerIsAttacking);
      playerSystem.update(rawDt);
      // After playerSystem so the bubble re-anchors to this frame's player position.
      speechBubbleSystem.update(rawDt);
      const t3 = stamp();
      enemySystem.update(rawDt);
      dogSystem.update(rawDt);
      const t4 = stamp();
      itemSystem.update(rawDt);
      keyPressLegend.update();
      // Auto-equip tool when the hint is active. Shares X with the roll: a roll needs a
      // held movement key, so a stationary press can only mean equip and the two uses
      // never contend. KeyHintHUD labels the same Action, so they can't disagree.
      const autoEquipId = keyPressLegend.getAutoEquipItemId();
      const movement = input.getMovementVector();
      const standingStill = movement.x === 0 && movement.y === 0;
      if (autoEquipId && standingStill && input.justPressed(Action.MISC)) {
        const st = gameStore.getState();
        const slotIdx = st.equippedSlots.indexOf(autoEquipId);
        if (slotIdx >= 0) {
          gameStore.setState({ activeSlotIndex: slotIdx });
        } else {
          st.equipToSlot(autoEquipId);
        }
      }
      const t5 = stamp();
      hudSlotBar.update();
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
      worldContainer.x = -camera.x * viewport.scale;
      worldContainer.y = -camera.y * viewport.scale;
      lootLabelLayer.x = worldContainer.x;
      lootLabelLayer.y = worldContainer.y;
      overheadLayer.x = worldContainer.x;
      overheadLayer.y = worldContainer.y;
      speechBubbleLayer.x = worldContainer.x;
      speechBubbleLayer.y = worldContainer.y;

      const openedDoors = interactableSystem.getOpenedDoorsWithDestination();
      for (const door of openedDoors) {
        if (playerOverlapsDoor(door)) {
          transitionSystem.transition(
            door.destination,
            () => {
              interactableSystem.clearAll();
              enemySystem.clearAll();
              dogSystem.clearAll();
              combatSystem.clearAll();
              itemSystem.clearAll();
              placingSystem.clearAll();
              throwableSystem.clearAll();
              bloodSystem.clearAll();
              dustSystem.clearAll();
              tileCulling.clear();
              effectsLayer.removeChildren();
            },
            async (mapId) => {
              const newChunk = await mapSystem.loadChunk(mapId);
              if (!newChunk) return undefined;
              tileCulling.setChunk(newChunk, groundLayer, wallLayer, decorationsLayer, overheadLayer);
              collisionWorld.setActiveChunk(newChunk);
              redrawDebugTileColliders(newChunk);
              if (newChunk.interactables) {
                interactableSystem.spawnForChunk(newChunk.id, newChunk.interactables);
              }
              placingSystem.spawnForChunk(newChunk.id);
              enemySystem.spawnForChunk(newChunk);
              gameStore.getState().updatePosition({
                x: newChunk.spawnX * TILE_SIZE,
                y: newChunk.spawnY * TILE_SIZE,
              });
              dogSystem.spawnForChunk(newChunk);
              musicSystem.playMusic(newChunk.ambientMusic ?? null);
              musicSystem.setAmbientSounds(newChunk.ambientSounds ?? []);
              gameStore.getState().setCurrentMap(newChunk.id);
              gameStore.getState().markLocationVisited(newChunk.id);
              debugRuntime.log(`[DEBUG] map transition: → ${newChunk.id} spawn tile:(${newChunk.spawnX},${newChunk.spawnY})`);
              camera.follow(
                newChunk.spawnX * TILE_SIZE + PLAYER_STATS.hitboxW / 2,
                newChunk.spawnY * TILE_SIZE + PLAYER_STATS.hitboxH / 2,
              );
              worldContainer.x = -camera.x * viewport.scale;
              worldContainer.y = -camera.y * viewport.scale;
              tileCulling.update(camera);
              return { name: newChunk.name, difficulty: newChunk.difficulty };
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
    lootLabelLayer.scale.set(scale);
    overheadLayer.scale.set(scale);
    speechBubbleLayer.scale.set(scale);
    playerSystem.setScale(scale);
    bloodSystem.setScale(scale);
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
