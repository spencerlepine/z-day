// gid → one average colour for its tile, from the sheet art — the minimap draws each tile as one pixel.
// Sheets are found the way TilesetSystem finds them: the ground registry, plus any JSON under
// tiles/objects/ with `objects` + `firstgid` (sprite atlases there have `frames` instead).
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { ASSETS_DIR, GROUND_TILESETS, OBJECTS_DIR } from '../paths.ts';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface ObjectTile {
  gid: number;
  minimapColor?: string;
}

interface Sheet {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  firstgid: number;
  objects: Record<string, { tiles: Record<string, ObjectTile> }> | null;
}

// The object whose tiles are a solid building footprint: written to `blocked`, greyed out by the HUD.
const BLOCKED_TILE_OBJECT = { sheet: 'building-and-door', object: 'building' };

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf-8'));

function loadSheets(): Sheet[] {
  const sheets: Sheet[] = readJson(GROUND_TILESETS).tilesets.map((ts: Omit<Sheet, 'objects'>) => ({ ...ts, objects: null }));
  for (const entry of fs.readdirSync(OBJECTS_DIR, { recursive: true, encoding: 'utf-8' })) {
    if (!entry.endsWith('.json')) continue;
    const sheet = readJson(path.join(OBJECTS_DIR, entry));
    if (!sheet.objects || !sheet.firstgid) continue;
    sheets.push({
      name: sheet.name,
      image: sheet.image,
      tileWidth: sheet.tileWidth,
      tileHeight: sheet.tileHeight,
      columns: sheet.size.x,
      rows: sheet.size.y,
      firstgid: sheet.firstgid,
      objects: sheet.objects,
    });
  }
  return sheets;
}

// Average of one tile's pixels as { r, g, b, a }. RGB is weighted by alpha — a transparent pixel is
// usually stored black, which would give every ragged edge a dark halo — and alpha is the plain mean,
// so the colour blends over the layer below by exactly its coverage.
function averageTile(img: PNG, sheet: Sheet, local: number): Rgba | null {
  const sx = (local % sheet.columns) * sheet.tileWidth;
  const sy = Math.floor(local / sheet.columns) * sheet.tileHeight;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let count = 0;
  for (let y = sy; y < Math.min(sy + sheet.tileHeight, img.height); y++) {
    for (let x = sx; x < Math.min(sx + sheet.tileWidth, img.width); x++) {
      const i = (y * img.width + x) * 4;
      const alpha = img.data[i + 3];
      r += img.data[i] * alpha;
      g += img.data[i + 1] * alpha;
      b += img.data[i + 2] * alpha;
      a += alpha;
      count++;
    }
  }
  if (!a) return null;
  return { r: Math.round(r / a), g: Math.round(g / a), b: Math.round(b / a), a: Math.round(a / count) };
}

// Every sheet, sorted by firstgid, plus the `minimapColor` overrides and the blocked gids they declare.
function loadRegistry() {
  const sheets = loadSheets().sort((x, y) => x.firstgid - y.firstgid);
  // Tiles may declare `minimapColor` (`#rrggbb`) — art whose average is lost against the ground
  // (a tree averages to almost grass) — and are drawn that solid colour instead.
  const overrides = new Map<number, string>();
  const blockedGids = new Set<number>();
  for (const sheet of sheets) {
    for (const [name, object] of Object.entries(sheet.objects ?? {})) {
      for (const tile of Object.values(object.tiles)) {
        if (tile.minimapColor) overrides.set(tile.gid, tile.minimapColor);
        if (sheet.name === BLOCKED_TILE_OBJECT.sheet && name === BLOCKED_TILE_OBJECT.object) blockedGids.add(tile.gid);
      }
    }
  }
  return { sheets, overrides, blockedGids };
}

// The colour lookup the minimap is built with: `colorOf(gid)` (null for empty/unknown) and
// `blockedGids`. Nothing is read until first used — a fully cached minimap never loads a sheet —
// then sheets, images and colours are cached.
function createTileColors() {
  let registry: ReturnType<typeof loadRegistry> | null = null;
  const reg = () => (registry ??= loadRegistry());
  const images = new Map<string, PNG>();
  const colors = new Map<number, Rgba | null>();

  const sheetOf = (gid: number) => reg().sheets.findLast((s: Sheet) => s.firstgid <= gid && gid < s.firstgid + s.columns * s.rows);
  const imageOf = (sheet: Sheet): PNG => {
    if (!images.has(sheet.image)) images.set(sheet.image, PNG.sync.read(fs.readFileSync(path.join(ASSETS_DIR, sheet.image))));
    return images.get(sheet.image)!;
  };

  function colorOf(gid: number): Rgba | null {
    if (!(gid > 0)) return null;
    if (colors.has(gid)) return colors.get(gid)!;
    let color: Rgba | null = null;
    const hex = reg().overrides.get(gid);
    if (hex) {
      const [r, g, b] = [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
      color = { r, g, b, a: 255 };
    } else {
      const sheet = sheetOf(gid);
      if (sheet) color = averageTile(imageOf(sheet), sheet, gid - sheet.firstgid);
    }
    colors.set(gid, color);
    return color;
  }

  return {
    colorOf,
    get blockedGids() {
      return reg().blockedGids;
    },
  };
}

export { createTileColors };
