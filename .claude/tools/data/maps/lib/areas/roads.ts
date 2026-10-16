// Layer 6 — the area's own roads: the skeleton painted, tiered by urbanity (MAP-V2 area design, "Roads").
// They never route between areas (each area is standalone); they serve the area's doors, gates and ways in.
// Materials come from the area YAML `roads` weights, filtered by tier (rail-road has no autotile rank, so it
// is not painted):
//   u ≥ 0.7     structured  every street (paved; a segment whose middle is fringe, uLocal < 0.4, in the mixed
//                           material), sidewalks along them where uLocal ≥ 0.5, a 2-wide walk from every door
//   0.35–0.7    mixed       the surviving streets in gravel / dirt road, then each door joined to the nearest
//                           road (60% of them, the landmark always), trunks shared
//   u < 0.35    sprawled    with chance u × 1.5, one wobbly dirt path from the main door to the way in
// Routing (lib/areas/paths.ts walk): free buildable tile 1, under a roof band 1.2, a yard 4, lanes and roads
// already laid cheap; solids, other doors' aprons and ledges are walls.
import { hashAt, seeded } from '../random.ts';
import { noise } from '../biome/noise.ts';
import { MATERIAL_ORDER } from '../config/biomes/index.ts';
import type { Canvas } from './canvas.ts';
import type { Legal } from './legal.ts';
import type { Envelope } from './envelope.ts';
import type { Skeleton } from './skeleton.ts';
import { streetCells } from './skeleton.ts';
import type { LayoutProfile } from './layout.ts';
import type { StructureRecord } from './place-buildings.ts';
import { walk } from './paths.ts';
import type { AreaEntry } from '../config/area-content.ts';

const STRUCTURED = ['paved-road'];
const MIXED = ['gravel-path', 'dirt-road', 'dirt-path'];
const SPRAWLED = ['dirt-path', 'gravel-path'];
const WALK_MAX = 14; // tiles: a door farther than this from any road gets no walk (the landmark always does)

