// The `mine` builder (phase 7 of the indoor v2 plan, .dev/indoor-v2): an agent-based tunneler for the mines (the
// quarry mine's adits, galleries, workings, flooded level and motherlode; the secret mineshaft; the rock caves'
// deep mine; the log cabin's cellar tunnel). Long straight drifts, right-angle branches, stopes off the drifts,
// in a rock mass drawn by the `mass` painter. v1 had no tunneler: its mines were lattice networks (now the mine's
// fallback, lib/rooms/network.ts), which read as street grids.
//
// lib/rooms/mine-dig.ts digs; here the canvas is rolled, the agents placed, and the dig finished:
//   1. Canvas (MINE, MINE_ROWS, the root's planParams), all rock.
//   2. Agents: one from the way back (a 5-wide portal under the north wall, or a 3x3 ladder landing), and one per
//      `joins` entry: from a portal on the north wall or a drift end on a side wall (a wall join) or from a
//      landing (a floor join), spread out. The first is the main haulage way (`main` wide on galleries/workings).
//   3. The dig (mine-dig.ts), to floorShare.max less what the landings will add.
//   4. Floor-link spots at the end of something: the floor joins' landings, then dead-end tips (a 3x3 `shaft`
//      landing dug past the tip) and stope centres, spread out.
//   5. Clean-up: v1's bevel on the inside of turns (rough-damaged / rocky-low-poly walls), then the rock rule
//      (fillThinWalls).
//   6. Flooded: the lowest `flood.share` of drift cells (by y) of every 3-wide drift fill with LIQUID (`channel`),
//      a 1-cell dry ledge left along the left-hand side; a step that would split the floor stays dry.
//   7. Zones, slots, rails.
//
// Zones: the entry (portal or landing; the root's YAML id, zones[0], role tunnel or shaft), `tunnel` (drifts and
// crosscuts), `junction` (branch points and joins), one `alcove` per dead-end tip, one `stope` per stope, one
// `shaft` per landing, `channel` (LIQUID, not walkable). Other YAML rooms of the map take the largest stopes.
// Accept (verify): floor + liquid within floorShare of the canvas, one floor region, enough slots; the cavern
// (motherlode) present. Otherwise reroll, then fall back to `network`.
// Seeds: only the builder's stream (`${root.id}:mine:${attempt}`, lib/rooms/plan.ts). The wall shape (for the
// bevel) is read from the skin's own streams without drawing from them for anything else (skin.ts massShapeOf).
import type { Random } from '../random.ts';
import type { BuildContext, Plan, PlanZone, Slot } from './plan.ts';
import type { MineKnobs } from '../config/rooms.ts';
import type { Dig, Dir, Start } from './mine-dig.ts';
import { BOX, MINE, MINE_ROWS } from '../config/rooms.ts';
import { FLOOR, LIQUID, ROCK } from './plan.ts';
import { classifyMass, fillThinWalls } from './paint-mass.ts';
import { placeFloorSlots } from './box.ts';
import { slotCandidates } from './network.ts';
import { assignYamlZones } from './bsp.ts';
import { boxOf } from './cave-shape.ts';
import { floodFloor } from './verify.ts';
import { massShapeOf } from './skin.ts';
import { OPPOSITE, STEP, digMine } from './mine-dig.ts';

type Point = { x: number; y: number };
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// The knobs for `ctx`'s root: MINE, under its MINE_ROWS row, under the root's own `planParams`.
function mineKnobsOf(ctx: BuildContext): MineKnobs {
  const root = ctx.map.root;
  const row = MINE_ROWS.find((r) => !r.id || r.id.test(root.id));
  return { ...MINE, ...(row?.knobs ?? {}), ...((root.planParams ?? {}) as Partial<MineKnobs>) };
}

// The point of `pool` farthest (Manhattan) from every point in `taken` (ties: the first).
function farthest<T extends Point>(pool: T[], taken: Point[]): T | null {
  let best: T | null = null;
  let bestD = -1;
  for (const p of pool) {
    const dd = Math.min(Infinity, ...taken.map((t) => Math.abs(t.x - p.x) + Math.abs(t.y - p.y)));
    if (dd > bestD) [best, bestD] = [p, dd];
  }
  return best;
}

