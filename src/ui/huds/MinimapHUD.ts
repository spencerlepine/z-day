/**
 * MinimapHUD — the landscape pixel-art map at top-right: a crop of the current map (overworld chunk
 * or indoor room) with the player held at the centre, a few edge-pinned location markers, and —
 * while the radar item is held — latched hostile blips.
 *
 * **Data strategy: decode the whole map once per map change, then slide it.** On every map
 * change the current map's manifest entry is decoded once, at 1px per tile, straight into the
 * canvas on screen; each frame only that canvas's CSS `transform` moves. The alternative —
 * re-cropping or re-decoding a radius around the player on a timer — was refuted by the sizes
 * involved: the largest chunk is ~92×96 tiles, under 9k pixels, so the whole map costs about as
 * much to decode once as a single crop would, and after that the per-frame cost is one style
 * write with nothing on a timer and no `getImageData`/`putImageData` ever repeated.
 *
 * **"No data" is one flat gray** (`--ui-minimap-no-data`), and three things share it: the screen's
 * own background shows through anywhere off the map's edge and through every transparent pixel,
 * and building footprints are painted over with the same token once, at decode time. The
 * footprint comes from the manifest's offline `blocked` runs (`gen-minimap.mjs`), so the runtime
 * needs no knowledge of tile gids and the full-screen map's `pixels` stay untouched.
 *
 * **Markers are a compass.** Doors, the boss and tamed dogs are the shared `MapMarkerLayer` — the
 * same one the full-screen map draws — in `OVERHANG` mode: one outside the viewport is pinned
 * *onto* the screen's edge, half of it hanging over the bezel, on the line from the player towards
 * it, so it slides along the border as the player walks. Hostile blips in radar mode are this
 * HUD's own and follow the same rule. Both live in a layer above the frame rather than inside its
 * clipped screen, or the overhang would be cut off.
 *
 * **A `_void` map is dark** while the player wears no light (`getLightRadius` is 0 — the same
 * read `VoidDarkness` takes): the screen goes black and only the door markers stay — no terrain,
 * player dot, blips, dogs or boss. Diffed every frame, so equipping goggles relights it at once.
 *
 * The bezel is the shared `.ui-map-frame` (COMPACT), the same bunker plate family as the full-screen
 * map's LARGE frame.
 *
 * **Radar mode samples through `RadarSampler`**, which owns the rules: latched once per sweep, a
 * `dt` clock, squared range tests. Contacts carry their **world** position,
 * re-projected every frame — the terrain scrolls under the player, so an offset latched at sample
 * time would drag the blip along with them between sweeps.
 *
 * Every element is created once (markers per map load, blips as the busiest sweep needs) and only
 * repositioned afterwards. The ticks happen only in the live-gameplay branch of the game loop, so
 * pause, menus, transitions and hit-stop freeze the minimap with no flag reaching this file.
 */
import { TILE_SIZE } from '../../constants';
import { player } from '../../entities/actors/Player';
import { ItemId } from '../../entities/items/ItemId';
import { gameStore } from '../../state/gameStore';
// Type-only: the systems are injected after construction rather than via the constructor.
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import type { MountedWeaponSystem } from '../../systems/gameplay/MountedWeaponSystem';
import {
	decodeRoomPixels,
	drawWorldImage,
	findMinimapRoom,
	loadMinimapManifest,
} from '../components/MapData';
import { OVERWORLD_MAP_ID } from '../../systems/world/OverworldStream';
import { MapMarkerLayer, MarkerEdge } from '../components/MapMarkerLayer';
import {
	MINIMAP_TILE_ART,
	MINIMAP_VIEWPORT_TILES,
	MINIMAP_VIEWPORT_TILES_WIDE,
} from '../components/MinimapViewport';
import { RadarSampler } from '../components/RadarSampler';
import { clampToViewportEdge } from '../components/ViewportEdge';
import {
	artPx,
	bunkerBevelCss,
	injectBunkerStyles,
} from '../styles/BunkerStyles';
import {
	MAP_FRAME_COMPACT_INSET_ART,
	MapFrameSize,
	onUiScaleChange,
	UI_THEME,
	uiArtFor,
	uiScale,
} from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/*
 * The panel follows the UI scale through the art pixel (`--ui-art`), so everything below is in art
 * pixels: CSS writes it through `artPx()`, and JS that positions by number multiplies by `art`
 * (whole px at every scale step). At 1280×720 one art pixel is 2px — an 8px tile, a 240×160 screen.
 */
