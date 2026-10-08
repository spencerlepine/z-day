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
 * Registry format (src/assets/sprites/tiles/ground/tilesets.json):
 *  - name: human-readable tileset label
 *  - image: absolute public path to the packed spritesheet PNG
 *  - tileWidth/tileHeight: pixel size of each tile
 *  - columns/rows: grid dimensions of the sheet
 *  - firstgid: first global ID this tileset owns
 *  - animations: optional. Some tiles play a short loop (water's ripples) whose frames
 *    live on a SEPARATE image, because a sheet's gid block is fixed by its neighbour's
 *    firstgid and frames would need gids nothing ever stores in a map. A map holds the
 *    tile's own gid — frame 0 — and `getAnimation` hands TileCullingSystem the rest.
 *  - colliders: per-GID collision, inline. `true` blocks the whole tile, a
 *    { x, y, width, height } box in tile-local pixels blocks only part of it, and an
 *    absent GID is walkable. This one field is all of collision — there is
 *    deliberately no separate solid-id list and no sheet-wide collider box, because
 *    with three fields it was possible to mark a tile solid in one and shape it in
 *    another and have them disagree.
 *
 * Walk-behind sprites:
 *  In this 3/4 view a wall, fence, or ledge shows its side face, so an entity standing
 *  north of it should be hidden by it — and an entity standing south of it must NOT be.
 *  Which of the two applies depends on where the entity is *this frame*, so it cannot be
 *  authored per tile. It is derived instead, from the collider, by `getDepthBaseline`.
 *
 *  This replaced an `overhead` / `overheadGids` / `walkBehind` flag trio that declared
 *  "draws above entities" statically per tile ID. A static flag can only ever be right
 *  from one side. It looked correct on buildings purely because a building's lower rows
 *  are `solid: true`, making the south side unreachable; walls enclose walkable floor,
 *  so both sides are reachable and the flag covered an entity standing inside the room.
 *
 * Object sheets (self-describing tilesets):
 *  - A large sprite (a vehicle, a wreck) or a nine-slice is too big for one tile, so it
 *    ships as a sheet sliced into a grid of tiles plus a sibling `<name>.json` that names
 *    every tile and marks which ones are solid. Those sheets live in `world/objects/` and
 *    are auto-discovered by the glob below, so dropping in a PNG + JSON pair is all that
 *    is needed — `world/ground/tilesets.json` stays reserved for hand-authored terrain.
 *  - Format: { name, image, tileWidth, tileHeight, size: {x, y}, firstgid,
 *    objects: { <object>: { position: {x, y}, size: {x, y},
 *    tiles: { <tile>: { gid, position: {x, y}, size: {x, y}, solid } } } } }
 *  - `position`/`size` on a tile are pixel offsets into the sheet; `size` on the
 *    object and the sheet is measured in tiles. Each tile's `solid` flag is flattened
 *    into a `colliders` rule, so no GID list needs maintaining by hand — a sliced
 *    object shapes its footprint mostly by choosing which whole cells block.
 *  - `solid` may also be a { x, y, width, height } box for the cases a whole cell is
 *    too coarse: a nine-slice fence or wall is one tile thick, so its side runs block
 *    a 5px vertical strip and its top run a 6px strip at the base. A box whose `y` is
 *    above 0 is also what makes a tile walk-behind — see `getDepthBaseline`.
 *  - `deck: true` on a tile makes it a walkable deck over water (a dock): the liquid tile
 *    under it in the same cell stops blocking — see `isDeck` / `MapSystem.getSolidGrid`.
 *  - `name`/`description` on a tile or object are documentation for humans and agents.
 *    Nothing reads them at runtime.
 */
import { Assets, Rectangle, Texture } from 'pixi.js';
import { resolveAssetPath } from '../../utils/assetPath';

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
 * How one tile blocks: `true` for its whole footprint, a box for part of it, or a LIST of
 * boxes for a footprint no single box can express. Anything not listed in `colliders`
 * doesn't block at all.
 *
 * The list exists for the wall autotile's step pieces and nothing else so far: a band that
 * arrives horizontally and turns north is an L, and the bounding box of an L blocks the
 * whole cell — which is both wider than the art and full height, so it also cancels the
 * walk-behind the straight runs have. Two boxes (the band's base strip, the arm's column)
 * are the shape itself.
 */
export type ColliderRule = true | TileCollider | TileCollider[];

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
   *     "1067": true,                                        // whole tile
   *     "1062": { "x": 0, "y": 8, "width": 16, "height": 8 }  // lower half only
   *   }
   *
   * A GID absent from the map is walkable, so a purely decorative sheet omits the
   * field entirely.
   */
  colliders?: Record<string, ColliderRule>;
  /**
   * The sheet paints a liquid surface (water). Its tiles still collide, so nothing walks
   * into them, but they are transparent to anything that travels *over* the surface —
   * bullets, sight lines, and thrown explosives. See `MapSystem.getProjectileSolidGrid`.
   *
   * A sheet-wide flag rather than per-GID, because a liquid sheet is liquid throughout.
   */
  liquid?: boolean;
  /**
   * Bullets pass through this sheet's solid tiles — trees, shrubs, rocks.
   * Walking, sight lines and thrown objects are unaffected. Sheet-wide like
   * `liquid`, because a tree sheet is trees throughout. See `MapSystem.getBulletSolidGrid`.
   */
  bulletCanPenetrate?: boolean;
  /** Gids a bullet passes through on a sheet that is not so throughout — see `ObjectDef.bulletCanPenetrate`. Object sheets only. */
  bulletGids?: number[];
  /** Gid -> compass index (`COMPASS8`) a bullet must head to pass a cliff tile — see `ObjectTileDef.bulletOutward`. */
  bulletOutward?: Record<string, number>;
  /** Gids of walkable decks (a dock) — see `ObjectTileDef.deck`. Object sheets only. */
  decks?: number[];
  /**
   * Tiles that animate. `image` is a frames sheet in this tileset's tile size, sliced
   * left-to-right, top-to-bottom; each `tiles` entry maps a GLOBAL id to its frame indices
   * on it, played at `frameDuration` seconds each. Written by tools/ground-tile-generator.
   */
  animations?: {
    image: string;
    frameDuration: number;
    tiles: Record<string, number[]>;
  };
}

