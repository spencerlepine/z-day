// Layer 7 — terrain patches: man-made ground (gravel, packed dirt, bare dirt) laid over the biome round what
// the area built, never from free noise, so every patch belongs to something (MAP-V2 area design, "Terrain
// Patches"). Owners and their seed masks:
//   apron     a building's footprint grown a tile east, west and south (chance 0.4)
//   compound  a walled enclosure's whole rect
//   yard      a lot (chance 0.4 rural, 0.25 otherwise: a town's yards stay mostly green)
//   ash       a fire's seed (lib/areas/condition.ts), radius 3
// Each owner rolls a shape (rect, oval, blob) and its cluster rolls the material by urbanity (and sand for a
// desert). The masks of one material are then shaped as v1's ground overlay was: positional jitter of the
// edge, two majority smoothings, blobs under 4 tiles erased, a 1-tile gap between different materials, and a
// compound floor's outer rim nibbled (twice as much round decayed buildings). Only on buildable foundation
// tiles off the roads; painted into the planned ground (lib/areas/ground.ts).
import { hashAt, seeded } from '../random.ts';
import { groundMaterialOf } from '../tiles.ts';
import type { Canvas } from './canvas.ts';
import type { Legal } from './legal.ts';
import type { LayoutProfile } from './layout.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Enclosure } from './walls.ts';
import type { Point, Rect } from '../types.ts';

type Shape = 'rect' | 'oval' | 'blob';

function materialFor(u: number, sandy: boolean, roll: number): string {
  if (sandy) return roll < 0.5 ? 'gravel' : 'sand';
  if (u >= 0.7) return roll < 0.6 ? 'gravel' : 'packed-dirt';
  if (u >= 0.35) return roll < 0.65 ? 'gravel' : 'dirt';
  return roll < 0.8 ? 'dirt' : 'forest-floor';
}

