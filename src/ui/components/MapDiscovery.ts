/**
 * MapDiscovery — the full-screen world map's fog of war: which parts of the world image the player
 * has uncovered by walking near them.
 *
 * **The unit is a cell of `DISCOVERY_CELL_TILES` × that many tiles**, laid over the world image's
 * own map-pixel space (so `tilesPerPixel` is accounted for once, here). A cell is uncovered or it
 * isn't — there is no partial reveal. The whole world is ~2.6k cells, so the set is a bitset of a
 * few hundred bytes, persisted base64-encoded in `gameStore.mapDiscovery` beside the `worldId` of
 * the manifest it indexes. A save whose id disagrees with the loaded manifest belongs to a world
 * that has since been regenerated, and is read as empty rather than misaligned.
 *
 * **Ticked only from the live-gameplay branch of the game loop** (`index.ts`), so menus, cutscenes
 * and transitions uncover nothing. A frame costs a cell lookup: the circle is only re-tested when
 * the player crosses into a new cell, and the store is written only when that uncovers something
 * new — never per frame, since the store is IndexedDB. Indoors uncovers nothing: the full-screen
 * map never draws an interior.
 *
 * DOM-free, so the grid, the codec and the fog painter all unit-test without a canvas.
 */
import type { MapDiscoverySave } from '../../state/gameStore';
import { chunkToMapPoint, loadMinimapManifest, type MinimapManifest, type MinimapRoom } from './MapData';
import { MINIMAP_TILE_PX, MINIMAP_WIDTH_PX } from './MinimapViewport';

/** Side of one discovery cell, in tiles. */
export const DISCOVERY_CELL_TILES = 8;

/**
 * How far around the player the map is uncovered, in tiles: half the minimap's width, so walking
 * uncovers what the minimap was showing.
 */
export const DISCOVERY_RADIUS_TILES = MINIMAP_WIDTH_PX / MINIMAP_TILE_PX / 2;

/**
 * Each uncovered cell is punched out of the fog as a disc this many cells in radius, centred on the
 * cell, so the boundary reads as a circle rather than as the grid's squares. Over the half-diagonal
 * (≈0.707), so a disc always covers its whole cell — an uncovered cell is never partly fogged.
 */
const FOG_DISC_RADIUS_CELLS = 0.75;

/** A bitset as base64 — the persisted form. */
export function encodeCells(bits: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bits.length; i++) binary += String.fromCharCode(bits[i]);
  return btoa(binary);
}

/** The inverse of `encodeCells`, sized to `byteLength` — too short is zero-padded, too long cut. */
export function decodeCells(cells: string, byteLength: number): Uint8Array {
  const bits = new Uint8Array(byteLength);
  if (!cells) return bits;
  const binary = atob(cells);
  for (let i = 0; i < Math.min(binary.length, byteLength); i++) bits[i] = binary.charCodeAt(i);
  return bits;
}

/** The discovery cells over one world image. Bit `row * cols + col` is the cell at `col`,`row`. */
export class DiscoveryGrid {
  /** Side of a cell in map pixels. */
  readonly cellPx: number;
  readonly cols: number;
  readonly rows: number;
  private bits: Uint8Array;

  constructor(imageWidth: number, imageHeight: number, tilesPerPixel: number, cells = '') {
    this.cellPx = DISCOVERY_CELL_TILES / tilesPerPixel;
    this.cols = Math.ceil(imageWidth / this.cellPx);
    this.rows = Math.ceil(imageHeight / this.cellPx);
    this.bits = decodeCells(cells, Math.ceil((this.cols * this.rows) / 8));
  }

  /** The grid a save describes — or an empty one, if the save is for a different world. */
  static fromSave(manifest: MinimapManifest, save: MapDiscoverySave): DiscoveryGrid {
    const cells = save.worldId === manifest.worldId ? save.cells : '';
    return new DiscoveryGrid(manifest.imageWidth, manifest.imageHeight, manifest.tilesPerPixel, cells);
  }

  get byteLength(): number {
    return this.bits.length;
  }

