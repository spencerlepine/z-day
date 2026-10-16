/**
 * OverworldStream — the overworld as one world-sized map whose tiles arrive in grid chunks.
 *
 * `maps/overworld/manifest.json` (written by .claude/tools/data/maps/lib/chunks.ts) describes the world:
 * its size, the areas on it, and for each chunk the tile sheets it draws from. `init` turns that into one
 * `MapChunk` (id `overworld`) with zero-filled layers; the rest of the game indexes it like any other map.
 * Chunks are then fetched into those layers as the player nears them:
 *
 *   - sheets: the chunks within SHEET_RING of the player have their tile sheets loaded (`ensureLoaded`
 *     is idempotent), so a chunk's art is in memory long before it is needed;
 *   - tiles: the chunks within LOAD_RING are fetched, wait for their sheets (a gid resolves to a tile
 *     only once its sheet is loaded, and collision comes from that), then written in.
 *
 * Until a chunk is written its cells are solid (`MapSystem.getSolidGrid`), so nothing walks into blank terrain.
 */
import type { Difficulty } from '../../entities/world/Difficulty';
import type { MapInteractable } from '../../entities/world/InteractableRegistry';
import { resolveAssetPath } from '../../utils/assetPath';
import type { MapChunk, MapPlacedEnemy } from './MapSystem';
import type { TilesetSystem } from './TilesetSystem';

export const OVERWORLD_MAP_ID = 'overworld';

/** Chunks (Chebyshev distance from the player's) whose tiles are loaded. One ring is a chunk-width of margin. */
const LOAD_RING = 1;
/** Chunks whose tile sheets are loaded: a ring ahead of the tiles. */
const SHEET_RING = 2;
/** Chunk fetches in flight at once. */
const MAX_IN_FLIGHT = 4;

/** An area on the world map, in world-local tiles. */
export interface OverworldArea {
	id: string;
	name: string;
	rect: { x: number; y: number; width: number; height: number };
	difficulty: Difficulty;
	ambientMusic: string;
	/**
	 * The area's one boss (`content/data/maps/overworld.yaml` `boss`), if it has one: `id` keys its
	 * saved health and defeat (`<map id>_<boss id>`), `type` is its bosses entry, `zone` the circle it
	 * stands in. `EnemySystem` brings it up when the player comes near.
	 */
	boss?: {
		id: string;
		type: string;
		zone: { x: number; y: number; radius: number };
	};
}

interface Manifest {
	id: string;
	origin: { x: number; y: number };
	width: number;
	height: number;
	tileSize: number;
	chunkSize: number;
	layers: string[];
	spawnX: number;
	spawnY: number;
	/** Tiles per biome cell side; `biomeGrid` is run-length `[index into biomes, run, ...]`, row by row. */
	biomeCell: number;
	biomes: string[];
	biomeGrid: number[];
	chunks: { cx: number; cy: number; tilesets: string[] }[];
	areas: OverworldArea[];
	interactables: MapInteractable[];
	/** Static enemies the generator placed from the spawn tables, in world-local tiles. */
	placedEnemies: MapPlacedEnemy[];
}

interface ChunkFile {
	cx: number;
	cy: number;
	width: number;
	height: number;
	layers: { name: string; rle: number[] }[];
}

/** Expands `[value, run, ...]` pairs into the flat array they describe. */
function decodeRuns(runs: number[]): Uint8Array {
	let total = 0;
	for (let i = 1; i < runs.length; i += 2) total += runs[i];
	const out = new Uint8Array(total);
	let at = 0;
	for (let i = 0; i < runs.length; i += 2) {
		out.fill(runs[i], at, at + runs[i + 1]);
		at += runs[i + 1];
	}
	return out;
}

/** Writes a chunk file's run-length encoded layers (`[gid, run, ...]`) into the world's layer arrays. */
function writeChunk(file: ChunkFile, chunk: MapChunk, chunkSize: number): void {
	const x0 = file.cx * chunkSize;
	const y0 = file.cy * chunkSize;
	for (const src of file.layers) {
		const dst = chunk.layers.find((l) => l.name === src.name)!
			.data as Uint32Array;
		let at = 0;
		for (let i = 0; i < src.rle.length; i += 2) {
			const gid = src.rle[i];
			for (let end = at + src.rle[i + 1]; at < end; at++) {
				dst[
					(y0 + Math.floor(at / file.width)) * chunk.width +
						x0 +
						(at % file.width)
				] = gid;
			}
		}
	}
}

export class OverworldStream {
	private manifest: Manifest | null = null;
	/** `manifest.biomeGrid` expanded to one biome index per cell, on first lookup. */
	private biomeCells: Uint8Array | null = null;
	private chunk: MapChunk | null = null;
	private starting: Promise<MapChunk> | null = null;
	private cols = 0;
	/** Chunk index -> its load, until it lands. */
	private inFlight = new Map<number, Promise<void>>();
	private loaded = new Set<number>();
	private failed = new Set<number>();
	/** Index of the chunk the player was last in, to skip re-planning while they stay in it. */
	private lastChunk = -1;

	constructor(
		private tilesets: TilesetSystem,
		/** Called with the world-local tile rect each chunk just filled. */
		private onLoaded: (
			chunk: MapChunk,
			rect: { x: number; y: number; width: number; height: number },
		) => void,
	) {}

	get areas(): readonly OverworldArea[] {
		return this.manifest?.areas ?? [];
	}

