import type { AreaBuild } from '../area-content.ts';

export const FARM: Record<string, AreaBuild> = {
  '003_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
      { size: 16, count: 2 },
    ],
  },
  '014_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '015_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
  '016_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '017_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '018_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '019_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
  },
};
