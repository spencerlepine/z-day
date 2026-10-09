/**
 * MapMarkerLayer — the location markers both map surfaces draw: discovered doors, the boss and tamed
 * dogs, gathered from the live systems and edge-pinned with `clampToViewportEdge`. Radar blips
 * are deliberately not here — they are the minimap's alone, drawn on top of this by the HUD.
 *
 * The owner supplies the projection, so the layer knows nothing about how its host draws terrain
 * (the minimap slides one map, the full-screen map crops and zooms the world). It only ever sees
 * "this world point is this far from the viewport's centre, in CSS px".
 *
 * **Doors are a discovery.** Only a passage to an overworld map is marked — never a door into a room. A door gets a marker once the player has opened it or walked through
 * it (either way — coming through a door discovers the one back: `traversedPassages`). A threshold
 * or trail exit is a transition from the moment it spawns, so without this every passage out of a
 * map would be marked before the player had found it.
 *
 * **Cheap per frame by construction.** Doors are rebuilt only when `InteractableSystem` hands back
 * a new array (a map load, a door opening); everything else is a reused element, and `place`
 * writes a transform only when it changed — so a host may call `sync` + `place` every frame and a
 * frame standing still touches no DOM.
 */
import { TILE_SIZE } from '../../constants';
import type { TransitionZone } from '../../entities/world/MapTransition';
import { gameStore } from '../../state/gameStore';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
// Type-only: the systems are injected after construction rather than via the constructor.
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import { clampToViewportEdge, type ViewportPoint } from './ViewportEdge';
import { uiScale } from '../styles/SharedStyles';

/** Indoor rooms are the `*_room` maps; a door into one is never marked, only one that leads to an overworld map. */
function leadsOutdoors(door: TransitionZone): boolean {
	return !door.destination.endsWith('_room');
}

/** A kind of location marker. Adding another is an entry here and in `MARKER_ICONS`. */
export enum MarkerKind {
	DOOR = 'door',
	BOSS = 'boss',
	TAMED_DOG = 'tamed_dog',
}

/** SpriteAtlas frames of `hud/map-marker-icons.json`. */
const MARKER_ICONS: Record<MarkerKind, string> = {
	[MarkerKind.DOOR]: 'map-marker-door',
	[MarkerKind.BOSS]: 'map-marker-skull',
	[MarkerKind.TAMED_DOG]: 'map-marker-dog',
};

/** Marker icons are 9×9 art, drawn at an integer multiple so the pixels stay crisp. */
const MARKER_ART_PX = 9;

/** Twice the UI scale, rounded to a whole multiple (2× at the 1× reference) so it grows with the screen. */
function markerIconPx(): number {
	return MARKER_ART_PX * Math.max(2, Math.round(uiScale() * 2));
}

/** How an off-screen marker sits on the viewport's edge. */
export enum MarkerEdge {
	/** Centred on the edge, half hanging past it — for a host whose pins live outside its clip. */
	OVERHANG = 'overhang',
	/** Pulled in by its own size, so all of it stays on a screen that clips. */
	INSIDE = 'inside',
}

/** A world point's offset from the viewport's centre, in CSS px. */
export type MarkerProjection = (
	worldX: number,
	worldY: number,
) => ViewportPoint;

/** Whether a world point is on uncovered ground — the full-screen map's fog of war. */
export type MarkerReveal = (worldX: number, worldY: number) => boolean;

interface Marker {
	worldX: number;
	worldY: number;
	sizePx: number;
	el: HTMLDivElement;
	shown: boolean;
	/** The transform last written, so an unmoved marker costs a string compare. */
	transform: string;
}

export class MapMarkerLayer {
	readonly el: HTMLDivElement;
	private edge: MarkerEdge;
	/** Pools: the first `*Count` are live, the rest hidden for a later map that needs more. */
	private doors: Marker[] = [];
	private doorCount = 0;
	private dogs: Marker[] = [];
	private dogCount = 0;
	/** At most one boss per map (see AGENTS.md). Built on first sight, once the atlas is loaded. */
	private boss: Marker | null = null;
	/** Whether the boss is alive on this map — kept apart from `boss.shown`, which `place` may veto. */
	private bossAlive = false;
	/** The door array last turned into markers — compared by reference. */
	private scannedDoors: readonly unknown[] | null = null;
	private enemySystem: EnemySystem | null = null;
	private dogSystem: DogSystem | null = null;
	private interactableSystem: InteractableSystem | null = null;
	/** Dogs and the boss withheld — the minimap in a `_void` map's dark shows doors alone. */
	private doorsOnly = false;

	constructor(edge: MarkerEdge) {
		this.edge = edge;
		this.el = document.createElement('div');
		this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
	}

	setEnemySystem(sys: EnemySystem) {
		this.enemySystem = sys;
	}

	setDogSystem(sys: DogSystem) {
		this.dogSystem = sys;
	}

	setInteractableSystem(sys: InteractableSystem) {
		this.interactableSystem = sys;
	}

	/** Withholds every marker but the doors while on. */
	setDoorsOnly(on: boolean) {
		this.doorsOnly = on;
	}

	/** Forgets the door scan, for a map change. */
	reset() {
		this.scannedDoors = null;
	}

	/** Hides every marker — for a host whose current view has nowhere to put them. */
	clear() {
		for (const m of this.doors) this.show(m, false);
		for (const m of this.dogs) this.show(m, false);
		if (this.boss) this.show(this.boss, false);
		this.bossAlive = false;
		this.doorCount = this.dogCount = 0;
		this.scannedDoors = null;
	}

