// Step 3 — biome depth: the world's height, drawn with the ledge / cliff / water / void sheets. A level
// per tile over the whole world grid (0 ground, +1…+3 raised, −1…−2 sunk), ponds (water or void), and
// the stairs that join every walkable level to the next. Driven by each biome's `climate.mountainous`,
// blended across borders; tunables in lib/config/depth.ts. Every roll is positional (noise / hashAt).
//   1. topology   smooth levels from noise (this file)
//   2. legal      the shapes the art can draw (legal.ts); every key looked up, the rest flattened (paint.ts)
//   3. stairs     on the cropped map (stairs.ts)
//   4. paint      ground patches, floors, pieces, stairs (paint.ts)
import { sampleBiome } from '../biome/voronoi.ts';
import { noise } from '../biome/noise.ts';
import { materialWindow } from '../biome/index.ts';
import { hashAt } from '../random.ts';
import { BIOMES, LIQUIDS } from '../config/biomes/index.ts';
import { DEPTH } from '../config/depth.ts';
import { and, or, not, erode, dilate, distOut, components, clean } from './morph.ts';
import type { Mask } from './morph.ts';
import { placeStairs } from './stairs.ts';
import { legalize } from './legal.ts';
import { resolve, paint } from './paint.ts';
import { art, nearCliff } from './art.ts';
import type { Depth, DepthRegion, Grid, Rect } from '../types.ts';

const ELEVATION = noise('depth:elevation');
const RIDGE = noise('depth:ridge');
const CLIFF = noise('depth:cliff', 3);

export const FLOOR = { land: 0, water: 1, void: 2 } as const;

// Per tile of `area` (world tiles): blended mountainous, raise and sink elevation, the biome, and
// whether it lies in a cliff zone.
function fields(area: Rect) {
  const { width: w, height: h } = area;
  const { win } = materialWindow({ ...area, tilesets: [], layers: [] });
  const liquid: Mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) liquid[y * w + x] = LIQUIDS.includes(win.m[(y + win.pad) * win.w + x + win.pad]) ? 1 : 0;
  const nearLiquid = dilate(liquid, w, h, DEPTH.shore);

  const up = new Float32Array(w * h);
  const down = new Float32Array(w * h);
  const mountain = new Float32Array(w * h);
  const biome = new Uint8Array(w * h);
  const cliff: Mask = new Uint8Array(w * h);
  const { elevation: E } = DEPTH;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const wx = area.x + x;
      const wy = area.y + y;
      const s = sampleBiome(wx, wy);
      biome[i] = BIOMES.indexOf(s.biome);
      const own = s.biome.climate.mountainous;
      const t = Math.min(1, s.borderDist / DEPTH.blend);
      let m = s.neighbor ? own + (s.neighbor.climate.mountainous - own) * 0.5 * (1 - t) : own;
      if (nearLiquid[i]) m = 0;
      mountain[i] = m;
      const v = ELEVATION.field(wx, wy, E.scale) * 2 - 1;
      const r = (1 - Math.abs(RIDGE.field(wx, wy, E.ridgeScale) * 2 - 1)) ** E.ridgeSharpness;
      up[i] = m * (v + E.ridge * r);
      down[i] = -m * v;
      cliff[i] = CLIFF.field(wx, wy, DEPTH.cliff.scale) < DEPTH.cliff.chance * m ? 1 : 0;
    }
  }
  return { up, down, mountain, biome, cliff, liquid };
}

// Nested level masks (index k-1 = at least k levels) from one elevation, inside `allowed`.
function nest(elev: Float32Array, thresholds: number[], allowed: Mask, cliff: Mask, w: number, h: number): Mask[] {
  const { inset, smooth, minArea, minHole } = DEPTH;
  const masks: Mask[] = [];
  let prev = allowed;
  for (const [k, th] of thresholds.entries()) {
    const want: Mask = elev.map((e) => (e >= th ? 1 : 0)) as unknown as Mask;
    let mask: Mask;
    if (k === 0) mask = and(clean(and(want, allowed), w, h, smooth, minArea, minHole), allowed);
    else {
      const inner = and(want, erode(prev, w, h, inset));
      // In a cliff zone the level runs out to the edge of the one below, so their walls stack.
      const stacked = and(and(dilate(inner, w, h, DEPTH.cliff.reach), prev), cliff);
      mask = and(clean(or(inner, stacked), w, h, smooth, minArea, minHole), prev);
      // No terrace thinner than `inset` between the two: it joins the level above (a cliff).
      const dPrev = distOut(prev, w, h);
      const dMask = distOut(not(mask), w, h);
      mask = mask.map((v, i) => (v || (prev[i] && dPrev[i] + dMask[i] <= inset + 1) ? 1 : 0)) as Mask;
      mask = and(mask, prev);
    }
    if (!mask.some((v) => v)) break;
    masks.push(mask);
    prev = mask;
  }
  return masks;
}

