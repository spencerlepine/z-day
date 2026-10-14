// Forests: trees grown from the world's forest field (./density.ts). Density runs from a scattered edge
// (lone trees, spaced) through a mixed middle to a solid core, which is built as a lattice of clusters — every
// tile filled, odd columns staggered so the walk-under crowns never line up into a tunnel. Only an object's
// foot collides, so the core's blocking is measured (`leak`), not assumed. Runs before the props (place.ts),
// which fill round it. Positions come from `hashAt`; the order of play is fixed, so it is deterministic.
import { hashAt, saltId } from '../random.ts';
import { sampleBiome } from '../biome/voronoi.ts';
import { smoothstep } from '../biome/noise.ts';
import { dilate } from '../depth/morph.ts';
import { KIND } from '../roads/walk.ts';
import type { Walk } from '../roads/walk.ts';
import { PROPS, SOIL } from '../config/props.ts';
import { BIOMES } from '../config/biomes/index.ts';
import { FOREST } from '../config/forest.ts';
import { matching } from '../props/catalog.ts';
import type { PropObject } from '../props/catalog.ts';
import type { Placed } from '../props/place.ts';
import type { Biome, ForestTier } from '../config/biomes/index.ts';
import { forestDensity } from './density.ts';
import { laneMask } from './lanes.ts';
import type { Grid, Link, Node } from '../types.ts';

export interface ForestInputs {
  grid: Grid;
  walk: Walk;
  materials: string[];
  objects: number[]; // the grid's `objects` / `ground-decor` layers before any prop: ledge and cliff art, stairs
  decor: number[];
  reserved: number[]; // roads' keep-clear mask plus the building foundations
  routes: number[][]; // every route's tiles (grid indices): kept open so areas stay linked
  areas: Node[];
  links: Link[];
  dense?: ArrayLike<number>; // tiles packed solid whatever the field says (lib/seal.ts: a forest belt closing a border gap)
}

export interface Forest {
  placed: Placed[];
  taken: Uint8Array; // every cell a tree holds
  blocked: Uint8Array; // the cells with a collider
  density: Uint8Array; // 0 … 255 per tile: the forest field, for whatever reads it later (area borders)
  stats: Record<string, unknown>;
}

type Pick = { obj: PropObject; weight: number }[];
// Ground any biome's trees may stand on: the field is zero elsewhere.
const GROUND = new Set(BIOMES.flatMap((b) => (b.forest ? (b.forest.on ?? SOIL) : [])));
const salts = { blend: saltId('forest:blend'), kind: saltId('forest:kind'), col: saltId('forest:col'), order: saltId('forest:order') };
const tables = new Map<string, { picks: Pick; total: number }>();

// A biome's tier table, its patterns resolved.
function table(biome: Biome, tier: ForestTier | 'fill') {
  const key = `${biome.id}:${tier}`;
  let t = tables.get(key);
  if (!t) {
    const rule = biome.forest!;
    const weights = tier === 'fill' ? rule.fill : rule.trees[tier];
    const picks = Object.entries(weights).flatMap(([pattern, weight]) => {
      const found = matching(pattern);
      return found.map((obj) => ({ obj, weight: (weight ?? 0) / found.length }));
    });
    tables.set(key, (t = { picks, total: picks.reduce((sum, p) => sum + p.weight, 0) }));
  }
  return t;
}