// The agents' starts: the way back, then one per join. `landings` are the floor joins' landing centres.
function startsOf(ctx: BuildContext, k: MineKnobs, w: number, h: number, rng: Random): { starts: Start[]; entry: Point; landings: Point[]; portals: number[] } {
  const m = k.margin;
  const life = () => rng.int(k.life.min, k.life.max);
  const starts: Start[] = [];
  const taken: Point[] = [];
  const landings: Point[] = [];
  const portals: number[] = [];
  // Heading out of a landing: any way with turnRoom ahead (never straight at a near margin), south first.
  const outOf = (c: Point, s: number): Dir => {
    const room = (dir: Dir) => {
      const [dx, dy] = STEP[dir];
      const fx = dx > 0 ? w - m.side - (c.x + 1) : dx < 0 ? c.x - 1 - m.side : Infinity;
      const fy = dy > 0 ? h - m.bottom - (c.y + 1) : dy < 0 ? c.y - 1 - m.top : Infinity;
      return Math.min(fx, fy) - s;
    };
    const ok = (['s', 'e', 'w', 'n'] as Dir[]).filter((dir) => room(dir) >= k.turnRoom);
    return ok.length ? rng.pick(ok) : (['s', 'e', 'w', 'n'] as Dir[]).reduce((a, b) => (room(b) > room(a) ? b : a));
  };
  const landing = (c: Point, s: number, main: boolean, key: string): Start => ({ x: c.x - 1, y: c.y - 1, dir: outOf(c, s), width: s, life: life(), main, pre: { x: c.x - 1, y: c.y - 1, w: 3, h: 3 }, key });
  const portal = (cx: number, s: number, main: boolean, key: string): Start => {
    portals.push(cx);
    return { x: cx - Math.floor(s / 2), y: m.top, dir: 's', width: s, life: life(), main, pre: { x: cx - 2, y: m.top, w: 5, h: 3 }, key };
  };
  const mainWidth = k.main ?? k.drift;
  // Landing spots: inside the margins with room round a 3x3.
  const spots: Point[] = [];
  for (let y = m.top + 2; y <= h - m.bottom - 3; y += 2) for (let x = m.side + 2; x <= w - m.side - 3; x += 2) spots.push({ x, y });

  // The way back.
  let entry: Point;
  if (ctx.needs.entry === 'wall') {
    entry = { x: Math.floor(w / 2), y: m.top };
    starts.push(portal(entry.x, mainWidth, true, 'entry'));
  } else {
    const span = Math.max(1, Math.floor(w / 6));
    entry = { x: Math.floor(w / 2) + rng.int(-span, span), y: m.top + 2 + rng.int(0, 3) };
    starts.push(landing(entry, Math.min(3, mainWidth), true, 'entry'));
  }
  taken.push(entry);

  // One more agent per join, spread out: wall joins round the north wall and the sides, floor joins on landings.
  let walls = 0;
  ctx.map.joins.forEach((join, n) => {
    if (join.link.backAt === 'floor') {
      const c = farthest(spots, taken);
      if (!c) return;
      taken.push(c);
      landings.push(c);
      starts.push(landing(c, Math.min(3, k.drift), false, `h-j${n}`));
      return;
    }
    const side = (['n', 'w', 'e'] as const)[walls++ % 3];
    if (side === 'n') {
      const pool: Point[] = [];
      for (let x = m.side + 3; x <= w - m.side - 4; x++) pool.push({ x, y: m.top });
      const c = farthest(pool, taken)!;
      taken.push(c);
      starts.push(portal(c.x, k.drift, false, 'tunnel'));
      return;
    }
    const pool: Point[] = [];
    for (let y = m.top + 4; y <= h - m.bottom - k.drift - 2; y++) pool.push({ x: side === 'w' ? m.side : w - m.side - k.drift, y });
    const c = farthest(pool, taken);
    if (!c) return;
    taken.push(c);
    starts.push({ x: c.x, y: c.y, dir: side === 'w' ? 'e' : 'w', width: k.drift, life: life(), main: false, pre: { x: c.x, y: c.y, w: k.drift, h: k.drift }, key: 'tunnel' });
  });
  return { starts, entry, landings, portals };
}

