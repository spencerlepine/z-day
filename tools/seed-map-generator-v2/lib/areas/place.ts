// Terrain-first area placement (MAP-V2-AREAS-DESIGN.md): each area claims clear markers
// (./openings.ts) as its building foundations. Pinned areas (Log Cabin) keep their x/y; the rest are
// placed biggest-demand first, centred on a marker that fits their largest chunk, scored by biome fit
// and (for docks) water nearness. Deterministic: candidates are scanned in marker order, best score
// wins, ties go to the earliest. Links are a minimum spanning tree over the placed centres.
import { findMarkers } from './openings.ts';
import type { Marker } from './openings.ts';
import { CONTENT } from '../config/area-content.ts';
import type { AreaContent } from '../config/area-content.ts';
import type { AreaConfig, Depth, Grid, Link, Node, Rect } from '../types.ts';

const GAP = 8; // tiles kept between two area rects
const MARGIN = 6; // tiles kept between an area rect and the world edge

interface Placed extends Node {
  foundations: Rect[]; // world tiles, each a square carved from a claimed marker (lib/areas/stamp.ts stamps into them)
  fitShare: number;
}

// A claimed marker and the size of the chunk it serves: the foundation is that square, centred in the marker
// (a marker is clear all over, so any square in it is). A water area keeps the whole marker: its shore is
// the marker's edge.
interface Pick {
  marker: Marker;
  size: number;
}

const overlapsPad = (a: Rect, b: Rect, pad: number): boolean =>
  a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;

// The markers fully inside `rect` (grid-local), unclaimed.
function markersIn(markers: Marker[], claimed: Set<Marker>, rect: Rect): Marker[] {
  return markers.filter((m) => !claimed.has(m) && m.x >= rect.x && m.y >= rect.y && m.x + m.size <= rect.x + rect.width && m.y + m.size <= rect.y + rect.height);
}

// Picks markers satisfying every chunk (biggest chunk first; smallest sufficient marker first, so big
// markers stay for big chunks), preferring fitting biomes and — when asked — water. Null if short.
function satisfy(content: AreaContent, inside: Marker[]): Pick[] | null {
  const chunks = [...content.chunks].sort((a, b) => b.size - a.size);
  const free = [...inside];
  const picked: Pick[] = [];
  for (const chunk of chunks) {
    for (let c = 0; c < chunk.count; c++) {
      const usable = free.filter((m) => m.size >= chunk.size);
      if (!usable.length) return null;
      usable.sort((a, b) => {
        const fit = +(content.fits?.includes(b.biome) ?? false) - +(content.fits?.includes(a.biome) ?? false);
        const water = content.nearWater ? +b.nearWater - +a.nearWater : 0;
        return fit || water || a.size - b.size || a.y - b.y || a.x - b.x;
      });
      picked.push({ marker: usable[0]!, size: chunk.size });
      free.splice(free.indexOf(usable[0]!), 1);
    }
  }
  return picked;
}

function score(content: AreaContent, picked: Pick[]): number {
  const fit = content.fits?.length ? picked.filter((p) => content.fits!.includes(p.marker.biome)).length / picked.length : 1;
  const water = content.nearWater ? picked.filter((p) => p.marker.nearWater).length / picked.length : 0;
  return fit * 3 + water * 2;
}

// How well the claim fits, for the stats: biome fit, or water nearness for water areas (whichever is
// kinder — a harbor on plains-but-on-the-shore is a good harbor).
function shareOf(content: AreaContent, picked: Pick[]): number {
  if (!picked.length) return 0;
  const fit = content.fits?.length ? picked.filter((p) => content.fits!.includes(p.marker.biome)).length / picked.length : 1;
  const water = content.nearWater ? picked.filter((p) => p.marker.nearWater).length / picked.length : 0;
  return Math.max(fit, water);
}

