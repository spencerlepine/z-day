// The road network, as routes over the walk grid (./walk.ts). In order:
//   1. cells     the biome cells the grid covers, which of them neighbour
//   2. natural   a spanning tree over neighbouring cells plus some loops; every link walked by 1-3 routes
//                that meander along easy ground, cross at a random point of the shared border and end
//                anywhere from just inside the next cell to past its middle
//   3. areas     a route between every two linked areas (./areas.ts)
//   4. upgrade   each natural route stays natural, or becomes a path / track over all or part of it
//   5. branches  dead-end paths off the drawn routes
//   6. paved     rare long roads and highways, routed on their own along the grid's axes (./paved.ts)
// Every choice comes from a `seeded` stream, in a fixed order.
import { seeded } from '../random.ts';
import type { Random } from '../random.ts';
import { sampleBiome, cellAt } from '../biome/voronoi.ts';
import { WORLD } from '../config/biomes/index.ts';
import { ROADS } from '../config/roads.ts';
import { KIND, longestWater, grow } from './walk.ts';
import { range, weighted, baseCost, routeCost, bend, through } from './route.ts';
import { findAxisRoute } from './paved.ts';
import { connectAreas } from './areas.ts';
import type { AreaRect } from './areas.ts';
import type { Walk } from './walk.ts';
import type { Grid, RoadRoute as Route } from '../types.ts';

export interface Cell {
  key: string; // "cx,cy" of the Voronoi cell
  biome: string;
  x: number; // centroid of its tiles on the grid, grid-local
  y: number;
  tiles: number[]; // its walkable tiles on the main component
}

// 1. Each grid tile's cell, every cell the main component reaches, and neighbouring pairs with the
// walkable tiles along their shared border.
function cellsOf(grid: Grid, walk: Walk) {
  const { width: w, height: h } = grid;
  const s = WORLD.cellSize;
  const cellOf = new Int32Array(w * h);
  const keys: string[] = [];
  const ids = new Map<string, number>();
  const biomes: string[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const { wx, wy, biome } = sampleBiome(grid.x + x, grid.y + y);
      const gx = Math.floor(wx / s);
      const gy = Math.floor(wy / s);
      let best = '';
      let bestD = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = cellAt(gx + dx, gy + dy);
          const d = (wx - c.x) ** 2 + (wy - c.y) ** 2;
          if (d < bestD) [best, bestD] = [`${gx + dx},${gy + dy}`, d];
        }
      }
      if (!ids.has(best)) {
        ids.set(best, keys.length);
        keys.push(best);
        biomes.push(biome.id);
      }
      cellOf[y * w + x] = ids.get(best)!;
    }
  }

  const tiles = keys.map((): number[] => []);
  for (let i = 0; i < w * h; i++) if (walk.comp[i] === walk.main && walk.kind[i] === KIND.land && !walk.stair[i]) tiles[cellOf[i]!]!.push(i);
  const cells: Cell[] = keys.map((key, id) => {
    const t = tiles[id]!;
    const cx = t.reduce((sum, i) => sum + (i % w), 0) / Math.max(1, t.length);
    const cy = t.reduce((sum, i) => sum + Math.floor(i / w), 0) / Math.max(1, t.length);
    return { key, biome: biomes[id]!, x: cx, y: cy, tiles: t };
  });
  const usable = cells.map((c) => c.tiles.length >= ROADS.network.minCellTiles && !ROADS.network.skipBiomes.includes(c.biome));

  // Shared borders: a tile and its east / south neighbour in different cells, both walkable.
  const borders = new Map<string, { a: number; b: number; tiles: number[] }>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (const j of [x < w - 1 ? i + 1 : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0 || cellOf[i] === cellOf[j]) continue;
        const [a, b] = [cellOf[i]!, cellOf[j]!].sort((p, q) => p - q) as [number, number];
        if (!usable[a] || !usable[b] || walk.comp[i] !== walk.main || walk.kind[i] !== KIND.land) continue;
        const key = `${a}:${b}`;
        if (!borders.has(key)) borders.set(key, { a, b, tiles: [] });
        borders.get(key)!.tiles.push(i);
      }
    }
  }
  const pairs = [...borders.values()].filter((p) => p.tiles.length >= ROADS.network.minBorder);
  return { cells, usable, pairs, cellOf };
}

