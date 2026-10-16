// The `cave` builder's shaping (phase 6 of the indoor v2 plan, .dev/indoor-v2): the cellular automata, the region
// joins and the art fit. lib/rooms/cave-water.ts adds the water; lib/rooms/cave.ts zones the result and finishes
// the plan.
//
// The mask is a Uint8Array of plan cells (ROCK / FLOOR / LIQUID); `tunnel` flags the cells a join carved. Every
// roll comes from the builder's stream (`${root.id}:cave:${attempt}`) or hashAt under a salt drawn from it.
import type { Random } from '../random.ts';
import type { CaveKnobs } from '../config/rooms.ts';
import { hashAt } from '../random.ts';
import { FLOOR, LIQUID, ROCK } from './plan.ts';
import { fillThinWalls } from './paint-mass.ts';

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

interface CaveGrid {
  w: number;
  h: number;
  cell: Uint8Array;
  tunnel: Uint8Array;
}

// The forced rock border: `side` cells west, east and south, `top` on the north.
const edgeOf = (k: CaveKnobs, w: number, h: number) => (x: number, y: number) =>
  x < k.border.side || x >= w - k.border.side || y < k.border.top || y >= h - k.border.side;

// 4-connected components of the cells `inside` accepts, largest first.
function components(w: number, h: number, inside: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !inside(s)) continue;
    const comp = [s];
    seen[s] = 1;
    for (let n = 0; n < comp.length; n++) {
      const x = comp[n] % w;
      const y = (comp[n] - x) / w;
      for (const [dx, dy] of N4) {
        const nx = x + dx;
        const ny = y + dy;
        const j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[j] || !inside(j)) continue;
        seen[j] = 1;
        comp.push(j);
      }
    }
    out.push(comp);
  }
  return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
}

// Seed and shape: 4 iterations with the pillar term, then 3 smoothing ones.
function automata(k: CaveKnobs, w: number, h: number, salt: number): Uint8Array {
  const edge = edgeOf(k, w, h);
  let rock = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rock[y * w + x] = edge(x, y) || hashAt(salt, x, y) < k.fill ? 1 : 0;
  const count = (g: Uint8Array, x: number, y: number, r: number) => {
    let n = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || g[yy * w + xx]) n++;
      }
    }
    return n;
  };
  for (let it = 0; it < k.early + k.late; it++) {
    const next = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        next[y * w + x] = edge(x, y) || count(rock, x, y, 1) >= 5 || (it < k.early && count(rock, x, y, 2) <= 2) ? 1 : 0;
      }
    }
    rock = next;
  }
  return rock;
}

