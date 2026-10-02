import { describe, it, expect } from 'vitest';
import {
  findPath,
  buildComponentGrid,
  sameComponent,
  SOLID_COMPONENT,
  DEFAULT_MAX_EXPANSIONS,
  type PathStep,
} from '../components/Pathfinding';

const SQRT2 = 1.4142135;

/** Parses an ASCII map: `#` is solid, anything else open. */
function gridFrom(rows: string[]) {
  const height = rows.length;
  const width = rows[0].length;
  const isSolid = (col: number, row: number) =>
    col < 0 || col >= width || row < 0 || row >= height || rows[row][col] === '#';
  return { width, height, isSolid };
}

function pathCost(start: PathStep, path: PathStep[]): number {
  let cost = 0;
  let prev = start;
  for (const step of path) {
    const dx = Math.abs(step.col - prev.col);
    const dy = Math.abs(step.row - prev.row);
    cost += dx && dy ? SQRT2 : 1;
    prev = step;
  }
  return cost;
}

/**
 * Reference Dijkstra under the same movement rules (8-way, no corner cutting), so the tests
 * assert optimality rather than one particular tie-break.
 */
function optimalCost(
  start: PathStep,
  goal: PathStep,
  width: number,
  height: number,
  isSolid: (c: number, r: number) => boolean,
): number | null {
  const dist = new Map<number, number>([[start.row * width + start.col, 0]]);
  const done = new Set<number>();
  for (;;) {
    let best = -1;
    let bestD = Infinity;
    for (const [cell, d] of dist) {
      if (!done.has(cell) && d < bestD) { best = cell; bestD = d; }
    }
    if (best === -1) return null;
    const col = best % width;
    const row = Math.floor(best / width);
    if (col === goal.col && row === goal.row) return bestD;
    done.add(best);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
      const nc = col + dx;
      const nr = row + dy;
      if (nc < 0 || nc >= width || nr < 0 || nr >= height || isSolid(nc, nr)) continue;
      if (dx && dy && (isSolid(col + dx, row) || isSolid(col, row + dy))) continue;
      const nd = bestD + (dx && dy ? SQRT2 : 1);
      const cell = nr * width + nc;
      if (nd < (dist.get(cell) ?? Infinity)) dist.set(cell, nd);
    }
  }
}

/** Every step is a legal move from the one before, lands on an open tile, and the last is the goal. */
function expectValidPath(path: PathStep[], start: PathStep, goal: PathStep, isSolid: (c: number, r: number) => boolean) {
  let prev = start;
  for (const step of path) {
    const dx = step.col - prev.col;
    const dy = step.row - prev.row;
    expect(Math.abs(dx)).toBeLessThanOrEqual(1);
    expect(Math.abs(dy)).toBeLessThanOrEqual(1);
    expect(dx !== 0 || dy !== 0).toBe(true);
    expect(isSolid(step.col, step.row)).toBe(false);
    if (dx && dy) {
      expect(isSolid(prev.col + dx, prev.row)).toBe(false);
      expect(isSolid(prev.col, prev.row + dy)).toBe(false);
    }
    prev = step;
  }
  expect(prev).toEqual(goal);
}

