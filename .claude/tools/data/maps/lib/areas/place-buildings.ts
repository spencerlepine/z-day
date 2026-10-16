// Layer 3 — buildings: every slot of the area's YAML gets the best legal spot among scored candidates on the
// skeleton, instead of the first fit (MAP-V2 area design, Steps C–F, "Building record and the two rectangles").
//   order      the landmark first (at the main core, kept in view from the way in), then `anchor` slots, then
//              by footprint area, biggest first; `fill: repeat` re-draws slots by weight until the envelope's
//              density is met
//   candidates street parcels (sprite flush to a lane, door onto it, set back 0–1 tile by a positional roll),
//              Poisson anchors in the sprawled fringe, and every tile once the town has grown to its foundation
//   legal      the sprite all buildable on one level; the footprint inside the envelope, off the lanes, `gap`
//              tiles from every other footprint east, west and south; the sprite clear of every other
//              sprite's visual band and its own band clear of every other sprite (≥ 1 empty row between a
//              roof and the next building's front); the door apron buildable and clear
//   score      pull to the core, alignment with the lanes, an open door front, compact packing, no shadowed
//              front, skyline toward the core, no identical neighbour; ties by a positional hash
//   degrade    not legal anywhere: the envelope grows (E < 1.15, 1.3, 1.5), then opens to the whole
//              foundation, then the slot is skipped and counted in `unplaced`. Never throws on content.
import { hashAt, seeded } from '../random.ts';
import { sheetObject } from './buildings.ts';
import type { SheetObject } from './buildings.ts';
import { fill } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { Sat, fits } from './legal.ts';
import type { Legal } from './legal.ts';
import type { Envelope } from './envelope.ts';
import type { Skeleton } from './skeleton.ts';
import type { LayoutProfile } from './layout.ts';
import type { BuildingSlot, BuildingVariant } from '../config/buildings.ts';
import type { Rect } from '../types.ts';

export interface DoorRecord {
  x: number;
  y: number;
  facing: 's';
  front: Rect; // the 3×2 apron below the door
}

export interface StructureRecord {
  id: string; // `${area.id}:b${n}`
  slot: number;
  variant: BuildingVariant;
  object: SheetObject;
  sprite: Rect; // drawn cells, map-local
  footprint: Rect; // collider cells
  roofRows: number;
  level: number;
  door?: DoorRecord;
  cluster: number;
  landmark: boolean;
  aligned: boolean; // stands on a street parcel
  lot?: Rect; // lib/areas/lots.ts
  decayed?: boolean; // lib/areas/condition.ts: rotted into the second half of the decay pool, or burnt
}

export interface Placement {
  records: StructureRecord[];
  sight: Uint8Array; // the landmark's sightline corridor
  stats: { placed: number; unplaced: Record<string, number>; envGrowth: number; coverage: number; landmark: string | null };
}

interface Shape {
  key: string; // building/facing/height
  variants: BuildingVariant[];
  object: SheetObject;
  height: number;
  model: number; // index of its building among the slot's buildings
}

interface Candidate {
  x: number;
  y: number;
  aligned: number;
}

const STAGES = [1, 1.15, 1.3, 1.5, Infinity]; // envelope thresholds, then the whole foundation
const FAMILIES = /^(churches-|silos-water-tank|radio-|broadcast-transmitter-hall|firestations-)/;

const familyOf = (building: string): string => building.split('-').slice(0, -1).join('-') || building;
const footprintOf = (o: SheetObject, x: number, y: number): Rect => ({ x: x + o.footprint.x, y: y + o.footprint.y, width: o.footprint.width, height: o.footprint.height });
const frontOf = (o: SheetObject, x: number, y: number): Rect | null =>
  o.door ? { x: x + o.door.x - 1, y: y + o.footprint.y + o.footprint.height, width: 3, height: 2 } : null;
const grow = (r: Rect, n: number): Rect => ({ x: r.x - n, y: r.y - n, width: r.width + 2 * n, height: r.height + 2 * n });
const gapBetween = (a: Rect, b: Rect): number =>
  Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height), 0);

function shapesOf(slot: BuildingSlot): Shape[] {
  const byKey = new Map<string, Shape>();
  const models = [...new Set(slot.candidates.map((v) => v.building))];
  for (const v of slot.candidates) {
    const key = `${v.building}/${v.facing}/${v.height}`;
    if (!byKey.has(key)) byKey.set(key, { key, variants: [], object: sheetObject(v.sheet, v.object), height: v.height, model: models.indexOf(v.building) });
    byKey.get(key)!.variants.push(v);
  }
  return [...byKey.values()];
}

