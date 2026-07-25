export type Difficulty = 'safe' | 'moderate' | 'dangerous';

export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  safe: '#44cc44',
  moderate: '#ccaa22',
  dangerous: '#cc3333',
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
];

export const MAP_PATHS: MapPath[] = [
  { from: 'overworld_0_0', to: 'overworld_1_0' },
  { from: 'overworld_0_0', to: 'overworld_0_1' },
];
