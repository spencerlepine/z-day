import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES } from '../entities/actors/EnemyTypes';

const ASSETS_DIR = join(__dirname, '..', 'assets');
const MAPS_DIR = join(ASSETS_DIR, 'maps');
const AUDIO_FIELDS = ['ambientMusic', 'ambientBed', 'rainBed'] as const;

const onDisk = (path: string) => existsSync(join(ASSETS_DIR, path));

describe('map audio', () => {
  const maps = readdirSync(MAPS_DIR)
    .filter((f) => /^\d{3}.*\.json$/.test(f))
    .map((f) => ({ id: f.replace('.json', ''), map: JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf8')) }));

  it('points every map audio field at a file on disk', () => {
    for (const { id, map } of maps) {
      for (const field of AUDIO_FIELDS) {
        if (map[field]) expect(onDisk(map[field]), `${id} ${field}: ${map[field]}`).toBe(true);
      }
    }
  });

  it('gives every map a music track', () => {
    for (const { id, map } of maps) expect(map.ambientMusic, id).toBeTruthy();
  });

  it('points every boss track at a file on disk', () => {
    for (const [type, def] of Object.entries(ENEMY_TYPES)) {
      const music = def.boss?.music;
      if (music) expect(onDisk(music), `${type} boss.music: ${music}`).toBe(true);
    }
  });
});
