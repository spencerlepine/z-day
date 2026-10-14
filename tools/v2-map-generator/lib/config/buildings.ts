// Buildings (content/data/world/buildings/*.yaml): one entry per building model the building tool draws,
// by id. Its variants are not listed there: they are the art's objects named
// <id>-<facing>-h<height>-<condition>, read here from the sheets the entry lists (footprint, door and size
// stay in that art JSON). An area's `buildings` slots pick variants by building id; resolveSlots turns a
// slot's picks into the variants it may roll.
// TODO_PENDING: nothing places these yet. The building placement / clustering algorithm will read
// BUILDING_SLOTS (lib/config/area-content.ts); until then the maps have no buildings.
import fs from 'fs';
import { assetFile } from '../paths.ts';
import { readEntries } from './content.ts';

interface BuildingEntry {
  id: string;
  sheets: string[]; // served paths of the art sheet JSONs holding its variants
  enters: string | null; // world/rooms id its door leads into; null = a facade
}

// One pick of a slot: a building (or several) and which of its variants, each a value or a list.
export interface PickItem {
  building: string | string[];
  facing: string | string[];
  height: number | number[];
  condition: string | string[];
}

export interface BuildingVariant {
  building: string;
  sheet: string; // the art sheet's name (buildings-<family>), as map tilesets list it
  object: string; // the variant's object in that sheet
  facing: string;
  height: number;
  condition: string;
  enters: string | null;
}

// A building slot: one building is placed, its variant rolled from `candidates`.
export interface BuildingSlot {
  candidates: BuildingVariant[];
}

const VARIANT = /^(?<id>.+)-(?<facing>[nesw])-h(?<height>\d+)-(?<condition>[a-z]+(?:-\d+)?)$/;
const sheets = new Map<string, { name: string; objects: Record<string, unknown> }>();
const readSheet = (url: string) => {
  if (!sheets.has(url)) sheets.set(url, JSON.parse(fs.readFileSync(assetFile(url), 'utf-8')));
  return sheets.get(url)!;
};

/** Every variant of every registered building, by building id. */
export const BUILDINGS: Map<string, BuildingVariant[]> = new Map(
  readEntries<BuildingEntry>('world/buildings').map((entry) => {
    const variants = entry.sheets.flatMap((url) => {
      const sheet = readSheet(url);
      return Object.keys(sheet.objects).flatMap((object): BuildingVariant[] => {
        const g = VARIANT.exec(object)?.groups;
        if (!g || g.id !== entry.id) return [];
        return [{ building: entry.id, sheet: sheet.name, object, facing: g.facing, height: Number(g.height), condition: g.condition, enters: entry.enters }];
      });
    });
    if (!variants.length) throw new Error(`world/buildings: ${entry.id} has no variants in ${entry.sheets.join(', ')}`);
    return [entry.id, variants];
  }),
);

const list = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);

/** An area's slots resolved to their candidate variants; throws on an unknown building or a pick that matches nothing. */
export function resolveSlots(area: string, slots: { pick: PickItem[] }[]): BuildingSlot[] {
  return slots.map((slot, i) => {
    const candidates = slot.pick.flatMap((item) =>
      list(item.building).flatMap((id) => {
        const variants = BUILDINGS.get(id);
        if (!variants) throw new Error(`world/areas ${area}: slot ${i} names unknown building ${id}`);
        const match = variants.filter(
          (v) => list(item.facing).includes(v.facing) && list(item.height).includes(v.height) && list(item.condition).includes(v.condition),
        );
        if (!match.length) throw new Error(`world/areas ${area}: slot ${i} matches no ${id} variant (${JSON.stringify(item)})`);
        return match;
      }),
    );
    return { candidates };
  });
}
