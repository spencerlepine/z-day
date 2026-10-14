// Map → minimap pixels. Every layer is composited into one flat image (one pixel per `tilesPerPixel`²
// tiles), then encoded the ways the game's MinimapManifest reads it.

import type { Layer } from '../types.ts';
import type { Rgba } from './colors.ts';

// Anything with a size and layers: a map, or the world grid.
interface Tiled {
  width: number;
  height: number;
  layers: Layer[];
}
type Rgb = [number, number, number];
type Run = [number, number, number];

// All layers of a map ({ width, height, layers }) composited bottom to top, src-over, one RGBA pixel
// per tile. Partly transparent tiles (ground-overlay edges) blend with what is beneath them.
function compositeTiles(map: Tiled, colorOf: (gid: number) => Rgba | null): Uint8Array {
  const buf = new Uint8Array(map.width * map.height * 4);
  for (const layer of map.layers) {
    for (let i = 0; i < layer.data.length; i++) {
      const c = colorOf(layer.data[i]);
      if (!c || !c.a) continue;
      const p = i * 4;
      const srcA = c.a / 255;
      const dstA = buf[p + 3] / 255;
      const outA = srcA + dstA * (1 - srcA);
      buf[p] = Math.round((c.r * srcA + buf[p] * dstA * (1 - srcA)) / outA);
      buf[p + 1] = Math.round((c.g * srcA + buf[p + 1] * dstA * (1 - srcA)) / outA);
      buf[p + 2] = Math.round((c.b * srcA + buf[p + 2] * dstA * (1 - srcA)) / outA);
      buf[p + 3] = Math.round(outA * 255);
    }
  }
  return buf;
}

// Calls `fn(ox, oy, tiles)` for every output pixel, with the tile indices it covers.
function eachPixel(map: Tiled, tpp: number, fn: (ox: number, oy: number, tiles: number[]) => unknown) {
  const w = Math.ceil(map.width / tpp);
  const h = Math.ceil(map.height / tpp);
  for (let oy = 0; oy < h; oy++) {
    for (let ox = 0; ox < w; ox++) {
      const tiles: number[] = [];
      for (let ty = oy * tpp; ty < Math.min((oy + 1) * tpp, map.height); ty++) {
        for (let tx = ox * tpp; tx < Math.min((ox + 1) * tpp, map.width); tx++) tiles.push(ty * map.width + tx);
      }
      fn(ox, oy, tiles);
    }
  }
  return { w, h };
}

// The composite averaged down to `tpp`-tile pixels, as `[r, g, b] | null` (transparent) per pixel.
function downsample(map: Tiled, tileRgba: Uint8Array, tpp: number) {
  const pixels: (Rgb | null)[] = [];
  const size = eachPixel(map, tpp, (ox, oy, tiles) => {
    const opaque = tiles.filter((t) => tileRgba[t * 4 + 3] > 0);
    if (!opaque.length) return pixels.push(null);
    const avg = (k: number) => Math.round(opaque.reduce((s, t) => s + tileRgba[t * 4 + k], 0) / opaque.length);
    pixels.push([avg(0), avg(1), avg(2)] as Rgb);
  });
  return { ...size, pixels };
}

const toHex = ([r, g, b]: Rgb) => [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

// `pixels` string: six hex chars `RRGGBB` per pixel, `.` for a transparent one.
function encodeHexPixels(pixels: (Rgb | null)[]): string {
  return pixels.map((p) => (p ? toHex(p) : '.')).join('');
}

// Horizontal runs `[x, y, w]` of output pixels whose every covered tile passes `test(tileIndex)`.
function encodeRuns(map: Tiled, tpp: number, test: (tileIndex: number) => boolean): Run[] {
  const runs: Run[] = [];
  let open: Run | null = null;
  eachPixel(map, tpp, (ox, oy, tiles) => {
    if (open && (open[1] !== oy || open[0] + open[2] !== ox)) open = null;
    if (!tiles.every(test)) return (open = null);
    if (open) open[2]++;
    else runs.push((open = [ox, oy, 1]));
  });
  return runs;
}

// Building footprint: pixels whose tiles are all `blocked` gids on `structures`.
function blockedRuns(map: Tiled, tpp: number, blockedGids: Set<number>): Run[] {
  const structures = map.layers.find((l) => l.name === 'structures');
  return structures ? encodeRuns(map, tpp, (t) => blockedGids.has(structures.data[t])) : [];
}

// Background: pixels that are bare `ground-base` and nothing else. The game paints every area's
// background before any area's content, so a margin can never cover a neighbour's terrain.
function backgroundRuns(map: Tiled, tpp: number): Run[] {
  const base = map.layers.find((l) => l.name === 'ground-base');
  if (!base) return [];
  const upper = map.layers.filter((l) => l !== base);
  return encodeRuns(map, tpp, (t) => base.data[t] > 0 && upper.every((l) => !(l.data[t] > 0)));
}

// Opaque pixels as a palette plus flat `[paletteIndex, length]` run pairs, row-major. Terrain is a
// few flat colours in long runs, far smaller than hex per pixel at the whole world's size.
function encodePaletteRuns(pixels: (Rgb | null)[]) {
  const palette: string[] = [];
  const index = new Map<string, number>();
  const runs: number[] = [];
  for (const p of pixels) {
    const hex = toHex(p ?? [0, 0, 0]);
    if (!index.has(hex)) index.set(hex, palette.push(hex) - 1);
    const i = index.get(hex)!;
    if (runs.length && runs[runs.length - 2] === i) runs[runs.length - 1]++;
    else runs.push(i, 1);
  }
  return { palette, runs };
}

export { compositeTiles, downsample, encodeHexPixels, blockedRuns, backgroundRuns, encodePaletteRuns };