// Regions under minRegion fill to rock; the others join the largest by a biased drunk walk (a joinWidth brush,
// joinBias of the steps down the distance field toward it), whose carved cells are `tunnel`. A walk that runs
// out of steps is undone and its region filled.
function joinRegions(g: CaveGrid, k: CaveKnobs, rng: Random): void {
  const { w, h, cell, tunnel } = g;
  const edge = edgeOf(k, w, h);
  const regions = components(w, h, (i) => cell[i] === FLOOR);
  for (const r of regions) if (r.length < k.minRegion) for (const i of r) cell[i] = ROCK;
  const kept = regions.filter((r) => r.length >= k.minRegion);
  if (kept.length < 2) return;
  const main = new Uint8Array(w * h);
  const flood = () => {
    main.fill(0);
    const seed = kept[0].find((i) => cell[i] === FLOOR)!;
    for (const i of components(w, h, (j) => cell[j] === FLOOR).find((c) => c.includes(seed))!) main[i] = 1;
  };
  flood();
  const jw = k.joinWidth;
  for (const region of kept.slice(1)) {
    if (main[region[0]]) continue;
    // Distance from the main region over every inner cell.
    const dist = new Int32Array(w * h).fill(-1);
    const queue: number[] = [];
    for (let i = 0; i < w * h; i++) if (main[i]) (dist[i] = 0), queue.push(i);
    for (let n = 0; n < queue.length; n++) {
      const x = queue[n] % w;
      const y = (queue[n] - x) / w;
      for (const [dx, dy] of N4) {
        const j = (y + dy) * w + x + dx;
        if (edge(x + dx, y + dy) || dist[j] >= 0) continue;
        dist[j] = dist[queue[n]] + 1;
        queue.push(j);
      }
    }
    let pos = region.reduce((a, b) => (dist[b] >= 0 && (dist[a] < 0 || dist[b] < dist[a]) ? b : a));
    const carved: number[] = [];
    const brush = (p: number) => {
      const x = p % w;
      const y = (p - x) / w;
      const out: number[] = [];
      for (let dy = 0; dy < jw; dy++) for (let dx = 0; dx < jw; dx++) if (!edge(x + dx, y + dy)) out.push((y + dy) * w + x + dx);
      return out;
    };
    const touches = (p: number) =>
      brush(p).some((i) => {
        const x = i % w;
        const y = (i - x) / w;
        return main[i] || N4.some(([dx, dy]) => main[(y + dy) * w + x + dx]);
      });
    let joined = false;
    for (let step = 0; step < 4 * (w + h) && !joined; step++) {
      for (const i of brush(pos)) {
        if (cell[i] !== ROCK) continue;
        cell[i] = FLOOR;
        tunnel[i] = 1;
        carved.push(i);
      }
      if (touches(pos)) {
        joined = true;
        break;
      }
      const x = pos % w;
      const y = (pos - x) / w;
      const moves = N4.map(([dx, dy]) => ({ x: x + dx, y: y + dy })).filter((p) => !edge(p.x, p.y) && !edge(p.x + jw - 1, p.y + jw - 1));
      if (!moves.length) break;
      const toward = moves.reduce((a, b) => (dist[b.y * w + b.x] < dist[a.y * w + a.x] ? b : a));
      const next = rng.next() < k.joinBias ? toward : moves[Math.floor(rng.next() * moves.length)];
      pos = next.y * w + next.x;
    }
    if (joined) flood();
    else {
      for (const i of carved) (cell[i] = ROCK), (tunnel[i] = 0);
      for (const i of region) cell[i] = ROCK;
    }
  }
  // Anything still apart from the main region (a walk that joined into a later-filled region) fills.
  for (let i = 0; i < w * h; i++) if (cell[i] === FLOOR && !main[i]) (cell[i] = ROCK), (tunnel[i] = 0);
}

// The rock components (4-way) that stand free of the border mass: the pillars.
function pillarsOf(g: CaveGrid, k: CaveKnobs): number[][] {
  const { w, h, cell } = g;
  const edge = edgeOf(k, w, h);
  return components(w, h, (i) => cell[i] === ROCK).filter((c) => !c.some((i) => edge(i % w, Math.floor(i / w))));
}

// The bounding box of a set of cells.
function boxOf(cells: number[], w: number) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (const i of cells) {
    const x = i % w;
    const y = (i - x) / w;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return { x0, y0, x1, y1 };
}

// Specks (rock under k.speck cells) to floor; pillars under minPillar grow to it (or, `drop`, turn to floor).
function fitPillars(g: CaveGrid, k: CaveKnobs, drop: boolean): boolean {
  const { w, h, cell } = g;
  const edge = edgeOf(k, w, h);
  let changed = false;
  for (const p of pillarsOf(g, k)) {
    const b = boxOf(p, w);
    if (b.x1 - b.x0 + 1 >= k.minPillar.w && b.y1 - b.y0 + 1 >= k.minPillar.h) continue;
    changed = true;
    if (drop || p.length < k.speck) {
      for (const i of p) cell[i] = FLOOR;
      continue;
    }
    const x1 = Math.max(b.x1, b.x0 + k.minPillar.w - 1);
    const y1 = Math.max(b.y1, b.y0 + k.minPillar.h - 1);
    for (let y = b.y0; y <= y1; y++) {
      for (let x = b.x0; x <= x1; x++) {
        if (edge(x, y) || cell[y * w + x] === LIQUID) continue;
        cell[y * w + x] = ROCK;
        g.tunnel[y * w + x] = 0;
      }
    }
  }
  return changed;
}

