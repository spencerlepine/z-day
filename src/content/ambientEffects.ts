import { parse } from 'yaml';
import { loadEntries } from './yamlRegistry';

/**
 * Ambient status effects: the `effects` a biome (`content/data/biomes/`) or an area
 * (`content/data/world/areas/`) lists are applied to the player while they stand in it, as the
 * debuffs of `content/data/status-effects/` of the same id. An area's list overrides its biome's,
 * and an empty area list means "no opinion", so the biome underneath still applies.
 */
interface WithEffects {
	id: string;
	effects: string[];
}

const BIOMES = loadEntries<WithEffects>(
	import.meta.glob<string>('/content/data/biomes/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
);
const AREAS = loadEntries<WithEffects>(
	import.meta.glob<string>('/content/data/world/areas/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
);

// Each overworld map (the id the manifest's areas carry) is one area of content/data/world/areas/.
const MAP_AREA = new Map(
	(
		parse(
			Object.values(
				import.meta.glob<string>('/content/data/maps/overworld.yaml', {
					query: '?raw',
					import: 'default',
					eager: true,
				}),
			)[0],
		) as { maps: { id: string; area: string }[] }
	).maps.map((m) => [m.id, m.area]),
);

/**
 * The effects in force at a spot: the area map's own if it lists any, else its biome's. `mapId` is
 * the overworld map the player stands in (null in the open), `biomeId` the biome under them.
 */
export function ambientEffectsAt(
	mapId: string | null,
	biomeId: string | null,
): readonly string[] {
	const area = mapId ? AREAS[MAP_AREA.get(mapId) ?? '']?.effects : undefined;
	if (area?.length) return area;
	return (biomeId && BIOMES[biomeId]?.effects) || [];
}