// All areas placed over the terrain. Throws if one finds no spot at all.
function placeAreas(grid: Grid, depth: Depth, areas: AreaConfig[], content: Record<string, AreaContent>): { areas: Placed[]; links: Link[]; stats: Record<string, unknown> } {
  const markers = findMarkers(grid, depth);
  const claimed = new Set<Marker>();
  const placed: Placed[] = [];

  const claim = (area: AreaConfig, rect: Rect, picked: Pick[], fitShare: number, keepWhole: boolean): void => {
    picked.forEach((p) => claimed.add(p.marker));
    placed.push({
      id: area.id,
      name: area.name,
      plane: 'overworld',
      x: rect.x + grid.x,
      y: rect.y + grid.y,
      width: rect.width,
      height: rect.height,
      foundations: picked.map(({ marker: m, size }) => {
        const side = keepWhole ? m.size : size;
        const off = (m.size - side) >> 1;
        return { x: m.x + off + grid.x, y: m.y + off + grid.y, width: side, height: side };
      }),
      fitShare,
    });
  };

  // Pinned areas first, where they are: take whatever markers their rect holds.
  const [pinned, floating] = [areas.filter((a) => a.x !== undefined), areas.filter((a) => a.x === undefined)];
  for (const area of pinned) {
    const rect = { x: area.x! - grid.x, y: area.y! - grid.y, width: area.width, height: area.height };
    const c = content[area.id] ?? { chunks: [{ size: 12, count: 1 }], buildings: [] };
    const picked = satisfy(c, markersIn(markers, claimed, rect)) ?? [];
    claim(area, rect, picked, shareOf(c, picked), !!c.nearWater);
  }

  // The rest: water areas first (shoreline markers are the scarce resource), then biggest demand first.
  const demand = (a: AreaConfig) => (content[a.id]?.chunks ?? []).reduce((s, ch) => s + ch.size * ch.size * ch.count, 0);
  const wantsWater = (a: AreaConfig) => +(content[a.id]?.nearWater ?? false);
  for (const area of [...floating].sort((a, b) => wantsWater(b) - wantsWater(a) || demand(b) - demand(a) || (a.id < b.id ? -1 : 1))) {
    const c = content[area.id] ?? { chunks: [{ size: 12, count: 1 }], buildings: [] };
    const need = Math.max(...c.chunks.map((ch) => ch.size));
    const fitting = markers.filter((m) => !claimed.has(m) && m.size >= need && ((!c.fits?.length || c.fits.includes(m.biome)) || (c.nearWater && m.nearWater)) && (!c.nearWater || m.nearWater));
    const any = markers.filter((m) => !claimed.has(m) && m.size >= need);
    let best: { rect: Rect; picked: Pick[]; s: number } | null = null;
    // Fitting anchors first; if none yields a spot (all taken or crowded out), fall back to any biome.
    for (const anchors of [fitting, any]) {
      if (best) break;
      for (const anchor of anchors) {
        const rect = {
          x: Math.min(Math.max(anchor.x + (anchor.size >> 1) - (area.width >> 1), MARGIN), grid.width - area.width - MARGIN),
          y: Math.min(Math.max(anchor.y + (anchor.size >> 1) - (area.height >> 1), MARGIN), grid.height - area.height - MARGIN),
          width: area.width,
          height: area.height,
        };
        if (placed.some((p) => overlapsPad({ x: p.x - grid.x, y: p.y - grid.y, width: p.width, height: p.height }, rect, GAP))) continue;
        const picked = satisfy(c, markersIn(markers, claimed, rect));
        if (!picked) continue;
        const s = score(c, picked);
        if (!best || s > best.s) best = { rect, picked, s };
        if (s >= 3 + (c.nearWater ? 2 : 0) - 1e-9) break; // perfect fit: stop scanning
      }
    }
    if (!best) throw new Error(`areas: no clear spot for ${area.id} (${area.name}) — grow the world (FILL) or shrink its chunks`);
    claim(area, best.rect, best.picked, shareOf(c, best.picked), !!c.nearWater);
  }

  // Links: minimum spanning tree over centres, so roads join every area with no crossings-by-design.
  const links: Link[] = [];
  const cx = (p: Placed) => p.x + p.width / 2;
  const cy = (p: Placed) => p.y + p.height / 2;
  const inTree = [placed[0]!];
  const out = placed.slice(1);
  while (out.length) {
    let bi = 0;
    let bj = 0;
    let bd = Infinity;
    for (let i = 0; i < inTree.length; i++) {
      for (let j = 0; j < out.length; j++) {
        const d = (cx(inTree[i]!) - cx(out[j]!)) ** 2 + (cy(inTree[i]!) - cy(out[j]!)) ** 2;
        if (d < bd) [bi, bj, bd] = [i, j, d];
      }
    }
    links.push({ from: inTree[bi]!.id, to: out[bj]!.id });
    inTree.push(out.splice(bj, 1)[0]!);
  }

  const fitAvg = placed.reduce((s, p) => s + p.fitShare, 0) / placed.length;
  const stats = { markers: markers.length, claimed: claimed.size, fitAvg: +fitAvg.toFixed(2), offFit: placed.filter((p) => p.fitShare < 1).map((p) => `${p.id}:${p.fitShare.toFixed(2)}`) };
  return { areas: placed, links, stats };
}

export { placeAreas };
export type { Placed };