// Floor chokes under minChoke (rock both sides on one axis) widen by a cell into the side whose rock is
// chokeRock+ thick (else the thicker side; a free pillar on that side is removed instead).
function widenChokes(g: CaveGrid, k: CaveKnobs): boolean {
  const { w, h, cell } = g;
  const edge = edgeOf(k, w, h);
  const rock = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || cell[y * w + x] === ROCK;
  const run = (x: number, y: number, dx: number, dy: number) => {
    let n = 0;
    while (rock(x + dx * (n + 1), y + dy * (n + 1)) && n < 50) n++;
    return n;
  };
  const pillar = new Int32Array(w * h).fill(-1);
  const pillars = pillarsOf(g, k);
  pillars.forEach((p, n) => p.forEach((i) => (pillar[i] = n)));
  let changed = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (cell[y * w + x] !== FLOOR) continue;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        if (k.minChoke < 2 || !rock(x + dx, y + dy) || !rock(x - dx, y - dy)) continue;
        const sides = [1, -1]
          .map((s) => ({ s, thick: run(x, y, dx * s, dy * s), at: { x: x + dx * s, y: y + dy * s } }))
          .filter((d) => !edge(d.at.x, d.at.y))
          .sort((a, b) => Number(b.thick >= k.chokeRock) - Number(a.thick >= k.chokeRock) || b.thick - a.thick || b.s - a.s);
        const side = sides[0];
        if (!side) continue;
        const j = side.at.y * w + side.at.x;
        if (side.thick < k.chokeRock && pillar[j] >= 0) {
          for (const i of pillars[pillar[j]]) (cell[i] = FLOOR), (pillar[i] = -1);
        } else cell[j] = FLOOR;
        g.tunnel[j] = g.tunnel[y * w + x];
        changed = true;
      }
    }
  }
  return changed;
}

// The 3-row rock rule (v1's fillThinWalls; liquid counts as floor for the art). Returns whether anything filled.
function thinWalls(g: CaveGrid): boolean {
  const { w, h, cell } = g;
  const floor = Uint8Array.from(cell, (c) => (c === ROCK ? 0 : 1));
  fillThinWalls(floor, g.tunnel, w, h);
  let changed = false;
  for (let i = 0; i < w * h; i++) {
    if (floor[i] && cell[i] === ROCK) {
      cell[i] = FLOOR;
      changed = true;
    }
  }
  return changed;
}

// Art fit: pillars, chokes and the rock rule until stable (8 rounds at most), then pillars still under minPillar
// turn to floor and the rock rule runs last, so it always holds.
function artFit(g: CaveGrid, k: CaveKnobs, salt: number): void {
  for (let round = 0; round < 8; round++) {
    let changed = fitPillars(g, k, false);
    changed = widenChokes(g, k) || changed;
    changed = thinWalls(g) || changed;
    if (!changed) break;
  }
  roughen(g, k, salt);
  fitPillars(g, k, true);
  thinWalls(g);
}

// Straight walls (the CA hugs the border; widened chokes line up): every west, east or south wall run of
// ROUGH_RUN+ cells gets a notch 1 deep and 2 long into the rock every 4 cells (5 on a side wall, so the rock
// left between two notches is 3 rows and the rock rule keeps it), where the rock behind is thick enough (3+
// sideways, 4+ up or down). North walls (rock above floor) only from ROUGH_NORTH cells, every 6, so straight
// stretches of 4 stay for the 3-wide link slots.
const ROUGH_RUN = 6;
const ROUGH_NORTH = 10;
function roughen(g: CaveGrid, k: CaveKnobs, salt: number): void {
  const { w, h, cell } = g;
  const edge = edgeOf(k, w, h);
  const rock = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && cell[y * w + x] === ROCK;
  const deep = (x: number, y: number, dx: number, dy: number) => {
    let n = 0;
    while (rock(x + dx * n, y + dy * n) && n < 8) n++;
    return n;
  };
  // The walls as runs: [floor cells of the run, the rock side step].
  const runs: { cells: [number, number][]; dx: number; dy: number }[] = [];
  const scan = (dx: number, dy: number) => {
    const alongX = dy !== 0;
    for (let a = 0; a < (alongX ? h : w); a++) {
      let cells: [number, number][] = [];
      for (let b = 0; b <= (alongX ? w : h); b++) {
        const [x, y] = alongX ? [b, a] : [a, b];
        if (b < (alongX ? w : h) && cell[y * w + x] === FLOOR && rock(x + dx, y + dy)) cells.push([x, y]);
        else {
          if (cells.length >= ROUGH_RUN) runs.push({ cells, dx, dy });
          cells = [];
        }
      }
    }
  };
  scan(-1, 0);
  scan(1, 0);
  scan(0, 1);
  const north = runs.length;
  scan(0, -1);
  runs.splice(north, runs.length - north, ...runs.slice(north).filter((r) => r.cells.length >= ROUGH_NORTH));
  for (const { cells, dx, dy } of runs) {
    const [x0, y0] = cells[0];
    for (let n = 1 + Math.floor(hashAt(salt, x0 * 4 + dx + 1, y0 * 4 + dy + 1) * 3); n + 1 < cells.length - 1; n += dy < 0 ? 6 : dy ? 4 : 5) {
      const notch = [cells[n], cells[n + 1]].map(([x, y]) => [x + dx, y + dy]);
      const need = dy ? 4 : 3; // a notch down or up keeps 3 rows of rock behind it
      if (notch.some(([x, y]) => edge(x, y) || deep(x, y, dx, dy) < need)) continue;
      // A side notch needs 3 rows of rock above and below it in the wall, or the rock rule floors the whole wall.
      const [[ax, ay], [, by]] = notch;
      if (dx && ![1, 2, 3].every((d) => rock(ax, ay - d) && rock(ax, by + d))) continue;
      for (const [x, y] of notch) cell[y * w + x] = FLOOR;
    }
  }
}

