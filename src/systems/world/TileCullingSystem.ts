/**
 * TileCullingSystem — draws only the tiles inside the camera view.
 *
 * A full map can be tens of thousands of tiles, far more than is worth handing to
 * the renderer. This keeps sprites for the visible rectangle only, recycling them
 * through a pool as the camera moves so scrolling allocates nothing.
 *
 * It also plays tile animations (`TilesetSystem.getAnimation` — water's ripples). Only the
 * sprites on screen are tracked, so an animated lake costs nothing until it is in view, and
 * `animate` is ticked by the caller rather than by `update`, which returns early whenever the
 * camera has not moved a tile.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE } from '../../constants';
import { TileAnimation, TilesetSystem } from './TilesetSystem';
import {
	MapChunk,
	MapLayer,
	MapLayerName,
	Region,
	TileData,
} from './MapSystem';
import { reportTileCounts } from './ObjectCulling';
import { Camera } from '../../components/Camera';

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

/** An on-screen animated tile: its loop, where in the loop it starts, and the frame it shows. */
interface AnimatedTile {
	anim: TileAnimation;
	/** Frames of offset into the loop, so neighbouring tiles don't change frame in lockstep. */
	phase: number;
	frame: number;
}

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
	data: TileData;
	activeSprites: Map<number, Sprite>;
	container: Container;
	/**
	 * Depth-sorted layer, shared with the entities. A tile goes here instead of
	 * `container` when it has a depth baseline (see `TilesetSystem.getDepthBaseline`), so
	 * an entity can be drawn either side of it depending on where its feet are. Sorting is
	 * a per-tile property rather than a per-layer one, so the target is chosen per sprite.
	 * Null when no sorted layer was supplied, in which case those tiles draw normally.
	 */
	sortedContainer: Container | null;
	/**
	 * Set on a wall-decor layer: the `structures` data it draws over. A decal takes its wall's depth
	 * baseline (plus a hair) so it sorts with the wall rather than under it.
	 */
	underData: TileData | null;
}

/** Which of setChunk's containers a layer draws into. */
enum LayerSlot {
	/** Floor. Ground-level effects are inserted above this, so every ground layer uses it. */
	GROUND = 'ground',
	/** Above the floor and behind entities. */
	DECOR = 'decor',
	/** Above entities' feet — walls and structures. */
	WALL = 'wall',
}

