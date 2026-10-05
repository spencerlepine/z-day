// Layer 2: ground overlay materials, blob shaping and the 15-tile edge resolve.

import { gidFor, Material, OVERLAY_MATERIALS, Tile } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import { pick, randFloat, randInt } from './rng.mjs';
import { groundNoise } from './noise.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { planAllows, wearStructureFloors } from './ground-plan.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2 — ground overlay
//
// Built in three stages over a per-cell MATERIAL grid (not GIDs):
//   1. paint   — noise blobs + curved paths write material names
//   2. clean   — erase undersized blobs, then force a grass gap between
//                different materials (separateMaterials)
//   3. resolve — turn the material grid into GIDs by picking an edge tile per
//                cell from its 8-neighbourhood (pickOverlayTile)
//
// Keeping paint and resolve apart is what lets stage 3 assume a clean invariant:
// every neighbour of an overlay cell is either the same material or grass.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The patch material the noise puts at one cell, or null for grass — the FIRST entry in `patches` (the
 * chunk's, `plan.patches`) whose noise fires, which is what gives that list its precedence. A desert's
 * own `biome.deserts.patches` replace them where it lies.
 *
 * Split out of `paintMaterialPatches` so `markPlannedWaterOccupied` can ask where the water is going
 * to be before Layer 2 is built and get exactly the same answer, rather than a second threshold test
 * that could drift out of step with this one.
 */
export function patchMaterialAt(x, y, desert, patches) {
  for (const { material, frequency, threshold, noiseOffset } of desert ? CONFIG.biome.deserts.patches : patches) {
    if (groundNoise(x, y, frequency, noiseOffset) < threshold) return material;
  }
  return null;
}

/** Scatter organic noise blobs of each overlay material across the interior. */
function paintMaterialPatches(materials, width, height, interior, desert, patches) {
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;
      if (materials[i] !== null) continue;
      materials[i] = patchMaterialAt(x, y, desert[i] === 1, patches);
    }
  }
}

/**
 * The chunk's paths — how many and of what is its area type's (`plan.paths`), width and shape
 * `CONFIG.paths` — as `paintPath` specs, every `rng()` draw they take made here, in the order the overlay
 * always made them. `generateGroundOverlay` draws them itself unless a street-lot chunk drew them before
 * its buildings (`plan.pathSpecs`, to stand them along the roads).
 */
export function planPaths(plan, width, height) {
  const { curveStrength } = CONFIG.paths;
  const pathCount = randInt(plan.paths.count.min, plan.paths.count.max);
  const spanX = Math.floor(width * 0.3);
  const spanY = Math.floor(height * 0.3);
  const mcx = Math.floor(width / 2);
  const mcy = Math.floor(height / 2);
  const specs = [];
  for (let p = 0; p < pathCount; p++) {
    const pathWidth = randInt(CONFIG.paths.width.min, CONFIG.paths.width.max);
    const material = pick(plan.paths.material);
    const startX = mcx + randInt(-spanX, spanX);
    const startY = mcy + randInt(-spanY, spanY);
    const endX = mcx + randInt(-spanX, spanX);
    const endY = mcy + randInt(-spanY, spanY);
    const midX = (startX + endX) / 2 + randFloat(-curveStrength * width * 0.5, curveStrength * width * 0.5);
    const midY = (startY + endY) / 2 + randFloat(-curveStrength * height * 0.5, curveStrength * height * 0.5);
    specs.push({ material, pathWidth, startX, startY, endX, endY, midX, midY });
  }
  return specs;
}

/**
 * Every cell the paths `specs` (`planPaths`) will brush, mapped to its material — what a street lot
 * (`placeBuildings`) faces, known before Layer 2 is painted.
 */
export function pathCells(specs, width, height, interior, desert) {
  const materials = new Array(width * height).fill(null);
  const brushed = new Uint8Array(width * height);
  for (const spec of specs) paintPath(materials, width, height, interior, desert, spec, brushed);
  const cells = new Map();
  for (let i = 0; i < brushed.length; i++) if (brushed[i]) cells.set(i, materials[i]);
  return cells;
}

/**
 * Paint one curved path of `material` between two points, bowed through its `midX`, `midY` control point.
 *
 * Width comes from CONFIG.paths.width. A width of 1 is allowed but cannot be
 * ragged on both banks — see the note on that config field. A dirt path stops at a
 * desert's edge (`desert`), as if the sand had drifted over it. Every cell painted is marked in
 * `brushed` (the plan's `path`).
 */
