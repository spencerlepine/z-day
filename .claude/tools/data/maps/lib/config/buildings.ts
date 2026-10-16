// Buildings (content/data/world/buildings/*.yaml): one entry per building model the building tool draws,
// by id. Its variants are not listed there: they are the art's objects named
// <id>-<facing>-h<height>-<condition>, read here from the sheets the entry lists (footprint, door and size
// stay in that art JSON). An area's `buildings` slots pick variants by building id; resolveSlots turns a
// slot's picks into the variants it may roll. Placed by lib/areas/place-buildings.ts.
import fs from 'fs';
import { assetFile } from '../paths.ts';
import { readEntries } from './content.ts';

interface BuildingEntry {
  id: string;
  sheets: string[]; // served paths of the art sheet JSONs holding its variants
  // The world/rooms ids its door may lead into (a model stands in several areas: each area's copy takes the
  // id of a map of its own area, lib/area.ts); [] = a facade.
  enters: string[];
}

// One pick of a slot: a building (or several) and which of its variants, each a value or a list.
export interface PickItem {
  building: string | string[];
  facing: string | string[];
  height: number | number[];
  condition: string | string[];
}

// A slot as the area YAML writes it. Only `pick` is required:
//   weight    draws per pass when the area's layout fills by `repeat` (default 1)
//   max       copies of this slot per area (default: 1 with `fill: once`, unbounded with `repeat`)
//   role      `anchor`: placed first, at a cluster's core (the gas canopy, the mine head)
//   landmark  the area's one landmark: placed first at the main core, kept in view from the way in
export interface SlotEntry {
  pick: PickItem[];
  weight?: number;
  max?: number;
  role?: 'anchor';
  landmark?: boolean;
}

export interface BuildingVariant {
  building: string;
  sheet: string; // the art sheet's name (buildings-<family>), as map tilesets list it
  object: string; // the variant's object in that sheet
  facing: string;
  height: number;
  condition: string;
  enters: string[]; // the room map ids its door may lead into (BuildingEntry.enters); empty = a facade
}

// A building slot: one building is placed per copy, its variant rolled from `candidates`.
export interface BuildingSlot {
  candidates: BuildingVariant[];
  conditions: string[]; // the conditions its picks list (a decay pool is filtered to them when more than one)
  weight: number;
  max: number | null;
  anchor: boolean;
  landmark: boolean;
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
export function resolveSlots(area: string, slots: SlotEntry[]): BuildingSlot[] {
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
    const conditions = [...new Set(slot.pick.flatMap((item) => list(item.condition)))];
    return { candidates, conditions, weight: slot.weight ?? 1, max: slot.max ?? null, anchor: slot.role === 'anchor', landmark: !!slot.landmark };
  });
}
