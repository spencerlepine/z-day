// Stairs: every walkable region (a 4-connected run of one level, not a pond) is joined to the rest, out
// from the largest ground region — breadth first, one stair per newly reached region, over a 1-level
// edge if the shared edge has one, else a south stair down a cliff.
//
// Placed the way the ledge art's own scenes place them (.claude/tools/art/world/terrain/ledges/outdoor, `compose_levels`):
//   south     in the face row — the cells below the upper ground's south edge (a hole: its floor's first
//             row) — one row per level it descends, `-cont` past the first; `-to-floor` from a floor
//   east/west on the upper ground's edge column, one level
// on a straight edge: the run and one cell either side the same, with flat ground to step on at both ends.
import { hashAt } from '../random.ts';
import { DEPTH } from '../config/depth.ts';
import type { DepthStair } from '../types.ts';

interface Region {
  id: number;
  level: number;
  floor: number;
  cells: number[];
}

interface Candidate extends Omit<DepthStair, 'style'> {
  a: number; // upper region
  b: number; // lower region
}

const KIND = { stone: 'stair', dirt: 'dirt-stair', log: 'log-stair' } as const;

// Piece name per cell of a stair: [x, y, name].
function stairCells(s: DepthStair, levelAt: (x: number, y: number) => number): [number, number, string][] {
  const kind = KIND[s.style];
  const out: [number, number, string][] = [];
  for (let i = 0; i < s.width; i++) {
    if (s.dir === 's') {
      const part = i === 0 ? 'w' : i === s.width - 1 ? 'e' : 'mid';
      const floor = levelAt(s.x + i, s.y - 1) < 0 ? '-to-floor' : '';
      out.push([s.x + i, s.y, `${kind}-s-${part}${floor}`]);
      for (let r = 1; r < s.rows; r++) out.push([s.x + i, s.y + r, `${kind}-s-${part}-cont`]);
    } else {
      const part = i === 0 ? 'n' : i === s.width - 1 ? 's' : 'mid';
      out.push([s.x, s.y + i, `${kind}-${s.dir}-${part}`]);
    }
  }
  return out;
}

function candidates(level: Int8Array, walk: Int32Array, nearCliff: (x: number, y: number) => boolean, w: number, h: number): Candidate[] {
  const { width, landing } = DEPTH.stairs;
  const lv = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? NaN : level[y * w + x]!);
  const rg = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : walk[y * w + x]!);
  const out: Candidate[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // South: (x, y) is the run's first face cell, its upper ground the row above.
      const L = lv(x, y - 1);
      const rows = L - lv(x, y);
      if (rows >= 1 && rows <= 3 && rg(x, y - 1) >= 0) {
        let ok = true;
        for (let c = x - 1; c <= x + width && ok; c++) {
          if (lv(c, y - 1) !== L) ok = false;
          for (let r = 0; r <= rows && ok; r++) if (lv(c, y + r) !== L - rows) ok = false;
        }
        for (let c = x; c < x + width && ok; c++) {
          for (let t = 1; t <= landing && ok; t++) if (lv(c, y - t) !== L || lv(c, y + rows - 1 + t) !== L - rows) ok = false;
          if (rows === 1 && nearCliff(c, y)) ok = false;
        }
        const [a, b] = [rg(x, y - 1), rg(x, y + rows)];
        if (ok && b >= 0 && a !== b) out.push({ x, y, dir: 's', width, rows, from: L, to: L - rows, a, b });
      }
      // East / west: (x, y) is the run's first cell on the upper ground's edge column.
      for (const [dir, dx] of [['e', 1], ['w', -1]] as const) {
        const U = lv(x, y);
        if (lv(x + dx, y) !== U - 1 || rg(x, y) < 0) continue;
        let ok = true;
        for (let r = y - 1; r <= y + width && ok; r++) {
          for (let t = 0; t < landing && ok; t++) if (lv(x - dx * t, r) !== U || lv(x + dx * (t + 1), r) !== U - 1) ok = false;
        }
        for (let r = y; r < y + width && ok; r++) if (nearCliff(x, r) || nearCliff(x + dx, r)) ok = false;
        const [a, b] = [rg(x, y), rg(x + dx, y)];
        if (ok && b >= 0 && a !== b) out.push({ x, y, dir, width, rows: 1, from: U, to: U - 1, a, b });
      }
    }
  }
  return out;
}

