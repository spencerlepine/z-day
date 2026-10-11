import type { AreaContent } from '../area-content.ts';

export const TOWN: Record<string, AreaContent> = {
  '004_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-city-blocks', pick: ['city-office-stub-s-h5-intact'] },
      { sheet: 'buildings-city-grocery', pick: ['city-supermarket-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-bank-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-bank-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-apartments-s-h4-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-apartments-s-h4-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-apartments-s-h4-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-apartments-shelled-s-h4-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-corner-shop-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-corner-shop-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-corner-shop-s-h2-intact'] },
    ],
    paths: { material: 'sidewalk', width: 2 },
  },
  '037_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['desert', 'plains', 'scrubland'],
    buildings: [
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact'],
      },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-cream-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-white-s-h1-intact'],
      },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact'],
      },
      { sheet: 'buildings-trailers', pick: ['trailers-trailer-white-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact'] },
      { sheet: 'buildings-trailers', pick: ['trailers-trailer-cream-s-h1-intact', 'trailers-trailer-white-s-h1-intact'] },
      { sheet: 'buildings-trailers', pick: ['trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-cream-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-tarp-s-h1-intact', 'shanties-shanty-ply-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-tarp-s-h1-intact', 'shanties-shanty-ply-s-h1-intact'] },
    ],
    paths: { material: 'dirt-road', width: 2 },
  },
  '038_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['plains', 'desert', 'scrubland'],
    buildings: [
      { sheet: 'buildings-motels', pick: ['motels-motel-block-s-h1-intact'] },
      { sheet: 'buildings-motels', pick: ['motels-motel-mint-s-h1-intact'] },
      { sheet: 'buildings-motels', pick: ['motels-motel-stucco-s-h1-intact'] },
      { sheet: 'buildings-motel-offices', pick: ['motels-office-flat-s-h1-intact', 'motels-office-mansard-s-h1-intact'] },
      {
        sheet: 'buildings-diners',
        pick: ['diners-diner-flat-s-h1-intact', 'diners-diner-vestibule-s-h1-intact', 'diners-diner-railcar-s-h1-intact'],
      },
      { sheet: 'buildings-gas', pick: ['gas-kiosk-stucco-s-h1-intact', 'gas-kiosk-block-s-h1-intact', 'gas-kiosk-tan-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '039_overworld': {
    chunks: [
      { size: 64, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['plains', 'meadow', 'savanna'],
    buildings: [
      {
        sheet: 'buildings-airport',
        pick: ['airport-terminal-s-h2-intact'],
      },
      { sheet: 'buildings-airport', pick: ['airport-control-tower-s-h1-intact'] },
      { sheet: 'buildings-airfield', pick: ['airport-hangar-barrel-s-h2-intact'] },
      { sheet: 'buildings-airfield', pick: ['airport-hangar-arch-s-h3-intact'] },
      { sheet: 'buildings-airfield', pick: ['airport-gatehouse-s-h1-intact'] },
    ],
    zones: [
      { id: 'runway', kind: 'runway', foundation: 0, side: 's' },
      { id: 'apron', kind: 'apron', foundation: 1 },
      { id: 'taxiway', kind: 'taxiway', foundation: 0, joins: ['apron', 'runway'] },
    ],
    paths: { material: 'paved-road', width: 2 },
  },
  '032_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['plains', 'urban', 'savanna'],
    buildings: [
      { sheet: 'buildings-gas-canopies', pick: ['gas-canopy-red-s-h2-intact', 'gas-canopy-blue-s-h2-intact'] },
      { sheet: 'buildings-gas', pick: ['gas-kiosk-tan-s-h1-intact', 'gas-kiosk-block-s-h1-intact', 'gas-kiosk-stucco-s-h1-intact'] },
    ],
    paths: { material: 'paved-road', width: 2 },
  },
  '033_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['plains', 'urban'],
    buildings: [],
    paths: { material: 'paved-road', width: 2 },
  },
  '005_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 5 },
    ],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-homes', pick: ['homes-box-cream-s-h1-intact', 'homes-box-grey-s-h1-intact', 'homes-box-green-s-h1-intact'] },
      { sheet: 'buildings-homes', pick: ['homes-box-cream-s-h1-intact', 'homes-box-grey-s-h1-intact', 'homes-box-green-s-h1-intact'] },
      { sheet: 'buildings-homes', pick: ['homes-l-cream-s-h1-intact', 'homes-l-grey-s-h1-intact', 'homes-l-green-s-h1-intact'] },
      { sheet: 'buildings-homes', pick: ['homes-l-cream-s-h1-intact', 'homes-l-grey-s-h1-intact', 'homes-l-green-s-h1-intact'] },
      { sheet: 'buildings-homes-2', pick: ['homes-t-cream-s-h1-intact', 'homes-t-grey-s-h1-intact', 'homes-t-green-s-h1-intact'] },
      { sheet: 'buildings-homes-2', pick: ['homes-t-cream-s-h1-intact', 'homes-t-grey-s-h1-intact', 'homes-t-green-s-h1-intact'] },
      { sheet: 'buildings-homes-2', pick: ['homes-garage-cream-s-h1-intact', 'homes-garage-grey-s-h1-intact', 'homes-garage-green-s-h1-intact'] },
      { sheet: 'buildings-homes-2', pick: ['homes-garage-cream-s-h1-intact', 'homes-garage-grey-s-h1-intact', 'homes-garage-green-s-h1-intact'] },
      {
        sheet: 'buildings-homes-layers',
        pick: [
          'homes-box-cream-s-h1-fortified-1',
          'homes-box-grey-s-h1-fortified-1',
          'homes-box-green-s-h1-fortified-1',
          'homes-l-cream-s-h1-fortified-1',
          'homes-l-grey-s-h1-fortified-1',
          'homes-l-green-s-h1-fortified-1',
        ],
      },
      {
        sheet: 'buildings-homes-2-layers',
        pick: [
          'homes-t-cream-s-h1-fortified-2',
          'homes-t-grey-s-h1-fortified-2',
          'homes-t-green-s-h1-fortified-2',
          'homes-garage-cream-s-h1-fortified-2',
          'homes-garage-grey-s-h1-fortified-2',
          'homes-garage-green-s-h1-fortified-2',
        ],
      },
      { sheet: 'buildings-garages', pick: ['garages-1car-cream-s-h1-intact', 'garages-1car-grey-s-h1-intact', 'garages-1car-green-s-h1-intact'] },
      { sheet: 'buildings-garages', pick: ['garages-2car-cream-s-h1-intact', 'garages-2car-grey-s-h1-intact', 'garages-2car-green-s-h1-intact'] },
      {
        sheet: 'buildings-sheds',
        pick: ['sheds-wood-cream-s-h1-intact', 'sheds-wood-grey-s-h1-intact', 'sheds-wood-green-s-h1-intact', 'sheds-wood-plank-s-h1-intact'],
      },
      {
        sheet: 'buildings-sheds',
        pick: ['sheds-wood-cream-s-h1-intact', 'sheds-wood-grey-s-h1-intact', 'sheds-wood-green-s-h1-intact', 'sheds-wood-plank-s-h1-intact'],
      },
      { sheet: 'buildings-sheds', pick: ['sheds-urban-cinder-s-h1-intact', 'sheds-urban-metal-s-h1-intact'] },
    ],
    paths: { material: 'sidewalk', width: 2 },
  },
};
