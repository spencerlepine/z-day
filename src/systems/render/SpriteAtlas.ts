/**
 * SpriteAtlas — resolves named sprite frames to cropped PixiJS textures.
 *
 * Every static sprite (items, world objects, UI) lives on a category spritesheet
 * PNG paired with a same-named `.json` listing each frame's pixel region. Sheets are
 * auto-discovered at build time by the glob below, so adding art is a matter of
 * dropping a PNG + JSON pair into one of those folders — there is no central
 * manifest to update.
 *
 * Frame names are globally unique across sheets; item and interactable definitions
 * reference art by frame name rather than by file path.
 */
import { Assets, Rectangle, Texture } from 'pixi.js';
import { sheetImageUrl } from '../../../content/servedPaths';
import { resolveAssetPath } from '../../utils/assetPath';

/** A collider box in tile-local pixels, as authored on a frame's `solid`. */
export interface FrameCollider {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface FrameDef {
	x: number;
	y: number;
	w: number;
	h: number;
	/**
	 * What this frame BLOCKS, in tile-local pixels — authored here rather than in code so
	 * tuning a hitbox is an edit beside the art, exactly as a tile object sheet declares
	 * `solid` per tile (see TilesetSystem). One box, or a list for a footprint one box cannot
	 * express, such as the L where a fence's horizontal run meets its vertical rail.
	 *
	 * Omitting it means the frame blocks its WHOLE cell. That is the opposite default from a
	 * tile — an absent tile collider is walkable — and it is the right one here: an
	 * interactable is a solid object first (a crate, a door), and a partial box is the
	 * exception it opts into.
	 *
	 * A box whose `y` is above 0 also makes the object walk-behind, since
	 * `InteractableSystem.depthBaseline` reads the ground line back off it. So the one
	 * authored fact carries both collision and depth and the two cannot disagree.
	 */
	solid?: FrameCollider | FrameCollider[];
}

interface SheetDef {
	image: string;
	size: { w: number; h: number };
	frames: Record<string, FrameDef>;
}

interface AtlasData {
	sheets: Record<string, SheetDef>;
}

// Auto-discover every per-sheet JSON at build time. Each sheet PNG has a
// sibling `.json` (same basename) describing its frames; dropping a new one
// into these folders registers it automatically — no manifest to maintain.
//
// The world folders also hold the tile OBJECT SHEETS that TilesetSystem reads, which describe
// a grid of gids rather than named frames. The glob is therefore filtered by shape, not by
// folder: a sheet is an atlas if it declares `frames`.
//
// The two shapes are not exclusive. `building-and-door.json` declares BOTH, because the same
// door pixels are needed as a map tile (by gid, from the generator) and as an interactable
// sprite (by frame name, from InteractableRegistry). Registering it in both systems is how one
// PNG serves both without duplicating the art, and is why this filter tests only for `frames`
// rather than for the absence of `objects`. Such a sheet must carry pixel `w`/`h` on `size`
// alongside the tile-grid `x`/`y` that TilesetSystem reads.
const SHEET_MODULES = import.meta.glob<{ default: SheetDef }>(
	[
		// One entry per folder depth, not a `**`: a `/**/` in a source file reads as the start of a
		// block comment to the asset-usage test's tokenizer, which would hide this whole list from it
		// and let every sprite look unreferenced. Sheets are keyed by basename, so which folder a JSON
		// sits in has no effect on the frame names.
		// Item icons by category, and in-flight projectile sprites. Each folder's sprite-placeholder is
		// for registries that don't exist yet, so it stays out.
		'/content/art-v2/items/*/*.json',
		'!/content/art-v2/items/*/sprite-placeholder.json',
		'/content/art-v2/world/shared/projectiles/*.json',
		'!/content/art-v2/world/shared/projectiles/sprite-placeholder.json',
		// The one placeholder the atlas does carry: its `PLACEHOLDER-SLUG` frame is the Journal's stand-in
		// profile pic (InventoryOverlay). Every v2 placeholder is the same art.
		'/content/art-v2/ui/icons/skills/sprite-placeholder.json',
		// Interactable atlases (doors, holes, containers, links, signs, generators, the chain-link gate)
		// and the building template's door and sign (building-and-door, also an object sheet). The
		// object sheets beside them have no `frames` and are filtered out below.
		'/content/art-v2/world/indoor/hole-interiors/*.json',
		'/content/art-v2/world/indoor/interior-doors/*.json',
		'/content/art-v2/world/outdoor/structures/building-doors/*.json',
		'/content/art-v2/world/outdoor/structures/buildings/building-and-door.json',
		'/content/art-v2/world/outdoor/structures/props/*.json',
		'/content/art-v2/world/outdoor/structures/walls-fence/*.json',
		'/content/art-v2/world/shared/containers/*.json',
		'/content/art-v2/world/shared/holes/*.json',
		'!/content/art-v2/world/*/*/sprite-placeholder.json',
		'!/content/art-v2/world/*/*/*/sprite-placeholder.json',
		// HUD icon atlases and the status-effect icons.
		'/content/art-v2/ui/hud/*/*.json',
		'/content/art-v2/ui/screens/loading/*.json',
		'/content/art-v2/ui/icons/status-effects/buffs/*.json',
		'/content/art-v2/ui/icons/status-effects/debuffs/*.json',
		'!/content/art-v2/ui/icons/status-effects/*/sprite-placeholder.json',
	],
	{ eager: true },
);

/** A sprite atlas declares `frames`; a tile object sheet declares `objects` instead. */
function isSpriteSheet(sheet: unknown): sheet is SheetDef {
	const candidate = sheet as SheetDef | null;
	return !!candidate && !!candidate.frames;
}

class SpriteAtlasManager {
	private data: AtlasData | null = null;
	private sheetTextures = new Map<string, Texture>();
	private frameTextures = new Map<string, Texture>();
	private loadingSheets = new Map<string, Promise<Texture>>();
	private frameLookup = new Map<string, { sheet: string; frame: FrameDef }>();