function paintPath(materials, width, height, interior, desert, { material, pathWidth, startX, startY, endX, endY, midX, midY }, brushed) {
  const { curveSegments } = CONFIG.paths;

  const points = [];
  if (material === Material.PAVED_ROAD) {
    // A real road is a rectilinear run with square corners, never a curve: one axis-aligned leg
    // to the corner (`midX`/`midY` picks which axis goes first), then the other.
    const horizontalFirst = (midX + midY) % 2 >= 1;
    const corner = horizontalFirst ? { x: endX, y: startY } : { x: startX, y: endY };
    points.push({ x: startX, y: startY }, corner, { x: endX, y: endY });
  } else {
    for (let i = 0; i <= curveSegments; i++) {
      const t = i / curveSegments;
      const u = 1 - t;
      const px = u * u * startX + 2 * u * t * midX + t * t * endX;
      const py = u * u * startY + 2 * u * t * midY + t * t * endY;
      points.push({ x: Math.round(px), y: Math.round(py) });
    }
  }

  // Offsets covering a pathWidth×pathWidth brush centred on the spine. For even
  // widths the brush is biased one tile up/left, which is arbitrary but stable.
  const lo = -Math.floor((pathWidth - 1) / 2);
  const hi = lo + pathWidth - 1;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const ddx = p1.x - p0.x;
    const ddy = p1.y - p0.y;
    const steps = Math.max(Math.abs(ddx), Math.abs(ddy)) + 1;

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const pcx = Math.round(p0.x + ddx * t);
      const pcy = Math.round(p0.y + ddy * t);

      for (let pw = lo; pw <= hi; pw++) {
        for (let ph = lo; ph <= hi; ph++) {
          const px = pcx + pw;
          const py = pcy + ph;
          if (!inBounds(px, py, width, height)) continue;
          const pi = idx(px, py, width);
          if (!interior.mask[pi]) continue;
          if (material === Material.DIRT && desert[pi]) continue;
          materials[pi] = material;
          brushed[pi] = 1;
        }
      }
    }
  }
}

/**
 * Label 4-connected components of each material. Returns per-cell component ids
 * (-1 for grass) and each component's tile count.
 */
function labelMaterialBlobs(materials, width, height) {
  const label = new Int32Array(width * height).fill(-1);
  const sizes = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = idx(x, y, width);
      if (label[start] !== -1) continue;
      const material = materials[start];
      if (material === null) continue;

      const id = sizes.length;
      let size = 0;
      const queue = [x, y];
      label[start] = id;

      let qi = 0;
      while (qi < queue.length) {
        const qx = queue[qi++];
        const qy = queue[qi++];
        size++;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          const nx = qx + dx;
          const ny = qy + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const ni = idx(nx, ny, width);
          if (label[ni] !== -1) continue;
          if (materials[ni] !== material) continue;
          label[ni] = id;
          queue.push(nx, ny);
        }
      }
      sizes.push(size);
    }
  }

  return { label, sizes };
}

/** Erase blobs below `minFeatureSize` back to grass. Returns tiles erased. */
export function eraseUndersizedBlobs(materials, width, height, minFeatureSize) {
  const blobs = labelMaterialBlobs(materials, width, height);
  let erased = 0;
  for (let i = 0; i < width * height; i++) {
    const id = blobs.label[i];
    if (id === -1 || blobs.sizes[id] >= minFeatureSize) continue;
    materials[i] = null;
    erased++;
  }
  return erased;
}

/**
 * Force at least `gap` tiles of grass between any two DIFFERENT overlay
 * materials, by erasing cells that sit too close to a foreign material.
 *
 * This is the invariant the whole two-layer design rests on: with no
 * material-vs-material adjacency anywhere, every overlay edge tile is guaranteed
 * to have the `ground-base` grass fill beneath it, so a single overlay layer can
 * express every transition on the map. It also means `pickOverlayTile` only ever
 * has to answer "same material or grass?" about a neighbour.
 *
 * Erasing the higher-indexed material rather than both keeps the result
 * deterministic and stops two adjacent blobs from mutually annihilating.
 */
function separateMaterials(materials, width, height, gap) {
  const priority = new Map(OVERLAY_MATERIALS.map((m, i) => [m, i]));
  const doomed = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;

      let foreignNearby = false;
      for (let dy = -gap; dy <= gap && !foreignNearby; dy++) {
        for (let dx = -gap; dx <= gap && !foreignNearby; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const other = materials[idx(nx, ny, width)];
          if (other === null || other === material) continue;
          // Only the lower-priority material yields, so exactly one side erases.
          if (priority.get(other) < priority.get(material)) foreignNearby = true;
        }
      }
      if (foreignNearby) doomed.push(i);
    }
  }

  for (const i of doomed) materials[i] = null;
  return doomed.length;
}

/**
 * Roughen every material outline with a high-frequency noise, so boundaries wobble
 * per-tile instead of running straight.
 *
 * Without this, edges follow either a noise iso-contour or the square path brush,
 * and both produce long axis-aligned runs that read as machine-made. Only BOUNDARY
 * cells are touched — interiors are left alone, so blobs keep their mass — and a
 * cell is only added where two or more cardinal neighbours already share the
 * material, which keeps additions attached rather than sprouting speckles.
 *
 * Every write goes through `planAllows`, so a patch cannot wobble one tile into a structure's apron
 * and a structure's floor is not roughened — its outline is the footprint, and `wearStructureFloors`
 * is what makes that outline ragged.
 */
