import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { lightingRuntime } from '../constants';
import { deriveLightMap, type LightMapSource } from '../entities/world/LightMap';
import {
  AMBIENT_RGB,
  DAY_LENGTH_SECONDS,
  LIGHTING_CYCLE,
  MIN_INTERIOR_TILES,
  TIME_PERSIST_BUCKETS,
  TileClass,
} from '../entities/world/LightingConfig';
import { LightingSystem } from '../systems/render/LightingSystem';
import { gameStore } from '../state/gameStore';
import { freshDefaultGlobalState, globalStore } from '../state/globalStore';

/** A source from an ASCII grid: `#` barrier, `~` water, `=` path, anything else field. */
function sourceFrom(rows: string[], indoor = false): LightMapSource {
  const width = rows[0].length;
  const cells = rows.join('');
  return {
    width,
    height: rows.length,
    indoor,
    isBarrier: (i) => cells[i] === '#',
    classify: (i) => (cells[i] === '~' ? TileClass.WATER : cells[i] === '=' ? TileClass.PATH : TileClass.FIELD),
  };
}

const glowAt = (rows: string[], x: number, y: number, indoor = false) =>
  deriveLightMap(sourceFrom(rows, indoor)).interior[(y * rows[0].length + x) * 4];

describe('deriveLightMap', () => {
  // A 4×3 = 12-tile room, sealed on every side.
  const SEALED_ROOM = [
    '..........',
    '.######...',
    '.#....#...',
    '.#....#...',
    '.#....#...',
    '.######...',
    '..........',
  ];

  it('lights an enclosed room and leaves the open field dark', () => {
    expect(glowAt(SEALED_ROOM, 3, 3)).toBeGreaterThan(128);
    expect(glowAt(SEALED_ROOM, 9, 0)).toBe(0);
  });

  it('treats a room with an open doorway as outdoors', () => {
    const open = SEALED_ROOM.map((r, y) => (y === 5 ? '.###.##...' : r));
    expect(glowAt(open, 3, 3)).toBe(0);
  });

  it(`ignores a pocket smaller than ${MIN_INTERIOR_TILES} tiles`, () => {
    const pocket = [
      '.......',
      '..###..',
      '..#.#..',
      '..###..',
      '.......',
    ];
    expect(glowAt(pocket, 3, 2)).toBe(0);
  });

  it('makes an indoor map interior everywhere', () => {
    expect(glowAt(['....', '....'], 0, 0, true)).toBe(255);
  });

  it('bleeds a lit room onto its walls through the blur', () => {
    expect(glowAt(SEALED_ROOM, 1, 3)).toBeGreaterThan(0);
  });

  it('keeps water cooler than the field', () => {
    const map = deriveLightMap(sourceFrom(['~~~~~~~~~', '~~~~~~~~~', '~~~~~~~~~', '.........', '.........', '.........']));
    const blue = (y: number) => map.ambient[(y * 9 + 4) * 4 + 2] - map.ambient[(y * 9 + 4) * 4];
    expect(blue(0)).toBeGreaterThan(blue(5));
    // Deep in a uniform region the blur leaves the configured value intact.
    expect(map.ambient[(5 * 9 + 4) * 4]).toBe(Math.round(AMBIENT_RGB[TileClass.FIELD][0] * 255));
  });
});

describe('lighting config', () => {
  it('keeps the day curve sorted and inside one day', () => {
    for (let i = 0; i < LIGHTING_CYCLE.length; i++) {
      expect(LIGHTING_CYCLE[i].t).toBeGreaterThanOrEqual(0);
      expect(LIGHTING_CYCLE[i].t).toBeLessThan(1);
      if (i > 0) expect(LIGHTING_CYCLE[i].t).toBeGreaterThan(LIGHTING_CYCLE[i - 1].t);
    }
  });

  it('persists the clock at most twice a minute', () => {
    expect(DAY_LENGTH_SECONDS / TIME_PERSIST_BUCKETS).toBeGreaterThanOrEqual(30);
  });

  it('starts a new game in the morning and resets it with clearSave', () => {
    expect(freshDefaultGlobalState().timeOfDay).toBe(0.32);
    globalStore.getState().setTimeOfDay(0.9);
    gameStore.getState().clearSave();
    expect(globalStore.getState().timeOfDay).toBe(0.32);
  });
});

describe('LightingSystem when off', () => {
  it('constructs nothing and touches nothing', () => {
    const was = lightingRuntime.enabled;
    lightingRuntime.setEnabled(false);
    try {
      const stage = new Container();
      const before = globalStore.getState().timeOfDay;
      const lighting = new LightingSystem(stage, 1280, 800, 4);
      lighting.setMap(sourceFrom(['....']));
      lighting.setScale(5);
      lighting.syncTransform(10, 20);
      lighting.update(DAY_LENGTH_SECONDS / 2);
      expect(stage.children.length).toBe(0);
      expect(globalStore.getState().timeOfDay).toBe(before);
    } finally {
      // Restored by hand rather than through setEnabled: the system above stays subscribed, and
      // building its quads needs a DOM canvas this test environment doesn't have.
      lightingRuntime.enabled = was;
    }
  });
});
