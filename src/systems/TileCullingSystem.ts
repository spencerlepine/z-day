/**
 * TileCullingSystem — draws only the tiles inside the camera view.
 *
 * A full map can be tens of thousands of tiles, far more than is worth handing to
 * the renderer. This keeps sprites for the visible rectangle only, recycling them
 * through a pool as the camera moves so scrolling allocates nothing.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE } from '../constants';
import { TilesetSystem } from './TilesetSystem';
import { MapChunk, MapLayer } from './MapSystem';
import { Camera } from '../components/Camera';

/** Extra tiles kept beyond each viewport edge so fast movement never shows a gap. */
const CULL_MARGIN = 2;

/** Tiles the visible rect must shift by before sprites are re-placed. */
const REBUILD_THRESHOLD = 1;

/**
 * Assumed viewport size in tiles, used only to size the initial sprite pool.
 * Overshooting costs a little memory; undershooting just allocates later.
 */
const PREWARM_VIEWPORT_TILES = 30 * 22;

/** Safety factor on the prewarm estimate to cover larger-than-assumed viewports. */
const PREWARM_HEADROOM = 1.5;

/** Recycles tile sprites so camera movement doesn't allocate every frame. */
class SpritePool {
  private free: Sprite[] = [];

  acquire(): Sprite {
    if (this.free.length > 0) return this.free.pop()!;
    return new Sprite();
  }

  release(sprite: Sprite): void {
    sprite.removeFromParent();
    this.free.push(sprite);
  }

  prewarm(count: number): void {
    for (let i = 0; i < count; i++) {
      this.free.push(new Sprite());
    }
  }
}

interface CulledTileLayer {
  data: number[];
  activeSprites: Map<number, Sprite>;
  container: Container;
}

interface VisibleRect {
  startCol: number;
  startRow: number;
  endCol: number;
  endRow: number;
}

export class TileCullingSystem {
  private tilesets: TilesetSystem;
  private tileSize: number = TILE_SIZE;
  private chunkWidth: number = 0;
  private chunkHeight: number = 0;
  private layers: CulledTileLayer[] = [];
  private pool = new SpritePool();
  private lastRect: VisibleRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };

  constructor(tilesets: TilesetSystem) {
    this.tilesets = tilesets;
  }

  /**
   * Binds a chunk for culling. The bottom-most layer draws into `groundContainer`
   * and every layer above it into `wallContainer`, so ground-level effects (molotov
   * fire, explosions) can be inserted between the two.
   */
  setChunk(chunk: MapChunk, groundContainer: Container, wallContainer: Container, decorationsContainer?: Container): void {
    this.clear();
    this.tileSize = chunk.tileSize;
    this.chunkWidth = chunk.width;
    this.chunkHeight = chunk.height;

    this.layers = chunk.layers.map((layer: MapLayer, index: number) => ({
      data: layer.data,
      activeSprites: new Map<number, Sprite>(),
      container: layer.name === 'decorations' && decorationsContainer
        ? decorationsContainer
        : index === 0 ? groundContainer : wallContainer,
    }));

    this.pool.prewarm(Math.ceil(PREWARM_VIEWPORT_TILES * this.layers.length * PREWARM_HEADROOM));

    this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
  }

  /** Call once per frame after the camera moves; re-places sprites only if needed. */
  update(camera: Camera): void {
    if (this.layers.length === 0) return;

    const rect = this.computeVisibleRect(camera);

    // Sub-tile camera movement changes nothing about which tiles are visible.
    if (
      Math.abs(rect.startCol - this.lastRect.startCol) < REBUILD_THRESHOLD &&
      Math.abs(rect.startRow - this.lastRect.startRow) < REBUILD_THRESHOLD &&
      Math.abs(rect.endCol - this.lastRect.endCol) < REBUILD_THRESHOLD &&
      Math.abs(rect.endRow - this.lastRect.endRow) < REBUILD_THRESHOLD
    ) {
      return;
    }

    for (const layer of this.layers) {
      this.updateLayer(layer, this.lastRect, rect);
    }

    this.lastRect = rect;
  }

  clear(): void {
    for (const layer of this.layers) {
      for (const sprite of layer.activeSprites.values()) {
        this.pool.release(sprite);
      }
      layer.activeSprites.clear();
    }
    this.layers = [];
    this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
  }

  private computeVisibleRect(camera: Camera): VisibleRect {
    const startCol = Math.max(0, Math.floor(camera.x / this.tileSize) - CULL_MARGIN);
    const startRow = Math.max(0, Math.floor(camera.y / this.tileSize) - CULL_MARGIN);
    const endCol = Math.min(this.chunkWidth - 1, Math.ceil((camera.x + camera.viewportWidth) / this.tileSize) + CULL_MARGIN);
    const endRow = Math.min(this.chunkHeight - 1, Math.ceil((camera.y + camera.viewportHeight) / this.tileSize) + CULL_MARGIN);
    return { startCol, startRow, endCol, endRow };
  }

  /**
   * Reconciles one layer's sprites against the new visible rect: releases sprites
   * that scrolled out of view, then fills in newly exposed tiles. A negative
   * `prev.startCol` marks a fresh chunk, which needs a full build instead.
   */
  private updateLayer(layer: CulledTileLayer, prev: VisibleRect, next: VisibleRect): void {
    if (prev.startCol < 0) {
      this.fullBuild(layer, next);
      return;
    }

    for (const [index, sprite] of layer.activeSprites) {
      const col = index % this.chunkWidth;
      const row = Math.floor(index / this.chunkWidth);
      if (col < next.startCol || col > next.endCol || row < next.startRow || row > next.endRow) {
        this.pool.release(sprite);
        layer.activeSprites.delete(index);
      }
    }

    for (let row = next.startRow; row <= next.endRow; row++) {
      for (let col = next.startCol; col <= next.endCol; col++) {
        const index = row * this.chunkWidth + col;
        if (layer.activeSprites.has(index)) continue;

        const gid = layer.data[index];
        const tex = this.tilesets.getTexture(gid);
        if (!tex) continue;

        this.placeSprite(layer, index, col, row, tex);
      }
    }
  }

  private fullBuild(layer: CulledTileLayer, rect: VisibleRect): void {
    for (let row = rect.startRow; row <= rect.endRow; row++) {
      for (let col = rect.startCol; col <= rect.endCol; col++) {
        const index = row * this.chunkWidth + col;
        const gid = layer.data[index];
        const tex = this.tilesets.getTexture(gid);
        if (!tex) continue;

        this.placeSprite(layer, index, col, row, tex);
      }
    }
  }

  private placeSprite(layer: CulledTileLayer, index: number, col: number, row: number, tex: Texture): void {
    const sprite = this.pool.acquire();
    sprite.texture = tex;
    sprite.x = col * this.tileSize;
    sprite.y = row * this.tileSize;
    sprite.width = this.tileSize;
    sprite.height = this.tileSize;
    layer.container.addChild(sprite);
    layer.activeSprites.set(index, sprite);
  }
}
