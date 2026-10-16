import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import type { MapInteractable } from '../../entities/world/InteractableRegistry';

/** `src/assets/maps`, where the generated overworld manifest, its chunks and the indoor rooms live. */
export const MAPS_DIR = resolve(__dirname, '../../assets/maps');

interface ManifestArea {
	id: string;
	name: string;
	rect: { x: number; y: number; width: number; height: number };
	difficulty: string;
	ambientMusic: string;
	boss?: {
		id: string;
		type: string;
		zone: { x: number; y: number; radius: number };
	};
}

export interface OverworldManifest {
	id: string;
	origin: { x: number; y: number };
	width: number;
	height: number;
	chunkSize: number;
	layers: string[];
	spawnX: number;
	spawnY: number;
	chunks: { cx: number; cy: number; tilesets: string[] }[];
	areas: ManifestArea[];
	interactables: MapInteractable[];
}

export const overworldManifest = (): OverworldManifest =>
	JSON.parse(
		readFileSync(resolve(MAPS_DIR, 'overworld/manifest.json'), 'utf-8'),
	);

/** What the per-area tests read of an overworld area, as the generator wrote them before the world was streamed. */
export interface AreaMap {
	id: string;
	name: string;
	difficulty: string;
	ambientMusic: string;
	width: number;
	height: number;
	spawnX: number;
	spawnY: number;
	interactables: MapInteractable[];
}

/**
 * Each overworld area with the interactables inside its rect, moved to area-local tiles. Area spawns are
 * not kept; `spawnX/Y` is the world spawn in the area that holds it, else the area's centre.
 */
export function overworldAreas(): AreaMap[] {
	const m = overworldManifest();
	return m.areas.map((a) => {
		const inside = (i: { x: number; y: number }) =>
			i.x >= a.rect.x &&
			i.y >= a.rect.y &&
			i.x < a.rect.x + a.rect.width &&
			i.y < a.rect.y + a.rect.height;
		const holdsSpawn = inside({ x: m.spawnX, y: m.spawnY });
		return {
			id: a.id,
			name: a.name,
			difficulty: a.difficulty,
			ambientMusic: a.ambientMusic,
			width: a.rect.width,
			height: a.rect.height,
			spawnX: holdsSpawn ? m.spawnX - a.rect.x : a.rect.width >> 1,
			spawnY: holdsSpawn ? m.spawnY - a.rect.y : a.rect.height >> 1,
			interactables: m.interactables.filter(inside).map((i) => ({
				...i,
				x: i.x - a.rect.x,
				y: i.y - a.rect.y,
				...((i as { arrival?: { x: number; y: number } }).arrival && {
					arrival: {
						x: (i as { arrival: { x: number } }).arrival.x - a.rect.x,
						y: (i as { arrival: { y: number } }).arrival.y - a.rect.y,
					},
				}),
			})),
		};
	});
}

/** The indoor rooms' files as written (they are not streamed). */
export function roomMaps<T = Record<string, unknown>>(): (T & {
	id: string;
})[] {
	return readdirSync(MAPS_DIR)
		.filter((f) => /^\d{3}(-\d{3})+_room\.json$/.test(f))
		.map((f) => JSON.parse(readFileSync(resolve(MAPS_DIR, f), 'utf-8')));
}
