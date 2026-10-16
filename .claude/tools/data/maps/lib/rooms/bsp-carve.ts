// The `bsp` builder's carving (lib/rooms/bsp.ts builds the plan from it): partition the canvas into a tree of
// leaves, merge one subtree into the arena (boss lairs, arenas, the church nave), carve a chamber (or a gallery)
// in every leaf, then join each pair of sibling subtrees with an L-shaped corridor, bottom-up (a spanning tree),
// and add `extraLoops` more between non-sibling chambers whose path crosses no third chamber.
//
// The canvas is a floor mask (1 = carved) and a per-cell tag: a room index (>= 0), or CORRIDOR, JUNCTION (a
// corridor turn or two corridors crossing), NICHE (a gallery's burial niche), NONE (rock). Draws only from the
// builder's stream.
import type { Random } from '../random.ts';
import type { BspKnobs, Span } from '../config/rooms.ts';

const NONE = -1;
const CORRIDOR = -2;
const JUNCTION = -3;
const NICHE = -4;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// A node of the tree: a leaf (no `kids`) holds one room; `axis` is the axis its split cut (`x`: left | right).
interface Node extends Box {
  depth: number;
  kids?: [Node, Node];
  axis?: 'x' | 'y';
  arena?: boolean;
  room?: number;
}

// A carved room: its role, its cells, its bounds, the cells a corridor may start from (a corridor-wide square of
// the room's own cells from there), its corridor count, and a mask arena's legend zone per cell.
interface Room {
  role: 'chamber' | 'gallery' | 'arena';
  cells: number[];
  box: Box;
  anchors: { x: number; y: number }[];
  links: number;
  part?: Map<number, string>;
}

interface Canvas {
  w: number;
  h: number;
  floor: Uint8Array;
  tag: Int16Array;
  rooms: Room[];
  leaves: number;
  galleries: number;
  arenaFits: boolean;
}

const rollInt = (s: Span, rng: Random): number => rng.int(Math.ceil(s.min), Math.floor(s.max));
const rollReal = (s: Span, rng: Random): number => s.min + rng.next() * (s.max - s.min);
const leavesOf = (n: Node): Node[] => (n.kids ? [...leavesOf(n.kids[0]), ...leavesOf(n.kids[1])] : [n]);
const nodesOf = (n: Node): Node[] => (n.kids ? [n, ...nodesOf(n.kids[0]), ...nodesOf(n.kids[1])] : [n]);

// Recursive split: while the node is at least twice `minLeaf` along an axis (up to maxDepth), cut its longer axis
// (relative to minLeaf) at `ratio`; a node at depth 1..stopBelow-1 stops early with `stopChance`.
function partition(k: BspKnobs, rng: Random, node: Node): Node {
  const canX = node.w >= 2 * k.minLeaf.w;
  const canY = node.h >= 2 * k.minLeaf.h;
  if (node.depth >= k.maxDepth || (!canX && !canY)) return node;
  if (node.depth >= 1 && node.depth < k.stopBelow && rng.next() < k.stopChance) return node;
  const axis = canX && (!canY || node.w / k.minLeaf.w >= node.h / k.minLeaf.h) ? 'x' : 'y';
  const len = axis === 'x' ? node.w : node.h;
  const min = axis === 'x' ? k.minLeaf.w : k.minLeaf.h;
  const cut = Math.max(min, Math.min(len - min, Math.round(len * rollReal(k.ratio, rng))));
  const d = node.depth + 1;
  const a: Node = axis === 'x' ? { x: node.x, y: node.y, w: cut, h: node.h, depth: d } : { x: node.x, y: node.y, w: node.w, h: cut, depth: d };
  const b: Node = axis === 'x' ? { x: node.x + cut, y: node.y, w: node.w - cut, h: node.h, depth: d } : { x: node.x, y: node.y + cut, w: node.w, h: node.h - cut, depth: d };
  node.axis = axis;
  node.kids = [partition(k, rng, a), partition(k, rng, b)];
  return node;
}