describe('findPath', () => {
  it('returns an empty path for start === goal and null for a solid goal', () => {
    const { width, height, isSolid } = gridFrom(['..#', '...']);
    expect(findPath(0, 0, 0, 0, width, height, isSolid)).toEqual([]);
    expect(findPath(0, 0, 2, 0, width, height, isSolid)).toBeNull();
  });

  it('returns null for an out-of-bounds start or goal', () => {
    const { width, height, isSolid } = gridFrom(['...', '...']);
    expect(findPath(0, 0, 5, 0, width, height, isSolid)).toBeNull();
    expect(findPath(-1, 0, 1, 0, width, height, isSolid)).toBeNull();
  });

  it('takes the diagonal across an open field', () => {
    const { width, height, isSolid } = gridFrom(['.....', '.....', '.....', '.....']);
    const path = findPath(0, 0, 3, 3, width, height, isSolid)!;
    expect(path).toHaveLength(3);
    expectValidPath(path, { col: 0, row: 0 }, { col: 3, row: 3 }, isSolid);
    expect(pathCost({ col: 0, row: 0 }, path)).toBeCloseTo(3 * SQRT2, 5);
  });

  it('routes around a wall with an optimal, legal path that never cuts a corner', () => {
    const rows = [
      '..........',
      '..######..',
      '.......#..',
      '.#####.#..',
      '.#...#.#..',
      '.#.#.#.#..',
      '...#......',
    ];
    const { width, height, isSolid } = gridFrom(rows);
    const start = { col: 0, row: 0 };
    const goal = { col: 4, row: 4 };
    const path = findPath(start.col, start.row, goal.col, goal.row, width, height, isSolid)!;
    expect(path).not.toBeNull();
    expectValidPath(path, start, goal, isSolid);
    expect(pathCost(start, path)).toBeCloseTo(optimalCost(start, goal, width, height, isSolid)!, 4);
  });

  it('returns null for a walled-off goal', () => {
    const { width, height, isSolid } = gridFrom(['......', '..###.', '..#.#.', '..###.', '......']);
    expect(findPath(0, 0, 3, 2, width, height, isSolid)).toBeNull();
  });

  it('gives up within maxExpansions instead of flooding the region', () => {
    // Goal sealed in the far corner of a 60x60 field: an unbounded search must visit every
    // open cell to prove it unreachable; a budgeted one stops early.
    const rows: string[] = [];
    for (let r = 0; r < 60; r++) {
      if (r === 57) rows.push('.'.repeat(56) + '####');
      else if (r > 57) rows.push('.'.repeat(56) + '#..#');
      else rows.push('.'.repeat(60));
    }
    const { width, height, isSolid } = gridFrom(rows);
    let calls = 0;
    const counting = (c: number, r: number) => { calls++; return isSolid(c, r); };

    expect(findPath(0, 0, 58, 58, width, height, counting)).toBeNull();
    const unboundedCalls = calls;

    calls = 0;
    expect(findPath(0, 0, 58, 58, width, height, counting, { maxExpansions: 100 })).toBeNull();
    // 100 expansions × at most 8 neighbours × at most 3 solidity probes each, plus the goal check.
    expect(calls).toBeLessThanOrEqual(100 * 8 * 3 + 1);
    expect(calls).toBeLessThan(unboundedCalls / 10);
  });

  it('finds a short route unchanged when the budget is generous', () => {
    const rows = ['..........', '.########.', '..........'];
    const { width, height, isSolid } = gridFrom(rows);
    const free = findPath(0, 0, 9, 2, width, height, isSolid)!;
    const budgeted = findPath(0, 0, 9, 2, width, height, isSolid, { maxExpansions: DEFAULT_MAX_EXPANSIONS })!;
    expect(budgeted).not.toBeNull();
    expect(pathCost({ col: 0, row: 0 }, budgeted)).toBeCloseTo(pathCost({ col: 0, row: 0 }, free), 5);
  });

  it('reuses its scratch buffers across searches and grid sizes without leaking state', () => {
    const big = gridFrom(Array.from({ length: 40 }, () => '.'.repeat(50)));
    const first = findPath(0, 0, 49, 39, big.width, big.height, big.isSolid)!;
    expect(first).toHaveLength(49);

    // A smaller grid after a larger one: indices alias old cells, so stale data must be ignored.
    const small = gridFrom(['....', '.##.', '....']);
    const start = { col: 0, row: 1 };
    const goal = { col: 3, row: 1 };
    const path = findPath(start.col, start.row, goal.col, goal.row, small.width, small.height, small.isSolid)!;
    expectValidPath(path, start, goal, small.isSolid);
    expect(pathCost(start, path)).toBeCloseTo(optimalCost(start, goal, small.width, small.height, small.isSolid)!, 4);

    // And the same search twice is deterministic.
    const again = findPath(start.col, start.row, goal.col, goal.row, small.width, small.height, small.isSolid);
    expect(again).toEqual(path);
    const bigAgain = findPath(0, 0, 49, 39, big.width, big.height, big.isSolid);
    expect(bigAgain).toEqual(first);
  });
});