function buildForest(inp: ForestInputs): Forest {
  const { grid, walk, materials, objects, decor, reserved, routes, areas, links, dense } = inp;
  const { width: w, height: h } = grid;
  const n = w * h;

  // Where trees may stand at all: soil, off stairs, ledge art, buildings, the corridors round routes and the lanes to every exit (a
  // rock plateau gets no field, so a core is always where trees can grow).
  const keep = Uint8Array.from(reserved, (v) => (v ? 1 : 0));
  for (const path of routes) for (const i of path) keep[i] = 1;
  const lanes = laneMask(grid, areas, links);
  const clear = dilate(keep, w, h, FOREST.corridor).map((v, i) => v | lanes[i]!);
  const nearStair = dilate(walk.stair, w, h, PROPS.stairClear);
  const ok = new Uint8Array(n);
  const density = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (walk.kind[i] !== KIND.land || !GROUND.has(materials[i]!) || nearStair[i] || objects[i] || decor[i] || clear[i]) continue;
    ok[i] = 1;
    density[i] = dense?.[i] ? 1 : forestDensity(grid.x + (i % w), grid.y + Math.floor(i / w));
  }

  const taken = new Uint8Array(n);
  const blocked = new Uint8Array(n);
  const placed: Placed[] = [];

  // The biome whose table decides a tree at world tile (x, y): its own, or across a border the neighbour's.
  const decide = (x: number, y: number) => {
    const s = sampleBiome(x, y);
    const p = s.neighbor ? 0.5 * (1 - smoothstep(Math.min(1, Math.max(0, s.borderDist / PROPS.blendWidth)))) : 0;
    const crossed = hashAt(salts.blend, x, y) < p;
    const biome = crossed ? s.neighbor! : s.biome;
    return biome.forest ? { biome, crossed, borderDist: s.borderDist } : null;
  };

  // Drops a tree of tier `tier` with its top-left at grid (gx, gy), if it fits with `ring` free tiles round it.
  const tryPlace = (gx: number, gy: number, tier: ForestTier | 'fill', ring: number, roll: number, minH = 0): boolean => {
    const who = decide(grid.x + gx, grid.y + gy);
    if (!who) return false;
    const { picks, total } = table(who.biome, tier);
    if (!picks.length) return false;
    let r = roll * total;
    const obj = (picks.find((p) => (r -= p.weight) < 0) ?? picks.at(-1)!).obj;
    if (obj.h < minH) return false;
    const on = who.biome.forest!.on ?? SOIL;
    let level: number | null = null;
    for (const { dx, dy } of obj.cells) {
      const x = gx + dx;
      const y = gy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const i = y * w + x;
      if (!ok[i] || taken[i] || !on.includes(materials[i]!)) return false;
      if (level !== null && walk.level[i] !== level) return false;
      level = walk.level[i]!;
    }
    for (let y = Math.max(0, gy - ring); y < Math.min(h, gy + obj.h + ring); y++) {
      for (let x = Math.max(0, gx - ring); x < Math.min(w, gx + obj.w + ring); x++) if (taken[y * w + x]) return false;
    }
    for (const { dx, dy } of obj.cells) taken[(gy + dy) * w + gx + dx] = 1;
    for (const { dx, dy } of obj.foot) blocked[(gy + dy) * w + gx + dx] = 1;
    placed.push({ obj, x: gx, y: gy, biome: who.biome.id, crossed: who.crossed, borderDist: who.borderDist });
    return true;
  };

  const tierAt = (d: number): ForestTier => (d >= FOREST.core ? 'core' : d >= FOREST.mid ? 'mid' : 'edge');

  // 1. The core: columns of clusters stacked top to bottom, odd columns started lower.
  for (let gx = 0; gx < w; gx += FOREST.column) {
    const wx = grid.x + gx;
    let gy = (Math.floor(wx / FOREST.column) & 1) * FOREST.stagger;
    while (gy < h) {
      const i = gy * w + gx;
      if (ok[i] && !taken[i] && density[i]! >= FOREST.core) {
        const before = placed.length;
        tryPlace(gx, gy, 'core', 0, hashAt(salts.col, wx, grid.y + gy));
        if (placed.length > before) {
          gy += placed.at(-1)!.obj.h;
          continue;
        }
      }
      gy++;
    }
  }

  // 2. Everywhere else the field reaches: random-sequential packing, tiles in hashed order inside each block,
  // spacing wide at the edge and shrinking to none at the core (Poisson-disk).
  for (let by = 0; by < h; by += FOREST.block) {
    for (let bx = 0; bx < w; bx += FOREST.block) {
      const tiles: number[] = [];
      for (let y = by; y < Math.min(h, by + FOREST.block); y++) {
        for (let x = bx; x < Math.min(w, bx + FOREST.block); x++) {
          const i = y * w + x;
          if (ok[i] && !taken[i] && density[i]! >= FOREST.edge) tiles.push(i);
        }
      }
      const key = (i: number) => hashAt(salts.order, grid.x + (i % w), grid.y + Math.floor(i / w));
      tiles.sort((a, b) => key(a) - key(b));
      for (const i of tiles) {
        if (taken[i]) continue;
        const d = density[i]!;
        const ring = d >= FOREST.core ? 0 : Math.ceil(FOREST.spacing * (1 - d / FOREST.core));
        const x = i % w;
        const y = Math.floor(i / w);
        tryPlace(x, y, tierAt(d), ring, hashAt(salts.kind, grid.x + x, grid.y + y));
      }
    }
  }

  // 3. Plug what is left of the core, tallest object first.
  for (const minH of [3, 2, 1]) {
    for (let i = 0; i < n; i++) {
      if (!ok[i] || taken[i] || density[i]! < FOREST.core) continue;
      tryPlace(i % w, Math.floor(i / w), 'fill', 0, hashAt(salts.kind, grid.x + (i % w), grid.y + Math.floor(i / w)), minH);
    }
  }

  return { placed, taken, blocked, density: Uint8Array.from(density, (d) => Math.round(d * 255)), stats: { ...forestStats(inp, density, blocked, placed), walkable: walkableStats(inp, taken) } };
}

