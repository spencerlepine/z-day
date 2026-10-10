// Shared shapes of the generator's data.
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export type Plane = string; // 'overworld' or `indoor:<depth>`

// Config entries, as listed in lib/config/areas.ts and indoors.ts.
export interface AreaConfig {
  id: string;
  name: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
}

export interface RoomConfig {
  id: string;
  name: string;
  width: number;
  height: number;
  door?: string;
  link?: string;
  exits?: string[];
}

// A laid-out area or room: config plus its position and plane.
export interface Node extends Rect {
  id: string;
  name: string;
  plane: Plane;
  depth?: number;
}

export interface Link {
  from: string;
  to: string;
}

export interface Graph {
  nodes: Map<string, Node>;
  links: Link[];
}

export interface Layer {
  name: string;
  data: number[];
}

export interface BiomeStats {
  biomes: Record<string, number>;
  river: number;
  dropped: number;
}

// Biome depth (lib/depth/): the world's topology over the grid, a level and a floor kind per tile.
export interface DepthStair {
  x: number; // the run's first upper tile, grid-local
  y: number;
  dir: 's' | 'e' | 'w'; // down from upper to lower
  width: number;
  rows: number; // levels it descends (> 1 only down a south cliff)
  from: number;
  to: number;
  style: 'dirt' | 'stone' | 'log';
}

export interface DepthRegion {
  id: number;
  level: number;
  floor: number; // 0 land, 1 water, 2 void
  x: number; // pole: the tile farthest inside
  y: number;
  area: number;
  peak: boolean; // raised, no higher level beside it
  bottom: boolean; // sunk, no deeper level beside it: a valley floor
}

export interface Depth extends Rect {
  level: number[];
  floor: number[];
  regions: DepthRegion[];
  stairs: DepthStair[];
  unreached: number[]; // walkable region ids no stair reaches
  stats: Record<string, unknown>;
}

// The world grid: terrain + biome layers over `bounds`, and the tilesets its tiles use.
export interface Grid extends Rect {
  tilesets: string[];
  layers: Layer[];
  biomeStats?: BiomeStats;
}

// A map in the game's JSON contract.
export interface GameMap {
  id: string;
  globalPosistion: Point;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  difficulty: string;
  indoor: boolean;
  spawnX: number;
  spawnY: number;
  tilesets: string[];
  layers: Layer[];
  interactables: unknown[];
}
