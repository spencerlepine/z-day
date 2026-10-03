// Layer 1: ground base, the noisy perimeter ring, wall autotiling and `computeInterior`.

import { GRASS_CENTER_GID, HAND_LEFT, HAND_RIGHT, PERIMETER_MARK, WALL } from './tiles.mjs';
import { BorderKind } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { areaProfile } from './area-profile.mjs';
import { groundNoise, noise } from './noise.mjs';
import { CARDINAL_OFFSETS, createLayer, idx, inBounds } from './grid.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Layer 1 — ground base + perimeter wall
// ─────────────────────────────────────────────────────────────────────────────

/** A room's `BorderKind`: its own `border`, else its area type's `border.kind`, else `CONFIG.border.default`. */
export function borderKindOf(room) {
  const kind = room.border ?? areaProfile(room).border.kind ?? CONFIG.border.default;
  if (!Object.values(BorderKind).includes(kind)) throw new Error(`${room.name}: border "${kind}" is not a BorderKind`);
  return kind;
}

/**
 * Tiles a chunk's map extends past its ring's base radius (noise and pockets included), per axis. A
 * player walking out down an opening reaches about `trigger.inset + 1` tiles past the ring before the
 * trigger takes them, so that counts as a pocket too.
 */
function chunkMapReach() {
  const { view, pocketSlack, opening } = CONFIG.border.forest;
  const k = CONFIG.perimeter.noiseAmplitude + Math.max(pocketSlack, opening.trigger.inset + 1);
  return { x: k + view.x, y: k + view.y };
}

/**
 * The map size of a chunk rolled at `w`×`h`, whatever its border: its ring's radius is
 * `perimeter.radiusShrink` of the roll, and the map is grown round it until every reachable cell has
 * `border.forest.view` tiles of ground around it — wider than tall, as the view is. (A wall chunk's
 * reachable cells stop at its ring; it keeps the same margin, which its old 10-tile shell lacked.)
 */
export function chunkMapSize(w, h) {
  const radius = Math.min(w, h) * CONFIG.perimeter.radiusShrink;
  const reach = chunkMapReach();
  return { w: 2 * Math.ceil(radius + reach.x), h: 2 * Math.ceil(radius + reach.y) };
}

/**
 * Tiles of grass shell a chunk keeps past its ring (`groundBase.outerMargin` is the floor): far enough
 * that the corner of the view from a pocket at the ring's widest is still on the ground, plus the
 * shell's own noise. The map rectangle clips it on the axes; only its corners stay empty.
 */
function chunkShellMargin() {
  const { view, pocketSlack } = CONFIG.border.forest;
  return Math.max(CONFIG.groundBase.outerMargin, Math.ceil(Math.hypot(view.x, view.y)) + pocketSlack + 2 * CONFIG.groundBase.noiseAmplitude);
}

/**
 * The ring's radius before its noise, for a `width`×`height` chunk map (`chunkMapSize`): whatever
 * stays inside `chunkMapReach` of the map's edges on both axes.
 */
export function ringBaseRadius(width, height) {
  const reach = chunkMapReach();
  return Math.min(width / 2 - reach.x, height / 2 - reach.y);
}

/**
 * How far from a placed room's centre its border can reach: the ring at its widest, plus — for a
 * forest — the band and the forest floor round it. What world water (`planBiome`) keeps clear of.
 */
export function borderReach(room) {
  const border = borderKindOf(room);
  const ring = ringBaseRadius(room.width, room.height) + CONFIG.perimeter.noiseAmplitude;
  return border === BorderKind.WALL ? ring : ring + CONFIG.border.forest.depth + 1;
}

/**
 * Stamps an organic circular ring into `structureLayer` (as `PERIMETER_MARK`), and fills `baseLayer`
 * with grass out to `groundBase.outerMargin` tiles past that ring.
 *
 * The ring is the playable area's edge whatever the border: a WALL chunk draws it (`resolveWallGids`),
 * a FOREST chunk only reads it — `computeInterior` floods inside it — and then clears it for the
 * trees (`placeForestBorder`). Its radius is the border's (`ringBaseRadius`).
 *
 * The fill is a shell, not the whole rectangle: cells beyond the margin stay empty,
 * which is what keeps a room's minimap footprint the shape of the room instead of a
 * solid green square. Inside the ring it is still unconditional, so the player can
 * never see through the ground anywhere they can stand — see the note on
 * `CONFIG.groundBase` for the margin that guarantees it.
 */
