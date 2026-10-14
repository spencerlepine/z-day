import type { AreaBuild } from '../area-content.ts';

export const WATER: Record<string, AreaBuild> = {
  '040_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
  },
  '041_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '042_overworld': {
    chunks: [{ size: 12, count: 1 }],
  },
  '043_overworld': {
    chunks: [{ size: 24, count: 1 }],
  },
  '044_overworld': {
    chunks: [{ size: 16, count: 3 }],
  },
  '045_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
};
