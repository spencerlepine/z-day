// Layer 4 — lots: every building's yard, its footprint grown by `layout.lot` (front to the south, side east
// and west, back to the north under its roof rows), clipped to its foundation, cut off the lanes, and split
// half-way toward any neighbouring lot. Lots are the unit walls, patches and `compound` / `pen` prop sites
// work on.
import type { Canvas } from './canvas.ts';
import type { LayoutProfile } from './layout.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Rect } from '../types.ts';

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const overlaps = (a: Rect, b: Rect) => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

function buildLots(c: Canvas, records: StructureRecord[], profile: LayoutProfile): void {
  const W = c.area.width;
  const { front, side, back } = profile.lot;
  for (const r of records) {
    const fp = r.footprint;
    const f = c.foundations.find((q) => fp.x >= q.x && fp.y >= q.y && right(fp) <= right(q) && bottom(fp) <= bottom(q)) ?? c.area;
    const depth = (r.door ? r.door.front.height : 0) + front;
    const x0 = Math.max(f.x, fp.x - side);
    const y0 = Math.max(f.y, fp.y - back);
    r.lot = { x: x0, y: y0, width: Math.min(right(f), right(fp) + side) - x0, height: Math.min(bottom(f), bottom(fp) + depth) - y0 };
  }
  // Half-way to the neighbours: split along the axis the footprints are apart on.
  for (const a of records) {
    for (const b of records) {
      if (a === b || !overlaps(a.lot!, b.lot!)) continue;
      const [fa, fb] = [a.footprint, b.footprint];
      const la = a.lot!;
      if (right(fa) <= fb.x || right(fb) <= fa.x) {
        const mid = right(fa) <= fb.x ? Math.floor((right(fa) + fb.x) / 2) : Math.ceil((right(fb) + fa.x) / 2);
        if (right(fa) <= fb.x) la.width = Math.max(fa.width, Math.min(right(la), mid) - la.x);
        else {
          const nx = Math.max(la.x, mid);
          la.width = right(la) - nx;
          la.x = nx;
        }
      } else {
        const mid = bottom(fa) <= fb.y ? Math.floor((bottom(fa) + fb.y) / 2) : Math.ceil((bottom(fb) + fa.y) / 2);
        if (bottom(fa) <= fb.y) la.height = Math.max(fa.height, Math.min(bottom(la), mid) - la.y);
        else {
          const ny = Math.max(la.y, mid);
          la.height = bottom(la) - ny;
          la.y = ny;
        }
      }
    }
  }
  // Off the lanes: pull each side in past any lane tile on it, never into the footprint.
  const laneOn = (r: Rect) => {
    for (let y = r.y; y < bottom(r); y++) for (let x = r.x; x < right(r); x++) if (c.lane[y * W + x]) return true;
    return false;
  };
  for (const r of records) {
    const l = r.lot!;
    const fp = r.footprint;
    while (l.y + l.height > bottom(fp) && laneOn({ x: l.x, y: bottom(l) - 1, width: l.width, height: 1 })) l.height--;
    while (l.y < fp.y && laneOn({ x: l.x, y: l.y, width: l.width, height: 1 })) [l.y, l.height] = [l.y + 1, l.height - 1];
    while (l.x < fp.x && laneOn({ x: l.x, y: l.y, width: 1, height: l.height })) [l.x, l.width] = [l.x + 1, l.width - 1];
    while (right(l) > right(fp) && laneOn({ x: right(l) - 1, y: l.y, width: 1, height: l.height })) l.width--;
  }
}

export { buildLots, overlaps, right, bottom };