/** A tile's animation, resolved to textures: what TileCullingSystem cycles a sprite through. */
export interface TileAnimation {
  frames: Texture[];
  frameDuration: number;
}

/**
 * One whole object from an object sheet, for a system that acts on the object as a unit (a bed
 * slept in) rather than tile by tile. Found by name or by the gid of its top-left tile.
 */
export interface SheetObject {
  /** Its key in the sheet JSON, e.g. `single-bed-vertical`. */
  name: string;
  /** The tileset it lives on — `ensureLoaded` it before `getObjectTexture`. */
  tileset: string;
  /** Size in tiles. */
  width: number;
  height: number;
  /** Top-left cell on the sheet, in tiles. */
  column: number;
  row: number;
}

/**
 * The eight compass points, y down; a cliff tile's `bulletOutward` names one, and a bullet's heading is
 * tested against its vector. The index is the code a bullet grid cell keeps (see `MapSystem.getBulletSolidGrid`).
 */
export const COMPASS8 = [
  { name: 'n', x: 0, y: -1 }, { name: 'ne', x: 1, y: -1 }, { name: 'e', x: 1, y: 0 }, { name: 'se', x: 1, y: 1 },
  { name: 's', x: 0, y: 1 }, { name: 'sw', x: -1, y: 1 }, { name: 'w', x: -1, y: 0 }, { name: 'nw', x: -1, y: -1 },
] as const;
export type Compass8 = (typeof COMPASS8)[number]['name'];

/** One sliced tile of a multi-tile object, as authored in an object sheet JSON. */
interface ObjectTileDef {
  gid: number;
  position: { x: number; y: number };
  size: { x: number; y: number };
  /**
   * `true` blocks the whole cell, `false` blocks nothing, and a box blocks part of it —
   * needed by the one-tile-thick nine-slice sheets, whose side and top runs cover only
   * a strip of their cell. A LIST of boxes covers an L-shaped footprint; see
   * `ColliderRule`.
   */
  solid: boolean | TileCollider | TileCollider[];
  /**
   * A walkable deck over water (a dock plank): a liquid tile in the same cell stops blocking and
   * stops reading as water. Only clears liquid — a wall or an object's collider still blocks.
   */
  deck?: boolean;
  /** This one tile lets a bullet through, on an object that is not so throughout — see `ObjectDef.bulletCanPenetrate`. */
  bulletCanPenetrate?: boolean;
  /**
   * A cliff, hard from outside but not from the plateau above it: the compass point it faces, away from the
   * raised ground. A bullet passes only heading that way (a positive dot with `COMPASS8`); anything else
   * stops on it. Absent means the tile blocks every bullet (unless `bulletCanPenetrate`).
   */
  bulletOutward?: Compass8;
  /** Documentation only — never read at runtime. */
  name?: string;
  description?: string;
}

