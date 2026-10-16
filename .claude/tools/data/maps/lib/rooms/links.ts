// Room links: every map's links placed on its plan's slots, with their arrival. Phase 8 of the indoor v2 plan
// (.dev/indoor-v2). The entry-name table (YAML `entry` → interactable ids) is lib/rooms/link-table.ts, re-exported
// here; it lives apart because the loader reads it while it loads, and this module reads the loaded maps.
//
// A map's links (`linkRequests`): the way back to its parent (the root's `entry`, seen from inside), one per child
// map (each child root's `entry`, seen from this side, in the YAML zone its parentRoom names), one per join out of
// it (in the join's `from` zone), and the way back out of every join into it (on the shared map).
//
// Placement (`placeLinks`, run by lib/rooms/plan.ts buildPlan on every attempt, before verify, so verify checks the
// floor around the placed links and the painters draw walls around the used gaps only):
//   - the way back takes the plan's first slot (the builder put it nearest the top centre, or on the storey
//     below's lined-up stair spot);
//   - a lined-up stair (lib/rooms/storeys.ts tagged its floor slot with the map it leads to) takes that slot;
//   - a doorway deeper in (and the south hallway) on a ring plan leaves through a cut in the south wall, v1's
//     openPerimeterPassage (a `south` slot); else, and every other wall link, a north-wall slot, in its zone
//     when one is there, else the one nearest it;
//   - a floor link takes a floor slot in its zone, else moves a free one into its zone: a floor cell with its
//     run's approach cells open (stairs run south, east or west, never north), LINK_PLACE.floorGap cells from every
//     other link, off the doorways, and leaving the floor one region (v1's commit, flood-fill, undo);
//   - a slot no link takes is dropped, and a ring plan's unused north-wall gap is walled up again.
// Arrival: a wall link lands 2 cells in, facing down; a south cut 2 cells in, facing up; a floor link at the far
// end of its approach run, facing away from it. Every link writes `facing`, `arrival` and `arrivalFacing`.
import type { ArrivalFacing, DoorFacing } from '../types.ts';
import type { LinkAt, LinkId } from './link-table.ts';
import type { RoomMap } from './load.ts';
import type { Plan, Slot, SlotUse } from './plan.ts';
import { LINK_PLACE } from '../config/rooms.ts';
import { ROOM_MAPS } from './load.ts';
import { FLOOR, VOID, WALL, cellAt } from './plan.ts';
import { approachOf, floodFloor, walkable } from './verify.ts';

export { LINK_IDS, LINKS, checkLinkIds, isEntryName, placementOf } from './link-table.ts';
export type { EntryName, LinkAt, LinkId, LinkSpec } from './link-table.ts';

type Point = { x: number; y: number };
type Dir = 's' | 'e' | 'w' | 'n';

// One link a map holds: the interactable standing on it, the map it leads to (null = the area's overworld),
// where it stands, the YAML zone it stands in (null = anywhere) and why it is there.
interface LinkRequest {
  type: LinkId;
  to: string | null;
  at: LinkAt;
  room: string | null;
  role: 'back' | 'child' | 'join-out' | 'join-in';
}

// `map`'s links, the way back first.
function linkRequests(map: RoomMap, maps: RoomMap[] = ROOM_MAPS): LinkRequest[] {
  const out: LinkRequest[] = [{ type: map.link.back, to: map.parent, at: map.link.backAt, room: null, role: 'back' }];
  for (const other of maps) if (other.parent === map.id) out.push({ type: other.link.link, to: other.id, at: other.link.at, room: other.parentRoom, role: 'child' });
  for (const other of maps) {
    for (const join of other.joins) if (join.from === map.id) out.push({ type: join.link.link, to: other.id, at: join.link.at, room: join.fromRoom, role: 'join-out' });
  }
  for (const join of map.joins) out.push({ type: join.link.back, to: join.from, at: join.link.backAt, room: null, role: 'join-in' });
  return out;
}

const STEP: Record<Dir, { dx: number; dy: number; facing: DoorFacing; arrive: ArrivalFacing }> = {
  s: { dx: 0, dy: 1, facing: 'south', arrive: 'down' },
  e: { dx: 1, dy: 0, facing: 'east', arrive: 'right' },
  w: { dx: -1, dy: 0, facing: 'west', arrive: 'left' },
  n: { dx: 0, dy: -1, facing: 'north', arrive: 'up' },
};
const isStair = (type: LinkId) => type.startsWith('stairs_');
const isHallway = (type: LinkId) => type === 'hallway_north' || type === 'hallway_south';
const chebyshev = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// The cells in front of a floor link along `dir`, LINK_PLACE.approach of them.
function runCells(at: Point, dir: Dir): Point[] {
  const { dx, dy } = STEP[dir];
  return [...Array(LINK_PLACE.approach).keys()].map((k) => ({ x: at.x + dx * (k + 1), y: at.y + dy * (k + 1) }));
}

