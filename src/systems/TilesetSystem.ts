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
 * Collision is a property of the tile ID (see `colliders`), not of the map layer it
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
 *  - colliders: per-GID collision, inline. `true` blocks the whole tile, a
 *    { x, y, width, height } box in tile-local pixels blocks only part of it, and an
 *    absent GID is walkable. This one field is all of collision — there is
 *    deliberately no separate solid-id list and no sheet-wide collider box, because
 *    with three fields it was possible to mark a tile solid in one and shape it in
 *    another and have them disagree.
 *  - overhead: draw above entities so they can walk behind the sprite (optional)
 *
 * Walk-behind sprites (overhead tiles):
 *  In this 3/4 view a wall, fence, or vehicle shows its side face, so an entity
 *  standing north of it should be hidden by it. Overhead tiles are moved to a
 *  container drawn above entities. Two ways to flag them, both per-tile:
 *   - `overhead: true` on a tileset — every tile in the sheet (e.g. wall-overhead),
 *     usually paired with a `colliders` box shrinking the blocking region to the
 *     sprite's base: { x: 0, y: 10, width: 16, height: 6 } on a 16×16 wall blocks
 *     horizontal passage while leaving the upper 10px walk-behind space open.
 *   - `overheadGids: [...]` — individual GIDs. Object sheets populate this
 *     automatically for each multi-row object's top row, and those GIDs are left out
 *     of `colliders` so entities can stand where they draw.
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
 *    object and the sheet is measured in tiles. Each tile's `solid` flag is flattened
 *    into a whole-tile `colliders` rule, so no GID list needs maintaining by hand — a
 *    sliced object shapes its footprint by choosing which cells block, and so never
 *    needs a sub-tile box.
 */
import { Assets, Rectangle, Texture } from 'pixi.js';
import { resolveAssetPath } from '../utils/assetPath';

/**
 * Collider box for a tile, in tile-local pixels. Lets a sprite that draws at full
 * tile size block only part of its footprint — see `overhead` below.
 */
export interface TileCollider {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How one tile blocks: `true` for its whole footprint, or a box for part of it.
 * Anything not listed in `colliders` doesn't block at all.
 */
export type ColliderRule = true | TileCollider;

interface TilesetDef {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  firstgid: number;
  /**
   * The sheet's collision, declared inline per tile and keyed by GLOBAL id (keys are
   * strings because they come from JSON). This is the ONLY place collision is
   * declared — both whether a tile blocks and, when it doesn't block its whole 16×16
   * cell, the exact box:
   *
   *   "colliders": {
   *     "4067": true,                                        // whole tile
   *     "4062": { "x": 0, "y": 8, "width": 16, "height": 8 }  // lower half only
   *   }
   *
   * A GID absent from the map is walkable, so a purely decorative sheet omits the
   * field entirely.
   */
  colliders?: Record<string, ColliderRule>;
  /**
   * Draws above entities instead of below them, so the player can walk behind the
   * sprite. Pair with `tileCollider` to keep the blocking region at the sprite's
   * base — otherwise the player is blocked by the very area they should pass behind.
   *
   * Applies to every tile in the sheet; use `overheadGids` to flag individual tiles.
   */
  overhead?: boolean;
  /**
   * GLOBAL ids that are walk-behind, for sheets where only some tiles qualify (e.g.
   * the top row of a vehicle). Same per-tile model as `solid`.
   */
  overheadGids?: number[];
}

/** One sliced tile of a multi-tile object, as authored in an object sheet JSON. */
interface ObjectTileDef {
  gid: number;
  position: { x: number; y: number };
  size: { x: number; y: number };
  solid: boolean;
  /**
   * Forces walk-behind on or off for this tile. Omit to let the sheet's top row be
   * detected automatically (see objectSheetToTileset).
   */
  walkBehind?: boolean;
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

/** Trailing `-<col>-<row>` of an object tile key, e.g. `humvee-south-2-1` -> row 1. */
function parseTileRow(key: string): number {
  const row = Number(key.slice(key.lastIndexOf('-') + 1));
  return Number.isFinite(row) ? row : -1;
}

/**
 * Flattens an object sheet into a TilesetDef, deriving `solid` and walk-behind from
 * per-tile flags.
 *
 * Walk-behind defaults to the object's TOP ROW: in this 3/4 view the upper tiles of a
 * vehicle or wreck are its far side, so an entity standing north of it should pass
 * behind them. Multi-row objects only — a 1-row object is all base, and making it
 * overhead would let entities walk through it invisibly. A tile's explicit
 * `walkBehind` always wins, so odd-shaped sprites can opt in or out per tile.
 *
 * A walk-behind tile is also dropped from `solid`: the entity has to be able to stand
 * where that tile draws, or it can never be occluded by it. The rows beneath stay
 * solid, so the object still blocks passage through its base.
 */
function objectSheetToTileset(sheet: ObjectSheetDef): TilesetDef {
  const colliders: Record<string, ColliderRule> = {};
  const overheadGids: number[] = [];

  for (const object of Object.values(sheet.objects)) {
    const entries = Object.entries(object.tiles);
    const isMultiRow = object.size.y > 1;

    for (const [key, tile] of entries) {
      const walkBehind = tile.walkBehind ?? (isMultiRow && parseTileRow(key) === 0);
      // A sliced object shapes its footprint by choosing which whole cells block, so
      // it only ever needs the `true` rule — never a sub-tile box.
      if (walkBehind) overheadGids.push(tile.gid);
      else if (tile.solid) colliders[String(tile.gid)] = true;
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
    colliders,
    overheadGids,
  };
}

interface LoadedTileset extends TilesetDef {
  texture: Texture;
  tileCount: number;
  overheadSet: Set<number>;
  /**
   * GID -> collider box, or null when the tile blocks its whole footprint. Presence of
   * the key IS solidity, so `isSolid` and `getTileCollider` read one structure and
   * cannot disagree about whether a tile blocks.
   */
  colliderMap: Map<number, TileCollider | null>;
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
      overheadSet: new Set(def.overheadGids ?? []),
      colliderMap: new Map(
        Object.entries(def.colliders ?? {}).map(([gid, rule]) => [
          Number(gid),
          rule === true ? null : rule,
        ])
      ),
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
    return this.gidToTileset(gid)?.colliderMap.has(gid) ?? false;
  }

  /**
   * Whether a tile draws above entities, letting them walk behind it. Used by the
   * tile renderer to pick a container; has no effect on collision.
   *
   * True when the whole sheet is flagged `overhead`, or when this specific GID is
   * listed in `overheadGids` (e.g. the top row of a vehicle).
   */
  isOverhead(gid: number): boolean {
    const ts = this.gidToTileset(gid);
    if (!ts) return false;
    return ts.overhead === true || ts.overheadSet.has(gid);
  }

  /**
   * Sub-tile collider box for a solid tile, in tile-local pixels, or null when the
   * tile blocks its whole footprint. Only meaningful for solid tiles — a walkable tile
   * also answers null, so callers must gate on `isSolid` first, as MapSystem does.
   */
  getTileCollider(gid: number): TileCollider | null {
    return this.gidToTileset(gid)?.colliderMap.get(gid) ?? null;
  }
}
