// The game's content (content/data/*.yaml, content/locales/*.yaml): the single source of what the world
// holds. The generator reads it here and never keeps its own copy; lib/config/ shapes it into the engine's
// types (biomes/index.ts, areas.ts, area-content.ts) and adds only engine tunables.
import fs from 'fs';
import path from 'path';
import { parse } from 'yaml';
import { CONTENT_DATA, LOCALES } from '../paths.ts';

/** One YAML file under content/data (`maps/overworld.yaml`), parsed. */
export function readContent<T>(file: string): T {
  return parse(fs.readFileSync(path.join(CONTENT_DATA, file), 'utf-8')) as T;
}

/** Every entry of every YAML list in a content/data folder (`biomes`), its _common.yaml schema left out. */
export function readEntries<T>(folder: string): T[] {
  const dir = path.join(CONTENT_DATA, folder);
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.yaml') && f !== '_common.yaml')
    .sort()
    .flatMap((f) => (readContent<T[] | null>(path.join(folder, f)) ?? []));
}

/** The English text for a locale key (`area.log-cabin.name`); throws on a missing key. */
const TEXT = parse(fs.readFileSync(LOCALES, 'utf-8')) as Record<string, string>;
export function text(key: string): string {
  const value = TEXT[key];
  if (value === undefined) throw new Error(`no text for ${key} in ${path.relative(CONTENT_DATA, LOCALES)}`);
  return value;
}
