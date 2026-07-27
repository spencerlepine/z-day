/**
 * Game Entry Point — boots the engine and starts the core loop.
 *
 * Game Loop (runs via requestAnimationFrame each frame):
 *  1. Delta Time Calculation — elapsed time since last frame for frame-rate-independent movement
 *  2. Input Polling — read active keyboard actions
 *  3. Physics Resolution — compute velocity, AABB collision check against solid tiles, resolve
 *  4. State Update — write new player position to Zustand store
 *  5. Animation Tick — advance sprite frame counters
 *  6. Camera Update — center viewport on player world position
 *  7. Enemy AI — update enemy state machines, movement, attacks
 *  8. Combat — process player attacks, damage resolution
 *  9. Render — PixiJS draws visible sprites to canvas
 *
 * System Boundaries:
 *  - RenderSystem: PixiJS app lifecycle, draw calls
 *  - MapSystem: chunk loading, tile data, collider extraction
 *  - AnimationSystem: sprite frame sequencing, state machine
 *  - EnemySystem: enemy spawning, AI state machine, death
 *  - CombatSystem: player attack input, damage resolution
 *  - SoundSystem: Howler.js audio playback
 *  - Camera: viewport offset, frustum culling queries
 *  - Input: keyboard event capture, action mapping
 *  - Physics: AABB intersection tests, velocity resolution
 */
import { Container } from 'pixi.js';
import { RenderSystem } from './systems/RenderSystem';
import { TilesetSystem } from './systems/TilesetSystem';
import { MapSystem } from './systems/MapSystem';
import { TileCullingSystem } from './systems/TileCullingSystem';
import { AnimationSystem } from './systems/AnimationSystem';
import { PlayerSystem } from './systems/PlayerSystem';
import { EnemySystem } from './systems/EnemySystem';
import { CombatSystem } from './systems/CombatSystem';
import { ItemSystem } from './systems/ItemSystem';
import { InteractableSystem } from './systems/InteractableSystem';
import { PlacingSystem } from './systems/PlacingSystem';
import { TransitionSystem } from './systems/TransitionSystem';
import { ThrowableSystem } from './systems/ThrowableSystem';
import { BloodSystem } from './systems/BloodSystem';
import { DustSystem } from './systems/DustSystem';
import { SoundSystem } from './systems/SoundSystem';
import { MusicSystem } from './systems/MusicSystem';
import { Howler } from 'howler';
import { Camera } from './components/Camera';
import { Input } from './components/Input';
import { HudSlotBar } from './ui/HudSlotBar';
import { InventoryMenu } from './ui/InventoryMenu';
import { MapMenu } from './ui/MapMenu';
import { PauseMenu } from './ui/PauseMenu';
import { gameStore } from './state/gameStore';
import { DEBUG_MODE, SCALE, TILE_SIZE } from './constants';
import { PLAYER_STATS } from './entities/PlayerConfig';
import { spriteAtlas } from './systems/SpriteAtlas';
import { initMobileTouchOverlay } from './ui/MobileTouchOverlay';

function unlockAudio() {
  if (Howler.ctx && Howler.ctx.state === 'suspended') {
    Howler.ctx.resume();
  }
  document.removeEventListener('pointerdown', unlockAudio);
  document.removeEventListener('keydown', unlockAudio);
}
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);

async function requestPersistentStorage() {
  if (navigator.storage?.persist) {
    const persisted = await navigator.storage.persisted();
    if (!persisted) {
      const granted = await navigator.storage.persist();
      if (DEBUG_MODE) console.log(`[Storage] Persistence ${granted ? 'granted' : 'best-effort'}`);
    }
  }
}

