// An airfield's runway (`rooms[].runway`, `CONFIG.runway`): one long east-west strip of asphalt across the playable
// area, a taxiway north off its middle to a rectangular apron, all `paved-road` so the three join with no grass gap
// and the path dressing lines their edges. Planned onto the ground plan like the rail bed (lib/rail.mjs) — the
// structures plan round it, and street-lot buildings (`rooms[].lots`) front it — then painted after the props with
// the `airfield-decals` paint: threshold bars and designators at both ends, a dashed centreline, stand stop bars and
// number boxes along the apron. Placed by scanning, never the rng, so adding it shifts nothing else.

import { CONFIG } from './config.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { gidFor, Material, Tile } from './tiles.mjs';
import { furnitureSheet } from './furniture.mjs';

const RUNWAY_MATERIAL = Material.PAVED_ROAD;
const DECALS = 'airfield-decals';

/**
 * Plans the chunk's runway, if its room has one, and returns `{ cells, runway, taxiway, apron }` (rects
 * `{ x0, y0, x1, y1 }`, the last two null when no apron fits), or null. The runway is the longest free run of
 * `width`-row cross-sections, a row nearer `rowShare` of the playable area's height winning a tie of length; the
 * apron (`apron.w` x `apron.h`, narrowed 2 at a time to `apron.minW`) sits `taxiway.length` rows north of it, joined
 * by a `taxiway.width`-wide strip. Every cell is floored, occupied (so nothing is built on it) and its ring blocked.
 */
export function planRunway(roomConfig, plan, occupancy, interior, biomeGround) {
  if (!roomConfig.runway) return null;
  const { width, height, globalX, globalY } = roomConfig;
  const cfg = { ...CONFIG.runway, ...(roomConfig.runway === true ? {} : roomConfig.runway) };
  const free = (x, y) => inBounds(x, y, width, height) && (() => {
    const i = idx(x, y, width);
    return interior.mask[i] && !occupancy[i] && plan.floor[i] === null && !plan.blocked[i] && biomeGround[i] !== Material.WATER;
  })();
  // A column is usable when the strip's rows and the verge row either side are all free.
  const columnFree = (x, y0, rows) => {
    for (let y = y0 - 1; y <= y0 + rows; y++) if (!free(x, y)) return false;
    return true;
  };
  const target = interior.minY + (interior.maxY - interior.minY) * cfg.rowShare;
  let best = null;
  for (let y0 = interior.minY + 1; y0 + cfg.width < interior.maxY; y0++) {
    let run = 0;
    for (let x = interior.minX; x <= interior.maxX + 1; x++) {
      if (x <= interior.maxX && columnFree(x, y0, cfg.width)) { run++; continue; }
      if (run > 0) {
        const score = run - Math.abs(y0 + cfg.width / 2 - target) * 0.5 + cellHash(globalX + x, globalY + y0, cfg.salt) * 0.01;
        if (!best || score > best.score) best = { score, x0: x - run, x1: x - 1, y0 };
      }
      run = 0;
    }
  }
  if (!best) return null;
  const runway = { x0: best.x0 + cfg.endInset, x1: best.x1 - cfg.endInset, y0: best.y0, y1: best.y0 + cfg.width - 1 };
  if (runway.x1 - runway.x0 + 1 < cfg.minLength) return null;

  // The apron: north of the runway, centred over a taxiway down to it; tried at the middle, then either side.
  let taxiway = null;
  let apron = null;
  const mid = Math.floor((runway.x0 + runway.x1) / 2);
  const tw = cfg.taxiway.width;
  for (const shift of [0, -8, 8, -16, 16]) {
    const tx0 = mid + shift - Math.floor(tw / 2);
    const tRect = { x0: tx0, x1: tx0 + tw - 1, y0: runway.y0 - cfg.taxiway.length, y1: runway.y0 - 1 };
    const rectFree = (r, ring) => {
      for (let y = r.y0 - ring; y <= r.y1; y++) for (let x = r.x0 - ring; x <= r.x1 + ring; x++) if (!free(x, y) && !(y >= runway.y0 - 1)) return false;
      return true;
    };
    if (tRect.x0 <= runway.x0 + 2 || tRect.x1 >= runway.x1 - 2 || !rectFree(tRect, 1)) continue;
    for (let aw = cfg.apron.w; aw >= cfg.apron.minW && !apron; aw -= 2) {
      const ax0 = tx0 + Math.floor(tw / 2) - Math.floor(aw / 2);
      const aRect = { x0: ax0, x1: ax0 + aw - 1, y0: tRect.y0 - cfg.apron.h, y1: tRect.y0 - 1 };
      if (rectFree(aRect, 1)) apron = aRect;
    }
    if (apron) { taxiway = tRect; break; }
  }

  const cells = [];
  for (const r of [runway, taxiway, apron]) {
    if (!r) continue;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) cells.push(idx(x, y, width));
  }
  const on = new Set(cells);
  for (const i of cells) {
    plan.floor[i] = RUNWAY_MATERIAL;
    occupancy[i] = true;
  }
  // A tile of grass verge kept round it, as round the rail bed.
  for (const i of cells) {
    const x = i % width, y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (!on.has(n) && plan.floor[n] === null) plan.blocked[n] = 1;
      }
    }
  }
  return { cells, runway, taxiway, apron };
}

