import type { AreaBuild } from '../area-content.ts';

export const DRY: Record<string, AreaBuild> = {
  '025_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
  },
  '008_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '026_overworld': {
    chunks: [{ size: 24, count: 1 }],
  },
  '027_overworld': {
    chunks: [{ size: 16, count: 2 }],
  },
};