/** The screen's size, in art pixels. */
const SCREEN_W_ART = MINIMAP_VIEWPORT_TILES_WIDE * MINIMAP_TILE_ART;
const SCREEN_H_ART = MINIMAP_VIEWPORT_TILES * MINIMAP_TILE_ART;

/**
 * How far the minimap's radar sweep reaches, in tiles.
 *
 * A little past the viewport's half-extents (15×10 tiles), so the radar still reports contacts
 * just off the edge — pinned there — without flooding the border with every enemy on the map.
 */
const MINIMAP_RADAR_RANGE_TILES = 18;

/** Seconds per blip re-sample. */
const MINIMAP_RADAR_SWEEP_INTERVAL = 2;

/** Radar mode is on only while the radar is worn in the off-hand slot (and still carried). */
function radarEquipped(): boolean {
	const state = gameStore.getState();
	return state.equippedOffhand === ItemId.RADAR && state.hasItem(ItemId.RADAR);
}

/** The bezel's thickness: the map screen sits this far in from the HUD's outer edge. */
const BEZEL_ART = MAP_FRAME_COMPACT_INSET_ART;

/** The frame's full height, in art pixels — exported so other top-right HUDs can sit below it. */
export const MINIMAP_FRAME_H_ART = SCREEN_H_ART + BEZEL_ART * 2;

/** Blip size — a touch over one tile, so a contact reads at a glance. */
const BLIP_ART = 4;
/** How far each corner of a blip is cut, making it a stepped plus-square rather than a box. */
const BLIP_CUT_ART = 1;

/** The player's dot: one tile's width, so it reads as "you are on this tile". */
const PLAYER_DOT_ART = MINIMAP_TILE_ART;

/**
 * The radar-mode badge: a riveted tab bolted over the bezel's top-right corner, holding a pixel
 * radar scope drawn for this size (`RADAR_BADGE_SRC`) — the radar item's own 1024px art turns to
 * speckle at a few dozen pixels. In art pixels: the tab's side,
 * how far it hangs past the top and right edges, and the scope (tab minus outline, band, recess).
 */
const RADAR_TAB_ART = 16;
const RADAR_TAB_OVERHANG_ART = 5;
const RADAR_BADGE_ART = 10;
const RADAR_BADGE_SRC = '/art/ui/hud/map/radar-badge.png';

export class MinimapHUD {
	private container: HTMLDivElement;
	private terrain: HTMLCanvasElement;
	private blipLayer: HTMLDivElement;
	private markers = new MapMarkerLayer(MarkerEdge.OVERHANG);
	private radarIcon: HTMLDivElement;
	/** Blip elements, reused across sweeps; surplus are hidden, not removed. */
	private blipEls: HTMLDivElement[] = [];
	private sampler = new RadarSampler(
		player,
		MINIMAP_RADAR_RANGE_TILES,
		MINIMAP_RADAR_SWEEP_INTERVAL,
	);
	/** The map the terrain canvas currently holds, so a stale async decode can tell it lost. */
	private mapId = '';
	/** Whether the current map is `_void`, and whether it is dark right now (no night vision). */
	private isVoid = false;
	private dark = false;
	/**
	 * Kept apart: the game loop's intent, and whether the radar item is held. The unlock
	 * doesn't hide anything — it only switches radar mode on.
	 */
	private wantVisible = false;
	private radarUnlocked = false;
	/**
	 * Manning a gun steps the minimap aside on its own, without touching `wantVisible` — so every
	 * path that restores the gameplay HUD still lands right, mounted or not. Diffed in `update`.
	 */
	private mountedWeaponSystem: MountedWeaponSystem | null = null;
	private mounted = false;
	/**
	 * The player position the terrain and blips were last placed against. Both only move when the
	 * player does (or on a sweep, which clears this), so a frame standing still costs one
	 * comparison instead of a style write per element. Markers diff their own transforms.
	 */
	private placedAtX = NaN;
	private placedAtY = NaN;
	/** Reused by every `markers.place` call, so the per-frame projection allocates no closure. */
	private projectFromX = 0;
	private projectFromY = 0;
	/** Screen px per art pixel at the live UI scale. Read after the shared styles set the scale. */
	private art: number;
	/** The decoded room's size in manifest pixels, and how many tiles each spans — kept to re-size on a scale change. */
	private terrainSource: {
		w: number;
		h: number;
		tilesPerPixel: number;
	} | null = null;
	private project = (worldX: number, worldY: number) => ({
		x: (worldX - this.projectFromX) * this.pxPerWorldPx(),
		y: (worldY - this.projectFromY) * this.pxPerWorldPx(),
	});

