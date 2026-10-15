import type { ItemMetadata, ThrowType } from '../entities/items/ItemRegistry';
import type { VfxEffect } from '../entities/VfxEffect';
import { loadEntries } from './yamlRegistry';

/** One entry of `content/data/projectiles/*.yaml`; the fields are documented in its `_common.yaml`. */
export interface ProjectileDef {
	id: string;
	throwType: ThrowType;
	sprite: string;
	trailParticle: VfxEffect | '';
	explosionEffect: VfxEffect | '';
	explosionSound: string;
	shake: { intensity: number; duration: number } | null;
	rocketFlight: { wobbleScale: number; impactLingerSeconds: number } | null;
	groundEffect: VfxEffect | '';
}

const MODULES = import.meta.glob<string>('/content/data/projectiles/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every projectile by id. */
export const PROJECTILES = loadEntries<ProjectileDef>(MODULES);

/**
 * A projectile as the metadata keys the throwable engine reads (`_throwType`, `_projectileSprite`, ...), so an
 * item or an ability that names it flies it with no other change. A field left empty in the YAML is left out,
 * which is the engine's default. Throws on an unknown id: a typo must not fly as a plain grenade.
 */
export function projectileMetadata(id: string): ItemMetadata {
	const p = PROJECTILES[id];
	if (!p) throw new Error(`unknown projectile "${id}"`);
	return {
		_throwType: p.throwType,
		...(p.sprite && { _projectileSprite: p.sprite }),
		...(p.trailParticle && { _trailParticle: p.trailParticle }),
		...(p.explosionEffect && { _explosionEffect: p.explosionEffect }),
		...(p.explosionSound && { _explosionSound: p.explosionSound }),
		...(p.shake && {
			_shakeIntensity: p.shake.intensity,
			_shakeDuration: p.shake.duration,
		}),
		...(p.rocketFlight && {
			_wobbleScale: p.rocketFlight.wobbleScale,
			_impactLingerSeconds: p.rocketFlight.impactLingerSeconds,
		}),
		...(p.groundEffect && { _groundEffect: p.groundEffect }),
	};
}
