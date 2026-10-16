/**
 * MapSystem — chunk-based map loading and tile management.
 *
 * Map Chunk Schema (stored in src/assets/maps/ as JSON):
 *  - id: unique chunk identifier matching filename
 *  - width/height: tile grid dimensions (columns x rows)
 *  - tileSize: pixel dimension of each square tile
 *  - tilesets: array of tileset names this chunk uses (drives lazy loading)
 *  - layers: ordered array of named tile layers, drawn bottom-to-top. Each layer
 *    is a flat array of global tile IDs (GIDs); 0 = empty.
 *
 * Layer model (see MapLayerName). Every generated overworld map has exactly these
 * six layers, in this order (indoor rooms omit the underlay):
 *
 *   1 ground-base     Grass, the full center tile only. Filled in every cell the
 *                     player can reach plus a margin past the perimeter wall, and
 *                     empty beyond that (the generator draws a shell, not a full
 *                     rectangle, so a room's world-map footprint is its silhouette).
 *                     This is what guarantees the player can never see through the
 *                     ground, so no layer above it needs an opaque fallback.
 *   1b ground-underlay Sand (small patches, the odd beach, the whole floor of a
 *                     desert) and forest floor (the whole floor of a forest). It sits
 *                     BENEATH the overlay, so a dirt, gravel or water edge drawn over it
 *                     shows that ground through its ragged border instead of grass —
 *                     which is what lets a beach meet the water, and gravel lie on a
 *                     desert, with no grass seam between.
 *   2 ground-overlay  Dirt / gravel / water blobs and paths. These tiles have
 *                     transparent ragged edges, so layer 1 shows through and the
 *                     material boundary reads as organic instead of stair-stepped.
 *                     Rendered into the GROUND container, not the wall one, so
 *                     ground-level effects still composite above it.
 *                     WATER IS THE ONE COLLIDING GROUND TILE: every tile of the
 *                     water sheet is listed `solid`, so water cannot be walked into.
 *                     That works precisely because collision is per-tile rather than
 *                     per-layer. Each of the 8 ragged edge tiles narrows its collider
 *                     to the half of the tile the water actually covers, via the
 *                     per-GID `tileColliders` map — the sheet-wide `tileCollider`
 *                     could not, being one box for all 15 tiles.
 *                     That collider is for WALKING ONLY: the sheet is flagged `liquid`, so
 *                     bullets, sight lines and thrown explosives pass over it — see
 *                     `getProjectileSolidGrid`. A `deck` tile (a dock) on any layer of the
 *                     same cell clears it: that cell is neither water nor blocked by it.
 *   3 ground-decor    Non-collider cosmetics (rocks, pebbles). Entities draw over.
 *   4 objects         Non-destructible tile colliders. Destructibles are NOT here
 *                     — they live in `interactables`, whose colliders are dynamic.
 *   5 structures      Static colliders: walls, fences, trees. Tiles with a collider
 *                     are depth-sorted against entities for walk-behind, via
 *                     `TilesetSystem.getDepthBaseline`.
 *
 * Layers 1-2 are the V2 replacement for a single `ground` layer whose material
 * transitions needed one opaque sheet per material PAIR. The generator keeps a
 * >= 1 tile grass gap between dirt, gravel and water, so the only transition that
 * ever occurs WITHIN the overlay is material-over-whatever-is-beneath. Sand is the
 * one material that has to touch the others, so it gets its own layer below them
 * rather than breaking that rule.
 *
 * A cell stores a single GID that references any tile in any tileset (see
 * TilesetSystem). Collision is NOT tied to a layer's name — it's a property of
 * the tile ID itself, resolved via TilesetSystem.isSolid across every layer. That
 * is deliberate: `getColliders` / `getSolidGrid` below walk every layer and
 * never look at a name, so adding a layer cannot silently drop collision.
 *
 * Chunk Loading Strategy:
 *  - Fetched via HTTP on demand, when the player walks through a door to a new map
 *  - Previously loaded chunks are cached in memory, as are their derived collider
 *    lists and solid grids, so revisiting a map costs nothing
 *  - Only tiles within the camera viewport are drawn (see TileCullingSystem)
 *  - Each chunk declares its tilesets; TilesetSystem.ensureLoaded() fetches
 *    only the images needed for that chunk (lazy per-map loading).
 *
 * Tile IDs resolve to spritesheet regions arithmetically via TilesetSystem —
 * there is no per-tile atlas JSON to maintain.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { AABB } from '../../components/Physics';
import { buildComponentGrid } from '../../components/Pathfinding';
import { reportColliderQuery, setChunkColliderTotal } from './ObjectCulling';
import { Difficulty } from '../../entities/actors/EnemyTypes';
import type { StorySceneId } from '../../entities/world/StoryScenes';
import { MapInteractable } from '../../entities/world/InteractableRegistry';
import {
	exitZonesOf,
	playableMask,
	transitionZonesOf,
} from '../../entities/world/MapTransition';
import type { MapMountedWeapon } from '../../entities/world/MountedWeaponRegistry';
import type { MapWorldEffect } from '../../entities/world/WorldEffectRegistry';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { COMPASS8, TileCollider, TilesetSystem } from './TilesetSystem';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { resolveAssetPath } from '../../utils/assetPath';
import { buildDevTestingWorld } from './DevTestingObjects';
import { OVERWORLD_MAP_ID, OverworldStream } from './OverworldStream';

/** The ground-tile sheet the generator paints under a whole forest (`Material.FOREST_FLOOR`). */
const FOREST_FLOOR_TILESET = 'forest-floor';