// The arena's footprint in its node: the mask, or `min`; plus the insets (1 at the sides and top, 2 below).
function arenaNeed(arena: NonNullable<BspKnobs['arena']>): { w: number; h: number } {
  const w = arena.mask ? Math.max(...arena.mask.map((r) => r.length)) : arena.min.w;
  const h = arena.mask ? arena.mask.length : arena.min.h;
  return { w: w + 2, h: h + 3 };
}

// The arena: "the largest leaf and one neighbour", as the smallest subtree (not the whole canvas) that holds it,
// a leaf or a pair of leaves first. Its subtree collapses into one leaf. False when nothing holds it.
function pickArena(root: Node, need: { w: number; h: number }): boolean {
  const fits = nodesOf(root).filter((n) => n !== root && n.w >= need.w && n.h >= need.h);
  if (!fits.length) return false;
  fits.sort((a, b) => Number(leavesOf(a).length > 2) - Number(leavesOf(b).length > 2) || a.w * a.h - b.w * b.h);
  const n = fits[0];
  n.kids = undefined;
  n.axis = undefined;
  n.arena = true;
  return true;
}

function carveBsp(k: BspKnobs, rng: Random): Canvas {
  const W = rollInt(k.width, rng);
  const H = rollInt(k.height, rng);
  // Partition (again, up to 20 times, while no subtree holds the arena).
  let root: Node = partition(k, rng, { x: 0, y: 0, w: W, h: H, depth: 0 });
  let arenaFits = !k.arena;
  if (k.arena) {
    const need = arenaNeed(k.arena);
    for (let tries = 1; !(arenaFits = pickArena(root, need)) && tries < 20; tries++) root = partition(k, rng, { x: 0, y: 0, w: W, h: H, depth: 0 });
  }
  const c: Canvas = { w: W, h: H, floor: new Uint8Array(W * H), tag: new Int16Array(W * H).fill(NONE), rooms: [], leaves: 0, galleries: 0, arenaFits };
  const leaves = leavesOf(root);
  c.leaves = leaves.length;
  for (const leaf of leaves) {
    leaf.room = c.rooms.length;
    c.rooms.push(leaf.arena ? carveArena(k, rng, c, leaf) : carveLeaf(k, rng, c, leaf));
    if (c.rooms[leaf.room].role === 'gallery') c.galleries++;
  }
  const cw = k.corridorWidth;
  for (const room of c.rooms) room.anchors = anchorsOf(c, room, cw);

  // The spanning tree: each split joins its two closest chambers.
  const linked = new Set<string>();
  const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const join = (n: Node): number[] => {
    if (!n.kids) return n.room === undefined ? [] : [n.room];
    const A = join(n.kids[0]);
    const B = join(n.kids[1]);
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const a of A) {
      for (const b of B) {
        const d = gap(c.rooms[a].box, c.rooms[b].box);
        if (d < bestD) [best, bestD] = [[a, b], d];
      }
    }
    if (best) {
      const path = corridorPath(c, best[0], best[1], n.axis!, cw, rng);
      if (path) {
        carveCorridor(k, c, path, cw);
        c.rooms[best[0]].links++;
        c.rooms[best[1]].links++;
        linked.add(pairKey(best[0], best[1]));
      }
    }
    return [...A, ...B];
  };
  join(root);

  // Loops: random non-sibling pairs whose corridor crosses no third room.
  const loops = Math.round(k.extraLoops * c.leaves);
  for (let added = 0, tries = 0; added < loops && tries < loops * 12 + 12 && c.rooms.length > 2; tries++) {
    const a = rng.int(0, c.rooms.length - 1);
    const b = rng.int(0, c.rooms.length - 1);
    if (a === b || linked.has(pairKey(a, b))) continue;
    const first = rng.next() < 0.5 ? 'x' : 'y';
    const path = [first, first === 'x' ? 'y' : 'x'].map((axis) => corridorPath(c, a, b, axis as 'x' | 'y', cw, rng)).find((p) => p && clearOf(c, p, a, b));
    if (!path) continue;
    carveCorridor(k, c, path, cw);
    c.rooms[a].links++;
    c.rooms[b].links++;
    linked.add(pairKey(a, b));
    added++;
  }
  return c;
}

