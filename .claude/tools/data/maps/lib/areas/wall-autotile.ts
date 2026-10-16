// Outdoor wall autotile, ported from v1 (.dev/seed-map-generator/lib/perimeter.mjs autotileWallCells). A
// wall is a mask first and art second: each wall cell's piece of the 4×4 outdoor-walls sheet comes from its
// cardinal wall neighbours, then from which side the yard is on. Rules kept exactly:
//   - every maximal north-south chain of wall cells gets ONE handedness (LEFT if the yard is east of it,
//     RIGHT if west, by majority vote along the chain): the two vertical pieces draw their stroke 4px apart,
//     so a stretch must agree or the stroke jogs mid-wall
//   - straights first (N+S → L/R, E+W → T or B by yard side), then turns by handedness
//     (S+E → TL | STEP_E_TO_S, S+W → STEP_W_TO_S | TR, N+E → BL | STEP_E_TO_N, N+W → STEP_W_TO_N | BR),
//     then dead ends (lone E → BAND_END_W, lone W → BAND_END_E, lone N/S → L/R)
//   - there are no T or cross pieces: callers keep every wall a simple closed curve or an open run
// Returns each cell's piece offset in a 4×4 block (row × 4 + column).
export const WALL = { TL: 0, T: 1, TR: 2, BAND_END_W: 3, L: 4, R: 6, BAND_END_E: 7, BL: 8, B: 9, BR: 10, STEP_W_TO_S: 12, STEP_W_TO_N: 13, STEP_E_TO_S: 14, STEP_E_TO_N: 15 } as const;

function autotileWalls(cells: Set<number>, isInterior: (x: number, y: number) => boolean, width: number): Map<number, number> {
  const isRing = (x: number, y: number) => x >= 0 && x < width && cells.has(y * width + x);
  const stretchOf = new Map<number, number>();
  const left: boolean[] = [];
  for (const i of [...cells].sort((a, b) => (a % width) - (b % width) || a - b)) {
    const [x, y] = [i % width, Math.floor(i / width)];
    if (stretchOf.has(i) || (!isRing(x, y - 1) && !isRing(x, y + 1))) continue;
    const id = left.length;
    let votesLeft = 0;
    let votesRight = 0;
    const queue = [y];
    stretchOf.set(i, id);
    for (let q = 0; q < queue.length; q++) {
      const cy = queue[q];
      const east = isInterior(x + 1, cy) || isInterior(x + 1, cy - 1) || isInterior(x + 1, cy + 1);
      const west = isInterior(x - 1, cy) || isInterior(x - 1, cy - 1) || isInterior(x - 1, cy + 1);
      if (east && !west) votesLeft++;
      else if (west && !east) votesRight++;
      for (const ny of [cy - 1, cy + 1]) {
        const ni = ny * width + x;
        if (!isRing(x, ny) || stretchOf.has(ni)) continue;
        stretchOf.set(ni, id);
        queue.push(ny);
      }
    }
    left.push(votesRight <= votesLeft);
  }
  const out = new Map<number, number>();
  for (const i of cells) {
    const [x, y] = [i % width, Math.floor(i / width)];
    const [n, s, e, w] = [isRing(x, y - 1), isRing(x, y + 1), isRing(x + 1, y), isRing(x - 1, y)];
    const hand = left[stretchOf.get(i) ?? -1] ?? true;
    const horizontal = isInterior(x, y - 1) ? WALL.B : WALL.T;
    let piece: number;
    if (n && s) piece = hand ? WALL.L : WALL.R;
    else if (e && w) piece = horizontal;
    else if (s && e) piece = hand ? WALL.TL : WALL.STEP_E_TO_S;
    else if (s && w) piece = hand ? WALL.STEP_W_TO_S : WALL.TR;
    else if (n && e) piece = hand ? WALL.BL : WALL.STEP_E_TO_N;
    else if (n && w) piece = hand ? WALL.STEP_W_TO_N : WALL.BR;
    else if (e) piece = WALL.BAND_END_W;
    else if (w) piece = WALL.BAND_END_E;
    else if (n || s) piece = hand ? WALL.L : WALL.R;
    else piece = horizontal;
    out.set(i, piece);
  }
  return out;
}

export { autotileWalls };