// Chebyshev clearance from rock (out of bounds is rock): 0 on rock, 1 beside it, …
function clearanceOf(cell: Uint8Array, w: number, h: number): Int32Array {
  const d = new Int32Array(w * h).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i - x) / w;
    if (cell[i] === ROCK) (d[i] = 0), queue.push(i);
    else if (x === 0 || y === 0 || x === w - 1 || y === h - 1) (d[i] = 1), queue.push(i);
  }
  for (let n = 0; n < queue.length; n++) {
    const x = queue[n] % w;
    const y = (queue[n] - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || d[ny * w + nx] >= 0) continue;
        d[ny * w + nx] = d[queue[n]] + 1;
        queue.push(ny * w + nx);
      }
    }
  }
  return d;
}

// The chambers: cores (clearance chamberClearance+) grown by chamberClearance - 1 cells through open ground, kept
// when they hold chamberRegion+ floor cells. Returns each open cell's chamber (-1 none) and the chamber count.
function chambersOf(cell: Uint8Array, w: number, h: number, k: CaveKnobs): { label: Int32Array; count: number } {
  const clr = clearanceOf(cell, w, h);
  const open = (i: number) => cell[i] !== ROCK;
  const cores = components(w, h, (i) => open(i) && clr[i] >= k.chamberClearance);
  const label = new Int32Array(w * h).fill(-1);
  const steps = new Int32Array(w * h).fill(-1);
  const queue: number[] = [];
  cores.forEach((c, n) => c.forEach((i) => ((label[i] = n), (steps[i] = 0), queue.push(i))));
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (steps[i] >= k.chamberClearance - 1) continue;
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of N4) {
      const nx = x + dx;
      const ny = y + dy;
      const j = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !open(j) || label[j] >= 0) continue;
      label[j] = label[i];
      steps[j] = steps[i] + 1;
      queue.push(j);
    }
  }
  const floorIn = new Int32Array(cores.length);
  for (let i = 0; i < w * h; i++) if (label[i] >= 0 && cell[i] === FLOOR) floorIn[label[i]]++;
  const renum = new Int32Array(cores.length).fill(-1);
  let count = 0;
  floorIn.forEach((n, c) => {
    if (n >= k.chamberRegion) renum[c] = count++;
  });
  for (let i = 0; i < w * h; i++) if (label[i] >= 0) label[i] = renum[label[i]];
  return { label, count };
}

// The rock shape: canvas, automata, joins, art fit (lib/rooms/cave-water.ts adds the water after). Returns the
// grid and the hashAt salt drawn for it.
function shapeCave(k: CaveKnobs, rng: Random): { g: CaveGrid; salt: number } {
  const w = rng.int(k.width.min, k.width.max);
  const h = rng.int(k.height.min, k.height.max);
  const salt = Math.floor(rng.next() * 4294967296);
  const rock = automata(k, w, h, salt);
  const g: CaveGrid = { w, h, cell: Uint8Array.from(rock, (r) => (r ? ROCK : FLOOR)), tunnel: new Uint8Array(w * h) };
  joinRegions(g, k, rng);
  artFit(g, k, salt);
  return { g, salt };
}

export { N4, boxOf, chambersOf, clearanceOf, components, fitPillars, pillarsOf, shapeCave, thinWalls };
export type { CaveGrid };
