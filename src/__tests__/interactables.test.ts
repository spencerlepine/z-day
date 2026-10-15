import { describe, expect, it } from 'vitest';
import { INTERACTABLES } from '../content/interactables';
import { VfxEffect } from '../entities/VfxEffect';
import {
	CHEST_SLOTS,
	DestroyedBehavior,
	INTERACTABLE_DEFS,
	InteractAction,
	InteractableType,
} from '../entities/world/InteractableRegistry';
import { MapObjectState } from '../entities/world/MapObjectState';

const oneOf = (values: object) => new Set<unknown>(Object.values(values));

describe('the interactable registry', () => {
	it('is the YAML under content/data/world/props and content/data/containers', () => {
		for (const [id, def] of Object.entries(INTERACTABLES))
			expect(INTERACTABLE_DEFS[id as InteractableType]).toBe(def);
	});

	it('lists exactly the ids of the InteractableType enum, each as its own type', () => {
		expect(Object.keys(INTERACTABLES).sort()).toEqual(
			Object.values(InteractableType).sort(),
		);
		for (const [id, def] of Object.entries(INTERACTABLES))
			expect(def.type).toBe(id);
	});

	it('holds only enum values in its enum-typed fields', () => {
		const states = oneOf(MapObjectState);
		const behaviors = oneOf(DestroyedBehavior);
		const actions = oneOf(InteractAction);
		const effects = oneOf(VfxEffect);
		for (const def of Object.values(INTERACTABLES)) {
			expect(states.has(def.minState), def.type).toBe(true);
			expect(behaviors.has(def.destroyedBehavior), def.type).toBe(true);
			if (def.interactAction)
				expect(actions.has(def.interactAction), def.type).toBe(true);
			if (def.smashEffect)
				expect(effects.has(def.smashEffect), def.type).toBe(true);
		}
	});

	it('draws every type with a frame per state', () => {
		for (const def of Object.values(INTERACTABLES)) {
			expect(def.sprites[MapObjectState.INTACT], def.type).toMatch(/\S/);
			expect(def.sprites[MapObjectState.DAMAGED], def.type).toMatch(/\S/);
		}
	});

	it('gives every chest the one fixed grid size', () => {
		for (const def of Object.values(INTERACTABLES))
			if (def.chestSlots !== undefined)
				expect(def.chestSlots, def.type).toBe(CHEST_SLOTS);
	});
});