// Forest cover per biome, the core's size, and how much of the core can still be walked into from outside it
// (cell-level: a cell is shut if it holds a collider; the 12 px gaps between abutting clusters are narrower than the
// player, so cell-level does not overstate the seal).
function forestStats(inp: ForestInputs, density: Float32Array, blocked: Uint8Array, placed: Placed[]) {
  const { grid, walk } = inp;
  const { width: w, height: h } = grid;
  const open = (i: number) => walk.kind[i] === KIND.land && !blocked[i];
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (open(i) && density[i]! < FOREST.core) {
      seen[i] = 1;
      stack.push(i);
    }
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= w * h || seen[j] || !open(j)) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  let core = 0;
  let coreBlocked = 0;
  let leak = 0;
  let land = 0;
  for (let i = 0; i < w * h; i++) {
    if (walk.kind[i] === KIND.land) land++;
    if (density[i]! < FOREST.core || walk.kind[i] !== KIND.land) continue;
    core++;
    if (blocked[i]) coreBlocked++;
    else if (seen[i]) leak++;
  }
  const byBiome: Record<string, number> = {};
  for (const p of placed) byBiome[p.biome] = (byBiome[p.biome] ?? 0) + 1;
  const pct = (a: number, b: number) => +((100 * a) / Math.max(1, b)).toFixed(2);
  return { trees: placed.length, core: pct(core, land), coreBlocked: pct(coreBlocked, core), coreOpenFromOutside: pct(leak, core), byBiome };
}

// Per overworld area, the largest walkable piece (land with no forest cell, crowns counted as shut like
// lib/reach.ts) as a share of the area's land; the three tightest areas and the average.
function walkableStats({ grid, walk, areas }: ForestInputs, taken: Uint8Array) {
  const shares: [string, number][] = [];
  for (const a of areas) {
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < a.width && y < a.height && walk.kind[(a.y - grid.y + y) * grid.width + a.x - grid.x + x] === KIND.land && !taken[(a.y - grid.y + y) * grid.width + a.x - grid.x + x];
    const seen = new Uint8Array(a.width * a.height);
    let land = 0;
    let best = 0;
    for (let s = 0; s < seen.length; s++) {
      if (!open(s % a.width, Math.floor(s / a.width))) continue;
      land++;
      if (seen[s]) continue;
      const stack = [s];
      seen[s] = 1;
      let size = 0;
      while (stack.length) {
        const t = stack.pop()!;
        size++;
        const [x, y] = [t % a.width, Math.floor(t / a.width)];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const m = ny * a.width + nx;
          if (open(nx, ny) && !seen[m]) {
            seen[m] = 1;
            stack.push(m);
          }
        }
      }
      best = Math.max(best, size);
    }
    shares.push([a.id, +((100 * best) / Math.max(1, a.width * a.height)).toFixed(1)]);
  }
  shares.sort((p, q) => p[1] - q[1]);
  return { avg: +(shares.reduce((sum, [, v]) => sum + v, 0) / Math.max(1, shares.length)).toFixed(1), tightest: shares.slice(0, 3) };
}

export { buildForest };
