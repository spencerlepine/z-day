import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { TILE_SIZE } from '../constants';
import { freshDefaultState, type MapDiscoverySave } from '../state/gameStore';
import type { MinimapManifest, MinimapRoom } from '../ui/components/MapData';
import {
  decodeCells,
  DISCOVERY_CELL_TILES,
  DISCOVERY_RADIUS_TILES,
  DiscoveryGrid,
  encodeCells,
  MapDiscovery,
  paintFog,
  type DiscoveryStore,
} from '../ui/components/MapDiscovery';
import { MINIMAP_TILE_PX, MINIMAP_WIDTH_PX } from '../ui/components/MinimapViewport';

/** A manifest with one 100×80 chunk at the world's origin — all `MapDiscovery` reads. */
function fakeManifest(worldId = 'world-a'): MinimapManifest {
  const chunk = { mapId: '001_overworld', rect: { x: 0, y: 0, w: 100, h: 80 } } as MinimapRoom;
  return {
    worldId,
    imageWidth: 439,
    imageHeight: 374,
    tilesPerPixel: 1,
    rooms: [chunk],
    interiors: [],
  } as unknown as MinimapManifest;
}

/** A store holding only the discovery field, counting writes. */
function fakeStore(initial: MapDiscoverySave = freshDefaultState().mapDiscovery) {
  const state = {
    mapDiscovery: initial,
    writes: 0,
    setMapDiscovery(d: MapDiscoverySave) {
      state.mapDiscovery = d;
      state.writes++;
    },
  };
  const store: DiscoveryStore = { getState: () => state };
  return { state, store };
}

const tile = (n: number) => n * TILE_SIZE;

describe('discovery cells: base64 bitset', () => {
  it('round-trips arbitrary bytes', () => {
    const bits = new Uint8Array(324);
    for (let i = 0; i < bits.length; i++) bits[i] = (i * 37 + 11) & 0xff;
    expect(decodeCells(encodeCells(bits), bits.length)).toEqual(bits);
  });

  it('round-trips a grid through its persisted form', () => {
    const grid = new DiscoveryGrid(439, 374, 1);
    grid.revealCircle(200, 150, 30);
    const copy = new DiscoveryGrid(439, 374, 1, grid.encode());
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) expect(copy.has(col, row)).toBe(grid.has(col, row));
    }
  });

  it('sizes the current world to a few hundred bytes', () => {
    const grid = new DiscoveryGrid(439, 374, 1);
    expect([grid.cols, grid.rows]).toEqual([55, 47]);
    expect(grid.byteLength).toBe(324);
  });
});

describe('DiscoveryGrid.revealCircle', () => {
  it('clips a circle at the world\'s top-left corner to the cells that exist', () => {
    const grid = new DiscoveryGrid(439, 374, 1);
    // Cell centres within 15px of (0,0): (0,0) at 5.7, (1,0) and (0,1) at 12.6 — (1,1) is 17.0.
    expect(grid.revealCircle(0, 0, 15)).toBe(true);
    expect(grid.has(0, 0) && grid.has(1, 0) && grid.has(0, 1)).toBe(true);
    expect(grid.has(1, 1)).toBe(false);
    expect(grid.has(-1, 0)).toBe(false);
    // Nothing new the second time.
    expect(grid.revealCircle(0, 0, 15)).toBe(false);
  });

  it('clips at the bottom-right corner, including the partial last cell', () => {
    const grid = new DiscoveryGrid(439, 374, 1);
    expect(grid.revealCircle(438.9, 373.9, DISCOVERY_RADIUS_TILES)).toBe(true);
    expect(grid.has(grid.cols - 1, grid.rows - 1)).toBe(true);
    expect(grid.has(grid.cols, grid.rows - 1)).toBe(false);
    expect(grid.isRevealedAt(438, 373)).toBe(true);
    expect(grid.isRevealedAt(500, 373)).toBe(false);
  });

  it('measures cells in map pixels when a pixel spans several tiles', () => {
    expect(new DiscoveryGrid(439, 374, 2).cellPx).toBe(DISCOVERY_CELL_TILES / 2);
  });
});

describe('discovery radius', () => {
  it('is half the minimap viewport\'s width, in tiles', () => {
    expect(DISCOVERY_RADIUS_TILES).toBe(MINIMAP_WIDTH_PX / MINIMAP_TILE_PX / 2);
  });
});

