// The `cave` builder (phase 6 of the indoor v2 plan, .dev/indoor-v2): cellular automata for natural caves (the
// rock caves, the glacier's ice cavern and frozen lake, the quarry cave, the underground river, the cenote, the
// hollow). v1 had none (its caves were lattice networks that read as street grids); these are the most organic
// maps: lumpy chambers, pinches, pillars, no straight lines, in a rock mass drawn by the `mass` painter.
//
// lib/rooms/cave-shape.ts shapes the mask (automata, region joins, art fit), lib/rooms/cave-water.ts adds the
// water; here it is zoned and finished.
//
// Zones by clearance (8-way distance from rock): `chamber` (one zone per chamber: a core of clearance
// chamberClearance+ grown by chamberClearance - 1 cells, chamberRegion+ floor cells; a pocket under alcoveCells.min
// off it joins it), `alcove` (one zone per floor pocket outside the chambers, off at most one chamber, no join
// cells, alcoveCells), `tunnel` (the rest:
// the joins and the narrow runs between chambers), `water` (the river channel or the lake: LIQUID, not walkable).
// The root YAML id takes the chamber the entry slot opens into, as zones[0] (bsp's assignYamlZones).
//
// Accept (verify): floor + liquid within CAVE.floorShare of the canvas (the band), the largest chamber at least
// chamberCells (its `minCells`; a cave with no chamber gets an empty one that fails), one floor region, enough
// north-wall slots (v1's slotCandidates: a 3-wide START over END face over floor). Otherwise reroll, then bsp.
// Seeds: only the builder's stream (`${root.id}:cave:${attempt}`, lib/rooms/plan.ts) and hashAt under a salt
// drawn from it.
import type { Random } from '../random.ts';
import type { BuildContext, Plan, PlanZone, Slot } from './plan.ts';
import type { CaveKnobs } from '../config/rooms.ts';
import { CAVE, CAVE_ROWS } from '../config/rooms.ts';
import { FLOOR, LIQUID, ROCK } from './plan.ts';
import { classifyMass } from './paint-mass.ts';
import { placeFloorSlots } from './box.ts';
import { slotCandidates } from './network.ts';
import { assignYamlZones } from './bsp.ts';
import { boxOf, chambersOf, components, shapeCave } from './cave-shape.ts';
import { carveLake, carveRiver } from './cave-water.ts';

type Point = { x: number; y: number };

// The knobs for `ctx`'s root: CAVE, under its CAVE_ROWS row, under the root's own `planParams`.
function caveKnobsOf(ctx: BuildContext): CaveKnobs {
  const root = ctx.map.root;
  const row = CAVE_ROWS.find((r) => !r.id || r.id.test(root.id));
  return { ...CAVE, ...(row?.knobs ?? {}), ...((root.planParams ?? {}) as Partial<CaveKnobs>) };
}

// Each cell's zone key: `c<n>` a chamber, `a<n>` an alcove pocket, `tunnel`, `water`; null rock.
function keysOf(cell: Uint8Array, tunnel: Uint8Array, w: number, h: number, k: CaveKnobs): (string | null)[] {
  const { label } = chambersOf(cell, w, h, k);
  const keys: (string | null)[] = Array.from(cell, (c, i) => (c === LIQUID ? 'water' : c === FLOOR && label[i] >= 0 ? `c${label[i]}` : null));
  const rest = components(w, h, (i) => cell[i] === FLOOR && keys[i] === null);
  rest.forEach((pocket, n) => {
    const near = new Set<number>();
    for (const i of pocket) {
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const j = (y + dy) * w + x + dx;
        if (label[j] >= 0 && cell[j] === FLOOR) near.add(label[j]);
      }
    }
    const join = pocket.some((i) => tunnel[i]);
    const off = near.size === 1 ? `c${[...near][0]}` : null;
    let key = 'tunnel';
    if (!join && near.size <= 1 && pocket.length <= k.alcoveCells.max) key = pocket.length >= k.alcoveCells.min || !off ? `a${n}` : off;
    for (const i of pocket) keys[i] = key;
  });
  return keys;
}

const roleOf = (key: string): string => (key.startsWith('c') ? 'chamber' : key.startsWith('a') ? 'alcove' : key);

