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
 * Lazy Loading:
 *  - loadRegistry() fetches the tileset metadata JSON but loads NO images.
 *  - ensureLoaded(names) loads only the specified tilesets' images on demand.
 *  - Map chunks declare which tilesets they use; MapSystem calls ensureLoaded()
 *    before rendering, so only the sheets needed for visible maps are fetched.
 *
 * Registry format (src/assets/sprites/world/map-tiles/tilesets.json):
 *  - name: human-readable tileset label
 *  - image: absolute public path to the packed spritesheet PNG
 *  - tileWidth/tileHeight: pixel size of each tile
 *  - columns/rows: grid dimensions of the sheet
 *  - firstgid: first global ID this tileset owns
 *  - solid: array of GLOBAL ids that block movement
 *
 * Object sheets (self-describing tilesets):
 *  - A large sprite (a vehicle, a wreck) is too big for one tile, so it ships as a
 *    sheet sliced into a grid of tiles plus a sibling `<name>.json` that names every
 *    tile and marks which ones are solid. Those sheets are auto-discovered by the
 *    glob below and appended to the registry, so dropping in a PNG + JSON pair is
 *    all that's needed — `tilesets.json` stays reserved for hand-authored terrain.
 *  - Format: { name, image, tileWidth, tileHeight, size: {x, y}, firstgid,
 *    objects: { <object>: { position: {x, y}, size: {x, y},
 *    tiles: { <tile>: { gid, position: {x, y}, size: {x, y}, solid } } } } }
 *  - `position`/`size` on a tile are pixel offsets into the sheet; `size` on the
 *    object and the sheet is measured in tiles. Collider tiles are derived from each
 *    tile's `solid` flag, so no GID list needs maintaining by hand.
 */
import { Assets, Rectangle, Texture } from 'pixi.js';
import { resolveAssetPath } from '../utils/assetPath';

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

/** One sliced tile of a multi-tile object, as authored in an object sheet JSON. */
interface ObjectTileDef {
  gid: number;
  position: { x: number; y: number };
  size: { x: number; y: number };
  solid: boolean;
}

interface ObjectDef {
  position: { x: number; y: number };
  size: { x: number; y: number };
  tiles: Record<string, ObjectTileDef>;
}

interface ObjectSheetDef {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  size: { x: number; y: number };
  firstgid: number;
  objects: Record<string, ObjectDef>;
}

// Auto-discover object sheets sitting alongside the terrain tilesets. `tilesets.json`
// is excluded — it is the hand-authored registry, not an object sheet.
const OBJECT_SHEET_MODULES = import.meta.glob<{ default: ObjectSheetDef }>(
  ['/src/assets/sprites/world/map-tiles/*.json', '!/src/assets/sprites/world/map-tiles/tilesets.json', '/src/assets/sprites/world/collidable-objects/*.json'],
  { eager: true }
);

/** Flattens an object sheet into a TilesetDef, deriving `solid` from per-tile flags. */
function objectSheetToTileset(sheet: ObjectSheetDef): TilesetDef {
  const solid: number[] = [];

  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      if (tile.solid) solid.push(tile.gid);
    }
  }

  return {
    name: sheet.name,
    image: sheet.image,
    tileWidth: sheet.tileWidth,
    tileHeight: sheet.tileHeight,
    columns: sheet.size.x,
    rows: sheet.size.y,
    firstgid: sheet.firstgid,
    solid,
  };
}

interface LoadedTileset extends TilesetDef {
  texture: Texture;
  tileCount: number;
  solidSet: Set<number>;
}

export class TilesetSystem {
  private registry: TilesetDef[] = [];
  private loaded = new Map<string, LoadedTileset>();
  private loading = new Map<string, Promise<void>>();
  private textureCache = new Map<number, Texture>();

  /**
   * Fetches tileset metadata but does NOT load any images. Object sheets discovered
   * by the glob above are appended, so they need no entry in `tilesets.json`.
   */
  async loadRegistry(registryPath: string): Promise<void> {
    const response = await fetch(resolveAssetPath(registryPath));
    const data: { tilesets: TilesetDef[] } = await response.json();

    const objectSheets = Object.values(OBJECT_SHEET_MODULES).map((mod) =>
      objectSheetToTileset(mod.default)
    );

    this.registry = [...data.tilesets, ...objectSheets];
  }

  /** Loads images for the named tilesets. Skips already-loaded sheets. */
  async ensureLoaded(names: string[]): Promise<void> {
    const pending: Promise<void>[] = [];

    for (const name of names) {
      if (this.loaded.has(name)) continue;

      if (this.loading.has(name)) {
        pending.push(this.loading.get(name)!);
        continue;
      }

      const def = this.registry.find((d) => d.name === name);
      if (!def) continue;

      const promise = this.loadOne(def);
      this.loading.set(name, promise);
      pending.push(promise);
    }

    await Promise.all(pending);
  }

  private async loadOne(def: TilesetDef): Promise<void> {
    const texture = await Assets.load(resolveAssetPath(def.image));
    texture.source.scaleMode = 'nearest';

    this.loaded.set(def.name, {
      ...def,
      texture,
      tileCount: def.columns * def.rows,
      solidSet: new Set(def.solid ?? []),
    });
    this.loading.delete(def.name);
  }

  /** Returns the loaded tileset that owns a given GID, or undefined. */
  private gidToTileset(gid: number): LoadedTileset | undefined {
    if (gid <= 0) return undefined;
    for (const ts of this.loaded.values()) {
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
    const srcTileW = ts.texture.source.width / ts.columns;
    const srcTileH = ts.texture.source.height / ts.rows;
    const sx = (local % ts.columns) * srcTileW;
    const sy = Math.floor(local / ts.columns) * srcTileH;

    const texture = new Texture({
      source: ts.texture.source,
      frame: new Rectangle(sx, sy, srcTileW, srcTileH),
    });

    this.textureCache.set(gid, texture);
    return texture;
  }

  /** Whether a tile id blocks movement (collision is a per-tile property). */
  isSolid(gid: number): boolean {
    if (gid <= 0) return false;
    for (const ts of this.loaded.values()) {
      if (gid >= ts.firstgid && gid < ts.firstgid + ts.tileCount) {
        return ts.solidSet.has(gid);
      }
    }
    return false;
  }
}
