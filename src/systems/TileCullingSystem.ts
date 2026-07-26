import { Container, Sprite, Texture } from 'pixi.js';
import { TilesetSystem } from './TilesetSystem';
import { MapChunk, MapLayer } from './MapSystem';
import { Camera } from '../components/Camera';

const CULL_MARGIN = 2;
const REBUILD_THRESHOLD = 1;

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
  private tileSize: number = 16;
  private chunkWidth: number = 0;
  private chunkHeight: number = 0;
  private layers: CulledTileLayer[] = [];
  private pool = new SpritePool();
  private lastRect: VisibleRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };

  constructor(tilesets: TilesetSystem) {
    this.tilesets = tilesets;
  }

  setChunk(chunk: MapChunk, groundContainer: Container, wallContainer: Container): void {
    this.clear();
    this.tileSize = chunk.tileSize;
    this.chunkWidth = chunk.width;
    this.chunkHeight = chunk.height;

    this.layers = chunk.layers.map((layer: MapLayer, index: number) => ({
      data: layer.data,
      activeSprites: new Map<number, Sprite>(),
      container: index === 0 ? groundContainer : wallContainer,
    }));

    const viewportTiles = 30 * 22;
    this.pool.prewarm(Math.ceil(viewportTiles * this.layers.length * 1.5));

    this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
  }

  update(camera: Camera): void {
    if (this.layers.length === 0) return;

    const rect = this.computeVisibleRect(camera);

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
