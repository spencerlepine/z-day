import type { AreaContent } from '../area-content.ts';

export const INDUSTRIAL: Record<string, AreaContent> = {
  '009_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['urban', 'scrubland'],
    buildings: [
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-tarp-s-h1-intact', 'shanties-shanty-ply-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact'],
      },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact'],
      },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact'],
      },
      { sheet: 'buildings-sheds', pick: ['sheds-abandoned-rust-s-h1-intact', 'sheds-urban-metal-s-h1-intact'] },
      { sheet: 'buildings-sheds', pick: ['sheds-urban-cinder-s-h1-intact', 'sheds-urban-metal-s-h1-intact'] },
      { sheet: 'buildings-sheds', pick: ['sheds-urban-metal-s-h1-intact', 'sheds-abandoned-rust-s-h1-intact'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '024_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['desert', 'scrubland', 'badlands'],
    buildings: [
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-pumphouse-brick-s-h1-intact', 'pumphouses-pumphouse-block-s-h1-intact'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-pumphouse-block-s-h1-intact', 'pumphouses-substation-concrete-s-h1-intact'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-substation-concrete-s-h1-intact'] },
      {
        sheet: 'buildings-trailers',
        pick: ['trailers-trailer-white-s-h1-intact', 'trailers-trailer-cream-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact'],
      },
      { sheet: 'buildings-trailers', pick: ['trailers-trailer-cream-s-h1-intact', 'trailers-trailer-rusted-s-h1-intact'] },
      { sheet: 'buildings-trailers', pick: ['trailers-trailer-rusted-s-h1-intact', 'trailers-trailer-white-s-h1-intact'] },
      { sheet: 'buildings-shanties', pick: ['shanties-shanty-ply-s-h1-intact', 'shanties-shanty-tarp-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '007_overworld': {
    chunks: [
      { size: 32, count: 2 },
      { size: 24, count: 1 },
    ],
    fits: ['plains', 'forest', 'urban'],
    buildings: [
      { sheet: 'buildings-train-station', pick: ['train-station-station-house-brick-s-h2-intact'] },
      { sheet: 'buildings-train-station', pick: ['train-station-station-house-clapboard-s-h2-intact'] },
      { sheet: 'buildings-train-station', pick: ['train-station-signal-box-s-h2-intact'] },
      { sheet: 'buildings-train-station', pick: ['train-station-platform-shelter-long-s-h2-intact'] },
      { sheet: 'buildings-train-station', pick: ['train-station-platform-shelter-s-h2-intact'] },
      { sheet: 'buildings-silos', pick: ['silos-water-tank-s-h3-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '010_overworld': {
    chunks: [
      { size: 32, count: 1 },
      { size: 24, count: 2 },
    ],
    fits: ['forest', 'stone', 'mountain-pass'],
    buildings: [
      { sheet: 'buildings-broadcast', pick: ['broadcast-transmitter-hall-s-h2-intact'] },
      { sheet: 'buildings-broadcast', pick: ['broadcast-studio-s-h2-intact'] },
      { sheet: 'buildings-broadcast', pick: ['broadcast-generator-shed-s-h1-intact'] },
      { sheet: 'buildings-broadcast', pick: ['broadcast-helix-house-s-h1-intact'] },
      { sheet: 'buildings-radio', pick: ['radio-radio-*-s-h1-intact'] },
      { sheet: 'buildings-radio', pick: ['radio-radio-*-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '020_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 24, count: 1 },
    ],
    fits: ['plains', 'lake', 'urban'],
    nearWater: true,
    buildings: [
      {
        sheet: 'buildings-pumphouses',
        pick: [
          'pumphouses-pumphouse-block-s-h1-abandoned-1',
          'pumphouses-pumphouse-block-s-h1-abandoned-2',
          'pumphouses-pumphouse-brick-s-h1-abandoned-1',
          'pumphouses-pumphouse-brick-s-h1-abandoned-2',
        ],
      },
      {
        sheet: 'buildings-pumphouses',
        pick: [
          'pumphouses-pumphouse-brick-s-h1-abandoned-1',
          'pumphouses-pumphouse-brick-s-h1-abandoned-2',
          'pumphouses-pumphouse-block-s-h1-abandoned-1',
        ],
      },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-pumphouse-block-s-h1-abandoned-2', 'pumphouses-pumphouse-brick-s-h1-abandoned-1'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-substation-concrete-s-h1-abandoned-1', 'pumphouses-substation-concrete-s-h1-abandoned-2'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-substation-concrete-s-h1-abandoned-2', 'pumphouses-substation-concrete-s-h1-abandoned-1'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-substation-concrete-s-h1-abandoned-1'] },
      {
        sheet: 'buildings-guardshacks',
        pick: [
          'guardshacks-guardshack-block-s-h1-abandoned-1',
          'guardshacks-guardshack-steel-s-h1-abandoned-1',
          'guardshacks-guardshack-block-s-h1-abandoned-2',
          'guardshacks-guardshack-steel-s-h1-abandoned-2',
        ],
      },
      { sheet: 'buildings-guardshacks', pick: ['guardshacks-guardshack-steel-s-h1-abandoned-2', 'guardshacks-guardshack-block-s-h1-abandoned-1'] },
      { sheet: 'buildings-guardshacks', pick: ['guardshacks-guardshack-steel-s-h1-abandoned-1', 'guardshacks-guardshack-block-s-h1-abandoned-2'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '021_overworld': {
    chunks: [{ size: 32, count: 2 }],
    fits: ['urban', 'plains', 'meadow'],
    buildings: [
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-small-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-small-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-small-s-h1-intact'] },
      { sheet: 'buildings-concrete', pick: ['concrete-foundation-small-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
};
