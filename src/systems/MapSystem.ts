/**
 * MapSystem — chunk-based map loading and tile management.
 *
 * Map Chunk Schema (stored in src/assets/maps/ as JSON):
 *  - id: unique chunk identifier matching filename
 *  - width/height: tile grid dimensions (columns x rows)
 *  - tileSize: pixel dimension of each square tile
 *  - tilesets: array of tileset names this chunk uses (drives lazy loading)
 *  - layers: ordered array of named tile layers, drawn bottom-to-top. Each layer
 *    is a flat array of global tile IDs (GIDs); 0 = empty. Ordering lets you
 *    stack a real scene — e.g. grass under a path under a fence.
 *
 * A cell stores a single GID that references any tile in any tileset (see
 * TilesetSystem). Collision is NOT tied to a layer's name — it's a property of
 * the tile ID itself, resolved via TilesetSystem.isSolid across every layer.
 *
 * Chunk Loading Strategy:
 *  - Fetched via HTTP on demand, when the player walks through a door to a new map
 *  - Previously loaded chunks are cached in memory, as are their derived collider
 *    lists and solid grids, so revisiting a map costs nothing
 *  - unloadChunk() drops a chunk and its caches if memory needs reclaiming
 *  - Only tiles within the camera viewport are drawn (see TileCullingSystem)
 *  - Each chunk declares its tilesets; TilesetSystem.ensureLoaded() fetches
 *    only the images needed for that chunk (lazy per-map loading).
 *
 * Tile IDs resolve to spritesheet regions arithmetically via TilesetSystem —
 * there is no per-tile atlas JSON to maintain.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { AABB } from '../components/Physics';
import { reportColliderQuery, setChunkColliderTotal } from './ObjectCulling';
import { Difficulty } from '../entities/EnemyTypes';
import { MapInteractable } from '../entities/InteractableRegistry';
import { debugRuntime } from '../constants';
import { TileCollider, TilesetSystem } from './TilesetSystem';
import { resolveAssetPath } from '../utils/assetPath';

export interface MapLayer {
  name: string;
  data: number[];
}

/**
 * One map, as authored in `src/assets/maps/<id>.json`.
 *
 * `width`/`height` are in tiles and `spawnX`/`spawnY` are tile coordinates of the
 * arrival point when entering this map. `difficulty` drives enemy caps and wave
 * pacing (see EnemyTypes); omitting it is treated as SAFE, meaning no enemies.
 */
export interface MapChunk {
  id: string;
  name?: string;
  width: number;
  height: number;
  tileSize: number;
  difficulty?: Difficulty;
  spawnX: number;
  spawnY: number;
  tilesets: string[];
  layers: MapLayer[];
  interactables?: MapInteractable[];
  ambientMusic?: string;
  ambientSounds?: string[];
}

export class MapSystem {
  private loadedChunks = new Map<string, MapChunk>();
  /** Per-chunk collider rects, derived from solid tiles on first request. */
  private colliderCache = new Map<string, { x: number; y: number; width: number; height: number }[]>();
  /** Per-chunk flat solidity grid (1 = blocked), used by pathfinding and hitscan. */
  private solidGridCache = new Map<string, Uint8Array>();
  /**
   * Tile index -> sub-tile collider box, for the few tiles that block only part of
   * their footprint (walk-behind walls). Absent index = blocks the whole tile.
   * Built with the solidity grid, since both walk the same layers.
   */
  private subTileColliderCache = new Map<string, Map<number, TileCollider>>();
  private loading = new Set<string>();
  private tilesets: TilesetSystem;

  constructor(tilesets: TilesetSystem) {
    this.tilesets = tilesets;
  }

  /**
   * Loads a map by id, returning the cached copy if present. Also loads the
   * tileset images the chunk declares. Returns null if the fetch fails or if the
   * same chunk is already mid-load (the caller should not race a second request).
   */
  async loadChunk(chunkId: string): Promise<MapChunk | null> {
    if (this.loadedChunks.has(chunkId)) {
      return this.loadedChunks.get(chunkId)!;
    }

    if (this.loading.has(chunkId)) return null;

    this.loading.add(chunkId);

    try {
      const response = await fetch(resolveAssetPath(`/maps/${chunkId}.json`));
      const chunk: MapChunk = await response.json();

      if (chunk.tilesets?.length) {
        await this.tilesets.ensureLoaded(chunk.tilesets);
      }

      this.loadedChunks.set(chunkId, chunk);
      return chunk;
    } catch {
      return null;
    } finally {
      this.loading.delete(chunkId);
    }
  }

  getChunk(chunkId: string): MapChunk | undefined {
    return this.loadedChunks.get(chunkId);
  }

  unloadChunk(chunkId: string) {
    this.loadedChunks.delete(chunkId);
    this.colliderCache.delete(chunkId);
    this.solidGridCache.delete(chunkId);
    this.subTileColliderCache.delete(chunkId);
  }

  /**
   * One AABB per solid tile, across every layer. Cached per chunk — collision
   * geometry is static, since destructible objects are interactables, not tiles.
   */
  getColliders(chunk: MapChunk): { x: number; y: number; width: number; height: number }[] {
    const cached = this.colliderCache.get(chunk.id);
    if (cached) return cached;

    const colliders: { x: number; y: number; width: number; height: number }[] = [];
    const { tileSize, width } = chunk;

    for (const layer of chunk.layers) {
      for (let i = 0; i < layer.data.length; i++) {
        const gid = layer.data[i];
        if (!this.tilesets.isSolid(gid)) continue;
        const col = i % width;
        const row = Math.floor(i / width);
        const box = this.tilesets.getTileCollider(gid);
        colliders.push({
          x: col * tileSize + (box?.x ?? 0),
          y: row * tileSize + (box?.y ?? 0),
          width: box?.width ?? tileSize,
          height: box?.height ?? tileSize,
        });
      }
    }

    this.colliderCache.set(chunk.id, colliders);
    return colliders;
  }