// Where the floor links go, past the way back: the floor joins' landings, then dead-end tips (a 3x3 `shaft`
// landing dug just past each tip picked) and stope centres, each the farthest from those already picked.
function floorSpots(d: Dig, k: MineKnobs, want: number, entry: Point, landings: Point[]): Point[] {
  const { w, h } = d;
  const m = k.margin;
  const out: Point[] = landings.slice(0, want);
  const pool: (Point & { tip: boolean })[] = [];
  for (const t of d.tips) {
    const mid = Math.floor(t.width / 2);
    const [dx, dy] = STEP[t.dir];
    const c = { x: t.x + mid + dx, y: t.y + mid + dy, tip: true };
    if (c.x - 1 >= m.side && c.y - 1 >= m.top && c.x + 2 <= w - m.side && c.y + 2 <= h - m.bottom) pool.push(c);
  }
  for (const s of d.stopes) pool.push({ x: s.cx, y: s.cy, tip: false });
  let n = 0;
  while (out.length < want && pool.length) {
    const c = farthest(pool, [entry, ...out])!;
    pool.splice(pool.indexOf(c), 1);
    out.push(c);
    if (!c.tip) continue;
    const key = `h${n++}`;
    for (let y = c.y - 1; y <= c.y + 1; y++) {
      for (let x = c.x - 1; x <= c.x + 1; x++) {
        const i = y * w + x;
        if (!d.floor[i]) d.cells++;
        d.floor[i] = 1;
        d.key[i] = key;
      }
    }
  }
  return out;
}

// v1 networks `bevel`: each turn's inner corner filled in at 45 degrees, `bevel` cells along each side.
function bevel(d: Dig, k: MineKnobs): void {
  const m = k.margin;
  for (const t of d.turns) {
    const links = [OPPOSITE[t.from], t.to]; // the way it came in, the way it goes out (always a right angle)
    const hx = links.includes('e') ? 1 : -1;
    const vy = links.includes('s') ? 1 : -1;
    for (let p = 0; p < k.bevel; p++) {
      for (let q = 0; p + q < k.bevel; q++) {
        const x = hx > 0 ? t.x + t.width + p : t.x - 1 - p;
        const y = vy > 0 ? t.y + t.width + q : t.y - 1 - q;
        if (x < m.side || y < m.top || x >= d.w - m.side || y >= d.h - m.bottom || d.floor[y * d.w + x]) continue;
        d.floor[y * d.w + x] = 1;
        d.key[y * d.w + x] = 'tunnel';
        d.cells++;
      }
    }
  }
}

// One floor region: every FLOOR cell reached from the first.
function connected(cell: Uint8Array, w: number, h: number): boolean {
  const first = cell.indexOf(FLOOR);
  if (first < 0) return true;
  const seen = new Uint8Array(w * h);
  const queue = [first];
  seen[first] = 1;
  let reached = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of N4) {
      const nx = x + dx;
      const ny = y + dy;
      const j = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[j] || cell[j] !== FLOOR) continue;
      seen[j] = 1;
      reached++;
      queue.push(j);
    }
  }
  return reached === cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
}