	/** Called when the minimap is clicked or tapped. */
	onClick: (() => void) | null = null;

	constructor() {
		injectBunkerStyles();
		this.art = uiArtFor(uiScale());

		this.container = document.createElement('div');
		this.container.id = 'hud-minimap';
		this.container.innerHTML = `
      <style>
        #hud-minimap {
          position: absolute;
          top: 0;
          right: 0;
          width: ${artPx(SCREEN_W_ART + BEZEL_ART * 2)};
          height: ${artPx(SCREEN_H_ART + BEZEL_ART * 2)};
          z-index: ${UILayer.HUD};
          pointer-events: none;
        }
        #hud-minimap .ui-map-frame {
          position: absolute;
          inset: 0;
          /* The one part of the minimap that takes touches: tapping it opens the world map. */
          pointer-events: auto;
          cursor: pointer;
        }
        /*
         * The background is the "no data" fill, so the edge of the map and every transparent
         * pixel need no drawing of their own — they are where the canvas isn't.
         */
        #hud-minimap .ui-map-frame__screen {
          background: var(--ui-minimap-no-data);
        }
        /* A _void map without night vision: nothing but the door markers above the frame. */
        #hud-minimap.minimap-dark .ui-map-frame__screen {
          background: var(--ui-bg-black);
        }
        #hud-minimap.minimap-dark .minimap-terrain,
        #hud-minimap.minimap-dark .minimap-player,
        #hud-minimap.minimap-dark .minimap-layer {
          visibility: hidden;
        }
        /*
         * Exactly over the screen but outside the frame's clip, so a pin centred on the screen's
         * edge can hang over the bezel. Same coordinates as the screen: 0,0 is its top-left.
         * Above the radar badge too: a marker pinned into that corner must not hide behind it.
         */
        #hud-minimap .minimap-pins {
          position: absolute;
          left: ${artPx(BEZEL_ART)};
          top: ${artPx(BEZEL_ART)};
          width: ${artPx(SCREEN_W_ART)};
          height: ${artPx(SCREEN_H_ART)};
          z-index: 3;
        }
        #hud-minimap .minimap-terrain {
          position: absolute;
          left: 0;
          top: 0;
          image-rendering: pixelated;
          will-change: transform;
        }
        #hud-minimap .minimap-layer {
          position: absolute;
          inset: 0;
        }
        /* Two tones of one red: a fill inside a darker edge, the corners cut to a stepped plus. */
        #hud-minimap .minimap-blip {
          position: absolute;
          left: 0;
          top: 0;
          width: ${artPx(BLIP_ART)};
          height: ${artPx(BLIP_ART)};
          background:
            linear-gradient(var(--ui-radar-blip-hostile), var(--ui-radar-blip-hostile))
              ${artPx(BLIP_CUT_ART)} ${artPx(BLIP_CUT_ART)} / ${artPx(BLIP_ART - BLIP_CUT_ART * 2)} ${artPx(BLIP_ART - BLIP_CUT_ART * 2)} no-repeat,
            var(--ui-radar-blip-hostile-edge);
          clip-path: ${blipShape()};
        }
        #hud-minimap .minimap-player {
          position: absolute;
          left: ${artPx((SCREEN_W_ART - PLAYER_DOT_ART) / 2)};
          top: ${artPx((SCREEN_H_ART - PLAYER_DOT_ART) / 2)};
          width: ${artPx(PLAYER_DOT_ART)};
          height: ${artPx(PLAYER_DOT_ART)};
          background: var(--ui-map-player-mark);
          box-shadow: inset 0 0 0 var(--ui-line) var(--ui-map-player-mark-edge);
        }
        /* A sibling of the frame, not a child, so the bezel's screen clip can't cut the overhang off. */
        #hud-minimap .minimap-radar-icon {
          --bv-outline: var(--ui-border-dark);
          --bv-frame-top: var(--ui-metal-light);
          --bv-frame: var(--ui-metal);
          --bv-frame-shade: var(--ui-metal-shade);
          --bv-recess: var(--ui-bg-black);
          --bv-face: var(--ui-panel-dark);
          --bv-face-shade: var(--ui-panel-dark);
          position: absolute;
          top: ${artPx(-RADAR_TAB_OVERHANG_ART)};
          right: ${artPx(-RADAR_TAB_OVERHANG_ART)};
          width: ${artPx(RADAR_TAB_ART)};
          height: ${artPx(RADAR_TAB_ART)};
          z-index: 2;
          display: grid;
          place-items: center;
        }
${bunkerBevelCss('#hud-minimap .minimap-radar-icon', { chamfer: 2, frame: 1, positioned: false })}
        #hud-minimap .minimap-radar-badge {
          width: ${artPx(RADAR_BADGE_ART)};
          height: ${artPx(RADAR_BADGE_ART)};
          background: url(${RADAR_BADGE_SRC}) 0 0 / 100% 100% no-repeat;
          image-rendering: pixelated;
        }
      </style>
    `;

		const frame = document.createElement('div');
		frame.className = `ui-map-frame ${MapFrameSize.COMPACT}`;
		frame.addEventListener('click', () => this.onClick?.());
		const screen = document.createElement('div');
		screen.className = 'ui-map-frame__screen';
		frame.appendChild(screen);
		this.container.appendChild(frame);

		// Bottom to top: terrain and the player's dot inside the clipped screen; then, above the
		// whole frame, blips under markers, so the boss's skull stays legible over its own contact.
		this.terrain = document.createElement('canvas');
		this.terrain.className = 'minimap-terrain';
		this.terrain.style.display = 'none';
		screen.appendChild(this.terrain);

		const dot = document.createElement('div');
		dot.className = 'minimap-player';
		screen.appendChild(dot);

		const pins = document.createElement('div');
		pins.className = 'minimap-pins';
		this.container.appendChild(pins);

		this.blipLayer = document.createElement('div');
		this.blipLayer.className = 'minimap-layer';
		pins.appendChild(this.blipLayer);
		pins.appendChild(this.markers.el);

		this.radarIcon = document.createElement('div');
		this.radarIcon.className = 'minimap-radar-icon';
		this.radarIcon.innerHTML = '<div class="minimap-radar-badge"></div>';
		this.container.appendChild(this.radarIcon);

		safeAreaRoot().appendChild(this.container);

		// Hidden until `index.ts` finishes booting and turns the gameplay HUD on — see SlotBarHUD.
		this.setVisible(false);

		// The CSS follows the art pixel by itself; the numbers JS positions by need re-reading.
		onUiScaleChange((scale) => {
			this.art = uiArtFor(scale);
			this.sizeTerrain();
			this.placedAtX = NaN;
		});
	}

