// The `bsp` builder (phase 5 of the indoor v2 plan, .dev/indoor-v2): binary space partitioning for crypts, the
// church and its undergrounds, bunkers, labs, the power-plant galleries and every boss lair or arena. v1 had no
// BSP (every underground map was the lattice network); this gives the "chambers joined by corridors" dungeon look:
// rooms of varied size, each off a passage, all in a solid rock mass, drawn by the `mass` painter.
//
// lib/rooms/bsp-carve.ts partitions and carves; here the plan is finished: v1's fillThinWalls (the 3-row rock
// rule), the crop to the floor's bounds plus `margin` (3 rows above: cap, face start, face end), the zone roles,
// the slots, and the YAML zones.
//
// Roles: `chamber`, `gallery`, `arena` (each room its own zone, so later passes read its rect), `tunnel` (the
// corridors: the YAML props' word for them), `junction` (corridor turns and crossings), `alcove` (gallery niches,
// and small dead-end chambers), `vault` (dead-end chambers of BSP.vaultCells+). A mask arena keeps one zone per
// legend entry (the church's nave, crossing, arms, apse), all role `arena`.
//
// YAML zones: the root takes the room the entry slot opens into (zones[0]); the map's other YAML rooms take the
// largest remaining rooms, largest first. Each keeps its generated role.
//
// Slots: the way back (a wall link) takes the north-wall slot nearest the top centre; the other wall slots go to
// the dead ends first (where the child rooms' doors belong), then spread out, 3+ cells apart (v1's slotCandidates
// on the classified mask). Floor slots: box's placeFloorSlots. Seeds: only the builder's stream
// (`${root.id}:bsp:${attempt}`, lib/rooms/plan.ts).
import type { Random } from '../random.ts';
import type { BuildContext, Plan, PlanZone, Slot } from './plan.ts';
import type { BspKnobs } from '../config/rooms.ts';
import type { Canvas } from './bsp-carve.ts';
import { BSP, BSP_ROWS } from '../config/rooms.ts';
import { FLOOR, ROCK } from './plan.ts';
import { classifyMass, fillThinWalls } from './paint-mass.ts';
import { placeFloorSlots } from './box.ts';
import { slotCandidates } from './network.ts';
import { CORRIDOR, JUNCTION, NICHE, carveBsp } from './bsp-carve.ts';

type Point = { x: number; y: number };

// The knobs for `ctx`'s root: BSP, under its BSP_ROWS row, under the root's own `planParams`.
function bspKnobsOf(ctx: BuildContext): BspKnobs {
  const root = ctx.map.root;
  const row = BSP_ROWS.find((r) => !r.id || r.id.test(root.id));
  return { ...BSP, ...(row?.knobs ?? {}), ...((root.planParams ?? {}) as Partial<BspKnobs>) };
}

// Each cell's zone key: `r<room>` (a mask arena: `r<room>:<legend zone>`), `tunnel`, `junction`, `niche`; null rock.
function keysOf(c: Canvas): (string | null)[] {
  const parts = new Map<number, string>();
  c.rooms.forEach((room) => room.part?.forEach((name, i) => parts.set(i, name)));
  return Array.from(c.tag, (t, i) => {
    if (!c.floor[i]) return null;
    if (t >= 0) return parts.has(i) ? `r${t}:${parts.get(i)}` : `r${t}`;
    return t === CORRIDOR ? 'tunnel' : t === JUNCTION ? 'junction' : t === NICHE ? 'niche' : 'tunnel';
  });
}