/**
 * Lays the commuter jet that broke up on the runway trying to leave: its nose, wing and tail sections end to end
 * (`airfield-aircraft`, `CONFIG.runway.wreck`) along the runway's middle rows east of its centre, a gap between
 * each, every cell on the runway and free. On `objects`, occupied, so the props, crates and paint keep off it.
 * Returns the sheets drawn from.
 */
export function placeRunwayWreck(planned, { width, objectLayer, decorLayer, structureLayer, occupancy }) {
  const wreck = CONFIG.runway.wreck;
  if (!planned || !wreck) return [];
  const sheet = furnitureSheet('airfield-aircraft');
  const r = planned.runway;
  let x = Math.floor((r.x0 + r.x1) / 2) + wreck.offset;
  let placed = 0;
  for (const { object, top } of wreck.sections) {
    const cells = sheet.cellsOf.get(object);
    const w = Math.max(...cells.map((c) => c.dx)) + 1;
    const y = r.y0 + top;
    const at = cells.map((c) => ({ i: idx(x + c.dx, y + c.dy, width), gid: c.gid }));
    const fits = x + w - 1 < r.x1 - 6 && cells.every((c) => y + c.dy >= r.y0 && y + c.dy <= r.y1)
      && at.every(({ i }) => objectLayer[i] === 0 && structureLayer[i] === 0 && !occupancy[i]);
    if (fits) {
      for (const { i, gid } of at) { objectLayer[i] = gid; decorLayer[i] = 0; occupancy[i] = true; }
      placed++;
    }
    x += w + wreck.gap;
  }
  return placed ? ['airfield-aircraft'] : [];
}

/**
 * Paints the runway's markings on `ground-decor` (`airfield-decals`, collider-less), on full asphalt CENTER
 * cells nothing stands on: the threshold piano keys across both ends, the `09` / `27` designators inside them, a
 * dashed centreline between, and on the apron a stand stop bar and number box every `stands` columns and a lead-in
 * taxiway line along its south side. Run before the props: the thresholds and designators are marked in `occupancy`
 * so nothing stands on them; the rest is open ground a wreck may cover (the props clear the paint under them).
 * Returns the sheets drawn from (none when nothing was painted).
 */
export function paintRunwayMarkings(planned, { width, overlayLayer, decorLayer, objectLayer, structureLayer, occupancy }) {
  if (!planned) return [];
  const sheet = furnitureSheet(DECALS);
  const center = gidFor(RUNWAY_MATERIAL, Tile.CENTER);
  let painted = 0;
  const clear = (x, y) => {
    const i = idx(x, y, width);
    return overlayLayer[i] === center && decorLayer[i] === 0 && objectLayer[i] === 0 && structureLayer[i] === 0;
  };
  // A decal goes down whole or not at all.
  const stamp = (name, x, y, keep = false) => {
    const cells = sheet.cellsOf.get(name);
    if (!cells) throw new Error(`${DECALS}: no decal "${name}"`);
    if (!cells.every((c) => clear(x + c.dx, y + c.dy))) return;
    for (const c of cells) {
      decorLayer[idx(x + c.dx, y + c.dy, width)] = c.gid;
      if (keep) occupancy[idx(x + c.dx, y + c.dy, width)] = true;
    }
    painted++;
  };
  const { runway: r, apron: a, taxiway: t } = planned;
  const { thresholdDepth, dash, stands } = CONFIG.runway.markings;
  // Thresholds and designators, on the rows inside the edge pieces.
  for (let k = 0; k < thresholdDepth; k++) {
    for (let y = r.y0 + 1; y < r.y1; y++) {
      stamp('runway-threshold-ew', r.x0 + 1 + k, y, true);
      stamp('runway-threshold-ew', r.x1 - 1 - k, y, true);
    }
  }
  const numberY = r.y0 + Math.floor((r.y1 - r.y0 + 1) / 2) - 1;
  stamp('runway-number-09', r.x0 + thresholdDepth + 2, numberY, true);
  stamp('runway-number-27', r.x1 - thresholdDepth - 3, numberY, true);
  // The centreline: `dash.on` cells painted, `dash.off` left bare, between the designators.
  const cy = r.y0 + Math.floor((r.y1 - r.y0) / 2);
  for (let x = r.x0 + thresholdDepth + 5; x <= r.x1 - thresholdDepth - 5; x++) {
    if ((x - r.x0) % (dash.on + dash.off) < dash.on) stamp('runway-centreline-ew', x, cy);
  }
  if (a) {
    // Stands along the apron's north side: the number box, the stop bar under it.
    for (let x = a.x0 + 2; x + 1 <= a.x1 - 2; x += stands) {
      stamp('stand-number-box', x, a.y0 + 1);
      stamp('stand-stop-bar', x, a.y0 + 2);
      stamp('stand-stop-bar', x + 1, a.y0 + 2);
    }
    // The lead-in line along its south side, teeing into the taxiway's middle column.
    const ly = a.y1 - 1;
    const tx = t ? t.x0 + Math.floor((t.x1 - t.x0) / 2) : null;
    for (let x = a.x0 + 2; x <= a.x1 - 2; x++) stamp(x === tx ? 'taxiway-tee-south' : 'taxiway-line-ew', x, ly);
  }
  return painted ? [DECALS] : [];
}