function placeStairs(
  level: Int8Array,
  regions: Region[],
  w: number,
  h: number,
  nearCliff: (x: number, y: number) => boolean,
  styleAt: (i: number) => DepthStair['style'],
  hasPiece: (name: string) => boolean,
) {
  const walk = new Int32Array(w * h).fill(-1);
  for (const r of regions) if (!r.floor) for (const i of r.cells) walk[i] = r.id;
  const levelAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : level[y * w + x]!);
  // The region's own style if the sheet has every piece this stair needs in it, else dirt.
  const styled = (c: Candidate): DepthStair | null => {
    for (const style of [styleAt(c.y * w + c.x), 'dirt'] as const) {
      const s: DepthStair = { x: c.x, y: c.y, dir: c.dir, width: c.width, rows: c.rows, from: c.from, to: c.to, style };
      if (stairCells(s, levelAt).every(([, , n]) => hasPiece(n))) return s;
    }
    return null;
  };

  const pairs = new Map<number, Map<number, Candidate[]>>();
  const link = (p: number, q: number, c: Candidate) => {
    if (!pairs.has(p)) pairs.set(p, new Map());
    const m = pairs.get(p)!;
    if (!m.has(q)) m.set(q, []);
    m.get(q)!.push(c);
  };
  for (const c of candidates(level, walk, nearCliff, w, h)) {
    link(c.a, c.b, c);
    link(c.b, c.a, c);
  }

  const placed: { s: DepthStair; a: number; b: number }[] = [];
  const { width, landing, spacing } = DEPTH.stairs;
  // Clear of every stair by its footprint — by `spacing` from those on the same edge, if `pair`.
  const clear = (c: Candidate, pair = false) =>
    placed.every(({ s, a, b }) => Math.hypot(s.x - c.x, s.y - c.y) >= (pair && a === c.a && b === c.b ? spacing : width + landing + 2));
  const add = (c: Candidate) => {
    const s = styled(c);
    if (s) placed.push({ s, a: c.a, b: c.b });
    return !!s;
  };

  const walkable = regions.filter((r) => !r.floor);
  const root = walkable.filter((r) => r.level === 0).sort((p, q) => q.cells.length - p.cells.length)[0];
  const reached = new Set<number>(root ? [root.id] : []);
  for (const multi of [false, true]) {
    const queue = [...reached];
    while (queue.length) {
      const t = queue.shift()!;
      for (const [n, list] of [...(pairs.get(t) ?? [])].sort((p, q) => p[0] - q[0])) {
        if (reached.has(n)) continue;
        const order = list
          .filter((c) => (multi || c.rows === 1) && clear(c))
          .sort((c, d) => hashAt('depth:stair', c.x, c.y) - hashAt('depth:stair', d.x, d.y));
        if (order.some((c) => add(c))) {
          reached.add(n);
          queue.push(n);
        }
      }
    }
  }

  // Long shared edges get more stairs, spaced out.
  for (const [p, m] of pairs) {
    for (const [q, list] of m) {
      if (p > q || !reached.has(p) || !reached.has(q)) continue;
      const extra = Math.floor(list.length / DEPTH.stairs.every);
      const order = list.filter((c) => c.rows === 1).sort((c, d) => hashAt('depth:stair:extra', c.x, c.y) - hashAt('depth:stair:extra', d.x, d.y));
      let n = 0;
      for (const c of order) {
        if (n >= extra) break;
        if (clear(c, true) && add(c)) n++;
      }
    }
  }

  const unreached = walkable.filter((r) => !reached.has(r.id)).map((r) => r.id);
  return { stairs: placed.map(({ s }) => s), unreached };
}

export { placeStairs, stairCells };