export function generateBaseAndPerimeter(baseLayer, structureLayer, width, height, border) {
  const { noiseAmplitude, noiseFrequency, thickness } = CONFIG.perimeter;
  const base = CONFIG.groundBase;

  const cx = width / 2;
  const cy = height / 2;
  const baseRadius = ringBaseRadius(width, height);
  const outerMargin = chunkShellMargin();

  function getRadius(x, y) {
    const dx = x - cx;
    const dy = y - cy;
    const angle = Math.atan2(dy, dx);
    const n = noise(
      Math.cos(angle) * 3 + x * noiseFrequency,
      Math.sin(angle) * 3 + y * noiseFrequency
    );
    return baseRadius + (n - 0.5) * noiseAmplitude * 2;
  }

  /** Outer edge of the grass shell: the wall radius plus a noisy margin. */
  function getBaseRadius(x, y) {
    const n = groundNoise(x, y, base.noiseFrequency, base.noiseOffset);
    return getRadius(x, y) + outerMargin + (n - 0.5) * base.noiseAmplitude * 2;
  }

  // The ring is derived from the filled disc rather than stamped as an annulus.
  //
  // An annulus (`dist <= r && dist > r - thickness`) is only watertight if it is thicker
  // than the per-tile jump in the noisy radius, which is why the wall used to be 3 tiles
  // deep. A one-tile ring stamped that way leaks: two adjacent cells can differ by more
  // than a tile of radius, the flood fill escapes through the gap, and the room ends up
  // with no interior at all.
  //
  // Taking the disc's boundary instead — every inside cell with an outside cardinal
  // neighbour — is airtight BY CONSTRUCTION at exactly one tile: any 4-connected path
  // from inside to outside must step through a cell that has an outside neighbour, and
  // every such cell is wall.
  const inside = new Uint8Array(width * height);

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= getBaseRadius(x, y)) {
        baseLayer[idx(x, y, width)] = GRASS_CENTER_GID;
      }
      if (dist <= getRadius(x, y)) inside[idx(x, y, width)] = 1;
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (!inside[i]) continue;

      // Deeper courses for a thickness above 1: the boundary shell, then the shell of
      // what it encloses, and so on. `thickness` is 1, so this runs once.
      let onBoundary = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height) || !inside[idx(nx, ny, width)]) {
          onBoundary = true;
          break;
        }
      }
      if (onBoundary) structureLayer[i] = PERIMETER_MARK;
    }
  }

  fillDiagonalElbows(structureLayer, inside, width, height);

  for (let course = 1; course < thickness; course++) {
    const next = [];
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = idx(x, y, width);
        if (!inside[i] || structureLayer[i] !== 0) continue;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          const nx = x + dx;
          const ny = y + dy;
          if (inBounds(nx, ny, width, height) && structureLayer[idx(nx, ny, width)] === PERIMETER_MARK) {
            next.push(i);
            break;
          }
        }
      }
    }
    for (const i of next) structureLayer[i] = PERIMETER_MARK;
  }

  sealPerimeterGaps(structureLayer, width, height);
  pruneWallStubs(structureLayer, width, height);
  thinWallBlocks(structureLayer, width, height);
  // Thinning can open a diagonal seam, and an undrawable seam costs more than a surviving 2x2.
  // Thinning can open a diagonal seam, and an undrawable seam costs more than a stray 2x2.
  fillDiagonalElbows(structureLayer, inside, width, height);
  // ...but the elbows may have rebuilt a square, which shows up as a CROSS junction: four
  // neighbours, no piece, and the two arms the through-line abandons left hanging. So thin once
  // more, this time refusing any removal that would re-open a seam.
  thinWallBlocks(structureLayer, width, height, true);
  pruneWallStubs(structureLayer, width, height);
  pruneWallBranches(structureLayer, width, height);
  simplifyRing(structureLayer, width, height);
}

