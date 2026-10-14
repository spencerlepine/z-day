import type { Graph, Link, Node, Plane, Point, Rect } from './types.ts';

// World graph: every overworld area and indoor room is a node, every link a straight line between two
// centers. Nodes sit on a plane — 'overworld', or 'indoor:<depth>' — and geometry only matters within
// one: there, links never cross each other or pass through a third node. A link between planes (a
// door into a room, a hatch down a level) has no geometry.

type Segment = [Point, Point];

const center = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

function createGraph(): Graph {
  return { nodes: new Map(), links: [] };
}

function addNode(graph: Graph, area: Node): void {
  graph.nodes.set(area.id, area);
}

function addLink(graph: Graph, from: string, to: string): void {
  graph.links.push({ from, to });
}

function neighbors(graph: Graph, id: string): string[] {
  return graph.links.filter((l) => l.from === id || l.to === id).map((l) => (l.from === id ? l.to : l.from));
}

// The overworld area a map belongs to: its id's first segment (`004-002-001_room` → `004_overworld`).
const homeOf = (id: string): string => `${id.split(/[-_]/)[0]}_overworld`;

// Overworld areas one overworld link away from `areaId`.
function areaNeighbors(graph: Graph, areaId: string): string[] {
  return neighbors(graph, areaId).filter((id) => graph.nodes.get(id)!.plane === 'overworld');
}

const planeLinks = (graph: Graph, plane: Plane): Link[] =>
  graph.links.filter((l) => graph.nodes.get(l.from)!.plane === plane && graph.nodes.get(l.to)!.plane === plane);

function linkSegment(graph: Graph, link: Link): Segment {
  return [center(graph.nodes.get(link.from)!), center(graph.nodes.get(link.to)!)];
}

// Sign of the turn a → b → c: 1 left, -1 right, 0 collinear.
function orient(a: Point, b: Point, c: Point): number {
  return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
}

function onSegment(a: Point, b: Point, p: Point): boolean {
  return Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
}

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

// True if segments [a,b] and [c,d] touch anywhere other than one shared endpoint.
function segmentsCross([a, b]: Segment, [c, d]: Segment): boolean {
  const shared = [a, b].some((p) => samePoint(p, c) || samePoint(p, d));
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 === 0 && o2 === 0) {
    // collinear: crossing if they share more than an endpoint
    const overlap = [c, d].filter((p) => onSegment(a, b, p)).length + [a, b].filter((p) => onSegment(c, d, p)).length;
    return shared ? overlap > 2 : overlap > 0;
  }
  if (shared) return false;
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSegment(a, b, c)) || (o2 === 0 && onSegment(a, b, d)) || (o3 === 0 && onSegment(c, d, a)) || (o4 === 0 && onSegment(c, d, b));
}

// True if segment [a,b] passes through the rect's interior (running along its edge does not count).
function segmentHitsRect([a, b]: Segment, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const clips = [
    [-dx, a.x - r.x],
    [dx, r.x + r.width - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.height - a.y],
  ];
  for (const [p, q] of clips) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return true;
}

// Whether the not-yet-added `area` fits its plane: no link there runs through it, and its link from
// `fromId` (same plane; null for none) crosses no link and no third node.
function canPlace(graph: Graph, area: Node, fromId: string | null | undefined): boolean {
  const links = planeLinks(graph, area.plane);
  if (links.some((l) => segmentHitsRect(linkSegment(graph, l), area))) return false;
  if (!fromId) return true;
  const seg: Segment = [center(graph.nodes.get(fromId)!), center(area)];
  if (links.some((l) => segmentsCross(seg, linkSegment(graph, l)))) return false;
  for (const node of graph.nodes.values()) {
    if (node.plane === area.plane && node.id !== fromId && segmentHitsRect(seg, node)) return false;
  }
  return true;
}

export { center, homeOf, createGraph, addNode, addLink, neighbors, areaNeighbors, linkSegment, canPlace };
