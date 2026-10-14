// Clear markers (MAP-V2-AREAS-DESIGN.md): the open squares of the finished terrain that areas claim as
// building foundations. A tile is buildable when it is land-floored (any level — plateau tops and valley
// floors count), free of liquids on every ground layer, and free of ledge/cliff art and stairs. A marker
// is a same-level square of buildable tiles; markers never overlap. Deterministic: no RNG, a pure
// function of the terrain, scanned row-major, biggest size first.
import { getLayer } from '../world.ts';
import { groundMaterialOf } from '../tiles.ts';
import { LIQUIDS } from '../config/biomes/index.ts';
import { sampleBiome } from '../biome/voronoi.ts';
import { dilate } from '../depth/morph.ts';
import type { Depth, Grid } from '../types.ts';

export interface Marker {
  x: number; // grid-local top-left
  y: number;
  size: number;
  level: number;
  biome: string; // at the marker's centre
  nearWater: boolean; // within WATER_REACH of a water tile
}

const SIZES = [64, 48, 32, 24, 16, 12]; // marker sizes offered, biggest first; must cover every chunk size
const STEP = 4; // scan stride
const WATER_REACH = 10; // tiles from water for a marker to count as `nearWater`

// 1 where a building cell may go.
function buildable(grid: Grid, depth: Depth): { ok: Uint8Array; water: Uint8Array } {
  const n = grid.width * grid.height;
  const grounds = ['ground-base', 'ground-underlay', 'ground-overlay'].map((l) => getLayer(grid, l)!.data);
  const objects = getLayer(grid, 'objects')!.data;
  const decor = getLayer(grid, 'ground-decor')!.data;
  const ok = new Uint8Array(n);
  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const liquid = grounds.some((g) => g[i] && LIQUIDS.includes(groundMaterialOf(g[i]!)));
    water[i] = depth.floor[i] === 1 || liquid ? 1 : 0;
    ok[i] = !depth.floor[i] && !liquid && !objects[i] && !decor[i] ? 1 : 0;
  }
  return { ok, water };
}

// Every marker of the terrain, biggest first, non-overlapping, in scan order.
function findMarkers(grid: Grid, depth: Depth): Marker[] {
  const { width: w, height: h } = grid;
  const { ok, water } = buildable(grid, depth);
  const nearWater = dilate(water, w, h, WATER_REACH);
  const used = new Uint8Array(w * h);
  const markers: Marker[] = [];
  // Two passes per size: shoreline squares claimed first, so big markers hug the water for docks and
  // harbors instead of the scan fragmenting the waterfront.
  // Water within WATER_REACH of the square's edge (its inside is dry by construction, so the perimeter
  // is the only place water can be close to).
  const shoreline = (x: number, y: number, size: number): boolean => {
    for (let i = 0; i < size; i++) {
      if (nearWater[y * w + x + i] || nearWater[(y + size - 1) * w + x + i] || nearWater[(y + i) * w + x] || nearWater[(y + i) * w + x + size - 1]) return true;
    }
    return false;
  };
  for (const size of SIZES) {
    for (const wantWater of [true, false]) {
      for (let y = 0; y + size <= h; y += STEP) {
        for (let x = 0; x + size <= w; x += STEP) {
          if (shoreline(x, y, size) !== wantWater) continue;
          const lv = depth.level[y * w + x]!;
          let good = true;
          for (let j = 0; j < size && good; j++) {
            const row = (y + j) * w + x;
            for (let i = 0; i < size; i++) {
              const k = row + i;
              if (!ok[k] || used[k] || depth.level[k] !== lv) {
                good = false;
                break;
              }
            }
          }
          if (!good) continue;
          for (let j = 0; j < size; j++) used.fill(1, (y + j) * w + x, (y + j) * w + x + size);
          markers.push({ x, y, size, level: lv, biome: sampleBiome(grid.x + x + (size >> 1), grid.y + y + (size >> 1)).biome.id, nearWater: wantWater });
        }
      }
    }
  }
  return markers;
}

export { findMarkers, SIZES };