// The cells a placed slot takes, its approach included: a wall slot's gap and the cell below it, a south cut and
// the cell above it, a floor slot and its run (`dir`, else its 4 sides).
function linkCells(plan: Plan, slot: Slot): Point[] {
  if (slot.kind === 'wall') return [...Array(plan.northDepth + 2).keys()].map((k) => ({ x: slot.x, y: slot.y + k }));
  if (slot.kind === 'south') return [{ x: slot.x, y: slot.y }, { x: slot.x, y: slot.y - 1 }];
  const run = slot.dir ? runCells(slot, slot.dir) : (['s', 'e', 'w', 'n'] as Dir[]).map((d) => runCells(slot, d)[0]);
  return [{ x: slot.x, y: slot.y }, ...run];
}

// The floor-link cells that block the floor, without `except`.
const floorSolids = (plan: Plan, except?: Slot) => new Set(plan.slots.filter((s) => s.kind === 'floor' && s !== except).map((s) => s.y * plan.w + s.x));

// Cells a doorway gap holds, and the cells beside it (its approaches): no floor link stands there.
function doorwayCells(plan: Plan): Set<number> {
  const out = new Set<number>();
  for (const way of plan.doorways) {
    for (const p of way) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) out.add((p.y + dy) * plan.w + p.x + dx);
  }
  return out;
}

// The floor still one region from the way back's approach with `blocked` solid.
function connected(plan: Plan, blocked: Set<number>): boolean {
  const start = plan.slots[0] ? approachOf(plan, plan.slots[0]) : null;
  return !!start && !blocked.has(start.y * plan.w + start.x) && floodFloor(plan, blocked, start).unreached === 0;
}

// A spot for a floor link in zone `z`: its cell and approach run on plain floor in the zone, LINK_PLACE.floorGap
// from every other link's cells, off the doorways, leaving the floor connected. Stairs run south, east or west.
function floorSpot(plan: Plan, z: number, moving: Slot, type: LinkId): { x: number; y: number; dir: Dir } | null {
  const { w, h } = plan;
  const others = plan.slots.filter((s) => s !== moving).flatMap((s) => linkCells(plan, s));
  const doorways = doorwayCells(plan);
  const blocked = floorSolids(plan, moving);
  const plain = (p: Point) => p.x > 0 && p.y > 0 && p.x < w - 1 && p.y < h - 1 && cellAt(plan, p.x, p.y) === FLOOR && !blocked.has(p.y * w + p.x) && !doorways.has(p.y * w + p.x);
  const rect = plan.zones[z].rect;
  const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const dirs: Dir[] = isStair(type) ? ['s', 'e', 'w'] : ['s', 'e', 'w', 'n'];
  const candidates: { x: number; y: number; dir: Dir; score: number }[] = [];
  for (let i = 0; i < plan.cell.length; i++) {
    if (plan.zone[i] !== z) continue;
    const at = { x: i % w, y: Math.floor(i / w) };
    if (!plain(at)) continue;
    dirs.forEach((dir, k) => {
      const cells = [at, ...runCells(at, dir)];
      if (!cells.every(plain) || cells.some((c) => others.some((o) => chebyshev(c, o) < LINK_PLACE.floorGap))) return;
      candidates.push({ ...at, dir, score: k * 1000 + (at.x - centre.x) ** 2 + (at.y - centre.y) ** 2 });
    });
  }
  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  return (
    candidates.find((c) => {
      const i = c.y * w + c.x;
      blocked.add(i);
      const ok = connected(plan, blocked);
      blocked.delete(i);
      return ok;
    }) ?? null
  );
}

