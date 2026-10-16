// Shared shapes of the generator's data.
import type { LinkId } from './rooms/link-table.ts';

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

export type Plane = string; // 'overworld' or `indoor:<storey>` (0 ground, +1 up, -1 down)

// Config entries, as listed in lib/config/areas.ts. Indoor rooms are lib/rooms/load.ts RoomMap.
export interface AreaConfig {
  id: string;
  name: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
}

// A laid-out area or room: config plus its position and plane.
export interface Node extends Rect {
  id: string;
  name: string;
  plane: Plane;
  storey?: number; // rooms: 0 at ground level, +1 a floor up (an attic), -1 a floor down (a cellar)
  foundations?: Rect[]; // overworld areas: claimed clear markers, world tiles (lib/areas/place.ts)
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

// Roads (lib/roads/): every route over the grid, by tier (lib/config/roads.ts), and the biome cells
// they link. Routes are grid tile indices; `span` is the drawn stretch (tier 0 draws nothing).
export interface RoadRoute {
  tier: number;
  kind: 'natural' | 'area' | 'branch' | 'paved';
  from: string; // cell keys, area ids for an 'area' route
  to: string;
  path: number[];
  span: [number, number];
  material?: string; // its tier's material picked for it
}

export interface Roads extends Rect {
  cells: { key: string; biome: string; x: number; y: number }[];
  links: string[][];
  routes: RoadRoute[];
  reserved: number[]; // per grid tile, 1 = keep clear (lib/roads/reserve.ts)
  stats: Record<string, unknown>;
}

// The world grid: terrain + biome layers over `bounds`, and the tilesets its tiles use.
export interface Grid extends Rect {
  tilesets: string[];
  layers: Layer[];
  biomeStats?: BiomeStats;
}

// A door interactable (the game's MapInteractable, src/entities/world/InteractableRegistry.ts). A player
// coming in through it lands one step out from its `facing` (its front: the side it is used from; the
// game's arrivalTile), so no arrival tile is pinned here. Without `facing` the type's own (content/data/world/props
// `facing`) applies, and a link with none there (a hatch, floor stairs) lands them on the nearest open tile
// beside it. A cellar hatch (opened, then stepped onto), the ladder up out of the cellar and the stairs
// up / down (walked into) are doors with the game's own art (hatches.yaml, ladders.yaml, stairs.yaml), so
// they carry no `sprites`.
export interface Door {
  id: string;
  type: LinkId; // any link id in content/data/world/props/{doors,hatches,ladders,stairs}.yaml (lib/rooms/links.ts)
  x: number;
  y: number;
  destination: string;
  facing?: DoorFacing;
  // Where a player coming in through this link lands, and the way they face (the game's Direction): pinned by
  // the indoor rooms (lib/rooms/links.ts), as the game's own facing rule lands one step out of the trigger.
  arrival?: { x: number; y: number };
  arrivalFacing?: ArrivalFacing;
  sprites?: { intact: string; damaged: string; highlight: string };
}

// The game's Direction values a player can land facing (src/entities/Direction.ts).
export type ArrivalFacing = 'down' | 'up' | 'left' | 'right';

// A door's front (the game's Facing): the wall it is set in faces this way.
export type DoorFacing = 'north' | 'south' | 'east' | 'west';
export const DOOR_FACING = { n: 'north', s: 'south', e: 'east', w: 'west' } as const satisfies Record<string, DoorFacing>;

// An invisible overworld transition (the game's `area_exit`, src/entities/world/InteractableRegistry.ts): walking
// into its rectangle carries the player to `destination`, arriving by that map's exit back to this one.
// A destination may be served by several rects (bands, split bands, Ls); exactly one holds the `arrival`
// players from there land on. `size` is the generator's class (lib/config/transitions.ts), for the preview
// and verify-maps.
export interface AreaExit {
  id: string;
  type: 'area_exit';
  x: number;
  y: number;
  width: number;
  height: number;
  destination: string;
  arrival?: Point;
  arrivalFacing?: 'up' | 'down' | 'left' | 'right';
  size: 'small' | 'medium' | 'large';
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
  ambientMusic: string;
  indoor: boolean;
  storey?: number; // indoor maps: 0 ground level, +1 up, -1 down (lib/rooms/load.ts)
  floorCells?: number; // indoor maps: walkable floor cells of the plan (lib/rooms/plan.ts), for the enemy cap
  spawnX: number;
  spawnY: number;
  tilesets: string[];
  layers: Layer[];
  interactables: (Door | AreaExit | Record<string, unknown>)[];
  foundations?: Rect[]; // map-local open squares reserved for buildings (MAP-V2-AREAS-DESIGN.md); overworld only
  zones?: { legend: string[]; rle: number[] }; // per-tile zone tags (lib/areas/zones-tag.ts; a room map's plan zones, lib/indoor.ts); not rendered
  stats?: Record<string, unknown>; // what the area stamper placed (lib/areas/stamp.ts); overworld only, for the log
}
