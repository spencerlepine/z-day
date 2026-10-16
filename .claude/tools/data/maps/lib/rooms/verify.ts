// The plan invariants every builder must hand back (lib/rooms/plan.ts runs them on every build; a failure rerolls,
// then falls back). Phase 2 of the indoor v2 plan (.dev/indoor-v2):
//   1. the floor is one 4-connected region from the entry slot, counting placed solids (the floor-link slots), as
//      v1's assertRoomConnected; LIQUID counts as floor only in a liquid zone;
//   2. every slot's approach cell is reached, and every doorway gap is open and reached;
//   3. the junction rule (ring plans, lib/rooms/paint-ring.ts classifyRing) or the 3-row rock rule (mass plans);
//   4. at least as many legal slots of each kind as the map has links, the way back first;
//   5. floorCells (recounted) within the plan's band;
//   6. division zones: each zone's floor within one cell of its target (a rect one cell narrower and shorter
//      holds no more than the target, one wider and taller no less), and on a corridor-spine plan every zone
//      opens onto the corridor through a doorway of its own; a zone with `minCells` (a bsp arena) holds that
//      many floor cells at least.
// Storey alignment (stair / hatch cells of storeys s and s±1 at the same building-relative spot) needs the other
// storeys' plans: lib/rooms/storeys.ts alignmentProblems, run by scripts/check-rooms.ts.
import type { LinkNeeds, Plan, Slot } from './plan.ts';
import { FLOOR, LIQUID, ROCK, cellAt } from './plan.ts';
import { classifyRing } from './paint-ring.ts';

interface Verdict {
  errors: string[];
  warnings: string[];
}

type Point = { x: number; y: number };
const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// Walkable: FLOOR, or LIQUID in a zone whose role is 'liquid'.
function walkable(plan: Plan, x: number, y: number): boolean {
  const c = cellAt(plan, x, y);
  if (c === FLOOR) return true;
  if (c !== LIQUID) return false;
  const z = plan.zone[y * plan.w + x];
  return z >= 0 && plan.zones[z].role === 'liquid';
}

// Flood fill over the walkable cells from `start`, around the `blocked` cells. `unreached` counts the walkable,
// unblocked cells it never reaches.
function floodFloor(plan: Plan, blocked: Set<number>, start: Point): { reached: Uint8Array; unreached: number } {
  const { w, h } = plan;
  const reached = new Uint8Array(w * h);
  const open = (x: number, y: number) => walkable(plan, x, y) && !blocked.has(y * w + x);
  if (open(start.x, start.y)) {
    const queue = [start.y * w + start.x];
    reached[queue[0]] = 1;
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of STEPS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !open(nx, ny) || reached[ny * w + nx]) continue;
        reached[ny * w + nx] = 1;
        queue.push(ny * w + nx);
      }
    }
  }
  let unreached = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (open(x, y) && !reached[y * w + x]) unreached++;
  return { reached, unreached };
}

// The cell a player stands on to use `slot`: below a wall slot's gap (through the face rows), above a south
// slot, and any walkable side of a floor slot (the first that is reached when `reached` is given).
function approachOf(plan: Plan, slot: Slot, reached?: Uint8Array): Point | null {
  if (slot.kind === 'wall') return { x: slot.x, y: slot.y + plan.northDepth + 1 };
  if (slot.kind === 'south') return { x: slot.x, y: slot.y - 1 };
  const sides = STEPS.map(([dx, dy]) => ({ x: slot.x + dx, y: slot.y + dy })).filter((p) => walkable(plan, p.x, p.y));
  return sides.find((p) => !reached || reached[p.y * plan.w + p.x]) ?? sides[0] ?? null;
}

// The placed solids: a floor slot holds its link (stairs, a hatch), which blocks the cell.
const solidsOf = (plan: Plan): Set<number> => new Set(plan.slots.filter((s) => s.kind === 'floor').map((s) => s.y * plan.w + s.x));

// The 3-row rock rule: rock separating two floors vertically is at least 3 rows (a cap row plus 2 face rows).
function rockProblems(plan: Plan): string[] {
  const out: string[] = [];
  for (let x = 0; x < plan.w; x++) {
    let lastFloor = -1;
    for (let y = 0; y < plan.h; y++) {
      if (!walkable(plan, x, y)) continue;
      const run = y - lastFloor - 1;
      if (lastFloor >= 0 && run > 0 && run < 3 && [...Array(run)].every((_, k) => cellAt(plan, x, lastFloor + 1 + k) === ROCK)) out.push(`rock (${x},${lastFloor + 1}): ${run} rows between two floors (needs 3)`);
      lastFloor = y;
    }
  }
  return out;
}

