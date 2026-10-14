import type { Grid, Layer, Rect } from './types.ts';
import { LAYER_NAMES } from './tiles.ts';

// World bounds across every area plus `padding` tiles on each side, in world tiles. Computed after
// layout; nothing enforces it.
function worldBounds(areas: Rect[], padding: Record<'n' | 'e' | 's' | 'w', number>): Rect {
  const x = Math.min(...areas.map((a) => a.x)) - padding.w;
  const y = Math.min(...areas.map((a) => a.y)) - padding.n;
  const maxX = Math.max(...areas.map((a) => a.x + a.width)) + padding.e;
  const maxY = Math.max(...areas.map((a) => a.y + a.height)) + padding.s;
  return { x, y, width: maxX - x, height: maxY - y };
}

// True if two rects share any tile. Touching edges or corners is not an overlap.
function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Every overlapping pair, as [idA, idB].
function findOverlaps(rects: (Rect & { id: string })[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (overlaps(rects[i], rects[j])) out.push([rects[i].id, rects[j].id]);
    }
  }
  return out;
}

function assertNoOverlap(areas: (Rect & { id: string })[]): void {
  const pairs = findOverlaps(areas);
  if (pairs.length) throw new Error(`areas overlap: ${pairs.map((p) => p.join(' + ')).join(', ')}`);
}

// A world-sized grid: every layer zero-filled over `bounds`, plus the tilesets its tiles use.
function createGrid(bounds: Rect): Grid {
  const size = bounds.width * bounds.height;
  return {
    ...bounds,
    tilesets: [] as string[],
    layers: LAYER_NAMES.map((name) => ({ name, data: new Array(size).fill(0) })),
  };
}

function getLayer(grid: Grid, name: string): Layer | undefined {
  return grid.layers.find((l) => l.name === name);
}

function addTileset(grid: Grid, name: string): void {
  if (!grid.tilesets.includes(name)) grid.tilesets.push(name);
}

// The grid's layers cut down to `rect` (world tiles), row by row.
function sliceLayers(grid: Grid, rect: Rect): Layer[] {
  const ox = rect.x - grid.x;
  const oy = rect.y - grid.y;
  return grid.layers.map((layer) => {
    const data: number[] = [];
    for (let row = 0; row < rect.height; row++) {
      const start = (oy + row) * grid.width + ox;
      data.push(...layer.data.slice(start, start + rect.width));
    }
    return { name: layer.name, data };
  });
}

export { worldBounds, overlaps, findOverlaps, assertNoOverlap, createGrid, getLayer, addTileset, sliceLayers };