// Sets one room cell.
function own(c: Canvas, room: number, x: number, y: number, cells: number[]): void {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = y * c.w + x;
  c.floor[i] = 1;
  c.tag[i] = room;
  cells.push(i);
}

const boundsOf = (c: Canvas, cells: number[]): Box => {
  let [x0, y0, x1, y1] = [c.w, c.h, -1, -1];
  for (const i of cells) {
    const x = i % c.w;
    const y = (i - x) / c.w;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
};

// A rectangle of floor with its corners cut `chamfer` cells at 45 degrees.
function carveRect(c: Canvas, room: number, r: Box, chamfer: number, cells: number[]): void {
  const cut = Math.max(0, Math.min(chamfer, Math.floor((Math.min(r.w, r.h) - 1) / 2)));
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (Math.min(x, r.w - 1 - x) + Math.min(y, r.h - 1 - y) >= cut) own(c, room, r.x + x, r.y + y, cells);
}

// A leaf's chamber: `fill` (rolled per axis) of the leaf inside its insets, at least minChamber; or a gallery when the leaf is
// long (aspect over gallery.aspect): a narrow corridor down the long axis with niches along both long walls.
function carveLeaf(k: BspKnobs, rng: Random, c: Canvas, leaf: Node): Room {
  const index = c.rooms.length;
  const cells: number[] = [];
  const left = rollInt(k.inset, rng);
  const right = rollInt(k.inset, rng);
  const top = rollInt(k.inset, rng);
  const bottom = Math.max(k.inset.max, 3 - k.inset.min);
  const aw = Math.max(k.minChamber.w, leaf.w - left - right);
  const ah = Math.max(k.minChamber.h, leaf.h - top - bottom);
  const g = k.gallery;
  const long = Math.max(leaf.w / leaf.h, leaf.h / leaf.w);
  // Galleries keep 3 cells of rock above and below their long walls, so the north niches keep the rock rule.
  if (g && long > g.aspect) {
    const across = leaf.w >= leaf.h ? leaf.h : leaf.w;
    if (across >= g.width + 6) {
      const horizontal = leaf.w >= leaf.h;
      const off = 3 + rng.int(0, across - g.width - 6);
      const r: Box = horizontal ? { x: leaf.x + left, y: leaf.y + off, w: aw, h: g.width } : { x: leaf.x + off, y: leaf.y + top, w: g.width, h: ah };
      carveRect(c, index, r, 0, cells);
      const len = horizontal ? r.w : r.h;
      for (let t = rng.int(1, 2); t < len - 1; t += rollInt(g.niche, rng)) {
        const sides = horizontal ? [[r.x + t, r.y - 1], [r.x + t, r.y + r.h]] : [[r.x - 1, r.y + t], [r.x + r.w, r.y + t]];
        for (const [x, y] of sides) {
          if (x < 0 || y < 0 || x >= c.w || y >= c.h) continue;
          c.floor[y * c.w + x] = 1;
          c.tag[y * c.w + x] = NICHE;
        }
      }
      return { role: 'gallery', cells, box: r, anchors: [], links: 0 };
    }
  }
  const cw = Math.max(k.minChamber.w, Math.min(aw, Math.round(aw * rollReal(k.fill, rng))));
  const ch = Math.max(k.minChamber.h, Math.min(ah, Math.round(ah * rollReal(k.fill, rng))));
  const r: Box = { x: leaf.x + left + rng.int(0, Math.max(0, aw - cw)), y: leaf.y + top + rng.int(0, Math.max(0, ah - ch)), w: cw, h: ch };
  carveRect(c, index, r, rollInt(k.chamfer, rng), cells);
  return { role: 'chamber', cells, box: r, anchors: [], links: 0 };
}

// The arena: the mask centred in its node (each cell's legend zone kept), else a rectangle of `fill` (per axis),
// never under `min`, inset 1 at the sides and top and 2 below.
function carveArena(k: BspKnobs, rng: Random, c: Canvas, node: Node): Room {
  const arena = k.arena!;
  const index = c.rooms.length;
  const cells: number[] = [];
  const aw = node.w - 2;
  const ah = node.h - 3;
  if (arena.mask) {
    const mw = Math.max(...arena.mask.map((r) => r.length));
    const mh = arena.mask.length;
    const x0 = node.x + 1 + Math.max(0, Math.floor((aw - mw) / 2));
    const y0 = node.y + 1 + Math.max(0, Math.floor((ah - mh) / 2));
    const part = new Map<number, string>();
    arena.mask.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === ' ') return;
        own(c, index, x0 + x, y0 + y, cells);
        part.set((y0 + y) * c.w + x0 + x, arena.legend?.[ch] ?? 'arena');
      }),
    );
    return { role: 'arena', cells, box: boundsOf(c, cells), anchors: [], links: 0, part };
  }
  const w = Math.max(arena.min.w, Math.min(aw, Math.round(aw * rollReal(k.fill, rng))));
  const h = Math.max(arena.min.h, Math.min(ah, Math.round(ah * rollReal(k.fill, rng))));
  const r: Box = { x: node.x + 1 + rng.int(0, Math.max(0, aw - w)), y: node.y + 1 + rng.int(0, Math.max(0, ah - h)), w, h };
  carveRect(c, index, r, rollInt(k.chamfer, rng), cells);
  return { role: 'arena', cells, box: r, anchors: [], links: 0 };
}

