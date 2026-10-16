// Layer 0 — the layout profile: how built-up an area is and how it fills its foundations, from the area's
// `layout` block (content/data/world/areas/_common.yaml), every missing key derived from the rest of its
// entry so an area without one still lays out sensibly:
//   urbanity  0 sprawled/rural … 1 structured grid: the share of paved road, sidewalk and rail among its
//             `roads` weights, clamped to [0.1, 0.9], +0.1 when its walls are concrete or brick
//   clusters  settlement cores rolled per area: [1, foundations]
//   density   footprint share of the envelope the placer aims for: 0.35 + 0.25 × urbanity
//   fill      repeat (cycle the slots by weight until the density is met) with ≤ 4 slots, else once
//   lot       yard margins round a footprint, lerped from rural {3,2,1} to urban {2,1,1}
import type { AreaEntry, LayoutSpec } from '../config/area-content.ts';

export interface LayoutProfile {
  urbanity: number;
  clusters: [number, number];
  density: number;
  fill: 'repeat' | 'once';
  lot: { front: number; side: number; back: number };
  skyline: 'center' | 'flat';
  envelope: { warp: number; stretch: number; ragged: number; fill: number };
  landmark: string | null;
  decay: { strength: number; pool: string[] };
  fire: { chance: number; radius: [number, number] };
  secret: { types: Record<string, number>; count: [number, number] };
}

const URBAN_ROADS = ['paved-road', 'sidewalk', 'rail-road'];
const DECAY_POOL = ['abandoned-1', 'abandoned-2', 'mossy-1', 'mossy-2', 'damaged'];
const SECRET = { types: { metal_crate: 2, supply_crate_stack: 1, wooden_chest: 1 }, count: [2, 3] as [number, number] };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function layoutOf(entry: AreaEntry, foundations: number): LayoutProfile {
  const spec: LayoutSpec = entry.layout ?? {};
  const roads = Object.entries(entry.roads ?? {});
  const total = roads.reduce((s, [, w]) => s + w, 0);
  const urban = roads.filter(([k]) => URBAN_ROADS.includes(k)).reduce((s, [, w]) => s + w, 0);
  const hard = Object.keys(entry.walls?.materials ?? {}).some((m) => m === 'concrete' || m === 'brick');
  const urbanity = clamp(spec.urbanity ?? clamp(total ? urban / total : 0, 0.1, 0.9) + (hard ? 0.1 : 0), 0, 1);
  const u = urbanity;
  return {
    urbanity,
    clusters: spec.clusters ?? [1, Math.max(1, foundations)],
    density: spec.density ?? 0.35 + 0.25 * u,
    fill: spec.fill ?? (entry.buildings.length <= 4 ? 'repeat' : 'once'),
    lot: spec.lot ?? { front: Math.round(lerp(3, 2, u)), side: Math.round(lerp(2, 1, u)), back: 1 },
    skyline: spec.skyline ?? 'center',
    envelope: { warp: 0.9, stretch: 0.8, ragged: 0.25, fill: 0.75, ...spec.envelope },
    landmark: spec.landmark ?? null,
    decay: spec.decay ?? { strength: 0.5, pool: DECAY_POOL },
    fire: spec.fire ?? { chance: 0.35, radius: [5, 9] },
    secret: spec.secret ?? SECRET,
  };
}

export { layoutOf, clamp, lerp };
