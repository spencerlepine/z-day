import { WILDERNESS } from './area-content/wilderness.ts';
import { FARM } from './area-content/farm.ts';
import { INDUSTRIAL } from './area-content/industrial.ts';
import { INDUSTRIAL2 } from './area-content/industrial-2.ts';
import { DRY } from './area-content/dry.ts';
import { MILITARY } from './area-content/military.ts';
import { TOWN } from './area-content/town.ts';
import { TOWN2 } from './area-content/town-2.ts';
import { WATER } from './area-content/water.ts';

// What each area needs from the terrain (MAP-V2-AREAS-DESIGN.md). An area claims `chunks` clear
// markers — same-level open squares (lib/areas/openings.ts) — as its building foundations.
//   chunks     squares it needs, biggest first: { size, count } (tiles per side)
//   fits       biomes whose terrain matches its buildings (MAP-V2-MISSING-AREAS.md "Fits" column);
//              empty/omitted = any biome
//   nearWater  prefers foundations beside water (docks, harbors, pump houses)
//   buildings  the buildings to stamp into the foundations (lib/areas/stamp.ts), biggest footprint first
//              wins its spot; empty until the area is built out. Per entry:
//                sheet   the object sheet (static/<sheet>.json, src/assets/sprites/tiles/objects)
//                pick    object names in it (`*` patterns); one variant is rolled per area
//                enter   room id its door leads to (an `entry: enter` variant; else the door is art only)
//   zones      paved ground laid before anything else (lib/areas/zones.ts); buildings keep off it
//                runway  an east-west strip along the `side` edge of a foundation, with its paint
//                apron   a whole foundation, with taxi line and stands
//                taxiway a 3-wide strip (an L) between two zones, `joins: [from, to]`
//   paths      walkways from every building's door to its foundation's south edge (lib/areas/paths.ts), in a ground `material`
//              (dirt-path, gravel-path, dirt-road, paved-road, sidewalk), `width` 1 or 2 tiles (default 2)
export interface AreaChunk {
  size: number;
  count: number;
}

export interface BuildingSpec {
  sheet: string;
  pick: string[];
  enter?: string;
}

export interface ZoneSpec {
  id: string;
  kind: 'runway' | 'apron' | 'taxiway';
  foundation: number; // not used by a taxiway
  side?: 'n' | 's'; // runway only
  joins?: [string, string]; // taxiway only: the zones it links, an L of legs from the first's middle to the second's
}

export interface PathSpec {
  material: string;
  width?: number;
}

export interface AreaContent {
  chunks: AreaChunk[];
  fits?: string[];
  nearWater?: boolean;
  buildings: BuildingSpec[];
  zones?: ZoneSpec[];
  paths?: PathSpec;
}

// How much of the world square the areas should fill — lower = roomier world, more biome between areas.
const FILL = 0.28;

// Per-area content lives in area-content/<group>.ts, merged here.
const CONTENT: Record<string, AreaContent> = {
  ...WILDERNESS,
  ...FARM,
  ...INDUSTRIAL,
  ...INDUSTRIAL2,
  ...DRY,
  ...MILITARY,
  ...TOWN,
  ...TOWN2,
  ...WATER,
};

export { CONTENT, FILL };
