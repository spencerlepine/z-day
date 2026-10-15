/**
 * MapData — data-driven world map manifest, loaded from the build-time generated
 * minimap JSON (see .claude/tools/data/maps/gen-minimap.mjs).
 *
 * Each room carries its own pixel data so the runtime can selectively render only
 * visited rooms — no composite PNG is served to the client.
 */
import { TILE_SIZE } from '../../constants';
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { isPlayTesting } from '../../state/saveSlotStorage';
import { buildDevTestingMinimap } from '../../systems/world/DevTestingObjects';
import { OVERWORLD_MAP_ID } from '../../systems/world/OverworldStream';
import { resolveAssetPath } from '../../utils/assetPath';
import { UI_THEME } from '../styles/SharedStyles';

export { Difficulty };

/**
 * Pin color per difficulty tier — a single ramp from the palette's safe green through
 * warm ochre to its danger red, deliberately low-saturation so a map full of pins still
 * reads as one tactical display rather than a set of traffic lights. The two worst tiers
 * push past the standard red instead of leaving the family, since red *is* the danger
 * color here. Every step is a `UI_THEME` token (these are JS-side canvas/inline-style
 * values, so the token object — not `var(--ui-*)` — is the right source).
 */
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
	[Difficulty.SAFE]: UI_THEME.green,
	[Difficulty.MODERATE]: UI_THEME.textAccent,
	[Difficulty.DANGEROUS]: UI_THEME.dangerText,
	[Difficulty.HOSTILE]: UI_THEME.rift,
	[Difficulty.NIGHTMARE]: UI_THEME.red,
	[Difficulty.HELL]: UI_THEME.redDark,
};

export interface MinimapRoom {
	mapId: string;
	name: string;
	difficulty: string;
	pinX: number;
	pinY: number;
	rect: { x: number; y: number; w: number; h: number };
	pixels: string;
	/**
	 * Solid building footprint as horizontal runs `[x, y, w]`, in this room's own pixels (not the
	 * world image's). Generated from the `structures` layer; the minimap HUD greys these out.
	 */
	blocked: [number, number, number][];
	/**
	 * Pixels that are bare `ground-base` grass and nothing else, as runs `[x, y, w]` in this room's
	 * own pixels. A chunk's grass margin overhangs its neighbours on the world image, so
	 * `drawWorldImage` paints every room's background before any room's content.
	 */
	background: [number, number, number][];
}

/** An indoor room's entry: a `MinimapRoom` that also knows where in the world it is entered. */
export interface MinimapInterior extends MinimapRoom {
	/**
	 * The overworld door this room's building is entered by, in WORLD-image pixels (the door tile's
	 * centre). Nested rooms share their building's. Derived offline from the map-id tree — see
	 * `overworldEntrance` in gen-minimap.mjs — so it needs no runtime tracking and survives a reload.
	 */
	entrance: { x: number; y: number };
}

/**
 * The world biome — grass, patches, lakes, rivers, trees — over the WHOLE world image, the gaps
 * between chunks included, so the map has no holes where nobody can go. Generated offline from the
 * same plan the chunks were built from (`biomeTerrain` in generate-maps.mjs), and painted under
 * every chunk by `drawWorldImage`. Palette-indexed and run-length encoded: `runs` is flat pairs of
 * `[paletteIndex, length]` in row-major order over `rect`, and `palette` holds `RRGGBB` hex.
 */
export interface MinimapTerrain {
	rect: { x: number; y: number; w: number; h: number };
	palette: string[];
	runs: number[];
}

export interface MinimapManifest {
	/**
	 * A hash of the rest of the manifest (`gen-minimap.mjs`), so anything saved against the world
	 * image's layout — the full-screen map's discovered cells — can tell when the world moved.
	 */
	worldId: string;
	imageWidth: number;
	imageHeight: number;
	tilesPerPixel: number;
	worldOrigin: { x: number; y: number };
	terrain: MinimapTerrain;
	/** The outdoor chunks, laid out on the world image by `rect`. */
	rooms: MinimapRoom[];
	/**
	 * The indoor rooms — same shape, but not part of the world image: each `rect` is at 0,0.
	 * Kept out of `rooms` so nothing compositing the world can paint an interior over a chunk.
	 */
	interiors: MinimapInterior[];
}

let cachedManifest: MinimapManifest | null = null;

export async function loadMinimapManifest(): Promise<MinimapManifest> {
	// The Demo World is entered at runtime, so its manifest is never cached over the real one.
	if (isPlayTesting()) return buildDevTestingMinimap();
	if (cachedManifest) return cachedManifest;
	const response = await fetch(resolveAssetPath('/maps/world-minimap.json'));
	cachedManifest = await response.json();
	return cachedManifest!;
}

/**
 * The outdoor entry for `mapId`. The streamed overworld is one map covering the whole world image,
 * so its entry is that image: map-local tiles are world image pixels (`tilesPerPixel` 1, shared origin).
 */
