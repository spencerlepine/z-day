import type { AreaContent } from '../area-content.ts';

export const WATER: Record<string, AreaContent> = {
  '040_overworld': {
    chunks: [
      { size: 48, count: 1 },
      { size: 32, count: 1 },
    ],
    fits: ['ocean', 'lake'],
    nearWater: true,
    buildings: [
      { sheet: 'buildings-port-garages', pick: ['port-truck-shed-s-h3-intact'] },
      { sheet: 'buildings-port-warehouses', pick: ['port-transit-shed-s-h2-intact'] },
      { sheet: 'buildings-port-warehouses', pick: ['port-bonded-brick-s-h3-intact'] },
      { sheet: 'buildings-port-warehouses', pick: ['port-sawtooth-cfs-s-h2-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-straddle-shed-s-h2-intact'] },
      { sheet: 'buildings-port-warehouses', pick: ['port-cold-storage-s-h2-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-harbor-master-s-h2-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-customs-shed-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
  '041_overworld': {
    chunks: [{ size: 48, count: 1 }],
    fits: ['ocean', 'lake', 'urban'],
    nearWater: true,
    buildings: [
      { sheet: 'buildings-port-garages', pick: ['port-straddle-shed-s-h2-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-customs-shed-s-h1-intact'] },
      { sheet: 'buildings-port-garages', pick: ['port-straddle-shed-s-h2-intact'] },
    ],
    paths: { material: 'paved-road', width: 2 },
  },
  '042_overworld': {
    chunks: [{ size: 12, count: 1 }],
    fits: ['ocean', 'lake'],
    nearWater: true,
    buildings: [],
  },
  '043_overworld': {
    chunks: [{ size: 24, count: 1 }],
    fits: ['lake', 'ocean'],
    nearWater: true,
    buildings: [],
    paths: { material: 'paved-road', width: 2 },
  },
  '044_overworld': {
    chunks: [{ size: 16, count: 3 }],
    fits: ['lake'],
    nearWater: true,
    buildings: [
      { sheet: 'buildings-boathouses', pick: ['boathouses-boathouse-tin-s-h1-intact'] },
      { sheet: 'buildings-boathouses', pick: ['boathouses-boathouse-shake-s-h1-intact'] },
      { sheet: 'buildings-boathouses', pick: ['boathouses-boathouse-leanto-s-h1-intact'] },
    ],
    paths: { material: 'dirt-path', width: 2 },
  },
  '045_overworld': {
    chunks: [{ size: 32, count: 1 }],
    fits: ['lake'],
    nearWater: true,
    buildings: [
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-pumphouse-block-s-h1-intact'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-pumphouse-brick-s-h1-intact'] },
      { sheet: 'buildings-pumphouses', pick: ['pumphouses-substation-concrete-s-h1-intact'] },
    ],
    paths: { material: 'gravel-path', width: 2 },
  },
};