	/** Screen px per world pixel: a tile is `MINIMAP_TILE_ART` art pixels across. */
	private pxPerWorldPx(): number {
		return (MINIMAP_TILE_ART * this.art) / TILE_SIZE;
	}

	/** The screen's size in screen px, at the live scale. */
	private screenW(): number {
		return SCREEN_W_ART * this.art;
	}

	private screenH(): number {
		return SCREEN_H_ART * this.art;
	}

	/** Scales the decoded terrain canvas up to the live tile size. */
	private sizeTerrain() {
		if (!this.terrainSource) return;
		const { w, h, tilesPerPixel } = this.terrainSource;
		// A manifest pixel spans `tilesPerPixel` tiles; the CSS size is what scales it up.
		const pxPerSourcePixel = tilesPerPixel * TILE_SIZE * this.pxPerWorldPx();
		this.terrain.style.width = `${w * pxPerSourcePixel}px`;
		this.terrain.style.height = `${h * pxPerSourcePixel}px`;
	}

	setEnemySystem(sys: EnemySystem) {
		this.markers.setEnemySystem(sys);
		// Hostiles only: no dog or rodent system is handed to the sampler, so none are sampled.
		this.sampler.setEnemySystem(sys);
	}

	setInteractableSystem(sys: InteractableSystem) {
		this.markers.setInteractableSystem(sys);
	}