export function outdoorRoom(
	manifest: MinimapManifest,
	mapId: string,
): MinimapRoom | null {
	if (mapId === OVERWORLD_MAP_ID) {
		return {
			mapId,
			name: '',
			difficulty: Difficulty.MODERATE,
			pinX: 0,
			pinY: 0,
			rect: { x: 0, y: 0, w: manifest.imageWidth, h: manifest.imageHeight },
			pixels: '',
			blocked: [],
			background: [],
		};
	}
	return manifest.rooms.find((r) => r.mapId === mapId) ?? null;
}

/** The entry for `mapId`, whether it is an outdoor chunk or an indoor room. */
export function findMinimapRoom(
	manifest: MinimapManifest,
	mapId: string,
): MinimapRoom | null {
	return (
		outdoorRoom(manifest, mapId) ??
		manifest.interiors.find((r) => r.mapId === mapId) ??
		null
	);
}

/** A world-pixel point on an outdoor chunk, as map pixels on the world image. */
export function chunkToMapPoint(
	manifest: MinimapManifest,
	chunk: MinimapRoom,
	worldX: number,
	worldY: number,
): { x: number; y: number } {
	const perPixel = TILE_SIZE * manifest.tilesPerPixel;
	return {
		x: chunk.rect.x + worldX / perPixel,
		y: chunk.rect.y + worldY / perPixel,
	};
}

/** A room's hex pixels as RGBA — `.` is a transparent pixel, anything else six hex chars `RRGGBB`. */
function decodeRoomRgba(room: MinimapRoom): Uint8ClampedArray {
	const { rect, pixels } = room;
	const rgba = new Uint8ClampedArray(rect.w * rect.h * 4);
	let pixelIdx = 0;
	let strIdx = 0;

	while (strIdx < pixels.length && pixelIdx < rect.w * rect.h) {
		if (pixels[strIdx] === '.') {
			strIdx += 1;
		} else {
			const base = pixelIdx * 4;
			rgba[base] = parseInt(pixels.slice(strIdx, strIdx + 2), 16);
			rgba[base + 1] = parseInt(pixels.slice(strIdx + 2, strIdx + 4), 16);
			rgba[base + 2] = parseInt(pixels.slice(strIdx + 4, strIdx + 6), 16);
			rgba[base + 3] = 255;
			strIdx += 6;
		}
		pixelIdx++;
	}
	return rgba;
}

/** Decodes one room's pixels into `ctx` at the given offset. The minimap HUD draws through it. */
export function decodeRoomPixels(
	room: MinimapRoom,
	ctx: CanvasRenderingContext2D,
	offsetX: number,
	offsetY: number,
) {
	const imgData = ctx.createImageData(room.rect.w, room.rect.h);
	imgData.data.set(decodeRoomRgba(room));
	ctx.putImageData(imgData, offsetX, offsetY);
}

/** Writes the run-length `terrain` into `world`, opaque, at its `rect`. */
function paintTerrain(terrain: MinimapTerrain, world: ImageData) {
	const { rect, palette, runs } = terrain;
	const colors = palette.map((hex) =>
		[0, 2, 4].map((o) => parseInt(hex.slice(o, o + 2), 16)),
	);
	let pixel = 0;
	for (let r = 0; r < runs.length; r += 2) {
		const [red, green, blue] = colors[runs[r]];
		for (let end = pixel + runs[r + 1]; pixel < end; pixel++) {
			const dst =
				((rect.y + Math.floor(pixel / rect.w)) * world.width +
					rect.x +
					(pixel % rect.w)) *
				4;
			world.data[dst] = red;
			world.data[dst + 1] = green;
			world.data[dst + 2] = blue;
			world.data[dst + 3] = 255;
		}
	}
}

/**
 * Composites the world image into `ctx`: the biome `terrain` first, under everything, then every
 * outdoor chunk in two passes — every room's background grass, then every room's content over it.
 * Painting room by room instead let a later chunk's grass margin cover an earlier neighbour's
 * terrain, walls and buildings. One shared buffer rather than a `putImageData` per room, which
 * would also write each room's transparent corners over the terrain already drawn there.
 */
export function drawWorldImage(
	manifest: MinimapManifest,
	ctx: CanvasRenderingContext2D,
) {
	const world = ctx.createImageData(manifest.imageWidth, manifest.imageHeight);
	paintTerrain(manifest.terrain, world);
	const decoded = manifest.rooms.map((room) => {
		const isBackground = new Uint8Array(room.rect.w * room.rect.h);
		for (const [x, y, runW] of room.background) {
			isBackground.fill(1, y * room.rect.w + x, y * room.rect.w + x + runW);
		}
		return { room, rgba: decodeRoomRgba(room), isBackground };
	});

	for (const paintBackground of [1, 0]) {
		for (const { room, rgba, isBackground } of decoded) {
			const { x: ox, y: oy, w, h } = room.rect;
			for (let i = 0; i < w * h; i++) {
				if (rgba[i * 4 + 3] === 0 || isBackground[i] !== paintBackground)
					continue;
				const dst =
					((oy + Math.floor(i / w)) * manifest.imageWidth + ox + (i % w)) * 4;
				world.data.set(rgba.subarray(i * 4, i * 4 + 4), dst);
			}
		}
	}
	ctx.putImageData(world, 0, 0);
}
