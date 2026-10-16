// The `division` builder's layout core (lib/rooms/division.ts): the zones, the walls it draws and the gaps it cuts,
// recursive division (4.3), the spanning tree's doorways and the loops (4.4). Every wall keeps the junction rule
// of the ring painter (lib/rooms/paint-ring.ts): a vertical wall hangs from the north band or a horizontal wall and
// lands on the south wall or stops short of a horizontal wall; a horizontal wall runs from the west / east wall or
// stops short of a vertical wall, and that shortfall is its doorway.
import type { Rect } from '../types.ts';
import type { Random } from '../random.ts';
import type { DivisionKnobs } from '../config/rooms.ts';
import { ADJACENT } from '../config/rooms.ts';
import { FLOOR, WALL } from './plan.ts';

type Point = { x: number; y: number };

// A zone to place: its YAML entry (null for a generated corridor), its role and floor target.
interface Zone {
  id: string;
  role: string;
  target: number;
  min: number; // floor cells across, at least
  near: string[];
  entry: boolean; // the map's root: the way back stands in it
}

// A wall the division drew. Vertical: column `at`, rows from..to; its top hangs from the north band or a
// horizontal wall, its bottom lands on the south wall (`ring`) or stops short of a horizontal wall (`wall`).
// Horizontal: band row `at` (plus northDepth face rows under it), columns from..to; each end runs from the
// west / east wall (`ring`) or stops short of a vertical wall (`wall`). `gaps` are cut along-axis ranges;
// `hangs` the columns a vertical wall hangs from (horizontal walls).
interface Wall {
  axis: 'v' | 'h';
  at: number;
  from: number;
  to: number;
  start: 'band' | 'ring' | 'wall';
  end: 'ring' | 'wall';
  gaps: [number, number][];
  hangs: number[];
}

interface Sides {
  n: Wall | 'band';
  s: Wall | 'ring';
  w: Wall | 'ring';
  e: Wall | 'ring';
}

interface Leaf {
  zone: number; // index into Layout.zones
  rect: Rect;
}

interface Layout {
  w: number;
  h: number;
  nd: 0 | 1;
  cell: Uint8Array;
  zones: Zone[];
  knobs: DivisionKnobs;
  keep: Set<number>; // cells no wall may take or touch
  walls: Wall[];
  leaves: Leaf[];
  doorways: Point[][];
  spine: number; // index of the spine zone, -1 = none
  rng: Random;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const areaOf = (zones: Zone[]) => zones.reduce((n, z) => n + z.target, 0);

const preferred = (a: Zone, b: Zone) => {
  if (a.near.includes(b.id) || b.near.includes(a.id)) return true;
  return ADJACENT.some(([p, q]) => (p === a.role && q === b.role) || (p === b.role && q === a.role));
};

// ---------------------------------------------------------------------------------------------------------
// Walls and gaps.

function paint(L: Layout, wall: Wall, value: number) {
  for (let k = wall.from; k <= wall.to; k++) {
    if (wall.axis === 'v') L.cell[k * L.w + wall.at] = value;
    else for (let r = 0; r <= L.nd; r++) L.cell[(wall.at + r) * L.w + k] = value;
  }
}

// The cells of a wall gap (vertical: one column; horizontal: the band row and its face rows).
function gapCells(L: Layout, wall: Wall, gap: [number, number]): Point[] {
  const out: Point[] = [];
  for (let k = gap[0]; k <= gap[1]; k++) {
    if (wall.axis === 'v') out.push({ x: wall.at, y: k });
    else for (let r = 0; r <= L.nd; r++) out.push({ x: k, y: wall.at + r });
  }
  return out;
}

// The solid runs of `wall` once `gaps` are cut, each checked against the pieces the ring painter has:
// vertical — a run hanging from the top shows its side (2+ cells) unless it lands on the south wall, a free run
// is a column or pier (2+); horizontal — a run from the west / east wall can be 1 cell, a free run 2+, and every
// hanging vertical sits under a run's middle (never its cut end).
function runsOk(wall: Wall, gaps: [number, number][]): boolean {
  const cut = (k: number) => gaps.some(([a, b]) => k >= a && k <= b);
  const runs: [number, number][] = [];
  for (let k = wall.from; k <= wall.to; k++) {
    if (cut(k)) continue;
    if (runs.length && runs[runs.length - 1][1] === k - 1) runs[runs.length - 1][1] = k;
    else runs.push([k, k]);
  }
  for (const [a, b] of runs) {
    const len = b - a + 1;
    const atStart = a === wall.from;
    const atEnd = b === wall.to;
    if (wall.axis === 'v') {
      if (atStart && atEnd) continue;
      if (atEnd && wall.end === 'ring') continue;
      if (len < 2) return false;
    } else {
      if ((atStart && wall.start === 'ring') || (atEnd && wall.end === 'ring')) continue;
      if (len < 2) return false;
    }
  }
  if (wall.axis === 'h') {
    const solid = (k: number) => (k < wall.from ? wall.start === 'ring' : k > wall.to ? wall.end === 'ring' : !cut(k));
    if (wall.hangs.some((x) => !solid(x - 1) || !solid(x) || !solid(x + 1))) return false;
  }
  return true;
}

// No wall cell on or beside a kept cell (door approaches, stair spots, the core, cut gaps).
function wallClear(L: Layout, wall: Wall): boolean {
  const cells = gapCells(L, wall, [wall.from, wall.to]).filter((p) => !wall.gaps.some(([a, b]) => (wall.axis === 'v' ? p.y : p.x) >= a && (wall.axis === 'v' ? p.y : p.x) <= b));
  for (const p of cells) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (L.keep.has((p.y + dy) * L.w + p.x + dx)) return false;
  }
  return true;
}