/**
 * Fills the elbow at every diagonal step, so the ring is 4-CONNECTED and not merely watertight.
 *
 * The boundary of a disc has one cell per row down its side, and where that row's leftmost cell
 * shifts a column the two cells touch only at their corners. That is airtight for a player
 * moving on four directions — which is why the shell is built this way — but there is no cell
 * between them for a turn to occupy, so the art draws a ladder of disconnected rails no matter
 * which piece is chosen. The elbow gives the turn somewhere to live.
 *
 * The elbow is taken from the INSIDE of the disc, so the wall thickens inward at a step rather
 * than growing out over ground that may not be filled.
 *
 * Runs twice: once when the ring is stamped, and again after `thinWallBlocks`, because removing
 * a corner from a 2x2 can leave a fresh diagonal seam. 4-connectivity has to be the LAST word —
 * a diagonal break is undrawable (two dead-end stubs pointing at each other), while a surviving
 * 2x2 only costs a 1px sliver where a 3-neighbour cell keeps its through-line.
 */
function fillDiagonalElbows(structureLayer, inside, width, height) {
  const DIAGONALS = [
    { dx: 1, dy: 1 }, { dx: -1, dy: 1 }, { dx: 1, dy: -1 }, { dx: -1, dy: -1 },
  ];
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const elbows = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!isMark(x, y)) continue;
      for (const { dx, dy } of DIAGONALS) {
        if (!isMark(x + dx, y + dy)) continue;
        // Already joined through a shared cardinal cell — nothing to add.
        if (isMark(x + dx, y) || isMark(x, y + dy)) continue;

        const horizontalFirst = inBounds(x + dx, y, width, height) && inside[idx(x + dx, y, width)];
        const elbow = horizontalFirst ? idx(x + dx, y, width) : idx(x, y + dy, width);
        if (inBounds(x, y + dy, width, height) || horizontalFirst) elbows.push(elbow);
      }
    }
  }
  for (const i of elbows) structureLayer[i] = PERIMETER_MARK;
  return elbows.length;
}

/**
 * Final simplification: try removing each ring cell SPECULATIVELY, cascade the stub prune, and
 * keep the result only if the ring is still closed and strictly closer to a simple curve.
 *
 * "Closer to a simple curve" means fewer cells whose degree is not 2. That is the property the
 * art needs — every piece connects exactly two sides — so it is the thing worth optimising
 * directly rather than approximating with shape-specific rules.
 *
 * The shape this exists for is a 2-cell bulb hanging off the ring: two cells forming a little
 * loop with the path, which reads as a CROSS junction where it attaches. Neither cell can be
 * removed on its own — drop one and its partner becomes a dead end, so the count gets worse, and
 * every one-cell-at-a-time rule refuses. Removing one and letting the stub prune cascade takes
 * both, which is why the trial has to be speculative: the win only appears after the cascade.
 */
function simplifyRing(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const countIrregular = () => {
    let bad = 0;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (!isMark(x, y)) continue;
        let n = 0;
        for (const { dx, dy } of CARDINAL_OFFSETS) if (isMark(x + dx, y + dy)) n++;
        if (n !== 2) bad++;
      }
    }
    return bad;
  };

  let removed = 0;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const before = countIrregular();
    if (before === 0) break;

    for (let x = 0; x < width && !changed; x++) {
      for (let y = 0; y < height && !changed; y++) {
        if (!isMark(x, y)) continue;

        const snapshot = structureLayer.slice();
        structureLayer[idx(x, y, width)] = 0;
        pruneWallStubs(structureLayer, width, height);

        if (isRingClosed(structureLayer, width, height) && countIrregular() < before) {
          removed++;
          changed = true;
        } else {
          for (let i = 0; i < structureLayer.length; i++) structureLayer[i] = snapshot[i];
        }
      }
    }
    if (!changed) break;
  }
  return removed;
}

/**
 * Removes a cell that hangs off the ring as a BRANCH: it has two neighbours, but both of them
 * are junctions with three or more of their own.
 *
 * Such a cell is drawn connecting to two neighbours that both abandon it — a junction keeps its
 * through-line, so the branch's stroke runs into a tile that has no stroke there, and the wall
 * shows a stub joined to nothing at both ends. It is the last shape `pruneWallStubs` and
 * `thinWallBlocks` leave behind, because it is neither a stub (it has two neighbours) nor part
 * of a 2x2 square.
 *
 * Deleting it is safe by the same test as the other passes: the through-lines carry the ring, so
 * closure survives, and if it does not the cell stays.
 */
