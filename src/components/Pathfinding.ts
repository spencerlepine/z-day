/**
 * Pathfinding — A* grid search for enemy chase behavior.
 *
 * 8-directional with diagonal corner-cut prevention. Uses octile distance
 * heuristic. Returns an ordered array of tile coordinates from start to end,
 * or null if no path exists. Called by EnemySystem every PATH_RECALC_INTERVAL
 * seconds per chasing enemy.
 */
const SQRT2 = 1.4142135;

const DIRS = [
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
  g: number;
  f: number;
  parent: Node | null;
}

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
  const best = new Map<number, number>();
  best.set(key(startCol, startRow), 0);

  while (open.length > 0) {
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

    const k = key(current.col, current.row);
    if (closed.has(k)) continue;
    closed.add(k);

    for (const dir of DIRS) {
      const nc = current.col + dir.dx;
      const nr = current.row + dir.dy;
      if (nc < 0 || nc >= width || nr < 0 || nr >= height) continue;
      if (isSolid(nc, nr)) continue;

      if (dir.dx !== 0 && dir.dy !== 0) {
        if (isSolid(current.col + dir.dx, current.row) || isSolid(current.col, current.row + dir.dy)) continue;
      }

      const nk = key(nc, nr);
      if (closed.has(nk)) continue;

      const g = current.g + dir.cost;
      const prev = best.get(nk);
      if (prev !== undefined && g >= prev) continue;

      best.set(nk, g);
      open.push({ col: nc, row: nr, g, f: g + heuristic(nc, nr), parent: current });
    }
  }

  return null;
}
