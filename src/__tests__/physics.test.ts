import { describe, it, expect } from 'vitest';
import { Physics } from '../components/Physics';

// A one-tile wall between two entities pressed against it from either side.
const wall = { x: 16, y: 0, width: 16, height: 16 };

describe('Physics.segmentIntersects', () => {
  it('blocks a segment that crosses the box', () => {
    expect(Physics.segmentIntersects(10, 8, 38, 8, wall)).toBe(true);
  });

  it('clears a segment that runs alongside the box', () => {
    expect(Physics.segmentIntersects(0, 20, 40, 20, wall)).toBe(false);
  });

  it('clears a segment that stops short of the box', () => {
    expect(Physics.segmentIntersects(0, 8, 12, 8, wall)).toBe(false);
  });

  it('counts a graze along an edge, so diagonal wall corners seal', () => {
    expect(Physics.segmentIntersects(0, 32, 32, 0, { x: 0, y: 0, width: 16, height: 16 })).toBe(true);
  });

  it('handles axis-aligned segments', () => {
    expect(Physics.segmentIntersects(24, -10, 24, 30, wall)).toBe(true);
    expect(Physics.segmentIntersects(40, -10, 40, 30, wall)).toBe(false);
  });
});
