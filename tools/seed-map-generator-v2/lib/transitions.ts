// Step 6b — transitions: invisible `area_exit` zones on both ends of every overworld link. An area is fog
// of war: a Voronoi field whose seeds get denser toward the border, each cell a zone with the fog's odds
// there, so the middle stays clear and the rim is mostly zone, faceted and flush on the border (the mock-ups
// in scripts/mock-transitions.ts). The area is cut into 8 direction slices round its middle, and each linked
// neighbour owns the slice facing it — the line from this area's middle to the neighbour's, as the graph
// draws it (plus sometimes a free slice or two more); a slice nobody owns has no zone. A drawn path that
// leaves through its own neighbour's slice is sometimes cut out of the zone, leaving it walkable up to a
// small door at the border. Each chunk is only the zone tiles that connect to the border, written as rects
// (the game's trigger is a rect). A neighbour whose slice came out empty (water, foundations) gets a
// straight band on the side facing it, so every end has a zone. One rect per link end carries the `arrival`
// the partner map lands players on. Positions are map-local; ids are given by lib/area.ts.
import { ROADS } from './config/roads.ts';
import { FEATURES } from './config/features.ts';
import { TRANSITIONS as T } from './config/transitions.ts';
import type { TransitionSize } from './config/transitions.ts';
import { hashAt } from './random.ts';
import type { Depth, Grid, Link, Node, Point, Rect, Roads } from './types.ts';
import { getLayer } from './world.ts';
import { LIQUIDS } from './config/biomes/index.ts';
import { groundMaterialOf } from './tiles.ts';

export type Facing = 'up' | 'down' | 'left' | 'right';

export interface Transition extends Rect {
  destination: string;
  arrival?: Point; // on the rect holding it only: where a player arriving from `destination` stands
  arrivalFacing?: Facing;
  size: TransitionSize;
}

type Side = 'n' | 'e' | 's' | 'w';
const SIDES: Side[] = ['n', 'e', 's', 'w'];

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// 0 in the middle of an area, 1 at its border (square and round distance blended, so corners fog up sooner), and the fog's odds.
const radius = (w: number, h: number, x: number, y: number): number => {
  const [dx, dy] = [Math.abs(x - w / 2) / (w / 2), Math.abs(y - h / 2) / (h / 2)];
  return Math.min(1, Math.max(dx, dy) * 0.65 + Math.hypot(dx, dy) * 0.35);
};
const fog = (r: number): number => smooth(0.3, 1, r) ** 1.35;

const inRect = (r: Rect, p: Point): boolean => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const TAU = Math.PI * 2;
const sideLen = (area: Rect, side: Side): number => (side === 'n' || side === 's' ? area.width : area.height);
const depthOf = (area: Rect, side: Side): number => (side === 'n' || side === 's' ? area.height : area.width);

// The world tile `u` along `side`'s border (0 at its north/west end), `d` tiles in from the border.
function tileAt(area: Rect, side: Side, u: number, d: number): Point {
  if (side === 'n') return { x: area.x + u, y: area.y + d };
  if (side === 's') return { x: area.x + u, y: area.y + area.height - 1 - d };
  if (side === 'w') return { x: area.x + d, y: area.y + u };
  return { x: area.x + area.width - 1 - d, y: area.y + u };
}

// Tiles from the middle of `a` toward the middle of `b`, until a few past a's edge.
function lineOut(a: Rect, b: Rect): Point[] {
  const [ax, ay] = [a.x + (a.width >> 1), a.y + (a.height >> 1)];
  const [dx, dy] = [b.x + (b.width >> 1) - ax, b.y + (b.height >> 1) - ay];
  const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const out: Point[] = [];
  let past = 0;
  for (let i = 0; i <= n && past < 4; i++) {
    const p = { x: Math.round(ax + (dx * i) / n), y: Math.round(ay + (dy * i) / n) };
    out.push(p);
    if (!inRect(a, p)) past++;
  }
  return out;
}

