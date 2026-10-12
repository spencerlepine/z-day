// The lanes forests keep open: for every link, the strip from each area's middle toward its neighbour's, out
// past the border (the line lib/transitions.ts lays its exit zones along). Radiating from the middle, they join,
// so a player in the middle can reach every exit however thick the woods round it.
import { TRANSITIONS as T } from '../config/transitions.ts';
import type { Grid, Link, Node } from '../types.ts';

const MARGIN = 2; // tiles kept clear either side of the exit strip
const PAST = 4; // tiles past the border

function laneMask(grid: Grid, areas: Node[], links: Link[]): Uint8Array {
  const mask = new Uint8Array(grid.width * grid.height);
  const byId = new Map(areas.map((a) => [a.id, a]));
  const r = T.width / 2 + MARGIN;
  const lane = (from: Node, to: Node) => {
    const [cx, cy] = [from.x + from.width / 2, from.y + from.height / 2];
    const len = Math.hypot(to.x + to.width / 2 - cx, to.y + to.height / 2 - cy) || 1;
    const [ux, uy] = [(to.x + to.width / 2 - cx) / len, (to.y + to.height / 2 - cy) / len];
    const reach = Math.min(from.width / 2 / Math.max(Math.abs(ux), 1e-6), from.height / 2 / Math.max(Math.abs(uy), 1e-6)) + PAST;
    for (let t = 0; t <= reach; t += 0.5) {
      const [px, py] = [cx + ux * t - grid.x, cy + uy * t - grid.y];
      for (let y = Math.max(0, Math.floor(py - r)); y <= Math.min(grid.height - 1, Math.ceil(py + r)); y++) {
        for (let x = Math.max(0, Math.floor(px - r)); x <= Math.min(grid.width - 1, Math.ceil(px + r)); x++) {
          if ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= r * r) mask[y * grid.width + x] = 1;
        }
      }
    }
  };
  for (const { from, to } of links) {
    const [a, b] = [byId.get(from), byId.get(to)];
    if (a && b) {
      lane(a, b);
      lane(b, a);
    }
  }
  return mask;
}

export { laneMask };
