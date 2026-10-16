// Layer 9 — what the area must prove, every run (MAP-V2 area design, "Verification"). Hard violations go to
// `stats.violations` (verify-maps fails on any), soft ones to `stats.warnings`:
//   violations  a door apron or a non-pocket interactable the wilderness cannot walk to (without a tool); a
//               sprite off buildable land or across levels; a roof band over another building's sprite; two
//               footprints closer than the walk gap east, west or south; a wall cell with more than two wall
//               neighbours or in a 2×2 block, an enclosure with no gate; another sprite in the landmark's
//               sightline; a secret pocket reached without the tool, or not reached with it; a region-floor
//               metric the supply layer could not meet (lib/areas/supply.ts)
//   warnings    unplaced slots; clutter not thinner on roads than off them; a square-filling town (more than
//               6% of a 32+ foundation's outer 3-tile band is street, footprint or wall)
import type { Canvas } from './canvas.ts';
import type { Legal } from './legal.ts';
import { fits } from './legal.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Enclosure } from './walls.ts';
import type { Skeleton } from './skeleton.ts';
import { flood, walkableOf } from './reach-area.ts';
import type { Rect } from '../types.ts';

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

interface VerifyInput {
  c: Canvas;
  L: Legal;
  records: StructureRecord[];
  enclosures: Enclosure[];
  sk: Skeleton;
  sight: Uint8Array;
  pocket: Rect | null;
  seeds: number[];
  gap: number;
  unplaced: Record<string, number>;
  supplyShort: Record<string, number>;
  clutter: { on: number; off: number };
}

function verifyArea(v: VerifyInput): { violations: string[]; warnings: string[] } {
  const { c, L, records, enclosures, pocket, seeds, gap } = v;
  const { width: W, height: H } = c.area;
  const violations: string[] = [];
  const warnings: string[] = [];
  const bare = flood(c, walkableOf(c, false), seeds);
  const tool = flood(c, walkableOf(c, true), seeds);
  const cellsOf = (r: Rect) => Array.from({ length: r.width * r.height }, (_, k) => (r.y + Math.floor(k / r.width)) * W + r.x + (k % r.width));
  const inPocket = (x: number, y: number) => !!pocket && x >= pocket.x && y >= pocket.y && x < pocket.x + pocket.width && y < pocket.y + pocket.height;
  const near = (reached: Uint8Array, i: number) => [i - 1, i + 1, i - W, i + W].some((n) => n >= 0 && n < W * H && reached[n]);

  for (const r of records) {
    if (r.door && !cellsOf(r.door.front).some((i) => bare[i])) violations.push(`${r.id} door apron unreachable`);
    // L was built before anything stood: the sprite's tiles were all buildable and one level.
    if (!fits(L, r.sprite)) violations.push(`${r.id} sprite off buildable land or across levels`);
    for (const o of records) {
      if (o === r) continue;
      if (overlap({ x: r.sprite.x, y: r.sprite.y - 1, width: r.sprite.width, height: r.sprite.height + 1 }, o.sprite)) violations.push(`${r.id} roof band over ${o.id}`);
      const f = r.footprint;
      if (overlap({ x: f.x - gap, y: f.y, width: f.width + 2 * gap, height: f.height + gap }, o.footprint)) violations.push(`${r.id} within the walk gap of ${o.id}`);
    }
    if (!r.landmark && cellsOf(r.sprite).some((i) => v.sight[i])) violations.push(`${r.id} stands in the landmark's sightline`);
  }
  for (const it of c.interactables) {
    if (it.soft || inPocket(it.x, it.y)) continue;
    if (!near(bare, it.y * W + it.x)) violations.push(`${it.type} at ${it.x},${it.y} unreachable`);
  }
  if (pocket) {
    const inner = cellsOf({ x: pocket.x + 1, y: pocket.y + 1, width: pocket.width - 2, height: pocket.height - 2 });
    if (inner.some((i) => bare[i])) violations.push('secret pocket reachable without a tool');
    if (!inner.some((i) => tool[i])) violations.push('secret pocket unreachable with a tool');
  }
  for (const e of enclosures) {
    if (!e.gates.length) violations.push(`enclosure at ${e.rect.x},${e.rect.y} has no gate`);
    for (const i of e.cells) {
      const [x, y] = [i % W, Math.floor(i / W)];
      const degree = [i - 1, i + 1, i - W, i + W].filter((n, k) => e.cells.has(n) && (k > 1 || Math.floor(n / W) === y)).length;
      if (degree > 2) violations.push(`wall at ${x},${y} has ${degree} wall neighbours`);
      if (e.cells.has(i + 1) && e.cells.has(i + W) && e.cells.has(i + W + 1) && x + 1 < W) violations.push(`wall 2x2 block at ${x},${y}`);
    }
  }
  for (const [m, n] of Object.entries(v.supplyShort)) violations.push(`supply: ${m} short by ${n} of the tier's region floor`);
  if (Object.keys(v.unplaced).length) warnings.push(`unplaced slots ${Object.keys(v.unplaced).join(', ')}: grow the area's chunks or lower its density`);
  const { on, off } = v.clutter;
  if (on + off >= 6 && on > off) warnings.push(`clutter thicker on roads (${on}) than off them (${off}): a mis-tagged family?`);
  // Organic edge.
  for (const f of c.foundations) {
    if (f.width < 32) continue;
    let band = 0;
    let built = 0;
    const trunk = new Uint8Array(W * H);
    for (const s of v.sk.streets) if (s.trunk) for (let t = s.a; t <= s.b; t++) for (let k = 0; k < s.width; k++) trunk[s.horizontal ? (s.line + k) * W + t : t * W + s.line + k] = 1;
    for (let y = f.y; y < f.y + f.height; y++) {
      for (let x = f.x; x < f.x + f.width; x++) {
        if (Math.min(x - f.x, y - f.y, f.x + f.width - 1 - x, f.y + f.height - 1 - y) >= 3) continue;
        const i = y * W + x;
        band++;
        if ((c.lane[i] && !trunk[i]) || c.solid[i]) built++;
      }
    }
    if (built / band >= 0.06) warnings.push(`foundation at ${f.x},${f.y}: ${((100 * built) / band).toFixed(1)}% of its rim is built (organic edge < 6%)`);
  }
  return { violations: [...new Set(violations)], warnings };
}

export { verifyArea };