// Runs of one level under `minTerrace` tiles (left where nested levels and cliffs meet) join the level
// they share the most edge with.
function mergeSlivers(level: number[], w: number, h: number) {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const lv of new Set(level)) {
      const { label, sizes } = components(Uint8Array.from(level, (v) => (v === lv ? 1 : 0)), w, h);
      const votes = sizes.map(() => new Map<number, number>());
      for (let i = 0; i < level.length; i++) {
        if (label[i] < 0 || sizes[label[i]] >= DEPTH.minTerrace) continue;
        const x = i % w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j >= 0 && j < level.length && level[j] !== lv) votes[label[i]].set(level[j], (votes[label[i]].get(level[j]) ?? 0) + 1);
        }
      }
      const to = votes.map((v) => [...v].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]);
      for (let i = 0; i < level.length; i++) {
        if (label[i] >= 0 && to[label[i]] !== undefined) {
          level[i] = to[label[i]]!;
          changed = true;
        }
      }
    }
    if (!changed) return;
  }
}

// Weighted pick of a valley floor's kind, rolled at its pole.
function floorKind(biomeIndex: number, x: number, y: number): number {
  const weights = BIOMES[biomeIndex]?.depth?.floors ?? DEPTH.floors;
  const total = weights.land + weights.water + weights.void;
  let r = hashAt('depth:floor', x, y) * total;
  for (const kind of ['land', 'water', 'void'] as const) {
    r -= weights[kind];
    if (r < 0) return FLOOR[kind];
  }
  return FLOOR.land;
}

// The world's depth over `grid` (already terrain + biome): its topology, and the grid painted with it.
function buildDepth(source: Grid): { depth: Depth; grid: Grid } {
  const grid = structuredClone(source);
  const { width: w, height: h } = grid;
  // The land is shaped over the grid plus `pad` tiles each side, then cropped: the world's border cuts
  // through it like any map edge, and shapes near it are no different from anywhere else.
  const P = DEPTH.pad;
  const pw = w + 2 * P;
  const ph = h + 2 * P;
  const f = fields({ x: grid.x - P, y: grid.y - P, width: pw, height: ph });

  // 1. the smooth topology
  const everywhere: Mask = new Uint8Array(pw * ph).fill(1);
  const raised = nest(f.up, DEPTH.raise, everywhere, f.cliff, pw, ph);
  const sinkable = raised.length ? erode(not(raised[0]), pw, ph, DEPTH.gap) : everywhere;
  const sunk = nest(f.down, DEPTH.sink, sinkable, f.cliff, pw, ph);
  const smooth = new Array<number>(pw * ph).fill(0);
  raised.forEach((m) => m.forEach((v, i) => v && smooth[i]++));
  sunk.forEach((m) => m.forEach((v, i) => v && smooth[i]--));
  mergeSlivers(smooth, pw, ph);

  // 2. as the art can draw it: block shapes, ponds, every key looked up (undrawable features flattened)
  const floorOf = (cells: number[]) => {
    const i = cells[cells.length >> 1]!;
    return floorKind(f.biome[i]!, grid.x - P + (i % pw), grid.y - P + Math.floor(i / pw));
  };
  // Art reaches 4 rows below a raised cell: no block within 5 of a liquid, so it never draws over one.
  const legal = legalize(smooth, pw, ph, floorOf, not(dilate(f.liquid, pw, ph, 5)));
  const r = resolve(legal.level, legal.ponds, f.liquid, pw, ph);
  const pondFloor = new Int8Array(pw * ph);
  for (const pond of r.ponds) for (const i of pond.cells) pondFloor[i] = pond.floor;

  // 3. cropped to the grid: regions and the stairs that join them
  const crop = <T,>(a: ArrayLike<T>) => Array.from({ length: w * h }, (_, i) => a[(Math.floor(i / w) + P) * pw + (i % w) + P]!);
  const level = crop(r.level);
  const floor = crop(pondFloor);
  const biome = crop(f.biome);
  const regions = regionsOf(level, floor, w, h);
  const styleAt = (i: number) => BIOMES[biome[i]!]?.depth?.stairs ?? DEPTH.stairs.style;
  // A cliff's top is marked whole, but its 1-level edges are drawn as plain slopes: a stair keeps clear only
  // of the walls themselves — cells dropping 2+ levels to a side neighbour — by a key window.
  const wall = (x: number, y: number) => {
    const v = level[y * w + x]!;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && v - level[(y + dy) * w + x + dx]! >= 2) ? 1 : 0;
  };
  const wallAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : wall(x, y));
  const placed = placeStairs(Int8Array.from(level), regions, w, h, (x, y) => nearCliff(wallAt, x, y), styleAt, (n) => n in art().ledges.stairs);
  const { stairs } = placed;
  // A region the border cuts through may be reached past the edge, where the map doesn't go: counted apart.
  const onBorder = (i: number) => i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1);
  const cutOff = placed.unreached.filter((id) => regions[id]!.cells.some(onBorder));
  const unreached = placed.unreached.filter((id) => !cutOff.includes(id));

  // 4. painted
  const levelAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : level[y * w + x]!);
  const { drawn } = paint(grid, materialWindow(grid).win, P, r, pondFloor, stairs, levelAt);

  const out: DepthRegion[] = regions.map(({ id, level: lv, floor: fl, x, y, cells, higher, lower }) => ({
    id,
    level: lv,
    floor: fl,
    x,
    y,
    area: cells.length,
    peak: lv > 0 && !higher,
    bottom: lv < 0 && !lower,
  }));
  const stats = { ...statsOf(level, out, stairs, unreached, w), cutOff: cutOff.length, ponds: Object.fromEntries(['b', 'B2'].flatMap((k) => [1, 2].map((fl) => [`${fl === 1 ? 'water' : 'void'}-${k}`, r.ponds.filter((p) => p.kind === k && p.floor === fl).length]))), dropped: r.dropped, pieces: drawn };
  return { depth: { x: grid.x, y: grid.y, width: w, height: h, level, floor, regions: out, stairs, unreached, stats }, grid };
}