// The slot the area treats as its landmark: flagged, named by `layout.landmark`, else the tallest (with a
// bonus for churches, water towers, radio masts, fire stations); none with fewer than 2 slots.
function landmarkOf(slots: BuildingSlot[], shapes: Shape[][], named: string | null): number {
  if (slots.length < 2) return -1;
  const flagged = slots.findIndex((s) => s.landmark);
  if (flagged >= 0) return flagged;
  if (named) {
    const k = slots.findIndex((s) => s.candidates.some((v) => v.building === named));
    if (k >= 0) return k;
  }
  let best = -1;
  let bestKey = -Infinity;
  shapes.forEach((list, k) => {
    const o = list[0].object;
    const key = (o.h + (FAMILIES.test(list[0].variants[0].building) ? 3 : 0)) * 1000 + o.footprint.width * o.footprint.height;
    if (key > bestKey) [bestKey, best] = [key, k];
  });
  return best;
}

function placeBuildings(c: Canvas, L: Legal, env: Envelope, sk: Skeleton, profile: LayoutProfile, slots: BuildingSlot[], gap: number): Placement {
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const shapes = slots.map(shapesOf);
  const records: StructureRecord[] = [];
  const sight = new Uint8Array(W * H);
  const halo = new Uint8Array(W * H); // every footprint grown by the walk gap east, west and south
  const vistaNear = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (sk.vista[i]) fill(c, vistaNear, grow({ x: i % W, y: Math.floor(i / W), width: 1, height: 1 }, 2));
  const sat = {
    solid: new Sat(W, H, c.solid),
    sprite: new Sat(W, H, c.sprite),
    visual: new Sat(W, H, c.visual),
    front: new Sat(W, H, c.front),
    lane: new Sat(W, H, c.lane),
    sight: new Sat(W, H, sight),
    vista: new Sat(W, H, vistaNear),
    halo: new Sat(W, H, halo),
  };
  const envSat = new Map(STAGES.map((t) => [t, new Sat(W, H, t === Infinity ? L.buildable : env.env(t))]));
  const landmark = landmarkOf(slots, shapes, profile.landmark);
  const main = env.attractors[0];

  // Street parcels and Poisson anchors for one shape.
  const candidatesOf = (shape: Shape, open: boolean): Candidate[] => {
    const o = shape.object;
    const fp = o.footprint;
    const facing = shape.variants[0].facing;
    const out = new Map<number, Candidate>();
    const add = (x: number, y: number, aligned: number) => {
      const k = y * W + x;
      if ((out.get(k)?.aligned ?? -1) < aligned) out.set(k, { x, y, aligned });
    };
    for (const s of sk.streets) {
      const j = (t: number) => Math.floor(hashAt(`${id}:setback`, t, s.id) * 2);
      if (s.horizontal && facing === 's') {
        for (let x = s.a - o.w + 2; x <= s.b - 1; x++) add(x, s.line - 3 - j(x) - (fp.y + fp.height - 1), 1);
      } else if (!s.horizontal) {
        for (let y = s.a - o.h + 1; y <= s.b; y++) {
          const west = s.line - 1 - j(y) - fp.x - fp.width; // footprint's east side 2 tiles off the lane
          const east = s.line + s.width + 1 + j(y) - fp.x;
          if (facing === 'e') add(west, y, 1);
          else if (facing === 'w') add(east, y, 1);
          else if (facing === 's') {
            add(west, y, 0.5);
            add(east, y, 0.5);
          }
        }
      }
    }
    for (const p of sk.anchors) add(p.x - fp.x - (fp.width >> 1), p.y - fp.y - (fp.height >> 1), 0);
    if (open) for (const f of c.foundations) for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) add(x, y, 0);
    return [...out.values()];
  };

  const legal = (shape: Shape, x: number, y: number, stage: number, isLandmark: boolean): boolean => {
    const o = shape.object;
    const S = { x, y, width: o.w, height: o.h };
    if (!fits(L, S)) return false;
    const F = footprintOf(o, x, y);
    if (envSat.get(stage)!.sum(F) !== F.width * F.height) return false;
    if (sat.solid.sum({ x: F.x - gap, y: F.y, width: F.width + 2 * gap, height: F.height + gap }) || sat.halo.sum(F)) return false;
    if (sat.visual.sum(S) || sat.sprite.sum({ x, y: y - 1, width: o.w, height: o.h + 1 })) return false;
    if (sat.lane.sum({ x: F.x - 1, y: F.y, width: F.width + 2, height: F.height + 1 })) return false;
    if (sat.front.sum(S)) return false;
    if (!isLandmark && sat.sight.sum(S)) return false;
    if (shape.height >= 2 && sat.vista.sum(S)) return false;
    const fr = frontOf(o, x, y);
    if (fr && (!fits(L, fr) || sat.solid.sum(fr) || L.level[fr.y * W + fr.x] !== L.level[F.y * W + F.x])) return false;
    return true;
  };

  const score = (shape: Shape, cand: Candidate, slot: number, copy: number, isLandmark: boolean, minHeight: number): number => {
    const o = shape.object;
    const { x, y } = cand;
    const F = footprintOf(o, x, y);
    const ci = Math.min(H - 1, F.y + (F.height >> 1)) * W + Math.min(W - 1, F.x + (F.width >> 1));
    const uL = env.uLocal(ci);
    const P = isLandmark && main ? Math.exp(-((Math.hypot(F.x + F.width / 2 - main.x, F.y + F.height / 2 - main.y) / main.R) ** 2)) : env.P[ci];
    // What the door (or the facing side of a facade) looks onto: free ground or a lane.
    const fr = frontOf(o, x, y);
    const facing = shape.variants[0].facing;
    const look = fr
      ? { x: fr.x, y: fr.y, width: 3, height: 4 }
      : facing === 'e'
        ? { x: F.x + F.width, y: F.y, width: 3, height: F.height }
        : facing === 'w'
          ? { x: F.x - 3, y: F.y, width: 3, height: F.height }
          : null;
    let open = 0.5;
    if (look) {
      const n = look.width * look.height;
      const lane = sat.lane.sum(look);
      open = lane ? 1 : Math.max(0, (L.ok.sum(look) - sat.solid.sum(look) - sat.sprite.sum(look)) / n);
    }
    const ring = grow(F, gap + 2);
    const inner = grow(F, gap);
    const packing = Math.min(1, (3 * (sat.solid.sum(ring) - sat.solid.sum(inner))) / Math.max(1, ring.width * ring.height - inner.width * inner.height));
    const shadowed = fr && sat.visual.sum(fr) ? 1 : 0;
    let same = 0;
    const building = shape.variants[0].building;
    for (const r of records) {
      if (gapBetween(r.footprint, F) > 2 * gap + 4) continue;
      if (r.variant.building === building) same += 1;
      else if (familyOf(r.variant.building) === familyOf(building)) same += 0.5;
    }
    const skyline = profile.skyline === 'center' && uL >= 0.35 ? 0.5 * shape.height * P * (isLandmark ? 2 : 1) : -0.3 * (shape.height - minHeight);
    return (
      3 * P +
      2 * uL * cand.aligned -
      uL * (1 - cand.aligned) +
      1.5 * open +
      packing -
      2 * shadowed +
      skyline -
      1.2 * same +
      0.3 * hashAt(`${id}:model:${slot}:${copy}`, shape.model, 0) +
      0.001 * hashAt(`${id}:place:${slot}`, x, y)
    );
  };

  const commit = (slot: number, copy: number, shape: Shape, x: number, y: number, aligned: boolean, isLandmark: boolean) => {
    const o = shape.object;
    const S = { x, y, width: o.w, height: o.h };
    const F = footprintOf(o, x, y);
    const variant = shape.variants[Math.floor(hashAt(`${id}:variant:${slot}`, copy, 0) * shape.variants.length)];
    const fr = frontOf(o, x, y);
    const ci = F.y * W + F.x;
    records.push({
      id: `${id}:b${records.length}`,
      slot,
      variant,
      object: o,
      sprite: S,
      footprint: F,
      roofRows: o.h - F.height,
      level: L.level[ci],
      door: o.door && fr ? { x: x + o.door.x, y: y + o.door.y, facing: 's', front: fr } : undefined,
      cluster: Math.max(0, env.cluster[ci]),
      landmark: isLandmark,
      aligned,
    });
    fill(c, c.solid, F);
    fill(c, halo, { x: F.x - gap, y: F.y, width: F.width + 2 * gap, height: F.height + gap });
    sat.halo.update(halo);
    fill(c, c.sprite, S);
    fill(c, c.visual, { x, y: y - 1, width: o.w, height: o.h + 1 });
    if (fr) fill(c, c.front, fr);
    sat.solid.update(c.solid);
    sat.sprite.update(c.sprite);
    sat.visual.update(c.visual);
    sat.front.update(c.front);
  };

  // One copy of a slot at a stage: the best legal candidate over every shape; false if none.
  const tryPlace = (slot: number, copy: number, stage: number): boolean => {
    const isLandmark = slot === landmark && copy === 0;
    const minHeight = Math.min(...shapes[slot].map((s) => s.height));
    let best: { shape: Shape; cand: Candidate; s: number } | null = null;
    for (const shape of shapes[slot]) {
      for (const cand of candidatesOf(shape, stage === Infinity)) {
        if (!legal(shape, cand.x, cand.y, stage, isLandmark)) continue;
        const s = score(shape, cand, slot, copy, isLandmark, minHeight);
        if (!best || s > best.s) best = { shape, cand, s };
      }
    }
    if (!best) return false;
    commit(slot, copy, best.shape, best.cand.x, best.cand.y, best.cand.aligned >= 1, isLandmark);
    if (isLandmark && records.length === 1) traceSightline(records[0]); // a landmark placed late has no clear view to keep
    return true;
  };

  // The landmark's sightline: a 3-wide corridor from the arrival to its sprite's centre, kept clear of every
  // other building sprite.
  const traceSightline = (r: StructureRecord) => {
    const from = sk.arrival ?? env.gates[0];
    if (!from) return;
    const [tx, ty] = [r.sprite.x + (r.sprite.width >> 1), r.sprite.y + (r.sprite.height >> 1)];
    const steps = Math.max(Math.abs(tx - from.x), Math.abs(ty - from.y));
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(from.x + ((tx - from.x) * s) / Math.max(1, steps));
      const y = Math.round(from.y + ((ty - from.y) * s) / Math.max(1, steps));
      fill(c, sight, { x: x - 1, y: y - 1, width: 3, height: 3 });
    }
    fill(c, sight, r.sprite, 0);
    sat.sight.update(sight);
  };

  // Step C: the order.
  const rng = seeded(`${id}:buildings`);
  const tieBreak = slots.map(() => rng.next());
  const area = (k: number) => Math.max(...shapes[k].map((s) => s.object.footprint.width * s.object.footprint.height));
  const order = slots
    .map((_, k) => k)
    .sort((a, b) => +(b === landmark) - +(a === landmark) || +slots[b].anchor - +slots[a].anchor || area(b) - area(a) || tieBreak[a] - tieBreak[b]);

  const copies = slots.map(() => 0);
  const unplaced = new Map<number, number>();
  let envGrowth = 0;
  // Steps D/E: every slot once, growing the envelope for the ones that do not fit.
  let pending = order.slice();
  for (const [s, stage] of STAGES.entries()) {
    pending = pending.filter((k) => {
      if (!tryPlace(k, copies[k], stage)) return true;
      copies[k]++;
      envGrowth = Math.max(envGrowth, s);
      return false;
    });
    if (!pending.length) break;
  }
  for (const k of pending) unplaced.set(k, 1);

  // fill: repeat — draw slots by weight until the envelope's footprint density is met.
  const envCells = env.env(1).reduce((n, v) => n + v, 0);
  const covered = () => records.reduce((n, r) => n + r.footprint.width * r.footprint.height, 0);
  if (profile.fill === 'repeat' && slots.length) {
    const drawRng = seeded(`${id}:buildings:repeat`);
    let misses = 0;
    for (let n = 0; n < slots.length * 3 && misses < 3 && covered() < profile.density * envCells; n++) {
      const open = slots.map((s, k) => (s.max !== null && copies[k] >= s.max ? 0 : s.weight));
      const total = open.reduce((a, b) => a + b, 0);
      if (!total) break;
      let r = drawRng.next() * total;
      const k = open.findIndex((w) => (r -= w) < 0);
      if (tryPlace(k, copies[k], 1) || tryPlace(k, copies[k], 1.15)) {
        copies[k]++;
        misses = 0;
      } else misses++;
    }
  }

  const name = (k: number) => `${k}:${shapes[k][0].variants[0].building}`;
  return {
    records,
    sight,
    stats: {
      placed: records.length,
      unplaced: Object.fromEntries([...unplaced].map(([k, n]) => [name(k), n])),
      envGrowth,
      coverage: +(covered() / Math.max(1, envCells)).toFixed(3),
      landmark: landmark >= 0 ? name(landmark) : null,
    },
  };
}

export { placeBuildings, footprintOf, grow, gapBetween, familyOf };