  has(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    const i = row * this.cols + col;
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  /** Whether the map pixel at `x`,`y` is in an uncovered cell. Off the image is never uncovered. */
  isRevealedAt(x: number, y: number): boolean {
    return this.has(Math.floor(x / this.cellPx), Math.floor(y / this.cellPx));
  }

  /** The index of the cell holding map pixel `x`,`y`, clamped onto the grid. */
  cellIndexAt(x: number, y: number): number {
    const col = Math.min(Math.max(Math.floor(x / this.cellPx), 0), this.cols - 1);
    const row = Math.min(Math.max(Math.floor(y / this.cellPx), 0), this.rows - 1);
    return row * this.cols + col;
  }

  /**
   * Uncovers every cell whose centre lies within `radiusPx` map pixels of `x`,`y`; cells past the
   * world's edge are simply not there. Returns whether any cell was newly uncovered.
   */
  revealCircle(x: number, y: number, radiusPx: number): boolean {
    const c = this.cellPx;
    const r2 = radiusPx * radiusPx;
    const col0 = Math.max(0, Math.floor((x - radiusPx) / c));
    const col1 = Math.min(this.cols - 1, Math.floor((x + radiusPx) / c));
    const row0 = Math.max(0, Math.floor((y - radiusPx) / c));
    const row1 = Math.min(this.rows - 1, Math.floor((y + radiusPx) / c));
    let changed = false;
    for (let row = row0; row <= row1; row++) {
      for (let col = col0; col <= col1; col++) {
        if (((col + 0.5) * c - x) ** 2 + ((row + 0.5) * c - y) ** 2 > r2) continue;
        const i = row * this.cols + col;
        const mask = 1 << (i & 7);
        if (this.bits[i >> 3] & mask) continue;
        this.bits[i >> 3] |= mask;
        changed = true;
      }
    }
    return changed;
  }

  encode(): string {
    return encodeCells(this.bits);
  }
}

/**
 * Paints the fog into an RGBA buffer the size of the world image: `rgb` at `alpha` everywhere,
 * then a hard-edged disc cleared around each uncovered cell. Per pixel rather than through a
 * canvas arc, so the edge is crisp pixel steps with no anti-aliased fringe — the owner scales it
 * up with smoothing off, and each step becomes a block.
 */
export function paintFog(
  grid: DiscoveryGrid,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  rgb: [number, number, number],
  alpha: number,
) {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = alpha;
  }
  const c = grid.cellPx;
  const radius = c * FOG_DISC_RADIUS_CELLS;
  const r2 = radius * radius;
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      if (!grid.has(col, row)) continue;
      const cx = (col + 0.5) * c;
      const cy = (row + 0.5) * c;
      const x1 = Math.min(width - 1, Math.floor(cx + radius));
      const y1 = Math.min(height - 1, Math.floor(cy + radius));
      for (let y = Math.max(0, Math.floor(cy - radius)); y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(cx - radius)); x <= x1; x++) {
          // Pixel centres, so the disc is symmetric about the cell's centre.
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) data[(y * width + x) * 4 + 3] = 0;
        }
      }
    }
  }
}

/** The slice of the store discovery reads and writes — `gameStore` satisfies it. */
export interface DiscoveryStore {
  getState(): { mapDiscovery: MapDiscoverySave; setMapDiscovery(discovery: MapDiscoverySave): void };
}

/**
 * The live discovery: the decoded grid in memory for the per-frame test, mirrored to the store on
 * change. Constructed in `index.ts` and injected into `MapOverlay`.
 */
export class MapDiscovery {
  private store: DiscoveryStore;
  private manifest: MinimapManifest | null = null;
  private loading = false;
  private grid: DiscoveryGrid | null = null;
  /**
   * The store value the grid was decoded from or last wrote, compared by reference — so an outside
   * write (a new game, an imported save) is adopted on the next read rather than overwritten.
   */
  private adopted: MapDiscoverySave | null = null;
  /** The cell the player was last tested in, so a frame inside the same cell does nothing. */
  private lastCell = -1;
  /** The chunk lookup for the last map id seen — null for an interior. */
  private chunkMapId = '';
  private chunk: MinimapRoom | null = null;

  constructor(store: DiscoveryStore) {
    this.store = store;
  }

  /** The current grid over `manifest`, re-read from the store if it changed underneath. */
  gridFor(manifest: MinimapManifest): DiscoveryGrid {
    if (this.manifest !== manifest) {
      this.manifest = manifest;
      this.adopted = null;
      this.chunkMapId = '';
    }
    const saved = this.store.getState().mapDiscovery;
    if (saved !== this.adopted || !this.grid) {
      this.grid = DiscoveryGrid.fromSave(manifest, saved);
      this.adopted = saved;
      this.lastCell = -1;
    }
    return this.grid;
  }

  /** Uncovers around the player, standing at world pixel `worldX`,`worldY` on map `mapId`. */
  update(mapId: string, worldX: number, worldY: number) {
    const manifest = this.manifest;
    if (!manifest) {
      if (!this.loading) {
        this.loading = true;
        void loadMinimapManifest().then((m) => { this.gridFor(m); });
      }
      return;
    }
    const grid = this.gridFor(manifest);
    if (mapId !== this.chunkMapId) {
      this.chunkMapId = mapId;
      this.chunk = manifest.rooms.find((r) => r.mapId === mapId) ?? null;
      this.lastCell = -1;
    }
    if (!this.chunk) return;

    const p = chunkToMapPoint(manifest, this.chunk, worldX, worldY);
    const cell = grid.cellIndexAt(p.x, p.y);
    if (cell === this.lastCell) return;
    this.lastCell = cell;
    if (!grid.revealCircle(p.x, p.y, DISCOVERY_RADIUS_TILES / manifest.tilesPerPixel)) return;
    const next = { worldId: manifest.worldId, cells: grid.encode() };
    this.adopted = next;
    this.store.getState().setMapDiscovery(next);
  }
}
