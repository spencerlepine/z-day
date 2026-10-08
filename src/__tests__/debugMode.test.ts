import { describe, expect, it } from 'vitest';
import { DEBUG_MODE } from '../constants';

describe('release guard', () => {
  // This fails the build if DEBUG_MODE is true. It may fail during local development when you
  // flip DEBUG_MODE on. That's expected: ALWAYS keep this test, it protects the production release.
  it('DEBUG_MODE is false', () => {
    expect(DEBUG_MODE).toBe(false);
  });
});
