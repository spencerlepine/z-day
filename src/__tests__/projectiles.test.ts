import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PROJECTILES, projectileMetadata } from '../content/projectiles';
import { ThrowType } from '../entities/items/ItemRegistry';
import { VfxEffect } from '../entities/VfxEffect';
import { itemAndProjectileFrames } from './atlasFrames';

const DEFS = Object.values(PROJECTILES);
const ITEMS_DIR = join(__dirname, '..', '..', 'content', 'data', 'items');
/** The raw item entries, before the loader expands `_projectileId`. */
const ITEM_YAML = readdirSync(ITEMS_DIR)
	.filter((f) => f.endsWith('.yaml') && f !== '_common.yaml')
	.flatMap(
		(f) =>
			(parse(readFileSync(join(ITEMS_DIR, f), 'utf8')) ?? []) as {
				id: string;
				metadata: Record<string, unknown> | null;
			}[],
	);
/** The metadata keys a projectile owns; an item names its projectile instead of spelling them. */
const MOVED_KEYS = [
	'_throwType',
	'_projectileSprite',
	'_trailParticle',
	'_explosionEffect',
	'_explosionSound',
	'_shakeIntensity',
	'_shakeDuration',
	'_wobbleScale',
	'_impactLingerSeconds',
	'_groundEffect',
];
// Thrown by hostile-mob and boss abilities (content/data/hostile-mobs, bosses: a throw's projectileId), rather than by an item.
const ABILITY_PROJECTILES = ['hostile-mobs', 'bosses'].flatMap((folder) => {
	const dir = join(__dirname, '..', '..', 'content', 'data', folder);
	return readdirSync(dir)
		.filter((f) => f.endsWith('.yaml') && f !== '_common.yaml')
		.flatMap(
			(f) =>
				(parse(readFileSync(join(dir, f), 'utf8')) ?? []) as {
					abilities: { projectileId?: string }[];
				}[],
		)
		.flatMap((e) => e.abilities.map((a) => a.projectileId))
		.filter((id): id is string => id !== undefined);
});

describe('the projectile registry', () => {
	it('flies each projectile as a throw type the engine implements, never the chain blast', () => {
		const types: unknown[] = Object.values(ThrowType).filter(
			(t) => t !== ThrowType.CHAIN_BLAST,
		);
		const bad = DEFS.filter((p) => !types.includes(p.throwType));
		expect(bad.map((p) => `${p.id}: ${p.throwType}`)).toEqual([]);
	});

	it('draws only atlas frames and plays only VFX that exist', () => {
		const frames = itemAndProjectileFrames();
		const effects: unknown[] = Object.values(VfxEffect);
		const bad = DEFS.flatMap((p) => [
			...(p.sprite && !frames.has(p.sprite)
				? [`${p.id}.sprite: ${p.sprite}`]
				: []),
			...(['trailParticle', 'explosionEffect', 'groundEffect'] as const)
				.filter((k) => p[k] !== '' && !effects.includes(p[k]))
				.map((k) => `${p.id}.${k}: ${p[k]}`),
		]);
		expect(bad).toEqual([]);
	});

	it('is the one place a flight is spelled: items name a projectile, and every projectile is used', () => {
		const metadata = ITEM_YAML.map(
			(e) => [e.id, e.metadata ?? {}] as [string, Record<string, unknown>],
		);
		const spelled = metadata.flatMap(([id, meta]) =>
			MOVED_KEYS.filter((k) => k in meta).map((k) => `${id}.${k}`),
		);
		expect(spelled).toEqual([]);
		const named = new Set([
			...ABILITY_PROJECTILES,
			...metadata.map(([, meta]) => meta._projectileId),
		]);
		expect(DEFS.filter((p) => !named.has(p.id)).map((p) => p.id)).toEqual([]);
		expect(
			ABILITY_PROJECTILES.filter((id) => !(id in PROJECTILES)),
			'abilities naming a projectile that does not exist',
		).toEqual([]);
		const unknown = metadata.filter(
			([, meta]) =>
				meta._projectileId !== undefined &&
				!((meta._projectileId as string) in PROJECTILES),
		);
		expect(unknown.map(([id]) => id)).toEqual([]);
	});

	it('expands into the throw keys, leaving empty fields to the engine default', () => {
		expect(projectileMetadata('grenade')).toEqual({
			_throwType: ThrowType.GRENADE,
		});
		expect(projectileMetadata('tank-shell')).toEqual({
			_throwType: ThrowType.ROCKET,
			_projectileSprite: 'tank-shell',
			_trailParticle: VfxEffect.ROCKET_SMOKE,
			_explosionEffect: VfxEffect.ROCKET_EXPLOSION,
			_explosionSound: '/audio/sfx/explosives/tank-shell-explosion.ogg',
			_shakeIntensity: 6,
			_shakeDuration: 0.45,
			_wobbleScale: 0.1,
			_impactLingerSeconds: 0.3,
		});
		expect(() => projectileMetadata('granade')).toThrow('unknown projectile');
	});
});