/**
 * The tile layers a map declares, in bottom-to-top draw order. These
 * strings are the `name` field in the map JSON and are what routes a layer to its
 * render container — see TileCullingSystem.setChunk. Kept in sync with `LayerName`
 * in .claude/tools/data/maps/generate-maps.mjs.
 */
export enum MapLayerName {
	GROUND_BASE = 'ground-base',
	GROUND_UNDERLAY = 'ground-underlay',
	GROUND_OVERLAY = 'ground-overlay',
	GROUND_DECOR = 'ground-decor',
	OBJECTS = 'objects',
	STRUCTURES = 'structures',
	/** Wall decals (posters, vents, grime), drawn over the `structures` tile in the same cell. */
	WALL_DECOR = 'wall-decor',
	/**
	 * What a shaped wall (.claude/tools/art/world/structures/interior-walls shapes) paints on the bare floor beside it — a bulge, a footing
	 * stone — one layer per side of the wall (south, west, east) so two walls' spills can share a cell. Not solid.
	 */
	WALL_SPILL = 'wall-spill',
	WALL_SPILL_W = 'wall-spill-w',
	WALL_SPILL_E = 'wall-spill-e',
}

/** A tile rectangle of a map: column, row, size. */
export interface Region {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A layer's tiles: a plain array from a map file, or the world-sized array the overworld streams into. */
export type TileData = number[] | Uint32Array;

export interface MapLayer {
	/** A MapLayerName; typed loosely because the value comes from JSON. */
	name: string;
	data: TileData;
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
	/**
	 * Interior room rather than an overworld chunk — the `*_room` maps behind a building door.
	 *
	 * MapOverlay must gate its zoom-out on this: an indoor map opens in MapView.ROOM and the ATTACK
	 * press must NOT escalate to MapView.WORLD, with the "Zoom In" hint suppressed. A room has no
	 * meaningful place in the world, which is also why `.claude/tools/data/maps/gen-minimap.mjs`
	 * leaves indoor maps out of the world minimap entirely.
	 *
	 * Defaults to false when absent, so overworld chunks need not declare it.
	 */
	indoor?: boolean;
	/**
	 * An indoor map's storey: 0 at ground level, +1 a floor up (an attic, a loft), -1 a floor down (a
	 * cellar, a bunker level, a mine). Written by the map generator from the room YAML's `entry` chain
	 * (`.claude/tools/data/maps` `lib/rooms/load.ts`); absent on the overworld and on older room maps.
	 */
	storey?: number;
	/**
	 * The overworld: one world-sized map whose layers `OverworldStream` fills chunk by chunk. A cell is
	 * solid until its chunk is written (`getSolidGrid`), and the derived grids are patched per region
	 * (`applyRegion`) rather than built once.
	 */
	streamed?: boolean;
	/**
	 * Pitch dark (the sewers): `VoidDarkness` blacks out all but a small circle around the player,
	 * widened by worn `_lightRadius` gear. Set by the map generator's `networks.<name>._void`.
	 */
	_void?: boolean;
	/** Cutscene to play once when this map is entered, before the location card appears. */
	cutscene?: StorySceneId;
	spawnX: number;
	spawnY: number;
	tilesets: string[];
	layers: MapLayer[];
	interactables?: MapInteractable[];
	/**
	 * The one boss standing on this map, or absent for the overwhelming majority of maps that
	 * have none. At most one per map by design — the boss health bar, the music override and the
	 * stat card all assume a single occupant.
	 */
	boss?: MapBoss;
	/** Enemies authored onto fixed tiles (swamp zombies in water); absent on most maps. */
	placedEnemies?: MapPlacedEnemy[];
	/** Per-map override of the wave roll its `difficulty` would pick; absent on most maps. */
	spawn?: MapSpawnOverride;
	/** Mounted guns standing on this map (`MountedWeaponSystem`); absent on most maps. */
	mountedWeapons?: MapMountedWeapon[];
	/** Ambient smoulders and steam (`WorldEffectSystem`); absent on a map with none. */
	effects?: MapWorldEffect[];
	/** The map's music track, in any weather. */
	ambientMusic?: string;
	/** The quiet looping bed under it, and the one-shot pool. Rain audio is global (`RAIN_AUDIO`). */
	ambientBed?: string;
	ambientSounds?: string[];
}

/**
 * An authored boss placement in a room: which boss type, where it stands, and the id its
 * defeated-forever flag and persisted health are stored under. The streamed overworld holds many
 * areas, so it carries none of these: each area names its own boss and zone instead
 * (`OverworldArea.boss`, from `content/data/maps/overworld.yaml`), keyed `<map id>_<boss id>`.
 *
 * This is the same precedent as `interactables` — authored per-map content that needs no
 * runtime plumbing beyond being read. It sits on the map rather than on the enemy type
 * because placement and behaviour are independent: `EnemyType.SAND_GOLEM_BOSS` says what a boss does,
 * this says which room it headlines.
 *
 * **It must be emitted by the map generator (`.claude/tools/data/maps`), not typed into a map
 * JSON.** The generator deletes and rewrites every generated map file, so a
 * hand-edited placement is lost on the next run.
 */
export interface MapBoss {
	/**
	 * Unique across every map — it keys `globalStore.defeatedBosses` and `globalStore.bossHealth`,
	 * the same way an interactable's id keys its open/looted state.
	 */
	id: string;
	/** An `EnemyType`; typed loosely because the value comes from JSON. */
	type: string;
	/** Tile coordinates, not pixels. */
	x: number;
	y: number;
}

/**
 * A static enemy on a fixed tile — a swamp lurker in the water. On the overworld the map generator
 * places them from a spawn table's `placement` (`.claude/tools/data/maps/lib/static-enemies.ts`, into
 * the manifest's `placedEnemies`), never typed into a map JSON; `EnemySystem.updateStatic` brings each
 * up near the player and puts it away again, and its kill is remembered for the table's `respawnDelay`.
 */
export interface MapPlacedEnemy {
	/** Unique across every map: `<tableId>_<x>_<y>` for a generated one. Keys its kill in `globalStore.staticEnemyKills`. */
	id: string;
	/** An `EnemyType`; typed loosely because the value comes from JSON. */
	type: string;
	/** Tile coordinates, not pixels. */
	x: number;
	y: number;
	/** The spawn table it was placed from, whose `placement.respawnDelay` keeps a kill dead. Absent = respawns with its map. */
	tableId?: string;
}

/**
 * Bends one map's waves away from its tier's defaults — a big room with a crowd, or a quiet room
 * holding two Revenants (`{ maxEnemies: 2, tier: Difficulty.NIGHTMARE }`). Set per area or interior
 * in the generator config (`spawn`), like `difficulty`, and not inherited by the rooms behind it.
 */
export interface MapSpawnOverride {
	/** Room-wide cap on live wave enemies, replacing the tier's `maxEnemies` (content/config/enemy-spawning.yaml) and the indoor area cap. */
	maxEnemies?: number;
	/** Tier whose enemy types and pacing the waves roll, in place of the map's `difficulty`. */
	tier?: Difficulty;
}

/** A bullet grid cell: 0 open, 1 blocks every bullet, `BULLET_FACING_BASE + i` a cliff facing `COMPASS8[i]`. */
export const BULLET_FACING_BASE = 2;

/** Whether a bullet heading (dirX, dirY) gets past a cliff cell of the given grid value. */
export function bulletPassesFacing(
	cell: number,
	dirX: number,
	dirY: number,
): boolean {
	const facing = COMPASS8[cell - BULLET_FACING_BASE];
	return facing !== undefined && facing.x * dirX + facing.y * dirY > 0.01;
}

/** Two layers' bullet cells stacked on one tile: either hard stays hard, and two different facings are hard. */
function mergeBulletCell(a: number, b: number): number {
	if (a === 1 || b === 1) return 1;
	if (a === 0) return b;
	if (b === 0) return a;
	return a === b ? a : 1;
}

export class MapSystem {
	private loadedChunks = new Map<string, MapChunk>();
	/** Per-chunk collider rects, derived from solid tiles on first request. */
	private colliderCache = new Map<
		string,
		{ x: number; y: number; width: number; height: number }[]
	>();
	/** Per-chunk flat solidity grid (1 = blocked), used by pathfinding and movement. */
	private solidGridCache = new Map<string, Uint8Array>();
	/**
	 * Per-chunk solidity grid with liquid-only cells cleared (1 = blocked), for anything
	 * that travels *over* a water surface — bullets, sight lines, thrown explosives.
	 */
	private projectileSolidGridCache = new Map<string, Uint8Array>();
	/** The same with penetrable (tree) cells cleared too, for bullets. */
	private bulletSolidGridCache = new Map<string, Uint8Array>();
	/** Per-chunk grid of liquid surface cells (1 = water), built with the solidity grid. */
	private liquidGridCache = new Map<string, Uint8Array>();
	/**
	 * Tile index -> sub-tile collider boxes, for the few tiles that block only part of
	 * their footprint (walk-behind walls, and the L-shaped wall step pieces, which need
	 * two). Absent index = blocks the whole tile. Built with the solidity grid, since both
	 * walk the same layers.
	 */
	private subTileColliderCache = new Map<string, Map<number, TileCollider[]>>();
	/**
	 * Per-chunk connected-component ids over *walking* solidity (`SOLID_COMPONENT` for a
	 * blocked cell), so AI can refuse a goal in another region before A* floods the map
	 * proving it unreachable. Static geometry only — dynamic colliders can only split a
	 * region further, which the search's expansion budget then catches.
	 */
	private componentGridCache = new Map<string, Int32Array>();
	/** Per chunk: `getPlayableMask`. Derived once from static data, like the grids above; never saved. */
	private playableMaskCache = new Map<string, Uint8Array>();
	/** Per chunk: `getExitBoxes`. */
	private exitBoxCache = new Map<string, readonly AABB[]>();
	/** Per chunk: `getForestMask`. */
	private forestMaskCache = new Map<string, Uint8Array>();
	private loading = new Map<string, Promise<MapChunk | null>>();
	private tilesets: TilesetSystem;
	/** Streams the overworld's chunks in around the player; `loadChunk('overworld')` starts it. */
	readonly overworld: OverworldStream;
	/** Called after a streamed chunk's tiles and grids are in, so the renderer can redraw that region. */
	onRegionLoaded: ((chunk: MapChunk, rect: Region) => void) | null = null;
	/** Solid tiles across the loaded part of each streamed chunk, for the debug counter. */
	private streamedSolids = new Map<string, number>();