function jitterBoundaries(materials, width, height, interior, plan) {
  const { amplitude, frequency, noiseOffset } = CONFIG.groundOverlay.edgeJitter;
  const source = materials.slice();

  const countSame = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Signed offset in [-amplitude/2, +amplitude/2]: positive grows, negative eats.
      const n = (groundNoise(x, y, frequency, noiseOffset) - 0.5) * amplitude;
      const material = source[i];

      if (material !== null) {
        // Erode only where the cell is already on the outline.
        if (n < -0.1 && countSame(x, y, material) < 4 && planAllows(plan, i, null)) materials[i] = null;
        continue;
      }

      // Grow into grass, but only alongside an existing edge, and never into the
      // gap between two materials — separateMaterials reopens those below, and
      // filling one here would only be undone.
      if (n <= 0.1) continue;
      let candidate = null;
      let mixed = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        if (candidate !== null && other !== candidate) mixed = true;
        candidate = other;
      }
      if (candidate === null || mixed) continue;
      if (countSame(x, y, candidate) >= 2 && planAllows(plan, i, candidate)) materials[i] = candidate;
    }
  }
}

/**
 * Curvature smoothing — a majority filter over the 3×3 neighbourhood.
 *
 * Each cell takes whatever most of its nine neighbours are. This is the main
 * roundness lever: on a convex corner only 4 of 9 neighbours are material, so the
 * corner is cut; on a concave dent 6 of 9 are, so the dent fills; along a straight
 * edge it is exactly 6 of 9 either way and nothing moves. Iterating therefore
 * chamfers a square blob toward a circle while leaving overall mass alone — which is
 * why this rounds without eroding the way a plain shave-and-fill pass does.
 *
 * `threshold` is how many of the nine must be material for a cell to be material.
 * 5 = round aggressively, 6 = gentler (a corner needs a clearer majority to survive).
 *
 * Only ONE material is considered per cell — the dominant neighbouring one — and a
 * cell is never filled where two materials compete, so the grass gap is preserved.
 */
export function smoothCurvature(materials, width, height, interior, threshold, plan) {
  const source = materials.slice();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Tally the 3×3 block, including the cell itself.
      const tally = new Map();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          // Off-map mirrors the cell itself, so an edge-touching blob is neither
          // eaten nor grown by the map boundary.
          const material = inBounds(nx, ny, width, height) ? source[idx(nx, ny, width)] : source[i];
          if (material === null) continue;
          tally.set(material, (tally.get(material) ?? 0) + 1);
        }
      }

      if (tally.size !== 1) continue; // grass gap, or a tie — leave it alone
      const [[material, count]] = [...tally];
      // A structure's floor is not a blob to be rounded, and its apron is not a dent to be filled.
      const next = count >= threshold ? material : null;
      if (planAllows(plan, i, next)) materials[i] = next;
    }
  }
}

/**
 * Round blobs off: shave protruding knobs, then fill single-tile notches.
 *
 * A cell with at most one same-material cardinal neighbour is a spike or a lone
 * speckle — erasing it is what turns a jagged outline into a curved one. Filling a
 * grass cell that has three or more material neighbours closes the matching concave
 * dent, so rounding does not just eat the blob from outside.
 *
 * Both halves read from a snapshot so the result does not depend on scan order.
 */
export function roundBlobs(materials, width, height, interior, plan) {
  const source = materials.slice();

  const sameCount = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      // Off-map counts as same, so a blob touching the edge is not shaved away.
      if (!inBounds(nx, ny, width, height)) { n++; continue; }
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;
      const material = source[i];

      if (material !== null) {
        if (sameCount(x, y, material) <= 1 && planAllows(plan, i, null)) materials[i] = null;
        continue;
      }

      // Concave notch: pick the dominant neighbouring material, and only if it is
      // unambiguous — filling between two materials would break the grass gap.
      const tally = new Map();
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        tally.set(other, (tally.get(other) ?? 0) + 1);
      }
      if (tally.size !== 1) continue;
      const [[material2, count]] = [...tally];
      if (count >= 3 && planAllows(plan, i, material2)) materials[i] = material2;
    }
  }
}

/**
 * Erase anything narrower than `minThickness`, measured per axis.
 *
 * A cell is too thin when it has background on BOTH sides along either axis, which
 * is exactly the geometry the tilesheet cannot draw — a 1-tile peninsula, spur or
 * path. `pickOverlayTile` would fall back to a single edge tile there, leaving one
 * bank hard-seamed against the grass. Iterated to a fixed point, since erasing one
 * cell can expose its neighbour as thin in turn.
 */
