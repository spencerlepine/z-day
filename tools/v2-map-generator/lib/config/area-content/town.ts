import type { AreaBuild } from '../area-content.ts';

export const TOWN: Record<string, AreaBuild> = {
  '004_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '037_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '038_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '039_overworld': {
    chunks: [
      { size: 64, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '032_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
  '033_overworld': {
    chunks: [{ size: 32, count: 1 }],
  },
  '005_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 5 },
    ],
  },
};
