import type { AreaContent } from '../area-content.ts';

export const FARM: Record<string, AreaContent> = {
  '003_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
      { size: 16, count: 2 },
    ],
    fits: ['plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-barns', pick: ['barns-barn-medium-s-h3-intact'] },
      { sheet: 'buildings-barns', pick: ['barns-barn-arched-s-h3-intact'] },
      { sheet: 'buildings-barns', pick: ['barns-barn-small-s-h2-intact'] },
      { sheet: 'buildings-silos', pick: ['silos-silo-bin-s-h3-intact'] },
      { sheet: 'buildings-silos', pick: ['silos-silo-stave-s-h3-intact'] },
      { sheet: 'buildings-silos', pick: ['silos-water-tank-s-h3-intact'] },
      { sheet: 'buildings-greenhouses', pick: ['greenhouses-greenhouse-glass-s-h1-intact'] },
      { sheet: 'buildings-greenhouses', pick: ['greenhouses-greenhouse-poly-s-h1-intact'] },
      { sheet: 'buildings-sheds', pick: ['sheds-wood-plank-s-h1-intact', 'sheds-wood-grey-s-h1-intact', 'sheds-wood-green-s-h1-intact'] },
      { sheet: 'buildings-garages', pick: ['garages-1car-grey-s-h1-intact', 'garages-1car-green-s-h1-intact', 'garages-1car-tin-s-h1-intact'] },
      { sheet: 'buildings-outhouses', pick: ['outhouses-outhouse-*-s-h1-intact'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '014_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['plains', 'meadow', 'dead-forest'],
    buildings: [
      { sheet: 'buildings-barns', pick: ['barns-barn-medium-s-h3-abandoned-*'] },
      { sheet: 'buildings-barns', pick: ['barns-barn-arched-s-h3-abandoned-*'] },
      { sheet: 'buildings-barns', pick: ['barns-barn-small-s-h2-abandoned-*'] },
      { sheet: 'buildings-silos', pick: ['silos-silo-bin-s-h3-abandoned-*'] },
      { sheet: 'buildings-silos', pick: ['silos-silo-stave-s-h3-abandoned-*'] },
      { sheet: 'buildings-silos', pick: ['silos-water-tank-s-h3-abandoned-*'] },
      { sheet: 'buildings-sheds', pick: ['sheds-wood-grey-s-h1-abandoned-*', 'sheds-wood-plank-s-h1-abandoned-*'] },
      { sheet: 'buildings-sheds', pick: ['sheds-abandoned-rust-s-h1-abandoned-*'] },
      { sheet: 'buildings-sheds', pick: ['sheds-wood-green-s-h1-abandoned-*', 'sheds-wood-cream-s-h1-abandoned-*'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '015_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['plains', 'meadow'],
    buildings: [{ sheet: 'buildings-botanical', pick: ['botanical-bandstand-s-h2-intact'] }],
    paths: { material: 'gravel-path', width: 2 },
  },
  '016_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['forest', 'swamp', 'plains'],
    buildings: [
      { sheet: 'buildings-botanical', pick: ['botanical-palm-house-s-h1-intact'] },
      { sheet: 'buildings-botanical', pick: ['botanical-curved-range-s-h1-intact'] },
      { sheet: 'buildings-botanical', pick: ['botanical-bandstand-s-h2-intact'] },
      {
        sheet: 'buildings-botanical',
        pick: ['botanical-long-greenhouse-s-h1-intact'],
      },
      { sheet: 'buildings-botanical', pick: ['botanical-potting-shed-s-h1-intact'] },
      { sheet: 'buildings-botanical', pick: ['botanical-ticket-kiosk-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '017_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['plains', 'scrubland'],
    buildings: [
      { sheet: 'buildings-barracks', pick: ['barracks-barracks-block-s-h1-intact'] },
      { sheet: 'buildings-police', pick: ['police-block-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-galv-s-h2-intact', 'warehouses-blue-s-h2-intact'] },
      { sheet: 'buildings-guardshacks', pick: ['guardshacks-guardshack-block-s-h1-intact'] },
      { sheet: 'buildings-guardshacks', pick: ['guardshacks-guardshack-steel-s-h1-intact'] },
    ],
    paths: { material: 'dirt-road', width: 2 },
  },
  '018_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['forest', 'urban', 'dead-forest'],
    buildings: [
      { sheet: 'buildings-clinics', pick: ['clinics-brick-2-s-h2-abandoned-1'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-2-s-h2-abandoned-1'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-1-s-h1-abandoned-1'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-1-s-h1-abandoned-2'] },
      { sheet: 'buildings-churches', pick: ['churches-chapel-brick-s-h2-abandoned-1'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '019_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['dead-forest', 'autumn-wood'],
    buildings: [
      { sheet: 'buildings-haunted-church', pick: ['churches-haunted-gothic-s-h2-intact'] },
      { sheet: 'buildings-churches', pick: ['churches-chapel-brick-s-h2-abandoned-1'] },
      { sheet: 'buildings-churches', pick: ['churches-chapel-stone-s-h2-abandoned-1'] },
      { sheet: 'buildings-churches', pick: ['churches-chapel-white-s-h2-abandoned-1'] },
      { sheet: 'buildings-mausoleums', pick: ['mausoleums-fieldstone-s-h1-intact'] },
      { sheet: 'buildings-mausoleums', pick: ['mausoleums-granite-s-h1-abandoned-1'] },
      { sheet: 'buildings-churches', pick: ['churches-chapel-ruined-s-h2-abandoned-1'] },
      { sheet: 'buildings-mausoleums', pick: ['mausoleums-flat-s-h1-abandoned-1'] },
      { sheet: 'buildings-mausoleums', pick: ['mausoleums-open-s-h1-damaged'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
};
