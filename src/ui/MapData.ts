/**
 * MapData — static world graph data for the map menu UI.
 *
 * Defines pin positions (as % of the map container) and connections between locations.
 * DIFFICULTY_COLORS maps each difficulty tier to a display color.
 */
import { Difficulty } from '../entities/EnemyTypes';

export { Difficulty };

export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: '#44cc44',
  [Difficulty.MODERATE]: '#ccaa22',
  [Difficulty.DANGEROUS]: '#cc6622',
  [Difficulty.HOSTILE]: '#cc3333',
  [Difficulty.NIGHTMARE]: '#aa11aa',
  [Difficulty.HELL]: '#ff0000',
};

export interface MapLocation {
  mapId: string;
  name: string;
  px: number;
  py: number;
}

export interface MapPath {
  from: string;
  to: string;
}

export const MAP_LOCATIONS: MapLocation[] = [
  { mapId: 'overworld_0_0', name: 'Town Square', px: 35, py: 40 },
  { mapId: 'overworld_1_0', name: 'East District', px: 70, py: 38 },
  { mapId: 'overworld_0_1', name: 'South Harbor', px: 32, py: 72 },
  { mapId: 'test_map', name: 'Dev Test Arena', px: 50, py: 15 },
];

export const MAP_PATHS: MapPath[] = [
  { from: 'overworld_0_0', to: 'overworld_1_0' },
  { from: 'overworld_0_0', to: 'overworld_0_1' },
  { from: 'overworld_0_0', to: 'test_map' },
];
