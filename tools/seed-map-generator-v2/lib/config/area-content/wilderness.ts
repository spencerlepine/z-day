import type { AreaContent } from '../area-content.ts';

export const WILDERNESS: Record<string, AreaContent> = {
  '001_overworld': {
    chunks: [{ size: 24, count: 1 }],
    fits: ['forest'],
    buildings: [
      { sheet: 'buildings-cabins', pick: ['cabins-cabin-s-h1-intact', 'cabins-cabin-shed-s-h1-intact'] },
      {
        sheet: 'buildings-sheds',
        pick: ['sheds-wood-plank-s-h1-intact'],
      },
      { sheet: 'buildings-outhouses', pick: ['outhouses-outhouse-*-s-h1-intact'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '002_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['forest', 'plains', 'meadow'],
    buildings: [
      {
        sheet: 'buildings-churches',
        pick: [
          'churches-chapel-ruined-s-h2-damaged',
          'churches-chapel-ruined-s-h2-collapsed',
          'churches-chapel-ruined-s-h2-abandoned-1',
          'churches-chapel-ruined-s-h2-abandoned-2',
        ],
      },
      { sheet: 'buildings-churches', pick: ['churches-chapel-stone-s-h2-collapsed', 'churches-chapel-stone-s-h2-burnt'] },
      {
        sheet: 'buildings-churches',
        pick: ['churches-chapel-stone-s-h2-damaged', 'churches-chapel-stone-s-h2-abandoned-1', 'churches-chapel-stone-s-h2-abandoned-2'],
      },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '011_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['forest', 'stone', 'deep-mountain'],
    buildings: [
      { sheet: 'buildings-mines', pick: ['mines-headframe-timber-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-hoist-house-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-ore-bin-s-h3-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-powder-magazine-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '012_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['dense-forest', 'forest'],
    buildings: [],
    paths: { material: 'gravel-path', width: 2 },
  },
  '013_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['forest', 'taiga'],
    buildings: [
      {
        sheet: 'buildings-ranger',
        pick: ['ranger-station-s-h2-intact'],
      },
      {
        sheet: 'buildings-ranger',
        pick: ['ranger-hunting-cabin-s-h2-intact'],
      },
      { sheet: 'buildings-sheds', pick: ['sheds-wood-plank-s-h1-intact', 'sheds-wood-green-s-h1-intact', 'sheds-wood-grey-s-h1-intact'] },
      { sheet: 'buildings-sheds', pick: ['sheds-wood-grey-s-h1-intact', 'sheds-wood-cream-s-h1-intact'] },
      { sheet: 'buildings-outhouses', pick: ['outhouses-outhouse-*-s-h1-intact'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
};