  /**
   * Flat width×height solidity grid (1 = blocked) for O(1) lookups by tile index.
   * Preferred over getColliders() for pathfinding and hitscan rays, which sample
   * single tiles rather than testing box overlap.
   */
  getSolidGrid(chunk: MapChunk): Uint8Array {
    const cached = this.solidGridCache.get(chunk.id);
    if (cached) return cached;

    const grid = new Uint8Array(chunk.width * chunk.height);
    const subTiles = new Map<number, TileCollider>();
    // Cells blocked across their whole footprint by at least one layer. Tracked
    // separately so a full-tile solid always wins over a sub-tile box on the same
    // cell, regardless of which layer is visited first.
    const fullTile = new Set<number>();
    let solidCount = 0;
    for (const layer of chunk.layers) {
      for (let i = 0; i < layer.data.length; i++) {
        const gid = layer.data[i];
        if (gid && this.tilesets.isSolid(gid)) {
          if (grid[i] !== 1) solidCount++;
          grid[i] = 1;
          const box = this.tilesets.getTileCollider(gid);
          if (box) {
            if (!fullTile.has(i)) subTiles.set(i, box);
          } else {
            fullTile.add(i);
            subTiles.delete(i);
          }
        }
      }
    }
    this.solidGridCache.set(chunk.id, grid);
    this.subTileColliderCache.set(chunk.id, subTiles);
    setChunkColliderTotal(solidCount);
    return grid;
  }

  /**
   * Solid tile colliders overlapping a world-pixel rect, reusing the cached solidity
   * grid as a broadphase. A map has ~500-700 solid tiles and both the player and every
   * enemy resolve collisions each frame, so handing the whole list to Physics costs
   * thousands of AABB tests per frame; a moving entity can only ever touch the handful
   * of tiles its swept box covers.
   *
   * Deliberately keyed to the query rect rather than to the player: enemies are
   * simulated well beyond the player's cull radius, and a player-centred collider cull
   * would let those enemies walk through walls.
   *
   * `out` is reused across calls to keep this allocation-free on the hot path — the
   * returned array is only valid until the next call with the same buffer.
   */
  getCollidersInRect(
    chunk: MapChunk,
    x: number,
    y: number,
    width: number,
    height: number,
    out: AABB[] = [],
  ): AABB[] {
    out.length = 0;
    const grid = this.getSolidGrid(chunk);
    const subTiles = this.subTileColliderCache.get(chunk.id);
    const { tileSize } = chunk;

    const startCol = Math.max(0, Math.floor(x / tileSize));
    const startRow = Math.max(0, Math.floor(y / tileSize));
    const endCol = Math.min(chunk.width - 1, Math.floor((x + width) / tileSize));
    const endRow = Math.min(chunk.height - 1, Math.floor((y + height) / tileSize));

    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const index = row * chunk.width + col;
        if (grid[index] !== 1) continue;
        const box = subTiles?.get(index);
        out.push({
          x: col * tileSize + (box?.x ?? 0),
          y: row * tileSize + (box?.y ?? 0),
          width: box?.width ?? tileSize,
          height: box?.height ?? tileSize,
        });
      }
    }
    reportColliderQuery(out.length);
    return out;
  }

  isTileSolid(gid: number): boolean {
    return this.tilesets.isSolid(gid);
  }

  /**
   * Draws a chunk's layers into two containers so dynamic ground-level effects
   * (e.g. molotov fire) can be inserted between them. The bottom-most layer is
   * the floor and goes into `groundContainer`; every layer above it (walls,
   * buildings, etc.) goes into `overContainer`, which is drawn on top.
   *
   * Draws the ENTIRE chunk with no culling. Currently unused — the game renders via
   * TileCullingSystem instead. Kept as the simple non-culled path for debugging.
   */
  buildChunk(groundContainer: Container, overContainer: Container, chunk: MapChunk) {
    chunk.layers.forEach((layer, index) => {
      this.buildTileLayer(index === 0 ? groundContainer : overContainer, layer.data, chunk);
    });
  }

  /** Draws solid-tile collider rects into `g` for debug visualization. */
  drawDebugColliders(g: Graphics, chunk: MapChunk) {
    g.clear();
    g.visible = debugRuntime.overlayEnabled;
    if (!debugRuntime.overlayEnabled) return;
    for (const c of this.getColliders(chunk)) {
      g.rect(c.x, c.y, c.width, c.height).stroke({ color: 0xffff00, width: 1, alpha: 0.5 });
    }
  }

  private buildTileLayer(container: Container, data: number[], chunk: MapChunk) {
    for (let i = 0; i < data.length; i++) {
      const tex = this.tilesets.getTexture(data[i]);
      if (!tex) continue;

      const col = i % chunk.width;
      const row = Math.floor(i / chunk.width);

      const sprite = new Sprite(tex);
      sprite.x = col * chunk.tileSize;
      sprite.y = row * chunk.tileSize;
      sprite.width = chunk.tileSize;
      sprite.height = chunk.tileSize;
      container.addChild(sprite);
    }
  }
}