export function enforceMinThickness(materials, width, height, minThickness) {
  if (minThickness <= 1) return 0;
  let erased = 0;

  for (let pass = 0; pass < width + height; pass++) {
    const doomed = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = idx(x, y, width);
        const material = materials[i];
        if (material === null) continue;

        // Off-map counts as same material — the wall ring hides that boundary, so
        // a blob running off the edge is not actually a thin spur.
        const same = (nx, ny) => {
          if (!inBounds(nx, ny, width, height)) return true;
          return materials[idx(nx, ny, width)] === material;
        };

        const thinHorizontally = !same(x - 1, y) && !same(x + 1, y);
        const thinVertically = !same(x, y - 1) && !same(x, y + 1);
        if (thinHorizontally || thinVertically) doomed.push(i);
      }
    }

    if (doomed.length === 0) break;
    for (const i of doomed) materials[i] = null;
    erased += doomed.length;
  }

  return erased;
}

/**
 * Every top-left (x, y) whose `size`×`size` window satisfies `inside(nx, ny)` at all cells,
 * passed to `visit`. Windows may hang off the map; `inside` decides what off-map means.
 */
function forEachFullWindow(width, height, size, inside, visit) {
  forEachFullStamp(width, height, squareStamp(size), size, inside, visit);
}

/** Every top-left (x, y) whose `stamp` (cell offsets within a `size`² box) is all `inside`. */
function forEachFullStamp(width, height, stamp, size, inside, visit) {
  for (let y = 1 - size; y < height; y++) {
    for (let x = 1 - size; x < width; x++) {
      if (stamp.every(({ dx, dy }) => inside(x + dx, y + dy))) visit(x, y);
    }
  }
}

/** The cells of a `size`×`size` square, as offsets from its top-left. */
function squareStamp(size) {
  const cells = [];
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) cells.push({ dx, dy });
  return cells;
}

/** A `size`×`size` square with its four corner cells removed — water's rounded building block. */
function roundedStamp(size) {
  const last = size - 1;
  return squareStamp(size).filter(({ dx, dy }) => !((dx === 0 || dx === last) && (dy === 0 || dy === last)));
}

/** Marks every cell of every full `stamp` placement in a fresh mask. */
function stampCoverage(width, height, stamp, size, inside) {
  const covered = new Uint8Array(width * height);
  forEachFullStamp(width, height, stamp, size, inside, (wx, wy) => {
    for (const { dx, dy } of stamp) {
      if (inBounds(wx + dx, wy + dy, width, height)) covered[idx(wx + dx, wy + dy, width)] = 1;
    }
  });
  return covered;
}

/**
 * Morphological opening of the water by a rounded `minWidth` stamp (`roundedStamp`): a water cell
 * survives only if some fully-water stamp covers it. What is left is a union of stamps, so no part
 * of a lake or river is thin in ANY direction — diagonals included, which the per-axis
 * `enforceMinThickness` cannot see — every spike, sliver and narrow neck goes back to grass, and no
 * convex corner is square: every corner of the union is a stamp's chamfered corner, and adding
 * water can only fill a step in, never straighten one. Only erases water, and is idempotent.
 * Returns tiles erased.
 *
 * Off-map counts as water, for the same reason it counts as same-material in `enforceMinThickness`:
 * the wall ring hides that boundary, so water running off the edge is not a thin spur. So does a
 * `beyond` cell — one with no `ground-base`, past the edge of the drawn ground: a world river
 * grazing a chunk's margin lands only a sliver on the ground, and that sliver is the edge of a
 * full-width river, not a thin one.
 */
function enforceWaterMinWidth(materials, width, height, minWidth, beyond) {
  if (minWidth <= 1) return 0;
  const isWater = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const keep = stampCoverage(width, height, roundedStamp(minWidth), minWidth, isWater);

  let erased = 0;
  for (let i = 0; i < materials.length; i++) {
    if (materials[i] === Material.WATER && !keep[i]) {
      materials[i] = null;
      erased++;
    }
  }
  return erased;
}

/**
 * The water cell at the inside of every square CONCAVE shore corner: a 2×2 block of dry ground
 * whose two outer sides are straight runs of water, wrapping it in an L. `fillWaterNotches` rounds
 * these by flooding the corner, but only where the plan lets it — a door's dry approach, a floor's
 * apron or the land along the wall ring is never flooded, and those can leave a right angle behind.
 * Off-map and `beyond` cells count as water, as in `enforceWaterMinWidth`.
 */
