// The ledge, water and void sheets (.claude/tools/art/world/terrain/ledges/outdoor) as lookups: every cell's key — computed
// exactly as the art tool computes it (outline.py `level_key` / `cell_key` / `cliff_key`, sunken.py
// `water_key`) — to the piece that draws it. Keys files are the generator's, read once; never edited.
import fs from 'fs';
import path from 'path';

import { LEDGE_KEYS, OBJECTS_DIR } from '../paths.ts';

const TOOL_DIR = path.dirname(LEDGE_KEYS);
const WATER_KEYS = path.join(TOOL_DIR, 'water-ledges.keys.json');
const VOID_KEYS = path.join(TOOL_DIR, 'void-ledges.keys.json');
const STATIC_DIR = path.join(OBJECTS_DIR, 'static');

const KEY_R = 2; // the 5x5 key window
const CLIFF_UP = 4; // a cliff key's window runs from 4 rows above to KEY_R below

export type At = (x: number, y: number) => number;

// Window letters: each cell's level from the window's lowest, upper case for ground (>= 0), lower case
// for a hole's floor.
const letter = (v: number, low: number) => String.fromCharCode((v < 0 ? 97 : 65) + v - low);

function levelKey(at: At, x: number, y: number): string {
  const win: number[] = [];
  for (let dy = -KEY_R; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) win.push(at(x + dx, y + dy));
  const low = Math.min(...win);
  return win.map((v) => letter(v, low)).join('');
}

// A window of two adjacent raised levels draws as a single-level plateau: its 25-bit mask key.
function intKey(levelKeyStr: string): number | null {
  if (!/^[AB]+$/.test(levelKeyStr)) return null;
  let k = 0;
  for (let i = 0; i < 25; i++) if (levelKeyStr[i] === 'B') k += 2 ** i;
  return k;
}

function nearCliff(cliff: At, x: number, y: number): boolean {
  for (let dy = -CLIFF_UP; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) if (cliff(x + dx, y + dy)) return true;
  return false;
}

// Level letters of the cliff window, ':', then per cell '.' or 'b' (every cliff has the bump).
function cliffKey(at: At, cliff: At, x: number, y: number): string {
  const win: number[] = [];
  let marks = '';
  for (let dy = -CLIFF_UP; dy <= KEY_R; dy++) {
    for (let dx = -KEY_R; dx <= KEY_R; dx++) {
      win.push(at(x + dx, y + dy));
      marks += cliff(x + dx, y + dy) ? 'b' : '.';
    }
  }
  const low = Math.min(...win);
  return `${win.map((v) => letter(v, low)).join('')}:${marks}`;
}

// A pond's kind (`b` half-height bank, `B2` / `B3` a cliff that many rows), ':', then '~' / '.' per cell
// of its window: 5x5 for a bank, the cliff window for a cliff.
function waterKey(kind: string, water: (x: number, y: number) => unknown, x: number, y: number): string {
  const up = kind === 'b' ? KEY_R : CLIFF_UP;
  let k = `${kind}:`;
  for (let dy = -up; dy <= KEY_R; dy++) for (let dx = -KEY_R; dx <= KEY_R; dx++) k += water(x + dx, y + dy) ? '~' : '.';
  return k;
}

// A lookup's answer: a piece, nothing to draw, or a key the sheet lacks.
export type Hit = { piece: number } | 'empty' | 'miss';

interface LedgeKeys {
  materials: Record<string, { sheet: string; edgeGid: number; cliffGid: number }>;
  stairs: Record<string, number>;
  pieces: { name: string; index: number; keys: number[]; levelKeys: string[] }[];
  cliffPieces: { name: string; index: number; cliffKeys: string[] }[];
  emptyKeys: number[];
  emptyLevelKeys: string[];
  emptyCliffKeys: string[];
}
interface PondKeys {
  emptyKeys: string[];
  sheet: string;
  sheets?: Record<string, string[]>;
  shores: Record<string, { gid: number; keys: string[] }[]>;
}

function loadLedges() {
  const K = JSON.parse(fs.readFileSync(LEDGE_KEYS, 'utf-8')) as LedgeKeys;
  const byInt = new Map<number, number>();
  const byLevel = new Map<string, number>();
  const byCliff = new Map<string, number>();
  const names = new Map<number, string>(); // edge piece index → name
  for (const p of K.pieces) {
    names.set(p.index, p.name);
    for (const k of p.keys) byInt.set(k, p.index);
    for (const k of p.levelKeys) byLevel.set(k, p.index);
  }
  for (const p of K.cliffPieces) for (const k of p.cliffKeys) byCliff.set(k, p.index);
  const emptyInt = new Set(K.emptyKeys);
  const emptyLevel = new Set(K.emptyLevelKeys);
  const emptyCliff = new Set(K.emptyCliffKeys);
  const hit = <T>(map: Map<T, number>, empty: Set<T>, k: T): Hit => (map.has(k) ? { piece: map.get(k)! } : empty.has(k) ? 'empty' : 'miss');
  return {
    materials: K.materials,
    stairs: K.stairs,
    names,
    // The edge (level) piece of a cell, by level key, else by int key for two adjacent raised levels.
    level(k: string): Hit {
      const h = hit(byLevel, emptyLevel, k);
      if (h !== 'miss') return h;
      const ik = intKey(k);
      return ik === null ? 'miss' : hit(byInt, emptyInt, ik);
    },
    cliff: (k: string): Hit => hit(byCliff, emptyCliff, k),
  };
}

function loadPonds(file: string) {
  const K = JSON.parse(fs.readFileSync(file, 'utf-8')) as PondKeys;
  const ref = Object.values(K.shores)[0]!;
  const byKey = new Map<string, number>(); // key → piece position, the same in every shore
  ref.forEach((t, i) => t.keys.forEach((k) => byKey.set(k, i)));
  const empty = new Set(K.emptyKeys);
  const sheetOf = (shore: string) => Object.entries(K.sheets ?? {}).find(([, list]) => list.includes(shore))?.[0] ?? K.sheet;
  return {
    shores: Object.keys(K.shores),
    sheetOf,
    lookup(k: string): Hit {
      return byKey.has(k) ? { piece: byKey.get(k)! } : empty.has(k) ? 'empty' : 'miss';
    },
    gid: (shore: string, piece: number) => K.shores[shore]![piece]!.gid,
  };
}

let cached: ReturnType<typeof load> | null = null;
function load() {
  return { ledges: loadLedges(), water: loadPonds(WATER_KEYS), void: loadPonds(VOID_KEYS) };
}
// The sheets, loaded on first use (they are only read when the depth step runs, not on a cache hit).
function art() {
  return (cached ??= load());
}

// Every file the depth step's output depends on: the keys files and the sheets' JSON (their gids).
function artFiles(): string[] {
  const sheets = fs.readdirSync(STATIC_DIR).filter((f) => /^(ledges|water-ledges|void-ledges)[\w-]*\.json$/.test(f));
  return [LEDGE_KEYS, WATER_KEYS, VOID_KEYS, ...sheets.sort().map((f) => path.join(STATIC_DIR, f))];
}

// An object sheet's tileset entry, for the preview (the game globs them itself).
function sheetInfo(name: string) {
  const s = JSON.parse(fs.readFileSync(path.join(STATIC_DIR, `${name}.json`), 'utf-8'));
  return { name: s.name as string, image: s.image as string, firstgid: s.firstgid as number, columns: s.size.x as number, rows: s.size.y as number };
}

export { art, artFiles, sheetInfo, levelKey, cliffKey, nearCliff, waterKey, KEY_R, CLIFF_UP };