	constructor(tilesets: TilesetSystem) {
		this.tilesets = tilesets;
		this.overworld = new OverworldStream(tilesets, (chunk, rect) => {
			this.applyRegion(chunk, rect);
			this.onRegionLoaded?.(chunk, rect);
		});
	}

	/**
	 * Loads a map by id, returning the cached copy if present. Also loads the
	 * tileset images the chunk declares. Returns null if the fetch fails. A second
	 * request for a map still loading waits on the first. The overworld comes back
	 * with no tiles in it; `streamAround` fills the part the player stands in.
	 */
	loadChunk(chunkId: string): Promise<MapChunk | null> {
		const loaded = this.loadedChunks.get(chunkId);
		if (loaded) return Promise.resolve(loaded);
		let pending = this.loading.get(chunkId);
		if (!pending) {
			pending = this.fetchChunk(chunkId).finally(() =>
				this.loading.delete(chunkId),
			);
			this.loading.set(chunkId, pending);
		}
		return pending;
	}

	private async fetchChunk(chunkId: string): Promise<MapChunk | null> {
		try {
			const chunk: MapChunk =
				chunkId === OVERWORLD_MAP_ID
					? await this.overworld.init()
					: chunkId === PLAY_TESTING_MAP_ID
						? buildDevTestingWorld()
						: await (
								await fetch(resolveAssetPath(`/maps/${chunkId}.json`))
							).json();

			if (chunk.tilesets?.length) {
				await this.tilesets.ensureLoaded(chunk.tilesets);
			}

			this.loadedChunks.set(chunkId, chunk);
			return chunk;
		} catch {
			return null;
		}
	}