function verifyPlan(plan: Plan, needs: LinkNeeds): Verdict {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 4. Slots: enough of each kind, the way back first.
  const count = (kind: Slot['kind']) => plan.slots.filter((s) => s.kind === kind).length;
  // A wall link may leave through a south-wall cut instead of its north-wall slot (lib/rooms/links.ts).
  const wallSlots = count('wall') + count('south');
  if (wallSlots < needs.wall) errors.push(`slots: ${wallSlots} wall slots for ${needs.wall} wall links`);
  if (count('floor') < needs.floor) errors.push(`slots: ${count('floor')} floor slots for ${needs.floor} floor links`);
  if (plan.slots.length && plan.slots[0].kind !== needs.entry) errors.push(`slots: the first slot is a ${plan.slots[0].kind} slot, the way back is a ${needs.entry} link`);

  // 1. One floor region from the entry slot.
  const solids = solidsOf(plan);
  const entry = plan.slots[0];
  const start = entry ? approachOf(plan, entry) : null;
  if (!start || !walkable(plan, start.x, start.y)) errors.push('floor: no walkable approach to the entry slot');
  else {
    const { reached, unreached } = floodFloor(plan, solids, start);
    if (unreached) errors.push(`floor: ${unreached} floor cells not reached from the entry slot`);
    // 2. Every slot's approach, every doorway.
    for (const slot of plan.slots) {
      const a = approachOf(plan, slot, reached);
      if (!a || !reached[a.y * plan.w + a.x]) errors.push(`slots: the ${slot.kind} slot at (${slot.x},${slot.y}) is not reached`);
    }
    for (const way of plan.doorways) {
      const shut = way.find((p) => !walkable(plan, p.x, p.y) || !reached[p.y * plan.w + p.x]);
      if (shut) errors.push(`doorway (${shut.x},${shut.y}) is shut`);
    }
  }

  // 3. The walls can be drawn.
  errors.push(...(plan.walls === 'ring' ? classifyRing(plan).problems : rockProblems(plan)));

  // 5. Floor within the band.
  const floorCells = plan.cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
  if (floorCells !== plan.stats.floorCells) errors.push(`stats: floorCells ${plan.stats.floorCells}, counted ${floorCells}`);
  const [lo, hi] = plan.stats.band;
  if (floorCells < lo || floorCells > hi) errors.push(`floor: ${floorCells} cells outside the band ${lo}-${hi}`);

  // 6. Division zones.
  errors.push(...zoneProblems(plan));

  if (plan.stats.fallback) warnings.push(`fell back to ${plan.stats.built}`);
  return { errors, warnings };
}

// Division zones within one cell of their targets; on a corridor-spine plan, every zone has a doorway onto the
// corridor (a doorway cell beside the zone and beside the corridor).
function zoneProblems(plan: Plan): string[] {
  const out: string[] = [];
  plan.zones.forEach((z, k) => {
    if (z.minCells === undefined) return;
    const cells = plan.zone.reduce((n, v, i) => n + (v === k && plan.cell[i] === FLOOR ? 1 : 0), 0);
    if (cells < z.minCells) out.push(`zone ${z.id}: ${cells} floor cells, needs ${z.minCells}`);
  });
  for (const z of plan.zones) {
    if (z.target === undefined) continue;
    const { width: w, height: h } = z.rect;
    if ((w - 1) * (h - 1) > z.target || (w + 1) * (h + 1) < z.target) out.push(`zone ${z.id}: ${w}x${h} for a target of ${z.target} cells`);
  }
  const spine = plan.zones.find((z) => z.spine === 'corridor');
  if (!spine) return out;
  const touches = (r: { x: number; y: number; width: number; height: number }, p: Point) =>
    STEPS.some(([dx, dy]) => p.x + dx >= r.x && p.x + dx < r.x + r.width && p.y + dy >= r.y && p.y + dy < r.y + r.height);
  for (const z of plan.zones) {
    if (z === spine) continue;
    if (!plan.doorways.some((way) => way.some((p) => touches(z.rect, p)) && way.some((p) => touches(spine.rect, p)))) out.push(`zone ${z.id}: no doorway onto the corridor`);
  }
  return out;
}

export { approachOf, floodFloor, rockProblems, solidsOf, verifyPlan, walkable, zoneProblems };
export type { Verdict };
