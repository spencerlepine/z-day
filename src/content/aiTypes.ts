import {
	DEFAULT_FLEE_SEARCH,
	DEFAULT_PATHING,
	type FleeConfig,
	type PathingConfig,
	type WanderConfig,
} from '../entities/actors/AiConfig';
import { loadMaps } from './yamlRegistry';

const MODULES = import.meta.glob<string>('/content/data/ai-types/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** `content/data/ai-types/rodent.yaml`: what every rodent shares. `pathing` and `flee.search` default. */
interface RodentAiYaml {
	spawnSafetyRadius: number;
	walkSoundInterval: number;
	wander: WanderConfig;
	flee: Omit<FleeConfig, 'search'> & Partial<Pick<FleeConfig, 'search'>>;
	pathing?: PathingConfig;
}

const AI_TYPES = loadMaps<RodentAiYaml>(MODULES);

/** The rodents' shared tuning; per-mob numbers are in each `passive-mobs/<id>.yaml`. */
export const RODENT_AI_CONFIG = (() => {
	const yaml = AI_TYPES.rodent;
	return {
		...yaml,
		pathing: yaml.pathing ?? DEFAULT_PATHING,
		flee: { ...yaml.flee, search: yaml.flee.search ?? DEFAULT_FLEE_SEARCH },
	};
})();