	/** Loads the overworld chunks around a world tile and waits for them. Call before placing the player. */
	streamAround(tileX: number, tileY: number): Promise<void> {
		return this.overworld.loadAround(tileX, tileY);
	}

	getChunk(chunkId: string): MapChunk | undefined {
		return this.loadedChunks.get(chunkId);
	}

	/**
	 * One AABB per solid tile, across every layer. Cached per chunk — collision
	 * geometry is static, since destructible objects are interactables, not tiles.
	 */
	getColliders(
		chunk: MapChunk,
	): { x: number; y: number; width: number; height: number }[] {
		const cached = this.colliderCache.get(chunk.id);
		if (cached) return cached;

		const colliders: { x: number; y: number; width: number; height: number }[] =
			[];
		const { tileSize, width } = chunk;
		const deck = this.deckCells(chunk);

		for (const layer of chunk.layers) {
			for (let i = 0; i < layer.data.length; i++) {
				const gid = layer.data[i];
				if (
					!this.tilesets.isSolid(gid) ||
					(deck[i] === 1 && this.tilesets.isLiquid(gid))
				)
					continue;
				const col = i % width;
				const row = Math.floor(i / width);
				const boxes = this.tilesets.getTileColliders(gid);
				if (!boxes) {
					colliders.push({
						x: col * tileSize,
						y: row * tileSize,
						width: tileSize,
						height: tileSize,
					});
					continue;
				}
				for (const box of boxes) {
					colliders.push({
						x: col * tileSize + box.x,
						y: row * tileSize + box.y,
						width: box.width,
						height: box.height,
					});
				}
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

		const n = chunk.width * chunk.height;
		const grid = new Uint8Array(n);
		// Water blocks walking but not shooting, so solidity is derived twice in this one
		// walk: `grid` for movement, `projectileGrid` for anything that travels over the
		// surface. A cell holding both water and a wall stays blocked in both.
		const projectileGrid = new Uint8Array(n);
		// And a third time for a bullet, which also passes through penetrable sheets (trees).
		const bulletGrid = new Uint8Array(n);
		this.solidGridCache.set(chunk.id, grid);
		this.projectileSolidGridCache.set(chunk.id, projectileGrid);
		this.bulletSolidGridCache.set(chunk.id, bulletGrid);
		this.liquidGridCache.set(chunk.id, new Uint8Array(n));
		this.subTileColliderCache.set(chunk.id, new Map());
		if (chunk.streamed) {
			// Nothing is in yet: every cell blocks walking and shooting until its chunk lands.
			grid.fill(1);
			projectileGrid.fill(1);
			bulletGrid.fill(1);
			this.streamedSolids.set(chunk.id, 0);
		} else {
			setChunkColliderTotal(
				this.deriveRegion(chunk, {
					x: 0,
					y: 0,
					width: chunk.width,
					height: chunk.height,
				}),
			);
		}
		return grid;
	}

	/**
	 * A streamed chunk's tiles just landed in `rect`: derive that region's grids from them and drop what
	 * was derived whole (components, forest). Each region is applied once.
	 */
	applyRegion(chunk: MapChunk, rect: Region): void {
		this.getSolidGrid(chunk);
		const total =
			(this.streamedSolids.get(chunk.id) ?? 0) + this.deriveRegion(chunk, rect);
		this.streamedSolids.set(chunk.id, total);
		setChunkColliderTotal(total);
		this.componentGridCache.delete(chunk.id);
		const forest = this.forestMaskCache.get(chunk.id);
		if (forest) this.fillForestMask(chunk, forest, rect);
	}

	/**
	 * Derives the solidity, projectile, bullet and liquid grids and the sub-tile boxes over `rect` from the
	 * chunk's layers, cell by cell, replacing what was there. Returns the solid cells it found.
	 */
	private deriveRegion(chunk: MapChunk, rect: Region): number {
		const grid = this.solidGridCache.get(chunk.id)!;
		const projectileGrid = this.projectileSolidGridCache.get(chunk.id)!;
		const bulletGrid = this.bulletSolidGridCache.get(chunk.id)!;
		const liquidGrid = this.liquidGridCache.get(chunk.id)!;
		const subTiles = this.subTileColliderCache.get(chunk.id)!;
		let solidCount = 0;
		for (let row = rect.y; row < rect.y + rect.height; row++) {
			for (let col = rect.x; col < rect.x + rect.width; col++) {
				const i = row * chunk.width + col;
				grid[i] = projectileGrid[i] = bulletGrid[i] = liquidGrid[i] = 0;
				subTiles.delete(i);
				// A deck (a dock's planks) clears the water under it: walked on, and not water.
				const deck = chunk.layers.some(
					(l) => l.data[i] && this.tilesets.isDeck(l.data[i]),
				);
				// A cell blocked across its whole footprint by one layer stays so, whatever order the layers come in.
				let full = false;
				for (const layer of chunk.layers) {
					const gid = layer.data[i];
					if (!gid) continue;
					const liquid = this.tilesets.isLiquid(gid);
					if (deck && liquid) continue;
					if (liquid) liquidGrid[i] = 1;
					if (!this.tilesets.isSolid(gid)) continue;
					grid[i] = 1;
					if (!liquid) {
						projectileGrid[i] = 1;
						bulletGrid[i] = mergeBulletCell(
							bulletGrid[i],
							this.bulletCellOf(gid),
						);
					}
					const boxes = this.tilesets.getTileColliders(gid);
					if (boxes) {
						if (!full) subTiles.set(i, boxes);
					} else {
						full = true;
						subTiles.delete(i);
					}
				}
				solidCount += grid[i];
			}
		}
		return solidCount;
	}

	/** 1 for every cell holding a `deck` tile on any layer. Built only while listing every collider. */
	private deckCells(chunk: MapChunk): Uint8Array {
		const deck = new Uint8Array(chunk.width * chunk.height);
		for (const layer of chunk.layers) {
			for (let i = 0; i < layer.data.length; i++) {
				if (layer.data[i] && this.tilesets.isDeck(layer.data[i])) deck[i] = 1;
			}
		}
		return deck;
	}

	/**
	 * Like `getSolidGrid`, but water reads as open. Use this for anything that passes *over*
	 * a liquid surface rather than through it: hitscan rays, sight lines, and thrown
	 * explosives all clear a river the player cannot wade into — which is also what makes a
	 * zombie standing in the water shootable.
	 */
	getProjectileSolidGrid(chunk: MapChunk): Uint8Array {
		if (!this.projectileSolidGridCache.has(chunk.id)) this.getSolidGrid(chunk);
		return this.projectileSolidGridCache.get(chunk.id)!;
	}

	/** One tile's bullet cell: 0 for a penetrable one, a facing code for a cliff, 1 otherwise. */
	private bulletCellOf(gid: number): number {
		if (this.tilesets.isBulletPenetrable(gid)) return 0;
		const facing = this.tilesets.getBulletOutward(gid);
		return facing >= 0 ? BULLET_FACING_BASE + facing : 1;
	}

	/**
	 * Like `getProjectileSolidGrid`, for a bullet: tiles of a `bulletCanPenetrate`
	 * sheet (trees) read as open too. A cell holding a tree and a wall stays blocked. A cliff
	 * cell holds `BULLET_FACING_BASE` plus the `COMPASS8` index it faces: a bullet passes it only
	 * heading that way (see `bulletPassesFacing`), so it is hard from below but not from the top.
	 */
	getBulletSolidGrid(chunk: MapChunk): Uint8Array {
		if (!this.bulletSolidGridCache.has(chunk.id)) this.getSolidGrid(chunk);
		return this.bulletSolidGridCache.get(chunk.id)!;
	}

	/**
	 * The playable area: 1 for every tile walkable from the spawn without crossing one of the map's
	 * transitions (`playableMask` over `getSolidGrid`, every door, threshold and area exit a wall). A forest opening joins the
	 * walking region to the woods past its trigger, so this — not the spawn's component — is what
	 * spawns and wander / flee targets are held to. Built once per chunk, never persisted.
	 */
	getPlayableMask(chunk: MapChunk): Uint8Array {
		const cached = this.playableMaskCache.get(chunk.id);
		if (cached) return cached;
		// The overworld has no walls of its own to be inside of: all of it is playable. What is solid
		// (including chunks not in yet) is filtered by the callers' own solidity checks.
		if (chunk.streamed) {
			const all = new Uint8Array(chunk.width * chunk.height).fill(1);
			this.playableMaskCache.set(chunk.id, all);
			return all;
		}
		const solid = this.getSolidGrid(chunk);
		const mask = playableMask(
			chunk.width,
			chunk.height,
			{ x: chunk.spawnX, y: chunk.spawnY },
			(i) => solid[i] === 1,
			transitionZonesOf(chunk.interactables),
		);
		this.playableMaskCache.set(chunk.id, mask);
		return mask;
	}

	/** The map's exits (`exitZonesOf`) as pixel boxes — where a wandering actor leaves the map. */
	getExitBoxes(chunk: MapChunk): readonly AABB[] {
		const cached = this.exitBoxCache.get(chunk.id);
		if (cached) return cached;
		const boxes = exitZonesOf(chunk.interactables).map((z) => ({
			x: z.x * TILE_SIZE,
			y: z.y * TILE_SIZE,
			width: z.width * TILE_SIZE,
			height: z.height * TILE_SIZE,
		}));
		this.exitBoxCache.set(chunk.id, boxes);
		return boxes;
	}

	/**
	 * 1 for every tile whose `ground-underlay` is forest floor — the inside of a forest biome, as
	 * the generator painted it. Where wildlife that lives in the woods may spawn. Static, so cached.
	 */
	getForestMask(chunk: MapChunk): Uint8Array {
		const cached = this.forestMaskCache.get(chunk.id);
		if (cached) return cached;
		const mask = new Uint8Array(chunk.width * chunk.height);
		this.fillForestMask(chunk, mask, {
			x: 0,
			y: 0,
			width: chunk.width,
			height: chunk.height,
		});
		this.forestMaskCache.set(chunk.id, mask);
		return mask;
	}

	/** Writes `getForestMask`'s cells for `rect`. */
	private fillForestMask(
		chunk: MapChunk,
		mask: Uint8Array,
		rect: Region,
	): void {
		const underlay = chunk.layers.find(
			(l) => l.name === MapLayerName.GROUND_UNDERLAY,
		);
		if (!underlay) return;
		for (let row = rect.y; row < rect.y + rect.height; row++) {
			for (let col = rect.x; col < rect.x + rect.width; col++) {
				const i = row * chunk.width + col;
				mask[i] =
					this.tilesets.tilesetNameOf(underlay.data[i]) === FOREST_FLOOR_TILESET
						? 1
						: 0;
			}
		}
	}

	/**
	 * Flat width×height grid of connected-component ids over walking solidity — see
	 * `buildComponentGrid` / `sameComponent` in `components/Pathfinding`. Built once per chunk
	 * from `getSolidGrid`, so it is static like every other derived grid here.
	 */
	getComponentGrid(chunk: MapChunk): Int32Array {
		const cached = this.componentGridCache.get(chunk.id);
		if (cached) return cached;
		const solid = this.getSolidGrid(chunk);
		const width = chunk.width;
		const grid = buildComponentGrid(
			width,
			chunk.height,
			(col, row) => solid[row * width + col] === 1,
		);
		this.componentGridCache.set(chunk.id, grid);
		return grid;
	}

	/** Whether the tile at a column/row is a liquid surface. Out-of-bounds is not liquid. */
	isLiquidTile(chunk: MapChunk, col: number, row: number): boolean {
		if (col < 0 || row < 0 || col >= chunk.width || row >= chunk.height)
			return false;
		if (!this.liquidGridCache.has(chunk.id)) this.getSolidGrid(chunk);
		return this.liquidGridCache.get(chunk.id)![row * chunk.width + col] === 1;
	}

	/**
	 * Whether a world-pixel point is on the water surface itself, sub-tile accurate.
	 *
	 * The liquid grid is tile-granular, but the 8 ragged edge tiles are half shore: each
	 * narrows its collider box to the half the water actually covers. So the box, where one
	 * exists, is the true water footprint — a throwable landing on the dry half of an edge
	 * tile lands on the shore instead of sinking. A boxless liquid tile is water throughout.
	 */
	isLiquidAtPixel(chunk: MapChunk, x: number, y: number): boolean {
		const col = Math.floor(x / chunk.tileSize);
		const row = Math.floor(y / chunk.tileSize);
		if (!this.isLiquidTile(chunk, col, row)) return false;
		const i = row * chunk.width + col;
		for (const layer of chunk.layers) {
			const gid = layer.data[i];
			if (!gid || !this.tilesets.isLiquid(gid)) continue;
			const boxes = this.tilesets.getTileColliders(gid);
			if (!boxes) return true;
			const lx = x - col * chunk.tileSize;
			const ly = y - row * chunk.tileSize;
			for (const box of boxes) {
				if (
					lx >= box.x &&
					lx < box.x + box.width &&
					ly >= box.y &&
					ly < box.y + box.height
				) {
					return true;
				}
			}
		}
		return false;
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
		const endCol = Math.min(
			chunk.width - 1,
			Math.floor((x + width) / tileSize),
		);
		const endRow = Math.min(
			chunk.height - 1,
			Math.floor((y + height) / tileSize),
		);

		for (let row = startRow; row <= endRow; row++) {
			for (let col = startCol; col <= endCol; col++) {
				const index = row * chunk.width + col;
				if (grid[index] !== 1) continue;
				const boxes = subTiles?.get(index);
				if (!boxes) {
					out.push({
						x: col * tileSize,
						y: row * tileSize,
						width: tileSize,
						height: tileSize,
					});
					continue;
				}
				for (const box of boxes) {
					out.push({
						x: col * tileSize + box.x,
						y: row * tileSize + box.y,
						width: box.width,
						height: box.height,
					});
				}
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
	 * (e.g. molotov fire) can be inserted between them. Every ground layer goes into
	 * `groundContainer` — the overlay is still floor, it just isn't the bottom layer
	 * any more — and everything above goes into `overContainer`, drawn on top.
	 *
	 * Draws the ENTIRE chunk with no culling. Currently unused — the game renders via
	 * TileCullingSystem instead. Kept as the simple non-culled path for debugging.
	 */
	buildChunk(
		groundContainer: Container,
		overContainer: Container,
		chunk: MapChunk,
	) {
		const groundNames: string[] = [
			MapLayerName.GROUND_BASE,
			MapLayerName.GROUND_UNDERLAY,
			MapLayerName.GROUND_OVERLAY,
		];
		chunk.layers.forEach((layer) => {
			const container = groundNames.includes(layer.name)
				? groundContainer
				: overContainer;
			this.buildTileLayer(container, layer.data, chunk);
		});
	}

	/** Draws solid-tile collider rects into `g` for debug visualization. */
	drawDebugColliders(g: Graphics, chunk: MapChunk) {
		g.clear();
		g.visible = debugRuntime.overlayEnabled;
		if (!debugRuntime.overlayEnabled) return;
		for (const c of this.getColliders(chunk)) {
			g.rect(c.x, c.y, c.width, c.height).stroke({
				color: 0xffff00,
				width: 1,
				alpha: 0.5,
			});
		}
	}

	private buildTileLayer(
		container: Container,
		data: TileData,
		chunk: MapChunk,
	) {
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