	setDogSystem(sys: DogSystem) {
		this.markers.setDogSystem(sys);
	}

	setMountedWeaponSystem(sys: MountedWeaponSystem) {
		this.mountedWeaponSystem = sys;
	}

	/**
	 * Re-initialises for a new map. Called from each place `index.ts` populates a chunk (boot,
	 * resume, door transition), rather than by polling `currentMap` every frame.
	 */
	setMap(mapId: string, isVoid = false) {
		this.mapId = mapId;
		this.isVoid = isVoid;
		this.terrain.style.display = 'none';
		// Every latched contact and every door marker belongs to the map just left.
		this.sampler.clear();
		this.markers.reset();
		this.placedAtX = NaN;
		void this.decodeTerrain(mapId);
	}

	/** Decodes `mapId`'s pixels into the terrain canvas, once, and greys out its buildings. */
	private async decodeTerrain(mapId: string) {
		const manifest = await loadMinimapManifest();
		// The manifest is fetched once and cached, but the first call is async — a second map
		// change can land while it is in flight, and the older decode must not overwrite it.
		if (mapId !== this.mapId) return;
		const room = findMinimapRoom(manifest, mapId);
		if (!room) return;

		const { w, h } = room.rect;
		this.terrain.width = w;
		this.terrain.height = h;
		const ctx = this.terrain.getContext('2d')!;
		ctx.fillStyle = UI_THEME.minimapNoData;
		if (mapId === OVERWORLD_MAP_ID) {
			// The whole world image, the buildings of each area greyed where it lies on it.
			drawWorldImage(manifest, ctx);
			for (const area of manifest.rooms) {
				for (const [x, y, runW] of area.blocked) {
					ctx.fillRect(area.rect.x + x, area.rect.y + y, runW, 1);
				}
			}
		} else {
			decodeRoomPixels(room, ctx, 0, 0);
			for (const [x, y, runW] of room.blocked) ctx.fillRect(x, y, runW, 1);
		}

		this.terrainSource = { w, h, tilesPerPixel: manifest.tilesPerPixel };
		this.sizeTerrain();
		this.terrain.style.display = 'block';
		this.placedAtX = NaN;
	}

