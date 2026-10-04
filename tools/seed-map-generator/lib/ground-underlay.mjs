// Layer 1b: the sand/forest-floor underlay, plus fords and water occupancy.

import { isWaterGid, Material, overlayMaterialOf } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import {
  beachWidthAt, isForestFloor, SAND_WATER_REACH, underlayWanted,
} from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { createGroundPlan } from './ground-plan.mjs';
import {
  enforceMinThickness, eraseUndersizedBlobs, patchMaterialAt, resolveOverlayGids, roundBlobs,
  smoothCurvature,
} from './ground-overlay.mjs';

/**
 * Layer 1b — `ground-underlay`: sand and forest floor. Built from the FINISHED overlay, because where
 * they may go depends on where the water and gravel ended up, and the overlay never reads it back:
 * the underlay is beneath every overlay material, so nothing drawn over it has to know it is there.
 *
 * Every cell asks `underlayWanted` — the same rule the world-map gaps use — and the answer is then
 * cleaned up like an overlay material (rounded, undersized blobs and 1-wide spurs erased), since both
 * are drawn with the same 15-tile edge sheet and have the same geometry limits. A biome FILL (a
 * desert's sand, a forest's floor) covers the town's ground too; a sand patch or beach keeps off the
 * plan's floors and aprons like every other patch, and keeps a grass gap from forest floor, since
 * two materials on one layer cannot touch.
 *
 * One rule is what "seamless" means at a shore: **land underlay never touches water that has no
 * underlay of the same material beneath it.** Such water draws grass through its ragged edge, which
 * would leave a hairline of grass between the bank and the water. So a beach either runs under the
 * water it meets or stops a tile short of it.
 */
export function generateGroundUnderlay(underlayLayer, overlayLayer, baseLayer, width, height, globalX, globalY, plan, biome) {
  const count = width * height;
  const ground = overlayLayer.map(overlayMaterialOf);
  const wet = (x, y) => inBounds(x, y, width, height) && ground[idx(x, y, width)] === Material.WATER;
  const { gravelGap } = CONFIG.biome.sand;

  const materials = new Array(count).fill(null);
  // Where the clean-up may not grow anything back: off the base shell, and outside a biome fill,
  // every cell `underlayWanted` turned down for a reason other than noise (gravel or forest floor
  // near, the town's ground, water with no beach).
  const underlayPlan = createGroundPlan(width, height);
  // The world's forest floor, unless the chunk's area type forces or forbids it here (`plan.forestFloor`).
  const forestFloorAt = (x, y) => {
    const rule = inBounds(x, y, width, height) ? plan.forestFloor[idx(x, y, width)] : 0;
    return rule === 0 ? isForestFloor(biome, globalX + x, globalY + y) : rule > 0;
  };
  let filled = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0) { underlayPlan.blocked[i] = 1; continue; }
      const wx = globalX + x;
      const wy = globalY + y;
      // A forest border's floor wins over everything, a desert included, and keeps a tile of grass
      // round it as a forest blob's does.
      if (plan.borderFloor[i] === 1) {
        materials[i] = Material.FOREST_FLOOR;
        underlayPlan.floor[i] = Material.FOREST_FLOOR;
        filled++;
        continue;
      }
      const nearBorder = nearBorderFloor(plan, x, y, width, height);
      const desert = plan.desert[i] === 1 && !nearBorder;
      const forest = !desert && forestFloorAt(x, y);
      let nearForest = !forest && nearBorder;
      for (let dy = -1; dy <= 1 && !forest && !nearForest; dy++) {
        for (let dx = -1; dx <= 1 && !nearForest; dx++) nearForest = forestFloorAt(x + dx, y + dy);
      }

      let nearGravel = false;
      for (let dy = -gravelGap; dy <= gravelGap && !nearGravel; dy++) {
        for (let dx = -gravelGap; dx <= gravelGap && !nearGravel; dx++) {
          nearGravel = inBounds(x + dx, y + dy, width, height) && ground[idx(x + dx, y + dy, width)] === Material.GRAVEL;
        }
      }
      let waterDist = Infinity;
      for (let r = 0; r <= SAND_WATER_REACH && waterDist === Infinity; r++) {
        for (let dy = -r; dy <= r && waterDist === Infinity; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) === r && wet(x + dx, y + dy)) { waterDist = r; break; }
          }
        }
      }

      const fill = desert || forest;
      if (fill) filled++;
      const town = plan.floor[i] !== null || plan.blocked[i] === 1;
      if (!fill && (nearGravel || nearForest || town || (waterDist === 0 && beachWidthAt(wx, wy) === 0))) {
        underlayPlan.blocked[i] = 1;
        continue;
      }
      materials[i] = underlayWanted(wx, wy, { desert, forest, nearForest, wet: waterDist === 0, nearGravel, waterDist });
    }
  }

  const everywhere = { mask: new Uint8Array(count).fill(1) };
  for (let pass = 0; pass < CONFIG.groundOverlay.curvaturePasses; pass++) {
    smoothCurvature(materials, width, height, everywhere, CONFIG.groundOverlay.curvatureThreshold, underlayPlan);
  }
  for (let pass = 0; pass < CONFIG.groundOverlay.smoothPasses; pass++) {
    roundBlobs(materials, width, height, everywhere, underlayPlan);
  }

  // The invariant passes, to a fixed point: each only erases, and each erasure can expose another.
  const at = (x, y) => (inBounds(x, y, width, height) ? materials[idx(x, y, width)] : null);
  let erased = 0;
  for (let round = 0; round < width + height; round++) {
    const seams = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const m = at(x, y);
        if (m === null || wet(x, y)) continue;
        let seam = false;
        for (let dy = -1; dy <= 1 && !seam; dy++) {
          for (let dx = -1; dx <= 1 && !seam; dx++) seam = wet(x + dx, y + dy) && at(x + dx, y + dy) !== m;
        }
        if (seam) seams.push(idx(x, y, width));
      }
    }
    for (const i of seams) materials[i] = null;
    const e = seams.length
      + eraseUndersizedBlobs(materials, width, height, CONFIG.groundOverlay.minFeatureSize)
      + enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);
    erased += e;
    if (e === 0) break;
  }

  const stats = resolveOverlayGids(materials, underlayLayer, width, height, Uint8Array.from(baseLayer, (g) => (g === 0 ? 1 : 0)));
  return { ...stats, erased, filled };
}

