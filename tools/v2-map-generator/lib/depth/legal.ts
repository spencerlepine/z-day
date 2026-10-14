// The smooth topology → shapes the ledge art can draw (the contract is the art tool's checkers,
// .claude/tools/art/world/terrain/ledges/outdoor/output/depth-gaps/check-levels.ts and check-cliffs.py, and sunken.py's pond
// rules). Raised levels and hole depths are rebuilt from aligned blocks; a raised level may run flush to
// the edge of the one below (a cliff), a hole's pit sits inside it on all eight sides. Water and void
// valleys become ponds: rounded by the 4x4 stamp, pared until shore and water both stay drawable.
import { DEPTH } from '../config/depth.ts';
import { dilate, not, and } from './morph.ts';
import type { Mask } from './morph.ts';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

// check-levels.ts `blocky`: a block is in if at least half its cells are and all of them are `allowed`;
// blocks touching only diagonally get a gap block filled (if allowed) or lose one.
function blocky(m: Mask, allowed: Mask | null, w: number, h: number, S: number): Mask {
  const BW = Math.ceil(w / S);
  const BH = Math.ceil(h / S);
  const cellOk = (x: number, y: number) => x < w && y < h && (!allowed || allowed[y * w + x] === 1);
  const blockOk = (bx: number, by: number) => {
    if (bx < 0 || by < 0 || bx >= BW || by >= BH) return false;
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) if (!cellOk(bx * S + i, by * S + j)) return false;
    return true;
  };
  const B = new Uint8Array(BW * BH);
  for (let by = 0; by < BH; by++) {
    for (let bx = 0; bx < BW; bx++) {
      let n = 0;
      for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) if (bx * S + i < w && by * S + j < h && m[(by * S + j) * w + bx * S + i]) n++;
      B[by * BW + bx] = n * 2 >= S * S && blockOk(bx, by) ? 1 : 0;
    }
  }
  const hb = (bx: number, by: number) => bx >= 0 && by >= 0 && bx < BW && by < BH && B[by * BW + bx] === 1;
  for (let pass = 0; pass < 50; pass++) {
    let changed = false;
    for (let by = -1; by < BH; by++) {
      for (let bx = -1; bx < BW; bx++) {
        const [a, b, c, e] = [hb(bx, by), hb(bx + 1, by), hb(bx, by + 1), hb(bx + 1, by + 1)];
        let gaps: [number, number][];
        let solid: [number, number];
        if (a && e && !b && !c) [gaps, solid] = [[[bx + 1, by], [bx, by + 1]], [bx, by]];
        else if (b && c && !a && !e) [gaps, solid] = [[[bx, by], [bx + 1, by + 1]], [bx + 1, by]];
        else continue;
        const g = gaps.find(([x, y]) => blockOk(x, y));
        if (g) B[g[1] * BW + g[0]] = 1;
        else B[solid[1] * BW + solid[0]] = 0;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const out: Mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = hb(Math.floor(x / S), Math.floor(y / S)) ? 1 : 0;
  return out;
}

// Cells of `m` with all eight neighbours in it.
function inner(m: Mask, w: number, h: number): Mask {
  const out: Mask = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let all = true;
      for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) all = m[(y + dy) * w + x + dx] === 1;
      out[y * w + x] = all ? 1 : 0;
    }
  }
  return out;
}

// outline.py `cliff_marks`: for every cell with a side neighbour 2-3 levels lower (never a hole), every
// cell of its top — the 4-connected region at its level or above.
function cliffMarks(level: Int8Array, w: number, h: number): Mask {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : level[y * w + x]!);
  const marks: Mask = new Uint8Array(w * h);
  const seen = new Set<number>(); // k * w * h + cell
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = level[y * w + x]!;
      if (k <= 0 || seen.has(k * w * h + y * w + x)) continue;
      if (!SIDES.some(([dx, dy]) => k - at(x + dx, y + dy) >= 2 && k - at(x + dx, y + dy) <= 3 && at(x + dx, y + dy) >= 0)) continue;
      const todo = [y * w + x];
      while (todo.length) {
        const i = todo.pop()!;
        if (seen.has(k * w * h + i) || level[i]! < k) continue;
        seen.add(k * w * h + i);
        marks[i] = 1;
        const cx = i % w;
        for (const [dx, dy] of SIDES) {
          const nx = cx + dx;
          const ny = Math.floor(i / w) + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h) todo.push(ny * w + nx);
        }
      }
    }
  }
  return marks;
}