function squareShoreCorners(materials, width, height, beyond) {
  const wet = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const real = (x, y) => inBounds(x, y, width, height) && materials[idx(x, y, width)] === Material.WATER;
  const corners = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        if (wet(x, y) || wet(x + sx, y) || wet(x, y + sy) || wet(x + sx, y + sy)) continue;
        if (real(x - sx, y) && real(x - sx, y + sy) && real(x, y - sy) && real(x + sx, y - sy) && real(x - sx, y - sy)) {
          corners.push(idx(x - sx, y - sy, width));
        }
      }
    }
  }
  return corners;
}

/**
 * Rounds the square concave corners `fillWaterNotches` was not allowed to, from the WATER side: the
 * cell at the inside of the L goes back to grass, which turns the right angle into a step, and the
 * rounded opening then re-runs so the cut leaves no sliver. A couple of rounds reach a fixed point,
 * since a cut can expose a corner one cell further in. Only erases water. Returns tiles erased.
 */
function chamferSquareShoreCorners(materials, width, height, minWidth, beyond) {
  let erased = 0;
  for (let round = 0; round < 4; round++) {
    const corners = squareShoreCorners(materials, width, height, beyond);
    if (corners.length === 0) break;
    for (const i of corners) materials[i] = null;
    erased += corners.length + enforceWaterMinWidth(materials, width, height, minWidth, beyond);
  }
  return erased;
}

/**
 * Erases every body of water (4-connected) that holds no full `core`×`core` square of water — the
 * size floor for a pond, stricter than `minFeatureSize`, which counts tiles and so keeps a long
 * thin puddle that `enforceWaterMinWidth` has only just made legal. Whole bodies go or stay, so it
 * cannot leave a thin edge behind, and it only erases, so it breaks no invariant.
 *
 * Off-map and `beyond` cells (no `ground-base`) count as water: the only water reaching the edge
 * of the ground is a world lake or river running on past this chunk, and a slice of one must not
 * vanish for being a slice. So does a body the plan lays water in (`plan.floor`: the pond a
 * water-edge building stands over, `placeSheetBuilding`), which the shore passes may have nibbled
 * below a full core.
 */
function eraseWaterWithoutCore(materials, width, height, core, beyond, plan) {
  const isWater = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return beyond[i] === 1 || materials[i] === Material.WATER;
  };
  const { label } = labelMaterialBlobs(materials, width, height);
  const keep = new Set();
  for (let i = 0; i < materials.length; i++) {
    if (plan.floor[i] === Material.WATER && materials[i] === Material.WATER) keep.add(label[i]);
  }
  forEachFullWindow(width, height, core, isWater, (wx, wy) => {
    // Every body of water the window touches — it may straddle the edge of the ground.
    for (let dy = 0; dy < core; dy++) {
      for (let dx = 0; dx < core; dx++) {
        if (!inBounds(wx + dx, wy + dy, width, height)) continue;
        const id = label[idx(wx + dx, wy + dy, width)];
        if (id >= 0) keep.add(id);
      }
    }
  });

  let erased = 0;
  for (let i = 0; i < materials.length; i++) {
    if (materials[i] === Material.WATER && !keep.has(label[i])) {
      materials[i] = null;
      erased++;
    }
  }
  return erased;
}

/**
 * Morphological closing's other half: fills with water every grass cell that no fully-dry rounded
 * `minWidth` stamp covers — the narrow notches and inlets that cut into a lake, the grass seams
 * between two lobes of one, and the square inside corner of an L-shaped shore. The concave
 * counterpart of `enforceWaterMinWidth`, run before it so the opening rounds what this leaves.
 *
 * Deliberately conservative about what it floods: only interior grass the plan allows to be water,
 * and never a cell beside dirt or gravel (separation would only erase it again). Off-map and
 * out-of-interior cells count as DRY, so the strip of land along the wall ring is never closed up.
 */
function fillWaterNotches(materials, width, height, interior, minWidth, plan) {
  if (minWidth <= 1) return 0;
  const isDry = (x, y) => {
    if (!inBounds(x, y, width, height)) return true;
    const i = idx(x, y, width);
    return !interior.mask[i] || materials[i] !== Material.WATER;
  };
  const dry = stampCoverage(width, height, roundedStamp(minWidth), minWidth, isDry);

  const besideOtherMaterial = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const m = materials[idx(x + dx, y + dy, width)];
        if (m !== null && m !== Material.WATER) return true;
      }
    }
    return false;
  };

  const flooded = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (dry[i] || materials[i] !== null || !interior.mask[i]) continue;
      if (besideOtherMaterial(x, y) || !planAllows(plan, i, Material.WATER)) continue;
      flooded.push(i);
    }
  }
  for (const i of flooded) materials[i] = Material.WATER;
  return flooded.length;
}

// Cardinal bits used by the overlay tile picker. A bit is SET when that
// neighbour is the SAME material (so no edge is needed on that side) and CLEAR
// when it is grass (so the tile must be ragged that way).
const N = 1, E = 2, S = 4, W = 8;

