/**
 * TilesetSystem — resolves global tile IDs (GIDs) to spritesheet regions.
 *
 * Design: a tileset is a uniform grid of tiles packed into one image. Rather
 * than enumerating every tile in a JSON atlas, a tile's pixel region is computed
 * arithmetically from its ID. This is the same model the Tiled editor and most
 * 2D engines use, and it means adding a new floor/wall variant is just
 * referencing a different number in a map — no per-tile JSON authoring.
 *
 * GID scheme:
 *  - Each tileset declares a `firstgid` — the first global ID it owns.
 *  - A tileset with N tiles owns the contiguous range [firstgid, firstgid + N).
 *  - GID 0 is reserved for "empty" (no tile drawn).
 *  - GIDs are globally unique across all tilesets, so a single map cell only
 *    needs one number to unambiguously reference any tile in any sheet.
 *
 * Region math (per tileset):
 *    local = gid - firstgid
 *    sx = (local % columns) * tileWidth
 *    sy = floor(local / columns) * tileHeight
 *
 * Collision is a property of the tile ID (see `solid`), not of the map layer it
 * lives on — so a decorative rock on the ground layer can block movement while a
 * wall-textured background tile stays walkable.
 *
 * Registry format (src/assets/sprites/tilesets.json):
 *  - name: human-readable tileset label
 *  - image: absolute public path to the packed spritesheet PNG
 *  - tileWidth/tileHeight: pixel size of each tile
 *  - columns/rows: grid dimensions of the sheet
 *  - firstgid: first global ID this tileset owns
 *  - solid: array of GLOBAL ids that block movement
 *
 * IDEA/TODO: migrate map + tileset authoring to the Tiled map editor and consume
 * its `.tmj`/`.tsx` JSON export directly. Tiled gives a visual brush/stamp editor,
 * multiple layers, per-tile collision, and object layers (spawns/warps/triggers)
 * out of the box. This system's GID + firstgid model is intentionally
 * Tiled-compatible, so that migration would mostly be swapping the loader, not
 * the runtime resolution logic.
 */
import { Assets, Rectangle, Texture } from 'pixi.js';

interface TilesetDef {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  firstgid: number;
  solid?: number[];
}

interface LoadedTileset extends TilesetDef {
  texture: Texture;
  tileCount: number;
  solidSet: Set<number>;
}

export class TilesetSystem {
  private tilesets: LoadedTileset[] = [];
  private textureCache = new Map<number, Texture>();

  async load(registryPath: string): Promise<void> {
    const response = await fetch(registryPath);
    const data: { tilesets: TilesetDef[] } = await response.json();

    for (const def of data.tilesets) {
      const texture = await Assets.load(def.image);
      texture.source.scaleMode = 'nearest';

      this.tilesets.push({
        ...def,
        texture,
        tileCount: def.columns * def.rows,
        solidSet: new Set(def.solid ?? []),
      });
    }

    // Highest firstgid first, so gidToTileset can pick the owning set by finding
    // the first whose firstgid is <= the queried gid.
    this.tilesets.sort((a, b) => b.firstgid - a.firstgid);
  }

  /** Returns the tileset that owns a given global id, or undefined for gid 0 / out of range. */
  private gidToTileset(gid: number): LoadedTileset | undefined {
    if (gid <= 0) return undefined;
    for (const ts of this.tilesets) {
      if (gid >= ts.firstgid && gid < ts.firstgid + ts.tileCount) {
        return ts;
      }
    }
    return undefined;
  }

  /** Resolves a global id to a cropped texture region, or null if empty/unknown. */
  getTexture(gid: number): Texture | null {
    if (gid <= 0) return null;

    const cached = this.textureCache.get(gid);
    if (cached) return cached;

    const ts = this.gidToTileset(gid);
    if (!ts) return null;

    const local = gid - ts.firstgid;
    const sx = (local % ts.columns) * ts.tileWidth;
    const sy = Math.floor(local / ts.columns) * ts.tileHeight;

    const texture = new Texture({
      source: ts.texture.source,
      frame: new Rectangle(sx, sy, ts.tileWidth, ts.tileHeight),
    });

    this.textureCache.set(gid, texture);
    return texture;
  }

  /** Whether a tile id blocks movement (collision is a per-tile property). */
  isSolid(gid: number): boolean {
    const ts = this.gidToTileset(gid);
    return ts ? ts.solidSet.has(gid) : false;
  }
}
