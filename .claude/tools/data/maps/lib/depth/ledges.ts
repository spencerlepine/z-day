// The ledge sheets' keys (.claude/tools/art/world/terrain/ledges/outdoor `ledges.keys.json`, its README has the key formats): a cell's piece is
// found by the key of the window round it. Every material has the same pieces in the same slots, so a gid is the material's
// `edgeGid` (edge pieces, stairs) or `cliffGid` (cliff pieces) plus the piece's `index`.
import fs from 'fs';
import { LEDGE_KEYS } from '../paths.ts';

export interface LedgeKeys {
  keyWindow: number; // a cell key's window: keyWindow x keyWindow, centred on the cell
  cliffWindow: { width: number; up: number; down: number }; // a cliff key's: `up` rows above the cell to `down` below
  materials: Record<string, { sheet: string; edgeGid: number; cliffGid: number }>;
  stairs: Record<string, number>;
  pieces: { name: string; index: number; keys: number[]; levelKeys: string[] }[];
  cliffPieces: { name: string; index: number; cliffKeys: string[] }[];
  emptyKeys: number[];
  emptyLevelKeys: string[];
  emptyCliffKeys: string[];
}

// One material's pieces. A lookup is the cell's gid, 0 if the cell draws nothing, undefined if no piece has the key
// (a shape the sheets cannot draw: drop or shrink the placement).
export interface LedgeLookup {
  sheet: string;
  byKey(key: number): number | undefined;
  byLevelKey(key: string): number | undefined;
  byCliffKey(key: string): number | undefined;
  stair(name: string): number;
}

const EMPTY = -1;

function indexOf<K>(pieces: { index: number; keys: K[] }[], empty: K[]): Map<K, number> {
  const out = new Map<K, number>(empty.map((k) => [k, EMPTY]));
  for (const p of pieces) for (const k of p.keys) out.set(k, p.index);
  return out;
}

let tables: { keys: LedgeKeys; cell: Map<number, number>; level: Map<string, number>; cliff: Map<string, number> } | undefined;

export function ledgeKeys(): LedgeKeys {
  return load().keys;
}

function load(): NonNullable<typeof tables> {
  if (!tables) {
    const keys = JSON.parse(fs.readFileSync(LEDGE_KEYS, 'utf-8')) as LedgeKeys;
    tables = {
      keys,
      cell: indexOf(keys.pieces.map((p) => ({ index: p.index, keys: p.keys })), keys.emptyKeys),
      level: indexOf(keys.pieces.map((p) => ({ index: p.index, keys: p.levelKeys })), keys.emptyLevelKeys),
      cliff: indexOf(keys.cliffPieces.map((p) => ({ index: p.index, keys: p.cliffKeys })), keys.emptyCliffKeys),
    };
  }
  return tables;
}

export function ledgeLookup(material: string): LedgeLookup {
  const { keys, cell, level, cliff } = load();
  const gids = keys.materials[material];
  if (!gids) throw new Error(`ledges.keys.json has no material "${material}"`);
  const gid = (index: number | undefined, base: number) => (index === undefined ? undefined : index === EMPTY ? 0 : base + index);
  return {
    sheet: gids.sheet,
    byKey: (k) => gid(cell.get(k), gids.edgeGid),
    byLevelKey: (k) => gid(level.get(k), gids.edgeGid),
    byCliffKey: (k) => gid(cliff.get(k), gids.cliffGid),
    stair: (name) => {
      const index = keys.stairs[name];
      if (index === undefined) throw new Error(`ledges.keys.json has no stair "${name}"`);
      return gids.edgeGid + index;
    },
  };
}