// The cells a `cw`-wide corridor can leave `room` from: the top-left of a cw x cw square of the room's own cells.
function anchorsOf(c: Canvas, room: Room, cw: number): { x: number; y: number }[] {
  const mine = new Set(room.cells);
  const out: { x: number; y: number }[] = [];
  for (const i of room.cells) {
    const x = i % c.w;
    const y = (i - x) / c.w;
    let ok = true;
    for (let dy = 0; dy < cw && ok; dy++) for (let dx = 0; dx < cw && ok; dx++) ok = mine.has((y + dy) * c.w + x + dx);
    if (ok) out.push({ x, y });
  }
  if (!out.length) for (const i of room.cells) out.push({ x: i % c.w, y: Math.floor(i / c.w) });
  return out;
}

// The rock gap between two boxes (Chebyshev).
const gap = (a: Box, b: Box): number => Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)) + Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));

// An L-shaped corridor from room a to room b: along `axis` first (out of a's wall, straight to the turn), then
// across into b. Straight when the two share rows (or columns) a corridor-wide square fits in. Returns its two
// legs (boxes) and the turn square (null when straight).
interface Path {
  legs: Box[];
  turn: { box: Box; sx: number; sy: number; first: 'x' | 'y' } | null;
}
function corridorPath(c: Canvas, a: number, b: number, axis: 'x' | 'y', cw: number, rng: Random): Path | null {
  const A = c.rooms[a].anchors;
  const B = c.rooms[b].anchors;
  if (!A.length || !B.length) return null;
  const key = (p: { x: number; y: number }) => (axis === 'x' ? p.y : p.x);
  const shared = [...new Set(A.map(key))].filter((v) => B.some((p) => key(p) === v));
  const near = (list: { x: number; y: number }[], to: Box) => list.reduce((m, p) => (gap({ x: p.x, y: p.y, w: cw, h: cw }, to) < gap({ x: m.x, y: m.y, w: cw, h: cw }, to) ? p : m));
  if (shared.length) {
    const v = shared[rng.int(0, shared.length - 1)];
    const pa = near(A.filter((p) => key(p) === v), c.rooms[b].box);
    const pb = near(B.filter((p) => key(p) === v), c.rooms[a].box);
    const x0 = Math.min(pa.x, pb.x);
    const y0 = Math.min(pa.y, pb.y);
    return { legs: [{ x: x0, y: y0, w: Math.max(pa.x, pb.x) - x0 + cw, h: Math.max(pa.y, pb.y) - y0 + cw }], turn: null };
  }
  const pa = A[rng.int(0, A.length - 1)];
  const pb = B[rng.int(0, B.length - 1)];
  // The turn square sits at (pb.x, pa.y) going x first, (pa.x, pb.y) going y first.
  const t = axis === 'x' ? { x: pb.x, y: pa.y } : { x: pa.x, y: pb.y };
  const span = (p: { x: number; y: number }, q: { x: number; y: number }): Box => {
    const x0 = Math.min(p.x, q.x);
    const y0 = Math.min(p.y, q.y);
    return { x: x0, y: y0, w: Math.max(p.x, q.x) - x0 + cw, h: Math.max(p.y, q.y) - y0 + cw };
  };
  const sx = Math.sign(pb.x - pa.x);
  const sy = Math.sign(pb.y - pa.y);
  return { legs: [span(pa, t), span(t, pb)], turn: { box: { x: t.x, y: t.y, w: cw, h: cw }, sx, sy, first: axis } };
}

