// The world map's link paths: the ground between two linked forest chunks, where their trails meet.
//
// Each chunk's trail runs out to the end of its ground, and the chunks are placed apart (`world.intraRegionGap`,
// `interRegionGap`), so on the world map the two trails stop short of each other. This lays the trail on across
// the gap, in the biome terrain under the chunks (`gen-minimap.mjs`), in the link's own material: a wandering line
// for dirt and gravel, straight legs for a road or a railway.

import { CONFIG } from './config.mjs';
import { cellHash } from './biome.mjs';
import { gidFor, Material, overlayMaterialOf, Tile } from './tiles.mjs';
import { LayerName } from './tiles.mjs';
import { Facing } from './vocabulary.mjs';

/** Per `Facing` (into the map), the step in tiles. */
const STEP = { [Facing.UP]: [0, -1], [Facing.DOWN]: [0, 1], [Facing.LEFT]: [-1, 0], [Facing.RIGHT]: [1, 0] };
/** Trails that wander; every other material runs straight. */
const WINDING = new Set([Material.DIRT_ROAD, Material.GRAVEL_PATH]);
/** The materials a trail is laid in, as opposed to the patches of dirt or gravel the ground has. */
const TRAILS = new Set([Material.DIRT_ROAD, Material.GRAVEL_PATH, Material.PAVED_ROAD, Material.RAIL_ROAD, Material.GRAVEL]);

/** The trail ends one map has: per `area_exit`, `{ to, at, out, material }` — `at` the last ground tile down the trail, in world tiles, `out` the step beyond it. */
function trailEnds(map) {
  const layer = (name) => map.layers.find((l) => l.name === name).data;
  const base = layer(LayerName.GROUND_BASE);
  const overlay = layer(LayerName.GROUND_OVERLAY);
  const pos = map.globalPosistion ?? { x: 0, y: 0 };
  return (map.interactables ?? []).filter((it) => it.type === 'area_exit').map((it) => {
    const [dx, dy] = STEP[it.arrivalFacing].map((v) => -v);
    let x = it.x + Math.floor(it.width / 2);
    let y = it.y + Math.floor(it.height / 2);
    let material = null;
    while (x + dx >= 0 && y + dy >= 0 && x + dx < map.width && y + dy < map.height && base[(y + dy) * map.width + x + dx] !== 0) {
      x += dx;
      y += dy;
      const here = overlayMaterialOf(overlay[y * map.width + x]);
      if (TRAILS.has(here)) material = here;
    }
    return { to: it.destination, at: { x: pos.x + x, y: pos.y + y }, out: { dx, dy }, material };
  });
}

/** The tiles of the path from `a` to `b` (each `{ at, out }`), as world-tile points to stamp: winding, or straight legs. */
function route(a, b, winding, seed) {
  const from = { x: a.at.x + a.out.dx, y: a.at.y + a.out.dy };
  const to = { x: b.at.x + b.out.dx, y: b.at.y + b.out.dy };
  const points = [];
  if (winding) {
    const { reach, wander, bends } = CONFIG.border.forest.opening.link;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const pull = Math.min(reach.max, Math.max(reach.min, distance / 2));
    const c1 = { x: from.x + a.out.dx * pull, y: from.y + a.out.dy * pull };
    const c2 = { x: to.x + b.out.dx * pull, y: to.y + b.out.dy * pull };
    const phase = cellHash(seed, 1, CONFIG.border.forest.opening.link.salt) * 2 * Math.PI;
    const steps = Math.ceil(distance * 4) + 8;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      const bx = u ** 3 * from.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * to.x;
      const by = u ** 3 * from.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * to.y;
      // Sideways of the curve's own heading, none at either end so it meets the trails square.
      const hx = 3 * u * u * (c1.x - from.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (to.x - c2.x);
      const hy = 3 * u * u * (c1.y - from.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (to.y - c2.y);
      const norm = Math.hypot(hx, hy) || 1;
      const sway = wander * Math.sin(2 * Math.PI * bends * t + phase) * Math.sin(Math.PI * t);
      points.push({ x: bx - (hy / norm) * sway, y: by + (hx / norm) * sway });
    }
    return points;
  }
  // Straight legs: out of each end along its own axis, joined by one jog (or a single bend) across the middle.
  const horizontal = a.out.dx !== 0;
  const corners = [from];
  if (horizontal === (b.out.dx !== 0)) {
    const mid = horizontal ? Math.round((from.x + to.x) / 2) : Math.round((from.y + to.y) / 2);
    corners.push(horizontal ? { x: mid, y: from.y } : { x: from.x, y: mid }, horizontal ? { x: mid, y: to.y } : { x: to.x, y: mid });
  } else {
    corners.push(horizontal ? { x: to.x, y: from.y } : { x: from.x, y: to.y });
  }
  corners.push(to);
  for (let c = 1; c < corners.length; c++) {
    const [p, q] = [corners[c - 1], corners[c]];
    const steps = Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y));
    for (let k = 0; k <= steps; k++) points.push({ x: p.x + ((q.x - p.x) * k) / (steps || 1), y: p.y + ((q.y - p.y) * k) / (steps || 1) });
  }
  return points;
}

/**
 * Paints every link's path across the terrain (`biomeTerrain`'s map) between the two trail ends: the trail's own
 * material at `path.width`, over the ground overlay, with the gap's trees and decor cleared from under it.
 * Returns the number of links drawn.
 */
export function paintLinkPaths(terrain, worldMaps) {
  const overlay = terrain.layers.find((l) => l.name === LayerName.GROUND_OVERLAY).data;
  const clear = [LayerName.GROUND_DECOR, LayerName.OBJECTS].map((name) => terrain.layers.find((l) => l.name === name).data);
  const ends = new Map(worldMaps.map((m) => [m.id, trailEnds(m)]));
  const half = Math.floor(CONFIG.border.forest.opening.path.width / 2);
  let drawn = 0;
  for (const map of worldMaps) {
    for (const a of ends.get(map.id)) {
      const b = ends.get(a.to)?.find((e) => e.to === map.id);
      if (!b || map.id > a.to) continue;
      const material = a.material ?? b.material;
      if (!material) continue;
      const gid = gidFor(material, Tile.CENTER);
      for (const p of route(a, b, WINDING.has(material), parseInt(map.id, 10) * 1000 + parseInt(a.to, 10))) {
        for (let dy = -half; dy <= half; dy++) {
          for (let dx = -half; dx <= half; dx++) {
            const x = Math.round(p.x) + dx - terrain.x;
            const y = Math.round(p.y) + dy - terrain.y;
            if (x < 0 || y < 0 || x >= terrain.width || y >= terrain.height) continue;
            overlay[y * terrain.width + x] = gid;
            for (const layer of clear) layer[y * terrain.width + x] = 0;
          }
        }
      }
      drawn++;
    }
  }
  return drawn;
}
