// Layer 8a — story props, before the general props: exactly one secret pocket per area, and the loot
// breadcrumbs that lead to it (MAP-V2 area design, "Playability").
//   pocket       a 5×5 or 6×5 chain-link pen (the metal_fence_* interactables, cuttable with wire cutters) on
//                the lowest-signal open ground of the town's fringe (0.6 < E < 1.4), off the vista and the
//                landmark's sightline, with 2 tiles of free ground round it (so it can never pinch a passage).
//                Its only way in is a fence_gate (also cut open): reached with the tool, not without. Inside,
//                `layout.secret.count` containers (× the loot factor, at least 1) from `layout.secret.types`.
//   breadcrumbs  on the walk from the nearest road to the pocket's gate, every 4–6 tiles, a low-value
//                container beside the walk (2–4 of them; one at the start when the walk is short).
import { hashAt, seeded } from '../random.ts';
import { addInteractable } from './canvas.ts';
import { walk } from './paths.ts';
import { freeCell, LOOT, pickWeighted, PLACEABLE, simplePoint, starves, walkable } from './props.ts';
import type { PropContext } from './props.ts';
import type { LayoutProfile } from './layout.ts';
import type { Rect } from '../types.ts';

const CRUMBS: [string, number][] = [['cardboard_box_pile', 1], ['wooden_crate', 1], ['wooden_barrel', 1]];

function placeSecret(ctx: PropContext, profile: LayoutProfile, difficulty: string) {
  const { c, L, env } = ctx;
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const rng = seeded(`${id}:secret`);
  const [pw, ph] = rng.next() < 0.5 ? [5, 5] : [6, 5];
  // Lowest mean signal among the legal spots (ties by a positional hash).
  let best: { r: Rect; v: number } | null = null;
  for (let y = 2; y + ph + 2 <= H; y++) {
    for (let x = 2; x + pw + 2 <= W; x++) {
      const E = env.E[(y + (ph >> 1)) * W + x + (pw >> 1)];
      if (!(E > 0.6 && E < 1.4)) continue;
      let ok = true;
      let s = 0;
      for (let dy = -2; dy < ph + 2 && ok; dy++) {
        for (let dx = -2; dx < pw + 2 && ok; dx++) {
          const i = (y + dy) * W + x + dx;
          const inner = dx >= 0 && dy >= 0 && dx < pw && dy < ph;
          ok = inner ? freeCell(ctx, i, true) && L.level[i] === L.level[y * W + x] : walkable(c, i) && !c.item[i] && !c.front[i];
          if (inner) s += ctx.signal[i];
        }
      }
      if (!ok) continue;
      const v = s / (pw * ph) + 0.01 * hashAt(`${id}:secret:spot`, x, y);
      if (!best || v < best.v) best = { r: { x, y, width: pw, height: ph }, v };
    }
  }
  if (!best) return { secret: 0, breadcrumbs: 0, pocket: null as Rect | null };
  const r = best.r;
  const gateX = r.x + (r.width >> 1);
  for (let y = r.y; y < r.y + r.height; y++) {
    for (let x = r.x; x < r.x + r.width; x++) {
      const [top, bot, lef, rig] = [y === r.y, y === r.y + r.height - 1, x === r.x, x === r.x + r.width - 1];
      if (!(top || bot || lef || rig)) continue;
      const part = top ? (lef ? 'tl' : rig ? 'tr' : 't') : bot ? (lef ? 'bl' : rig ? 'br' : 'b') : lef ? 'l' : 'r';
      const type = bot && x === gateX ? 'fence_gate' : `metal_fence_${part}`;
      addInteractable(c, { type, x, y, soft: true });
    }
  }
  const types = Object.entries(profile.secret.types).filter(([t]) => PLACEABLE.has(t));
  const count = Math.max(1, Math.round(rng.int(profile.secret.count[0], profile.secret.count[1]) * (LOOT[difficulty] ?? 1)));
  const inside: number[] = [];
  for (let y = r.y + 1; y < r.y + r.height - 2; y++) for (let x = r.x + 1; x < r.x + r.width - 1; x++) inside.push(y * W + x);
  inside.sort((a, b) => hashAt(`${id}:secret:loot`, a, 0) - hashAt(`${id}:secret:loot`, b, 0));
  let loot = 0;
  for (const i of inside) {
    if (loot >= count || !types.length) break;
    if (!simplePoint(c, i) || starves(c, new Set([i]))) continue;
    addInteractable(c, { type: pickWeighted(types, hashAt(`${id}:secret:type`, i, 0))!, x: i % W, y: Math.floor(i / W) });
    loot++;
  }

  // Breadcrumbs: along the walk from the nearest road (or door apron) to the tile below the gate.
  const start = (r.y + r.height) * W + gateX;
  const ends = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ends[i] = c.way[i] || c.front[i] ? 1 : 0;
  const open = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) open[i] = walkable(c, i) && !c.item[i] ? 1 : 0;
  const path = walk(c, open, new Uint8Array(W * H), start, ends) ?? [];
  let crumbs = 0;
  const want = path.length < 8 ? 1 : Math.min(4, Math.max(2, Math.floor(path.length / 5)));
  for (let k = path.length < 8 ? path.length - 1 : 4; k >= 0 && k < path.length && crumbs < want; k += path.length < 8 ? 1 : 4 + Math.floor(hashAt(`${id}:crumb`, k, 0) * 3)) {
    const t = path[k];
    for (const n of [t - 1, t + 1, t - W, t + W]) {
      if (n < 0 || n >= W * H || path.includes(n) || !freeCell(ctx, n, false) || !simplePoint(c, n) || starves(c, new Set([n]))) continue;
      addInteractable(c, { type: pickWeighted(CRUMBS, hashAt(`${id}:crumb:type`, n, 0))!, x: n % W, y: Math.floor(n / W) });
      crumbs++;
      break;
    }
  }
  return { secret: 1, breadcrumbs: crumbs, pocket: r };
}

export { placeSecret };