/** Whether a forest border's floor (`plan.borderFloor`) covers any of (x, y)'s eight neighbours. */
function nearBorderFloor(plan, x, y, width, height) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (inBounds(x + dx, y + dy, width, height) && plan.borderFloor[idx(x + dx, y + dy, width)] === 1) return true;
    }
  }
  return false;
}

/**
 * Marks water as occupied so nothing is ever placed in it, and reports which cells
 * it covers.
 *
 * Water is solid (see isWaterGid), so a container, sign or rock sitting in it would
 * be unreachable, and a spawn point in it would trap the player. Occupancy is the
 * single gate every placement pass already checks, so flagging water here means none
 * of them need to know about water individually.
 */
export function markWaterOccupied(overlayLayer, occupancy) {
  let count = 0;
  for (let i = 0; i < overlayLayer.length; i++) {
    if (!isWaterGid(overlayLayer[i])) continue;
    occupancy[i] = true;
    count++;
  }
  return count;
}

/** True if the cell is free of water — i.e. actually standable. */
export function isDryLand(overlayLayer, width, x, y) {
  return !isWaterGid(overlayLayer[idx(x, y, width)]);
}

/**
 * The planned water, before Layer 2 exists: the world biome's lakes and rivers (`biomeGround`) and the
 * chunk's own ponds (`patchMaterialAt`), 1 per cell. A pre-image (see `markPlannedWaterOccupied`): the
 * finished water is the clean-up's erosion of it. Also what a water-edge building reads (`placeSheetBuilding`).
 */
export function plannedWaterMask(width, height, interior, biomeGround, plan) {
  const wet = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (biomeGround[i] === Material.WATER) { wet[i] = 1; continue; }
      if (!interior.mask[i]) continue;
      if (patchMaterialAt(x, y, plan.desert[i] === 1, plan.patches) === Material.WATER) wet[i] = 1;
    }
  }
  return wet;
}

/**
 * Marks the water the STRUCTURAL passes have to keep out of, before Layer 2 exists.
 *
 * `markWaterOccupied` cannot answer this: it reads resolved gids, and the overlay is now built AFTER
 * the compounds, buildings and pens that must avoid water. Both sources of water are pure functions
 * of position, though — the world biome's lakes and rivers (`biomeGround`) and `patchMaterialAt` for
 * the chunk's own ponds — so the answer is available early, dilated by
 * `structureGround.waterClearance` to cover the tile or two the clean-up chain moves an edge.
 *
 * Deliberately CONSERVATIVE rather than exact, because it is a pre-image of a grid the clean-up then
 * erodes: it reserves more than the finished water covers. Over-reserving costs a compound a
 * placement attempt. Under-reserving would put a lake inside one — and since the compound's floor
 * then forces that water back to grass, the lake would be the thing that lost, which is why this
 * exists at all. See `planStructureGround`.
 */
export function markPlannedWaterOccupied(occupancy, width, height, interior, biomeGround, plan) {
  const { waterClearance } = CONFIG.structureGround;
  const wet = plannedWaterMask(width, height, interior, biomeGround, plan);

  let reserved = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (occupancy[i]) continue;
      let near = false;
      for (let dy = -waterClearance; dy <= waterClearance && !near; dy++) {
        for (let dx = -waterClearance; dx <= waterClearance && !near; dx++) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          if (wet[idx(x + dx, y + dy, width)]) near = true;
        }
      }
      if (!near) continue;
      occupancy[i] = true;
      reserved++;
    }
  }

  return reserved;
}
