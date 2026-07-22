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
 *  7. Render — PixiJS draws visible sprites to canvas
 *
 * System Boundaries:
 *  - RenderSystem: PixiJS app lifecycle, draw calls
 *  - MapSystem: chunk loading, tile data, collider extraction
 *  - AnimationSystem: sprite frame sequencing, state machine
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
import { Camera } from './components/Camera';
import { Input } from './components/Input';
import { gameStore } from './state/gameStore';

const SCALE = 2;

async function boot() {
  console.log('[DEBUG] Game boot started');
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  const renderer = new RenderSystem();
  await renderer.init(canvas);

  const tilesetSystem = new TilesetSystem();
  await tilesetSystem.load('/sprites/map/tilesets.json'); // TODO: refactor this and move it into TilesetSystem class

  const mapSystem = new MapSystem(tilesetSystem);
  const animationSystem = new AnimationSystem();
  const camera = new Camera(renderer.app.screen.width / SCALE, renderer.app.screen.height / SCALE);
  const input = new Input();

  const chunk = await mapSystem.loadChunk(gameStore.getState().currentMap);

  const worldContainer = new Container();
  worldContainer.scale.set(SCALE);
  renderer.stage.addChild(worldContainer);

  const mapLayer = new Container();
  worldContainer.addChild(mapLayer);

  if (chunk) {
    mapSystem.buildChunk(mapLayer, chunk);
  }

  const playerSystem = new PlayerSystem(animationSystem, mapSystem, camera, input, SCALE);
  await playerSystem.init(renderer.stage);

  let lastTime = performance.now();

  function gameLoop(now: number) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    playerSystem.update(dt);

    worldContainer.x = -camera.x * SCALE;
    worldContainer.y = -camera.y * SCALE;

    requestAnimationFrame(gameLoop);
  }

  console.log('[DEBUG] Game loop started');
  requestAnimationFrame(gameLoop);
}

boot();
