// Materials per tile → ground layer gids, with edges. Each material's MASK is every tile whose material
// sits at or above it in MATERIAL_ORDER (a lower material runs on under a higher one). A tile draws, top
// down, each material whose mask covers it, choosing the edge piece from that mask's 8 neighbours, until
// one comes out fully opaque (CENTER). The bottom piece, if opaque, replaces the dirt in ground-base.
import { hashAt } from '../random.ts';
import { Piece, CENTER_VARIANTS, groundGid, groundCenterGid } from '../tiles.ts';
import { MATERIAL_ORDER, WORLD } from '../config/biomes/index.ts';
import type { Grid } from '../types.ts';

// The material window: `m` is w×h materials, `pad` tiles of it lie past the grid on every side.
export interface Win {
  w: number;
  h: number;
  m: string[];
  pad: number;
}

const DIRT = 'dirt';
const rank = new Map<string, number>(MATERIAL_ORDER.map((m, i) => [m, i + 1])); // dirt ranks 0, under everything
const rankOf = (m: string): number => (m === DIRT ? 0 : rank.get(m)!);

// A 1-tile-wide sliver has no edge piece. Demote any tile not inside a 2x2 block of tiles at or above
// its material to the highest lower material beside it (or dirt), until nothing changes.
function removeSlivers(win: Win): void {
  const { w, h, m } = win;
  const r = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? Infinity : rankOf(m[y * w + x]!)); // off-window: never a sliver
  for (let changed = true, pass = 0; changed && pass < 20; pass++) {
    changed = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const own = rankOf(m[y * w + x]!);
        if (own === 0) continue;
        const inBlock = ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const).some(
          ([ox, oy]) => r(x + ox, y + oy) >= own && r(x + ox + 1, y + oy) >= own && r(x + ox, y + oy + 1) >= own && r(x + ox + 1, y + oy + 1) >= own,
        );
        if (inBlock) continue;
        let best = DIRT;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
          const nm = m[(y + dy) * w + x + dx];
          if (nm !== undefined && rankOf(nm) < own && rankOf(nm) > rankOf(best)) best = nm;
        }
        m[y * w + x] = best;
        changed = true;
      }
    }
  }
}

// The edge piece for a tile in a mask, from which of its 8 neighbours are in the mask.
function pieceFor(n: boolean, ne: boolean, e: boolean, se: boolean, s: boolean, sw: boolean, w: boolean, nw: boolean) {
  if (!n && !w) return Piece.CORNER_NW;
  if (!n && !e) return Piece.CORNER_NE;
  if (!s && !w) return Piece.CORNER_SW;
  if (!s && !e) return Piece.CORNER_SE;
  if (!n) return Piece.EDGE_N;
  if (!s) return Piece.EDGE_S;
  if (!w) return Piece.EDGE_W;
  if (!e) return Piece.EDGE_E;
  if (!ne && !sw) return Piece.BACK_SLASH;
  if (!nw && !se) return Piece.FORWARD_SLASH;
  if (!se) return Piece.INNER_SE;
  if (!sw) return Piece.INNER_SW;
  if (!ne) return Piece.INNER_NE;
  if (!nw) return Piece.INNER_NW;
  return Piece.CENTER;
}

// A center piece, plain or (by a positional roll) one of the sheet's texture variants.
function centerGid(material: string, x: number, y: number): number {
  const roll = hashAt(`ground:variant:${material}`, x, y);
  if (roll >= WORLD.centerVariantChance) return groundCenterGid(material);
  return groundGid(material, CENTER_VARIANTS[Math.floor((roll / WORLD.centerVariantChance) * CENTER_VARIANTS.length)]!);
}

// Writes ground-base / ground-underlay / ground-overlay over `grid` from the material window `win`
// (the grid plus a margin, so edges at the grid's border see their real neighbours). Returns how many
// tiles needed more than two layers over the base and lost the lowest (should stay ~0).
function paintGround(grid: Grid, win: Win, layers: { base: number[]; underlay: number[]; overlay: number[] }): number {
  const { w, m, pad } = win;
  const r = (x: number, y: number): number => rankOf(m[(y + pad) * w + x + pad]!);
  let dropped = 0;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      // Materials around this tile at or below its own, highest first: each may need drawing here.
      const own = r(x, y);
      const around = new Set<string>();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around.add(m[(y + dy + pad) * w + x + dx + pad]!);
      const candidates = [...around].filter((mat) => mat !== DIRT && rankOf(mat) <= own).sort((a, b) => rankOf(b) - rankOf(a));

      const pieces: { gid: number; opaque: boolean }[] = []; // top down, each { gid, opaque }
      for (const mat of candidates) {
        const k = rankOf(mat);
        const inMask = (dx: number, dy: number) => r(x + dx, y + dy) >= k;
        const piece = pieceFor(inMask(0, -1), inMask(1, -1), inMask(1, 0), inMask(1, 1), inMask(0, 1), inMask(-1, 1), inMask(-1, 0), inMask(-1, -1));
        const opaque = piece === Piece.CENTER;
        pieces.push({ gid: opaque ? centerGid(mat, grid.x + x, grid.y + y) : groundGid(mat, piece), opaque });
        if (opaque) break;
      }

      const i = y * grid.width + x;
      const base = pieces.at(-1)?.opaque ? pieces.pop()! : { gid: centerGid(DIRT, grid.x + x, grid.y + y) };
      if (pieces.length > 2) dropped++;
      const [top, below] = pieces; // anything lower than the top two is lost (counted above)
      layers.base[i] = base.gid;
      layers.underlay[i] = below ? below.gid : (top?.gid ?? 0);
      layers.overlay[i] = below ? top!.gid : 0;
    }
  }
  return dropped;
}

export { removeSlivers, paintGround, rankOf, DIRT };