async function boot() {
  if (DEBUG_MODE) console.log('[DEBUG] Game boot started');
  requestPersistentStorage();
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  const renderer = new RenderSystem();
  await renderer.init(canvas);

  const tilesetSystem = new TilesetSystem();
  await tilesetSystem.loadRegistry('/sprites/world/map-tiles/tilesets.json');

  await spriteAtlas.load();
  await spriteAtlas.preloadAll();

  const mapSystem = new MapSystem(tilesetSystem);
  const tileCulling = new TileCullingSystem(tilesetSystem);
  const animationSystem = new AnimationSystem();
  const camera = new Camera(renderer.app.screen.width / SCALE, renderer.app.screen.height / SCALE);
  const input = new Input();
  const soundSystem = new SoundSystem();
  const musicSystem = new MusicSystem();

  const chunk = await mapSystem.loadChunk(gameStore.getState().currentMap);

  const worldContainer = new Container();
  worldContainer.scale.set(SCALE);
  renderer.stage.addChild(worldContainer);

  // Layered map rendering so ground-level effects sit between the floor and
  // the walls/buildings:
  //   groundLayer (floor tiles) < effectsLayer (fire, explosions, dust…) < wallLayer
  // Enemies, chests and other dynamic entities are added to worldContainer
  // after these, so they still draw on top of the walls. Any transient effect
  // animation (see AnimationSystem effects) can be parented into effectsLayer
  // to render below walls but above the floor.
  const groundLayer = new Container();
  const effectsLayer = new Container();
  const wallLayer = new Container();
  worldContainer.addChild(groundLayer);
  worldContainer.addChild(effectsLayer);
  worldContainer.addChild(wallLayer);

  if (chunk) {
    tileCulling.setChunk(chunk, groundLayer, wallLayer);
    musicSystem.playMusic(chunk.ambientMusic ?? null);
    musicSystem.setAmbientSounds(chunk.ambientSounds ?? []);
  }

  const enemySystem = new EnemySystem(animationSystem, mapSystem, camera, soundSystem, worldContainer);
  await enemySystem.init();

  if (chunk) {
    enemySystem.spawnForChunk(chunk);
  }

  const playerSystem = new PlayerSystem(animationSystem, mapSystem, camera, input, SCALE, soundSystem);
  await playerSystem.init(renderer.stage);

  const itemSystem = new ItemSystem(worldContainer, mapSystem, input, soundSystem);

  const interactableSystem = new InteractableSystem(worldContainer, input, soundSystem, itemSystem);
  interactableSystem.setCamera(camera);
  playerSystem.setInteractableSystem(interactableSystem);
  interactableSystem.setFacingGetter(() => playerSystem.getFacingDirection());
  const placingSystem = new PlacingSystem(worldContainer, input, mapSystem, interactableSystem, soundSystem);
  itemSystem.setInteractableSystem(interactableSystem);
  itemSystem.setPlacingSystem(placingSystem);
  const transitionSystem = new TransitionSystem();

  if (chunk?.interactables) {
    interactableSystem.spawnForChunk(chunk.id, chunk.interactables);
  }
  placingSystem.spawnForChunk(gameStore.getState().currentMap);

  placingSystem.setEnemySystem(enemySystem);

  const combatSystem = new CombatSystem(input, soundSystem, enemySystem, animationSystem, itemSystem, mapSystem, () => {
    itemSystem.clearAll();
    const currentChunk = mapSystem.getChunk(gameStore.getState().currentMap);
    if (currentChunk) enemySystem.spawnForChunk(currentChunk);
  }, worldContainer);
  combatSystem.setPlayerSystem(playerSystem);

  const throwableSystem = new ThrowableSystem(worldContainer, mapSystem, enemySystem, itemSystem, soundSystem, animationSystem);
  throwableSystem.setEffectsLayer(effectsLayer);
  await throwableSystem.init();
  combatSystem.setThrowableSystem(throwableSystem);

  // BloodSystem is constructed after the player sprite is added to the stage, so
  // player blood (added to the stage) renders on TOP of the player. Enemy blood
  // is added to the worldContainer, so it renders in front of the enemy but
  // behind the player (the world container draws beneath the player sprite).
  const bloodSystem = new BloodSystem(renderer.stage, worldContainer, camera, animationSystem, SCALE);
  await bloodSystem.init();
  combatSystem.setBloodSystem(bloodSystem);
  throwableSystem.setBloodSystem(bloodSystem);
  throwableSystem.setInteractableSystem(interactableSystem);
  throwableSystem.setCamera(camera);
  enemySystem.setBloodSystem(bloodSystem);
  placingSystem.setBloodSystem(bloodSystem);

  const dustSystem = new DustSystem(worldContainer, animationSystem);
  dustSystem.setEffectsLayer(effectsLayer);
  await dustSystem.init();
  combatSystem.setDustSystem(dustSystem);

  const hudSlotBar = new HudSlotBar(input, soundSystem);
  hudSlotBar.setItemSystem(itemSystem);
  const inventoryMenu = new InventoryMenu(input, soundSystem);
  inventoryMenu.setOnDrop((itemId) => {
    const state = gameStore.getState();
    const pos = state.playerPosition;
    itemSystem.spawnDrop(itemId, 1, pos.x + 6, pos.y + 7);
  });

  const mapMenu = new MapMenu(input, mapSystem);
  const pauseMenu = new PauseMenu();

  gameStore.getState().markLocationVisited(gameStore.getState().currentMap);

  const INVENTORY_OPEN_SOUND = '/sfx/interface/inventory-open.wav';
  const INVENTORY_CLOSE_SOUND = '/sfx/interface/inventory-close.wav';
  const MAP_OPEN_SOUND = '/sfx/interface/map-open.wav';
  const MAP_CLOSE_SOUND = '/sfx/interface/map-close.wav';

  let lastTime = performance.now();
  let inventoryOpen = false;
  let mapOpen = false;
  let paused = false;
  let frameCount = 0;
  let fpsAccum = 0;
  let fpsLastReport = performance.now();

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

  function gameLoop(now: number) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;

    if (input.justPressed('pause')) {
      if (mapOpen) {
        mapOpen = false;
        mapMenu.close();
      }
      paused = !paused;
      if (paused) {
        input.setMode('pause');
        pauseMenu.open();
      } else {
        input.setMode('gameplay');
        pauseMenu.close();
      }
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (mapOpen && input.justPressed('back')) {
      mapOpen = false;
      soundSystem.play(MAP_CLOSE_SOUND);
      input.setMode('pause');
      mapMenu.close();
      pauseMenu.open();
      input.clearJustPressed();
      requestAnimationFrame(gameLoop);
      return;
    }

    if (paused) {
      if (mapOpen) {
        mapMenu.update();
      } else if (input.justPressed('inventory_open')) {
        mapOpen = true;
        soundSystem.play(MAP_OPEN_SOUND);
        input.setMode('map');
        pauseMenu.close();
        mapMenu.open();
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

    if (input.justPressed('inventory_open') && !inventoryOpen) {
      inventoryOpen = true;
      soundSystem.play(INVENTORY_OPEN_SOUND);
      input.setMode('inventory');
      inventoryMenu.open();
      hudSlotBar.setVisible(false);
    }

    if (inventoryOpen && input.justPressed('inventory_open')) {
      inventoryOpen = false;
      soundSystem.play(INVENTORY_CLOSE_SOUND);
      input.setMode('gameplay');
      inventoryMenu.close();
      hudSlotBar.setVisible(true);
    }

    if (inventoryOpen) {
      inventoryMenu.update();
      hudSlotBar.update();
    } else if (mapOpen) {
      mapMenu.update();
    } else {
      const t0 = performance.now();
      placingSystem.update(rawDt);
      if (placingSystem.isActive()) {
        hudSlotBar.update();
        input.clearJustPressed();
        requestAnimationFrame(gameLoop);
        return;
      }
      combatSystem.update(rawDt);
      throwableSystem.update(rawDt);
      bloodSystem.update(rawDt);
      dustSystem.update(rawDt);
      const t1 = performance.now();
      interactableSystem.update(rawDt);
      const t2 = performance.now();
      playerSystem.setAttacking(combatSystem.playerIsAttacking);
      playerSystem.update(rawDt, placingSystem.getColliders());
      const t3 = performance.now();
      enemySystem.update(rawDt, interactableSystem.getColliders().concat(placingSystem.getColliders()));
      const t4 = performance.now();
      itemSystem.update(rawDt);
      const t5 = performance.now();
      hudSlotBar.update();
      const t6 = performance.now();

      frameCount++;
      fpsAccum += rawDt;
      if (DEBUG_MODE) {
        const now2 = performance.now();
        if (now2 - fpsLastReport >= 2000) {
          const fps = frameCount / fpsAccum;
          console.log(`[PERF] FPS=${fps.toFixed(1)} frameTime=${(fpsAccum/frameCount*1000).toFixed(1)}ms | combat=${(t1-t0).toFixed(2)} interact=${(t2-t1).toFixed(2)} player=${(t3-t2).toFixed(2)} enemy=${(t4-t3).toFixed(2)} item=${(t5-t4).toFixed(2)} hud=${(t6-t5).toFixed(2)} logic=${(t6-t0).toFixed(2)}ms | sprites=${worldContainer.children.length}`);
          frameCount = 0;
          fpsAccum = 0;
          fpsLastReport = now2;
        }
      }

      camera.updateShake(rawDt);
      tileCulling.update(camera);
      worldContainer.x = -camera.x * SCALE;
      worldContainer.y = -camera.y * SCALE;

      const openedDoors = interactableSystem.getOpenedDoorsWithDestination();
      for (const door of openedDoors) {
        if (playerOverlapsDoor(door)) {
          transitionSystem.transition(
            door.destination,
            () => {
              interactableSystem.clearAll();
              enemySystem.clearAll();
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
              tileCulling.setChunk(newChunk, groundLayer, wallLayer);
              if (newChunk.interactables) {
                interactableSystem.spawnForChunk(newChunk.id, newChunk.interactables);
              }
              placingSystem.spawnForChunk(newChunk.id);
              enemySystem.spawnForChunk(newChunk);
              musicSystem.playMusic(newChunk.ambientMusic ?? null);
              musicSystem.setAmbientSounds(newChunk.ambientSounds ?? []);
              gameStore.getState().updatePosition({
                x: newChunk.spawnX * TILE_SIZE,
                y: newChunk.spawnY * TILE_SIZE,
              });
              gameStore.getState().setCurrentMap(newChunk.id);
              gameStore.getState().markLocationVisited(newChunk.id);
              camera.follow(
                newChunk.spawnX * TILE_SIZE + PLAYER_STATS.hitboxW / 2,
                newChunk.spawnY * TILE_SIZE + PLAYER_STATS.hitboxH / 2,
              );
              worldContainer.x = -camera.x * SCALE;
              worldContainer.y = -camera.y * SCALE;
              // Build the first chunk of tiles while the overlay is still black.
              // The game loop's tileCulling.update is gated behind `transitioning`,
              // so without this the screen fades to reveal a blank background before
              // any tile is drawn. setChunk reset lastRect, so this triggers a full build.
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

  window.addEventListener('resize', () => {
    renderer.resize();
    camera.viewportWidth = renderer.app.screen.width / SCALE;
    camera.viewportHeight = renderer.app.screen.height / SCALE;
  });

  const loadingScreen = document.getElementById('loading-screen');
  if (loadingScreen) {
    loadingScreen.classList.add('hidden');
    setTimeout(() => loadingScreen.remove(), 400);
  }

  if (DEBUG_MODE) console.log('[DEBUG] Game loop started');
  requestAnimationFrame(gameLoop);
}

initMobileTouchOverlay();
boot();
