// Preview only: picks wall pieces with `autotileWallCells` (below), so a mockup
// patch is assembled exactly as a map is. Reads { width, height, wall: [i], yard: [i] } on stdin,
// prints { "<i>": gid } on stdout.
// The wall autotiler is carried here, copied from the retired v1 map generator (the v2 generator stamps
// whole building sheets and has no wall autotiling), so this preview needs nothing outside the folder.
const HAND_LEFT = 'left';
const HAND_RIGHT = 'right';
const idx = (x, y, width) => y * width + x;

const WALL = {
  TL: 4181, T: 4182, TR: 4183,
  L: 4185, CENTER: 4186, R: 4187,
  BL: 4189, B: 4190, BR: 4191,
  // Band arrives from one side and turns; the suffix is the arm's handedness.
  STEP_W_TO_S: 4193, STEP_W_TO_N: 4194,
  STEP_E_TO_S: 4195, STEP_E_TO_N: 4196,
  // A band's vertical edges carry no outline, because a band is drawn to continue. A run that
  // stops needs these, or its end cells show raw fill against the world.
  BAND_END_W: 4184, BAND_END_E: 4188,
};

function autotileWallCells(bounds, isRing, isInterior, width) {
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

let input = '';
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  const { width, height, wall, yard } = JSON.parse(input);
  const walls = new Set(wall);
  const yards = new Set(yard);
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const bounds = { minX: 0, minY: 0, maxX: width - 1, maxY: height - 1 };
  const { resolved } = autotileWallCells(bounds,
    (x, y) => inside(x, y) && walls.has(y * width + x),
    (x, y) => inside(x, y) && yards.has(y * width + x), width);
  const out = {};
  for (let k = 0; k < resolved.length; k += 2) out[resolved[k]] = resolved[k + 1];
  process.stdout.write(JSON.stringify(out));
});