/**
 * BITMASK -> group 1 edge tile, keyed by the 4-bit cardinal mask of same-material
 * neighbours. A cleared bit means grass lies that way, so we want the tile whose
 * ragged side faces it.
 *
 * Two entries are unrepresentable and deliberately absent:
 *   E|W  (grass to N and S)  — a 1-tile-tall horizontal strip
 *   N|S  (grass to E and W)  — a 1-tile-wide vertical strip
 * No tile in the 15-tile sheet has two OPPOSITE transparent edges. Those cells,
 * and the 0-3 bit cases below them, fall through to the single-side fallback in
 * pickOverlayTile.
 */
const CARDINAL_TILE_TABLE = {
  [N | E | S | W]: Tile.CENTER,      // fully surrounded — diagonals decide
  [E | S | W]: Tile.EDGE_N,          // grass north
  [N | S | W]: Tile.EDGE_E,          // grass east
  [N | E | W]: Tile.EDGE_S,          // grass south
  [N | E | S]: Tile.EDGE_W,          // grass west
  [S | W]: Tile.CORNER_NE,           // grass north + east
  [S | E]: Tile.CORNER_NW,           // grass north + west
  [N | W]: Tile.CORNER_SE,           // grass south + east
  [N | E]: Tile.CORNER_SW,           // grass south + west
};

/**
 * When all four cardinals are the same material but a DIAGONAL is grass, the
 * grass pokes in as a concave notch — that is what the group 2 inner corners are
 * for. Two opposite notches at once are covered by the group 3 slashes.
 */
const DIAGONAL_TILES = [
  { dx: -1, dy: -1, key: 'NW', tile: Tile.INNER_NW },
  { dx: 1, dy: -1, key: 'NE', tile: Tile.INNER_NE },
  { dx: -1, dy: 1, key: 'SW', tile: Tile.INNER_SW },
  { dx: 1, dy: 1, key: 'SE', tile: Tile.INNER_SE },
];

/**
 * Pick the sheet tile for one overlay cell from its 8 neighbours.
 *
 * Out-of-bounds and non-interior neighbours count as SAME material, so a blob
 * running into the map edge or the wall ring is not given a pointless ragged
 * edge against something the player cannot see past.
 *
 * `stats.hardEdge` counts cells that fell back to a single-side tile because the
 * geometry needs two opposite ragged edges (1-wide paths and spurs). Those cells
 * are ragged on one side and hard-edged on the other — a known limitation of the
 * art, not a bug. See CONFIG.paths.width.
 */
function pickOverlayTile(materials, width, height, x, y, material, stats, beyond) {
  // Past the edge of the drawn ground counts as same, like off-map: the world past it carries the
  // material on (a desert's sand, a lake), so a ragged edge there would draw a grass seam that isn't.
  const sameAt = (nx, ny) => {
    if (!inBounds(nx, ny, width, height)) return true;
    const i = idx(nx, ny, width);
    return beyond[i] === 1 || materials[i] === material;
  };

  let mask = 0;
  if (sameAt(x, y - 1)) mask |= N;
  if (sameAt(x + 1, y)) mask |= E;
  if (sameAt(x, y + 1)) mask |= S;
  if (sameAt(x - 1, y)) mask |= W;

  const tile = CARDINAL_TILE_TABLE[mask];

  if (tile === Tile.CENTER) {
    // Fully surrounded: only the diagonals can still need cutting.
    const open = DIAGONAL_TILES.filter((d) => !sameAt(x + d.dx, y + d.dy));
    if (open.length === 0) return Tile.CENTER;
    if (open.length === 1) return open[0].tile;

    const keys = new Set(open.map((d) => d.key));
    if (open.length === 2) {
      if (keys.has('NE') && keys.has('SW')) return Tile.BACK_SLASH;
      if (keys.has('NW') && keys.has('SE')) return Tile.FORWARD_SLASH;
    }
    // Three or four open diagonals, or two adjacent ones: no single tile draws
    // it. Cut the first in a fixed order so output stays deterministic.
    stats.ambiguousDiagonals++;
    return open[0].tile;
  }

  if (tile !== undefined) return tile;

  // Unrepresentable: grass on two opposite sides, or on three or four sides.
  // Fall back to the edge tile for one of the open sides, preferring west then
  // north so a 1-wide vertical path is consistently ragged on its west bank and
  // a 1-wide horizontal path on its north bank.
  stats.hardEdge++;
  if (!(mask & W)) return Tile.EDGE_W;
  if (!(mask & N)) return Tile.EDGE_N;
  if (!(mask & E)) return Tile.EDGE_E;
  return Tile.EDGE_S;
}

/**
 * Turn the cleaned material grid into overlay GIDs. Runs after
 * separateMaterials, so every neighbour of an overlay cell is either the same
 * material or grass.
 */