	/** Re-reads the doors (on a new array only), tamed dogs and the boss from the live systems. */
	sync() {
		const doors = this.interactableSystem?.getOpenedDoorsWithDestination();
		// A rescan on a new array is enough: a passage is only ever traversed by a map change, which
		// respawns the interactables and so hands back a new array.
		if (doors && doors !== this.scannedDoors) {
			this.scannedDoors = doors;
			let shown = 0;
			for (const door of doors) {
				if (!leadsOutdoors(door) || !this.isDiscovered(door)) continue;
				const m =
					this.doors[shown] ?? this.pushMarker(this.doors, MarkerKind.DOOR);
				// A door is a tile rectangle (one tile, or an area exit's span); the marker points at its centre.
				m.worldX = (door.x + door.width / 2) * TILE_SIZE;
				m.worldY = (door.y + door.height / 2) * TILE_SIZE;
				this.show(m, true);
				shown++;
			}
			for (let i = shown; i < this.doors.length; i++)
				this.show(this.doors[i], false);
			this.doorCount = shown;
		}

		// Wild dogs never get one — the marker is "where's my dog", not a radar contact.
		let dogs = 0;
		for (const dog of this.dogSystem?.getDogs() ?? []) {
			if (!dog.tamed) continue;
			const m =
				this.dogs[dogs] ?? this.pushMarker(this.dogs, MarkerKind.TAMED_DOG);
			m.worldX = dog.centerX;
			m.worldY = dog.centerY;
			this.show(m, true);
			dogs++;
		}
		for (let i = dogs; i < this.dogCount; i++) this.show(this.dogs[i], false);
		this.dogCount = dogs;

		// Read live: a killed boss is simply gone.
		const boss = this.enemySystem?.getBoss() ?? null;
		if (boss) {
			this.boss ??= this.createMarker(MarkerKind.BOSS);
			this.boss.worldX = boss.centerX;
			this.boss.worldY = boss.centerY;
		}
		this.bossAlive = !!boss;
		if (this.boss) this.show(this.boss, this.bossAlive);
	}

	/** Whether the player has found `door` on the current map — see the docblock. */
	private isDiscovered(door: TransitionZone): boolean {
		if (door.opened) return true;
		const { currentMap, isPassageTraversed } = gameStore.getState();
		return !!currentMap && isPassageTraversed(currentMap, door.destination);
	}

	/**
	 * Centres every live marker on its projected spot on a `viewportW`×`viewportH` viewport. With
	 * `isRevealed`, a door or the boss standing on fogged ground is hidden instead; tamed dogs are
	 * never fogged — they are the player's own, like the player's mark.
	 */
	place(
		project: MarkerProjection,
		viewportW: number,
		viewportH: number,
		isRevealed?: MarkerReveal,
	) {
		for (let i = 0; i < this.doorCount; i++)
			this.placeRevealed(
				this.doors[i],
				project,
				viewportW,
				viewportH,
				isRevealed,
			);
		if (this.doorsOnly) {
			for (let i = 0; i < this.dogCount; i++) this.show(this.dogs[i], false);
			if (this.boss) this.show(this.boss, false);
			return;
		}
		for (let i = 0; i < this.dogCount; i++) {
			this.show(this.dogs[i], true);
			this.placeOne(this.dogs[i], project, viewportW, viewportH);
		}
		if (this.boss && this.bossAlive)
			this.placeRevealed(this.boss, project, viewportW, viewportH, isRevealed);
	}

	private placeRevealed(
		m: Marker,
		project: MarkerProjection,
		w: number,
		h: number,
		isRevealed?: MarkerReveal,
	) {
		const shown = !isRevealed || isRevealed(m.worldX, m.worldY);
		this.show(m, shown);
		if (shown) this.placeOne(m, project, w, h);
	}

	private placeOne(m: Marker, project: MarkerProjection, w: number, h: number) {
		const sizePx = markerIconPx();
		if (sizePx !== m.sizePx) {
			m.sizePx = sizePx;
			m.el.style.width = m.el.style.height = `${sizePx}px`;
			m.transform = '';
		}
		const o = project(m.worldX, m.worldY);
		const inset = this.edge === MarkerEdge.INSIDE ? m.sizePx : 0;
		const p = clampToViewportEdge(o.x, o.y, w - inset, h - inset);
		const t = `translate(${Math.round(w / 2 + p.x - m.sizePx / 2)}px, ${Math.round(h / 2 + p.y - m.sizePx / 2)}px)`;
		if (t === m.transform) return;
		m.transform = t;
		m.el.style.transform = t;
	}

	private show(m: Marker, shown: boolean) {
		if (m.shown === shown) return;
		m.shown = shown;
		m.el.style.display = shown ? 'block' : 'none';
	}

	private pushMarker(pool: Marker[], kind: MarkerKind): Marker {
		const m = this.createMarker(kind);
		pool.push(m);
		return m;
	}

	private createMarker(kind: MarkerKind): Marker {
		const sizePx = markerIconPx();
		const el = document.createElement('div');
		el.style.cssText = `position:absolute;left:0;top:0;width:${sizePx}px;height:${sizePx}px;display:none;`;
		// spriteIconHtml fills the element and sets nearest-neighbour scaling inline.
		el.innerHTML = spriteIconHtml(MARKER_ICONS[kind]);
		// The skull stays on top of whatever it stands beside, so everything else goes under it.
		if (kind !== MarkerKind.BOSS && this.boss)
			this.el.insertBefore(el, this.boss.el);
		else this.el.appendChild(el);
		return { worldX: 0, worldY: 0, sizePx, el, shown: false, transform: '' };
	}
}
