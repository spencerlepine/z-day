import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES } from '../entities/actors/EnemyTypes';
import { PUBLIC_DIR, servedFile } from '../../content/servedPaths';
import { pickAmbience, RAIN_AUDIO } from '../systems/audio/MusicSystem';

const REPO_ROOT = join(__dirname, '..', '..');
const ASSETS_DIR = join(REPO_ROOT, PUBLIC_DIR);
const MAPS_DIR = join(ASSETS_DIR, 'maps');
const AUDIO_FIELDS = ['ambientMusic', 'ambientBed'] as const;

const onDisk = (path: string) => existsSync(join(REPO_ROOT, servedFile(path)));

describe('map audio', () => {
	const maps = readdirSync(MAPS_DIR)
		.filter((f) => /^\d{3}.*\.json$/.test(f))
		.map((f) => ({
			id: f.replace('.json', ''),
			map: JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf8')),
		}));

	it('points every map audio field at a file on disk', () => {
		for (const { id, map } of maps) {
			for (const field of AUDIO_FIELDS) {
				if (map[field])
					expect(onDisk(map[field]), `${id} ${field}: ${map[field]}`).toBe(
						true,
					);
			}
		}
	});

	it('gives every map a music track', () => {
		for (const { id, map } of maps) expect(map.ambientMusic, id).toBeTruthy();
	});

	it('points every boss track at a file on disk', () => {
		for (const [type, def] of Object.entries(ENEMY_TYPES)) {
			const music = def.boss?.music;
			if (music)
				expect(onDisk(music), `${type} boss.music: ${music}`).toBe(true);
		}
	});

	it('points every global rain sound at a file on disk', () => {
		for (const path of [
			RAIN_AUDIO.outdoorBed,
			RAIN_AUDIO.indoorBed,
			...RAIN_AUDIO.sounds,
		])
			expect(onDisk(path), path).toBe(true);
	});

	it('plays no bed and only the map one-shots in clear weather', () => {
		const sounds = ['/audio/ambient/oneshots/drip.ogg'];
		for (const indoor of [true, false])
			expect(pickAmbience({ ambientSounds: sounds, indoor }, false)).toEqual({
				bed: null,
				sounds,
			});
	});

	it('plays the outdoor or indoor rain bed by `indoor`, plus the rain one-shots', () => {
		const sounds = ['/audio/ambient/oneshots/drip.ogg'];
		expect(pickAmbience({ ambientSounds: sounds }, true)).toEqual({
			bed: RAIN_AUDIO.outdoorBed,
			sounds: [...sounds, ...RAIN_AUDIO.sounds],
		});
		expect(pickAmbience({ ambientSounds: sounds, indoor: true }, true)).toEqual(
			{ bed: RAIN_AUDIO.indoorBed, sounds: [...sounds, ...RAIN_AUDIO.sounds] },
		);
	});

	it('keeps a bed the map sets itself in rain', () => {
		const ambientBed = '/audio/ambient/loops/underground.ogg';
		expect(pickAmbience({ ambientBed, indoor: true }, true).bed).toBe(
			ambientBed,
		);
	});
});
