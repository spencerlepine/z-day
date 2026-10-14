import type { AreaBuild } from '../area-content.ts';

export const INDUSTRIAL: Record<string, AreaBuild> = {
  '009_overworld': {
    chunks: [{ size: 48, count: 1 }],
  },
  '024_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
  },
  '007_overworld': {
    chunks: [
      { size: 32, count: 2 },
      { size: 24, count: 1 },
    ],
  },
  '010_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 2 },
    ],
  },
  '020_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 1 },
    ],
  },
  '021_overworld': {
    chunks: [{ size: 32, count: 2 }],
  },
};
