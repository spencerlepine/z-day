/**
 * Pathfinding — A* grid search for enemy chase behavior.
 *
 * 8-directional with diagonal corner-cut prevention. Uses octile distance
 * heuristic. Returns an ordered array of tile coordinates from start to end,
 * or null if no path exists. Called by EnemySystem every PATH_RECALC_INTERVAL
 * seconds per chasing enemy.
 *
 * The search runs on module-level scratch buffers sized to the largest grid seen
 * (`g`, `parent`, `closed`, and a per-cell generation stamp in place of clearing), with a
 * binary heap for the open list — so a search allocates only its result. A failed search
 * would otherwise flood the whole region, and its cost scales with the region rather than
 * the distance; `maxExpansions` bounds that.
 */
const SQRT2 = 1.4142135;

/**
 * Recommended node budget for a chase or flee search: roughly what an obstructed route of
 * 40–60 tiles expands. A search that exhausts it returns null — the caller treats the goal
 * as unreachable for now. `findPath` itself defaults to no budget so that callers which have
 * not opted in keep finding every route they used to.
 */
export const DEFAULT_MAX_EXPANSIONS = 1200;

/** Component id of a solid cell in a grid built by `buildComponentGrid`. */
export const SOLID_COMPONENT = -1;

export interface FindPathOptions {
  /**
   * Maximum nodes the search may expand (pop and visit) before giving up with null.
   * Omit for an unbounded search; pass `DEFAULT_MAX_EXPANSIONS` for AI routing.
   */
  maxExpansions?: number;
}

export interface PathStep {
  col: number;
  row: number;
}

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

// ---------------------------------------------------------------------------------------
// Scratch buffers, shared by every search. Each is indexed by cell (row * width + col) and
// grown to the largest grid seen. A cell's entries are valid only while `stamp[cell]`
// equals the current search's generation, which is what lets a new search start without
// clearing anything.
// ---------------------------------------------------------------------------------------

let capacity = 0;
let gCost = new Float64Array(0);
let parent = new Int32Array(0);
let closed = new Uint8Array(0);
let stamp = new Uint32Array(0);
let generation = 0;

/** Binary min-heap on `f`, as two parallel arrays. May hold stale duplicates of a cell. */
let heapCell = new Int32Array(0);
let heapF = new Float64Array(0);
let heapSize = 0;

function ensureCapacity(cells: number): void {
  if (cells <= capacity) return;
  capacity = cells;
  gCost = new Float64Array(cells);
  parent = new Int32Array(cells);
  closed = new Uint8Array(cells);
  stamp = new Uint32Array(cells);
  generation = 0;
  // Every cell can be pushed once per neighbour that improves it; in practice far fewer.
  // The heap grows on demand, so this is just a sensible first size.
  if (heapCell.length < cells) {
    heapCell = new Int32Array(cells);
    heapF = new Float64Array(cells);
  }
}

function nextGeneration(): number {
  generation++;
  if (generation === 0xffffffff) {
    stamp.fill(0);
    generation = 1;
  }
  return generation;
}

function heapPush(cell: number, f: number): void {
  if (heapSize === heapCell.length) {
    const grown = new Int32Array(heapCell.length * 2);
    grown.set(heapCell);
    heapCell = grown;
    const grownF = new Float64Array(heapF.length * 2);
    grownF.set(heapF);
    heapF = grownF;
  }
  let i = heapSize++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heapF[p] <= f) break;
    heapCell[i] = heapCell[p];
    heapF[i] = heapF[p];
    i = p;
  }
  heapCell[i] = cell;
  heapF[i] = f;
}

/** Removes and returns the cell of the lowest-f entry. */
function heapPop(): number {
  const top = heapCell[0];
  heapSize--;
  if (heapSize > 0) {
    const cell = heapCell[heapSize];
    const f = heapF[heapSize];
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= heapSize) break;
      const right = child + 1;
      if (right < heapSize && heapF[right] < heapF[child]) child = right;
      if (heapF[child] >= f) break;
      heapCell[i] = heapCell[child];
      heapF[i] = heapF[child];
      i = child;
    }
    heapCell[i] = cell;
    heapF[i] = f;
  }
  return top;
}