	/** The world-sized map, with no tiles written yet. Fetches the manifest once. */
	init(): Promise<MapChunk> {
		return (this.starting ??= this.start());
	}

	private async start(): Promise<MapChunk> {
		const manifest: Manifest = await (
			await fetch(resolveAssetPath('/maps/overworld/manifest.json'))
		).json();
		this.manifest = manifest;
		this.cols = Math.ceil(manifest.width / manifest.chunkSize);
		const size = manifest.width * manifest.height;
		this.chunk = {
			id: manifest.id,
			width: manifest.width,
			height: manifest.height,
			tileSize: manifest.tileSize,
			// What the containers' gated loot rows roll at. Enemies don't read it here: a wave rolls the
			// tier of the area each spawn lands in (`EnemySystem`).
			difficulty: 'moderate' as Difficulty,
			indoor: false,
			streamed: true,
			spawnX: manifest.spawnX,
			spawnY: manifest.spawnY,
			tilesets: [],
			layers: manifest.layers.map((name) => ({
				name,
				data: new Uint32Array(size),
			})),
			interactables: manifest.interactables,
			placedEnemies: manifest.placedEnemies,
		};
		return this.chunk;
	}

	/** The biome under a world-local tile (an id of `content/data/biomes/`), or null off the world. */
	biomeAt(tileX: number, tileY: number): string | null {
		const m = this.manifest;
		if (!m || tileX < 0 || tileY < 0 || tileX >= m.width || tileY >= m.height)
			return null;
		this.biomeCells ??= decodeRuns(m.biomeGrid);
		const cols = Math.ceil(m.width / m.biomeCell);
		const cell =
			Math.floor(tileY / m.biomeCell) * cols + Math.floor(tileX / m.biomeCell);
		return m.biomes[this.biomeCells[cell]] ?? null;
	}

	/** The area whose rect holds a world-local tile, if any. */
	areaAt(tileX: number, tileY: number): OverworldArea | null {
		return (
			this.areas.find(
				(a) =>
					tileX >= a.rect.x &&
					tileY >= a.rect.y &&
					tileX < a.rect.x + a.rect.width &&
					tileY < a.rect.y + a.rect.height,
			) ?? null
		);
	}

	/** Starts any chunk loads the player's position calls for, without waiting. Call as the player moves. */
	update(tileX: number, tileY: number): void {
		const m = this.manifest;
		if (!m) return;
		// Only crossing into another chunk changes what is wanted.
		const at =
			Math.floor(tileY / m.chunkSize) * this.cols +
			Math.floor(tileX / m.chunkSize);
		if (at === this.lastChunk) return;
		void this.ensureAround(tileX, tileY, false);
	}

	/** Resolves once every chunk within LOAD_RING of the tile is in; for placing the player before the first frame. */
	loadAround(tileX: number, tileY: number): Promise<void> {
		return this.ensureAround(tileX, tileY, true);
	}

	private async ensureAround(
		tileX: number,
		tileY: number,
		wait: boolean,
	): Promise<void> {
		const m = this.manifest;
		if (!m) return;
		const pcx = Math.floor(tileX / m.chunkSize);
		const pcy = Math.floor(tileY / m.chunkSize);
		this.lastChunk = pcy * this.cols + pcx;
		const rows = Math.ceil(m.height / m.chunkSize);
		const wanted: { index: number; dist: number }[] = [];
		for (
			let cy = Math.max(0, pcy - SHEET_RING);
			cy <= Math.min(rows - 1, pcy + SHEET_RING);
			cy++
		) {
			for (
				let cx = Math.max(0, pcx - SHEET_RING);
				cx <= Math.min(this.cols - 1, pcx + SHEET_RING);
				cx++
			) {
				wanted.push({
					index: cy * this.cols + cx,
					dist: Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy)),
				});
			}
		}
		wanted.sort((a, b) => a.dist - b.dist);
		const needed: Promise<void>[] = [];
		for (const { index, dist } of wanted) {
			const entry = m.chunks[index];
			if (dist > LOAD_RING) {
				void this.tilesets.ensureLoaded(entry.tilesets);
			} else if (!this.loaded.has(index) && !this.failed.has(index)) {
				needed.push(this.load(index));
			}
		}
		if (wait) await Promise.all(needed);
	}

	private load(index: number): Promise<void> {
		let pending = this.inFlight.get(index);
		if (!pending) {
			pending = this.fetchChunk(index).finally(() =>
				this.inFlight.delete(index),
			);
			this.inFlight.set(index, pending);
		}
		return pending;
	}

	private async fetchChunk(index: number): Promise<void> {
		// Cap fetches in flight: a new one waits for an older one to land.
		while (this.inFlight.size > MAX_IN_FLIGHT) {
			const oldest = [...this.inFlight.entries()].find(([i]) => i !== index);
			if (!oldest) break;
			await oldest[1].catch(() => undefined);
		}
		const m = this.manifest!;
		const entry = m.chunks[index];
		try {
			const [file] = await Promise.all([
				fetch(
					resolveAssetPath(`/maps/overworld/${entry.cx}_${entry.cy}.json`),
				).then((r) => r.json() as Promise<ChunkFile>),
				this.tilesets.ensureLoaded(entry.tilesets),
			]);
			writeChunk(file, this.chunk!, m.chunkSize);
			this.loaded.add(index);
			this.onLoaded(this.chunk!, {
				x: entry.cx * m.chunkSize,
				y: entry.cy * m.chunkSize,
				width: file.width,
				height: file.height,
			});
		} catch {
			this.failed.add(index);
		}
	}
}