// The flooded variant: along every 3-wide drift step in the lowest `share` of drift cells, the two cells right of
// the line of travel go under water (a drift cell's key `channel`), the left-hand one stays a dry ledge (left of
// travel on every step, so the ledge runs on round the turns). A step whose water would split the floor stays dry.
function flood(d: Dig, cell: Uint8Array, share: number): void {
  const { w, h } = d;
  const ys = d.key.flatMap((key, i) => (key === 'tunnel' && cell[i] === FLOOR ? [Math.floor(i / w)] : [])).sort((a, b) => b - a);
  if (!ys.length) return;
  const line = ys[Math.min(ys.length - 1, Math.floor(ys.length * share))];
  const steps = d.path.filter((s) => s.width === 3 && s.y + 1 >= line);
  const left = (s: (typeof steps)[number]) => (s.dir === 'e' ? { x: s.x, y: s.y, w: 3, h: 1 } : s.dir === 'w' ? { x: s.x, y: s.y + 2, w: 3, h: 1 } : s.dir === 's' ? { x: s.x + 2, y: s.y, w: 1, h: 3 } : { x: s.x, y: s.y, w: 1, h: 3 });
  const ledge = new Set<number>();
  for (const s of steps) {
    const r = left(s);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) ledge.add(y * w + x);
  }
  for (const s of steps) {
    const wet: number[] = [];
    for (let y = s.y; y < s.y + 3; y++) {
      for (let x = s.x; x < s.x + 3; x++) {
        const i = y * w + x;
        if (!ledge.has(i) && cell[i] === FLOOR && d.key[i] === 'tunnel') wet.push(i);
      }
    }
    if (!wet.length) continue;
    for (const i of wet) cell[i] = LIQUID;
    if (connected(cell, w, h)) for (const i of wet) d.key[i] = 'channel';
    else for (const i of wet) cell[i] = FLOOR;
  }
}

const roleOf = (key: string, floorEntry: boolean): string =>
  key === 'entry' ? (floorEntry ? 'shaft' : 'tunnel') : key[0] === 'a' ? 'alcove' : key[0] === 's' ? 'stope' : key[0] === 'h' ? 'shaft' : key;

