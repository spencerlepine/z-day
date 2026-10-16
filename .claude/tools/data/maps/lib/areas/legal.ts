// Layer 1 — the legality grid: per map-local tile, whether anything man-made may stand there (inside a
// foundation, on land, no liquid, no ledge/cliff/tree art, no stair, not kept clear for a world road, not in
// a paved zone) and its ledge level. Every multi-cell test (a sprite, a wall run, a patch, a prop) is "all
// cells buildable AND one level", answered in O(1) by summed-area tables (Sat), so the building scorer can
// afford thousands of candidates.
import type { Canvas } from './canvas.ts';
import type { Rect } from '../types.ts';

// A summed-area table over a per-tile mask (or value): sum(r) is the total over a rect, 0 off the map.
export class Sat {
  readonly w: number;
  readonly h: number;
  private t: Float64Array;
  constructor(w: number, h: number, values: ArrayLike<number>) {
    this.w = w;
    this.h = h;
    this.t = new Float64Array((w + 1) * (h + 1));
    this.update(values);
  }
  update(values: ArrayLike<number>): void {
    const { w, h, t } = this;
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += values[y * w + x];
        t[(y + 1) * (w + 1) + x + 1] = t[y * (w + 1) + x + 1] + row;
      }
    }
  }
  sum(r: Rect): number {
    const x0 = Math.max(0, r.x);
    const y0 = Math.max(0, r.y);
    const x1 = Math.min(this.w, r.x + r.width);
    const y1 = Math.min(this.h, r.y + r.height);
    if (x1 <= x0 || y1 <= y0) return 0;
    const W = this.w + 1;
    return this.t[y1 * W + x1] - this.t[y0 * W + x1] - this.t[y1 * W + x0] + this.t[y0 * W + x0];
  }
}

export interface Legal {
  w: number;
  h: number;
  buildable: Uint8Array;
  foundation: Int16Array; // 1 + index of the foundation holding the tile, else 0
  level: Int16Array;
  ok: Sat; // over buildable
  lv: Sat; // over level
  lv2: Sat; // over level²
}

function buildLegal(c: Canvas): Legal {
  const { width: w, height: h } = c.area;
  const buildable = new Uint8Array(w * h);
  const foundation = new Int16Array(w * h);
  const level = Int16Array.from(c.terrain.level);
  c.foundations.forEach((f, k) => {
    for (let y = Math.max(0, f.y); y < Math.min(h, f.y + f.height); y++) {
      for (let x = Math.max(0, f.x); x < Math.min(w, f.x + f.width); x++) foundation[y * w + x] ||= k + 1;
    }
  });
  for (let i = 0; i < w * h; i++) {
    buildable[i] =
      foundation[i] && !c.terrain.floor[i] && !c.water[i] && !c.objects[i] && !c.decor[i] && !c.terrain.stair[i] && !c.reserved[i] && !c.zone[i] && !c.structures[i] ? 1 : 0;
  }
  const sq = Float64Array.from(level, (v) => v * v);
  return { w, h, buildable, foundation, level, ok: new Sat(w, h, buildable), lv: new Sat(w, h, level), lv2: new Sat(w, h, sq) };
}

// True if every tile of `r` is buildable and all on one level.
function fits(L: Legal, r: Rect): boolean {
  if (r.x < 0 || r.y < 0 || r.x + r.width > L.w || r.y + r.height > L.h) return false;
  const n = r.width * r.height;
  if (L.ok.sum(r) !== n) return false;
  const s = L.lv.sum(r);
  const s2 = L.lv2.sum(r);
  return s2 * n === s * s; // variance 0
}

export { buildLegal, fits };
