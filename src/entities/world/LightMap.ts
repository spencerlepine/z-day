/**
 * The pure derivation behind the lighting pass: map data in, two one-texel-per-tile maps out.
 * No PixiJS, and nothing from `systems/` — the caller supplies every tile-id judgement through
 * `LightMapSource`, so gid knowledge stays out of `entities/`.
 *
 * Built once per map load and static for the life of the map; the time of day is applied as a
 * tint over these, never by rebuilding them.
 */
import {
	AMBIENT_RGB,
	INTERIOR_AMBIENT_RGB,
	LIGHT_MAP_BLUR_PASSES,
	MIN_INTERIOR_TILES,
	TileClass,
} from './LightingConfig';

/** What `deriveLightMap` needs to know about a map. Indices are `row * width + col`. */
export interface LightMapSource {
	width: number;
	height: number;
	/**
	 * Tiles the derived map is stretched over, when that is more than `width` x `height`. The streamed
	 * overworld is too large to derive per tile (and its far tiles are not in yet), so it is lit as one
	 * ambient texel across the whole world.
	 */
	span?: { width: number; height: number };
	/** An interior room: every tile is interior and the flood fill is skipped. */
	indoor: boolean;
	/**
	 * Whether the outdoors flood fill stops at this tile — anything on the `objects` or
	 * `structures` layer. Doors are interactables, not tiles, so a doorway reads as open.
	 */
	isBarrier(index: number): boolean;
	/** The kind of ground at this tile, for the ambient hue. */
	classify(index: number): TileClass;
}

export interface LightMap {
	width: number;
	height: number;
	/** RGBA8 per tile (alpha always 255): the multiply map. */
	ambient: Uint8Array;
	/** RGBA8 per tile, grey: white inside a building, black outside. The additive glow's mask. */
	interior: Uint8Array;
}

/**
 * Marks every enclosed interior tile. Fills the outdoors inward from the map border across
 * non-barrier tiles; an open tile the fill cannot reach is enclosed, and counts as interior if
 * its pocket is at least `MIN_INTERIOR_TILES`. Barrier tiles themselves (walls, trees) are
 * never interior — the blur bleeds a room's light onto its walls instead.
 */
function findInterior(src: LightMapSource): Uint8Array {
	const { width: W, height: H } = src;
	const N = W * H;
	const interior = new Uint8Array(N);
	if (src.indoor) return interior.fill(1);

	// 0 = unvisited, 1 = outdoors, 2 = barrier, 3 = enclosed (visited by the pocket pass)
	const mark = new Uint8Array(N);
	for (let i = 0; i < N; i++) if (src.isBarrier(i)) mark[i] = 2;

	const queue = new Int32Array(N);
	let tail = 0;
	const seed = (i: number) => {
		if (mark[i] === 0) {
			mark[i] = 1;
			queue[tail++] = i;
		}
	};
	for (let x = 0; x < W; x++) {
		seed(x);
		seed((H - 1) * W + x);
	}
	for (let y = 0; y < H; y++) {
		seed(y * W);
		seed(y * W + W - 1);
	}
	for (let head = 0; head < tail; head++) {
		const i = queue[head];
		const x = i % W;
		if (x > 0) seed(i - 1);
		if (x < W - 1) seed(i + 1);
		if (i >= W) seed(i - W);
		if (i < N - W) seed(i + W);
	}

	// Whatever is still unvisited is enclosed. Measure each pocket, and light it only if it is
	// big enough to be a room rather than a gap in a tree cluster.
	for (let start = 0; start < N; start++) {
		if (mark[start] !== 0) continue;
		tail = 0;
		mark[start] = 3;
		queue[tail++] = start;
		for (let head = 0; head < tail; head++) {
			const i = queue[head];
			const x = i % W;
			const visit = (j: number) => {
				if (mark[j] === 0) {
					mark[j] = 3;
					queue[tail++] = j;
				}
			};
			if (x > 0) visit(i - 1);
			if (x < W - 1) visit(i + 1);
			if (i >= W) visit(i - W);
			if (i < N - W) visit(i + W);
		}
		if (tail >= MIN_INTERIOR_TILES) {
			for (let k = 0; k < tail; k++) interior[queue[k]] = 1;
		}
	}
	return interior;
}

/**
 * 3×3 box blur, edge-normalised (a border tile averages only its in-map neighbours), applied
 * in place over `channels` interleaved floats per tile.
 */
function boxBlur(
	data: Float32Array,
	W: number,
	H: number,
	channels: number,
	passes: number,
): void {
	const tmp = new Float32Array(data.length);
	for (let pass = 0; pass < passes; pass++) {
		for (let y = 0; y < H; y++) {
			const y0 = Math.max(0, y - 1),
				y1 = Math.min(H - 1, y + 1);
			for (let x = 0; x < W; x++) {
				const x0 = Math.max(0, x - 1),
					x1 = Math.min(W - 1, x + 1);
				const n = (y1 - y0 + 1) * (x1 - x0 + 1);
				const out = (y * W + x) * channels;
				for (let c = 0; c < channels; c++) {
					let sum = 0;
					for (let sy = y0; sy <= y1; sy++) {
						for (let sx = x0; sx <= x1; sx++)
							sum += data[(sy * W + sx) * channels + c];
					}
					tmp[out + c] = sum / n;
				}
			}
		}
		data.set(tmp);
	}
}

const toByte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** Flood fill → classify → blur. See the module docblock. */
export function deriveLightMap(src: LightMapSource): LightMap {
	const { width: W, height: H } = src;
	const N = W * H;
	const interior = findInterior(src);

	const rgb = new Float32Array(N * 3);
	const glow = new Float32Array(N);
	for (let i = 0; i < N; i++) {
		const c = interior[i] ? INTERIOR_AMBIENT_RGB : AMBIENT_RGB[src.classify(i)];
		rgb[i * 3] = c[0];
		rgb[i * 3 + 1] = c[1];
		rgb[i * 3 + 2] = c[2];
		glow[i] = interior[i];
	}
	boxBlur(rgb, W, H, 3, LIGHT_MAP_BLUR_PASSES);
	boxBlur(glow, W, H, 1, LIGHT_MAP_BLUR_PASSES);

	const ambient = new Uint8Array(N * 4);
	const interiorOut = new Uint8Array(N * 4);
	for (let i = 0; i < N; i++) {
		ambient[i * 4] = toByte(rgb[i * 3]);
		ambient[i * 4 + 1] = toByte(rgb[i * 3 + 1]);
		ambient[i * 4 + 2] = toByte(rgb[i * 3 + 2]);
		ambient[i * 4 + 3] = 255;
		const g = toByte(glow[i]);
		interiorOut[i * 4] = g;
		interiorOut[i * 4 + 1] = g;
		interiorOut[i * 4 + 2] = g;
		interiorOut[i * 4 + 3] = 255;
	}
	return { width: W, height: H, ambient, interior: interiorOut };
}
