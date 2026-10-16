// The agents of the `mine` builder (lib/rooms/mine.ts): an agent-based tunneler, digging drifts out of solid rock.
// Mines are dug, not grown: long straight drifts follow a vein, branch off at right angles, and open into stopes
// where the ore was. Phase 7 of the indoor v2 plan (.dev/indoor-v2); v1 had no tunneler (its mines were lattice
// networks, now the mine's fallback).
//
// Each agent `{ x, y, dir, width, life, sinceTurn }` carves a width x width brush per step, round-robin, from the
// builder's stream:
//   - after minStraight steps it may turn 90 degrees (turnChance), never back, never toward a margin nearer than
//     turnRoom;
//   - branchChance: a child agent off at a right angle (`drift` wide, branchLife of the parent's life);
//   - stopeChance (after stopeAfter steps): a stope off the drift's side down a crosscut (the motherlode's first
//     is its crystal cavern);
//   - floor that is not its own last 4 steps within `look` + 1 cells ahead (or `look` rows beside an east-west
//     drift's leading column): it joins it (joinChance; a loop, then it dies), else turns, else dies, so `look`
//     rows of rock always stay (the 3-row rock rule);
//   - life -1 per step; the last `tip` steps of an agent that dies short of a join are a dead-end `alcove`.
// The dig stops when every agent is dead or the floor reaches its budget; a dead agent restarts from a drift cell
// while the floor is under floorShare.min.
import type { Random } from '../random.ts';
import type { MineKnobs, Span } from '../config/rooms.ts';

type Dir = 'n' | 'e' | 's' | 'w';
const STEP: Record<Dir, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const PERP: Record<Dir, Dir[]> = { n: ['e', 'w'], s: ['e', 'w'], e: ['n', 's'], w: ['n', 's'] };
const OPPOSITE: Record<Dir, Dir> = { n: 's', s: 'n', e: 'w', w: 'e' };
// Cells carved by a start (a portal, a landing) or a stope: always the agent's own, never "foreign" to it.
const OWN = 1 << 30;

type Rect = { x: number; y: number; w: number; h: number };

// Where an agent starts: its brush (top-left x, y), heading, width, life, and the floor carved before it moves (a
// north-wall portal, a ladder landing) under zone key `key`.
interface Start {
  x: number;
  y: number;
  dir: Dir;
  width: number;
  life: number;
  main: boolean;
  pre: Rect;
  key: string;
}

interface Agent {
  id: number;
  parent: number;
  x: number;
  y: number;
  dir: Dir;
  width: number;
  life: number;
  sinceTurn: number;
  steps: number;
  ticks: number[]; // the tick of every step carved
  main: boolean;
  alive: boolean;
  runFrom: { x: number; y: number }; // where the current straight run began (rails)
  origin: Rect | null; // a child's branch point on its parent's drift (a junction once it moves)
}

// One step of one agent (the flooded variant floods along these).
interface PathStep {
  agent: number;
  x: number;
  y: number;
  width: number;
  dir: Dir;
}

interface Dig {
  w: number;
  h: number;
  floor: Uint8Array;
  key: (string | null)[]; // zone key per cell: tunnel, junction, entry, a<n> alcove, s<n> stope, h<n> shaft
  owner: Int32Array;
  at: Int32Array; // the tick a cell was carved (OWN: a start's or a stope's)
  cells: number;
  tick: number;
  agents: Agent[];
  path: PathStep[];
  turns: { x: number; y: number; width: number; from: Dir; to: Dir }[];
  tips: { x: number; y: number; width: number; dir: Dir }[];
  stopes: { cx: number; cy: number; key: string; rect: Rect }[];
  rails: { x: number; y: number; dir: 'ns' | 'ew' }[];
  branches: number;
  cavern: string | null; // the cavern stope's key once carved
}

// Zone key priority: a cell keeps the strongest key it is given.
const rank = (key: string | null): number => (key === null ? -1 : key === 'tunnel' ? 0 : key[0] === 'a' ? 1 : key === 'junction' ? 2 : key[0] === 's' ? 3 : key[0] === 'h' ? 4 : 5);
const roll = (r: Span, rng: Random): number => rng.int(r.min, r.max);

