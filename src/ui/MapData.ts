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

/**
 * A location pin on the world map. `px`/`py` are percentages of the map container,
 * not tile or pixel coordinates, so the layout scales with the viewport.
 */
export interface MapLocation {
  mapId: string;
  name: string;
  px: number;
  py: number;
}

/** A drawn connection between two locations. Purely cosmetic — travel uses doors. */
export interface MapPath {
  from: string;
  to: string;
}

// TODO: manually written by human
export const MAP_LOCATIONS: MapLocation[] = [
  { mapId: 'test_map_0_0', name: 'Dev Test Arena 1', px: 50, py: 35 },
  { mapId: 'test_map_0_1', name: 'Dev Test Arena 2', px: 50, py: 65 },
];

export const MAP_PATHS: MapPath[] = [
  { from: 'test_map_0_0', to: 'test_map_0_1' },
];
