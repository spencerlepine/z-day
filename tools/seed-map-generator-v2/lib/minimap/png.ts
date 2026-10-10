// The world image as a PNG, composited exactly as the game's `drawWorldImage` (MapData.ts) does it:
// the terrain, then every area's background, then every area's content. Interiors are not on it.
import { PNG } from 'pngjs';

import type { Manifest, ManifestRoom } from './manifest.ts';

type Rgb = [number, number, number];

const hexRgb = (hex: string, o = 0): Rgb => [0, 2, 4].map((k) => parseInt(hex.slice(o + k, o + k + 2), 16)) as Rgb;

// A room's `pixels` string as `[r, g, b] | null` per pixel.
function decodePixels(room: ManifestRoom) {
  const out: (Rgb | null)[] = [];
  for (let s = 0; s < room.pixels.length; ) {
    if (room.pixels[s] === '.') {
      out.push(null);
      s += 1;
    } else {
      out.push(hexRgb(room.pixels, s));
      s += 6;
    }
  }
  return out;
}

function renderWorldPng(manifest: Manifest, scale: number) {
  const png = new PNG({ width: manifest.imageWidth * scale, height: manifest.imageHeight * scale });
  const put = (x: number, y: number, rgb: Rgb) => {
    for (let sy = 0; sy < scale; sy++) {
      for (let sx = 0; sx < scale; sx++) png.data.set([...rgb, 255], ((y * scale + sy) * png.width + x * scale + sx) * 4);
    }
  };

  const { rect, palette, runs } = manifest.terrain;
  for (let r = 0, i = 0; r < runs.length; r += 2) {
    const rgb = hexRgb(palette[runs[r]]);
    for (let n = 0; n < runs[r + 1]; n++, i++) put(rect.x + (i % rect.w), rect.y + Math.floor(i / rect.w), rgb);
  }

  const decoded = manifest.rooms.map((room) => {
    const isBackground = new Uint8Array(room.rect.w * room.rect.h);
    for (const [x, y, w] of room.background) isBackground.fill(1, y * room.rect.w + x, y * room.rect.w + x + w);
    return { room, pixels: decodePixels(room), isBackground };
  });
  for (const pass of [1, 0]) {
    for (const { room, pixels, isBackground } of decoded) {
      pixels.forEach((rgb, i) => {
        if (rgb && isBackground[i] === pass) put(room.rect.x + (i % room.rect.w), room.rect.y + Math.floor(i / room.rect.w), rgb);
      });
    }
  }
  return PNG.sync.write(png);
}

export { renderWorldPng };