/** Layer name -> container slot. Every MapLayerName must appear here. */
const LAYER_CONTAINERS: Record<MapLayerName, LayerSlot> = {
	[MapLayerName.GROUND_BASE]: LayerSlot.GROUND,
	[MapLayerName.GROUND_UNDERLAY]: LayerSlot.GROUND,
	[MapLayerName.GROUND_OVERLAY]: LayerSlot.GROUND,
	[MapLayerName.GROUND_DECOR]: LayerSlot.DECOR,
	[MapLayerName.OBJECTS]: LayerSlot.WALL,
	[MapLayerName.STRUCTURES]: LayerSlot.WALL,
	// After `structures` in the chunk's layer order, so it draws over the wall in the same container.
	[MapLayerName.WALL_DECOR]: LayerSlot.WALL,
	// On the floor in front of a wall, under furniture and entities.
	[MapLayerName.WALL_SPILL]: LayerSlot.DECOR,
	[MapLayerName.WALL_SPILL_W]: LayerSlot.DECOR,
	[MapLayerName.WALL_SPILL_E]: LayerSlot.DECOR,
};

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
	private lastRect: VisibleRect = {
		startCol: -1,
		startRow: -1,
		endCol: -1,
		endRow: -1,
	};
	/** Non-empty tile count for the bound chunk; -1 until counted lazily. */
	private totalTiles = -1;
	/** Every on-screen sprite with an animation. Entries leave with their sprite (`releaseSprite`). */
	private animated = new Map<Sprite, AnimatedTile>();
	/** Seconds of animation played, from `animate`. */
	private clock = 0;

	constructor(tilesets: TilesetSystem) {
		this.tilesets = tilesets;
	}

	/**
	 * Binds a chunk for culling, routing each layer to a container by NAME (see
	 * LAYER_CONTAINERS) rather than by index, so reordering or inserting a layer
	 * cannot silently misfile it.
	 *
	 * Every ground layer goes into `groundContainer`, so ground-level effects (molotov
	 * fire, explosions) still composite above all of the floor. In particular
	 * `ground-overlay` is floor, not scenery — putting it in `wallContainer` would
	 * draw dirt and water on top of those effects.
	 *
	 * `sortedContainer` is the layer the entities also draw into, and receives any tile
	 * with a depth baseline — walls, fences, ledges. Those are y-sorted against the
	 * entities rather than being unconditionally above or below them.
	 */
	setChunk(
		chunk: MapChunk,
		groundContainer: Container,
		wallContainer: Container,
		decorationsContainer?: Container,
		sortedContainer?: Container,
	): void {
		this.clear();
		this.tileSize = chunk.tileSize;
		this.chunkWidth = chunk.width;
		this.chunkHeight = chunk.height;

		// `decorationsContainer` is optional; decor falls back to the wall container so
		// it still renders (just without its own draw slot) when one isn't supplied.
		const containerForSlot: Record<LayerSlot, Container> = {
			[LayerSlot.GROUND]: groundContainer,
			[LayerSlot.DECOR]: decorationsContainer ?? wallContainer,
			[LayerSlot.WALL]: wallContainer,
		};

		this.layers = chunk.layers.map((layer: MapLayer) => ({
			data: layer.data,
			activeSprites: new Map<number, Sprite>(),
			// An unrecognized layer name is treated as scenery rather than dropped.
			container:
				containerForSlot[
					LAYER_CONTAINERS[layer.name as MapLayerName] ?? LayerSlot.WALL
				],
			sortedContainer: sortedContainer ?? null,
			underData:
				layer.name === MapLayerName.WALL_DECOR
					? (chunk.layers.find((l) => l.name === MapLayerName.STRUCTURES)
							?.data ?? null)
					: null,
		}));

		this.pool.prewarm(
			Math.ceil(PREWARM_VIEWPORT_TILES * this.layers.length * PREWARM_HEADROOM),
		);

		this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
		this.totalTiles = -1;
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
		this.reportCounts(rect);
	}

	/**
	 * Publishes live sprite counts to the debug HUD. `visible` is what's actually in the
	 * display list; `total` is every non-empty tile in the chunk. When the viewport grows
	 * past the chunk (large window, or browser zoom shrinking CSS pixels) these converge
	 * legitimately — the whole map really is on screen.
	 */
	private reportCounts(rect: VisibleRect): void {
		let visible = 0;
		for (const layer of this.layers) visible += layer.activeSprites.size;

		if (this.totalTiles < 0) {
			this.totalTiles = 0;
			for (const layer of this.layers) {
				for (const gid of layer.data) if (gid) this.totalTiles++;
			}
		}

		const cols = rect.endCol - rect.startCol + 1;
		const rows = rect.endRow - rect.startRow + 1;
		reportTileCounts(visible, this.totalTiles, cols, rows);
	}

	/**
	 * Redraws the visible tiles after a streamed chunk wrote into `region` (tile units), if it lies in view.
	 * Sprites are placed only for tiles that were non-empty when they scrolled in, so the ones already
	 * on screen over that region must be rebuilt.
	 */
	refresh(region: Region): void {
		const r = this.lastRect;
		if (
			region.x > r.endCol ||
			region.y > r.endRow ||
			region.x + region.width <= r.startCol ||
			region.y + region.height <= r.startRow
		)
			return;
		for (const layer of this.layers) {
			for (const sprite of layer.activeSprites.values())
				this.releaseSprite(sprite);
			layer.activeSprites.clear();
		}
		this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
	}

	clear(): void {
		for (const layer of this.layers) {
			for (const sprite of layer.activeSprites.values()) {
				this.releaseSprite(sprite);
			}
			layer.activeSprites.clear();
		}
		this.layers = [];
		this.lastRect = { startCol: -1, startRow: -1, endCol: -1, endRow: -1 };
	}

	private computeVisibleRect(camera: Camera): VisibleRect {
		const startCol = Math.max(
			0,
			Math.floor(camera.x / this.tileSize) - CULL_MARGIN,
		);
		const startRow = Math.max(
			0,
			Math.floor(camera.y / this.tileSize) - CULL_MARGIN,
		);
		const endCol = Math.min(
			this.chunkWidth - 1,
			Math.ceil((camera.x + camera.viewportWidth) / this.tileSize) +
				CULL_MARGIN,
		);
		const endRow = Math.min(
			this.chunkHeight - 1,
			Math.ceil((camera.y + camera.viewportHeight) / this.tileSize) +
				CULL_MARGIN,
		);
		return { startCol, startRow, endCol, endRow };
	}

	/**
	 * Reconciles one layer's sprites against the new visible rect: releases sprites
	 * that scrolled out of view, then fills in newly exposed tiles. A negative
	 * `prev.startCol` marks a fresh chunk, which needs a full build instead.
	 */
	private updateLayer(
		layer: CulledTileLayer,
		prev: VisibleRect,
		next: VisibleRect,
	): void {
		if (prev.startCol < 0) {
			this.fullBuild(layer, next);
			return;
		}

		for (const [index, sprite] of layer.activeSprites) {
			const col = index % this.chunkWidth;
			const row = Math.floor(index / this.chunkWidth);
			if (
				col < next.startCol ||
				col > next.endCol ||
				row < next.startRow ||
				row > next.endRow
			) {
				this.releaseSprite(sprite);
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

				this.placeSprite(layer, index, col, row, tex, gid);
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

				this.placeSprite(layer, index, col, row, tex, gid);
			}
		}
	}

	/**
	 * Advances every on-screen tile animation by `dt` seconds. Called beside the lighting clock, so
	 * whatever freezes that (menus, cutscenes, transitions) freezes the water too.
	 */
	animate(dt: number): void {
		this.clock += dt;
		for (const [sprite, tile] of this.animated) this.showFrame(sprite, tile);
	}

	private showFrame(sprite: Sprite, tile: AnimatedTile): void {
		const { frames, frameDuration } = tile.anim;
		const frame =
			Math.floor(this.clock / frameDuration + tile.phase) % frames.length;
		if (frame === tile.frame) return;
		tile.frame = frame;
		sprite.texture = frames[frame];
	}

	private releaseSprite(sprite: Sprite): void {
		this.animated.delete(sprite);
		this.pool.release(sprite);
	}

	private placeSprite(
		layer: CulledTileLayer,
		index: number,
		col: number,
		row: number,
		tex: Texture,
		gid: number,
	): void {
		const sprite = this.pool.acquire();
		sprite.texture = tex;
		const anim = this.tilesets.getAnimation(gid);
		if (anim) {
			// A fixed fractional offset hashed from the cell, so a tile keeps its place in the loop
			// when it scrolls out and back in, and the frames ripple across the water unevenly.
			const tile = {
				anim,
				phase:
					((Math.imul(index, 0x9e3779b1) >>> 0) / 4294967296) *
					anim.frames.length,
				frame: -1,
			};
			this.animated.set(sprite, tile);
			this.showFrame(sprite, tile);
		}
		sprite.x = col * this.tileSize;
		sprite.y = row * this.tileSize;
		sprite.width = this.tileSize;
		sprite.height = this.tileSize;

		// Baseline is tile-local, so lift it into world space. Entities in the sorted layer
		// key off their feet in the same units, which is what makes the comparison work.
		// Assigned unconditionally because sprites come from a pool and would otherwise
		// inherit the zIndex of whatever tile used them last.
		const baseline = layer.sortedContainer
			? this.tilesets.getDepthBaseline(layer.underData?.[index] ?? gid)
			: null;
		sprite.zIndex =
			baseline === null
				? 0
				: row * this.tileSize + baseline + (layer.underData ? 0.5 : 0);

		const target = baseline === null ? layer.container : layer.sortedContainer!;
		target.addChild(sprite);
		layer.activeSprites.set(index, sprite);
	}
}