describe('buildComponentGrid / sameComponent', () => {
  const rows = [
    '....#...',
    '....#...',
    '....#...',
    '#####...',
    '........',
  ];
  const { width, height, isSolid } = gridFrom(rows);
  const grid = buildComponentGrid(width, height, isSolid);

  it('marks solid cells with SOLID_COMPONENT', () => {
    expect(grid[0 * width + 4]).toBe(SOLID_COMPONENT);
    expect(grid[3 * width + 0]).toBe(SOLID_COMPONENT);
  });

  it('gives two regions separated by a wall different ids', () => {
    expect(grid[0]).not.toBe(SOLID_COMPONENT);
    expect(grid[0 * width + 7]).not.toBe(SOLID_COMPONENT);
    expect(grid[0]).not.toBe(grid[0 * width + 7]);
    expect(sameComponent(grid, width, 0, 0, 7, 0)).toBe(false);
    expect(sameComponent(grid, width, 1, 1, 2, 4)).toBe(false);
  });

  it('gives every open cell of one region the same id', () => {
    const pocket = grid[0];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) expect(grid[r * width + c]).toBe(pocket);
    // The L-shaped outside: the right column joins the bottom row around the wall's end.
    expect(sameComponent(grid, width, 7, 0, 0, 4)).toBe(true);
    expect(sameComponent(grid, width, 5, 2, 3, 4)).toBe(true);
  });

  it('never pairs a solid or out-of-bounds tile with anything', () => {
    expect(sameComponent(grid, width, 4, 0, 4, 1)).toBe(false);
    expect(sameComponent(grid, width, 0, 0, 0, 0)).toBe(true);
    expect(sameComponent(grid, width, 0, 0, 8, 0)).toBe(false);
    expect(sameComponent(grid, width, 0, -1, 0, 0)).toBe(false);
  });

  it('agrees with findPath on reachability', () => {
    for (const [c1, r1, c2, r2] of [[0, 0, 7, 0], [0, 0, 3, 2], [7, 0, 0, 4], [1, 1, 6, 4]]) {
      const reachable = findPath(c1, r1, c2, r2, width, height, isSolid) !== null;
      expect(sameComponent(grid, width, c1, r1, c2, r2)).toBe(reachable);
    }
  });
});

// Run with `PATH_BENCH=1 npx vitest run pathfinding` to print timings; skipped otherwise.
describe.skipIf(!process.env.PATH_BENCH)('findPath benchmark', () => {
  it('times the flood and chase cases on an 80x76 chunk', () => {
    const W = 80;
    const H = 76;
    const rows: string[] = [];
    for (let r = 0; r < H; r++) {
      let row = '';
      for (let c = 0; c < W; c++) {
        const edge = r === 0 || c === 0 || r === H - 1 || c === W - 1;
        const pillar = r % 7 === 3 && c % 9 === 4;
        const pocket = r >= 60 && r <= 64 && c >= 60 && c <= 64 && (r === 60 || r === 64 || c === 60 || c === 64);
        row += edge || pillar || pocket ? '#' : '.';
      }
      rows.push(row);
    }
    // Backed by a Uint8Array like the game's solid grid, so the predicate costs what it costs in play.
    const { width, height } = gridFrom(rows);
    const solid = new Uint8Array(width * height);
    rows.forEach((row, r) => { for (let c = 0; c < width; c++) if (row[c] === '#') solid[r * width + c] = 1; });
    const isSolid = (c: number, r: number) => solid[r * width + c] === 1;
    const time = (label: string, fn: () => unknown, iterations = 200) => {
      fn();
      const t0 = performance.now();
      for (let i = 0; i < iterations; i++) fn();
      const perCall = (performance.now() - t0) / iterations;
      console.log(`${label}: ${perCall.toFixed(3)} ms`);
      return perCall;
    };
    time('flood (walled-off goal, unbounded)', () => findPath(2, 2, 62, 62, width, height, isSolid));
    time('flood (walled-off goal, budget 1200)', () =>
      findPath(2, 2, 62, 62, width, height, isSolid, { maxExpansions: DEFAULT_MAX_EXPANSIONS }));
    time('chase (~50 tiles, reachable)', () => findPath(2, 2, 55, 40, width, height, isSolid));
    time('short (~10 tiles)', () => findPath(10, 10, 18, 16, width, height, isSolid));
    expect(true).toBe(true);
  });
});