export function resolveOverlayGids(materials, overlayLayer, width, height, beyond) {
  const stats = { cells: 0, hardEdge: 0, ambiguousDiagonals: 0 };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;
      const tile = pickOverlayTile(materials, width, height, x, y, material, stats, beyond);
      overlayLayer[i] = gidFor(material, tile);
      stats.cells++;
    }
  }

  return stats;
}

/**
 * Full Layer 2 build: paint blobs and paths, stamp the biome's water, clean up, ford, resolve to
 * GIDs.
 *
 * `biomeGround` is the world biome's material per cell, or null (see `biomeCellAt`): a lake or a
 * river anywhere, the outside ground's patches in the margin. It is stamped over the chunk's own
 * paint and BEFORE the clean-up, so a river is roughened, rounded and given edge tiles exactly like
 * a patch is; water is then forded AFTER the clean-up, because the majority filter could otherwise
 * fill a ford back in.
 *
 * `plan` is what the town already decided it wants from this layer (see `createGroundPlan`), and it
 * is applied LAST of the three paint sources — after the biome, so a lake cannot reach into a
 * courtyard any more than a noise blob can.
 */
export function generateGroundOverlay(overlayLayer, width, height, interior, biomeGround, plan, baseLayer) {
  const { minFeatureSize, materialGap } = CONFIG.groundOverlay;
  const materials = new Array(width * height).fill(null);
  // Past the edge of the drawn ground — the water-width rules treat it like off-map.
  const beyond = Uint8Array.from(baseLayer, (gid) => (gid === 0 ? 1 : 0));

  paintMaterialPatches(materials, width, height, interior, plan.desert, plan.patches);

  // Paths go on after the blobs so a route is never chopped up by a patch — drawn here, or earlier
  // by a street-lot chunk (`plan.pathSpecs`, see `planPaths`).
  // Paved roads go last, over any other path they cross, so a road is never cut by a footpath.
  const pathSpecs = plan.pathSpecs ?? planPaths(plan, width, height);
  const isRoad = (spec) => spec.material === Material.PAVED_ROAD;
  for (const spec of [...pathSpecs.filter((p) => !isRoad(p)), ...pathSpecs.filter(isRoad)]) {
    paintPath(materials, width, height, interior, plan.desert, spec, plan.path);
  }

  for (let i = 0; i < materials.length; i++) {
    if (biomeGround[i]) materials[i] = biomeGround[i];
  }

  // The town's ground, over both. A floored footprint takes its material outright; everything the
  // plan blocks goes back to grass, which is what stops a patch or a path running through a wall.
  let floored = 0;
  let clipped = 0;
  for (let i = 0; i < materials.length; i++) {
    if (plan.floor[i] !== null) {
      materials[i] = plan.floor[i];
      floored++;
    } else if (plan.blocked[i]) {
      if (materials[i] !== null) clipped++;
      materials[i] = null;
    } else if (plan.keepDry[i] && materials[i] === Material.WATER) {
      materials[i] = null;
    }
  }

  // A paved road is rectilinear and keeps its outline, so the shape passes below must not round or
  // roughen it: whatever they do to its cells is undone after them.
  const roadCells = materials.map((m) => m === Material.PAVED_ROAD);

  // Cleanup. Order matters: roughen the outlines first so the rounding passes have
  // something irregular to round, and run the thickness rule LAST of the shape
  // passes, since jitter and rounding can both leave a 1-tile spur behind.
  jitterBoundaries(materials, width, height, interior, plan);
  for (let pass = 0; pass < CONFIG.groundOverlay.curvaturePasses; pass++) {
    smoothCurvature(materials, width, height, interior, CONFIG.groundOverlay.curvatureThreshold, plan);
  }
  for (let pass = 0; pass < CONFIG.groundOverlay.smoothPasses; pass++) {
    roundBlobs(materials, width, height, interior, plan);
  }
  fillWaterNotches(materials, width, height, interior, CONFIG.groundOverlay.waterMinWidth, plan);
  for (let i = 0; i < materials.length; i++) {
    if (roadCells[i]) materials[i] = Material.PAVED_ROAD;
    else if (materials[i] === Material.PAVED_ROAD) materials[i] = null;
  }

  // After the shape passes, which would smooth the nibbles back out, and before the invariant ones,
  // which clean up any spur it leaves.
  const worn = wearStructureFloors(materials, plan, width, height);

  let erased = eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  let separated = 0;
  let thinned = 0;

  // Separation only erases, which can expose a thin spur; thinning only erases,
  // which can widen a gap but never close one. So a couple of rounds reach a fixed
  // point where both invariants hold at once.
  for (let round = 0; round < 3; round++) {
    const s = separateMaterials(materials, width, height, materialGap);
    const t = enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness)
      + enforceWaterMinWidth(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
    separated += s;
    thinned += t;
    if (s === 0 && t === 0) break;
  }

  const fords = fordAcrossWater(materials, width, height, interior, CONFIG.biome.rivers.fordWidth);

  // Both passes can strand fragments below the size floor — and so can a ford. The water width
  // goes last: it only erases water, so it cannot undo either of the others, and a ford's square
  // cut is exactly what leaves a 1-2 tile sliver of bank behind.
  erased += eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  thinned += enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);
  thinned += enforceWaterMinWidth(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
  thinned += chamferSquareShoreCorners(materials, width, height, CONFIG.groundOverlay.waterMinWidth, beyond);
  erased += eraseWaterWithoutCore(materials, width, height, CONFIG.groundOverlay.waterMinCore, beyond, plan);

  const stats = resolveOverlayGids(materials, overlayLayer, width, height, beyond);
  return { ...stats, erased, separated, thinned, fords, floored, clipped, worn };
}
/** Land pockets smaller than this are left cut off — `markUnreachableOccupied` seals them. */
const FORD_MIN_POCKET = 24;