// The path's cells, every cell of its legs.
function pathCells(c: Canvas, p: Path): number[] {
  const out = new Set<number>();
  for (const l of p.legs) for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x++) if (x >= 0 && y >= 0 && x < c.w && y < c.h) out.add(y * c.w + x);
  return [...out];
}

// A loop corridor crosses no third room, nor runs beside one (1 cell).
function clearOf(c: Canvas, p: Path, a: number, b: number): boolean {
  for (const i of pathCells(c, p)) {
    const x = i % c.w;
    const y = (i - x) / c.w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= c.w || ny >= c.h) continue;
        const t = c.tag[ny * c.w + nx];
        if ((t >= 0 && t !== a && t !== b) || t === NICHE) return false;
      }
    }
  }
  return true;
}

// Carves a corridor through rock (rooms and niches keep their own tag): a cell another corridor already holds is
// a JUNCTION, as is the turn square. Crypts chamfer the turn: its outer corner back to rock, its inner corner cut.
function carveCorridor(k: BspKnobs, c: Canvas, p: Path, cw: number): void {
  const turn = new Set<number>();
  if (p.turn) for (let y = p.turn.box.y; y < p.turn.box.y + cw; y++) for (let x = p.turn.box.x; x < p.turn.box.x + cw; x++) turn.add(y * c.w + x);
  const fresh = new Set<number>();
  for (const i of pathCells(c, p)) {
    const t = c.tag[i];
    if (t >= 0 || t === NICHE) continue;
    if (t === NONE) fresh.add(i);
    c.tag[i] = t === CORRIDOR || t === JUNCTION || turn.has(i) ? JUNCTION : CORRIDOR;
    c.floor[i] = 1;
  }
  if (!p.turn || k.chamfer.max <= 0 || !p.turn.sx || !p.turn.sy) return;
  const { box, sx, sy, first } = p.turn;
  // Going x first the corridor comes in along x (from -sx) and leaves along y (toward sy): the outer corner is
  // the far x side, the side away from sy; the inner corner the cell diagonal from the turn on the near sides.
  const [ox, oy] = first === 'x' ? [sx > 0 ? box.x + cw - 1 : box.x, sy > 0 ? box.y : box.y + cw - 1] : [sx > 0 ? box.x : box.x + cw - 1, sy > 0 ? box.y + cw - 1 : box.y];
  const [ix, iy] = first === 'x' ? [sx > 0 ? box.x - 1 : box.x + cw, sy > 0 ? box.y + cw : box.y - 1] : [sx > 0 ? box.x + cw : box.x - 1, sy > 0 ? box.y - 1 : box.y + cw];
  const o = oy * c.w + ox;
  if (fresh.has(o) && countFloor(c, ox, oy) >= 2) {
    c.floor[o] = 0;
    c.tag[o] = NONE;
  }
  if (ix >= 0 && iy >= 0 && ix < c.w && iy < c.h && c.tag[iy * c.w + ix] === NONE) {
    c.floor[iy * c.w + ix] = 1;
    c.tag[iy * c.w + ix] = JUNCTION;
  }
}

// Floor cells beside (x, y) (4 sides).
const countFloor = (c: Canvas, x: number, y: number): number =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((n, [dx, dy]) => n + (x + dx >= 0 && y + dy >= 0 && x + dx < c.w && y + dy < c.h && c.floor[(y + dy) * c.w + x + dx] ? 1 : 0), 0);

export { CORRIDOR, JUNCTION, NICHE, NONE, carveBsp };
export type { Box, Canvas, Room };