function layPatches(c: Canvas, L: Legal, profile: LayoutProfile, records: StructureRecord[], enclosures: Enclosure[], fires: { at: Point; radius: number }[]) {
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const rng = seeded(`${id}:patches`);
  const u = profile.urbanity;
  // A desert foundation (mostly sand underfoot) keeps to gravel and sand.
  let sand = 0;
  let land = 0;
  for (let i = 0; i < W * H; i++) {
    if (!L.foundation[i]) continue;
    land++;
    if (groundMaterialOf(c.over[i] || c.under[i] || c.base[i]) === 'sand') sand++;
  }
  const sandy = land > 0 && sand / land > 0.4;
  const byCluster = new Map<number, string>();
  const materialOf = (cluster: number) => {
    if (!byCluster.has(cluster)) byCluster.set(cluster, materialFor(u, sandy, rng.next()));
    return byCluster.get(cluster)!;
  };
  const mask = new Map<string, Uint8Array>();
  const rim = new Uint8Array(W * H); // compound floors' outer two tiles, for wear
  const worn = new Uint8Array(W * H); // round decayed buildings: worn twice as much
  const add = (material: string, r: Rect, shape: Shape) => {
    if (!mask.has(material)) mask.set(material, new Uint8Array(W * H));
    const m = mask.get(material)!;
    const [cx, cy, rx, ry] = [r.x + r.width / 2, r.y + r.height / 2, (r.width / 2) * 1.15, (r.height / 2) * 1.15];
    for (let y = Math.max(0, r.y); y < Math.min(H, r.y + r.height); y++) {
      for (let x = Math.max(0, r.x); x < Math.min(W, r.x + r.width); x++) {
        if (shape === 'oval' && ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
        m[y * W + x] = 1;
      }
    }
  };
  const shape = (): Shape => (['rect', 'oval', 'blob'] as Shape[])[Math.floor(rng.next() * 3)];
  const yardChance = u >= 0.35 ? 0.25 : 0.4;
  for (const r of records) {
    const material = materialOf(r.cluster);
    const fp = r.footprint;
    if (rng.next() < 0.4) add(material, { x: fp.x - 1, y: fp.y, width: fp.width + 2, height: fp.height + 1 }, shape());
    if (r.lot && rng.next() < yardChance) add(material, r.lot, shape());
    if (r.decayed && r.lot) for (let y = r.lot.y; y < r.lot.y + r.lot.height; y++) worn.fill(1, y * W + r.lot.x, y * W + r.lot.x + r.lot.width);
  }
  for (const e of enclosures) {
    if (e.kind !== 'compound') continue;
    add(materialOf(e.members[0].cluster), e.rect, 'rect');
    for (let y = e.rect.y; y < e.rect.y + e.rect.height; y++) {
      for (let x = e.rect.x; x < e.rect.x + e.rect.width; x++) {
        const edge = Math.min(x - e.rect.x, y - e.rect.y, e.rect.x + e.rect.width - 1 - x, e.rect.y + e.rect.height - 1 - y);
        if (edge >= 0 && edge < 2) rim[y * W + x] = 1;
      }
    }
  }
  for (const f of fires) add('ash', { x: f.at.x - 3, y: f.at.y - 3, width: 7, height: 7 }, 'oval');

  const allowed = (i: number) => L.buildable[i] === 1 && !c.way[i] && !c.lane[i];
  const n8 = (m: Uint8Array, x: number, y: number) => {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) k += m[(y + dy) * W + x + dx];
    return k;
  };
  let tiles = 0;
  const shaped = new Map<string, Uint8Array>();
  for (const [material, m0] of mask) {
    let m = m0;
    // Jitter the edge: erode where the hash is low, grow where it is high and the cell has company.
    const salt = `${id}:patch:${material}`;
    const j = Uint8Array.from(m);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const k = n8(m, x, y);
        if (k === 0 || k === 8) continue;
        const v = hashAt(salt, x, y) * 2 - 1;
        if (m[i] && v < -0.4) j[i] = 0;
        else if (!m[i] && v > 0.4 && k >= 3) j[i] = 1;
      }
    }
    m = j;
    for (let pass = 0; pass < 2; pass++) {
      const s = Uint8Array.from(m);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) s[y * W + x] = n8(m, x, y) + m[y * W + x] >= 5 ? 1 : 0;
      m = s;
    }
    // Wear: compound rims nibbled (0.33, doubled round decayed buildings).
    for (let i = 0; i < W * H; i++) if (m[i] && rim[i] && hashAt(`${id}:wear`, i % W, Math.floor(i / W)) < 0.33 * (worn[i] ? 2 : 1)) m[i] = 0;
    for (let i = 0; i < W * H; i++) if (!allowed(i)) m[i] = 0;
    // Erase blobs under 4 tiles.
    const seen = new Uint8Array(W * H);
    for (let s = 0; s < W * H; s++) {
      if (!m[s] || seen[s]) continue;
      const q = [s];
      seen[s] = 1;
      for (let k = 0; k < q.length; k++) {
        const t = q[k];
        for (const n of [t - 1, t + 1, t - W, t + W]) if (n >= 0 && n < W * H && m[n] && !seen[n] && Math.abs((n % W) - (t % W)) <= 1) (seen[n] = 1), q.push(n);
      }
      if (q.length < 4) q.forEach((t) => (m[t] = 0));
    }
    shaped.set(material, m);
  }
  // Different materials keep a tile of biome between them (the first laid wins the contested tiles).
  const owner = new Int8Array(W * H).fill(-1);
  const names = [...shaped.keys()];
  names.forEach((material, k) => {
    const m = shaped.get(material)!;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!m[i] || owner[i] >= 0) continue;
        let clash = false;
        for (let dy = -1; dy <= 1 && !clash; dy++) for (let dx = -1; dx <= 1 && !clash; dx++) clash = owner[(y + dy) * W + x + dx] >= 0 && owner[(y + dy) * W + x + dx] !== k;
        if (clash) continue;
        owner[i] = k;
        c.ground.set(i, material);
        tiles++;
      }
    }
  });
  return { patchTiles: tiles };
}

export { layPatches };