describe('paintFog', () => {
  it('clears every pixel of an uncovered cell and leaves the rest at the fog alpha', () => {
    const grid = new DiscoveryGrid(32, 32, 1);
    grid.revealCircle(12, 12, 1); // only cell (1,1): pixels 8..15
    const data = new Uint8ClampedArray(32 * 32 * 4);
    paintFog(grid, data, 32, 32, [7, 8, 4], 255);
    const alpha = (x: number, y: number) => data[(y * 32 + x) * 4 + 3];
    for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) expect(alpha(x, y)).toBe(0);
    expect(alpha(0, 0)).toBe(255);
    expect(alpha(31, 31)).toBe(255);
    // A disc, not a square: a little past the cell's edge midpoint, but not past its corner.
    expect(alpha(16, 12)).toBe(0);
    expect(alpha(17, 17)).toBe(255);
    expect([data[0], data[1], data[2]]).toEqual([7, 8, 4]);
  });
});

describe('MapDiscovery', () => {
  it('stores nothing on a fresh save until something is uncovered', () => {
    expect(freshDefaultState().mapDiscovery).toEqual({ worldId: '', cells: '' });
    const { state, store } = fakeStore();
    const discovery = new MapDiscovery(store);
    const grid = discovery.gridFor(fakeManifest());
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) expect(grid.has(col, row)).toBe(false);
    }
    // Indoors uncovers nothing, and writes nothing.
    discovery.update('001-001_room', tile(10), tile(10));
    expect(state.writes).toBe(0);
    expect(state.mapDiscovery).toEqual({ worldId: '', cells: '' });
  });

  it('writes once per newly uncovered cell, never per frame', () => {
    const { state, store } = fakeStore();
    const manifest = fakeManifest();
    const discovery = new MapDiscovery(store);
    discovery.gridFor(manifest);
    discovery.update('001_overworld', tile(40), tile(40));
    expect(state.writes).toBe(1);
    expect(state.mapDiscovery.worldId).toBe('world-a');
    // Same cell, many frames.
    for (let i = 0; i < 10; i++) discovery.update('001_overworld', tile(40) + i, tile(40));
    expect(state.writes).toBe(1);
    // Step into the next cell (which may uncover more), then back: that circle is all uncovered.
    discovery.update('001_overworld', tile(40) + tile(DISCOVERY_CELL_TILES), tile(40));
    const writesAfterNeighbour = state.writes;
    discovery.update('001_overworld', tile(40), tile(40));
    expect(state.writes).toBe(writesAfterNeighbour);
  });

  it('discards cells saved against a different world, and overwrites them on the next reveal', () => {
    const old = new DiscoveryGrid(439, 374, 1);
    old.revealCircle(300, 300, 40);
    const { state, store } = fakeStore({ worldId: 'world-old', cells: old.encode() });
    const discovery = new MapDiscovery(store);
    const grid = discovery.gridFor(fakeManifest('world-new'));
    expect(grid.isRevealedAt(300, 300)).toBe(false);

    discovery.update('001_overworld', tile(10), tile(10));
    expect(state.mapDiscovery.worldId).toBe('world-new');
    const saved = new DiscoveryGrid(439, 374, 1, state.mapDiscovery.cells);
    expect(saved.isRevealedAt(300, 300)).toBe(false);
    expect(saved.isRevealedAt(10, 10)).toBe(true);
  });

  it('adopts an outside write — a new game clears what is in memory', () => {
    const { state, store } = fakeStore();
    const manifest = fakeManifest();
    const discovery = new MapDiscovery(store);
    discovery.gridFor(manifest);
    discovery.update('001_overworld', tile(40), tile(40));
    expect(discovery.gridFor(manifest).isRevealedAt(40, 40)).toBe(true);

    state.mapDiscovery = freshDefaultState().mapDiscovery;
    expect(discovery.gridFor(manifest).isRevealedAt(40, 40)).toBe(false);
    // Standing in the same cell re-uncovers it, rather than trusting the stale last-cell memo.
    discovery.update('001_overworld', tile(40), tile(40));
    expect(discovery.gridFor(manifest).isRevealedAt(40, 40)).toBe(true);
  });
});

describe('world-minimap.json worldId', () => {
  it('carries a content hash for discovery to key on', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(__dirname, '../assets/maps/world-minimap.json'), 'utf-8'),
    ) as MinimapManifest;
    expect(manifest.worldId).toMatch(/^[0-9a-f]{16}$/);
  });
});