// Regions: 4-connected runs of one level and floor (a pond is its own region), with the cells, the pole
// (the cell farthest inside), and whether a higher / lower level touches it.
function regionsOf(level: number[], floor: number[], w: number, h: number) {
  const out: { id: number; level: number; floor: number; x: number; y: number; cells: number[]; higher: boolean; lower: boolean }[] = [];
  const regionOf = new Int32Array(w * h).fill(-1);
  for (const key of new Set(level.map((v, i) => v * 4 + floor[i]!))) {
    const lv = Math.round((key - (((key % 4) + 4) % 4)) / 4);
    const fl = ((key % 4) + 4) % 4;
    const mask: Mask = Uint8Array.from(level, (v, i) => (v === lv && floor[i] === fl ? 1 : 0));
    const { label, sizes } = components(mask, w, h);
    const d = distOut(mask, w, h);
    const base = out.length;
    sizes.forEach((_, c) => out.push({ id: base + c, level: lv, floor: fl, x: 0, y: 0, cells: [], higher: false, lower: false }));
    const best = new Float32Array(sizes.length);
    for (let i = 0; i < label.length; i++) {
      if (label[i] < 0) continue;
      const r = out[base + label[i]];
      r.cells.push(i);
      regionOf[i] = r.id;
      if (d[i] > best[label[i]]) [best[label[i]], r.x, r.y] = [d[i], i % w, Math.floor(i / w)];
    }
  }
  for (let i = 0; i < level.length; i++) {
    const x = i % w;
    for (const j of [x < w - 1 ? i + 1 : -1, i + w]) {
      if (j < 0 || j >= level.length || level[j] === level[i]) continue;
      const [lo, hi] = level[j] < level[i] ? [j, i] : [i, j];
      out[regionOf[lo]].higher = true;
      out[regionOf[hi]].lower = true;
    }
  }
  return out;
}

function statsOf(level: number[], regions: DepthRegion[], stairs: Depth['stairs'], unreached: number[], w: number) {
  const pct = (n: number) => +((n / level.length) * 100).toFixed(1);
  const byLevel: Record<string, number> = {};
  for (const v of level) byLevel[v] = (byLevel[v] ?? 0) + 1;
  // Edges: each pair of side-by-side tiles at different levels, by how many levels it drops (`ground-1` a
  // ledge, `ground-2`+ a cliff).
  const edges: Record<string, number> = {};
  for (let i = 0; i < level.length; i++) {
    for (const j of [(i + 1) % w ? i + 1 : -1, i + w]) {
      if (j < 0 || j >= level.length || level[j] === level[i]) continue;
      const foot = `ground-${Math.abs(level[i]! - level[j]!)}`;
      edges[foot] = (edges[foot] ?? 0) + 1;
    }
  }
  return {
    levels: Object.fromEntries(Object.entries(byLevel).sort((a, b) => +a[0] - +b[0]).map(([k, n]) => [k, pct(n)])),
    regions: regions.length,
    floors: { water: regions.filter((r) => r.floor === FLOOR.water).length, void: regions.filter((r) => r.floor === FLOOR.void).length },
    edges: Object.fromEntries(Object.entries(edges).sort()),
    stairs: stairs.length,
    unreached: unreached.length,
  };
}

export { buildDepth };
