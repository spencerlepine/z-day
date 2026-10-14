import type { AreaBuild } from '../area-content.ts';

export const MILITARY: Record<string, AreaBuild> = {
  '006_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '028_overworld': {
    chunks: [
      { size: 32, count: 2 },
      { size: 24, count: 2 },
    ],
  },
  '029_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '030_overworld': {
    chunks: [
      { size: 64, count: 1 },
      { size: 32, count: 1 },
    ],
  },
  '031_overworld': {
    chunks: [{ size: 24, count: 2 }],
  },
};
