// Structure ground plans: the floors and aprons reserved before the overlay is painted.

import { Material } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import { weightedPick } from './rng.mjs';
import { groundNoise } from './noise.mjs';
import { idx, inBounds } from './grid.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Structure ground plans
//
// What the STRUCTURES want from Layer 2, as four per-cell masks over one chunk. The structural
// passes fill one in; `generateGroundOverlay` is the only thing that reads it.
//
// It exists because the overlay and the town are generated in one order and have to be decided in
// the other. A compound must know where the water is before it picks a spot, and the overlay must
// know where the compound is before it paints. So the overlay runs LAST, the structural passes run
// against a cheap pre-image of the water (`markPlannedWaterOccupied`), and everything they want the
// ground to do is RECORDED here rather than done to a layer that does not exist yet.
//
//   floor     an enclosure's own surface: this cell IS this material, and the clean-up's shape
//             passes may not touch it
//   blocked   no overlay material may be painted here at all — the band of bare grass round every
//             floored footprint, and the footprint of anything that wants no floor
//   keepDry   water may not be painted here, but a patch may: a door's approach corridor
//   wearable  this floor cell belongs to a compound, so `wearStructureFloors` may nibble it
//
// The clean-up's INVARIANT passes (`eraseUndersizedBlobs` / `separateMaterials` /
// `enforceMinThickness`) deliberately still run over the floors. They only ever erase, so the worst
// they can do to a courtyard is a cosmetic nibble, and in exchange a floor can never be the thing
// that ships an undrawable tile or a material-vs-material seam.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * An empty plan: no floors, nothing blocked, everything may be water. `desert` marks the cells a
 * world desert covers (`isDesert`) — filled in by `generateRoom`, read by every pass that would
 * otherwise put dirt or water there. `borderFloor` marks where a forest border (or a grove) wants
 * forest floor on `ground-underlay` (`planBorderGround`), and `forestFloor` overrides the world's forest
 * floor per cell (1 forces it, -1 forbids it — the area type's `ground.floor` inside the ring); both
 * are read only by `generateGroundUnderlay`. `patches` and `paths` are the chunk's area type's
 * (`ground.patches`, else `groundOverlay.patches`; `ground.paths`), read by `generateGroundOverlay`.
 * `floorChoices` is the region's structure-floor table (`regionGround[region].floors`), null for the
 * default `structureGround` one. `path` marks every cell a painted path was brushed over (set by
 * `generateGroundOverlay`, whatever later clipped it) — what the props' `PropAnchor.PATH` stands beside.
 */
export function createGroundPlan(width, height, ground = null) {
  const count = width * height;
  return {
    patches: ground?.patches ?? CONFIG.groundOverlay.patches,
    paths: ground?.paths ?? null,
    floorChoices: ground?.floors ?? null,
    forestFloor: new Int8Array(count),
    floor: new Array(count).fill(null),
    blocked: new Uint8Array(count),
    keepDry: new Uint8Array(count),
    wearable: new Uint8Array(count),
    desert: new Uint8Array(count),
    borderFloor: new Uint8Array(count),
    path: new Uint8Array(count),
  };
}

/**
 * A structure's floor material: the one already planned within `apron` of `bounds` if any, else a
 * weighted roll (from the region's `floorChoices` if it has them) — and gravel outright in a desert,
 * whose only overlay material it is. The roll is made either way, so a desert moving does not shift
 * the `rng()` stream under every later chunk.
 */
export function rollFloorMaterial(plan, width, height, bounds, apron) {
  const { floorMaterials, floorWeights } = CONFIG.structureGround;
  const { materials, weights } = plan.floorChoices ?? { materials: floorMaterials, weights: floorWeights };
  const adopted = adoptFloorMaterial(plan, width, height, bounds, apron);
  if (adopted !== null) return adopted;
  const rolled = weightedPick(materials, weights)
  const cx = Math.max(0, Math.min(width - 1, Math.round((bounds.minX + bounds.maxX) / 2)));
  const cy = Math.max(0, Math.min(height - 1, Math.round((bounds.minY + bounds.maxY) / 2)));
  return plan.desert[idx(cx, cy, width)] ? Material.GRAVEL : rolled;
}

/**
 * Whether the overlay may write `material` (or `null`, to erase) into cell `i`.
 *
 * Every write in the clean-up's shape passes goes through this, which is what keeps a floor from
 * being rounded off and keeps a free-form patch from growing one tile into an apron. Erasing a
 * blocked cell is allowed — it is already supposed to be grass; erasing a FLOOR cell is not, and
 * `wearStructureFloors` is the one pass that deliberately goes round this.
 */
export function planAllows(plan, i, material) {
  if (plan.floor[i] !== null) return false;
  if (plan.blocked[i]) return material === null;
  if (material === Material.WATER && plan.keepDry[i]) return false;
  return true;
}

/**
 * The floor material already planned within `apron` tiles of `bounds`, or null if there is none.
 * A railway's bed never counts: it is a line of track, not a surface for a yard to adopt.
 *
 * Callers consult this before rolling their own, so two enclosures that end up a tile or two apart
 * SHARE one surface rather than needing a grass gap between them that there is no room for — a pen
 * pitched beside a compound wall, or a door apron reaching toward one.
 */
function adoptFloorMaterial(plan, width, height, bounds, apron) {
  for (let y = bounds.minY - apron; y <= bounds.maxY + apron; y++) {
    for (let x = bounds.minX - apron; x <= bounds.maxX + apron; x++) {
      if (!inBounds(x, y, width, height)) continue;
      const material = plan.floor[idx(x, y, width)];
      if (material !== null && material !== Material.RAIL_ROAD) return material;
    }
  }
  return null;
}

/**
 * Reserves one structure's ground: every cell of `bounds` that `isFloor` accepts takes `material`,
 * and every other cell within `apron` tiles of `bounds` is blocked.
 *
 * The apron band is the whole proof of the grass-gap invariant for structure floors. Inside the band
 * a cell is either floor or forced grass, so a foreign material can only exist OUTSIDE it — at least
 * `apron + 1` tiles from the nearest floor cell, against a `materialGap` of 1. No case analysis per
 * structure kind, and nothing to re-derive when two of them land close together.
 *
 * `material` of null means "no floor, just keep the ground clean here", which is what a building
 * wants: its roof is solid, so the only thing it needs from Layer 2 is that no patch runs under and
 * past it.
 *
 * One rule makes nesting work, since a building or a pen may well land inside a compound's
 * courtyard: **an existing floor is never blocked.** Without it a building stamped in a yard would
 * scrub a 2-tile ring of grass out of the yard around itself, which reads as a hole rather than as a
 * building standing on the yard.
 */
export function planStructureGround(plan, width, height, bounds, apron, isFloor, material, wearable = false) {
  for (let y = bounds.minY - apron; y <= bounds.maxY + apron; y++) {
    for (let x = bounds.minX - apron; x <= bounds.maxX + apron; x++) {
      if (!inBounds(x, y, width, height)) continue;
      const i = idx(x, y, width);
      if (material !== null && isFloor(x, y)) {
        plan.floor[i] = material;
        plan.blocked[i] = 0;
        if (wearable) plan.wearable[i] = 1;
        continue;
      }
      if (plan.floor[i] === null) plan.blocked[i] = 1;
    }
  }
}

/**
 * Marks a door's approach corridor as no-water on the plan.
 *
 * A door punched through the perimeter can land on a water blob, and water blocks — the map would
 * look connected while being a dead end. The corridor and one tile either side are covered, so the
 * player cannot be pinched by water lapping against the doorway either.
 *
 * This is a plan entry rather than a scrub of the finished layer because the overlay is now built
 * after the doors are punched. It only forbids WATER, so a dirt patch still runs through a doorway —
 * which is the behaviour the old post-hoc scrub had, and the reason a gate reads as a way in.
 */
export function planDryCorridor(plan, width, height, doorX, doorY, inwardX, inwardY) {
  for (let step = -1; step <= 3; step++) {
    const px = doorX + inwardX * step;
    const py = doorY + inwardY * step;
    for (let side = -1; side <= 1; side++) {
      const sx = px + (inwardY === 0 ? 0 : side);
      const sy = py + (inwardX === 0 ? 0 : side);
      if (!inBounds(sx, sy, width, height)) continue;
      plan.keepDry[idx(sx, sy, width)] = 1;
    }
  }
}

/**
 * Nibbles the inside edge of every compound floor, so a courtyard reads as worn ground rather than
 * as a rectangle someone stamped.
 *
 * Only cells within `edgeWear.depth` of the footprint's edge are candidates — the middle of a yard
 * is swept, not worn through — and the noise decides which of them go, so the wear follows the
 * footprint's shape round its corner cuts and steps instead of eroding it evenly.
 *
 * Runs AFTER the shape passes (which would smooth the nibbles straight back out) and BEFORE the
 * invariant passes, so a 1-wide spur it leaves behind is still cleaned up.
 */
export function wearStructureFloors(materials, plan, width, height) {
  const { chance, depth, frequency, noiseOffset } = CONFIG.structureGround.edgeWear;
  let worn = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!plan.wearable[i] || materials[i] !== plan.floor[i]) continue;
      if (groundNoise(x, y, frequency, noiseOffset) >= chance) continue;

      // Near the edge = some cell within `depth` is not this same floor. A neighbouring floor of the
      // same material counts as inside, so two enclosures sharing a surface are not worn apart.
      let nearEdge = false;
      for (let dy = -depth; dy <= depth && !nearEdge; dy++) {
        for (let dx = -depth; dx <= depth && !nearEdge; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          if (plan.floor[idx(x + dx, y + dy, width)] !== plan.floor[i]) nearEdge = true;
        }
      }
      if (!nearEdge) continue;

      materials[i] = null;
      worn++;
    }
  }

  return worn;
}
