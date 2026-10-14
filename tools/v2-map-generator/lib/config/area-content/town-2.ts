import type { AreaContent } from '../area-content.ts';

export const TOWN2: Record<string, AreaContent> = {
  '034_overworld': {
    chunks: [
      { size: 64, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-city-grocery', pick: ['city-supermarket-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-bank-s-h2-intact'] },
      { sheet: 'buildings-city-blocks', pick: ['city-corner-shop-s-h2-intact'] },
      { sheet: 'buildings-police', pick: ['police-brick-s-h2-intact', 'police-block-s-h2-intact', 'police-mansard-s-h2-intact'] },
      {
        sheet: 'buildings-firestations',
        pick: ['firestations-brick-s-h2-intact', 'firestations-gable-s-h2-intact', 'firestations-brown-s-h2-intact'],
      },
      { sheet: 'buildings-shops', pick: ['shops-arcade-1-s-h1-intact', 'shops-arcade-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-laundromat-1-s-h1-intact', 'shops-laundromat-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-liquor-1-s-h1-intact', 'shops-liquor-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-office-1-s-h1-intact', 'shops-office-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-pawn-1-s-h1-intact', 'shops-pawn-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-pharmacy-1-s-h1-intact', 'shops-pharmacy-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-restaurant-1-s-h1-intact', 'shops-restaurant-2-s-h2-intact'] },
      { sheet: 'buildings-shops', pick: ['shops-video-1-s-h1-intact', 'shops-video-2-s-h2-intact'] },
      { sheet: 'buildings-gunshops', pick: ['gunshops-brick-s-h1-intact'] },
      { sheet: 'buildings-gunshops', pick: ['gunshops-sporting-s-h1-intact'] },
      { sheet: 'buildings-gunshops', pick: ['gunshops-brick-s-h1-fortified-1', 'gunshops-fortified-s-h1-intact'] },
      { sheet: 'buildings-kiosks', pick: ['kiosks-hotdog-white-s-h1-intact'] },
      { sheet: 'buildings-kiosks', pick: ['kiosks-newsstand-green-s-h1-intact'] },
      { sheet: 'buildings-kiosks', pick: ['kiosks-ticket-red-s-h1-intact'] },
      { sheet: 'buildings-kiosks', pick: ['kiosks-keys-yellow-s-h1-intact'] },
      { sheet: 'buildings-diners', pick: ['diners-diner-flat-s-h1-intact', 'diners-diner-vestibule-s-h1-intact'] },
      { sheet: 'buildings-diners', pick: ['diners-diner-railcar-s-h1-intact'] },
      { sheet: 'buildings-gas', pick: ['gas-kiosk-stucco-s-h1-intact', 'gas-kiosk-block-s-h1-intact', 'gas-kiosk-tan-s-h1-intact'] },
      { sheet: 'buildings-gas-canopies', pick: ['gas-canopy-red-s-h2-intact', 'gas-canopy-blue-s-h2-intact'] },
      { sheet: 'buildings-motels', pick: ['motels-motel-stucco-s-h1-intact', 'motels-motel-block-s-h1-intact', 'motels-motel-mint-s-h1-intact'] },
      { sheet: 'buildings-motel-offices', pick: ['motels-office-flat-s-h1-intact', 'motels-office-mansard-s-h1-intact'] },
    ],
    paths: { material: 'sidewalk', width: 2 },
  },
  '035_overworld': {
    chunks: [{ size: 32, count: 2 }],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-clinics', pick: ['clinics-brick-2-s-h2-intact', 'clinics-panel-2-s-h2-intact'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-1-s-h1-intact', 'clinics-panel-1-s-h1-intact'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-2-s-h2-intact', 'clinics-panel-2-s-h2-intact'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-1-s-h1-intact', 'clinics-panel-1-s-h1-intact'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-2-s-h2-intact', 'clinics-panel-2-s-h2-intact'] },
      { sheet: 'buildings-clinics', pick: ['clinics-brick-1-s-h1-intact', 'clinics-panel-1-s-h1-intact'] },
    ],
    paths: { material: 'sidewalk', width: 2 },
  },
  '036_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['urban', 'ashland'],
    buildings: [
      { sheet: 'buildings-city-blocks', pick: ['city-office-stub-s-h5-burnt', 'city-office-stub-s-h5-collapsed', 'city-office-stub-s-h5-damaged'] },
      {
        sheet: 'buildings-city-blocks',
        pick: ['city-apartments-shelled-s-h4-burnt', 'city-apartments-shelled-s-h4-damaged', 'city-apartments-shelled-s-h4-collapsed'],
      },
      {
        sheet: 'buildings-city-blocks',
        pick: ['city-apartments-shelled-s-h4-burnt', 'city-apartments-shelled-s-h4-damaged', 'city-apartments-shelled-s-h4-collapsed'],
      },
      {
        sheet: 'buildings-concrete',
        pick: ['concrete-medium-blown-s-h3-burnt', 'concrete-medium-blown-s-h2-burnt', 'concrete-medium-blown-s-h3-intact'],
      },
      {
        sheet: 'buildings-concrete',
        pick: [
          'concrete-medium-shelled-s-h3-burnt',
          'concrete-medium-shelled-s-h2-burnt',
          'concrete-medium-stub-s-h3-burnt',
          'concrete-medium-stub-s-h2-burnt',
        ],
      },
      { sheet: 'buildings-city-blocks', pick: ['city-bank-s-h2-collapsed', 'city-bank-s-h2-burnt', 'city-bank-s-h2-damaged'] },
      {
        sheet: 'buildings-concrete',
        pick: ['concrete-small-gutted-s-h3-burnt', 'concrete-small-gutted-s-h2-burnt', 'concrete-small-shelled-s-h3-burnt'],
      },
      {
        sheet: 'buildings-concrete',
        pick: ['concrete-small-block-s-h3-collapsed', 'concrete-small-block-s-h2-collapsed', 'concrete-small-block-s-h3-burnt'],
      },
      { sheet: 'buildings-city-blocks', pick: ['city-corner-shop-s-h2-collapsed', 'city-corner-shop-s-h2-burnt', 'city-corner-shop-s-h2-damaged'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-s-h1-abandoned-1', 'concrete-foundation-s-h1-abandoned-2'] },
    ],
    paths: { material: 'paved-road', width: 2 },
  },
};
