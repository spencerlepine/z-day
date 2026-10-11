// Paved ground laid before anything is stamped (lib/config/area-content.ts `zones`): a runway along one
// edge of a foundation, an apron over a whole one. `layoutZones` claims the tiles (buildings keep off,
// props stand on them only when asked); `paintZones`, last, paves them in `paved-road` and paints the
// `airfield-decals` on whatever is still bare, plus the runway's edge lights on its verges.
import { hashAt } from '../random.ts';
import { CENTER_VARIANTS, Piece, groundGid } from '../tiles.ts';
import { sheetObject } from './buildings.ts';
import { addSheet, bare, mark, put } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import type { ZoneSpec } from '../config/area-content.ts';
import type { Rect } from '../types.ts';

const MATERIAL = 'paved-road';
const DECALS = 'airfield-decals';
const RUNWAY_WIDTH = 7; // rows, odd: a centreline row between the edge stripes
const RUNWAY_INSET = 2; // tiles between the foundation's edge and the runway's ends
const DASH = 4; // centreline dash and gap, tiles
const LIGHT_EVERY = 6;
const STAND = 8; // apron stand width, tiles
const VARIANT_SHARE = 0.2; // paved tiles that take a texture variant

export interface Zone {
  spec: ZoneSpec;
  number: number; // 1-based, what `Canvas.zone` holds
  band: Rect; // the paved tiles (a taxiway: its first strip)
  strips: Rect[]; // every paved rect: the band, or a taxiway's legs
  verge: Rect; // band plus the free rows either side of a runway (edge lights)
}

const TAXIWAY_WIDTH = 3;

// The legs of a taxiway from zone `a` to zone `b`: down (or up) from a's middle to b's middle row, then along
// that row to b's middle. Each leg is TAXIWAY_WIDTH wide.
function taxiway(a: Rect, b: Rect): Rect[] {
  const [ax, ay] = [a.x + (a.width >> 1), a.y + (a.height >> 1)];
  const [bx, by] = [b.x + (b.width >> 1), b.y + (b.height >> 1)];
  const half = TAXIWAY_WIDTH >> 1;
  const legs: Rect[] = [{ x: ax - half, y: Math.min(ay, by), width: TAXIWAY_WIDTH, height: Math.abs(by - ay) + TAXIWAY_WIDTH }];
  if (bx !== ax) legs.push({ x: Math.min(ax, bx) - half, y: by - half, width: Math.abs(bx - ax) + TAXIWAY_WIDTH, height: TAXIWAY_WIDTH });
  return legs;
}

function layoutZones(c: Canvas, specs: ZoneSpec[]): Zone[] {
  const zones: Zone[] = [];
  specs.forEach((spec, k) => {
    if (spec.kind === 'taxiway') {
      const [from, to] = spec.joins!.map((id) => zones.find((z) => z.spec.id === id)?.band);
      if (!from || !to) throw new Error(`zones: ${c.area.id} taxiway '${spec.id}' joins unknown zones`);
      const strips = taxiway(from, to);
      for (const r of strips) {
        for (let y = r.y; y < r.y + r.height; y++) c.zone.fill(k + 1, y * c.area.width + r.x, y * c.area.width + r.x + r.width);
      }
      zones.push({ spec, number: k + 1, band: strips[0], strips, verge: strips[0] });
      return;
    }
    const f = c.foundations[spec.foundation];
    let band = f;
    let verge = f;
    if (spec.kind === 'runway') {
      const y = spec.side === 'n' ? f.y + RUNWAY_INSET + 1 : f.y + f.height - RUNWAY_INSET - 1 - RUNWAY_WIDTH;
      band = { x: f.x + RUNWAY_INSET, y, width: f.width - 2 * RUNWAY_INSET, height: RUNWAY_WIDTH };
      verge = { x: band.x, y: y - 1, width: band.width, height: RUNWAY_WIDTH + 2 };
    }
    for (let y = verge.y; y < verge.y + verge.height; y++) c.zone.fill(k + 1, y * c.area.width + verge.x, y * c.area.width + verge.x + verge.width);
    zones.push({ spec, number: k + 1, band, strips: [band], verge });
  });
  return zones;
}

