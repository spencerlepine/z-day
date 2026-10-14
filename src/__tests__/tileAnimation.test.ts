import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GROUND_TILESETS } from '../../content/servedPaths';
import { Container, Texture } from 'pixi.js';
import { TileCullingSystem } from '../systems/world/TileCullingSystem';
import type {
	TileAnimation,
	TilesetSystem,
} from '../systems/world/TilesetSystem';
import { MapLayerName, type MapChunk } from '../systems/world/MapSystem';
import type { Camera } from '../components/Camera';

const STILL_GID = 1;
const ANIMATED_GID = 2;
const FRAME_DURATION = 0.4;

/** Just enough of TilesetSystem for the culler: one still tile, one 4-frame loop. */
function fakeTilesets() {
	const still = new Texture();
	const frames = [new Texture(), new Texture(), new Texture(), new Texture()];
	const anim: TileAnimation = { frames, frameDuration: FRAME_DURATION };
	const tilesets = {
		getTexture: (gid: number) =>
			gid === STILL_GID ? still : gid === ANIMATED_GID ? frames[0] : null,
		getAnimation: (gid: number) => (gid === ANIMATED_GID ? anim : null),
		getDepthBaseline: () => null,
	} as unknown as TilesetSystem;
	return { tilesets, still, frames };
}

function chunkOf(data: number[], width: number): MapChunk {
	return {
		id: 'test',
		width,
		height: data.length / width,
		tileSize: 16,
		spawnX: 0,
		spawnY: 0,
		tilesets: [],
		layers: [{ name: MapLayerName.GROUND_OVERLAY, data }],
	} as unknown as MapChunk;
}

const wholeMap = {
	x: 0,
	y: 0,
	viewportWidth: 16 * 4,
	viewportHeight: 16 * 4,
} as Camera;
const offMap = {
	x: 16 * 1000,
	y: 16 * 1000,
	viewportWidth: 16,
	viewportHeight: 16,
} as Camera;

describe('tile animations', () => {
	it('cycles an animated tile through its frames on the animate clock, and leaves a still tile alone', () => {
		const { tilesets, still, frames } = fakeTilesets();
		const culler = new TileCullingSystem(tilesets);
		const ground = new Container();
		culler.setChunk(
			chunkOf([STILL_GID, ANIMATED_GID], 2),
			ground,
			new Container(),
		);
		culler.update(wholeMap);

		const [stillSprite, animSprite] = ground.children as unknown as {
			texture: Texture;
		}[];
		const seen = new Set<Texture>();
		for (let t = 0; t < frames.length; t++) {
			seen.add(animSprite.texture);
			culler.animate(FRAME_DURATION);
		}
		expect(seen).toEqual(new Set(frames));
		expect(stillSprite.texture).toBe(still);
	});

	it('only advances when animate is ticked — update alone never moves a frame', () => {
		const { tilesets } = fakeTilesets();
		const culler = new TileCullingSystem(tilesets);
		const ground = new Container();
		culler.setChunk(chunkOf([ANIMATED_GID], 1), ground, new Container());
		culler.update(wholeMap);
		const sprite = ground.children[0] as unknown as { texture: Texture };
		const before = sprite.texture;
		for (let i = 0; i < 10; i++) culler.update(wholeMap);
		expect(sprite.texture).toBe(before);
	});

	it('stops tracking a sprite once it is culled, so a recycled sprite is never re-textured', () => {
		const { tilesets, frames } = fakeTilesets();
		const culler = new TileCullingSystem(tilesets);
		const ground = new Container();
		// A wide strip, so the camera can move far enough to cull the animated tile at column 0.
		const data = new Array(200).fill(0);
		data[0] = ANIMATED_GID;
		culler.setChunk(chunkOf(data, 200), ground, new Container());
		culler.update(wholeMap);
		const sprite = ground.children[0] as unknown as {
			texture: Texture;
			parent: unknown;
		};
		culler.update({ ...offMap, y: 0 } as Camera);
		expect(sprite.parent).toBeNull();

		const parked = sprite.texture;
		culler.animate(FRAME_DURATION * 2);
		expect(sprite.texture).toBe(parked);
		expect(frames).toContain(parked);
	});
});

describe('water animation data', () => {
	const registry = JSON.parse(
		readFileSync(
			join(__dirname, '..', '..', GROUND_TILESETS),
			'utf-8',
		),
	);
	const water = registry.tilesets.find(
		(t: { name: string }) => t.name === 'water',
	);

	it('every animated water tile is solid, like the rest of the water', () => {
		// A textured water variant that forgot its collider would be a walkable patch of lake.
		for (const gid of Object.keys(water.animations.tiles))
			expect(water.colliders[gid]).toBe(true);
	});

	it("every animated gid is inside the sheet's own gid block", () => {
		for (const gid of Object.keys(water.animations.tiles).map(Number)) {
			expect(gid).toBeGreaterThanOrEqual(water.firstgid);
			expect(gid).toBeLessThan(water.firstgid + water.columns * water.rows);
		}
	});
});
