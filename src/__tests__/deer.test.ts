import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { buildComponentGrid } from '../components/Pathfinding';
import type { AABB } from '../components/Physics';
import { TILE_SIZE } from '../constants';
import { Direction } from '../entities/Direction';
import { Deer, DeerState } from '../entities/actors/Deer';
import { DEER_TYPES, DeerType } from '../entities/actors/DeerTypes';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { player } from '../entities/actors/Player';
import type { LootDrop } from '../entities/items/ItemRegistry';
import { gameStore } from '../state/gameStore';
import { DeerSystem } from '../systems/actors/DeerSystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type { CollisionWorld } from '../components/CollisionWorld';
import type { DeathAnimationSystem } from '../systems/feedback/DeathAnimationSystem';
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';
import { seedSimRandom } from '../Rng';

/**
 * An ASCII map: `#` a wall, `F` forest floor, `.` open ground outside the forest. The player
 * stands in the west field; the forest is the east half.
 */
const ROWS = [
  '##############################',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '#.............FFFFFFFFFFFFFFF#',
  '##############################',
];
const WIDTH = ROWS[0].length;
const HEIGHT = ROWS.length;
const charAt = (col: number, row: number) => ROWS[row]?.[col] ?? '#';
const WALL_GID = 2;

const overlaps = (a: AABB, b: AABB) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const WALLS: AABB[] = [];
for (let row = 0; row < HEIGHT; row++) {
  for (let col = 0; col < WIDTH; col++) {
    if (charAt(col, row) === '#') WALLS.push({ x: col * TILE_SIZE, y: row * TILE_SIZE, width: TILE_SIZE, height: TILE_SIZE });
  }
}
const isSolid = (col: number, row: number) => charAt(col, row) === '#';
const isBoxClear = (box: AABB) => !WALLS.some((w) => overlaps(box, w));
const componentGrid = buildComponentGrid(WIDTH, HEIGHT, isSolid);
const solidGrid = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => (isSolid(i % WIDTH, Math.floor(i / WIDTH)) ? 1 : 0));
const forestMask = (forest: boolean) =>
  Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => (forest && charAt(i % WIDTH, Math.floor(i / WIDTH)) === 'F' ? 1 : 0));

const CHUNK = {
  id: 'deer_test',
  width: WIDTH,
  height: HEIGHT,
  tileSize: TILE_SIZE,
  spawnX: 2,
  spawnY: 2,
  tilesets: [],
  layers: [{ name: 'structures', data: Array.from({ length: WIDTH * HEIGHT }, (_, i) => (solidGrid[i] ? WALL_GID : 0)) }],
  interactables: [],
} as unknown as MapChunk;

const DT = 1 / 60;

function placePlayerAt(col: number, row: number) {
  gameStore.getState().updatePosition({
    x: col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2,
    y: row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2,
  });
}

interface Harness {
  system: DeerSystem;
  sounds: string[];
  drops: LootDrop[][];
  corpses: Deer[];
}

function makeSystem(hasForest = true): Harness {
  const sounds: string[] = [];
  const drops: LootDrop[][] = [];
  const corpses: Deer[] = [];
  const animationSystem = {
    load: async () => {},
    getSet: () => undefined,
    play: () => {},
    update: () => null,
    reset: () => {},
    headroom: () => 0,
  } as unknown as AnimationSystem;
  const forest = forestMask(hasForest);
  const mapSystem = {
    isTileSolid: (gid: number) => gid === WALL_GID,
    getSolidGrid: () => solidGrid,
    getComponentGrid: () => componentGrid,
    getPlayableMask: () => new Uint8Array(WIDTH * HEIGHT).fill(1),
    getForestMask: () => forest,
  } as unknown as MapSystem;
  // Moves straight unless the destination overlaps a wall — enough for walking legs and bolts.
  const collisionWorld = {
    chunk: CHUNK,
    dynamicColliders: [],
    actorColliders: [],
    actorBlockers: [],
    refresh: () => {},
    isBoxClear: (box: AABB) => isBoxClear(box),
    isSegmentClear: () => true,
    resolve: (box: AABB, v: { x: number; y: number }) =>
      (isBoxClear({ ...box, x: box.x + v.x, y: box.y + v.y }) ? v : { x: 0, y: 0 }),
  } as unknown as CollisionWorld;
  const camera = new Camera(WIDTH * TILE_SIZE * 2, HEIGHT * TILE_SIZE * 2);
  camera.follow(WIDTH * TILE_SIZE / 2, HEIGHT * TILE_SIZE / 2);
  const soundSystem = {
    playAt: (path: string) => { sounds.push(path); },
    playAtOnce: (path: string | null) => { if (path) sounds.push(path); },
  } as unknown as SoundSystem;
  const system = new DeerSystem(animationSystem, mapSystem, collisionWorld, camera, soundSystem, new Container(), new Container());
  system.setLootDropper({ dropLoot: (d) => { drops.push(d); } });
  system.setDeathAnimationSystem({ play: (e: Deer) => { corpses.push(e); } } as unknown as DeathAnimationSystem);
  return { system, sounds, drops, corpses };
}

/** Spawns until the herd roll lands — the herd is the subject, not the dice. */
async function spawnedSystem(): Promise<Harness> {
  const made = makeSystem();
  await made.system.init();
  for (let i = 0; i < 100 && made.system.getDeer().length === 0; i++) made.system.spawnForChunk(CHUNK);
  expect(made.system.getDeer().length).toBeGreaterThan(0);
  return made;
}