/**
 * Finds a walkable tile path from start to end, or null if none exists (or none was found
 * within `options.maxExpansions`).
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
  options?: FindPathOptions,
): PathStep[] | null {
  if (startCol === endCol && startRow === endRow) return [];
  if (startCol < 0 || startCol >= width || startRow < 0 || startRow >= height) return null;
  if (endCol < 0 || endCol >= width || endRow < 0 || endRow >= height) return null;
  if (isSolid(endCol, endRow)) return null;

  const maxExpansions = options?.maxExpansions ?? Infinity;

  ensureCapacity(width * height);
  const gen = nextGeneration();
  heapSize = 0;

  const heuristic = (c: number, r: number) => {
    const dx = Math.abs(c - endCol);
    const dy = Math.abs(r - endRow);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  };

  const startCell = startRow * width + startCol;
  const endCell = endRow * width + endCol;
  stamp[startCell] = gen;
  gCost[startCell] = 0;
  parent[startCell] = -1;
  closed[startCell] = 0;
  heapPush(startCell, heuristic(startCol, startRow));

  let expansions = 0;
  while (heapSize > 0) {
    const current = heapPop();
    // A cell improved after being queued leaves its older entry behind; the fresher one
    // pops first (lower f) and closes the cell, so the stale one is simply skipped here.
    if (closed[current] === 1) continue;

    if (current === endCell) {
      const path: PathStep[] = [];
      for (let cell = current; parent[cell] !== -1; cell = parent[cell]) {
        path.push({ col: cell % width, row: Math.floor(cell / width) });
      }
      path.reverse();
      return path;
    }

    if (expansions >= maxExpansions) return null;
    expansions++;
    closed[current] = 1;

    const currentCol = current % width;
    const currentRow = (current - currentCol) / width;
    const currentG = gCost[current];

    for (const offset of NEIGHBOR_OFFSETS) {
      const neighborCol = currentCol + offset.dx;
      const neighborRow = currentRow + offset.dy;
      if (neighborCol < 0 || neighborCol >= width || neighborRow < 0 || neighborRow >= height) continue;
      if (isSolid(neighborCol, neighborRow)) continue;

      // Refuse to cut a diagonal between two walls — an entity that wide would
      // visually clip through the corner.
      if (offset.dx !== 0 && offset.dy !== 0) {
        if (isSolid(currentCol + offset.dx, currentRow) || isSolid(currentCol, currentRow + offset.dy)) continue;
      }

      const neighbor = neighborRow * width + neighborCol;
      const seen = stamp[neighbor] === gen;
      if (seen && closed[neighbor] === 1) continue;

      const costToNeighbor = currentG + offset.cost;
      if (seen && costToNeighbor >= gCost[neighbor]) continue;

      stamp[neighbor] = gen;
      closed[neighbor] = 0;
      gCost[neighbor] = costToNeighbor;
      parent[neighbor] = current;
      heapPush(neighbor, costToNeighbor + heuristic(neighborCol, neighborRow));
    }
  }

  return null;
}

// ---------------------------------------------------------------------------------------
// Connected components. A cheap pre-check for the search above: two tiles in different
// components can never be joined by a static route, so a caller can refuse the goal
// without flooding the map to prove it. Built once per chunk by `MapSystem.getComponentGrid`.
// ---------------------------------------------------------------------------------------

/** The four orthogonal steps a region is grown by. */
const COMPONENT_NEIGHBORS: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * Labels every open cell of a width×height grid with the id of its connected region
 * (0-based), and every solid cell with `SOLID_COMPONENT`. Regions are 4-connected, which is
 * exactly the connectivity `findPath` has: its diagonal step is refused unless both
 * orthogonal neighbours are open, so a diagonal never joins what an orthogonal walk can't.
 */
export function buildComponentGrid(
  width: number,
  height: number,
  isSolid: (col: number, row: number) => boolean,
): Int32Array {
  const cells = width * height;
  const ids = new Int32Array(cells).fill(SOLID_COMPONENT);
  const open = new Uint8Array(cells);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!isSolid(col, row)) open[row * width + col] = 1;
    }
  }

  const queue = new Int32Array(cells);
  let nextId = 0;
  for (let seed = 0; seed < cells; seed++) {
    if (open[seed] === 0 || ids[seed] !== SOLID_COMPONENT) continue;
    const id = nextId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    ids[seed] = id;
    while (head < tail) {
      const cell = queue[head++];
      const col = cell % width;
      const row = (cell - col) / width;
      for (const [dc, dr] of COMPONENT_NEIGHBORS) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nc >= width || nr < 0 || nr >= height) continue;
        const next = nr * width + nc;
        if (open[next] === 1 && ids[next] === SOLID_COMPONENT) {
          ids[next] = id;
          queue[tail++] = next;
        }
      }
    }
  }
  return ids;
}

/**
 * Whether two tiles lie in the same walkable region of a grid built by `buildComponentGrid`.
 * False if either is solid or out of bounds — no route can exist to a tile you can't stand on.
 */
export function sameComponent(
  componentGrid: Int32Array,
  width: number,
  col1: number,
  row1: number,
  col2: number,
  row2: number,
): boolean {
  const height = componentGrid.length / width;
  if (col1 < 0 || col1 >= width || row1 < 0 || row1 >= height) return false;
  if (col2 < 0 || col2 >= width || row2 < 0 || row2 >= height) return false;
  const a = componentGrid[row1 * width + col1];
  return a !== SOLID_COMPONENT && a === componentGrid[row2 * width + col2];
}
