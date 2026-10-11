import type { AreaContent } from '../area-content.ts';

export const DRY: Record<string, AreaContent> = {
  '025_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['badlands', 'stone', 'deep-mountain'],
    buildings: [
      { sheet: 'buildings-mines', pick: ['mines-headframe-timber-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-headframe-steel-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-ore-bin-s-h3-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-hoist-house-s-h1-intact', 'mines-hoist-house-s-h2-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-office-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-assay-shed-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-powder-magazine-s-h1-intact'] },
      { sheet: 'buildings-mines', pick: ['mines-change-house-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '008_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['badlands', 'desert', 'scrubland'],
    buildings: [
      { sheet: 'buildings-churches', pick: ['churches-chapel-white-s-h2-abandoned-*', 'churches-chapel-white-s-h2-damaged'] },
      { sheet: 'buildings-silos', pick: ['silos-water-tank-s-h3-abandoned-*'] },
      { sheet: 'buildings-mines', pick: ['mines-office-s-h1-abandoned-*', 'mines-office-s-h1-damaged'] },
      { sheet: 'buildings-mines', pick: ['mines-office-s-h1-abandoned-*', 'mines-office-s-h1-damaged'] },
      { sheet: 'buildings-mines', pick: ['mines-office-s-h1-abandoned-*', 'mines-office-s-h1-damaged'] },
      { sheet: 'buildings-outhouses', pick: ['outhouses-outhouse-*-s-h1-abandoned-*'] },
      { sheet: 'buildings-outhouses', pick: ['outhouses-outhouse-*-s-h1-damaged'] },
    ],
    paths: { material: 'dirt-road', width: 2 },
  },
  '026_overworld': {
    chunks: [{ size: 24, count: 1 }],
    fits: ['rocky-snow', 'tundra'],
    buildings: [],
  },
  '027_overworld': {
    chunks: [{ size: 16, count: 2 }],
    fits: ['stone', 'deep-mountain', 'rocky-snow'],
    buildings: [],
  },
};
