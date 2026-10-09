/**
 * MapDiscovery — the full-screen world map's fog of war: which parts of the world image the player
 * has uncovered by walking near them.
 *
 * **The unit is a pointy-top hexagon `DISCOVERY_CELL_TILES` tiles wide**, tiled over the world
 * image's own map-pixel space (so `tilesPerPixel` is accounted for once, here), odd rows shifted
 * half a hexagon right. A hexagon is uncovered or it isn't — there is no partial reveal — and the
 * player uncovers it by stepping into it. The set is a bitset of a few hundred bytes, persisted
 * base64-encoded in `gameStore.mapDiscovery` beside the `worldId` of the manifest it indexes. A
 * save whose id disagrees with the loaded manifest belongs to a world that has since been
 * regenerated, and a save without the `HEX_PREFIX` predates the hexagon grid; both are read as
 * empty rather than misaligned.
 *
 * **Ticked only from the live-gameplay branch of the game loop** (`index.ts`), so menus, cutscenes
 * and transitions uncover nothing. A frame costs a cell lookup: the store is written only when the
 * player steps into a hexagon not yet uncovered — never per frame, since the store is IndexedDB.
 * Indoors uncovers nothing: the full-screen map never draws an interior.
 *
 * DOM-free, so the grid, the codec and the fog painter all unit-test without a canvas.
 */
import type { MapDiscoverySave } from '../../state/gameStore';
import { chunkToMapPoint, loadMinimapManifest, type MinimapManifest, type MinimapRoom } from './MapData';

/** Width of one discovery hexagon (flat side to flat side), in tiles. */
export const DISCOVERY_CELL_TILES = 12;

/** Marks the persisted cells as indexing the hexagon grid, not the square one it replaced. */
const HEX_PREFIX = 'hex:';

const SQRT3 = Math.sqrt(3);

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

/**
 * The discovery hexagons over one world image. Bit `row * cols + col` is the hexagon at `col`,`row`;
 * odd rows sit half a hexagon to the right.
 */
export class DiscoveryGrid {
  /** Width of a hexagon (flat side to flat side) in map pixels. */
  readonly cellPx: number;
  /** Centre-to-corner radius of a hexagon in map pixels. */
  readonly radiusPx: number;
  readonly cols: number;
  readonly rows: number;
  private bits: Uint8Array;

  constructor(imageWidth: number, imageHeight: number, tilesPerPixel: number, cells = '') {
    this.cellPx = DISCOVERY_CELL_TILES / tilesPerPixel;
    this.radiusPx = this.cellPx / SQRT3;
    this.cols = Math.ceil(imageWidth / this.cellPx);
    this.rows = Math.ceil(imageHeight / (1.5 * this.radiusPx));
    this.bits = decodeCells(cells.startsWith(HEX_PREFIX) ? cells.slice(HEX_PREFIX.length) : '', Math.ceil((this.cols * this.rows) / 8));
  }

  /** The grid a save describes — or an empty one, if the save is for a different world. */
  static fromSave(manifest: MinimapManifest, save: MapDiscoverySave): DiscoveryGrid {
    const cells = save.worldId === manifest.worldId ? save.cells : '';
    return new DiscoveryGrid(manifest.imageWidth, manifest.imageHeight, manifest.tilesPerPixel, cells);
  }

  get byteLength(): number {
    return this.bits.length;
  }

  /** The centre of the hexagon at `col`,`row`, in map pixels. */
  centerOf(col: number, row: number): { x: number; y: number } {
    return {
      x: (col + 0.5 + (row & 1) * 0.5) * this.cellPx,
      y: this.radiusPx * (1 + 1.5 * row),
    };
  }

  has(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    const i = row * this.cols + col;
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  /** The hexagon holding map pixel `x`,`y` — the nearest centre — clamped onto the grid. */
  cellAt(x: number, y: number): { col: number; row: number } {
    const row0 = Math.round((y / this.radiusPx - 1) / 1.5);
    let best = { col: 0, row: 0 };
    let bestD = Infinity;
    for (let row = row0 - 1; row <= row0 + 1; row++) {
      const col0 = Math.round(x / this.cellPx - 0.5 - (row & 1) * 0.5);
      for (let col = col0 - 1; col <= col0 + 1; col++) {
        const c = this.centerOf(col, row);
        const d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = { col, row };
        }
      }
    }
    return {
      col: Math.min(Math.max(best.col, 0), this.cols - 1),
      row: Math.min(Math.max(best.row, 0), this.rows - 1),
    };
  }

  /** The index of the hexagon holding map pixel `x`,`y`, clamped onto the grid. */
  cellIndexAt(x: number, y: number): number {
    const { col, row } = this.cellAt(x, y);
    return row * this.cols + col;
  }

  /** Whether the map pixel at `x`,`y` is in an uncovered hexagon. Off the image is never uncovered. */
  isRevealedAt(x: number, y: number): boolean {
    const { col, row } = this.cellAt(x, y);
    return this.has(col, row);
  }

  /** Uncovers the hexagon holding map pixel `x`,`y`. Returns whether it was newly uncovered. */
  reveal(x: number, y: number): boolean {
    const { col, row } = this.cellAt(x, y);
    const i = row * this.cols + col;
    const mask = 1 << (i & 7);
    if (this.bits[i >> 3] & mask) return false;
    this.bits[i >> 3] |= mask;
    return true;
  }

  encode(): string {
    return HEX_PREFIX + encodeCells(this.bits);
  }
}

/**
 * Paints the fog into an RGBA buffer the size of the world image: `rgb` at `alpha` everywhere,
 * then a hard-edged hexagon cleared for each uncovered cell. Per pixel rather than through a
 * canvas path, so the edge is crisp pixel steps with no anti-aliased fringe — the owner scales it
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
  const r = grid.radiusPx;
  const h = grid.cellPx / 2;
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      if (!grid.has(col, row)) continue;
      const { x: cx, y: cy } = grid.centerOf(col, row);
      const x1 = Math.min(width - 1, Math.floor(cx + h));
      const y1 = Math.min(height - 1, Math.floor(cy + r));
      for (let y = Math.max(0, Math.floor(cy - r)); y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(cx - h)); x <= x1; x++) {
          // Pixel centres, so the hexagon is symmetric about its centre.
          const dx = Math.abs(x + 0.5 - cx);
          const dy = Math.abs(y + 0.5 - cy);
          if (dx <= h && dy <= r - dx / SQRT3) data[(y * width + x) * 4 + 3] = 0;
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
  /** The hexagon the player was last tested in, so a frame inside the same one does nothing. */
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
    if (!grid.reveal(p.x, p.y)) return;
    const next = { worldId: manifest.worldId, cells: grid.encode() };
    this.adopted = next;
    this.store.getState().setMapDiscovery(next);
  }
}
