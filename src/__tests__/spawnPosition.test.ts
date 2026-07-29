import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { DEFAULT_GAME_STATE } from '../state/gameStore';

const TILE_SIZE = 16;

describe('default player position matches spawn in default map', () => {
  it(`playerPosition matches ${DEFAULT_GAME_STATE.currentMap} spawnX/spawnY * TILE_SIZE`, () => {
    const mapPath = resolve(__dirname, `../../src/assets/maps/${DEFAULT_GAME_STATE.currentMap}.json`);
    const map = JSON.parse(readFileSync(mapPath, 'utf-8'));

    expect(DEFAULT_GAME_STATE.playerPosition.x).toBe(map.spawnX * TILE_SIZE);
    expect(DEFAULT_GAME_STATE.playerPosition.y).toBe(map.spawnY * TILE_SIZE);
  });
});