// Tiles (area-local indexes) as rects: each row's runs, a run merged down into the rows below while they
// run over the same columns.
function toRects(area: Rect, tiles: Set<number>): Rect[] {
  const { width } = area;
  const rows = new Map<number, [number, number][]>();
  for (const t of [...tiles].sort((a, b) => a - b)) {
    const [x, y] = [t % width, Math.floor(t / width)];
    const runs = rows.get(y) ?? rows.set(y, []).get(y)!;
    const last = runs.at(-1);
    if (last && last[1] === x - 1) last[1] = x;
    else runs.push([x, x]);
  }
  const open: Rect[] = [];
  const done: Rect[] = [];
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    const runs = rows.get(y)!;
    for (const r of open.splice(0)) {
      const i = runs.findIndex(([a, b]) => a === r.x && b === r.x + r.width - 1);
      if (i >= 0 && r.y + r.height === y) {
        r.height++;
        open.push(r);
        runs.splice(i, 1);
      } else done.push(r);
    }
    for (const [a, b] of runs) open.push({ x: a, y, width: b - a + 1, height: 1 });
  }
  return [...done, ...open].map((r) => ({ ...r, x: r.x + area.x, y: r.y + area.y }));
}

// Keeps the zone tiles that connect to the border (and drops pieces under `min` tiles).
function anchor(w: number, h: number, mask: Uint8Array, min: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  const seen = new Uint8Array(mask.length);
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const piece = [s];
    seen[s] = 1;
    let touches = false;
    for (let i = 0; i < piece.length; i++) {
      const t = piece[i]!;
      const [x, y] = [t % w, Math.floor(t / w)];
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      for (const n of [x > 0 ? t - 1 : -1, x < w - 1 ? t + 1 : -1, y > 0 ? t - w : -1, y < h - 1 ? t + w : -1]) {
        if (n >= 0 && mask[n] && !seen[n]) {
          seen[n] = 1;
          piece.push(n);
        }
      }
    }
    if (touches && piece.length >= min) for (const t of piece) out[t] = 1;
  }
  return out;
}

