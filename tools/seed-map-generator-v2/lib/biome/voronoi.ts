// Which biome owns a tile: jittered-grid Voronoi over a domain-warped plane, each cell's biome picked
// by climate (BIOMES-DESIGN.md §3-5, §7). Pure function of (WORLD_SEED, x, y); no global point list,
// so any region can be sampled on its own — the world window just crops it.
import { hashAt } from '../random.ts';
import { noise } from './noise.ts';
import { BIOMES, WORLD } from '../config/biomes/index.ts';
import type { Biome } from '../config/biomes/index.ts';
import type { Rect } from '../types.ts';

interface Cell {
  x: number;
  y: number;
  biome: Biome;
}

// Domain warp: (x, y) shifted by layers of noise, so cell borders wander instead of running straight.
const warps = WORLD.warp.map(({ freq, amp }, i) => ({ freq, amp, nx: noise(`biome:warp-x:${i}`, 3), ny: noise(`biome:warp-y:${i}`, 3) }));
function warp(x: number, y: number) {
  let wx = x;
  let wy = y;
  for (const { freq, amp, nx, ny } of warps) {
    wx += (nx.fbm(x * freq, y * freq) - 0.5) * 2 * amp;
    wy += (ny.fbm(x * freq, y * freq) - 0.5) * 2 * amp;
  }
  return { x: wx, y: wy };
}

// The biome nearest a climate point (temperature, moisture), by each biome's declared center.
function climateBiome(temp: number, moisture: number): Biome {
  let best: Biome | null = null;
  let bestD = Infinity;
  for (const biome of BIOMES) {
    const d = (biome.climate.temp - temp) ** 2 + (biome.climate.moisture - moisture) ** 2;
    if (d < bestD) [best, bestD] = [biome, d];
  }
  return best!;
}

const TEMPERATURE = noise('biome:temperature');
const MOISTURE = noise('biome:moisture');

// Grid cell (cx, cy): its feature point, jittered inside the square, and the biome its climate picks
// (or the biome the coverage pass forced on it).
const cells = new Map<string, Cell>();
const forced = new Map<string, Biome>(); // ensureBiomeCoverage overrides, by cell key
function rawCell(cx: number, cy: number): Omit<Cell, 'biome'> & { temp: number; moisture: number } {
  const s = WORLD.cellSize;
  const j = WORLD.jitter;
  const px = (cx + 0.5 + (hashAt('biome:cell-jx', cx, cy) - 0.5) * j) * s;
  const py = (cy + 0.5 + (hashAt('biome:cell-jy', cx, cy) - 0.5) * j) * s;
  const climateScale = 1 / WORLD.climateFreq;
  return { x: px, y: py, temp: TEMPERATURE.field(px, py, climateScale), moisture: MOISTURE.field(px, py, climateScale) };
}
function cellAt(cx: number, cy: number): Cell {
  const key = `${cx},${cy}`;
  if (!cells.has(key)) {
    const { x, y, temp, moisture } = rawCell(cx, cy);
    cells.set(key, { x, y, biome: forced.get(key) ?? climateBiome(temp, moisture) });
  }
  return cells.get(key)!;
}

// Every biome at least once: any BIOMES entry no in-bounds cell picks by climate is forced onto the
// unclaimed cell with the nearest climate — preferring cells not under an area, so a forced lake or
// ocean never swallows one. Deterministic from (WORLD_SEED, bounds, avoid); build.ts calls it once,
// before any step samples, so every step sees the same world.
function ensureBiomeCoverage(bounds: Rect, avoid: Rect[]): void {
  forced.clear();
  cells.clear();
  const s = WORLD.cellSize;
  const margin = s / 2; // the forced cell's tiles must actually land on the map
  interface Candidate { key: string; temp: number; moisture: number; underArea: boolean }
  const candidates: Candidate[] = [];
  const present = new Set<Biome>();
  for (let cy = Math.floor(bounds.y / s); cy <= Math.floor((bounds.y + bounds.height) / s); cy++) {
    for (let cx = Math.floor(bounds.x / s); cx <= Math.floor((bounds.x + bounds.width) / s); cx++) {
      const c = rawCell(cx, cy);
      if (c.x < bounds.x + margin || c.x >= bounds.x + bounds.width - margin || c.y < bounds.y + margin || c.y >= bounds.y + bounds.height - margin) continue;
      const underArea = avoid.some((a) => c.x >= a.x && c.x < a.x + a.width && c.y >= a.y && c.y < a.y + a.height);
      candidates.push({ key: `${cx},${cy}`, temp: c.temp, moisture: c.moisture, underArea });
      present.add(climateBiome(c.temp, c.moisture));
    }
  }
  const used = new Set<string>();
  for (const biome of BIOMES) {
    if (present.has(biome)) continue;
    let best: Candidate | null = null;
    let bestD = Infinity;
    for (const c of candidates) {
      if (used.has(c.key)) continue;
      const d = (biome.climate.temp - c.temp) ** 2 + (biome.climate.moisture - c.moisture) ** 2 + (c.underArea ? 10 : 0);
      if (d < bestD) [best, bestD] = [c, d];
    }
    if (!best) throw new Error(`biomes: no free cell to guarantee '${biome.id}' — the world needs more areas`);
    used.add(best.key);
    forced.set(best.key, biome);
  }
}

// The biome at tile (x, y), plus `borderDist`: tiles (in warped space) to the nearest border with a
// DIFFERENT biome — Infinity if none within reach — that neighbouring biome, and the warped point
// (wx, wy) the lookup used (rivers are queried in the same warped space).
function sampleBiome(x: number, y: number) {
  const q = warp(x + 0.5, y + 0.5);
  const s = WORLD.cellSize;
  const gx = Math.floor(q.x / s);
  const gy = Math.floor(q.y / s);
  const near = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = cellAt(gx + dx, gy + dy);
      near.push({ c, d2: (q.x - c.x) ** 2 + (q.y - c.y) ** 2 });
    }
  }
  near.sort((a, b) => a.d2 - b.d2);
  const own = near[0]!;
  let borderDist = Infinity;
  let neighbor: Biome | null = null;
  for (const { c, d2 } of near.slice(1)) {
    if (c.biome === own.c.biome) continue;
    // distance from q to the bisector between own's point and c's
    const d = (d2 - own.d2) / (2 * Math.hypot(c.x - own.c.x, c.y - own.c.y));
    if (d < borderDist) [borderDist, neighbor] = [d, c.biome];
  }
  return { biome: own.c.biome, borderDist, neighbor, wx: q.x, wy: q.y };
}

export { sampleBiome, cellAt, ensureBiomeCoverage };
