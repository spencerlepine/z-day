// The `network` builder: v1's lattice network (.dev/seed-map-generator/lib/networks.mjs growGraph + carveNetwork,
// with the north-wall slot search of generateNetworkRoom), ported unchanged as a `mass` plan. Sewers, the sewers'
// main line, the pipe-city hub, the sludge galleries and the vent crawl: 1-3-wide straight tunnels on a 10-14-cell
// lattice, square chambers at junctions, dead-end alcoves, a liquid channel down a 3-wide tunnel. Man-made pipe
// grids look like a grid: that is v1 working as designed.
//
// Each map's v1 CONFIG.networks table is its root's YAML `planParams` (lib/config/rooms.ts NetworkKnobs, values
// unchanged from v1). A kind without its own builder yet (bsp, cave, mine) builds as a stand-in network on its
// NETWORK_STAND_IN knobs; `network` is the end of every fallback chain, so this builder always returns a plan.
//
// Zones: the root first (it owns no cells; its material skins the rock), then the map's other YAML rooms (each
// takes a chamber at one of the nodes farthest from the start), then v1 classify's roles as they appear: `tunnel`,
// `junction` (3+ links, chambers), `alcove` (dead ends, stubs), `channel` (LIQUID), and an arena's bands.
// Seeds: only the builder's stream (`${root.id}:network:${attempt}`, lib/rooms/plan.ts).
import type { Random } from '../random.ts';
import type { BuildContext, Plan, PlanZone, Slot } from './plan.ts';
import type { NetworkKnobs } from '../config/rooms.ts';
import type { Dir, Graph, GraphNode, Point } from './network-carve.ts';
import { NETWORK, NETWORK_BUILD, NETWORK_STAND_IN } from '../config/rooms.ts';
import { FLOOR, LIQUID, ROCK } from './plan.ts';
import { CLS_END, CLS_FLOOR, CLS_START, classifyMass } from './paint-mass.ts';
import { placeFloorSlots } from './box.ts';
import { DIRS, DIR_KEYS, OPPOSITE, carveNetwork, rollRange, shuffle } from './network-carve.ts';

// The piece a node takes among `kinds` (v1 order end, straight, corner, tee, cross, those its free neighbours
// allow): v1's effective rule, the last of them (NetworkKnobs.weighted), else a weighted roll.
function pickPiece(cfg: NetworkKnobs, kinds: string[], rng: Random): string | null {
  const weights = cfg.pieces as Record<string, number>;
  if (!kinds.length) return null;
  if (!cfg.weighted) return kinds[kinds.length - 1];
  const total = kinds.reduce((s, k) => s + (weights[k] ?? 0), 0);
  let left = rng.next() * total;
  for (const k of kinds) if ((left -= weights[k] ?? 0) < 0) return k;
  return kinds[kinds.length - 1];
}

