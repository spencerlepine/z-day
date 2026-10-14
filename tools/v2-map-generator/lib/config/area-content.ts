import { WILDERNESS } from './area-content/wilderness.ts';
import { FARM } from './area-content/farm.ts';
import { INDUSTRIAL } from './area-content/industrial.ts';
import { INDUSTRIAL2 } from './area-content/industrial-2.ts';
import { DRY } from './area-content/dry.ts';
import { MILITARY } from './area-content/military.ts';
import { TOWN } from './area-content/town.ts';
import { TOWN2 } from './area-content/town-2.ts';
import { WATER } from './area-content/water.ts';
import { type BuildingSlot, type PickItem, resolveSlots } from './buildings.ts';
import { readContent, readEntries } from './content.ts';

// What each area needs from the terrain (MAP-V2-AREAS-DESIGN.md), per overworld map. `fits`, `nearWater`,
// `zones` and `paths` are the area's entry in content/data/world/areas/*.yaml; `chunks` are not in that
// YAML yet and live in area-content/<group>.ts by map id. `buildings` is empty: no building is placed until
// the placement / clustering algorithm reads BUILDING_SLOTS (below). An area claims `chunks` clear
// markers — same-level open squares (lib/areas/openings.ts) — as its building foundations.
//   chunks     squares it needs, biggest first: { size, count } (tiles per side)
//   fits       biomes whose terrain matches its buildings (MAP-V2-MISSING-AREAS.md "Fits" column);
//              empty/omitted = any biome
//   nearWater  prefers foundations beside water (docks, harbors, pump houses)
//   buildings  the buildings to stamp into the foundations (lib/areas/stamp.ts), biggest footprint first
//              wins its spot; empty until the area is built out. Per entry:
//                sheet   the object sheet (<sheet>.json, anywhere under content/art/world)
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

// The part of an area the YAML does not hold yet: the foundations it claims, from area-content/<group>.ts by
// map id.
export type AreaBuild = Pick<AreaContent, 'chunks'>;
const BUILD: Record<string, AreaBuild> = {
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

// One area as content/data/world/areas/*.yaml writes it: the fields the generator builds from (the rest,
// like sheets, props, decals and effects, are not placed by the generator yet).
export interface AreaEntry {
  id: string;
  nameKey: string;
  fits: string[];
  nearWater: boolean;
  zones: (Omit<ZoneSpec, 'foundation'> & { foundation?: number })[];
  paths: PathSpec | null;
  buildings: { pick: PickItem[] }[];
}
export const AREA_ENTRIES = new Map(readEntries<AreaEntry>('world/areas').map((a) => [a.id, a]));

const OVERWORLD_MAPS = readContent<{ maps: { id: string; area: string }[] }>('maps/overworld.yaml').maps;

// Per overworld map (content/data/maps/overworld.yaml): its area's entry plus its build part.
const CONTENT: Record<string, AreaContent> = Object.fromEntries(
  OVERWORLD_MAPS.map((map) => {
    const area = AREA_ENTRIES.get(map.area);
    if (!area) throw new Error(`maps/overworld.yaml: ${map.id} has unknown area ${map.area}`);
    const build = BUILD[map.id];
    if (!build) throw new Error(`lib/config/area-content: no chunks for ${map.id}`);
    const content: AreaContent = {
      ...build,
      // TODO_PENDING: the building placement / clustering algorithm places BUILDING_SLOTS[map.id]; until
      // then no building is stamped (lib/areas/stamp.ts gets none).
      buildings: [],
      ...(area.fits.length ? { fits: area.fits } : {}),
      ...(area.nearWater ? { nearWater: true } : {}),
      // A taxiway joins two zones and has no foundation of its own; the engine type still wants one.
      ...(area.zones.length ? { zones: area.zones.map((z) => ({ foundation: 0, ...z })) } : {}),
      ...(area.paths ? { paths: area.paths } : {}),
    };
    return [map.id, content];
  }),
);

// Per overworld map, its area's building slots (content/data/world/areas `buildings`) resolved to the art
// variants each may roll. Resolving them here checks every slot against the registry whenever the
// generator runs. TODO_PENDING: not placed yet (CONTENT's `buildings` is empty), see lib/config/buildings.ts.
const BUILDING_SLOTS: Record<string, BuildingSlot[]> = Object.fromEntries(
  OVERWORLD_MAPS.map((map) => [map.id, resolveSlots(map.area, AREA_ENTRIES.get(map.area)?.buildings ?? [])]),
);

export { BUILDING_SLOTS, CONTENT, FILL };