// All transitions, by area id.
function buildTransitions(areas: Node[], links: Link[], roads: Roads, depth: Depth, grid: Grid): Record<string, Transition[]> {
  const byId = new Map(areas.map((a) => [a.id, a]));
  const out: Record<string, Transition[]> = Object.fromEntries(areas.map((a) => [a.id, []]));
  const occ = new Map(areas.map((a) => [a.id, new Uint8Array(a.width * a.height)]));
  const world = (t: number): Point => ({ x: roads.x + (t % roads.width), y: roads.y + Math.floor(t / roads.width) });
  const pads = areas.flatMap((a) => a.foundations ?? []).map((f) => ({ x: f.x - T.pad, y: f.y - T.pad, width: f.width + 2 * T.pad, height: f.height + 2 * T.pad }));
  const at = (p: Point) => (p.x - depth.x) + (p.y - depth.y) * depth.width;
  const objects = getLayer(grid, 'objects')!.data;
  const atGrid = (p: Point) => (p.x - grid.x) + (p.y - grid.y) * grid.width;
  const ground = (p: Point) => p.x >= depth.x && p.y >= depth.y && p.x < depth.x + depth.width && p.y < depth.y + depth.height && depth.floor[at(p)] === 0;
  const wet = ['ground-base', 'ground-underlay', 'ground-overlay'].map((n) => getLayer(grid, n)!.data);
  const water = (p: Point) => wet.some((l) => l[atGrid(p)] && LIQUIDS.includes(groundMaterialOf(l[atGrid(p)]!) ?? ''));
  const land = (p: Point) => ground(p) && !objects[atGrid(p)] && !water(p); // where a player may stand

  // The area's main region (area-local, 1 per tile): the largest 4-connected piece of standable ground —
  // where the spawn goes (lib/area.ts). A zone a player there cannot walk to is no way out.
  const mainOf = (area: Node): Uint8Array => {
    const { width: W, height: H } = area;
    const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && land({ x: area.x + x, y: area.y + y });
    const comp = new Int32Array(W * H).fill(-1);
    let best = -1;
    let bestSize = 0;
    for (let s0 = 0, id = 0; s0 < W * H; s0++) {
      if (comp[s0]! >= 0 || !ok(s0 % W, Math.floor(s0 / W))) continue;
      const q = [s0];
      comp[s0] = id;
      for (let k = 0; k < q.length; k++) {
        const t = q[k]!;
        const [x, y] = [t % W, Math.floor(t / W)];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const n = ny * W + nx;
          if (ok(nx, ny) && comp[n]! < 0) {
            comp[n] = id;
            q.push(n);
          }
        }
      }
      if (q.length > bestSize) [best, bestSize] = [id, q.length];
      id++;
    }
    return Uint8Array.from(comp, (c) => (c === best ? 1 : 0));
  };
  const mains = new Map<string, Uint8Array>();
  const mainFor = (area: Node) => mains.get(area.id) ?? mains.set(area.id, mainOf(area)).get(area.id)!;
  const taken = (area: Node, p: Point) => occ.get(area.id)![(p.y - area.y) * area.width + (p.x - area.x)] === 1;
  // A zone may cover a tree (nobody stands there; the trigger is harmless), never water, a void or a foundation.
  const open = (area: Node, p: Point, lax: boolean) => inRect(area, p) && ground(p) && !taken(area, p) && (lax || !pads.some((f) => inRect(f, p)));
  const mark = (area: Node, r: Rect) => {
    for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) occ.get(area.id)![(y - area.y) * area.width + (x - area.x)] = 1;
  };

  // The last resort: a straight band `thick` deep along `side` near `uc`, in its open runs.
  const band = (area: Node, side: Side, uc: number, len: number, thick: number, lax: boolean): Rect[] => {
    const n = sideLen(area, side);
    const want = Math.min(len, n);
    const u0 = clamp(Math.round(uc - want / 2), 0, n - want);
    for (let d0 = 0; d0 < Math.min(depthOf(area, side) - thick, Math.ceil(depthOf(area, side) / 4)); d0++) {
      const ok = (u: number) => [...Array(thick).keys()].every((d) => open(area, tileAt(area, side, u, d0 + d), lax));
      const rects: Rect[] = [];
      for (let a = 0; a < n; a++) {
        if (!ok(a)) continue;
        let b = a;
        while (b + 1 < n && ok(b + 1)) b++;
        const [s, e] = [Math.max(a, u0), Math.min(b, u0 + want - 1)];
        if (e - s + 1 >= T.minRun) {
          const [p, q] = [tileAt(area, side, s, d0), tileAt(area, side, e, d0 + thick - 1)];
          rects.push({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(q.x - p.x) + 1, height: Math.abs(q.y - p.y) + 1 });
        }
        a = b;
      }
      if (rects.length) {
        for (const r of rects) mark(area, r);
        return rects;
      }
    }
    return [];
  };

  // Which side the path leaves the area by, where along it, and the tile it last stands on inside the area.
  const crossing = (area: Node, path: Point[]): { side: Side; uc: number; p: Point } => {
    let last = -1;
    while (last + 1 < path.length && inRect(area, path[last + 1]!)) last++;
    const p = path[Math.max(0, last)] ?? { x: area.x + (area.width >> 1), y: area.y + (area.height >> 1) };
    const nxt = path[last + 1] ?? p;
    const [dx, dy] = [nxt.x - p.x, nxt.y - p.y];
    let side: Side;
    if (Math.abs(dx) > Math.abs(dy)) side = dx > 0 ? 'e' : 'w';
    else if (Math.abs(dy) > Math.abs(dx)) side = dy > 0 ? 's' : 'n';
    else {
      const d = [p.y - area.y, area.x + area.width - 1 - p.x, area.y + area.height - 1 - p.y, p.x - area.x];
      side = SIDES[d.indexOf(Math.min(...d))]!;
    }
    return { side, uc: side === 'n' || side === 's' ? p.x - area.x : p.y - area.y, p };
  };

  interface Laid {
    area: Node;
    t: Transition;
  }
  interface End {
    other: string;
    path: Point[];
    size: TransitionSize;
    tier: number; // the route's tier; 0 = undrawn or none
    toward: Point; // the middle of the neighbour: the slice a link takes is the one facing it
  }
  const laid: Laid[] = [];

  // The 8 slices round an area's middle, in its own stretched coordinates (so they split a wide area as
  // evenly as a square one): slice 0 faces east, then clockwise (y points down) — SE, S, SW, W, NW, N, NE.
  const SLICES = 8;
  const sliceOf = (area: Node, x: number, y: number): number => {
    const a = Math.atan2((y - area.height / 2) / (area.height / 2), (x - area.width / 2) / (area.width / 2));
    return Math.floor((((a + TAU / SLICES / 2) % TAU) + TAU) % TAU / (TAU / SLICES)) % SLICES;
  };

  // One area: hand each neighbour the slice its route leaves by, lay the fog's Voronoi zone in the owned
  // slices, cut the drawn paths out of it, and write each neighbour's chunk as rects.
  const layArea = (area: Node, ends: End[]): void => {
    const { width: W, height: H } = area;
    const salt = `transition:${area.id}`;
    const owner: number[] = Array(SLICES).fill(-1);
    // Primary slices first, nearest free slice if two routes want the same one; then the extras.
    const nearestFree = (want: number, j: number): number => {
      const flip = hashAt(salt, 90 + j, want) < 0.5 ? 1 : -1;
      for (let k = 0; k < SLICES; k++) {
        for (const sgn of [flip, -flip]) {
          const s = (want + sgn * k + SLICES * 2) % SLICES;
          if (owner[s] === -1) return s;
        }
      }
      return -1;
    };
    // Where the line from this area's middle toward a neighbour's middle meets the border (area-local): the
    // slice holding it is the one that link takes — the graph's own direction, not where a wandering road leaves.
    const aim = (e: End): Point => {
      const [dx, dy] = [e.toward.x - (area.x + W / 2), e.toward.y - (area.y + H / 2)];
      const k = Math.min(W / 2 / Math.max(Math.abs(dx), 1e-6), H / 2 / Math.max(Math.abs(dy), 1e-6));
      return { x: clamp(W / 2 + dx * k, 0.5, W - 0.5), y: clamp(H / 2 + dy * k, 0.5, H - 0.5) };
    };
    const wanted = ends.map((e) => {
      const p = aim(e);
      return sliceOf(area, p.x, p.y);
    });
    const primary = ends.map((_, j) => {
      const s = nearestFree(wanted[j]!, j);
      if (s >= 0) owner[s] = j;
      return s;
    });
    // Extra slices sit beside the first (the nearest still free), never across the map from it.
    ends.forEach((_, j) =>
      T.extra.forEach((chance, x) => {
        if (hashAt(salt, 100 + j, x) >= chance) return;
        const s = nearestFree(wanted[j]!, j);
        if (s >= 0) owner[s] = j;
      }),
    );
    const ownerAt = (x: number, y: number): number => owner[sliceOf(area, x, y)] ?? -1;

    // Voronoi seeds, denser toward the border; a seed is a zone with the fog's odds there, in an owned slice only.
    const seeds: { x: number; y: number; zone: boolean }[] = [];
    const zoneOdds = (x: number, y: number, r: number, roll: number): boolean => {
      const j = ownerAt(x, y);
      return j >= 0 && roll < Math.min(1, fog(r) * T.density * T.boost[ends[j]!.size]);
    };
    const want = Math.round((W * H) / T.cell);
    for (let t = 0; t < 4000 && seeds.length < want; t++) {
      const [x, y] = [hashAt(`${salt}:vx`, t, 0) * W, hashAt(`${salt}:vy`, t, 0) * H];
      const r = radius(W, H, x, y);
      if (hashAt(`${salt}:va`, t, 0) < 0.08 + 0.92 * r ** 2.2) seeds.push({ x, y, zone: zoneOdds(x, y, r, hashAt(`${salt}:vz`, t, 0)) });
    }
    // Seeds along the border itself, so the zone reaches it all the way round.
    const rim = (x: number, y: number, k: number) => seeds.push({ x, y, zone: zoneOdds(x, y, 1, hashAt(`${salt}:vr`, k, 0)) });
    for (let u = 2, k = 0; u < Math.max(W, H); u += T.rim, k += 4) {
      if (u < W) {
        rim(u, 0.5, k);
        rim(u, H - 0.5, k + 1);
      }
      if (u < H) {
        rim(0.5, u, k + 2);
        rim(W - 0.5, u, k + 3);
      }
    }
    let mask: Uint8Array = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let best = Infinity;
        let zone = false;
        for (const sd of seeds) {
          const d = (x + 0.5 - sd.x) ** 2 + (y + 0.5 - sd.y) ** 2;
          if (d < best) [best, zone] = [d, sd.zone];
        }
        if (zone && open(area, { x: area.x + x, y: area.y + y }, false)) mask[y * W + x] = 1;
      }
    }

    // A drawn path is sometimes cut out of the zone, except its last `capDepth` tiles at the border: the door.
    const edge = (x: number, y: number) => Math.min(x, y, W - 1 - x, H - 1 - y);
    ends.forEach((e, j) => {
      const out = crossing(area, e.path).p;
      if (!FEATURES.roads || e.tier < 1 || ownerAt(out.x - area.x + 0.5, out.y - area.y + 0.5) !== j || hashAt(salt, 200 + j, 0) >= T.pathGap) return;
      const rho = Math.ceil(ROADS.tiers[e.tier]!.width / 2) + T.gapMargin;
      for (const p of e.path) {
        if (!inRect(area, p)) continue;
        for (let dy = -rho; dy <= rho; dy++) {
          for (let dx = -rho; dx <= rho; dx++) {
            const [x, y] = [p.x - area.x + dx, p.y - area.y + dy];
            if (x >= 0 && y >= 0 && x < W && y < H && Math.hypot(dx, dy) <= rho && edge(x, y) >= T.capDepth) mask[y * W + x] = 0;
          }
        }
      }
    });
    mask = anchor(W, H, mask, 20);

    // Each neighbour's chunk: its slices' zone tiles.
    const sets = ends.map(() => new Set<number>());
    const facing = ends.map(() => 0); // zone tiles in the slice that faces the neighbour
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const sl = sliceOf(area, (i % W) + 0.5, Math.floor(i / W) + 0.5);
      const j = owner[sl]!;
      if (j < 0) continue;
      sets[j]!.add(i);
      if (sl === primary[j]) facing[j]!++;
    }
    // A chunk a player in the main region cannot walk into is no exit: it falls back below.
    const main = mainFor(area);
    const reaches = (tiles: Iterable<number>) => {
      for (const t of tiles) {
        const [x, y] = [t % W, Math.floor(t / W)];
        if ([t, x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t - W, t + W].some((n) => n >= 0 && n < W * H && main[n])) return true;
      }
      return false;
    };
    const rectTiles = (rs: Rect[]) => rs.flatMap((r) => Array.from({ length: r.width * r.height }, (_, k) => (r.y - area.y + Math.floor(k / r.width)) * W + r.x - area.x + (k % r.width)));
    const chunks = sets.map((set) => (set.size >= T.minTiles && reaches(set) ? toRects(area, set) : []));
    for (const rects of chunks) for (const r of rects) mark(area, r);

    const final: Rect[][] = ends.map(() => []);
    ends.forEach((e, j) => {
      let rects = chunks[j]!;
      if (!rects.length || facing[j]! < T.minTiles) {
        // The slice facing it came out empty (water, foundations, a path cut): a straight band on the side facing it, or any.
        const a = aim(e);
        const gaps = [a.y, W - a.x, H - a.y, a.x];
        const side = SIDES[gaps.indexOf(Math.min(...gaps))]!;
        const uc = side === 'n' || side === 's' ? a.x : a.y;
        const spec = T.sizes[e.size];
        const len = spec.len[0] + Math.floor(hashAt(salt, 300 + j, 0) * (spec.len[1] - spec.len[0] + 1));
        const order = [side, ...SIDES.filter((s) => s !== side)];
        const have = rects.length;
        for (const lax of [false, true]) {
          for (const s of order) {
            if (rects.length !== have) continue;
            const more = band(area, s, s === side ? uc : sideLen(area, s) / 2, len, spec.thick, lax);
            if (reaches(rectTiles(more))) rects = [...rects, ...more];
          }
        }
        // Still nothing a player can walk to (cliffs or water wall the border off): a pocket in the main region,
        // at its tile nearest the border point facing the neighbour.
        if (!rects.length || !reaches(rectTiles(rects))) {
          let best = -1;
          let bestD = Infinity;
          for (let i = 0; i < main.length; i++) {
            if (!main[i] || taken(area, { x: area.x + (i % W), y: area.y + Math.floor(i / W) })) continue;
            const d = ((i % W) + 0.5 - a.x) ** 2 + (Math.floor(i / W) + 0.5 - a.y) ** 2;
            if (d < bestD) [best, bestD] = [i, d];
          }
          if (best >= 0) {
            const [bx, by] = [best % W, Math.floor(best / W)];
            const pocket = { x: area.x + clamp(bx - 2, 1, W - 5), y: area.y + clamp(by - 2, 1, H - 5), width: 4, height: 4 };
            mark(area, pocket);
            rects = [...rects, pocket];
          }
        }
      }
      final[j] = rects;
    });

    // Walking into a zone carries the player off, so one neighbour's zone can wall another's off from the
    // spawn. The core is what is left to walk on — the main region less every zone — and its largest piece is
    // where the player is; a neighbour whose zone does not touch it gets a pocket inside it, nearest its border.
    const coreOf = (): Uint8Array => {
      const ok = (i: number) => main[i] === 1 && !taken(area, { x: area.x + (i % W), y: area.y + Math.floor(i / W) });
      const comp = new Int32Array(W * H).fill(-1);
      let [best, bestSize] = [-1, 0];
      for (let s0 = 0, id = 0; s0 < W * H; s0++) {
        if (comp[s0]! >= 0 || !ok(s0)) continue;
        const q = [s0];
        comp[s0] = id;
        for (let k = 0; k < q.length; k++) {
          const t = q[k]!;
          const x = t % W;
          for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t - W, t + W]) {
            if (n >= 0 && n < W * H && comp[n]! < 0 && ok(n)) {
              comp[n] = id;
              q.push(n);
            }
          }
        }
        if (q.length > bestSize) [best, bestSize] = [id, q.length];
        id++;
      }
      return Uint8Array.from(comp, (c) => (c === best ? 1 : 0));
    };
    ends.forEach((e, j) => {
      const core = coreOf();
      const near = (tiles: number[]) => tiles.some((t) => {
        const x = t % W;
        return [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t - W, t + W].some((n) => n >= 0 && n < W * H && core[n]);
      });
      if (near(rectTiles(final[j]!))) return;
      const a = aim(e);
      let [best, bestD] = [-1, Infinity];
      for (let i = 0; i < core.length; i++) {
        if (!core[i]) continue;
        const d = ((i % W) + 0.5 - a.x) ** 2 + (Math.floor(i / W) + 0.5 - a.y) ** 2;
        if (d < bestD) [best, bestD] = [i, d];
      }
      if (best < 0) return;
      const pocket = { x: area.x + clamp((best % W) - 1, 1, W - 4), y: area.y + clamp(Math.floor(best / W) - 1, 1, H - 4), width: 3, height: 3 };
      mark(area, pocket);
      final[j] = [...final[j]!, pocket];
    });

    ends.forEach((e, j) => {
      for (const r of final[j]!) {
        const t: Transition = { x: r.x - area.x, y: r.y - area.y, width: r.width, height: r.height, destination: e.other, size: e.size };
        out[area.id]!.push(t);
        laid.push({ area, t });
      }
    });
  };

  const endsOf = new Map<string, End[]>(areas.map((a) => [a.id, []]));
  for (const { from, to } of links) {
    const [A, B] = [byId.get(from), byId.get(to)];
    if (!A || !B) continue;
    const route = roads.routes.find((r) => r.kind === 'area' && ((r.from === from && r.to === to) || (r.from === to && r.to === from)));
    const klass = route ? T.tierSize[route.tier]! : 'large';
    const fromA = route ? (route.from === from ? route.path : [...route.path].reverse()).map(world) : lineOut(A, B);
    const fromB = route ? [...fromA].reverse() : lineOut(B, A);
    // Small ends may be rolled up to medium; medium and large stay as they are.
    const sized = (id: string, other: string): TransitionSize => (klass === 'small' && hashAt(`transition:${id}:${other}:up`, 0, 0) < T.up ? 'medium' : klass);
    const mid = (a: Node): Point => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
    endsOf.get(from)!.push({ other: to, path: fromA, size: sized(from, to), tier: route?.tier ?? 0, toward: mid(B) });
    endsOf.get(to)!.push({ other: from, path: fromB, size: sized(to, from), tier: route?.tier ?? 0, toward: mid(A) });
  }
  for (const area of areas) if (endsOf.get(area.id)!.length) layArea(area, endsOf.get(area.id)!);

  // Arrivals last, once every zone is down: per (area, destination), from the middle of its largest rect
  // toward the area's middle until a standable tile `landing` past every zone — or a player arriving would
  // bounce straight back out.
  const best = new Map<string, Laid>();
  for (const l of laid) {
    const key = `${l.area.id}:${l.t.destination}`;
    const size = (t: Transition) => t.width * t.height;
    if (!best.has(key) || size(l.t) > size(best.get(key)!.t)) best.set(key, l);
  }
  for (const { area, t } of best.values()) {
    const [sx, sy] = [area.x + t.x + (t.width - 1) / 2, area.y + t.y + (t.height - 1) / 2];
    const [mx, my] = [area.x + (area.width - 1) / 2, area.y + (area.height - 1) / 2];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(mx - sx), Math.abs(my - sy))));
    const main = mainFor(area);
    const free = (q: Point) => inRect(area, q) && land(q) && !taken(area, q) && !pads.some((f) => inRect(f, q)) && main[(q.y - area.y) * area.width + q.x - area.x] === 1 && Math.min(q.x - area.x, q.y - area.y, area.x + area.width - 1 - q.x, area.y + area.height - 1 - q.y) >= 2;
    let p: Point | null = null;
    let clear = 0;
    for (let i = 1; i <= steps && !p; i++) {
      const q = { x: Math.round(sx + ((mx - sx) * i) / steps), y: Math.round(sy + ((my - sy) * i) / steps) };
      clear = free(q) ? clear + 1 : 0;
      if (clear > T.landing) p = q;
    }
    // Nothing clear on the way in (a crowded area): the nearest free tile to the rect, in rings.
    for (let r = 1; !p && r < Math.max(area.width, area.height); r++) {
      for (let dy = -r; dy <= r && !p; dy++) {
        for (let dx = -r; dx <= r && !p; dx++) {
          const q = { x: Math.round(sx) + dx, y: Math.round(sy) + dy };
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(q)) p = q;
        }
      }
    }
    p ??= { x: Math.round(mx), y: Math.round(my) };
    t.arrival = { x: p.x - area.x, y: p.y - area.y };
    const [fx, fy] = [mx - sx, my - sy];
    t.arrivalFacing = Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? 'right' : 'left') : fy >= 0 ? 'down' : 'up';
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.destination < b.destination ? -1 : a.destination > b.destination ? 1 : a.y - b.y || a.x - b.x));
  return out;
}

export { buildTransitions };