// v1 growGraph: grows the network's graph on a `grid.cols` x `grid.rows` lattice from a random column of row 0;
// each open node takes a piece (`end`, `straight`, `corner`, `tee`, `cross`) among those its free neighbours allow,
// until `nodes` are placed (a branch is forced off a placed node when every open one has ended). Then `loops` is
// the chance each unlinked pair of neighbouring nodes is linked anyway, so the network has cycles.
function growGraph(cfg: NetworkKnobs, rng: Random): Graph {
  const { cols, rows } = cfg.grid;
  const key = (i: number, j: number) => j * cols + i;
  const target = Math.min(cols * rows, rollRange(cfg.nodes, rng));
  const nodes = new Map<number, GraphNode>();
  const add = (i: number, j: number, entry: Dir | null): GraphNode => {
    const n = { i, j, entry, links: new Set<Dir>() };
    nodes.set(key(i, j), n);
    return n;
  };
  let start: GraphNode | null = null;
  const free = (n: GraphNode): Dir[] =>
    DIR_KEYS.filter((d) => {
      const i = n.i + DIRS[d][0];
      const j = n.j + DIRS[d][1];
      return i >= 0 && j >= 0 && i < cols && j < rows && !nodes.has(key(i, j)) && (n !== start || !cfg.startLinks || cfg.startLinks.includes(d));
    });
  const link = (n: GraphNode, d: Dir): GraphNode => {
    const m = add(n.i + DIRS[d][0], n.j + DIRS[d][1], OPPOSITE[d]);
    n.links.add(d);
    m.links.add(OPPOSITE[d]);
    return m;
  };
  start = add(Math.floor(rng.next() * cols), 0, null);
  const open: GraphNode[] = [start];
  while (nodes.size < target) {
    if (!open.length) {
      const branchable = [...nodes.values()].filter((n) => free(n).length);
      if (!branchable.length) break;
      const n = branchable[Math.floor(rng.next() * branchable.length)];
      const ds = free(n);
      open.push(link(n, ds[Math.floor(rng.next() * ds.length)]));
      continue;
    }
    const n = open.splice(Math.floor(rng.next() * open.length), 1)[0];
    const ds = free(n);
    const ahead = n.entry ? OPPOSITE[n.entry] : null;
    const turns = ds.filter((d) => d !== ahead);
    const options: Record<string, Dir[][]> = {
      end: n === start ? [] : [[]],
      straight: ahead && ds.includes(ahead) ? [[ahead]] : n.entry ? [] : ds.map((d) => [d]),
      corner: n.entry ? turns.map((d) => [d]) : [],
      tee: ds.length >= 2 ? [shuffle(ds.slice(), rng).slice(0, 2)] : [],
      cross: ds.length >= 3 ? [ds.slice(0, 3)] : [],
    };
    const kinds = Object.keys(options).filter((k) => options[k].length && ((cfg.pieces as Record<string, number>)[k] ?? 0) > 0);
    const kind = pickPiece(cfg, kinds, rng);
    if (!kind) continue;
    const exits = options[kind][Math.floor(rng.next() * options[kind].length)];
    for (const d of exits) if (nodes.size < target) open.push(link(n, d));
  }
  for (const n of nodes.values()) {
    for (const d of ['e', 's'] as Dir[]) {
      const m = nodes.get(key(n.i + DIRS[d][0], n.j + DIRS[d][1]));
      const shut = !!cfg.startLinks && ((n === start && !cfg.startLinks.includes(d)) || (m === start && !cfg.startLinks.includes(OPPOSITE[d])));
      if (m && n.i + DIRS[d][0] < cols && !n.links.has(d) && rng.next() < (cfg.loops ?? 0) && !shut) {
        n.links.add(d);
        m.links.add(OPPOSITE[d]);
      }
    }
  }
  return { nodes, start };
}

// v1 slotCandidates: the cells a north-wall slot can be cut at: a face START cell over an END cell over floor
// (not the channel), with the same two-cell face either side so the slot's jambs close on a straight wall.
function slotCandidates(cls: Uint8Array, zone: (string | null)[], width: number, height: number): (Point & { zone: string | null })[] {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < width && y < height ? cls[y * width + x] : -1);
  const out: (Point & { zone: string | null })[] = [];
  for (let y = 1; y < height - 2; y++) {
    for (let x = 1; x < width - 1; x++) {
      if ([x - 1, x, x + 1].some((xx) => at(xx, y) !== CLS_START || at(xx, y + 1) !== CLS_END)) continue;
      const z = zone[(y + 2) * width + x];
      if (at(x, y + 2) !== CLS_FLOOR || z === 'channel') continue;
      out.push({ x, y, zone: z });
    }
  }
  return out;
}

// The knobs `ctx` builds with: the kind's stand-in row (a kind without its own builder yet), else the network
// defaults, under the root's own `planParams` (a network root's v1 table).
function knobsOf(ctx: BuildContext): NetworkKnobs {
  const root = ctx.map.root;
  if (ctx.kind === 'network') return { ...NETWORK, ...((root.planParams ?? {}) as Partial<NetworkKnobs>) };
  const row = NETWORK_STAND_IN.find((r) => r.kind === ctx.kind && (!r.id || r.id.test(root.id)));
  return { ...NETWORK, ...(row?.knobs ?? {}) };
}

