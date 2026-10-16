// Layer 5 — walls and fences: enclosures built from the lots, with a navigability guarantee (MAP-V2 area
// design, "Walls"). Two kinds here (the chain-link pen is the secret pocket's, lib/areas/story.ts):
//   compound  an outdoor-walls-<material> ring (on `structures`, collides, its north run walk-behind) round
//             one lot, or round several adjacent ones merged into a city block when urbanity > 0.5; its north
//             run sits above every member's roof band, so the whole building stands inside
//   yard      a decor fence (picket, iron, farm, stone wall) from the building's sides down round its front
//             yard: the building is the wall along the top, the fence meets it
// Per cluster, a share u × 0.5 + 0.1 of the lots is enclosed; a compound's weight is 0.5 + 2 × uLocal, so
// walled blocks gather in the core and the fringe gets fences. Each enclosure gets a 2–3 tile gate on the run
// facing its door (else the nearest lane or core), never on a compound's north run; a big one (≥ 60 interior
// tiles or a perimeter ≥ 28) gets a second on another run, a small one with chance 0.35. Then every door
// front must be reached from the wilderness: an enclosure that shuts one off gets another gate, and is
// removed if that is not enough. Walls autotile by the v1 rules (lib/areas/wall-autotile.ts) and are skinned
// per cell from the YAML (`damage`, `overgrown`, more weathered toward the fringe).
import { hashAt, seeded } from '../random.ts';
import { objectsMatching, sheetObjects } from './buildings.ts';
import type { SheetObject } from './buildings.ts';
import { addSheet, put } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { fits } from './legal.ts';
import type { Legal } from './legal.ts';
import type { Envelope } from './envelope.ts';
import type { LayoutProfile } from './layout.ts';
import type { StructureRecord } from './place-buildings.ts';
import { bottom, right } from './lots.ts';
import { autotileWalls } from './wall-autotile.ts';
import { flood, walkableOf } from './reach-area.ts';
import type { AreaEntry } from '../config/area-content.ts';
import type { Rect } from '../types.ts';

export interface Enclosure {
  kind: 'compound' | 'yard';
  material: string; // wall material, or fence family
  rect: Rect;
  members: StructureRecord[];
  ring: number[]; // the rect's boundary cells that are wall (before gates)
  cells: Set<number>; // wall cells after gates
  gates: number[][]; // each gate's cells
}

const FENCE_SHEET = 'fences';
// A decor fence family's piece names, by the cardinal neighbours a cell joins (first that exists wins).
// Both sheet namings name a corner for its two ARMS, not where it sits on the ring (v1 WALL_PIECE_BY_JOIN /
// FencePiece): the ring's top-left corner joins south and east, so it is `corner-se` / `corner-east-south`.
const PIECES: Record<string, string[]> = {
  h: ['horizontal'],
  v: ['vertical'],
  se: ['corner-se', 'corner-east-south'],
  sw: ['corner-sw', 'corner-west-south'],
  ne: ['corner-ne', 'corner-east-north'],
  nw: ['corner-nw', 'corner-west-north'],
  e: ['end-west', 'horizontal'],
  w: ['end-east', 'horizontal'],
  s: ['end-north', 'vertical'],
  n: ['end-south', 'vertical'],
};
const WALL_BLOCK = /^walls(?:_(weathered|damaged_\d|overgrown_\d))?$/;

const fenceObject = (family: string, key: string): SheetObject | null => {
  for (const suffix of PIECES[key]) {
    const hit = objectsMatching(FENCE_SHEET, `${family}-${suffix}`)[0];
    if (hit) return hit;
  }
  return null;
};

// Per block name ('walls', 'walls_damaged_2', …) the 16 piece gids of an outdoor-walls sheet.
function wallBlocks(sheet: string): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const o of sheetObjects(sheet).values()) {
    if (!WALL_BLOCK.test(o.name)) continue;
    const gids = new Array<number>(16).fill(0);
    for (const cell of o.cells) gids[cell.dy * 4 + cell.dx] = cell.gid;
    out.set(o.name, gids);
  }
  return out;
}