const cell = (x: number, y: number): Rect => ({ x, y, width: 1, height: 1 });

// A decal at (x, y), if its tiles are bare.
function decal(c: Canvas, z: Zone, name: string, x: number, y: number): void {
  const o = sheetObject(DECALS, name);
  if (bare(c, { x, y, width: o.w, height: o.h }, z.number)) put(c, o, x, y);
}

function runwayPaint(c: Canvas, z: Zone): void {
  const { x, y, width: len } = z.band;
  const mid = y + (RUNWAY_WIDTH >> 1);
  for (let dx = 1; dx < len - 1; dx++) {
    decal(c, z, 'runway-edge-stripe-ew', x + dx, y);
    decal(c, z, 'runway-edge-stripe-ew', x + dx, y + RUNWAY_WIDTH - 1);
    if (dx >= 9 && dx < len - 9 && dx % (2 * DASH) < DASH) decal(c, z, 'runway-centreline-ew', x + dx, mid);
  }
  for (let row = 1; row < RUNWAY_WIDTH - 1; row++) {
    decal(c, z, 'runway-threshold-ew', x + 2, y + row);
    decal(c, z, 'runway-threshold-ew', x + len - 3, y + row);
  }
  decal(c, z, 'runway-number-09', x + 5, mid - 1);
  decal(c, z, 'runway-number-27', x + len - 7, mid - 1);
  const light = sheetObject('airfield-props', 'runway-edge-light');
  for (let dx = 2; dx < len - 2; dx += LIGHT_EVERY) {
    for (const row of [z.verge.y, z.verge.y + z.verge.height - 1]) {
      if (bare(c, cell(x + dx, row), z.number)) {
        put(c, light, x + dx, row);
        mark(c, cell(x + dx, row));
      }
    }
  }
}

function apronPaint(c: Canvas, z: Zone): void {
  const { x, y, width, height } = z.band;
  for (let dx = 1; dx < width - 1; dx++) decal(c, z, 'taxiway-line-ew', x + dx, y + 1);
  for (let sx = x + 2; sx + STAND <= x + width; sx += STAND) {
    decal(c, z, 'stand-stop-bar', sx + 3, y + height - 5);
    decal(c, z, 'stand-number-box', sx + 3, y + height - 3);
  }
}

function taxiwayPaint(c: Canvas, z: Zone): void {
  for (const { x, y, width, height } of z.strips) {
    if (height > width) for (let dy = 0; dy < height; dy++) decal(c, z, 'taxiway-line-ns', x + (width >> 1), y + dy);
    else for (let dx = 0; dx < width; dx++) decal(c, z, 'taxiway-line-ew', x + dx, y + (height >> 1));
  }
}

function paintZones(c: Canvas, zones: Zone[]): void {
  const w = c.area.width;
  addSheet(c, MATERIAL);
  for (const z of zones) {
    for (const r of z.strips) {
      for (let y = r.y; y < r.y + r.height; y++) {
        for (let x = r.x; x < r.x + r.width; x++) {
          const i = y * w + x;
          if (c.road[i]) continue;
          const roll = hashAt(`${c.area.id}:pave:${z.spec.id}`, x, y);
          const piece = roll < 1 - VARIANT_SHARE ? Piece.CENTER : CENTER_VARIANTS[Math.floor(((roll - 1 + VARIANT_SHARE) / VARIANT_SHARE) * CENTER_VARIANTS.length)];
          c.base[i] = groundGid(MATERIAL, piece);
          c.under[i] = 0;
          c.over[i] = 0;
        }
      }
    }
    ({ runway: runwayPaint, apron: apronPaint, taxiway: taxiwayPaint })[z.spec.kind](c, z);
  }
}

export { layoutZones, paintZones };
