// Step 6b — transitions: invisible `area_exit` zones on both ends of every overworld link. Each end is a
// perfect rectangle, `T.width` tiles wide, laid along the line from the middle of this area to the middle of
// its neighbour (the graph's own line), from `T.start` of the way out to this area's border; pixelated to tiles, then written as
// rects (the game's trigger is a rect). Where two bands cross at the middle, the earlier keeps the overlap.
// One rect per link end carries the `arrival` the partner map lands players on. Positions are map-local; ids
// are given by lib/area.ts.
import { TRANSITIONS as T } from './config/transitions.ts';
import type { TransitionSize } from './config/transitions.ts';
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

const inRect = (r: Rect, p: Point): boolean => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;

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

// All transitions, by area id.
function buildTransitions(areas: Node[], links: Link[], roads: Roads, depth: Depth, grid: Grid): Record<string, Transition[]> {
  const byId = new Map(areas.map((a) => [a.id, a]));
  const out: Record<string, Transition[]> = Object.fromEntries(areas.map((a) => [a.id, []]));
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

  interface Laid {
    area: Node;
    t: Transition;
  }
  const laid: Laid[] = [];

  // One area: each neighbour's band, the tiles within half the width of the ray from this area's middle toward
  // its own, from `T.start` of the way out to the border on.
  const layArea = (area: Node, ends: { other: string; size: TransitionSize; toward: Point }[]): void => {
    const [cx, cy] = [area.x + area.width / 2, area.y + area.height / 2];
    const taken = new Uint8Array(area.width * area.height);
    for (const e of ends) {
      const len = Math.hypot(e.toward.x - cx, e.toward.y - cy) || 1;
      const [ux, uy] = [(e.toward.x - cx) / len, (e.toward.y - cy) / len];
      // How far the ray runs from the middle to the border.
      const reach = Math.min(area.width / 2 / Math.max(Math.abs(ux), 1e-6), area.height / 2 / Math.max(Math.abs(uy), 1e-6));
      const tiles = new Set<number>();
      for (let y = 0; y < area.height; y++) {
        for (let x = 0; x < area.width; x++) {
          const [px, py] = [area.x + x + 0.5 - cx, area.y + y + 0.5 - cy];
          if (px * ux + py * uy >= T.start * reach && Math.abs(px * uy - py * ux) <= T.width / 2 && !taken[y * area.width + x]) tiles.add(y * area.width + x);
        }
      }
      // Only where the spawn's region reaches (a strip on a cut-off ledge or pocket is no way out): tiles in or
      // beside the main region; a strip wholly cut off goes to the main tiles nearest its far end.
      const main = mainFor(area);
      const near = (i: number) => {
        const [x, y] = [i % area.width, Math.floor(i / area.width)];
        return main[i] === 1 || (x > 0 && main[i - 1] === 1) || (x < area.width - 1 && main[i + 1] === 1) || (y > 0 && main[i - area.width] === 1) || (y < area.height - 1 && main[i + area.width] === 1);
      };
      for (const i of [...tiles]) if (!near(i)) tiles.delete(i);
      if (!tiles.size) {
        const key = (i: number) => {
          const [px, py] = [area.x + (i % area.width) + 0.5 - cx, area.y + Math.floor(i / area.width) + 0.5 - cy];
          return Math.abs(px * uy - py * ux) + Math.max(0, reach - (px * ux + py * uy));
        };
        let seed = -1;
        for (let i = 0; i < main.length; i++) if (main[i] && !taken[i] && (seed < 0 || key(i) < key(seed))) seed = i;
        for (let i = 0; seed >= 0 && i < main.length; i++) {
          if (main[i] && !taken[i] && Math.hypot((i % area.width) - (seed % area.width), Math.floor(i / area.width) - Math.floor(seed / area.width)) <= T.width / 2) tiles.add(i);
        }
      }
      for (const i of tiles) taken[i] = 1;
      for (const r of toRects(area, tiles)) {
        const t: Transition = { ...r, x: r.x - area.x, y: r.y - area.y, destination: e.other, size: e.size };
        out[area.id]!.push(t);
        laid.push({ area, t });
      }
    }
  };

  const endsOf = new Map<string, { other: string; size: TransitionSize; toward: Point }[]>(areas.map((a) => [a.id, []]));
  for (const { from, to } of links) {
    const [A, B] = [byId.get(from), byId.get(to)];
    if (!A || !B) continue;
    const route = roads.routes.find((r) => r.kind === 'area' && ((r.from === from && r.to === to) || (r.from === to && r.to === from)));
    const size = route ? T.tierSize[route.tier]! : 'large';
    const mid = (a: Node): Point => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
    endsOf.get(from)!.push({ other: to, size, toward: mid(B) });
    endsOf.get(to)!.push({ other: from, size, toward: mid(A) });
  }
  for (const area of areas) if (endsOf.get(area.id)!.length) layArea(area, endsOf.get(area.id)!);

  // Arrivals last, once every strip is down: per (area, destination), from the middle of its largest rect the
  // nearest standable tile `landing` clear of every strip — or a player arriving would bounce straight back out.
  const best = new Map<string, Laid>();
  for (const l of laid) {
    const key = `${l.area.id}:${l.t.destination}`;
    const size = (t: Transition) => t.width * t.height;
    if (!best.has(key) || size(l.t) > size(best.get(key)!.t)) best.set(key, l);
  }
  for (const { area, t } of best.values()) {
    const [sx, sy] = [area.x + t.x + (t.width - 1) / 2, area.y + t.y + (t.height - 1) / 2];
    const [mx, my] = [area.x + (area.width - 1) / 2, area.y + (area.height - 1) / 2];
    const main = mainFor(area);
    const zones = out[area.id]!.map((z) => ({ x: area.x + z.x - T.landing, y: area.y + z.y - T.landing, width: z.width + 2 * T.landing, height: z.height + 2 * T.landing }));
    const free = (q: Point, margin: boolean) => inRect(area, q) && land(q) && !(margin && zones.some((z) => inRect(z, q))) && !pads.some((f) => inRect(f, q)) && main[(q.y - area.y) * area.width + q.x - area.x] === 1;
    let p: Point | null = null;
    for (const margin of [true, false]) {
      for (let r = 0; !p && r < Math.max(area.width, area.height); r++) {
        for (let dy = -r; dy <= r && !p; dy++) {
          for (let dx = -r; dx <= r && !p; dx++) {
            const q = { x: Math.round(sx) + dx, y: Math.round(sy) + dy };
            if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(q, margin)) p = q;
          }
        }
      }
    }
    p ??= { x: Math.round(mx), y: Math.round(my) };
    t.arrival = { x: p.x - area.x, y: p.y - area.y };
    const [fx, fy] = [p.x - sx, p.y - sy];
    t.arrivalFacing = Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? 'right' : 'left') : fy >= 0 ? 'down' : 'up';
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.destination < b.destination ? -1 : a.destination > b.destination ? 1 : a.y - b.y || a.x - b.x));
  return out;
}

export { buildTransitions };
