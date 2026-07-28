/**
 * Pathfinding — A* grid search for enemy chase behavior.
 *
 * 8-directional with diagonal corner-cut prevention. Uses octile distance
 * heuristic. Returns an ordered array of tile coordinates from start to end,
 * or null if no path exists. Called by EnemySystem every PATH_RECALC_INTERVAL
 * seconds per chasing enemy.
 */
const SQRT2 = 1.4142135;

/** Neighbour offsets with their step cost — diagonals cost √2 to keep paths natural. */
const NEIGHBOR_OFFSETS = [
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 1, dy: -1, cost: SQRT2 },
  { dx: 1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: -1, cost: SQRT2 },
];

interface Node {
  col: number;
  row: number;
  /** Cost of the cheapest known path from the start to this tile. */
  g: number;
  /** g plus the heuristic estimate to the goal — the search's priority value. */
  f: number;
  parent: Node | null;
}

/**
 * Finds a walkable tile path from start to end, or null if none exists.
 *
 * Returns tiles from the first step after the start through the goal, so the caller
 * can walk the array front-to-back. An empty array means start and end are the same
 * tile. `isSolid` is supplied by the caller so it can fold in dynamic obstacles
 * (crates, placed objects) on top of the static map grid.
 */
export function findPath(
  startCol: number,
  startRow: number,
  endCol: number,
  endRow: number,
  width: number,
  height: number,
  isSolid: (col: number, row: number) => boolean,
): { col: number; row: number }[] | null {
  if (startCol === endCol && startRow === endRow) return [];
  if (isSolid(endCol, endRow)) return null;

  const key = (col: number, row: number) => row * width + col;
  const heuristic = (c: number, r: number) => {
    const dx = Math.abs(c - endCol);
    const dy = Math.abs(r - endRow);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  };

  const closed = new Set<number>();
  const open: Node[] = [{ col: startCol, row: startRow, g: 0, f: heuristic(startCol, startRow), parent: null }];
  const bestCostToTile = new Map<number, number>();
  bestCostToTile.set(key(startCol, startRow), 0);

  while (open.length > 0) {
    // Linear scan for the lowest-f node. Grids here are small enough that this beats
    // the bookkeeping cost of a real priority queue.
    let lowestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[lowestIdx].f) lowestIdx = i;
    }
    const current = open[lowestIdx];
    open[lowestIdx] = open[open.length - 1];
    open.pop();

    if (current.col === endCol && current.row === endRow) {
      const path: { col: number; row: number }[] = [];
      let node: Node | null = current;
      while (node && node.parent) {
        path.push({ col: node.col, row: node.row });
        node = node.parent;
      }
      path.reverse();
      return path;
    }

    const currentKey = key(current.col, current.row);
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);

    for (const offset of NEIGHBOR_OFFSETS) {
      const neighborCol = current.col + offset.dx;
      const neighborRow = current.row + offset.dy;
      if (neighborCol < 0 || neighborCol >= width || neighborRow < 0 || neighborRow >= height) continue;
      if (isSolid(neighborCol, neighborRow)) continue;

      // Refuse to cut a diagonal between two walls — an entity that wide would
      // visually clip through the corner.
      if (offset.dx !== 0 && offset.dy !== 0) {
        if (isSolid(current.col + offset.dx, current.row) || isSolid(current.col, current.row + offset.dy)) continue;
      }

      const neighborKey = key(neighborCol, neighborRow);
      if (closed.has(neighborKey)) continue;

      const costToNeighbor = current.g + offset.cost;
      const knownCost = bestCostToTile.get(neighborKey);
      if (knownCost !== undefined && costToNeighbor >= knownCost) continue;

      bestCostToTile.set(neighborKey, costToNeighbor);
      open.push({
        col: neighborCol,
        row: neighborRow,
        g: costToNeighbor,
        f: costToNeighbor + heuristic(neighborCol, neighborRow),
        parent: current,
      });
    }
  }

  return null;
}