function pickWeighted<T extends string>(weights: [T, number][], roll: number): T | null {
  const total = weights.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return null;
  let r = roll * total;
  for (const [k, w] of weights) if ((r -= w) < 0) return k;
  return weights.at(-1)![0];
}

function boundary(r: Rect, W: number): number[] {
  const out: number[] = [];
  for (let y = r.y; y < bottom(r); y++) {
    for (let x = r.x; x < right(r); x++) if (y === r.y || y === bottom(r) - 1 || x === r.x || x === right(r) - 1) out.push(y * W + x);
  }
  return out;
}

function buildWalls(c: Canvas, L: Legal, env: Envelope, profile: LayoutProfile, records: StructureRecord[], entry: AreaEntry, seeds: number[]) {
  const { width: W } = c.area;
  const id = c.area.id;
  const rng = seeded(`${id}:walls`);
  const u = profile.urbanity;
  const materials = Object.entries(entry.walls?.materials ?? {});
  const families = Object.entries(entry.fences ?? {}).filter(([f]) => fenceObject(f, 'h'));
  const stats = { enclosures: 0, wallCells: 0, fenceCells: 0, gates: 0, opened: 0, removed: 0 };
  if (!records.length || (!materials.length && !families.length)) return { enclosures: [] as Enclosure[], stats };

  const wallAt = new Uint8Array(c.area.width * c.area.height); // claimed by an enclosure's ring (and its 1-tile halo)
  const enclosures: Enclosure[] = [];
  const uAt = (r: StructureRecord) => env.uLocal(r.footprint.y * W + r.footprint.x);
  const owned = new Set<StructureRecord>();

  // A ring is legal when every cell is buildable, not solid / drawn / a door apron / a lane / taken by
  // another enclosure; `skip` cells (the building along a yard's top) are left out of it.
  const ringOf = (rect: Rect, members: StructureRecord[], skip: (i: number) => boolean): number[] | null => {
    const mine = new Set(members.flatMap((m) => cellsOf(m.footprint, W)));
    const ring: number[] = [];
    for (const i of boundary(rect, W)) {
      if (skip(i)) continue;
      if (!L.buildable[i] || c.lane[i] || c.front[i] || wallAt[i] || (c.solid[i] && !mine.has(i)) || c.visual[i]) return null;
      ring.push(i);
    }
    return ring;
  };

  const tryCompound = (members: StructureRecord[]): Enclosure | null => {
    const lots = members.map((m) => m.lot!);
    const fp = members.map((m) => m.footprint);
    const x0 = Math.min(...lots.map((l) => l.x), ...fp.map((f) => f.x - 2));
    const y0 = Math.min(...lots.map((l) => l.y), ...members.map((m) => m.sprite.y - 2));
    const x1 = Math.max(...lots.map(right), ...fp.map((f) => right(f) + 2));
    const y1 = Math.max(...lots.map(bottom), ...members.map((m) => (m.door ? bottom(m.door.front) : bottom(m.footprint)) + 1));
    const rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    if (!fits(L, rect)) return null;
    // Nothing of another building inside, no lane through it.
    const inside = new Set(cellsOf(rect, W));
    for (const r of records) {
      if (members.includes(r)) continue;
      if (cellsOf(r.sprite, W).some((i) => inside.has(i)) || (r.door && cellsOf(r.door.front, W).some((i) => inside.has(i)))) return null;
    }
    for (const i of inside) if (c.lane[i] || wallAt[i]) return null;
    const ring = ringOf(rect, members, () => false);
    if (!ring) return null;
    const weights = materials.map(([m, w]): [string, number] => [m, w * (pairs(members[0].variant.building, m) ? 3 : 1)]);
    return { kind: 'compound', material: pickWeighted(weights, rng.next())!, rect, members, ring, cells: new Set(ring), gates: [] };
  };

  const tryYard = (r: StructureRecord, family: string): Enclosure | null => {
    const lot = r.lot!;
    const fp = r.footprint;
    const yb = Math.max(bottom(lot), (r.door ? bottom(r.door.front) : bottom(fp)) + 2);
    const rect = { x: Math.min(lot.x, fp.x - 1), y: bottom(fp) - 1, width: 0, height: 0 };
    rect.width = Math.max(right(lot), right(fp) + 1) - rect.x;
    rect.height = yb - rect.y;
    const inFp = new Set(cellsOf(fp, W));
    const ring = ringOf(rect, [r], (i) => inFp.has(i));
    if (!ring || !fits(L, { x: rect.x, y: rect.y + 1, width: rect.width, height: rect.height - 1 })) return null;
    for (let y = rect.y + 1; y < bottom(rect); y++) for (let x = rect.x; x < right(rect); x++) if (c.lane[y * W + x] || (c.solid[y * W + x] && !inFp.has(y * W + x))) return null;
    return { kind: 'yard', material: family, rect, members: [r], ring, cells: new Set(ring), gates: [] };
  };

  // Gates: one on the run facing the door (else the nearest core), never the north run; a big enclosure
  // (≥ 60 interior tiles or a perimeter ≥ 28) a second on another side, a small one with chance 0.35.
  const target = (x: number, y: number) => {
    const a = env.attractors.reduce((best, p) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(best.x - x, best.y - y) ? p : best), env.attractors[0] ?? { x, y });
    return Math.hypot(a.x - x, a.y - y);
  };
  const gate = (e: Enclosure): boolean => {
    const { rect } = e;
    const width = e.kind === 'compound' && u >= 0.7 ? 3 : 2;
    const runs = runsOf(e, W).filter((run) => run.side !== 'n');
    const door = e.members.find((m) => m.door)?.door;
    const score = (run: Run) => (door && run.side === 's' && run.cells.some((i) => i % W === door.x) ? -1e6 : 0) + (run.side === 's' ? -2 : 0) + target(run.mx + run.nx * 3, run.my + run.ny * 3);
    runs.sort((a, b) => score(a) - score(b));
    const first = runs.find((run) => cutGate(e, run, door && run.side === 's' ? door.x : null, width, W));
    if (!first) return false;
    const interior = (rect.width - 2) * (rect.height - 2);
    const big = interior >= 60 || 2 * (rect.width + rect.height) >= 28;
    const second = runs.find((r) => r !== first && r.side !== first.side);
    if (second && (big || rng.next() < 0.35)) cutGate(e, second, null, width, W);
    return true;
  };

  const claim = (e: Enclosure) => {
    if (!gate(e)) return;
    for (const i of e.ring) {
      const [x, y] = [i % W, Math.floor(i / W)];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < c.area.height) wallAt[(y + dy) * W + x + dx] = 1;
    }
    e.members.forEach((m) => owned.add(m));
    enclosures.push(e);
  };

  // 1. Choose, per cluster.
  const clusters = [...new Set(records.map((r) => r.cluster))].sort((a, b) => a - b);
  for (const k of clusters) {
    const recs = records.filter((r) => r.cluster === k && r.lot);
    const order = recs.map((r) => ({ r, roll: rng.next() })).sort((a, b) => a.roll - b.roll).map((o) => o.r);
    const share = u * 0.5 + 0.1;
    let count = Math.round(share * order.length);
    if (!count && order.length && rng.next() < 0.5) count = 1;
    const chosen = order.slice(0, count).map((r) => {
      const kind = pickWeighted<'compound' | 'yard'>([['compound', materials.length ? 0.5 + 2 * uAt(r) : 0], ['yard', families.length ? 1 : 0]], rng.next());
      return { r, kind };
    });
    // Adjacent compound lots merge into a block when the area is urban.
    const walled = chosen.filter((x) => x.kind === 'compound').map((x) => x.r);
    const groups: StructureRecord[][] = [];
    for (const r of walled) {
      const g = u > 0.5 ? groups.find((grp) => grp.length < 4 && grp.some((o) => touches(o.lot!, r.lot!, 1))) : undefined;
      if (g) g.push(r);
      else groups.push([r]);
    }
    for (const g of groups) {
      const e = tryCompound(g);
      if (e) claim(e);
      else if (g.length > 1) {
        for (const r of g) {
          const one = tryCompound([r]);
          if (one) claim(one);
        }
      }
    }
    for (const { r, kind } of chosen) {
      if (kind !== 'yard' || owned.has(r)) continue;
      const family = pickWeighted(families, rng.next())!;
      const e = tryYard(r, family);
      if (e) claim(e);
    }
  }

  // 3. Navigability: every door front reached from the wilderness, else open the enclosure up or drop it.
  const apply = () => {
    for (const e of enclosures) for (const i of e.ring) c.solid[i] = e.cells.has(i) ? 1 : c.solid[i];
  };
  const unset = (e: Enclosure) => {
    for (const i of e.ring) c.solid[i] = 0;
  };
  apply();
  for (let pass = 0; pass < 3; pass++) {
    const reached = flood(c, walkableOf(c, true), seeds);
    const stuck = records.filter((r) => r.door && !cellsOf(r.door.front, W).some((i) => reached[i]));
    if (!stuck.length) break;
    for (const r of stuck) {
      const e = enclosures.find((q) => contains(q.rect, r.door!.front));
      if (!e) continue;
      const runs = runsOf(e, W).filter((run) => run.side !== 'n' && run.cells.some((i) => reached[i + run.nx + run.ny * W]));
      unset(e);
      if (runs.length && pass < 2) {
        cutGate(e, runs[0], null, 2, W);
        stats.opened++;
      } else {
        enclosures.splice(enclosures.indexOf(e), 1);
        stats.removed++;
      }
      apply();
    }
  }

  // 4. Autotile, skin and stamp.
  const blocks = new Map(materials.map(([m]) => [m, wallBlocks(`outdoor-walls-${m}`)]));
  const overgrown = entry.walls?.overgrown ?? 0;
  const damage = entry.walls?.damage ?? '';
  for (const e of enclosures) {
    for (const i of e.cells) c.solid[i] = 1;
    stats.enclosures++;
    stats.gates += e.gates.length;
    if (e.kind === 'compound') {
      const sheet = `outdoor-walls-${e.material}`;
      const table = blocks.get(e.material)!;
      const inner = { x: e.rect.x + 1, y: e.rect.y + 1, width: e.rect.width - 2, height: e.rect.height - 2 };
      const pieces = autotileWalls(e.cells, (x, y) => contains(inner, { x, y, width: 1, height: 1 }), W);
      for (const [i, piece] of pieces) {
        const [x, y] = [i % W, Math.floor(i / W)];
        const fringe = u > 0 ? 1 - env.uLocal(i) / u : 0;
        const r1 = hashAt(`${id}:walls:skin`, x, y);
        const r2 = hashAt(`${id}:walls:kind`, x, y);
        let block = 'walls';
        if (r1 < Math.min(0.9, overgrown + 0.4 * fringe)) block = `walls_overgrown_${1 + Math.floor(r2 * 2)}`;
        else if (damage === 'heavy' && r1 < 0.3 + overgrown) block = `walls_damaged_${1 + Math.floor(r2 * 6)}`;
        else if (damage === 'partial' && r1 < 0.12 + overgrown) block = `walls_damaged_${1 + Math.floor(r2 * 3)}`;
        else if (r1 > 0.85) block = 'walls_weathered';
        const gid = (table.get(block) ?? table.get('walls')!)[piece];
        if (!gid) continue;
        c.structures[i] = gid;
        stats.wallCells++;
      }
      addSheet(c, sheet);
    } else {
      for (const i of e.cells) {
        const [x, y] = [i % W, Math.floor(i / W)];
        const has = (dx: number, dy: number) => e.cells.has((y + dy) * W + x + dx) && x + dx >= 0 && x + dx < W;
        const [n, s, ea, w] = [has(0, -1), has(0, 1), has(1, 0), has(-1, 0)];
        const key = ea && w ? 'h' : n && s ? 'v' : s && ea ? 'se' : s && w ? 'sw' : n && ea ? 'ne' : n && w ? 'nw' : ea ? 'e' : w ? 'w' : s ? 's' : n ? 'n' : 'h';
        const o = fenceObject(e.material, key) ?? fenceObject(e.material, ea || w ? 'h' : 'v');
        if (!o) continue;
        put(c, o, x, y);
        c.solid[i] = 1;
        stats.fenceCells++;
      }
    }
  }
  return { enclosures, stats };
}

