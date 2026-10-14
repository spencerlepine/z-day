import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { servedFile } from '../../content/servedPaths';

// Loading goes through Pixi's asset loader and spritesheet parser, which need a GPU-less stand-in:
// one Texture per frame key is all `AnimationSystem` reads back.
vi.mock('pixi.js', async (importOriginal) => {
	const pixi = await importOriginal<typeof import('pixi.js')>();
	class FakeSpritesheet {
		textures: Record<string, InstanceType<typeof pixi.Texture>> = {};
		constructor(_texture: unknown, data: { frames: Record<string, unknown> }) {
			for (const key of Object.keys(data.frames))
				this.textures[key] = new pixi.Texture();
		}
		async parse() {}
	}
	return {
		...pixi,
		Assets: { load: async () => ({ source: { scaleMode: 'linear' } }) },
		Spritesheet: FakeSpritesheet,
	};
});

import {
	AnimationSystem,
	FRAME_DURATION,
} from '../systems/render/AnimationSystem';

const REPO_ROOT = join(__dirname, '..', '..');
/** Reads an atlas by the URL the game serves it at (`/art/...`). */
const readAtlas = (url: string) =>
	JSON.parse(readFileSync(join(REPO_ROOT, servedFile(url)), 'utf-8'));

/** Serves `atlas` for every fetch, so `load` reads the real json (and `resolveAssetPath` has a base). */
function serve(atlas: unknown) {
	vi.stubGlobal('document', { baseURI: 'http://localhost/' });
	vi.stubGlobal('fetch', async () => ({ json: async () => atlas }));
}

/** A copy of a real sheet at another frame rate: same frames. */
function atFps(atlas: { meta: Record<string, unknown> }, fps: number) {
	return { ...atlas, meta: { ...atlas.meta, fps } };
}

/** A one-shot copy of a real sheet: same frames, `loop: false`. */
function oneShot(atlas: { meta: Record<string, unknown> }) {
	return { ...atlas, meta: { ...atlas.meta, loop: false } };
}

describe('AnimationSystem atlas meta', () => {
	let anim: AnimationSystem;
	beforeEach(() => {
		anim = new AnimationSystem();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('reads fps, loop and a normalised anchor from meta', async () => {
		serve(readAtlas('/art/world/shared/vfx/smolder-tall.json'));
		await anim.load(
			'smolder-tall',
			'/art/world/shared/vfx/smolder-tall.json',
		);
		const set = anim.getSet('smolder-tall')!;
		expect(set.fps).toBe(10);
		expect(set.loop).toBe(true);
		expect(set.anchor).toEqual({ x: 8 / 16, y: 30 / 32 });
		expect(set.frameCounts['smolder-tall']).toBe(8);
	});

	it('paces by the sheet fps when no frameDuration is passed', async () => {
		serve(atFps(readAtlas('/art/world/shared/vfx/steam.json'), 8));
		await anim.load('steam', '/art/world/shared/vfx/steam.json');
		const set = anim.getSet('steam')!;
		anim.play('a', 'steam', 'steam');
		// 0.1 s (the global cadence) is not yet a frame at 8 fps (0.125 s)...
		expect(anim.update('a', 0.1)).toBe(set.textures.steam_0);
		// ...and the next 0.03 s completes it.
		expect(anim.update('a', 0.03)).toBe(set.textures.steam_1);
	});

	it('an explicit frameDuration still wins over the sheet fps', async () => {
		serve(atFps(readAtlas('/art/world/shared/vfx/steam.json'), 8));
		await anim.load('steam', '/art/world/shared/vfx/steam.json');
		const set = anim.getSet('steam')!;
		anim.play('a', 'steam', 'steam');
		expect(anim.update('a', 0.05, 0.05)).toBe(set.textures.steam_1);
	});

	it('a looping sheet wraps and never finishes', async () => {
		serve(readAtlas('/art/world/shared/vfx/smolder-small.json'));
		await anim.load(
			'smolder-small',
			'/art/world/shared/vfx/smolder-small.json',
		);
		const set = anim.getSet('smolder-small')!;
		anim.play('a', 'smolder-small', 'smolder-small');
		for (let k = 0; k < 8; k++) anim.update('a', 0.1);
		expect(anim.update('a', 0)).toBe(set.textures['smolder-small_0']);
		expect(anim.isFinished('a')).toBe(false);
	});

	it('a one-shot sheet holds its last frame and finishes a frame after showing it', async () => {
		serve(oneShot(readAtlas('/art/world/shared/vfx/steam.json'))); // 12 frames at 10 fps
		await anim.load('steam', '/art/world/shared/vfx/steam.json');
		const set = anim.getSet('steam')!;
		anim.play('a', 'steam', 'steam');
		for (let k = 0; k < 11; k++) anim.update('a', 0.1);
		expect(anim.update('a', 0)).toBe(set.textures.steam_11);
		expect(anim.isFinished('a')).toBe(false);
		// Held for a full frame duration: finished, and still on the last frame rather than wrapping.
		expect(anim.update('a', 0.1)).toBe(set.textures.steam_11);
		expect(anim.isFinished('a')).toBe(true);
		expect(anim.update('a', 0.1)).toBe(set.textures.steam_11);
		// Replaying starts it over.
		anim.reset('a');
		anim.play('a', 'steam', 'steam');
		expect(anim.isFinished('a')).toBe(false);
	});

	it('a sheet with no fps / loop / anchor behaves as before: FRAME_DURATION, looping, no anchor', async () => {
		const atlas = readAtlas('/art/world/shared/vfx/fire.json');
		expect(atlas.meta.fps).toBeUndefined();
		serve(atlas);
		await anim.load('fire', '/art/world/shared/vfx/fire.json');
		const set = anim.getSet('fire')!;
		expect(set.fps).toBeUndefined();
		expect(set.loop).toBeUndefined();
		expect(set.anchor).toBeUndefined();
		const name = Object.keys(set.frameCounts)[0];
		const frames = set.frameCounts[name];
		anim.play('a', name, 'fire');
		expect(anim.update('a', FRAME_DURATION * 0.9)).toBe(
			set.textures[`${name}_0`],
		);
		expect(anim.update('a', FRAME_DURATION * 0.2)).toBe(
			set.textures[`${name}_1`],
		);
		for (let k = 1; k < frames; k++) anim.update('a', FRAME_DURATION);
		expect(anim.update('a', 0)).toBe(set.textures[`${name}_0`]);
		expect(anim.isFinished('a')).toBe(false);
	});

	it('isFinished is false for an entity with no animation', () => {
		expect(anim.isFinished('nobody')).toBe(false);
	});
});