/**
 * Cuts fords through the interior's water until its floor is one piece. Water is solid, so a river
 * across a chunk leaves land on both sides with no way over, and a door or a container on the far
 * bank would be unreachable from the spawn.
 *
 * Each round finds, from the land the spawn region is on (the free cell nearest the centre — the
 * same seed `markUnreachableOccupied` uses), the route to another pocket of at least
 * `FORD_MIN_POCKET` cells that crosses the FEWEST water cells, and clears a `fordWidth` square
 * around every water cell on it. A ford can join several pockets at once, so rounds are recounted
 * rather than planned. Works on the material grid, before GIDs, so the banks get edge tiles.
 */
function fordAcrossWater(materials, width, height, interior, fordWidth) {
  const count = width * height;
  const isLand = (i) => interior.mask[i] === 1 && materials[i] !== Material.WATER;
  let fords = 0;

  for (;;) {
    // Label land pockets, 4-connected, and size them.
    const pocket = new Int32Array(count).fill(-1);
    const sizes = [];
    for (let i = 0; i < count; i++) {
      if (!isLand(i) || pocket[i] >= 0) continue;
      const id = sizes.length;
      const queue = [i];
      pocket[i] = id;
      for (let qi = 0; qi < queue.length; qi++) {
        const x = queue[qi] % width;
        const y = (queue[qi] - x) / width;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (pocket[ni] < 0 && isLand(ni)) { pocket[ni] = id; queue.push(ni); }
        }
      }
      sizes.push(queue.length);
    }

    let start = -1;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      if (!isLand(i)) continue;
      const x = i % width;
      const d = (x - width / 2) ** 2 + ((i - x) / width - height / 2) ** 2;
      if (d < bestDist) { bestDist = d; start = i; }
    }
    if (start < 0) return fords;
    const home = pocket[start];
    if (!sizes.some((size, id) => id !== home && size >= FORD_MIN_POCKET)) return fords;

    // Fewest-water route: a bucketed Dijkstra where entering water costs 1 and land costs 0.
    const cost = new Int32Array(count).fill(-1);
    const prev = new Int32Array(count).fill(-1);
    const buckets = [[]];
    for (let i = 0; i < count; i++) {
      if (pocket[i] === home) { cost[i] = 0; buckets[0].push(i); }
    }
    let goal = -1;
    for (let c = 0; c < buckets.length && goal < 0; c++) {
      for (let bi = 0; bi < buckets[c].length && goal < 0; bi++) {
        const i = buckets[c][bi];
        if (cost[i] !== c) continue;
        if (pocket[i] >= 0 && pocket[i] !== home && sizes[pocket[i]] >= FORD_MIN_POCKET) { goal = i; break; }
        const x = i % width;
        const y = (i - x) / width;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (!inBounds(x + dx, y + dy, width, height)) continue;
          const ni = idx(x + dx, y + dy, width);
          if (!interior.mask[ni]) continue;
          const nc = c + (materials[ni] === Material.WATER ? 1 : 0);
          if (cost[ni] >= 0 && cost[ni] <= nc) continue;
          cost[ni] = nc;
          prev[ni] = i;
          (buckets[nc] ??= []).push(ni);
        }
      }
    }
    if (goal < 0) return fords;

    const low = -Math.floor((fordWidth - 1) / 2);
    for (let i = goal; i >= 0 && pocket[i] !== home; i = prev[i]) {
      if (materials[i] !== Material.WATER) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (let oy = low; oy < low + fordWidth; oy++) {
        for (let ox = low; ox < low + fordWidth; ox++) {
          if (!inBounds(x + ox, y + oy, width, height)) continue;
          const ni = idx(x + ox, y + oy, width);
          if (interior.mask[ni] && materials[ni] === Material.WATER) materials[ni] = null;
        }
      }
    }
    fords++;
  }
}