function keepGap(L: Layout, wall: Wall, gap: [number, number]) {
  const cells = gapCells(L, wall, gap);
  for (const p of cells) {
    L.keep.add(p.y * L.w + p.x);
    L.cell[p.y * L.w + p.x] = FLOOR;
  }
}

// ---------------------------------------------------------------------------------------------------------
// 4.3 Division.

// The fewest floor cells across a group needs along one axis: its widest-minimum zone (a group of several may
// still split the other way).
const groupMin = (zones: Zone[]) => Math.max(...zones.map((z) => z.min));

function divide(L: Layout, rect: Rect, zones: Zone[], sides: Sides, depth: number, anchor: Point | null): boolean {
  if (zones.length === 1) {
    L.leaves.push({ zone: L.zones.indexOf(zones[0]), rect });
    return true;
  }
  const { rng, nd } = L;
  // The axis: vertical walls first at the top level; below it the longer side, either when nearly square.
  const long = rect.width >= rect.height ? 'v' : 'h';
  const ratio = Math.max(rect.width, rect.height) / Math.max(1, Math.min(rect.width, rect.height));
  const axis0: 'v' | 'h' = depth === 0 ? 'v' : ratio < 1.25 ? (rng.next() < 0.5 ? 'v' : 'h') : long;
  const total = areaOf(zones);
  const entryIn = zones.some((z) => z.entry) && anchor && anchor.x >= rect.x && anchor.x < rect.x + rect.width && anchor.y >= rect.y && anchor.y < rect.y + rect.height;

  // Every legal split (axis, group cut, which group goes first, position), scored in cells: how far each group's
  // floor lands from its share of the zones' targets (the split jitter is a random part-cell on top), a
  // single-zone half drawn out thinner than 1:2.5, and the axis preference.
  let best: { score: number; wall: Wall; g1: Zone[]; g2: Zone[] } | null = null;
  for (const axis of ['v', 'h'] as const) {
    const avail = axis === 'v' ? rect.width - 1 : rect.height - 1 - nd;
    const cross = axis === 'v' ? rect.height : rect.width;
    for (let k = 1; k < zones.length; k++) {
      for (const flip of [false, true]) {
        const g1 = flip ? zones.slice(k) : zones.slice(0, k);
        const g2 = flip ? zones.slice(0, k) : zones.slice(k);
        const share = areaOf(g1) / total;
        const min1 = groupMin(g1);
        const min2 = groupMin(g2);
        for (let pos = min1; pos <= avail - min2; pos++) {
          const wall = splitWall(L, rect, sides, axis, pos);
          if (!wall) continue;
          // The entry zone's group takes the half holding the anchor (the front door column or the stair spot).
          if (entryIn) {
            const before = axis === 'v' ? anchor!.x < wall.at : anchor!.y < wall.at;
            const after = axis === 'v' ? anchor!.x > wall.at : anchor!.y > wall.at + nd;
            if (g1.some((z) => z.entry) ? !before : !after) continue;
          }
          const sizes: [number, number][] = axis === 'v' ? [[pos, cross], [avail - pos, cross]] : [[cross, pos], [cross, avail - pos]];
          const thin = [g1, g2].reduce((n, g, i) => {
            if (g.length > 1) return n;
            const r = Math.max(...sizes[i]) / Math.max(1, Math.min(...sizes[i]));
            return n + Math.max(0, r - 2.5) * 4;
          }, 0);
          const err = Math.abs(pos - avail * share) * cross;
          const score = err + thin + (axis === axis0 ? 0 : depth === 0 ? 6 : 3) + rng.next() * L.knobs.jitter * cross * 0.6;
          if (!best || score < best.score) best = { score, wall, g1, g2 };
        }
      }
    }
  }
  if (!best) return false;
  const { wall, g1, g2 } = best;
  commit(L, wall);
  if (wall.axis === 'v') {
    const left = { x: rect.x, y: rect.y, width: wall.at - rect.x, height: rect.height };
    const right = { x: wall.at + 1, y: rect.y, width: rect.x + rect.width - wall.at - 1, height: rect.height };
    return divide(L, left, g1, { ...sides, e: wall }, depth + 1, anchor) && divide(L, right, g2, { ...sides, w: wall }, depth + 1, anchor);
  }
  const top = { x: rect.x, y: rect.y, width: rect.width, height: wall.at - rect.y };
  const bottom = { x: rect.x, y: wall.at + nd + 1, width: rect.width, height: rect.y + rect.height - wall.at - nd - 1 };
  return divide(L, top, g1, { ...sides, s: wall }, depth + 1, anchor) && divide(L, bottom, g2, { ...sides, n: wall }, depth + 1, anchor);
}