function buildMine(ctx: BuildContext, rng: Random): Plan {
  const k = mineKnobsOf(ctx);
  const { map, needs } = ctx;
  const w = rng.int(k.width.min, k.width.max);
  const h = rng.int(k.height.min, k.height.max);
  const area = w * h;
  const floorEntry = needs.entry === 'floor';
  const { starts, entry, landings, portals } = startsOf(ctx, k, w, h, rng);
  const want = Math.max(landings.length, needs.floor - (floorEntry ? 1 : 0));
  const d = digMine(k, w, h, starts, rng, Math.floor(k.floorShare.max * area) - 9 * want - Math.ceil(0.01 * area));
  const spots = floorSpots(d, k, want, entry, landings);
  if (k.bevel > 0 && k.bevelShapes.includes(massShapeOf(map) ?? '')) bevel(d, k);
  fillThinWalls(d.floor, d.key, w, h);
  const cell = Uint8Array.from(d.floor, (f) => (f ? FLOOR : ROCK));
  if (k.flood) flood(d, cell, k.flood.share);

  // Zones in order of first appearance; the entry becomes the root (zones[0]) once the entry slot is known.
  const order: string[] = [];
  const index = new Map<string, number>();
  const zone = new Int16Array(area).fill(-1);
  d.key.forEach((key, i) => {
    if (!key || !d.floor[i]) return;
    if (!index.has(key)) {
      index.set(key, order.length);
      order.push(key);
    }
    zone[i] = index.get(key)!;
  });
  const cellsOf = order.map(() => [] as number[]);
  zone.forEach((z, i) => z >= 0 && cellsOf[z].push(i));
  const zones: PlanZone[] = order.map((key, n) => {
    const b = boxOf(cellsOf[n], w);
    const role = roleOf(key, floorEntry);
    return { id: role, role, rect: { x: b.x0, y: b.y0, width: b.x1 - b.x0 + 1, height: b.y1 - b.y0 + 1 } };
  });
  if (k.cavern) {
    const min = k.cavern.w.min * k.cavern.h.min;
    if (d.cavern && index.has(d.cavern)) zones[index.get(d.cavern)!].minCells = min;
    else zones.push({ id: 'stope', role: 'stope', rect: { x: 0, y: 0, width: 0, height: 0 }, minCells: min });
  }

  // Wall slots on the classified mask: the way back nearest the top centre, then the north join portals, then
  // spread out, 3+ cells apart.
  const cls = classifyMass(Uint8Array.from(cell, (c) => (c === ROCK ? 0 : 1)), w, h, k.rockDepth);
  const roles = Array.from(zone, (z) => (z >= 0 ? zones[z].role : null));
  const candidates = slotCandidates(cls, roles, w, h).filter((p) => cell[(p.y + 2) * w + p.x] === FLOOR);
  const taken: Point[] = [];
  const slots: Slot[] = [];
  const reserved = new Set<number>();
  const free = (p: Point) => taken.every((t) => Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) >= 3);
  for (let n = 0; n < needs.wall; n++) {
    const pool = candidates.filter(free);
    if (!pool.length) break;
    let pick: Point;
    const portal = pool.filter((p) => portals.slice(1).some((x) => Math.abs(p.x - x) <= 1) && p.y === k.margin.top - 2);
    if (n === 0 && needs.entry === 'wall') pick = pool.reduce((a, b) => (Math.hypot(b.x - w / 2, b.y) < Math.hypot(a.x - w / 2, a.y) ? b : a));
    else pick = farthest(portal.length ? portal : pool, taken)!;
    taken.push(pick);
    slots.push({ x: pick.x, y: pick.y, kind: 'wall', zone: Math.max(0, zone[(pick.y + 2) * w + pick.x]) });
    for (let y = pick.y; y <= pick.y + 3 && y < h; y++) reserved.add(y * w + pick.x);
  }

  const liquid = cell.reduce((n, c) => n + (c === LIQUID ? 1 : 0), 0);
  const plan: Plan = {
    w,
    h,
    cell,
    zone,
    zones,
    walls: 'mass',
    northDepth: 1,
    rockDepth: k.rockDepth,
    slots,
    doorways: [],
    rails: d.rails.filter((r, i, all) => cell[r.y * w + r.x] === FLOOR && all.findIndex((o) => o.x === r.x && o.y === r.y) === i),
    stats: {
      floorCells: cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0),
      attempts: 0,
      kind: 'mine',
      inferred: 'mine',
      built: 'mine',
      fallback: false,
      zones: zones.length,
      // floorShare counts floor + liquid; verify counts FLOOR cells, so the band drops the liquid.
      band: [Math.max(0, Math.ceil(k.floorShare.min * area) - liquid), Math.floor(k.floorShare.max * area) - liquid],
      warnings: [],
    },
  };

  // Floor slots: the way back on its landing, then the spots (each on floor with floor all round, clear of the
  // other slots, leaving the floor connected: v1's commit, flood-fill, undo); placeFloorSlots finds the rest.
  const solid = new Set<number>();
  const near = plan.slots.map((s) => ({ x: s.x, y: s.y + 2 }));
  const start = plan.slots.length ? { x: plan.slots[0].x, y: plan.slots[0].y + 2 } : null;
  const place = (c: Point): boolean => {
    const i = c.y * w + c.x;
    if (cell[i] !== FLOOR || reserved.has(i) || solid.has(i)) return false;
    if (!N4.every(([dx, dy]) => cell[(c.y + dy) * w + c.x + dx] === FLOOR && !solid.has((c.y + dy) * w + c.x + dx))) return false;
    if (near.some((t) => Math.max(Math.abs(t.x - c.x), Math.abs(t.y - c.y)) < BOX.floorSlotGap)) return false;
    solid.add(i);
    const from = start ?? N4.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }))[0];
    if (floodFloor(plan, solid, from).unreached) {
      solid.delete(i);
      return false;
    }
    near.push(c);
    plan.slots.push({ x: c.x, y: c.y, kind: 'floor', zone: Math.max(0, zone[i]) });
    return true;
  };
  const wanted = needs.floor;
  for (const c of floorEntry ? [entry, ...spots] : spots) {
    if (plan.slots.filter((s) => s.kind === 'floor').length >= wanted) break;
    place(c);
  }
  placeFloorSlots(plan, needs, reserved);
  if (floorEntry) {
    const first = plan.slots.findIndex((s) => s.kind === 'floor');
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }
  const roomZones = order.flatMap((key, n) => (key === 'entry' || key[0] === 's' ? [n] : []));
  assignYamlZones(plan, map.root.id, map.zones.filter((z) => z.id !== map.root.id).map((z) => z.id), roomZones);
  return plan;
}

export { buildMine, mineKnobsOf };