function pruneWallBranches(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;
  const degree = (x, y) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) if (isMark(x + dx, y + dy)) n++;
    return n;
  };

  let removed = 0;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!isMark(x, y) || degree(x, y) !== 2) continue;

      let allJunctions = true;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        if (!isMark(x + dx, y + dy)) continue;
        if (degree(x + dx, y + dy) < 3) { allJunctions = false; break; }
      }
      if (!allJunctions) continue;

      const i = idx(x, y, width);
      structureLayer[i] = 0;
      if (isRingClosed(structureLayer, width, height)) removed++;
      else structureLayer[i] = PERIMETER_MARK;
    }
  }
  return removed;
}

/**
 * Removes ring cells with fewer than two ring neighbours, repeatedly, until none are left —
 * but only where the ring stays closed without them.
 *
 * Every piece of the wall art connects exactly two sides, so a cell with one neighbour or none
 * has no piece: it draws as an uncapped tick of rail or a lone floating block. Authoring end
 * caps would cover it, but a perimeter is a simple closed curve, and on a closed curve every
 * cell has exactly two neighbours — these are litter from `sealPerimeterGaps`, which plugs
 * holes without caring whether the plug is load-bearing.
 *
 * Each removal is CHECKED rather than argued for. "A cell with one neighbour cannot be part of
 * a closed curve, so it holds nothing shut" sounds right and is false: watertightness is a
 * property of the blocking SET, not of a curve, so a lone cell can be the only thing capping a
 * one-cell channel into the room. Reasoned through instead of tested, this pass opened the
 * perimeter on 8 of 10 maps.
 *
 * Must run BEFORE the doors are punched — a door leaves two legitimate open ends, and pruning
 * from those would unravel the whole ring one cell per pass.
 */
function pruneWallStubs(structureLayer, width, height) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  let removed = 0;
  for (; ;) {
    const doomed = [];
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (!isMark(x, y)) continue;
        let neighbours = 0;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          if (isMark(x + dx, y + dy)) neighbours++;
        }
        if (neighbours < 2) doomed.push(idx(x, y, width));
      }
    }
    if (doomed.length === 0) return removed;

    let any = false;
    for (const i of doomed) {
      structureLayer[i] = 0;
      if (isRingClosed(structureLayer, width, height)) { removed++; any = true; }
      else structureLayer[i] = PERIMETER_MARK;
    }
    if (!any) return removed;
  }
}

/**
 * True while the map centre cannot be reached from the map border without crossing ring.
 * The gate both cleanup passes check every candidate removal against.
 */
function isRingClosed(structureLayer, width, height) {
  const seen = new Uint8Array(width * height);
  const queue = [];
  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (structureLayer[i] !== PERIMETER_MARK && !seen[i]) { seen[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  const centre = idx(Math.floor(width / 2), Math.floor(height / 2), width);
  if (seen[centre]) return false;

  for (let qi = 0; qi < queue.length; qi += 2) {
    const x = queue[qi];
    const y = queue[qi + 1];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (seen[ni] || structureLayer[ni] === PERIMETER_MARK) continue;
      if (ni === centre) return false;
      seen[ni] = 1;
      queue.push(nx, ny);
    }
  }
  return true;
}

/**
 * Thins the ring wherever it has doubled into a 2x2 block, so every cell keeps exactly two
 * neighbours and the art always has a piece for it.
 *
 * The elbow pass adds a cell at each diagonal step; two steps in a row put those elbows corner
 * to corner and the four cells form a square. A square is not a curve — its cells have three
 * neighbours — and three is the one case runs and turns cannot draw, so it renders as a tick
 * of rail poking out of the wall with nothing to join. That is the last visible artefact on an
 * otherwise continuous ring.
 *
 * A curve only needs an L through the block, so one of the four is redundant. Which one
 * depends on how the ring approaches, so each is tried and the deletion kept only if the ring
 * still encloses the map centre — the property the ring exists for. This pass therefore
 * cannot open the wall, whatever the geometry.
 */
function thinWallBlocks(structureLayer, width, height, requireConnected = false) {
  const isMark = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  /**
   * Whether a removal left every nearby cell with two neighbours still.
   *
   * Taking a corner out of a 2x2 can leave the cells that met through it touching only
   * DIAGONALLY. That is still watertight — a 4-connected walker cannot cross a diagonal seam,
   * which is the property the ring is built on — so `isRingClosed` accepts it. But the art has
   * no piece for a diagonal seam: both cells become dead ends pointing at each other. Requiring
   * two neighbours rules it out, since a seam is exactly what makes a one-neighbour cell.
   *
   * Only the SECOND thinning pass needs this. The first runs before the elbow fill, which
   * repairs any seam it opens; the second runs after, so it has to leave the ring drawable.
   */
  function keepsRingConnected(rx, ry) {
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = rx + dx;
      const ny = ry + dy;
      if (!isMark(nx, ny)) continue;
      let neighbours = 0;
      for (const step of CARDINAL_OFFSETS) {
        if (isMark(nx + step.dx, ny + step.dy)) neighbours++;
      }
      if (neighbours < 2) return false;
    }
    return true;
  }

  let thinned = 0;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;

    for (let x = 0; x < width - 1; x++) {
      for (let y = 0; y < height - 1; y++) {
        if (!isMark(x, y) || !isMark(x + 1, y) || !isMark(x, y + 1) || !isMark(x + 1, y + 1)) continue;

        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          const i = idx(cx, cy, width);
          structureLayer[i] = 0;
          if (isRingClosed(structureLayer, width, height)
            && (!requireConnected || keepsRingConnected(cx, cy))) {
            thinned++;
            changed = true;
            break;
          }
          structureLayer[i] = PERIMETER_MARK;
        }
      }
    }

    // Thinning can strand a cell that was only held on by the one just deleted.
    if (changed) pruneWallStubs(structureLayer, width, height);
    else break;
  }
  return thinned;
}