interface Run {
  side: 'n' | 's' | 'e' | 'w';
  cells: number[]; // ring cells of the side, corners excluded, in order
  nx: number; // outward normal
  ny: number;
  mx: number; // midpoint
  my: number;
}

// The four sides of an enclosure's rect as runs of its ring (corners left out: a gate never takes one).
function runsOf(e: Enclosure, W: number): Run[] {
  const { rect } = e;
  const ring = new Set(e.ring);
  const side = (s: Run['side'], cells: number[], nx: number, ny: number): Run => {
    const kept = cells.filter((i) => ring.has(i) && e.cells.has(i));
    const mid = kept[kept.length >> 1] ?? cells[cells.length >> 1];
    return { side: s, cells: kept, nx, ny, mx: mid % W, my: Math.floor(mid / W) };
  };
  const row = (y: number) => Array.from({ length: rect.width - 2 }, (_, k) => y * W + rect.x + 1 + k);
  const col = (x: number) => Array.from({ length: rect.height - 2 }, (_, k) => (rect.y + 1 + k) * W + x);
  return [
    side('n', row(rect.y), 0, -1),
    side('s', row(bottom(rect) - 1), 0, 1),
    side('w', col(rect.x), -1, 0),
    side('e', col(right(rect) - 1), 1, 0),
  ].filter((r) => r.cells.length >= 3);
}