	/**
	 * Builds the frame lookup from every sheet JSON discovered by the glob above.
	 * Sheet definitions are inlined at build time, so this is synchronous work;
	 * the method stays async only to preserve its call-site contract.
	 */
	async load(): Promise<void> {
		const sheetDefs = Object.entries(SHEET_MODULES)
			.filter(([, mod]) => isSpriteSheet(mod.default))
			.map(([path, mod]): [string, SheetDef] => [
				path,
				{ ...mod.default, image: sheetImageUrl(path, mod.default.image) },
			]);

		this.data = { sheets: Object.fromEntries(sheetDefs) };

		for (const [sheetKey, sheetDef] of Object.entries(this.data.sheets)) {
			for (const [frameName, frameDef] of Object.entries(sheetDef.frames)) {
				this.frameLookup.set(frameName, { sheet: sheetKey, frame: frameDef });
			}
		}
	}

	private async ensureSheet(sheetKey: string): Promise<Texture> {
		const cached = this.sheetTextures.get(sheetKey);
		if (cached) return cached;

		const loading = this.loadingSheets.get(sheetKey);
		if (loading) return loading;

		const def = this.data!.sheets[sheetKey];
		const promise = Assets.load(resolveAssetPath(def.image)).then(
			(tex: Texture) => {
				tex.source.scaleMode = 'nearest';
				this.sheetTextures.set(sheetKey, tex);
				this.loadingSheets.delete(sheetKey);
				return tex;
			},
		);

		this.loadingSheets.set(sheetKey, promise);
		return promise;
	}

	/** Crops one frame out of a loaded sheet texture and caches the result. */
	private sliceFrame(
		frameName: string,
		sheetTex: Texture,
		frame: FrameDef,
	): Texture {
		const { x, y, w, h } = frame;
		const texture = new Texture({
			source: sheetTex.source,
			frame: new Rectangle(x, y, w, h),
		});
		this.frameTextures.set(frameName, texture);
		return texture;
	}