/**
 * Flood-fill from all edge tiles inward. Any non-wall tile reachable from the map
 * edge without crossing a wall is outside the room — if it also borders the
 * interior, it is a hole in the ring, so seal it.
 */
function sealPerimeterGaps(structureLayer, width, height) {
  const visited = new Uint8Array(width * height);

  const queue = [];
  for (let x = 0; x < width; x++) {
    if (structureLayer[idx(x, 0, width)] === 0) { queue.push(x, 0); visited[idx(x, 0, width)] = 1; }
    if (structureLayer[idx(x, height - 1, width)] === 0) { queue.push(x, height - 1); visited[idx(x, height - 1, width)] = 1; }
  }
  for (let y = 1; y < height - 1; y++) {
    if (structureLayer[idx(0, y, width)] === 0) { queue.push(0, y); visited[idx(0, y, width)] = 1; }
    if (structureLayer[idx(width - 1, y, width)] === 0) { queue.push(width - 1, y); visited[idx(width - 1, y, width)] = 1; }
  }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (visited[ni] || structureLayer[ni] !== 0) continue;
      visited[ni] = 1;
      queue.push(nx, ny);
    }
  }

  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!visited[i]) continue; // interior tile, fine

      let bordersInterior = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const ni = idx(nx, ny, width);
        if (structureLayer[ni] === 0 && !visited[ni]) {
          bordersInterior = true;
          break;
        }
      }
      if (bordersInterior) structureLayer[i] = PERIMETER_MARK;
    }
  }
}

/**
 * Replaces every `PERIMETER_MARK` cell with the nine-slice wall piece that joins it to
 * its neighbours, so the ring flows around a corner instead of repeating one stone tile.
 *
 * The piece is chosen by WALL CONNECTIVITY — which of the four cardinal neighbours are
 * also ring — and only then disambiguated by which side the interior is on. Getting that
 * order right is the whole job:
 *
 *   Choosing by interior side alone reads plausibly and draws a broken wall. The ring is
 *   an organic circle, so it descends in a staircase, and at every step the run has to
 *   hand off to a run one column over. Which piece does that is a fact about the
 *   NEIGHBOURS, not about where the room is: a cell whose neighbours are south and east
 *   needs the corner whose vertical arm points down and whose face reaches right. Pick by
 *   interior side and you get a corner of the wrong handedness — its 5px rail ends in
 *   mid-air and the next run starts 16px away, which is exactly what a jogging,
 *   disconnected perimeter looks like.
 *
 * The interior side still decides between the two pieces that share a shape, because the
 * art is a 3/4 view and the two are not interchangeable: the north arc is the wall's far
 * face, drawn above entities with its collider at the base so they can pass behind it,
 * while the south arc is the near face, drawn below them.
 *
 * Must run AFTER the doors are punched and the ring sealed, since it reads the final
 * shape, and after `computeInterior`, whose mask it consumes.
 */
