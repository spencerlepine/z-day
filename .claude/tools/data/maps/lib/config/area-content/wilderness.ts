import type { AreaBuild } from '../area-content.ts';

export const WILDERNESS: Record<string, AreaBuild> = {
  '001_overworld': {
    chunks: [{ size: 24, count: 1 }],
  },
  '002_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '011_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
  '012_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
  '013_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
};