// The wall splitting `rect` at `pos` cells in (its forced gaps cut), or null when no legal wall goes there.
function splitWall(L: Layout, rect: Rect, sides: Sides, axis: 'v' | 'h', pos: number): Wall | null {
  const dw = L.knobs.doorway;
  if (axis === 'v') {
    const wall: Wall = { axis, at: rect.x + pos, from: rect.y, to: rect.y + rect.height - 1, start: 'band', end: sides.s === 'ring' ? 'ring' : 'wall', gaps: [], hangs: [] };
    // Stopping short of a horizontal wall below: that shortfall is the doorway.
    if (wall.end === 'wall') {
      if (rect.height - dw < 2) return null;
      wall.gaps.push([wall.to - dw + 1, wall.to]);
    }
    if (sides.n !== 'band') {
      const above = sides.n;
      above.hangs.push(wall.at);
      const ok = runsOk(above, above.gaps);
      above.hangs.pop();
      if (!ok) return null;
    }
    return wallClear(L, wall) && runsOk(wall, wall.gaps) ? wall : null;
  }
  const wall: Wall = { axis, at: rect.y + pos, from: rect.x, to: rect.x + rect.width - 1, start: sides.w === 'ring' ? 'ring' : 'wall', end: sides.e === 'ring' ? 'ring' : 'wall', gaps: [], hangs: [] };
  if (wall.start === 'wall') wall.gaps.push([wall.from, wall.from + dw - 1]);
  if (wall.end === 'wall') wall.gaps.push([wall.to - dw + 1, wall.to]);
  return wallClear(L, wall) && runsOk(wall, wall.gaps) ? wall : null;
}

function commit(L: Layout, wall: Wall) {
  paint(L, wall, WALL);
  for (const gap of wall.gaps) keepGap(L, wall, gap);
  if (wall.axis === 'v') {
    // The horizontal wall it hangs from (if any) records it.
    const above = L.walls.find((o) => o.axis === 'h' && o.at + L.nd === wall.from - 1 && wall.at >= o.from && wall.at <= o.to);
    above?.hangs.push(wall.at);
  }
  L.walls.push(wall);
}

// The leaves on either side of `wall`, each with the along-axis span it shares with the wall.
function besides(L: Layout, wall: Wall): { a: Leaf[]; b: Leaf[] } {
  const nd = L.nd;
  if (wall.axis === 'v') {
    const rows = (l: Leaf) => l.rect.y <= wall.to && l.rect.y + l.rect.height - 1 >= wall.from;
    return { a: L.leaves.filter((l) => l.rect.x + l.rect.width === wall.at && rows(l)), b: L.leaves.filter((l) => l.rect.x === wall.at + 1 && rows(l)) };
  }
  const cols = (l: Leaf) => l.rect.x <= wall.to && l.rect.x + l.rect.width - 1 >= wall.from;
  return { a: L.leaves.filter((l) => l.rect.y + l.rect.height === wall.at && cols(l)), b: L.leaves.filter((l) => l.rect.y === wall.at + nd + 1 && cols(l)) };
}