// Cuts a `width`-tile gate in the run, centred on column `at` when given (a door's), else on the run's middle,
// keeping at least one wall cell at each end; false if the run is too short.
function cutGate(e: Enclosure, run: Run, at: number | null, width: number, W: number): boolean {
  const n = run.cells.length;
  if (n < width + 2) return false;
  let k = at === null ? (n - width) >> 1 : run.cells.findIndex((i) => (run.side === 'n' || run.side === 's' ? i % W : Math.floor(i / W)) === at) - (width >> 1);
  k = Math.max(1, Math.min(n - width - 1, k));
  const gate = run.cells.slice(k, k + width);
  gate.forEach((i) => e.cells.delete(i));
  // A wall cell left with no wall neighbour has no piece: drop it into the gate.
  const row = (i: number) => Math.floor(i / W);
  const joined = (i: number) => (e.cells.has(i - 1) && row(i - 1) === row(i)) || (e.cells.has(i + 1) && row(i + 1) === row(i)) || e.cells.has(i - W) || e.cells.has(i + W);
  for (const i of [...e.cells]) if (!joined(i)) e.cells.delete(i);
  e.gates.push(gate);
  return true;
}

const cellsOf = (r: Rect, W: number): number[] => {
  const out: number[] = [];
  for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) out.push(y * W + x);
  return out;
};
const contains = (outer: Rect, inner: Rect) => inner.x >= outer.x && inner.y >= outer.y && right(inner) <= right(outer) && bottom(inner) <= bottom(outer);
const touches = (a: Rect, b: Rect, d: number) => a.x <= right(b) + d && b.x <= right(a) + d && a.y <= bottom(b) + d && b.y <= bottom(a) + d;
// v1 pairCompoundWalls: the material a building family reads best with.
const pairs = (building: string, material: string) =>
  (material === 'hedge' && /^(homes|cabins|churches|mausoleums|botanical)/.test(building)) ||
  (material === 'concrete' && /^(bunkers|blast-bunkers|barracks|guardshacks|motorpools|lab|police|quonsets)/.test(building)) ||
  (material === 'brick' && /^(city-|shops|diners|firestations|warehouses|train-station)/.test(building)) ||
  (material === 'stone' && /^(mausoleums|haunted|churches|ranger)/.test(building)) ||
  (material === 'sandstone' && /^(shanties|gas|kiosks)/.test(building));

export { buildWalls, cellsOf, contains };
