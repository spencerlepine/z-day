import type { AreaContent } from '../area-content.ts';

export const INDUSTRIAL2: Record<string, AreaContent> = {
  '022_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['urban', 'ashland'],
    buildings: [
      { sheet: 'buildings-warehouses', pick: ['warehouses-galv-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-barrel-tan-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-blue-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-green-office-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-garage-rust-s-h2-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-medium-block-s-h3-intact', 'concrete-medium-shelled-s-h3-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-small-block-s-h2-intact', 'concrete-small-gutted-s-h2-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '023_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 2 },
    ],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-warehouses', pick: ['warehouses-galv-s-h2-intact', 'warehouses-blue-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-barrel-tan-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-green-office-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-garage-rust-s-h2-intact'] },
      { sheet: 'buildings-warehouses', pick: ['warehouses-galv-s-h2-intact', 'warehouses-blue-s-h2-intact', 'warehouses-barrel-tan-s-h2-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-truck-shed-s-h3-intact'] },
      { sheet: 'buildings-autoshops', pick: ['autoshops-block-blue-s-h1-intact'] },
      { sheet: 'buildings-autoshops', pick: ['autoshops-block-white-s-h1-intact'] },
      { sheet: 'buildings-autoshops', pick: ['autoshops-brick-shed-s-h1-intact'] },
      {
        sheet: 'buildings-garages',
        pick: ['garages-1car-cream-s-h1-intact', 'garages-1car-grey-s-h1-intact', 'garages-1car-tin-s-h1-intact', 'garages-1car-green-s-h1-intact'],
      },
      { sheet: 'buildings-garages', pick: ['garages-1car-open-grey-s-h1-intact'] },
      { sheet: 'buildings-garages', pick: ['garages-1car-grey-s-h1-intact', 'garages-1car-tin-s-h1-intact'] },
      { sheet: 'buildings-garages', pick: ['garages-2car-cream-s-h1-intact', 'garages-2car-grey-s-h1-intact', 'garages-2car-green-s-h1-intact'] },
      { sheet: 'buildings-garages', pick: ['garages-2car-open-cream-s-h1-intact'] },
    ],
    paths: { material: 'paved-road', width: 2 },
  },
};