// The along-axis span two leaves on either side of `wall` share.
function overlap(wall: Wall, p: Leaf, q: Leaf): [number, number] {
  const span = (l: Leaf): [number, number] => (wall.axis === 'v' ? [l.rect.y, l.rect.y + l.rect.height - 1] : [l.rect.x, l.rect.x + l.rect.width - 1]);
  const [a0, a1] = span(p);
  const [b0, b1] = span(q);
  return [Math.max(a0, b0, wall.from), Math.min(a1, b1, wall.to)];
}

// Whether a gap already joins leaves p and q through `wall`.
const joins = (wall: Wall, span: [number, number]) => wall.gaps.some(([a, b]) => a <= span[1] && b >= span[0]);

// Cuts a gap `width` wide in `wall` inside the span `ov` (one cell in from its ends when there is room),
// nearest `aim`, keeping the runs drawable and off the kept cells. Returns false when nothing fits.
function cutGap(L: Layout, wall: Wall, ov: [number, number], width: number, aim: number): boolean {
  // One cell in from the span's ends first, then flush with them.
  const inside = (g: number) => g > ov[0] && g + width - 1 < ov[1];
  const starts: number[] = [];
  for (let g = ov[0]; g <= ov[1] - width + 1; g++) starts.push(g);
  starts.sort((a, b) => Number(inside(b)) - Number(inside(a)) || Math.abs(a - aim) - Math.abs(b - aim));
  for (const g of starts) {
    const gap: [number, number] = [g, g + width - 1];
    // A vertical wall's gap stays below its top 2 cells (never in the north wall's rows).
    if (wall.axis === 'v' && g < wall.from + 2) continue;
    // Never two gaps touching (the run between would be a stub).
    if (wall.gaps.some(([a, b]) => gap[0] <= b + 2 && gap[1] >= a - 2)) continue;
    if (!runsOk(wall, [...wall.gaps, gap])) continue;
    wall.gaps.push(gap);
    keepGap(L, wall, gap);
    return true;
  }
  return false;
}

// The spanning tree's gaps: every wall without a forced gap gets exactly one, between the pair of zones across
// it that should connect (the adjacency preferences first, then the longest shared edge).
function cutTreeGaps(L: Layout): boolean {
  for (const wall of L.walls) {
    if (wall.gaps.length) continue;
    const { a, b } = besides(L, wall);
    const pairs: { p: Leaf; q: Leaf; ov: [number, number]; score: number }[] = [];
    for (const p of a) {
      for (const q of b) {
        const ov = overlap(wall, p, q);
        if (ov[1] < ov[0]) continue;
        const pref = preferred(L.zones[p.zone], L.zones[q.zone]) ? 100 : 0;
        pairs.push({ p, q, ov, score: pref + (ov[1] - ov[0]) });
      }
    }
    pairs.sort((x, y) => y.score - x.score);
    const width = L.knobs.doorway;
    const ok = pairs.some(({ ov }) => cutGap(L, wall, ov, width, Math.round((ov[0] + ov[1] - width + 1) / 2)) || (width > 1 && cutGap(L, wall, ov, 1, Math.round((ov[0] + ov[1]) / 2))));
    if (!ok) return false;
  }
  return true;
}

// 4.4 Loops: a second doorway between two zones across a wall that no gap joins yet, with `loopChance`.
function cutLoops(L: Layout) {
  for (const wall of L.walls) {
    const { a, b } = besides(L, wall);
    for (const p of a) {
      for (const q of b) {
        const ov = overlap(wall, p, q);
        if (ov[1] - ov[0] + 1 < L.knobs.doorway + 2 || joins(wall, ov)) continue;
        if (L.rng.next() >= L.knobs.loopChance) continue;
        cutGap(L, wall, ov, L.knobs.doorway, Math.round((ov[0] + ov[1] - L.knobs.doorway + 1) / 2));
      }
    }
  }
}


export { areaOf, clamp, commit, cutLoops, cutTreeGaps, divide, gapCells, groupMin, keepGap, paint, preferred, wallClear };
export type { Layout, Leaf, Point, Sides, Wall, Zone };