interface ObjectDef {
  position: { x: number; y: number };
  size: { x: number; y: number };
  tiles: Record<string, ObjectTileDef>;
  /**
   * A bullet passes through this object's solid tiles — a ledge's edge pieces but not its
   * cliffs, which share a sheet with them. See `TilesetDef.bulletCanPenetrate`.
   */
  bulletCanPenetrate?: boolean;
  /** Documentation only — never read at runtime. */
  description?: string;
}

interface ObjectSheetDef {
  name: string;
  image: string;
  tileWidth: number;
  tileHeight: number;
  size: { x: number; y: number };
  firstgid: number;
  objects: Record<string, ObjectDef>;
  /** Copied onto the tileset — see `TilesetDef.bulletCanPenetrate`. */
  bulletCanPenetrate?: boolean;
  /** Documentation only — never read at runtime. */
  description?: string;
}

/**
 * Auto-discover object sheets in `world/objects/`.
 *
 * That folder also holds the interactable sprite ATLASES that SpriteAtlas reads, and the two
 * formats are not interchangeable — an atlas addresses art by frame name, an object sheet by
 * gid — so the glob is filtered by shape rather than by folder. Filtering by folder is what
 * makes a misfiled sheet a boot crash; filtering by shape makes it a no-op.
 *
 * A sheet may legitimately be BOTH: `building-and-door.json` declares `objects` and `frames`,
 * because its door pixels are placed as a tile by the map generator and drawn as an
 * interactable sprite by InteractableRegistry. So this test asks for `objects` + `firstgid`
 * and says nothing about `frames`.
 */
const OBJECT_SHEET_MODULES = import.meta.glob<{ default: ObjectSheetDef }>(
  [
    '/src/assets/sprites/tiles/objects/static/*.json',
    '/src/assets/sprites/tiles/objects/interactable/*.json',
  ],
  { eager: true }
);

/** An object sheet declares `objects` and a `firstgid`; a sprite atlas declares `frames`. */
function isObjectSheet(sheet: unknown): sheet is ObjectSheetDef {
  const candidate = sheet as ObjectSheetDef | null;
  return !!candidate && typeof candidate.firstgid === 'number' && !!candidate.objects;
}

/**
 * Flattens an object sheet into a TilesetDef, turning each tile's `solid` flag into a
 * collider rule. `solid: false` contributes nothing, so the tile stays walkable.
 *
 * Nothing here decides draw order. A tile that should be walk-behind says so by putting
 * its collider box at its base (`y > 0`), leaving standable space above it in the same
 * cell; `getDepthBaseline` reads that back. So the one authored fact — where this sprite
 * meets the ground — carries both its collision and its depth, and the two cannot
 * disagree.
 */
function objectSheetToTileset(sheet: ObjectSheetDef): TilesetDef {
  const colliders: Record<string, ColliderRule> = {};
  const decks: number[] = [];
  const bulletGids: number[] = [];
  const bulletOutward: Record<string, number> = {};

  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      if (tile.deck) decks.push(tile.gid);
      if (object.bulletCanPenetrate || tile.bulletCanPenetrate) bulletGids.push(tile.gid);
      if (tile.bulletOutward) bulletOutward[String(tile.gid)] = COMPASS8.findIndex((c) => c.name === tile.bulletOutward);
      if (tile.solid === true) {
        colliders[String(tile.gid)] = true;
      } else if (tile.solid) {
        colliders[String(tile.gid)] = tile.solid;
      }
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
    bulletCanPenetrate: sheet.bulletCanPenetrate,
    bulletGids,
    bulletOutward,
    decks,
  };
}

interface LoadedTileset extends TilesetDef {
  texture: Texture;
  tileCount: number;
  /**
   * GID -> collider box, or null when the tile blocks its whole footprint. Presence of
   * the key IS solidity, so `isSolid` and `getTileCollider` read one structure and
   * cannot disagree about whether a tile blocks.
   */
  colliderMap: Map<number, TileCollider[] | null>;
  deckSet: Set<number>;
  bulletSet: Set<number>;
  bulletOutwardMap: Map<number, number>;
}