// 2. The links: a spanning tree (Kruskal over centroid distance, jittered) and some loops.
function chooseLinks(rng: Random, cells: Cell[], pairs: ReturnType<typeof cellsOf>['pairs']) {
  const weightOf = pairs.map((p) => Math.hypot(cells[p.a]!.x - cells[p.b]!.x, cells[p.a]!.y - cells[p.b]!.y) * (0.7 + 0.6 * rng.next()));
  const order = pairs.map((_, i) => i).sort((p, q) => weightOf[p]! - weightOf[q]!);
  const parent = cells.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const tree: number[] = [];
  const loops: number[] = [];
  for (const k of order) {
    const ra = find(pairs[k]!.a);
    const rb = find(pairs[k]!.b);
    if (ra !== rb) {
      parent[ra] = rb;
      tree.push(k);
    } else if (rng.next() < ROADS.network.loopChance) loops.push(k);
  }
  return [...tree, ...loops].map((k) => pairs[k]!);
}

// The walkable tile of `cell` nearest grid point (x, y).
function nearestTile(walk: Walk, cell: Cell, x: number, y: number): number {
  let best = cell.tiles[0]!;
  let bestD = Infinity;
  for (const i of cell.tiles) {
    const d = ((i % walk.w) - x) ** 2 + (Math.floor(i / walk.w) - y) ** 2;
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best;
}

// Cost for a branch leaving a road at tile `from`: the base, and nowhere within `branchClear` of any road
// except round where it leaves, so it heads off on its own and never tangles with another.
function branchRouteCost(walk: Walk, base: Float32Array, onRoad: Uint8Array, from: number) {
  const clear = ROADS.junctions.branchClear;
  const band = grow(onRoad, walk.w, walk.h, clear);
  const [fx, fy] = [from % walk.w, Math.floor(from / walk.w)];
  const cost = Float32Array.from(base, (c, i) => (band[i] && Math.hypot((i % walk.w) - fx, Math.floor(i / walk.w) - fy) > clear + 2 ? Infinity : c));
  return { cost, allow: (t: number) => !band[t] || Math.hypot((t % walk.w) - fx, Math.floor(t / walk.w) - fy) <= clear + 2 };
}

// The largest 4-connected run of walkable tiles on one level, off stairs (water included, for bridges).
function flatRegion(walk: Walk): Uint8Array {
  const { w, kind, level, stair } = walk;
  const open = Uint8Array.from(kind, (k, i) => (k && !stair[i] ? 1 : 0));
  const label = new Int32Array(kind.length).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < kind.length; s++) {
    if (!open[s] || label[s]! >= 0) continue;
    const stack = [s];
    label[s] = sizes.length;
    let n = 0;
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < kind.length && open[j] && label[j]! < 0 && level[j] === level[i]) {
          label[j] = sizes.length;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  const big = sizes.indexOf(Math.max(...sizes));
  return Uint8Array.from(label, (l) => (l === big ? 1 : 0));
}

function buildNetwork(grid: Grid, walk: Walk, areas: AreaRect[], areaLinks: [string, string][], buildable: Uint8Array) {
  const { cells, pairs, cellOf } = cellsOf(grid, walk);
  const rng = seeded('roads:network');
  const links = chooseLinks(rng, cells, pairs);
  const routes: Route[] = [];
  const onRoad = new Uint8Array(walk.kind.length);
  const mark = (path: number[]) => path.forEach((i) => (onRoad[i] = 1));
  const natural = baseCost(grid, walk, buildable, 'roads:wander', ROADS.cost.wander, ROADS.cost.water, ROADS.cost.edge);
  const minCost = ROADS.cost.reuse;
  let dropped = 0;
  const junctions: number[] = [];
  const spaced = (t: number) =>
    junctions.every((j) => Math.hypot((j % walk.w) - (t % walk.w), Math.floor(j / walk.w) - Math.floor(t / walk.w)) >= ROADS.junctions.spacing);

  // 2. Natural routes, link by link.
  for (const { a, b, tiles: border } of links) {
    const [A, B] = rng.next() < 0.5 ? [cells[a]!, cells[b]!] : [cells[b]!, cells[a]!];
    const count = weighted(rng, ROADS.network.routes) + 1;
    const avoidSet = new Set<number>();
    for (let r = 0; r < count; r++) {
      const { joinChance, startSpread, reach, spread } = ROADS.ends;
      const roadsInA = A.tiles.filter((i) => onRoad[i] && spaced(i));
      const cs = WORLD.cellSize;
      const start = roadsInA.length && rng.next() < joinChance
        ? rng.pick(roadsInA)
        : nearestTile(walk, A, A.x + (rng.next() - 0.5) * 2 * startSpread * cs, A.y + (rng.next() - 0.5) * 2 * startSpread * cs);
      // The crossing: the best of a few random border tiles, by how little of a detour it makes.
      const dist = (i: number, x: number, y: number) => Math.hypot((i % walk.w) - x, Math.floor(i / walk.w) - y);
      const via = Array.from({ length: ROADS.ends.crossings }, () => rng.pick(border)).reduce((p, q) =>
        dist(q, start % walk.w, Math.floor(start / walk.w)) + dist(q, B.x, B.y) < dist(p, start % walk.w, Math.floor(start / walk.w)) + dist(p, B.x, B.y) ? q : p);
      const mx = via % walk.w;
      const my = Math.floor(via / walk.w);
      const t = range(rng, reach);
      const len = Math.hypot(B.x - mx, B.y - my) || 1;
      const off = (rng.next() - 0.5) * 2 * spread * cs;
      const end = nearestTile(walk, B, mx + (B.x - mx) * t - ((B.y - my) / len) * off, my + (B.y - my) * t + ((B.x - mx) / len) * off);
      const path = through(walk, routeCost(walk, natural, onRoad, avoidSet), [start, bend(rng, walk, start, via), via, bend(rng, walk, via, end), end], minCost);
      if (!path || longestWater(walk, path) > ROADS.cost.maxFord) {
        dropped++;
        continue;
      }
      path.forEach((i) => avoidSet.add(i));
      junctions.push(start, end);
      routes.push({ tier: 0, kind: 'natural', from: A.key, to: B.key, path, span: [0, path.length - 1] });
      mark(path);
    }
  }

  // 3. Areas.
  const bridged = baseCost(grid, walk, buildable, 'roads:wander', ROADS.cost.wander, ROADS.paved.water, ROADS.cost.edge);
  const areaStats = connectAreas(walk, natural, bridged, areas, areaLinks, routes, onRoad, buildable);

  // 4. Upgrades.
  const { weights, partialChance, partial } = ROADS.upgrade;
  for (const route of routes.filter((r) => r.kind === 'natural')) {
    route.tier = weighted(rng, weights);
    route.material = rng.pick(ROADS.tiers[route.tier]!.materials);
    if (route.tier && rng.next() < partialChance) {
      const n = Math.round((route.path.length - 1) * range(rng, partial));
      route.span = rng.next() < 0.5 ? [0, n] : [route.path.length - 1 - n, route.path.length - 1];
    }
  }

  // 5. Branches off every drawn route.
  const branchCost = baseCost(grid, walk, buildable, 'roads:branch', ROADS.cost.wander, Infinity, ROADS.cost.edge);
  for (const parent of routes.filter((r) => r.tier > 0)) {
    for (let k = 0; k < ROADS.branches.max; k++) {
      if (rng.next() >= ROADS.branches.chance) continue;
      const [s0, s1] = parent.span;
      if (s1 - s0 < 20) continue;
      const at = Math.round(s0 + (s1 - s0) * range(rng, [0.2, 0.8]));
      const p = parent.path[at]!;
      if (!spaced(p)) continue;
      const q0 = parent.path[Math.max(s0, at - 6)]!;
      const q1 = parent.path[Math.min(s1, at + 6)]!;
      const heading = Math.atan2(Math.floor(q1 / walk.w) - Math.floor(q0 / walk.w), (q1 % walk.w) - (q0 % walk.w));
      const angle = heading + (rng.next() < 0.5 ? -1 : 1) * range(rng, ROADS.branches.angle);
      const length = range(rng, ROADS.branches.length);
      const tx = (p % walk.w) + Math.cos(angle) * length;
      const ty = Math.floor(p / walk.w) + Math.sin(angle) * length;
      const [xi, yi] = [Math.round(tx), Math.round(ty)];
      if (xi < 0 || yi < 0 || xi >= walk.w || yi >= walk.h) continue;
      const cell = cells[cellOf[yi * walk.w + xi]!]!;
      if (!cell.tiles.length) continue;
      const end = nearestTile(walk, cell, tx, ty);
      const path = through(walk, branchRouteCost(walk, branchCost, onRoad, p), [p, end], 1);
      if (!path || path.length < 10 || path.length > ROADS.branches.detour * Math.hypot((end % walk.w) - (p % walk.w), Math.floor(end / walk.w) - Math.floor(p / walk.w)) + 10) continue;
      junctions.push(p, end);
      routes.push({ tier: 1, kind: 'branch', from: parent.from, to: cell.key, path, span: [0, path.length - 1], material: rng.pick(ROADS.tiers[1]!.materials) });
      mark(path);
    }
  }

  // 6. Paved roads and highways.
  const { count, minSpan, wander, turn, water, maxBridge, highwayChance } = ROADS.paved;
  const pavedCost = baseCost(grid, walk, buildable, 'roads:paved', wander, water, 0.5);
  // Both ends on the largest stretch of one level (they never take stairs), on tiles of it in their cells.
  const flat = flatRegion(walk);
  const usable = cells
    .filter((c) => !ROADS.network.skipBiomes.includes(c.biome))
    .map((c) => ({ ...c, tiles: c.tiles.filter((t) => flat[t]) }))
    .filter((c) => c.tiles.length >= ROADS.network.minCellTiles);
  const far = usable.flatMap((A, i) => usable.slice(i + 1).filter((B) => Math.hypot(A.x - B.x, A.y - B.y) >= minSpan * WORLD.cellSize).map((B) => [A, B] as const));
  let want = weighted(rng, count);
  for (let attempt = 0; want > 0 && far.length && attempt < ROADS.paved.attempts; attempt++) {
    const [A, B] = far.splice(Math.floor(rng.next() * far.length), 1)[0]!;
    const spread = ROADS.ends.startSpread * WORLD.cellSize;
    const start = nearestTile(walk, A, A.x + (rng.next() - 0.5) * 2 * spread, A.y + (rng.next() - 0.5) * 2 * spread);
    const end = nearestTile(walk, B, B.x + (rng.next() - 0.5) * 2 * spread, B.y + (rng.next() - 0.5) * 2 * spread);
    const path = findAxisRoute(walk, pavedCost, start, end, turn, 1);
    if (!path || longestWater(walk, path) > maxBridge) {
      dropped++;
      continue;
    }
    const tier = rng.next() < highwayChance ? 4 : 3;
    routes.push({ tier, kind: 'paved', from: A.key, to: B.key, path, span: [0, path.length - 1], material: ROADS.tiers[tier]!.materials[0] });
    mark(path);
    want--;
  }

  return { cells: cells.filter((c) => c.tiles.length), links: links.map((l) => [cells[l.a]!.key, cells[l.b]!.key]), routes, dropped, areas: areaStats };
}

export { buildNetwork };