export function resolveWallGids(structureLayer, interior, width, height) {
  const isInterior = (x, y) =>
    inBounds(x, y, width, height) && interior.mask[idx(x, y, width)] === 1;
  const isRing = (x, y) =>
    inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === PERIMETER_MARK;

  const bounds = { minX: 0, minY: 0, maxX: width - 1, maxY: height - 1 };
  const { resolved, unresolved } = autotileWallCells(bounds, isRing, isInterior, width);

  for (let k = 0; k < resolved.length; k += 2) {
    structureLayer[resolved[k]] = resolved[k + 1];
  }

  return unresolved;
}

/**
 * Picks the wall piece for every wall cell in `bounds` from its wall connectivity, and
 * returns them as a flat `[layerIndex, gid, …]` list rather than writing them, so the
 * caller decides what to do with the result.
 *
 * Shared by the map perimeter and the wall compounds (`placeWallCompounds`): both are
 * rectilinear runs of the same autotile, and only what counts as *wall* and what counts
 * as *inside* differs. Passing those in as predicates is what lets a compound be
 * autotiled against its own courtyard instead of the whole room — the compound's south
 * run has open floor on BOTH sides, so the room-wide interior mask cannot tell which
 * face it should show.
 */
export function autotileWallCells(bounds, isRing, isInterior, width) {
  /**
   * Which column a cell's vertical cream stroke sits in: LEFT is x9-11, RIGHT is x5-7. The two
   * are 4px apart, so a vertical stretch of wall must be all one or all the other.
   *
   * For a RAIL the answer is the side the room is on — the stroke hugs the interior. For a TURN
   * it is whatever the vertical stretch the turn joins uses, which is why callers pass the
   * VERTICAL NEIGHBOUR'S coordinates rather than the turn's own: a turn's room side is
   * ambiguous (on a north arc the room is south of both cells of a step) and reading it per
   * cell is what produced a TR stacked directly above a BL — a 4px jog with the cream ending
   * in mid-air at every step down.
   *
   * When the neighbour is itself a turn, the pair IS the whole vertical stretch — a one-cell
   * connector — so either column works as long as both agree. Falling through to the same
   * room-side test for both cells of the pair gives that agreement, since they read the same
   * wider neighbourhood.
   */
  /**
   * Handedness is a property of a whole VERTICAL STRETCH, not of a cell.
   *
   * A left-handed piece draws its cream stroke at x9-11 and a right-handed one at x5-7, 4px
   * apart, so every cell of one vertical stretch must agree or the stroke jogs mid-wall and ends
   * in mid-air. Deciding per cell cannot deliver that: two cells of the same stretch read
   * different room sides (on a north arc the room is south of both cells of a step), and every
   * local rule tried — the cell's own room side, then its vertical partner's — left some pair
   * disagreeing, just in fewer places each time.
   *
   * So the stretches are labelled first: every maximal chain of cells linked north-south gets
   * one id, and one handedness for the whole chain by majority vote of its cells' room sides.
   * A vote rather than any single cell's reading because a stretch usually has a few cells with
   * an ambiguous side (a one-cell step connector has nothing but ambiguous cells, and any
   * consistent answer is correct there).
   */
  const stretchOf = new Map();
  const stretchHand = [];

  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const i = idx(x, y, width);
      if (!isRing(x, y)) continue;
      if (stretchOf.has(i)) continue;
      // Only cells with a vertical link belong to a stretch; a purely horizontal run has no
      // vertical stroke to place.
      if (!isRing(x, y - 1) && !isRing(x, y + 1)) continue;

      const id = stretchHand.length;
      let votesLeft = 0;
      let votesRight = 0;
      const queue = [x, y];
      stretchOf.set(i, id);

      for (let qi = 0; qi < queue.length; qi += 2) {
        const cx = queue[qi];
        const cy = queue[qi + 1];
        const roomEast = isInterior(cx + 1, cy) || isInterior(cx + 1, cy - 1) || isInterior(cx + 1, cy + 1);
        const roomWest = isInterior(cx - 1, cy) || isInterior(cx - 1, cy - 1) || isInterior(cx - 1, cy + 1);
        if (roomEast && !roomWest) votesLeft++;
        else if (roomWest && !roomEast) votesRight++;

        for (const dy of [-1, 1]) {
          const ny = cy + dy;
          if (!isRing(cx, ny)) continue;
          const ni = idx(cx, ny, width);
          if (stretchOf.has(ni)) continue;
          stretchOf.set(ni, id);
          queue.push(cx, ny);
        }
      }

      stretchHand.push(votesRight > votesLeft ? HAND_RIGHT : HAND_LEFT);
    }
  }

  /** The handedness of the vertical stretch this cell belongs to. */
  function handOf(hx, hy) {
    const id = stretchOf.get(idx(hx, hy, width));
    return id === undefined ? HAND_LEFT : stretchHand[id];
  }

  let unresolved = 0;
  const resolved = [];

  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const i = idx(x, y, width);
      if (!isRing(x, y)) continue;

      // Neighbours to connect TO...
      const ringN = isRing(x, y - 1);
      const ringS = isRing(x, y + 1);
      const ringE = isRing(x + 1, y);
      const ringW = isRing(x - 1, y);

      const roomNorth = isInterior(x, y - 1);
      const horizontal = roomNorth ? WALL.B : WALL.T;

      let gid;
      // Straight first, and deliberately NOT gated on the perpendicular sides being clear: a
      // 3-neighbour cell should keep its through-line and leave the odd arm unjoined, rather
      // than be drawn as a turn that abandons one of two collinear neighbours.
      const hand = handOf(x, y);
      if (ringN && ringS) gid = hand === HAND_LEFT ? WALL.L : WALL.R;
      else if (ringE && ringW) gid = horizontal;
      // A turn takes its own stretch's handedness, which is the same value every other cell of
      // that stretch reads.
      else if (ringS && ringE) gid = hand === HAND_LEFT ? WALL.TL : WALL.STEP_E_TO_S;
      else if (ringS && ringW) gid = hand === HAND_LEFT ? WALL.STEP_W_TO_S : WALL.TR;
      else if (ringN && ringE) gid = hand === HAND_LEFT ? WALL.BL : WALL.STEP_E_TO_N;
      else if (ringN && ringW) gid = hand === HAND_LEFT ? WALL.STEP_W_TO_N : WALL.BR;
      // A dead end. Punching a door adds flanking wall AFTER the cleanup passes, so one
      // survives beside every doorway — and an uncapped band there shows raw fill against the
      // ground. The caps close it. A vertical dead end needs nothing: a rail is all stroke and
      // outline, with no fill to expose.
      else if (ringE) gid = WALL.BAND_END_W;
      else if (ringW) gid = WALL.BAND_END_E;
      else if (ringN || ringS) gid = hand === HAND_LEFT ? WALL.L : WALL.R;
      else { gid = horizontal; unresolved++; }

      // Buffered: `isRing` must keep seeing the sentinel while the pass is in flight, or
      // cells resolved early would stop counting as neighbours for the ones after them.
      resolved.push(i, gid);
    }
  }

  return { resolved, unresolved };
}