	/** Repositions everything around the player. Nothing here creates DOM except on a change. */
	update(dt: number) {
		const mounted = this.mountedWeaponSystem?.isMounted() ?? false;
		if (mounted !== this.mounted) {
			this.mounted = mounted;
			this.applyDisplay();
		}

		// Diffed: the only reason to touch the radar badge and blips is the instant it's equipped or taken off.
		const unlocked = radarEquipped();
		if (unlocked !== this.radarUnlocked) {
			this.radarUnlocked = unlocked;
			this.applyRadarMode();
		}

		const dark = this.isVoid && gameStore.getState().getLightRadius() === 0;
		if (dark !== this.dark) {
			this.dark = dark;
			this.container.classList.toggle('minimap-dark', dark);
			this.markers.setDoorsOnly(dark);
		}

		// Hoisted: `player` is a façade over the store, so each read is a store read.
		const playerCX = player.centerX;
		const playerCY = player.centerY;

		// Without the unlock there is no radar work at all — and the sampler's clock doesn't run, so
		// finding the radar mid-run starts a fresh sweep instead of revealing blips latched at boot.
		if (unlocked && this.sampler.update(dt)) this.placedAtX = NaN;

		if (playerCX !== this.placedAtX || playerCY !== this.placedAtY) {
			this.placedAtX = playerCX;
			this.placedAtY = playerCY;
			this.placeTerrain(playerCX, playerCY);
			if (unlocked) this.placeBlips(playerCX, playerCY);
		}

		// The boss and dogs move on their own, so markers sync and place every frame; the layer
		// writes only what actually moved.
		this.markers.sync();
		this.projectFromX = playerCX;
		this.projectFromY = playerCY;
		this.markers.place(this.project, this.screenW(), this.screenH());
	}

	/** The terrain moves opposite to the player so their spot stays under the centre dot. */
	private placeTerrain(playerCX: number, playerCY: number) {
		// Rounded to whole px so the pixelated canvas doesn't shimmer between screen pixels.
		const left = Math.round(
			this.screenW() / 2 - playerCX * this.pxPerWorldPx(),
		);
		const top = Math.round(this.screenH() / 2 - playerCY * this.pxPerWorldPx());
		this.terrain.style.transform = `translate(${left}px, ${top}px)`;
	}

	/** Re-projects every latched contact against where the player is *now*. */
	private placeBlips(playerCX: number, playerCY: number) {
		const contacts = this.sampler.contacts;
		for (let i = 0; i < contacts.length; i++) {
			let el = this.blipEls[i];
			if (!el) {
				el = document.createElement('div');
				el.className = 'minimap-blip';
				this.blipLayer.appendChild(el);
				this.blipEls.push(el);
			}
			el.style.display = 'block';
			const scale = this.pxPerWorldPx();
			const p = clampToViewportEdge(
				(contacts[i].worldX - playerCX) * scale,
				(contacts[i].worldY - playerCY) * scale,
				this.screenW(),
				this.screenH(),
			);
			const half = (BLIP_ART * this.art) / 2;
			const x = Math.round(this.screenW() / 2 + p.x - half);
			const y = Math.round(this.screenH() / 2 + p.y - half);
			el.style.transform = `translate(${x}px, ${y}px)`;
		}
		for (let i = contacts.length; i < this.blipEls.length; i++) {
			this.blipEls[i].style.display = 'none';
		}
	}

	/**
	 * The radar unlock's one visible effect beyond the blips: the corner badge appears. Nothing
	 * else about the minimap changes in radar mode.
	 */
	private applyRadarMode() {
		this.placedAtX = NaN;
		this.radarIcon.style.display = this.radarUnlocked ? '' : 'none';
		if (!this.radarUnlocked) {
			for (const el of this.blipEls) el.style.display = 'none';
		}
	}

	/** Shows or hides the minimap as far as the game loop is concerned. */
	setVisible(visible: boolean) {
		this.wantVisible = visible;
		// Re-read here as well as in `update`, so the frame the HUD comes up is already laid out.
		this.radarUnlocked = radarEquipped();
		this.applyRadarMode();
		this.applyDisplay();
	}

	private applyDisplay() {
		this.container.style.display =
			this.wantVisible && !this.mounted ? 'block' : 'none';
	}
}

/** A blip's outline: a square with each corner cut `BLIP_CUT_ART` in — a stepped plus. */
function blipShape(): string {
	const a = artPx(BLIP_CUT_ART);
	const b = artPx(BLIP_ART - BLIP_CUT_ART);
	const e = artPx(BLIP_ART);
	return `polygon(${a} 0, ${b} 0, ${b} ${a}, ${e} ${a}, ${e} ${b}, ${b} ${b}, ${b} ${e}, ${a} ${e}, ${a} ${b}, 0 ${b}, 0 ${a}, ${a} ${a})`;
}