export class TilesetSystem {
  private registry: TilesetDef[] = [];
  private loaded = new Map<string, LoadedTileset>();
  private loading = new Map<string, Promise<void>>();
  private textureCache = new Map<number, Texture>();
  private animations = new Map<number, TileAnimation>();
  /** Every sheet object, by the gid of its top-left tile and by name (first sheet wins a name). */
  private objectsByOrigin = new Map<number, SheetObject>();
  private objectsByName = new Map<string, SheetObject>();
  private objectTextureCache = new Map<SheetObject, Texture>();

  /**
   * Fetches tileset metadata but does NOT load any images. Object sheets discovered
   * by the glob above are appended, so they need no entry in `tilesets.json`.
   */
  async loadRegistry(registryPath: string): Promise<void> {
    const response = await fetch(resolveAssetPath(registryPath));
    const data: { tilesets: TilesetDef[] } = await response.json();

    const sheets = Object.values(OBJECT_SHEET_MODULES)
      .map((mod) => mod.default)
      .filter(isObjectSheet);
    for (const sheet of sheets) this.indexObjects(sheet);

    this.registry = [...data.tilesets, ...sheets.map(objectSheetToTileset)];
  }

  private indexObjects(sheet: ObjectSheetDef): void {
    for (const [name, object] of Object.entries(sheet.objects)) {
      const origin = Object.values(object.tiles).find((tile) =>
        tile.position.x === object.position.x * sheet.tileWidth
        && tile.position.y === object.position.y * sheet.tileHeight);
      if (!origin) continue;
      const entry: SheetObject = {
        name,
        tileset: sheet.name,
        width: object.size.x,
        height: object.size.y,
        column: object.position.x,
        row: object.position.y,
      };
      this.objectsByOrigin.set(origin.gid, entry);
      if (!this.objectsByName.has(name)) this.objectsByName.set(name, entry);
    }
  }

  /** The object whose top-left tile is `gid`, or null for any other tile. Needs no image loaded. */
  getObjectAtOrigin(gid: number): SheetObject | null {
    return this.objectsByOrigin.get(gid) ?? null;
  }

  getObjectByName(name: string): SheetObject | null {
    return this.objectsByName.get(name) ?? null;
  }

  /** The object's whole image, or null until its tileset is loaded. */
  getObjectTexture(object: SheetObject): Texture | null {
    const cached = this.objectTextureCache.get(object);
    if (cached) return cached;

    const ts = this.loaded.get(object.tileset);
    if (!ts) return null;

    const srcTileW = ts.texture.source.width / ts.columns;
    const srcTileH = ts.texture.source.height / ts.rows;
    const texture = new Texture({
      source: ts.texture.source,
      frame: new Rectangle(
        object.column * srcTileW,
        object.row * srcTileH,
        object.width * srcTileW,
        object.height * srcTileH,
      ),
    });
    this.objectTextureCache.set(object, texture);
    return texture;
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
    if (def.animations) await this.loadAnimations(def, def.animations);

    this.loaded.set(def.name, {
      ...def,
      texture,
      tileCount: def.columns * def.rows,
      colliderMap: new Map(
        Object.entries(def.colliders ?? {}).map(([gid, rule]) => [
          Number(gid),
          rule === true ? null : Array.isArray(rule) ? rule : [rule],
        ])
      ),
      deckSet: new Set(def.decks),
      bulletSet: new Set(def.bulletGids),
      bulletOutwardMap: new Map(Object.entries(def.bulletOutward ?? {}).map(([gid, i]) => [Number(gid), i])),
    });
    this.loading.delete(def.name);
  }

  private async loadAnimations(def: TilesetDef, anim: NonNullable<TilesetDef['animations']>): Promise<void> {
    const sheet: Texture = await Assets.load(resolveAssetPath(anim.image));
    sheet.source.scaleMode = 'nearest';
    const columns = Math.floor(sheet.source.width / def.tileWidth);
    const slice = (frame: number) => new Texture({
      source: sheet.source,
      frame: new Rectangle(
        (frame % columns) * def.tileWidth,
        Math.floor(frame / columns) * def.tileHeight,
        def.tileWidth,
        def.tileHeight,
      ),
    });
    for (const [gid, frames] of Object.entries(anim.tiles)) {
      this.animations.set(Number(gid), { frames: frames.map(slice), frameDuration: anim.frameDuration });
    }
  }

