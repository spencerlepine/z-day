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
import { AnimationSystem } from './systems/AnimationSystem';
import { PlayerSystem } from './systems/PlayerSystem';
import { EnemySystem } from './systems/EnemySystem';
import { CombatSystem } from './systems/CombatSystem';
import { ItemSystem } from './systems/ItemSystem';
import { SoundSystem } from './systems/SoundSystem';
import { Camera } from './components/Camera';
import { Input } from './components/Input';
import { HudSlotBar } from './ui/HudSlotBar';
import { InventoryMenu } from './ui/InventoryMenu';
import { gameStore } from './state/gameStore';
import { SCALE } from './constants';

async function boot() {
  console.log('[DEBUG] Game boot started');
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  const renderer = new RenderSystem();
  await renderer.init(canvas);

  const tilesetSystem = new TilesetSystem();
  await tilesetSystem.loadRegistry('/sprites/map/tilesets.json');

  const mapSystem = new MapSystem(tilesetSystem);
  const animationSystem = new AnimationSystem();
  const camera = new Camera(renderer.app.screen.width / SCALE, renderer.app.screen.height / SCALE);
  const input = new Input();
  const soundSystem = new SoundSystem();

  const chunk = await mapSystem.loadChunk(gameStore.getState().currentMap);

  const worldContainer = new Container();
  worldContainer.scale.set(SCALE);
  renderer.stage.addChild(worldContainer);

  const mapLayer = new Container();
  worldContainer.addChild(mapLayer);

  if (chunk) {
    mapSystem.buildChunk(mapLayer, chunk);
  }

  const enemySystem = new EnemySystem(animationSystem, mapSystem, camera, soundSystem, worldContainer);
  await enemySystem.init();

  if (chunk) {
    enemySystem.spawnForChunk(chunk);
  }

  const playerSystem = new PlayerSystem(animationSystem, mapSystem, camera, input, SCALE);
  await playerSystem.init(renderer.stage);

  const itemSystem = new ItemSystem(worldContainer, mapSystem, input, soundSystem);

  const combatSystem = new CombatSystem(input, soundSystem, enemySystem, animationSystem, itemSystem, () => {
    itemSystem.clearAll();
    const currentChunk = mapSystem.getChunk(gameStore.getState().currentMap);
    if (currentChunk) enemySystem.spawnForChunk(currentChunk);
  });

  const hudSlotBar = new HudSlotBar(input);
  const inventoryMenu = new InventoryMenu(input);
  inventoryMenu.setOnDrop((itemId) => {
    const state = gameStore.getState();
    const pos = state.playerPosition;
    itemSystem.spawnDrop(itemId, 1, pos.x + 6, pos.y + 7);
  });

  let lastTime = performance.now();
  let inventoryOpen = false;

  function gameLoop(now: number) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;

    if (input.justPressed('inventory_open')) {
      if (!inventoryOpen) {
        inventoryOpen = true;
        input.setMode('inventory');
        inventoryMenu.open();
      } else {
        inventoryOpen = false;
        input.setMode('gameplay');
        inventoryMenu.close();
      }
    }

    if (inventoryOpen) {
      inventoryMenu.update();
      hudSlotBar.update();
    } else {
      combatSystem.update(rawDt);
      playerSystem.setAttacking(combatSystem.playerIsAttacking);
      playerSystem.update(rawDt);
      enemySystem.update(rawDt);
      itemSystem.update(rawDt);
      hudSlotBar.update();

      worldContainer.x = -camera.x * SCALE;
      worldContainer.y = -camera.y * SCALE;
    }

    input.clearJustPressed();
    requestAnimationFrame(gameLoop);
  }

  const loadingScreen = document.getElementById('loading-screen');
  if (loadingScreen) {
    loadingScreen.classList.add('hidden');
    setTimeout(() => loadingScreen.remove(), 400);
  }

  console.log('[DEBUG] Game loop started');
  requestAnimationFrame(gameLoop);
}

boot();