function digMine(k: MineKnobs, w: number, h: number, starts: Start[], rng: Random, budget: number): Dig {
  const d: Dig = {
    w,
    h,
    floor: new Uint8Array(w * h),
    key: new Array<string | null>(w * h).fill(null),
    owner: new Int32Array(w * h).fill(-1),
    at: new Int32Array(w * h).fill(-1),
    cells: 0,
    tick: 0,
    agents: [],
    path: [],
    turns: [],
    tips: [],
    stopes: [],
    rails: [],
    branches: 0,
    cavern: null,
  };
  const m = k.margin;
  const mark = (i: number, key: string) => {
    if (rank(key) > rank(d.key[i])) d.key[i] = key;
  };
  const carveCell = (x: number, y: number, a: Agent, at: number, key: string) => {
    const i = y * w + x;
    if (!d.floor[i]) {
      d.floor[i] = 1;
      d.cells++;
      d.owner[i] = a.id;
      d.at[i] = at;
    }
    mark(i, key);
  };
  const carveRect = (r: Rect, a: Agent, at: number, key: string) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) carveCell(x, y, a, at, key);
  };
  const markRect = (r: Rect, key: string) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (d.floor[y * w + x]) mark(y * w + x, key);
  };
  const brush = (a: { x: number; y: number; width: number }): Rect => ({ x: a.x, y: a.y, w: a.width, h: a.width });
  const inside = (x: number, y: number, s: number) => x >= m.side && y >= m.top && x + s <= w - m.side && y + s <= h - m.bottom;
  const insideRect = (r: Rect) => r.x >= m.side && r.y >= m.top && r.x + r.w <= w - m.side && r.y + r.h <= h - m.bottom;
  // Free steps ahead in `dir` before the brush would cross a margin.
  const room = (a: Agent, dir: Dir) => {
    const [dx, dy] = STEP[dir];
    let n = 0;
    while (inside(a.x + dx * (n + 1), a.y + dy * (n + 1), a.width)) n++;
    return n;
  };
  const foreign = (a: Agent, x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const i = y * w + x;
    if (!d.floor[i]) return false;
    if (d.owner[i] === a.id) return d.at[i] !== OWN && a.ticks.length >= 4 && d.at[i] < a.ticks[a.ticks.length - 4];
    if (d.owner[i] === a.parent && a.steps < 4) return false;
    return true;
  };
  // The nearest foreign floor ahead in `dir` (1 = touching), or beside the leading column of an east-west drift.
  const hit = (a: Agent, dir: Dir): { d: number; side: boolean } | null => {
    const s = a.width;
    for (let n = 1; n <= k.look + 1; n++) {
      for (let j = 0; j < s; j++) {
        const [x, y] = dir === 'e' ? [a.x + s - 1 + n, a.y + j] : dir === 'w' ? [a.x - n, a.y + j] : dir === 's' ? [a.x + j, a.y + s - 1 + n] : [a.x + j, a.y - n];
        if (foreign(a, x, y)) return { d: n, side: false };
      }
    }
    if (dir === 'e' || dir === 'w') {
      const x = dir === 'e' ? a.x + s : a.x - 1;
      for (let j = 1; j <= k.look; j++) if (foreign(a, x, a.y - j) || foreign(a, x, a.y + s - 1 + j)) return { d: 1, side: true };
    }
    return null;
  };

  const closeRun = (a: Agent) => {
    if (!a.main || a.width < 3 || a.sinceTurn < k.railMin) return;
    const mid = Math.floor(a.width / 2);
    const ew = a.dir === 'e' || a.dir === 'w';
    const [lo, hi] = ew ? [Math.min(a.runFrom.x, a.x), Math.max(a.runFrom.x, a.x) + a.width - 1] : [Math.min(a.runFrom.y, a.y), Math.max(a.runFrom.y, a.y) + a.width - 1];
    for (let v = lo; v <= hi; v++) d.rails.push(ew ? { x: v, y: a.y + mid, dir: 'ew' } : { x: a.x + mid, y: v, dir: 'ns' });
  };
  const turn = (a: Agent, to: Dir) => {
    closeRun(a);
    d.turns.push({ x: a.x, y: a.y, width: a.width, from: a.dir, to });
    a.dir = to;
    a.sinceTurn = 0;
    a.runFrom = { x: a.x, y: a.y };
  };
  const die = (a: Agent, join: boolean) => {
    closeRun(a);
    a.alive = false;
    if (join || !a.steps) return;
    // A dead end: its last `tip` steps are an alcove.
    const from = a.ticks[Math.max(0, a.ticks.length - k.tip)];
    const key = `a${d.tips.length}`;
    for (let i = 0; i < w * h; i++) if (d.owner[i] === a.id && d.at[i] !== OWN && d.at[i] >= from) mark(i, key);
    d.tips.push({ x: a.x, y: a.y, width: a.width, dir: a.dir });
  };
  const move = (a: Agent) => {
    const [dx, dy] = STEP[a.dir];
    a.x += dx;
    a.y += dy;
    const t = ++d.tick;
    a.ticks.push(t);
    carveRect(brush(a), a, t, 'tunnel');
    d.path.push({ agent: a.id, x: a.x, y: a.y, width: a.width, dir: a.dir });
    if (a.origin) {
      markRect(a.origin, 'junction');
      a.origin = null;
    }
    a.life--;
    a.sinceTurn++;
    a.steps++;
  };

  const spawn = (s: Omit<Agent, 'id' | 'sinceTurn' | 'steps' | 'ticks' | 'alive' | 'runFrom'>): Agent => {
    const a: Agent = { ...s, id: d.agents.length, sinceTurn: 0, steps: 0, ticks: [], alive: true, runFrom: { x: s.x, y: s.y } };
    d.agents.push(a);
    return a;
  };
  // A child off `p` (an agent, or a past step of one) heading `side`, its brush inside p's.
  const child = (p: { x: number; y: number; width: number; agent: number }, side: Dir, life: number) => {
    const cw = k.drift;
    const off = Math.floor((p.width - cw) / 2);
    const ns = side === 'n' || side === 's';
    const x = ns ? p.x + off : side === 'w' ? p.x : p.x + p.width - cw;
    const y = ns ? (side === 'n' ? p.y : p.y + p.width - cw) : p.y + off;
    spawn({ parent: p.agent, x, y, dir: side, width: cw, life, main: false, origin: brush(p) });
  };

  // A stope (or the cavern) off `a`'s side down a crosscut, if the rock round it is clear.
  const stope = (a: Agent, size: { w: Span; h: Span }, cavern: boolean): boolean => {
    const side = rng.pick(PERP[a.dir]);
    const sw = roll(size.w, rng);
    const sh = roll(size.h, rng);
    const s = a.width;
    let cut: Rect;
    let r: Rect;
    if (side === 'n' || side === 's') {
      const cx = a.x + Math.floor((s - 2) / 2);
      const cl = 3; // a vertical crosscut keeps the 3-row rock rule between the drift and the stope
      cut = side === 'n' ? { x: cx, y: a.y - cl, w: 2, h: cl } : { x: cx, y: a.y + s, w: 2, h: cl };
      r = { x: cx + 1 - Math.floor(sw / 2), y: side === 'n' ? a.y - cl - sh : a.y + s + cl, w: sw, h: sh };
    } else {
      const cy = a.y + Math.floor((s - 2) / 2);
      const cl = 2;
      cut = side === 'w' ? { x: a.x - cl, y: cy, w: cl, h: 2 } : { x: a.x + s, y: cy, w: cl, h: 2 };
      r = { x: side === 'w' ? a.x - cl - sw : a.x + s + cl, y: cy + 1 - Math.floor(sh / 2), w: sw, h: sh };
    }
    if (!insideRect(r) || !insideRect(cut) || d.cells + sw * sh + cut.w * cut.h > budget) return false;
    const band = (x: number, y: number) => (side === 'n' || side === 's' ? y >= a.y && y < a.y + s : x >= a.x && x < a.x + s);
    for (let y = r.y - k.look; y < r.y + r.h + k.look; y++) {
      for (let x = r.x - k.look; x < r.x + r.w + k.look; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h || band(x, y)) continue;
        if (d.floor[y * w + x]) return false;
      }
    }
    const key = `s${d.stopes.length}`;
    carveRect(cut, a, OWN, 'tunnel');
    carveRect(r, a, OWN, key);
    d.stopes.push({ cx: r.x + Math.floor(r.w / 2), cy: r.y + Math.floor(r.h / 2), key, rect: r });
    if (cavern) d.cavern = key;
    return true;
  };

  const step = (a: Agent) => {
    if (a.life <= 0) return die(a, false);
    const clear = (dir: Dir, need: number) => room(a, dir) >= need && !hit(a, dir);
    if (a.sinceTurn >= k.minStraight && rng.next() < k.turnChance) {
      const options = PERP[a.dir].filter((dir) => clear(dir, k.turnRoom));
      if (options.length) turn(a, rng.pick(options));
    }
    if (room(a, a.dir) < 1) {
      const options = PERP[a.dir].filter((dir) => clear(dir, 1));
      if (!options.length) return die(a, false);
      turn(a, rng.pick(options));
    }
    const ahead = hit(a, a.dir);
    if (ahead) {
      if (!ahead.side && rng.next() < k.joinChance) {
        // Join: dig on until touching, a loop; the contact is a junction.
        for (let n = 1; n < ahead.d; n++) move(a);
        const [dx, dy] = STEP[a.dir];
        markRect({ x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: a.width + Math.abs(dx), h: a.width + Math.abs(dy) }, 'junction');
        return die(a, true);
      }
      const options = PERP[a.dir].filter((dir) => clear(dir, 1));
      if (!options.length) return die(a, false);
      turn(a, rng.pick(options));
    }
    move(a);
    if (d.cells >= budget) return;
    if (d.branches < k.maxBranches && rng.next() < k.branchChance) {
      d.branches++;
      child({ x: a.x, y: a.y, width: a.width, agent: a.id }, rng.pick(PERP[a.dir]), Math.round(a.life * k.branchLife));
    }
    if (a.steps >= k.stopeAfter) {
      if (k.cavern && !d.cavern) stope(a, k.cavern, true);
      else if (rng.next() < k.stopeChance) stope(a, k.stope, false);
    }
  };

  for (const s of starts) {
    const a = spawn({ parent: -1, x: s.x, y: s.y, dir: s.dir, width: s.width, life: s.life, main: s.main, origin: null });
    carveRect(s.pre, a, OWN, s.key);
  }
  let restarts = 0;
  for (let guard = 0; guard < 20000 && d.cells < budget; guard++) {
    const alive = d.agents.filter((a) => a.alive);
    if (!alive.length) {
      if (d.cells >= k.floorShare.min * w * h || restarts >= k.restarts || !d.path.length) break;
      // Restart: a new agent off a random drift step, at right angles to it.
      restarts++;
      const from = rng.pick(d.path);
      child(from, rng.pick(PERP[from.dir]), roll(k.life, rng));
      continue;
    }
    for (const a of alive) {
      step(a);
      if (d.cells >= budget) break;
    }
  }
  for (const a of d.agents) if (a.alive) closeRun(a);
  connect(d, k);
  return d;
}