const tileOf = (deer: Deer) => ({ col: Math.floor(deer.centerX / TILE_SIZE), row: Math.floor(deer.centerY / TILE_SIZE) });

describe('DeerSystem', () => {
  beforeEach(() => {
    // The soak tests below run on the system's own rolls: seeded, so a failure replays.
    seedSimRandom(12);
    placePlayerAt(2, 7);
  });

  it('spawns nothing indoors or on a map with no forest', async () => {
    for (const [chunk, forest] of [[{ ...CHUNK, indoor: true }, true], [CHUNK, false]] as const) {
      const { system } = makeSystem(forest);
      await system.init();
      for (let i = 0; i < 30; i++) system.spawnForChunk(chunk);
      expect(system.getDeer().length).toBe(0);
    }
  });

  it('spawns only on forest floor, and never a fawn without a doe', async () => {
    for (let n = 0; n < 40; n++) {
      const { system } = await spawnedSystem();
      const herd = system.getDeer();
      for (const deer of herd) {
        const { col, row } = tileOf(deer);
        expect(charAt(col, row)).toBe('F');
      }
      if (herd.some((d) => d.typeName === DeerType.FAWN)) {
        expect(herd.some((d) => d.typeName === DeerType.DOE)).toBe(true);
      }
    }
  });

  it('bolts away from the player with a snort, then settles back into wandering', async () => {
    const { system, sounds } = await spawnedSystem();
    const deer = system.getDeer()[0];
    gameStore.getState().updatePosition({ x: deer.centerX - TILE_SIZE, y: deer.centerY });
    const startDist = deer.distanceTo(player.centerX, player.centerY);
    system.update(DT);
    expect(deer.state).toBe(DeerState.FLEE);
    expect(sounds).toContain(DEER_TYPES[deer.typeName].sounds.snortSound);

    for (let f = 0; f < 60 * 2; f++) system.update(DT);
    expect(deer.distanceTo(player.centerX, player.centerY)).toBeGreaterThan(startDist + 2 * TILE_SIZE);

    placePlayerAt(2, 2); // out of the way, so the bolt can end
    for (let f = 0; f < 60 * 6 && deer.state === DeerState.FLEE; f++) system.update(DT);
    expect(deer.state).toBe(DeerState.WANDER);
  });

  it('a hit hurts, startles and shows the bar; a kill despawns, plays the death and drops loot', async () => {
    const { system, drops, corpses } = await spawnedSystem();
    placePlayerAt(2, 2);
    const deer = system.getDeer()[0];
    const max = deer.maxHealth;

    expect(system.damageDeer(deer, 1)).toBe(false);
    expect(deer.health).toBe(max - 1);
    expect(deer.state).toBe(DeerState.FLEE);
    expect(deer.healthBarTimer).toBeGreaterThan(0);

    expect(system.damageDeer(deer, max)).toBe(true);
    expect(system.getDeer()).not.toContain(deer);
    expect(corpses).toEqual([deer]);
    expect(drops.length).toBe(1);
    expect(drops[0].length).toBeGreaterThan(0);

    // A corpse can't be hit twice.
    expect(system.damageDeer(deer, 10)).toBe(false);
    expect(drops.length).toBe(1);
  });

  it('a blast sweep catches every deer in range and nothing outside it', async () => {
    const { system } = await spawnedSystem();
    placePlayerAt(2, 2);
    const herd = [...system.getDeer()];
    const target = herd[0];
    system.damageDeerInRadius(target.centerX, target.centerY, 0.5, 1);
    expect(target.health).toBe(target.maxHealth - 1);
    for (const other of herd.slice(1)) {
      if (other.distanceTo(target.centerX, target.centerY) > 0.5) expect(other.health).toBe(other.maxHealth);
    }
  });

  it('faces diagonals while moving — it has the art for eight directions', async () => {
    const { system } = await spawnedSystem();
    const seen = new Set<Direction>();
    for (let n = 0; n < 20; n++) {
      for (const deer of system.getDeer()) {
        gameStore.getState().updatePosition({ x: deer.centerX - 4, y: deer.centerY - 4 });
        system.update(DT);
        for (let f = 0; f < 30; f++) system.update(DT);
        seen.add(deer.direction);
      }
      system.spawnForChunk(CHUNK);
    }
    const diagonals = [Direction.DOWN_LEFT, Direction.DOWN_RIGHT, Direction.UP_LEFT, Direction.UP_RIGHT];
    expect(diagonals.some((d) => seen.has(d))).toBe(true);
  });

  it('wanders for minutes without walking through a wall', async () => {
    const { system } = await spawnedSystem();
    placePlayerAt(2, 2);
    for (let f = 0; f < 60 * 120; f++) {
      system.update(DT);
      for (const deer of system.getDeer()) expect(isBoxClear(deer.bounds)).toBe(true);
    }
  }, 30_000);

  it('replays the same herd, step for step, from the same seed', async () => {
    const run = async () => {
      seedSimRandom(99);
      const { system } = await spawnedSystem();
      for (let f = 0; f < 60 * 20; f++) system.update(DT);
      return system.getDeer().map((d) => `${d.x.toFixed(6)},${d.y.toFixed(6)},${d.state}`);
    };
    const first = await run();
    expect(await run()).toEqual(first);
  });
});
