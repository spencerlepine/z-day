// Layer 3b — the condition pass: after placement, a building may swap its condition for another variant of
// the same model, facing and height, only when that variant has the same sprite size and footprint (nothing
// moves; hitboxes, lots and walls stay valid). Never a `fortified-*` building (a story choice).
//   decay  d = strength × smoothstep(0.3, 1, E) + 0.35 × (fbm − 0.5) at the footprint's centre: a clean core,
//          a run-down fringe, patches of rot anywhere. d < 0.25 keeps the rolled condition; above, the pool
//          entry at (d − 0.25) / 0.75 of the way along. A slot listing several conditions filters the pool
//          to them; a building in the second half of the pool counts as `decayed` (its yard overgrows).
//   fire   per cluster, with `fire.chance`: a seed building between core and edge (0.4 < E < 0.9); every
//          building within `radius` of it burns (collapses, p = 0.3, within half of it). A burnt variant
//          may have no door: the record drops its door. The landmark never burns (it holds the room door).
import { seeded } from '../random.ts';
import { noise, smoothstep } from '../biome/noise.ts';
import { BUILDINGS } from '../config/buildings.ts';
import type { BuildingSlot } from '../config/buildings.ts';
import { sheetObject } from './buildings.ts';
import type { Canvas } from './canvas.ts';
import type { Envelope } from './envelope.ts';
import type { LayoutProfile } from './layout.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Point } from '../types.ts';

const centreOf = (r: StructureRecord) => ({ x: r.footprint.x + (r.footprint.width >> 1), y: r.footprint.y + (r.footprint.height >> 1) });
const sameRect = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// Swaps the record to `condition` if a same-size variant exists; true if it did.
function swap(r: StructureRecord, condition: string): boolean {
  if (r.variant.condition === condition) return true;
  const v = (BUILDINGS.get(r.variant.building) ?? []).find((o) => o.facing === r.variant.facing && o.height === r.variant.height && o.condition === condition);
  if (!v) return false;
  const o = sheetObject(v.sheet, v.object);
  if (o.w !== r.object.w || o.h !== r.object.h || !sameRect(o.footprint, r.object.footprint)) return false;
  if (r.door && (!o.door || o.door.x !== r.object.door?.x || o.door.y !== r.object.door?.y)) r.door = undefined;
  r.variant = v;
  r.object = o;
  return true;
}

function applyConditions(c: Canvas, env: Envelope, profile: LayoutProfile, slots: BuildingSlot[], records: StructureRecord[]) {
  const W = c.area.width;
  const id = c.area.id;
  const rot = noise(`${id}:decay`, 3);
  const stats = { decayed: 0, burnt: 0, swapsMissed: 0 };
  const fires: { at: Point; radius: number }[] = [];
  for (const r of records) {
    if (r.variant.condition.startsWith('fortified')) continue;
    const p = centreOf(r);
    const E = Math.min(2, env.E[p.y * W + p.x]);
    const d = profile.decay.strength * smoothstep(Math.max(0, Math.min(1, (E - 0.3) / 0.7))) + 0.35 * (rot.fbm(p.x / 14, p.y / 14) - 0.5);
    const listed = slots[r.slot]?.conditions ?? [];
    const pool = listed.length > 1 ? profile.decay.pool.filter((k) => listed.includes(k)) : profile.decay.pool;
    if (d < 0.25 || !pool.length) continue;
    const k = Math.min(pool.length - 1, Math.floor(((d - 0.25) / 0.75) * pool.length));
    if (swap(r, pool[k])) {
      stats.decayed++;
      r.decayed = k >= pool.length / 2;
    } else stats.swapsMissed++;
  }
  const rng = seeded(`${id}:fire`);
  env.attractors.forEach((_, n) => {
    if (rng.next() >= profile.fire.chance) return;
    const candidates = records.filter((r) => r.cluster === n && !r.landmark && !r.variant.condition.startsWith('fortified')).filter((r) => {
      const p = centreOf(r);
      const E = env.E[p.y * W + p.x];
      return E > 0.4 && E < 0.9;
    });
    if (!candidates.length) return;
    const seed = candidates[Math.floor(rng.next() * candidates.length)];
    const radius = rng.int(profile.fire.radius[0], profile.fire.radius[1]);
    const at = centreOf(seed);
    fires.push({ at, radius });
    for (const r of records) {
      if (r.landmark || r.variant.condition.startsWith('fortified')) continue;
      const p = centreOf(r);
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d > radius) continue;
      const collapse = d <= radius / 2 && rng.next() < 0.3;
      if (swap(r, collapse ? 'collapsed' : 'burnt') || (collapse && swap(r, 'burnt'))) {
        stats.burnt++;
        r.decayed = true;
      }
    }
  });
  return { fires, stats };
}

export { applyConditions };