	/**
	 * Synchronous frame lookup — returns null if the frame's sheet image hasn't been
	 * loaded yet. Callers that can't tolerate a miss should use getTextureAsync, or
	 * rely on preloadAll() having run at boot.
	 */
	getTexture(frameName: string): Texture | null {
		const cached = this.frameTextures.get(frameName);
		if (cached) return cached;

		const lookup = this.frameLookup.get(frameName);
		if (!lookup) return null;

		const sheetTex = this.sheetTextures.get(lookup.sheet);
		if (!sheetTex) return null;

		return this.sliceFrame(frameName, sheetTex, lookup.frame);
	}

	/** Frame lookup that loads the owning sheet on demand. Null only if the frame is unknown. */
	async getTextureAsync(frameName: string): Promise<Texture | null> {
		const cached = this.frameTextures.get(frameName);
		if (cached) return cached;

		const lookup = this.frameLookup.get(frameName);
		if (!lookup) return null;

		const sheetTex = await this.ensureSheet(lookup.sheet);
		return this.sliceFrame(frameName, sheetTex, lookup.frame);
	}

	/**
	 * The boxes a frame blocks, or null when it blocks its whole cell (no `solid` authored,
	 * or an unknown frame). Always a list, so callers never branch on one-box vs. many.
	 */
	getFrameCollider(frameName: string): FrameCollider[] | null {
		const solid = this.frameLookup.get(frameName)?.frame.solid;
		if (!solid) return null;
		return Array.isArray(solid) ? solid : [solid];
	}

	getFramePosition(frameName: string): FrameDef | null {
		const lookup = this.frameLookup.get(frameName);
		return lookup ? lookup.frame : null;
	}

	getSheetImage(frameName: string): string | null {
		const lookup = this.frameLookup.get(frameName);
		if (!lookup) return null;
		return this.data!.sheets[lookup.sheet].image;
	}

	getSheetSize(frameName: string): { w: number; h: number } | null {
		const lookup = this.frameLookup.get(frameName);
		if (!lookup) return null;
		return this.data!.sheets[lookup.sheet].size;
	}

	/** Loads every discovered sheet image up front so getTexture() never misses. */
	async preloadAll(): Promise<void> {
		if (!this.data) return;
		await Promise.all(
			Object.keys(this.data.sheets).map((key) => this.ensureSheet(key)),
		);
	}
}

export const spriteAtlas = new SpriteAtlasManager();

/**
 * Renders one atlas frame as a DOM element, for the HTML-based UI (inventory grid,
 * HUD slot bar) which can't use PixiJS textures.
 *
 * The frame is isolated by scaling the whole sheet up as a CSS background and
 * offsetting it so only the wanted region shows through. Percentage-based
 * background-position is relative to (sheet size − frame size), hence the divisor.
 * Returns an empty div if the frame is unknown, so a missing sprite degrades to a
 * blank cell rather than breaking the layout. The sheet path is rebased for the
 * file:// desktop build — see resolveAssetPath.
 */
export function spriteIconHtml(
	frameName: string,
	cssClass = 'sprite-icon',
): string {
	const frame = spriteAtlas.getFramePosition(frameName);
	const sheetImage = spriteAtlas.getSheetImage(frameName);
	if (!frame || !sheetImage) return `<div class="${cssClass}"></div>`;
	const sheetSize = spriteAtlas.getSheetSize(frameName);
	if (!sheetSize) return `<div class="${cssClass}"></div>`;
	const scaleX = (sheetSize.w / frame.w) * 100;
	const scaleY = (sheetSize.h / frame.h) * 100;
	const posX =
		frame.x === 0 ? '0' : `${(frame.x / (sheetSize.w - frame.w)) * 100}%`;
	const posY =
		frame.y === 0 ? '0' : `${(frame.y / (sheetSize.h - frame.h)) * 100}%`;
	return `<div class="${cssClass}" style="background-image:url(${resolveAssetPath(sheetImage)});background-size:${scaleX}% ${scaleY}%;background-position:${posX} ${posY};width:100%;height:100%;image-rendering:pixelated;"></div>`;
}
