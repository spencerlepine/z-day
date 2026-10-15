import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import { join } from 'path';
import { servedFile } from '../../content/servedPaths';
import { WORLD_EFFECTS } from '../content/worldEffects';
import {
	effectPhase,
	isWorldEffectType,
	WORLD_EFFECT_DEFS,
	WorldEffectType,
} from '../entities/world/WorldEffectRegistry';

describe('WorldEffectRegistry', () => {
	it('lists exactly the ids of the WorldEffectType enum', () => {
		expect(Object.keys(WORLD_EFFECTS).sort()).toEqual(
			Object.values(WorldEffectType).sort(),
		);
	});

	it('is the YAML under content/data/world/effects, keyed by every id', () => {
		for (const type of Object.values(WorldEffectType))
			expect(WORLD_EFFECT_DEFS[type]).toBe(WORLD_EFFECTS[type]);
	});

	it('every type has a def whose atlas exists', () => {
		for (const type of Object.values(WorldEffectType)) {
			const def = WORLD_EFFECT_DEFS[type];
			expect(def.atlas.startsWith('/art/world/shared/vfx/')).toBe(true);
			expect(
				existsSync(join(__dirname, '..', '..', servedFile(def.atlas))),
			).toBe(true);
		}
	});

	it('validates types from map JSON', () => {
		expect(isWorldEffectType('steam')).toBe(true);
		expect(isWorldEffectType('lava')).toBe(false);
	});

	it('phase is stable and in range', () => {
		for (const id of ['006_overworld_fx_001', '006_overworld_fx_002', 'x']) {
			const p = effectPhase(id, 12);
			expect(p).toBe(effectPhase(id, 12));
			expect(p).toBeGreaterThanOrEqual(0);
			expect(p).toBeLessThan(12);
		}
	});
});
