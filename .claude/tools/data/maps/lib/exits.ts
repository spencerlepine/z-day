import type { Random } from './random.ts';
import type { Graph, RoomConfig } from './types.ts';
import { homeOf, addLink, areaNeighbors } from './graph.ts';

// Resolves each room's `exits` kinds to real maps, picked with the layout's seeded rng, and links them.
// Every exit stays local: it leads to the room's home area, an area linked to it, or a ground-level
// room of one of those — whatever the seed lays out.
function linkExits(graph: Graph, rng: Random, rooms: RoomConfig[]): void {
  for (const room of rooms) {
    const home = homeOf(room.id);
    const near = areaNeighbors(graph, home);
    for (const kind of room.exits ?? []) {
      addLink(graph, room.id, resolveExit(graph, rng, room, kind, home, near));
    }
  }
}

function resolveExit(graph: Graph, rng: Random, room: RoomConfig, kind: string, home: string, near: string[]): string {
  if (kind === 'home') return home;
  // A lone area has no neighbours; its exits stay home.
  if (!near.length) return home;
  if (kind === 'neighbor') return rng.pick(near);
  if (kind === 'neighbor-building') {
    const buildings = [...graph.nodes.values()].filter((n) => n.storey === 0 && near.includes(homeOf(n.id)));
    // No building next door: come straight up into a neighbouring area instead.
    return buildings.length ? rng.pick(buildings).id : rng.pick(near);
  }
  throw new Error(`exits: ${room.id} has unknown exit kind '${kind}'`);
}

export { linkExits };