// The ring's box: the border of the plan's non-VOID cells.
function ringBox(plan: Plan): { x0: number; y0: number; x1: number; y1: number } {
  let [x0, y0, x1, y1] = [plan.w, plan.h, -1, -1];
  for (let y = 0; y < plan.h; y++) {
    for (let x = 0; x < plan.w; x++) {
      if (cellAt(plan, x, y) === VOID) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  return { x0, y0, x1, y1 };
}

// v1's openPerimeterPassage on a ring plan: a one-cell cut in the south wall, its run of wall closing either side
// (`wall_run_south_end_*`), clear of the corners and of any wall landing on the south wall, with open floor 2 cells
// in; in zone `z` when it can be, nearest the zone's (or the plan's) middle. Null when nothing fits.
function cutSouth(plan: Plan, z: number): Slot | null {
  const { x0, x1, y1 } = ringBox(plan);
  const others = plan.slots.flatMap((s) => linkCells(plan, s));
  const doorways = doorwayCells(plan);
  const rect = z >= 0 && plan.zones[z].rect.width ? plan.zones[z].rect : { x: x0, y: 0, width: x1 - x0 + 1, height: 0 };
  const mid = rect.x + rect.width / 2;
  const fits: { x: number; score: number }[] = [];
  for (let x = x0 + 2; x <= x1 - 2; x++) {
    if (![x - 1, x, x + 1].every((c) => cellAt(plan, c, y1) === WALL && cellAt(plan, c, y1 - 1) === FLOOR)) continue;
    if (cellAt(plan, x, y1 - 2) !== FLOOR) continue;
    const cells = [{ x, y: y1 }, { x, y: y1 - 1 }, { x, y: y1 - 2 }];
    if (cells.some((c) => doorways.has(c.y * plan.w + c.x) || others.some((o) => chebyshev(c, o) < LINK_PLACE.floorGap))) continue;
    fits.push({ x, score: (z >= 0 && plan.zone[(y1 - 1) * plan.w + x] === z ? 0 : 1000) + Math.abs(x - mid) });
  }
  fits.sort((a, b) => a.score - b.score || a.x - b.x);
  const pick = fits[0];
  if (!pick) return null;
  const i = y1 * plan.w + pick.x;
  plan.cell[i] = FLOOR;
  plan.zone[i] = plan.zone[i - plan.w];
  const slot: Slot = { x: pick.x, y: y1, kind: 'south', zone: Math.max(0, plan.zone[i]) };
  plan.slots.push(slot);
  return slot;
}

// A slot no link takes: dropped; a ring plan's north-wall gap is walled up (a mass plan's gap is cut by the painter
// from the slots alone, lib/rooms/paint-mass.ts linkCells).
function dropSlot(plan: Plan, slot: Slot): void {
  plan.slots.splice(plan.slots.indexOf(slot), 1);
  if (slot.kind !== 'wall' || plan.walls !== 'ring') return;
  for (let y = slot.y; y <= slot.y + plan.northDepth; y++) {
    plan.cell[y * plan.w + slot.x] = WALL;
    plan.zone[y * plan.w + slot.x] = -1;
  }
}

// The way a floor link's run points: one with its whole approach open, south first (never north for stairs, the
// v1 art rule, unless nothing else is open), else any open side.
function floorDir(plan: Plan, slot: Slot): Dir {
  if (slot.dir) return slot.dir;
  const blocked = floorSolids(plan, slot);
  const open = (p: Point) => walkable(plan, p.x, p.y) && !blocked.has(p.y * plan.w + p.x);
  const order: Dir[] = ['s', 'e', 'w', 'n'];
  return order.find((d) => runCells(slot, d).every(open)) ?? order.find((d) => open(runCells(slot, d)[0])) ?? 's';
}

// The placed link's facing and arrival, and a hallway's opening pieces.
function useOf(plan: Plan, slot: Slot, req: LinkRequest): SlotUse {
  const open = (p: Point) => walkable(plan, p.x, p.y) && !floorSolids(plan).has(p.y * plan.w + p.x);
  const base = { type: req.type, to: req.to };
  const o = LINK_PLACE.opening;
  if (slot.kind === 'wall' || slot.kind === 'south') {
    const south = slot.kind === 'south';
    const near = approachOf(plan, slot)!;
    const far = { x: slot.x, y: south ? slot.y - 2 : slot.y + 2 };
    const arrival = open(far) && (south || far.y >= near.y) ? far : near;
    const rows = south ? 1 : plan.walls === 'mass' ? 2 : plan.northDepth + 1;
    const pieces = south ? [o.south] : rows === 1 ? [o.north] : [o.north + o.tallTop, o.north + o.tallFoot];
    const opening = isHallway(req.type) ? pieces.map((piece, k) => ({ x: slot.x, y: slot.y + k, piece })) : undefined;
    return { ...base, facing: south ? 'north' : 'south', arrival, arrivalFacing: south ? 'up' : 'down', ...(opening ? { opening } : {}) };
  }
  const dir = floorDir(plan, slot);
  const run = runCells(slot, dir);
  const arrival = [...run].reverse().find(open) ?? run.find((p) => walkable(plan, p.x, p.y)) ?? approachOf(plan, slot) ?? run[0];
  return { ...base, facing: STEP[dir].facing, arrival, arrivalFacing: STEP[dir].arrive };
}

// Places `map`'s links on `plan`'s slots (see the header). Returns the links that found no slot (a verify error:
// the builder rerolls).
function placeLinks(plan: Plan, map: RoomMap, requests: LinkRequest[] = linkRequests(map)): string[] {
  const problems: string[] = [];
  const free = new Set(plan.slots);
  const taken = new Map<Slot, LinkRequest>();
  const take = (slot: Slot, req: LinkRequest) => {
    free.delete(slot);
    taken.set(slot, req);
  };
  // On a mass plan the root's YAML room is the whole map (its zone is just the room by the entry): anywhere.
  const zoneOf = (room: string | null) => (!room || (plan.walls === 'mass' && room === map.id) ? -1 : plan.zones.findIndex((z) => z.id === room));
  const where = (req: LinkRequest) => `the ${req.type} to ${req.to ?? 'the overworld'}`;
  const [back, ...rest] = requests;
  const first = plan.slots[0];
  if (first && first.kind === back.at) take(first, back);
  else problems.push(`links: no ${back.at} slot for the way back (${where(back)})`);

  const todo: LinkRequest[] = [];
  for (const req of rest) {
    const lined = req.at === 'floor' ? [...free].find((s) => s.kind === 'floor' && s.link === req.to) : undefined;
    if (lined) take(lined, req);
    else todo.push(req);
  }
  for (const req of todo) {
    const z = zoneOf(req.room);
    let slot: Slot | null | undefined;
    if (req.at === 'wall') {
      if (plan.walls === 'ring' && LINK_PLACE.south.includes(req.type)) slot = cutSouth(plan, z);
      const pool = [...free].filter((s) => s.kind === 'wall');
      const rect = z >= 0 ? plan.zones[z].rect : null;
      const near = (s: Slot) => (rect && rect.width ? (s.x - rect.x - rect.width / 2) ** 2 + (s.y - rect.y) ** 2 : 0);
      slot ??= pool.find((s) => z >= 0 && s.zone === z) ?? [...pool].sort((a, b) => near(a) - near(b))[0];
    } else {
      const pool = [...free].filter((s) => s.kind === 'floor' && !s.link);
      slot = pool.find((s) => z >= 0 && s.zone === z);
      if (!slot && z >= 0 && pool.length) {
        const spot = floorSpot(plan, z, pool[0], req.type);
        if (spot) {
          const { dir, ...at } = spot;
          Object.assign(pool[0], at, { zone: z }, dir === 'n' ? {} : { dir });
          slot = pool[0];
        }
      }
      slot ??= pool[0] ?? [...free].find((s) => s.kind === 'floor');
    }
    if (slot) take(slot, req);
    else problems.push(`links: no ${req.at} slot for ${where(req)}`);
  }
  for (const slot of free) dropSlot(plan, slot);
  for (const [slot, req] of taken) slot.use = useOf(plan, slot, req);
  plan.stats.floorCells = plan.cell.reduce((n, c) => n + (c === FLOOR ? 1 : 0), 0);
  return problems;
}

// An overworld's links (lib/area.ts places them): one into every map entered off it (a root whose `parent` is
// '') and one per join from the overworld, in YAML order. `door` marks the ones a building's door can be (entries
// through a wall: a door, a hallway, a bulkhead); `entrance` the area's main map (lib/rooms/load.ts entranceOf),
// which takes the landmark's door when no building `enters` it, as phase 1 placed it.
interface OverworldLink {
  type: LinkId;
  to: string;
  door: boolean;
  entrance: boolean;
}
const BUILDING_DOORS: ReadonlySet<string> = new Set(['door', 'metal_door', 'industrial_door', 'wooden_door', 'side_door', 'hallway_north', 'hallway_south']);

function overworldLinks(home: string, maps: RoomMap[] = ROOM_MAPS): OverworldLink[] {
  const top = maps.filter((m) => !m.parent && m.home === home);
  const entrance = (top.find((m) => m.entry === 'door') ?? top[0])?.id;
  const out: OverworldLink[] = top.map((m) => ({ type: m.link.link, to: m.id, door: BUILDING_DOORS.has(m.link.link), entrance: m.id === entrance }));
  for (const m of maps) {
    if (m.home !== home) continue;
    for (const join of m.joins) if (!join.from) out.push({ type: join.link.link, to: m.id, door: BUILDING_DOORS.has(join.link.link), entrance: false });
  }
  return out;
}

export { linkCells, linkRequests, overworldLinks, placeLinks };
export type { LinkRequest, OverworldLink };