function layRoads(c: Canvas, L: Legal, env: Envelope, sk: Skeleton, profile: LayoutProfile, records: StructureRecord[], entry: AreaEntry) {
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const u = profile.urbanity;
  const rng = seeded(`${id}:roads`);
  const weights = Object.entries(entry.roads ?? {}).filter(([m]) => MATERIAL_ORDER.includes(m));
  const stats = { roadTiles: 0, walks: 0, material: '' };
  if (!weights.length) return stats;
  const pick = (tier: string[]): string | null => {
    const hits = weights.filter(([m]) => tier.includes(m));
    if (!hits.length) return null;
    let r = rng.next() * hits.reduce((s, [, w]) => s + w, 0);
    return hits.find(([, w]) => (r -= w) < 0)?.[0] ?? hits[0][0];
  };
  const fallback = [...weights].sort((a, b) => b[1] - a[1])[0][0];

  const paint = (tiles: Iterable<number>, material: string) => {
    for (const t of tiles) {
      if (t < 0 || t >= W * H || c.solid[t] || c.water[t] || c.objects[t]) continue;
      if (!c.way[t]) stats.roadTiles++;
      c.ground.set(t, material);
      c.way[t] = 1;
    }
  };
  const widen = (path: number[], width: number) => (width > 1 ? path.flatMap((t) => (t % W < W - 1 && open[t + 1] ? [t, t + 1] : [t])) : path);

  // Where a road may go and what it costs.
  const open = new Uint8Array(W * H);
  const step = new Float32Array(W * H).fill(1);
  const yard = new Uint8Array(W * H);
  for (const r of records) {
    if (!r.lot) continue;
    for (let y = r.lot.y; y < r.lot.y + r.lot.height; y++) for (let x = r.lot.x; x < r.lot.x + r.lot.width; x++) yard[y * W + x] = 1;
  }
  for (let i = 0; i < W * H; i++) {
    open[i] = L.buildable[i] && !c.solid[i] ? 1 : 0;
    step[i] = c.lane[i] ? 0.5 : c.visual[i] ? 1.2 : yard[i] ? 4 : 1;
  }
  const shared = new Uint8Array(W * H);
  const doors = records.filter((r) => r.door).sort((a, b) => +b.landmark - +a.landmark);
  // A door's walk starts on its apron's middle, last row; other doors' aprons are off limits.
  const startOf = (r: StructureRecord) => (r.door!.front.y + r.door!.front.height - 1) * W + r.door!.x;
  const withoutOtherFronts = (r: StructureRecord) => {
    const m = Uint8Array.from(open);
    for (const o of doors) {
      if (o === r) continue;
      const f = o.door!.front;
      for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) m[y * W + x] = 0;
    }
    return m;
  };
  const apron = (r: StructureRecord) => Array.from({ length: r.door!.front.height }, (_, k) => (r.door!.front.y + k) * W + r.door!.x);

  if (u >= 0.35) {
    const structured = u >= 0.7;
    const main = (structured ? pick(STRUCTURED) : pick(MIXED)) ?? fallback;
    const side = pick(MIXED) ?? main;
    const walkMaterial = structured ? (pick(['sidewalk']) ?? main) : main;
    stats.material = main;
    for (const s of sk.streets) {
      const cells = streetCells(s, W).filter((i) => L.buildable[i]);
      const mid = cells[cells.length >> 1];
      paint(cells, structured && mid !== undefined && env.uLocal(mid) < 0.4 ? side : main);
      cells.forEach((i) => (shared[i] = 1));
      if (structured && weights.some(([m]) => m === 'sidewalk')) {
        const edge = s.horizontal ? [s.line - 1, s.line + s.width] : [s.line - 1, s.line + s.width];
        const strip: number[] = [];
        for (let t = s.a; t <= s.b; t++) {
          for (const e of edge) {
            const [x, y] = s.horizontal ? [t, e] : [e, t];
            const i = y * W + x;
            if (x >= 0 && y >= 0 && x < W && y < H && open[i] && !c.lane[i] && env.uLocal(i) >= 0.5) strip.push(i);
          }
        }
        paint(strip, 'sidewalk');
      }
    }
    // Ways in, for areas without a street to reach.
    const ends = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) ends[i] = c.way[i] || c.lane[i] ? 1 : 0;
    if (!sk.streets.length) for (const g of env.gates) ends[g.y * W + g.x] = 1;
    for (const r of doors) {
      const path = walk(c, withoutOtherFronts(r), shared, startOf(r), ends, step);
      if (!path || (!r.landmark && path.length > WALK_MAX)) continue; // a far fringe house keeps to the grass
      if (!r.landmark && !structured && rng.next() >= 0.6) continue;
      const tiles = [...apron(r), ...path];
      paint(widen(tiles, 2), walkMaterial);
      tiles.forEach((t) => ((shared[t] = 1), (ends[t] = 1)));
      stats.walks++;
    }
  } else if (doors.length && rng.next() < u * 1.5) {
    // One trail from the main door toward its foundation's way in, wobbled by noise so it winds.
    const material = pick(SPRAWLED) ?? fallback;
    stats.material = material;
    const r = doors[0];
    const fk = Math.max(0, L.foundation[startOf(r)] - 1);
    const g = env.gates[fk];
    const wobble = noise(`${id}:roads:trail`, 2);
    const cost = Float32Array.from(step, (s, i) => s + 1.5 * wobble.fbm((i % W) / 6, Math.floor(i / W) / 6));
    const ends = new Uint8Array(W * H);
    ends[g.y * W + g.x] = 1;
    const path = walk(c, withoutOtherFronts(r), shared, startOf(r), ends, cost);
    if (path) {
      // The trail thins out over its last tiles, fading into the wild (v1 trail-lead).
      const tiles = [...apron(r), ...path].filter((t, k, all) => k < all.length - 3 || hashAt(`${id}:roads:fade`, t, k) < 0.5);
      paint(widen(tiles, 2), material); // 2 wide: a 1-wide ground run has no edge pieces (removeSlivers)
      stats.walks++;
    }
  }
  return stats;
}

export { layRoads };