// The floor's 4-connected regions, largest first.
function regions(d: Dig): number[][] {
  const { w, h, floor } = d;
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (!floor[s] || seen[s]) continue;
    const cells = [s];
    seen[s] = 1;
    for (let n = 0; n < cells.length; n++) {
      const x = cells[n] % w;
      const y = (cells[n] - x) / w;
      for (const [dx, dy] of Object.values(STEP)) {
        const nx = x + dx;
        const ny = y + dy;
        const j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !floor[j] || seen[j]) continue;
        seen[j] = 1;
        cells.push(j);
      }
    }
    out.push(cells);
  }
  return out.sort((a, b) => b.length - a.length);
}

// Tunnelers from separate starts (a join's portal or landing) that never met: each loose region is dug through to
// the rest along the shortest L (a `drift`-wide crosscut, east-west then north-south); its ends are junctions.
// The rock rule is restored by the builder's clean-up (fillThinWalls) after.
function connect(d: Dig, k: MineKnobs): void {
  const { w } = d;
  const s = k.drift;
  const m = k.margin;
  const cx = (x: number) => Math.max(m.side, Math.min(d.w - m.side - s, x));
  const cy = (y: number) => Math.max(m.top, Math.min(d.h - m.bottom - s, y));
  const dig = (x: number, y: number, key: string) => {
    for (let yy = y; yy < y + s; yy++) {
      for (let xx = x; xx < x + s; xx++) {
        const i = yy * w + xx;
        if (!d.floor[i]) {
          d.floor[i] = 1;
          d.cells++;
          d.key[i] = key;
        }
      }
    }
  };
  for (let guard = 0; guard < 16; guard++) {
    const all = regions(d);
    if (all.length < 2) return;
    const [main, loose] = [all[0], all[all.length - 1]];
    let best: [number, number] = [loose[0], main[0]];
    let bestD = Infinity;
    for (const a of loose) {
      for (const b of main) {
        const dd = Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w));
        if (dd < bestD) [best, bestD] = [[a, b], dd];
      }
    }
    const [ax, ay] = [cx(best[0] % w), cy(Math.floor(best[0] / w))];
    const [bx, by] = [cx(best[1] % w), cy(Math.floor(best[1] / w))];
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) dig(x, ay, 'tunnel');
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) dig(bx, y, 'tunnel');
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
    ]) {
      for (let yy = y; yy < y + s; yy++) for (let xx = x; xx < x + s; xx++) if (rank(d.key[yy * w + xx]) < rank('junction')) d.key[yy * w + xx] = 'junction';
    }
  }
}

export { OPPOSITE, PERP, STEP, digMine };
export type { Dig, Dir, PathStep, Rect, Start };