function buildCave(ctx: BuildContext, rng: Random): Plan {
  const k = caveKnobsOf(ctx);
  const { map, needs } = ctx;
  const { g, salt } = shapeCave(k, rng);
  carveRiver(g, k, rng, salt ^ 0x5bd1e995);
  carveLake(g, k);
  const { w, h, cell, tunnel } = g;
  const keys = keysOf(cell, tunnel, w, h, k);

  // Zones in order of first appearance; the root moves to zones[0] once the entry slot is known.
  const order: string[] = [];
  const index = new Map<string, number>();
  const zone = new Int16Array(w * h).fill(-1);
  keys.forEach((z, i) => {
    if (!z) return;
    if (!index.has(z)) {
      index.set(z, order.length);
      order.push(z);
    }
    zone[i] = index.get(z)!;
  });
  const cellsOf = order.map((_, n) => [...zone.keys()].filter((i) => zone[i] === n));
  const zones: PlanZone[] = order.map((z, n) => {
    const b = boxOf(cellsOf[n], w);
    return { id: roleOf(z), role: roleOf(z), rect: { x: b.x0, y: b.y0, width: b.x1 - b.x0 + 1, height: b.y1 - b.y0 + 1 } };
  });
  const chambers = order.flatMap((z, n) => (z.startsWith('c') ? [n] : []));
  if (chambers.length) {
    const big = chambers.reduce((a, b) => (cellsOf[b].length > cellsOf[a].length ? b : a));
    zones[big].minCells = k.chamberCells;
  } else zones.push({ id: 'chamber', role: 'chamber', rect: { x: 0, y: 0, width: 0, height: 0 }, minCells: k.chamberCells });

  // Wall slots on the classified mask (walkable floor two rows under the START cell): the way back nearest the
  // top centre, then the alcoves first, then spread out, 3+ cells apart.
  const cls = classifyMass(Uint8Array.from(cell, (c) => (c === ROCK ? 0 : 1)), w, h, k.rockDepth);
  const roles = Array.from(zone, (z) => (z >= 0 ? zones[z].role : null));
  const candidates = slotCandidates(cls, roles, w, h).filter((p) => cell[(p.y + 2) * w + p.x] === FLOOR);
  const taken: Point[] = [];
  const slots: Slot[] = [];
  const reserved = new Set<number>();
  const free = (p: Point) => taken.every((t) => Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) >= 3);
  const spread = (p: Point) => Math.min(Infinity, ...taken.map((t) => Math.abs(t.x - p.x) + Math.abs(t.y - p.y)));
  const zoneAt = (p: Point) => zone[(p.y + 2) * w + p.x];
  const used = new Set<number>();
  for (let n = 0; n < needs.wall; n++) {
    const pool = candidates.filter(free);
    if (!pool.length) break;
    let pick: Point;
    if (n === 0 && needs.entry === 'wall') pick = pool.reduce((a, b) => (Math.hypot(b.x - w / 2, b.y) < Math.hypot(a.x - w / 2, a.y) ? b : a));
    else {
      const fresh = pool.filter((p) => roles[(p.y + 2) * w + p.x] === 'alcove' && !used.has(zoneAt(p)));
      pick = (fresh.length ? fresh : pool).reduce((a, b) => (spread(b) > spread(a) ? b : a));
    }
    used.add(zoneAt(pick));
    taken.push(pick);
    slots.push({ x: pick.x, y: pick.y, kind: 'wall', zone: Math.max(0, zoneAt(pick)) });
    for (let y = pick.y; y <= pick.y + 3 && y < h; y++) reserved.add(y * w + pick.x);
  }

  const area = w * h;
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
    stats: {
      floorCells: cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0),
      attempts: 0,
      kind: 'cave',
      inferred: 'cave',
      built: 'cave',
      fallback: false,
      zones: zones.length,
      // floorShare counts floor + liquid; verify counts FLOOR cells, so the band drops the liquid.
      band: [Math.max(0, Math.ceil(k.floorShare.min * area) - liquid), Math.floor(k.floorShare.max * area) - liquid],
      warnings: [],
    },
  };
  placeFloorSlots(plan, needs, reserved);
  if (needs.entry === 'floor') {
    const first = plan.slots.findIndex((s) => s.kind === 'floor');
    if (first > 0) plan.slots.unshift(...plan.slots.splice(first, 1));
  }
  assignYamlZones(plan, map.root.id, map.zones.filter((z) => z.id !== map.root.id).map((z) => z.id), chambers);
  return plan;
}

export { buildCave, caveKnobsOf };