// ---- ponds (sunken.py) ----

const STAMP: [number, number][] = [];
for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (!((i === 0 || i === 3) && (j === 0 || j === 3))) STAMP.push([i, j]);

// Water only where a whole rounded 4x4 stamp fits (the map generator's minimum pond width).
function stampOpen(raw: Mask, w: number, h: number): Mask {
  const out: Mask = new Uint8Array(w * h);
  for (let y = -3; y < h; y++) {
    for (let x = -3; x < w; x++) {
      if (!STAMP.every(([i, j]) => x + i >= 0 && y + j >= 0 && x + i < w && y + j < h && raw[(y + j) * w + x + i])) continue;
      for (const [i, j] of STAMP) out[(y + j) * w + x + i] = 1;
    }
  }
  return out;
}

// sunken.py `clean_mask`, over the cells of a box: no cell outside a 2x2 block, no diagonal-only touch.
function cleanMask(R: Set<number>, w: number): Set<number> {
  const has = (x: number, y: number) => R.has(y * w + x);
  for (let pass = 0; pass < 100; pass++) {
    const bad = new Set<number>();
    for (const i of R) {
      const x = i % w;
      const y = Math.floor(i / w);
      const block = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) => has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1));
      if (!block) bad.add(i);
      if (has(x + 1, y + 1) && !has(x + 1, y) && !has(x, y + 1)) bad.add(i);
      if (has(x - 1, y + 1) && !has(x - 1, y) && !has(x, y + 1)) bad.add(i);
    }
    if (!bad.size) return R;
    for (const i of bad) R.delete(i);
  }
  return R;
}

// sunken.py `short_runs`: water cells of a column run too short below a shore for an n-row cliff.
function shortRuns(water: Set<number>, w: number, n: number): Set<number> {
  const bad = new Set<number>();
  for (const i of water) {
    if (water.has(i - w)) continue;
    let run = 0;
    while (water.has(i + run * w)) run++;
    if (run < n + 1) for (let k = 0; k < run; k++) bad.add(i + k * w);
  }
  return bad;
}

// sunken.py `clean_water`: pare a body of water until its water and shore masks are both drawable.
function cleanWater(water: Set<number>, rows: number, w: number, h: number): Set<number> {
  for (let round = 0; round < 50 && water.size; round++) {
    const before = water.size;
    water = cleanMask(water, w);
    if (!water.size) return water;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of water) [x0, y0, x1, y1] = [Math.min(x0, i % w), Math.min(y0, Math.floor(i / w)), Math.max(x1, i % w), Math.max(y1, Math.floor(i / w))];
    const box: number[] = [];
    for (let y = Math.max(0, y0 - 3); y <= Math.min(h - 1, y1 + 3); y++) for (let x = Math.max(0, x0 - 3); x <= Math.min(w - 1, x1 + 3); x++) box.push(y * w + x);
    const shore = cleanMask(new Set(box.filter((i) => !water.has(i))), w);
    water = new Set(box.filter((i) => !shore.has(i)));
    if (rows) for (const i of shortRuns(water, w, rows)) water.delete(i);
    if (water.size === before) return water;
  }
  return water;
}

export interface Pond {
  cells: number[];
  kind: 'b' | 'B2' | 'B3';
  floor: number; // 1 water, 2 void
}