function buildNetwork(ctx: BuildContext, rng: Random): Plan {
  const cfg = knobsOf(ctx);
  const { map, needs } = ctx;
  const named = map.zones.filter((z) => z.id !== map.root.id).map((z) => z.id);
  // The way back and the other wall links each need a north-wall slot: carve again until there are enough.
  let net = carveNetwork(cfg, rng, growGraph(cfg, rng), needs.floor, named);
  let cls = classifyMass(net.floor, net.width, net.height, cfg.rockDepth);
  let candidates = slotCandidates(cls, net.zone, net.width, net.height);
  for (let carve = 1; candidates.length < needs.wall && carve < NETWORK_BUILD.carves; carve++) {
    net = carveNetwork(cfg, rng, growGraph(cfg, rng), needs.floor, named);
    cls = classifyMass(net.floor, net.width, net.height, cfg.rockDepth);
    candidates = slotCandidates(cls, net.zone, net.width, net.height);
  }
  const { width: w, height: h } = net;

  // Zones: the root, the YAML rooms, then each generated role as it first appears.
  const ids = [map.root.id, ...named];
  for (const z of net.zone) if (z && !ids.includes(z)) ids.push(z);
  const index = new Map(ids.map((id, k) => [id, k]));
  const cell = new Uint8Array(w * h);
  const zone = new Int16Array(w * h).fill(-1);
  const box = ids.map(() => ({ x0: w, y0: h, x1: -1, y1: -1 }));
  for (let i = 0; i < w * h; i++) {
    const z = net.zone[i];
    cell[i] = !net.floor[i] ? ROCK : z === 'channel' ? LIQUID : FLOOR;
    if (!net.floor[i] || !z) continue;
    const k = index.get(z)!;
    zone[i] = k;
    const x = i % w;
    const y = (i - x) / w;
    const b = box[k];
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
    const r = box[0];
    r.x0 = Math.min(r.x0, x);
    r.y0 = Math.min(r.y0, y);
    r.x1 = Math.max(r.x1, x);
    r.y1 = Math.max(r.y1, y);
  }
  const zones: PlanZone[] = ids.map((id, k) => ({
    id,
    role: k === 0 ? 'root' : k <= named.length ? 'zone' : id,
    rect: box[k].x1 < 0 ? { x: 0, y: 0, width: 0, height: 0 } : { x: box[k].x0, y: box[k].y0, width: box[k].x1 - box[k].x0 + 1, height: box[k].y1 - box[k].y0 + 1 },
  }));

  // Wall slots: the way back nearest the start node, the rest spread out (each the farthest from every slot cut
  // so far), at least 3 cells (Chebyshev) apart.
  const taken: Point[] = [];
  const freeSlot = (c: Point) => taken.every((t) => Math.max(Math.abs(t.x - c.x), Math.abs(t.y - c.y)) >= 3);
  const slots: Slot[] = [];
  const reserved = new Set<number>();
  const cut = (c: Point & { zone: string | null }) => {
    taken.push(c);
    slots.push({ x: c.x, y: c.y, kind: 'wall', zone: Math.max(0, zone[(c.y + 2) * w + c.x]) });
    for (let y = c.y; y <= c.y + 3 && y < h; y++) reserved.add(y * w + c.x);
  };
  for (let k = 0; k < needs.wall; k++) {
    const pool = candidates.filter(freeSlot);
    if (!pool.length) break;
    const d = (c: Point) => (k === 0 && needs.entry === 'wall' ? -(Math.abs(c.x - net.start.x) + Math.abs(c.y - net.start.y)) : Math.min(...taken.map((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y)), Infinity));
    cut(pool.reduce((a, b) => (d(b) > d(a) ? b : a)));
  }

  const floorCells = cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
  const plan: Plan = {
    w,
    h,
    cell,
    zone,
    zones,
    walls: 'mass',
    northDepth: 1,
    rockDepth: cfg.rockDepth,
    slots,
    doorways: [],
    stats: {
      floorCells,
      attempts: 0,
      kind: 'network',
      inferred: 'network',
      built: 'network',
      fallback: false,
      zones: zones.length,
      // v1 had no band: at least every node's square, at most the map.
      band: [net.nodes * net.corridorWidth * net.corridorWidth, w * h],
      warnings: [],
    },
  };
  placeFloorSlots(plan, needs, reserved);
  // The way back first (plan.slots[0]).
  if (needs.entry === 'floor') {
    const first = plan.slots.findIndex((s) => s.kind === 'floor');
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }
  return plan;
}

export { buildNetwork, growGraph, knobsOf, slotCandidates };
