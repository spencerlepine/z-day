import type { Random } from './random.ts';
import type { Graph, Link, Node, Point, Rect } from './types.ts';
import type { RoomMap } from './rooms/load.ts';
import { seeded } from './random.ts';
import { overlaps } from './world.ts';
import { center, createGraph, addNode, addLink, canPlace } from './graph.ts';
import { planOf } from './rooms/plan.ts';

interface Gap {
  touchChance: number;
  maxGap: number;
}
interface LayoutConfig extends Gap {
  attempts: number;
  indoor: Gap & { entryJitter: number };
}
type Size = Pick<Rect, 'width' | 'height'>;
type Spot = Point & { from?: string | null };
type Unplaced = Omit<Node, 'x' | 'y'> & Partial<Point>;

const planeOf = (storey: number): string => `indoor:${storey}`;

// A spot off one side of `anchor`, `gap` tiles out, slid along that side so the two still face each other.
function sideSpot(rng: Random, anchor: Rect, area: Size, gap: number): Point {
  const side = rng.pick(['n', 'e', 's', 'w']);
  const alongX = rng.int(anchor.x - area.width + 1, anchor.x + anchor.width - 1);
  const alongY = rng.int(anchor.y - area.height + 1, anchor.y + anchor.height - 1);
  if (side === 'n') return { x: alongX, y: anchor.y - area.height - gap };
  if (side === 's') return { x: alongX, y: anchor.y + anchor.height + gap };
  if (side === 'w') return { x: anchor.x - area.width - gap, y: alongY };
  return { x: anchor.x + anchor.width + gap, y: alongY };
}

// A spot centered on `target`'s center, up to `jitter` tiles off.
function nearSpot(rng: Random, target: Rect, area: Size, jitter: number): Point {
  const c = center(target);
  return {
    x: Math.round(c.x - area.width / 2) + rng.int(-jitter, jitter),
    y: Math.round(c.y - area.height / 2) + rng.int(-jitter, jitter),
  };
}

function gapFor(rng: Random, config: Gap): number {
  return rng.next() < config.touchChance ? 0 : rng.int(1, config.maxGap);
}

// Tries `attempt(i)` → { x, y, from } until the spot overlaps nothing on the area's plane and its link
// from `from` (same plane, or null) fits; then adds the node and that link. If none fits, `strict`
// throws; otherwise the last spot is used anyway.
function place(graph: Graph, area: Unplaced, attempts: number, attempt: (i: number) => Spot, strict: boolean): Node {
  let spot!: Node;
  let from: string | null | undefined;
  let fits = false;
  for (let i = 0; i < attempts && !fits; i++) {
    ({ from, ...spot } = { ...area, ...attempt(i) });
    const blocked = [...graph.nodes.values()].some((n) => n.plane === spot.plane && overlaps(n, spot));
    fits = !blocked && canPlace(graph, spot, from);
  }
  if (!fits && strict) throw new Error(`layout: no free spot for ${area.id} after ${attempts} attempts`);
  addNode(graph, spot);
  if (from) addLink(graph, from, spot.id);
  return spot;
}

// Indoor: each storey is its own plane, and each map sits on its own storey (lib/rooms/load.ts, from the
// YAML `entry` chain). A map entered across storeys, or straight off the overworld, starts a cluster near
// the center of what it is entered from (widening the search if crowded) and links to it across planes; a
// map entered level from another map (a door, a mine drift, a wall vent) goes off a side of it and links to
// it on the plane. Each `joins` request adds one more link into the map. Indoor positions are best-effort,
// for the preview only: maps may overlap when crowded, as their x/y means nothing in the game.
function layoutRooms(graph: Graph, rng: Random, maps: RoomMap[], config: LayoutConfig): Node[] {
  for (const map of maps) {
    const parentId = map.parent ?? map.home;
    const parent = graph.nodes.get(parentId);
    if (!parent) throw new Error(`layout: ${map.id} is listed before ${parentId}`);
    const plan = planOf(map); // a map is as big as its plan (lib/rooms/plan.ts)
    const area = { id: map.id, name: map.name, width: plan.w, height: plan.h, storey: map.storey, plane: planeOf(map.storey) };
    if (map.parent && parent.storey === map.storey) {
      place(graph, area, config.attempts, () => ({ ...sideSpot(rng, parent, area, gapFor(rng, config.indoor)), from: parentId }), false);
    } else {
      place(graph, area, config.attempts, (i) => nearSpot(rng, parent, area, config.indoor.entryJitter + i), false);
      addLink(graph, parentId, map.id);
    }
  }
  // Joins last, so one can come from any map.
  for (const map of maps) for (const join of map.joins) addLink(graph, join.from ?? map.home, map.id);
  return maps.map((m) => graph.nodes.get(m.id)!);
}

// Lays out the indoor maps around the already-placed areas (lib/areas/place.ts does the overworld).
// Returns the maps' nodes and the full link list (area links + each map's way in and its joins).
function layoutIndoor(areas: Node[], areaLinks: Link[], maps: RoomMap[], config: LayoutConfig) {
  const graph = createGraph();
  areas.forEach((a) => addNode(graph, a));
  areaLinks.forEach((l) => addLink(graph, l.from, l.to));
  const placed = layoutRooms(graph, seeded('layout:indoor'), maps, config);
  return { rooms: placed, links: graph.links };
}

export { layoutIndoor };