// The drawable level map, cliffs and ponds from the smooth one, every block inside `room`. `floorOf(cells)`
// rolls each sunk component's floor (0 land, 1 water, 2 void).
function legalize(smooth: number[], w: number, h: number, floorOf: (cells: number[]) => number, room: Mask) {
  const S = DEPTH.art.block;
  const level = new Int8Array(w * h);
  // Raised: each level flush-or-inside the one below.
  let prev: Mask | null = null;
  for (let k = 1; k <= DEPTH.raise.length; k++) {
    let m: Mask = Uint8Array.from(smooth, (v) => (v >= k ? 1 : 0));
    m = and(m, prev ?? room);
    m = blocky(m, prev ?? room, w, h, S);
    if (!m.some((v) => v)) break;
    m.forEach((v, i) => v && (level[i] = k));
    prev = m;
  }
  const raised: Mask = level.map((v) => (v > 0 ? 1 : 0)) as unknown as Mask;
  // A cliff's key window reaches 4 rows up and 2 down: holes stay out of it.
  const clearOfRaised = and(not(dilate(raised, w, h, DEPTH.art.apart + 2)), room);

  // Sunk components of the smooth map, each a land hole or a pond.
  const sunk: Mask = Uint8Array.from(smooth, (v) => (v < 0 ? 1 : 0));
  const label = new Int32Array(w * h).fill(-1);
  const comps: number[][] = [];
  for (let s = 0; s < sunk.length; s++) {
    if (!sunk[s] || label[s] >= 0) continue;
    const cells: number[] = [];
    const todo = [s];
    label[s] = comps.length;
    while (todo.length) {
      const i = todo.pop()!;
      cells.push(i);
      for (const [dx, dy] of SIDES) {
        const x = (i % w) + dx;
        const j = i + dy * w + dx;
        if (x >= 0 && x < w && j >= 0 && j < sunk.length && sunk[j] && label[j] < 0) {
          label[j] = comps.length;
          todo.push(j);
        }
      }
    }
    comps.push(cells);
  }
  const floors = comps.map((cells) => floorOf(cells));

  // Land holes: each depth inside the one above on all eight sides.
  let prevHole: Mask | null = null;
  for (let k = 1; k <= DEPTH.sink.length; k++) {
    let m: Mask = Uint8Array.from(smooth, (v, i) => (v <= -k && floors[label[i]!] === 0 ? 1 : 0));
    const allowed = prevHole ? inner(prevHole, w, h) : clearOfRaised;
    m = blocky(and(m, allowed), allowed, w, h, S);
    if (!m.some((v) => v)) break;
    m.forEach((v, i) => v && (level[i] = -k));
    prevHole = m;
  }

  // Ponds, clear of every cell a hill's or hole's art reads (a row above to 4 below, a column either side).
  const taken: Mask = new Uint8Array(w * h);
  level.forEach((v, i) => {
    if (!v) return;
    const x = i % w;
    const y = Math.floor(i / w);
    for (let dy = -1; dy <= 4; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) taken[(y + dy) * w + x + dx] = 1;
  });
  const clear = and(not(dilate(taken, w, h, DEPTH.art.apart)), room);
  const ponds: Pond[] = [];
  comps.forEach((cells, c) => {
    if (!floors[c]) return;
    const raw: Mask = new Uint8Array(w * h);
    for (const i of cells) if (clear[i]) raw[i] = 1;
    const deep = cells.some((i) => smooth[i]! <= -2);
    const kind = deep ? 'B2' : 'b';
    const opened = stampOpen(raw, w, h);
    const water = cleanWater(new Set(cells.filter((i) => opened[i])), kind === 'B2' ? 2 : 0, w, h);
    if (water.size >= DEPTH.art.minPond) ponds.push({ cells: [...water].sort((a, b) => a - b), kind, floor: floors[c]! });
  });

  return { level, cliffs: cliffMarks(level, w, h), ponds };
}

export { legalize, cliffMarks };