function buildBsp(ctx: BuildContext, rng: Random): Plan {
  const k = bspKnobsOf(ctx);
  const { map, needs } = ctx;
  const c = carveBsp(k, rng);

  // The 3-row rock rule (a filled run takes the zone above it), then the crop.
  const key = keysOf(c);
  fillThinWalls(c.floor, key, c.w, c.h);
  let [x0, y0, x1, y1] = [c.w, c.h, -1, -1];
  for (let i = 0; i < c.floor.length; i++) {
    if (!c.floor[i]) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  const ox = x0 - k.margin;
  const oy = y0 - Math.max(3, k.margin);
  const w = x1 - ox + 1 + k.margin;
  const h = y1 - oy + 1 + k.margin;
  const floor = new Uint8Array(w * h);
  const keys: (string | null)[] = new Array(w * h).fill(null);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x + ox;
      const sy = y + oy;
      if (sx < 0 || sy < 0 || sx >= c.w || sy >= c.h || !c.floor[sy * c.w + sx]) continue;
      floor[y * w + x] = 1;
      keys[y * w + x] = key[sy * c.w + sx];
    }
  }

  // Roles: a room by its kind (a dead-end chamber an alcove or vault), the rest by key.
  const cellsOf = new Map<string, number>();
  for (const z of keys) if (z) cellsOf.set(z, (cellsOf.get(z) ?? 0) + 1);
  const roomOf = (z: string) => c.rooms[Number(/^r(\d+)/.exec(z)![1])];
  const roleOf = (z: string): string => {
    if (z === 'niche') return 'alcove';
    if (!z.startsWith('r')) return z;
    const room = roomOf(z);
    if (room.role !== 'chamber' || room.links > 1) return room.role;
    return (cellsOf.get(z) ?? 0) >= k.vaultCells ? 'vault' : 'alcove';
  };

  // Provisional zones in order of first appearance; reordered once the entry slot is known.
  const order: string[] = [];
  const index = new Map<string, number>();
  const zone = new Int16Array(w * h).fill(-1);
  const cell = new Uint8Array(w * h).fill(ROCK);
  keys.forEach((z, i) => {
    if (!z) return;
    cell[i] = FLOOR;
    if (!index.has(z)) {
      index.set(z, order.length);
      order.push(z);
    }
    zone[i] = index.get(z)!;
  });
  const zones: PlanZone[] = order.map((z) => ({ id: z.includes(':') ? z.split(':')[1] : roleOf(z), role: roleOf(z), rect: rectOf(zone, w, h, index.get(z)!) }));
  const arena = order.findIndex((z) => z.startsWith('r') && !z.includes(':') && roomOf(z).role === 'arena');
  if (arena >= 0 && k.arena) zones[arena].minCells = k.arena.cells;

  // Wall slots on the classified mask: the way back nearest the top centre, then the dead ends, then spread out.
  const cls = classifyMass(floor, w, h, k.rockDepth);
  const roles = Array.from(zone, (z) => (z >= 0 ? zones[z].role : null));
  const candidates = slotCandidates(cls, roles, w, h);
  const taken: Point[] = [];
  const free = (p: Point) => taken.every((t) => Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) >= 3);
  const slots: Slot[] = [];
  const reserved = new Set<number>();
  const cut = (p: Point) => {
    taken.push(p);
    slots.push({ x: p.x, y: p.y, kind: 'wall', zone: Math.max(0, zone[(p.y + 2) * w + p.x]) });
    for (let y = p.y; y <= p.y + 3 && y < h; y++) reserved.add(y * w + p.x);
  };
  const spread = (p: Point) => Math.min(Infinity, ...taken.map((t) => Math.abs(t.x - p.x) + Math.abs(t.y - p.y)));
  const deadEnd = (p: Point) => ['alcove', 'vault'].includes(roles[(p.y + 2) * w + p.x] ?? '');
  const ends = new Set<number>();
  for (let n = 0; n < needs.wall; n++) {
    const pool = candidates.filter(free);
    if (!pool.length) break;
    let pick: Point;
    if (n === 0 && needs.entry === 'wall') pick = pool.reduce((a, b) => (Math.hypot(b.x - w / 2, b.y) < Math.hypot(a.x - w / 2, a.y) ? b : a));
    else {
      const fresh = pool.filter((p) => deadEnd(p) && !ends.has(zone[(p.y + 2) * w + p.x]));
      pick = (fresh.length ? fresh : pool).reduce((a, b) => (spread(b) > spread(a) ? b : a));
    }
    ends.add(zone[(pick.y + 2) * w + pick.x]);
    cut(pick);
  }

  const area = c.w * c.h;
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
    stats: {
      floorCells: cell.reduce((n, v) => n + (v === FLOOR ? 1 : 0), 0),
      attempts: 0,
      kind: 'bsp',
      inferred: 'bsp',
      built: 'bsp',
      fallback: false,
      zones: zones.length,
      band: [Math.floor(k.floorShare.min * area), Math.ceil(k.floorShare.max * area)],
      warnings: c.arenaFits ? [] : [`bsp: no subtree held the arena`],
    },
  };
  placeFloorSlots(plan, needs, reserved);
  if (needs.entry === 'floor') {
    const first = plan.slots.findIndex((s) => s.kind === 'floor');
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }
  const roomZones = order.flatMap((z, n) => (z.startsWith('r') ? [n] : []));
  assignYamlZones(plan, map.root.id, map.zones.filter((z) => z.id !== map.root.id).map((z) => z.id), roomZones);
  return plan;
}

// A zone's bounding rect.
function rectOf(zone: Int16Array, w: number, h: number, k: number): PlanZone['rect'] {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < zone.length; i++) {
    if (zone[i] !== k) continue;
    const x = i % w;
    const y = (i - x) / w;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return x1 < 0 ? { x: 0, y: 0, width: 0, height: 0 } : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

// The YAML zones: the root takes the room zone the entry slot opens into (the nearest room zone when it opens into
// a corridor) and moves to zones[0]; the other YAML rooms take the largest remaining room zones, largest first.
function assignYamlZones(plan: Plan, rootId: string, others: string[], roomZones: number[]): void {
  const { w, zones } = plan;
  const entry = plan.slots[0];
  let root = -1;
  if (entry) {
    const at = entry.kind === 'wall' ? { x: entry.x, y: entry.y + plan.northDepth + 1 } : entry;
    let best = Infinity;
    for (let i = 0; i < plan.zone.length; i++) {
      const z = plan.zone[i];
      if (z < 0 || !roomZones.includes(z)) continue;
      const x = i % w;
      const d = Math.abs(x - at.x) + Math.abs((i - x) / w - at.y);
      if (d < best) [best, root] = [d, z];
    }
  }
  if (root < 0) root = roomZones[0] ?? 0;
  const size = (k: number) => plan.zone.reduce((n, z) => n + (z === k ? 1 : 0), 0);
  const rest = roomZones.filter((k) => k !== root && zones[k].minCells === undefined).sort((a, b) => size(b) - size(a) || a - b);
  zones[root].id = rootId;
  others.forEach((id, n) => {
    if (n < rest.length) zones[rest[n]].id = id;
  });
  // Root first: remap the zone indices.
  const sequence = [root, ...zones.map((_, k) => k).filter((k) => k !== root)];
  const remap = new Int16Array(zones.length);
  sequence.forEach((k, n) => (remap[k] = n));
  plan.zones = sequence.map((k) => zones[k]);
  for (let i = 0; i < plan.zone.length; i++) if (plan.zone[i] >= 0) plan.zone[i] = remap[plan.zone[i]];
  for (const s of plan.slots) s.zone = remap[s.zone] ?? 0;
}

export { assignYamlZones, buildBsp, bspKnobsOf };
