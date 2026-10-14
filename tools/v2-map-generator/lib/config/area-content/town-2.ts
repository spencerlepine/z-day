import type { AreaBuild } from '../area-content.ts';

export const TOWN2: Record<string, AreaBuild> = {
  '034_overworld': {
    chunks: [
      { size: 64, count: 1 },
      { size: 32, count: 1 },
    ],
  },
  '035_overworld': {
    chunks: [{ size: 32, count: 2 }],
  },
  '036_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
  },
};