/**
 * Tiles enclosed by the perimeter wall, plus the interior bounding box so
 * placement sampling can aim inside the ring instead of across the whole map.
 */
export function computeInterior(structureLayer, width, height) {
  const outside = new Uint8Array(width * height);
  const queue = [];

  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (structureLayer[i] === 0 && !outside[i]) { outside[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (outside[ni] || structureLayer[ni] !== 0) continue;
      outside[ni] = 1;
      queue.push(nx, ny);
    }
  }

  const mask = new Uint8Array(width * height);
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0 || outside[i]) continue;
      mask[i] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) return { mask, minX: 0, maxX: width - 1, minY: 0, maxY: height - 1 };
  return { mask, minX, maxX, minY, maxY };
}

/**
 * The playable area of a placed chunk (`room`: its `width`, `height` and border), exactly as
 * `generateRoom` derives it — the ring is map-local noise and nothing else, so this is how
 * `verify-maps.mjs` tells inside the ring from the border band without the generator's state.
 */
export function chunkInterior(room) {
  const { width, height } = room;
  const baseLayer = createLayer(width, height, 0);
  const structureLayer = createLayer(width, height, 0);
  generateBaseAndPerimeter(baseLayer, structureLayer, width, height, borderKindOf(room));
  return computeInterior(structureLayer, width, height);
}

/** True only if the whole w×h footprint at (x,y) sits inside the perimeter. */
export function footprintInside(interior, width, height, x, y, w, h) {
  for (let ix = x; ix < x + w; ix++) {
    for (let iy = y; iy < y + h; iy++) {
      if (!inBounds(ix, iy, width, height)) return false;
      if (!interior.mask[idx(ix, iy, width)]) return false;
    }
  }
  return true;
}
