import type { Random } from './random.ts';
import type { AreaConfig, Graph, Node, Point, Rect, RoomConfig } from './types.ts';
import { seeded } from './random.ts';
import { overlaps } from './world.ts';
import { center, createGraph, addNode, addLink, canPlace } from './graph.ts';
import { linkExits } from './exits.ts';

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

// `001-001-001_room` → 2. Overworld ids have one segment, depth 0.
const depthOf = (id: string): number => id.split('_')[0].split('-').length - 1;
const planeOf = (depth: number): string => (depth === 0 ? 'overworld' : `indoor:${depth}`);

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

// Overworld: each area without `x`/`y` goes off a random earlier area and links to it, so the overworld
// grows as a tree out from the fixed areas.
function layoutOverworld(graph: Graph, rng: Random, areas: AreaConfig[], config: LayoutConfig): Node[] {
  const placed = areas.filter((a) => a.x !== undefined).map((a) => ({ ...a, plane: 'overworld' })) as Node[];
  if (!placed.length) throw new Error('layout needs at least one area with a fixed x/y');
  placed.forEach((a) => addNode(graph, a));

  for (const area of areas.filter((a) => a.x === undefined)) {
    const spot = place(graph, { ...area, plane: 'overworld' }, config.attempts, () => {
      const anchor = rng.pick(placed);
      return { ...sideSpot(rng, anchor, area, gapFor(rng, config)), from: anchor.id };
    }, true);
    placed.push(spot);
  }
  return areas.map((a) => graph.nodes.get(a.id)!);
}

// Indoor: each depth is its own plane. A `door` room starts a cluster near the center of what it is
// entered from (widening the search if crowded) and links to it across planes; a `link` room goes off
// a side of its same-level neighbour and links to it on the plane. `exits` add doors out (lib/exits.ts).
// Indoor positions are best-effort, for the preview only: rooms may overlap when crowded, as their
// x/y means nothing in the game.
function layoutRooms(graph: Graph, rng: Random, rooms: RoomConfig[], config: LayoutConfig): Node[] {
  for (const room of rooms) {
    const depth = depthOf(room.id);
    const parentId = room.door ?? room.link;
    const parent = graph.nodes.get(parentId!);
    if (!parent) throw new Error(`layout: ${room.id} is listed before ${parentId}`);
    const expected = room.door ? depthOf(parentId!) + 1 : depthOf(parentId!);
    if (depth !== expected) throw new Error(`layout: ${room.id} should be depth ${expected} under ${parentId}`);

    const area = { ...room, indoor: true, depth, plane: planeOf(depth) };
    if (room.door) {
      place(graph, area, config.attempts, (i) => nearSpot(rng, parent, area, config.indoor.entryJitter + i), false);
      addLink(graph, parentId!, room.id);
    } else {
      place(graph, area, config.attempts, () => ({ ...sideSpot(rng, parent, area, gapFor(rng, config.indoor)), from: parentId }), false);
    }
  }
  linkExits(graph, seeded('layout:exits'), rooms); // last, so an exit can lead to any room
  return rooms.map((r) => graph.nodes.get(r.id)!);
}

// Lays out the overworld, then the indoor rooms, each from its own seeded stream (lib/random.ts).
function layoutWorld(areas: AreaConfig[], rooms: RoomConfig[], config: LayoutConfig) {
  const graph = createGraph();
  return {
    areas: layoutOverworld(graph, seeded('layout:overworld'), areas, config),
    rooms: layoutRooms(graph, seeded('layout:indoor'), rooms, config),
    graph,
  };
}

export { layoutWorld };