  /** The loop a tile plays, or null for a still tile. Only tilesets already loaded answer. */
  getAnimation(gid: number): TileAnimation | null {
    return this.animations.get(gid) ?? null;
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

  /** Name of the loaded tileset that owns a global id, or null for an empty or unknown id. */
  tilesetNameOf(gid: number): string | null {
    return this.gidToTileset(gid)?.name ?? null;
  }

  /** Whether a tile id blocks movement (collision is a per-tile property). */
  isSolid(gid: number): boolean {
    return this.gidToTileset(gid)?.colliderMap.has(gid) ?? false;
  }

  /**
   * Whether a tile id is a liquid surface — solid to walking, transparent to projectiles
   * and sight lines. See the `liquid` flag on the tileset definition.
   */
  isLiquid(gid: number): boolean {
    return this.gidToTileset(gid)?.liquid === true;
  }

  /** Whether a tile id is a walkable deck over water — see `ObjectTileDef.deck`. */
  isDeck(gid: number): boolean {
    return this.gidToTileset(gid)?.deckSet.has(gid) ?? false;
  }

  /** Whether a bullet passes through this tile — see `bulletCanPenetrate`. */
  isBulletPenetrable(gid: number): boolean {
    const tileset = this.gidToTileset(gid);
    return tileset?.bulletCanPenetrate === true || tileset?.bulletSet.has(gid) === true;
  }

  /** The `COMPASS8` index of the way a cliff tile faces, or -1 when it has no facing — see `ObjectTileDef.bulletOutward`. */
  getBulletOutward(gid: number): number {
    return this.gidToTileset(gid)?.bulletOutwardMap.get(gid) ?? -1;
  }

  /**
   * Where this tile meets the ground, in tile-local pixels — its depth-sort baseline —
   * or null for a tile that can never occlude an entity and so needs no sorting.
   *
   * An entity is drawn behind the tile when its feet are ABOVE this line and in front
   * when they are below, which is the whole of walk-behind. Because the line comes from
   * the collider, it is exactly the boundary the entity cannot cross, so the sprite
   * swaps over at the one position where the swap is invisible.
   *
   * Null in the two cases with no standable space inside the cell, where draw order is
   * therefore unobservable:
   *  - no collider — the tile is walkable, so an entity stands ON it and must be in
   *    front; leaving it unsorted keeps it in the normal below-entities container.
   *  - a collider covering the cell's full height (`y === 0`, including the whole-tile
   *    `true` rule) — nothing can stand inside it at all.
   *
   * So a tile opts into walk-behind by shrinking its collider to its base, e.g.
   * { x: 0, y: 10, width: 16, height: 6 } on a 16×16 wall: 6px blocks passage and the
   * 10px above it is the space to be occluded in. There is no separate flag to set, and
   * none to forget.
   *
   * With SEVERAL boxes the baseline is the lowest of the ones that leave space above
   * them — an L-shaped step piece is a band plus a full-height arm, and the band is
   * still where the wall meets the ground for the part of the cell an entity can enter.
   */
  getDepthBaseline(gid: number): number | null {
    const ts = this.gidToTileset(gid);
    if (!ts) return null;

    // Absent key = walkable; a null value = blocks the whole cell. Neither leaves
    // standable space, so neither is sorted.
    const boxes = ts.colliderMap.get(gid);
    if (boxes == null) return null;

    let baseline: number | null = null;
    for (const box of boxes) {
      if (box.y <= 0) continue;
      const bottom = box.y + box.height;
      if (baseline === null || bottom > baseline) baseline = bottom;
    }
    return baseline;
  }

  /**
   * Sub-tile collider boxes for a solid tile, in tile-local pixels, or null when the
   * tile blocks its whole footprint. Only meaningful for solid tiles — a walkable tile
   * also answers null, so callers must gate on `isSolid` first, as MapSystem does.
   *
   * Usually one box; a list only for a footprint one box cannot express (`ColliderRule`).
   */
  getTileColliders(gid: number): TileCollider[] | null {
    return this.gidToTileset(gid)?.colliderMap.get(gid) ?? null;
  }
}
