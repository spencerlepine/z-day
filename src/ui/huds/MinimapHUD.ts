/**
 * MinimapHUD — the landscape pixel-art map at top-right: a crop of the current map (overworld chunk
 * or indoor room) with the player held at the centre, a few edge-pinned location markers, and —
 * once the radar collectible is found — latched hostile blips.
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
 * The bezel is the shared `.ui-map-frame` (COMPACT), the same component as the full-screen map's.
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
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
// Type-only: the systems are injected after construction rather than via the constructor.
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import type { MountedWeaponSystem } from '../../systems/gameplay/MountedWeaponSystem';
import { decodeRoomPixels, findMinimapRoom, loadMinimapManifest } from '../components/MapData';
import { MapMarkerLayer, MarkerEdge } from '../components/MapMarkerLayer';
import { MINIMAP_TILE_PX, MINIMAP_VIEWPORT_TILES, MINIMAP_WIDTH_PX } from '../components/MinimapViewport';
import { RadarSampler } from '../components/RadarSampler';
import { clampToViewportEdge } from '../components/ViewportEdge';
import {
  injectSharedUIStyles,
  MAP_FRAME_INSET_PX,
  MapFrameSize,
  UI_THEME,
} from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/** On-screen height of the panel: the viewport's tile count at `MINIMAP_TILE_PX` (120px). */
const MINIMAP_HEIGHT_PX = MINIMAP_VIEWPORT_TILES * MINIMAP_TILE_PX;

/**
 * How far the minimap's radar sweep reaches, in tiles.
 *
 * A little past the viewport's half-extents (15×10 tiles), so the radar still reports contacts
 * just off the edge — pinned there — without flooding the border with every enemy on the map.
 */
const MINIMAP_RADAR_RANGE_TILES = 18;

/** Seconds per blip re-sample. */
const MINIMAP_RADAR_SWEEP_INTERVAL = 2;

/** The bezel's thickness: the map screen sits this far in from the HUD's outer edge. */
const BEZEL_PX = MAP_FRAME_INSET_PX[MapFrameSize.COMPACT];

/** Blip diameter — a touch over one tile (6px), so a contact reads at a glance. */
const BLIP_SIZE_PX = 8;

/** The player's dot: one tile's width, so it reads as "you are on this tile". */
const PLAYER_DOT_PX = MINIMAP_TILE_PX;

/**
 * The radar-mode badge on the top-right corner, and how far its box hangs past each edge.
 *
 * The box is much bigger than the radar looks, because the item sprite's art fills only the
 * middle ~40% × 70% of its 1024px frame; at this size the visible radar is about 24×40px. The
 * overhangs are uneven for the same reason — tuned so the *drawn* radar, not its transparent
 * margin, pokes a few px past the top and right edges.
 */
const RADAR_ICON_PX = 40;
const RADAR_ICON_OVERHANG_TOP_PX = 12;
const RADAR_ICON_OVERHANG_RIGHT_PX = 15;

/** CSS px per world pixel: a tile is `MINIMAP_TILE_PX` px across. */
const SCALE = MINIMAP_TILE_PX / TILE_SIZE;

export class MinimapHUD {
  private container: HTMLDivElement;
  private terrain: HTMLCanvasElement;
  private blipLayer: HTMLDivElement;
  private markers = new MapMarkerLayer(MarkerEdge.OVERHANG);
  private radarIcon: HTMLDivElement;
  /** Blip elements, reused across sweeps; surplus are hidden, not removed. */
  private blipEls: HTMLDivElement[] = [];
  private sampler = new RadarSampler(player, MINIMAP_RADAR_RANGE_TILES, MINIMAP_RADAR_SWEEP_INTERVAL);
  /** The map the terrain canvas currently holds, so a stale async decode can tell it lost. */
  private mapId = '';
  /**
   * Kept apart: the game loop's intent, and whether the radar collectible is found. The unlock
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
  private radarIconBuilt = false;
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
  private project = (worldX: number, worldY: number) => ({
    x: (worldX - this.projectFromX) * SCALE,
    y: (worldY - this.projectFromY) * SCALE,
  });

  constructor() {
    injectSharedUIStyles();

    this.container = document.createElement('div');
    this.container.id = 'hud-minimap';
    this.container.innerHTML = `
      <style>
        #hud-minimap {
          position: absolute;
          top: 0;
          right: 0;
          width: ${MINIMAP_WIDTH_PX + BEZEL_PX * 2}px;
          height: ${MINIMAP_HEIGHT_PX + BEZEL_PX * 2}px;
          z-index: ${UILayer.HUD};
          pointer-events: none;
        }
        #hud-minimap .ui-map-frame {
          position: absolute;
          inset: 0;
        }
        /*
         * The background is the "no data" fill, so the edge of the map and every transparent
         * pixel need no drawing of their own — they are where the canvas isn't.
         */
        #hud-minimap .ui-map-frame__screen {
          background: var(--ui-minimap-no-data);
        }
        /*
         * Exactly over the screen but outside the frame's clip, so a pin centred on the screen's
         * edge can hang over the bezel. Same coordinates as the screen: 0,0 is its top-left.
         * Above the radar badge too: a marker pinned into that corner must not hide behind it.
         */
        #hud-minimap .minimap-pins {
          position: absolute;
          left: ${BEZEL_PX}px;
          top: ${BEZEL_PX}px;
          width: ${MINIMAP_WIDTH_PX}px;
          height: ${MINIMAP_HEIGHT_PX}px;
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
        #hud-minimap .minimap-blip {
          position: absolute;
          left: 0;
          top: 0;
          width: ${BLIP_SIZE_PX}px;
          height: ${BLIP_SIZE_PX}px;
          border-radius: 1px;
          /* Two tones of one red: the fill inside a darker hairline edge. */
          background: var(--ui-radar-blip-hostile);
          box-shadow: inset 0 0 0 1px var(--ui-radar-blip-hostile-edge);
        }
        #hud-minimap .minimap-player {
          position: absolute;
          left: ${(MINIMAP_WIDTH_PX - PLAYER_DOT_PX) / 2}px;
          top: ${(MINIMAP_HEIGHT_PX - PLAYER_DOT_PX) / 2}px;
          width: ${PLAYER_DOT_PX}px;
          height: ${PLAYER_DOT_PX}px;
          background: var(--ui-map-player-mark);
          box-shadow: inset 0 0 0 1px var(--ui-map-player-mark-edge);
        }
        /* A sibling of the clipped frame, not a child — the chamfer would cut the overhang off. */
        #hud-minimap .minimap-radar-icon {
          position: absolute;
          top: -${RADAR_ICON_OVERHANG_TOP_PX}px;
          right: -${RADAR_ICON_OVERHANG_RIGHT_PX}px;
          width: ${RADAR_ICON_PX}px;
          height: ${RADAR_ICON_PX}px;
          z-index: 2;
        }
        /*
         * spriteIconHtml sets nearest-neighbour inline, which is right for 16px item art scaled
         * up but speckles a 1024px sprite scaled down ~20×. Smooth it for this one icon.
         */
        #hud-minimap .minimap-radar-icon > div {
          image-rendering: auto !important;
        }
      </style>
    `;

    const frame = document.createElement('div');
    frame.className = `ui-map-frame ${MapFrameSize.COMPACT}`;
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
    this.container.appendChild(this.radarIcon);

    safeAreaRoot().appendChild(this.container);

    // Hidden until `index.ts` finishes booting and turns the gameplay HUD on — see SlotBarHUD.
    this.setVisible(false);
  }

  setEnemySystem(sys: EnemySystem) {
    this.markers.setEnemySystem(sys);
    // Hostiles only: no dog or rodent system is handed to the sampler, so none are sampled.
    this.sampler.setEnemySystem(sys);
  }

  setInteractableSystem(sys: InteractableSystem) { this.markers.setInteractableSystem(sys); }

  setDogSystem(sys: DogSystem) { this.markers.setDogSystem(sys); }

  setMountedWeaponSystem(sys: MountedWeaponSystem) { this.mountedWeaponSystem = sys; }

  /**
   * Re-initialises for a new map. Called from each place `index.ts` populates a chunk (boot,
   * resume, door transition), rather than by polling `currentMap` every frame.
   */
  setMap(mapId: string) {
    this.mapId = mapId;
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
    decodeRoomPixels(room, ctx, 0, 0);
    ctx.fillStyle = UI_THEME.minimapNoData;
    for (const [x, y, runW] of room.blocked) ctx.fillRect(x, y, runW, 1);

    // A manifest pixel spans `tilesPerPixel` tiles; the CSS size is what scales it up.
    const pxPerSourcePixel = manifest.tilesPerPixel * TILE_SIZE * SCALE;
    this.terrain.style.width = `${w * pxPerSourcePixel}px`;
    this.terrain.style.height = `${h * pxPerSourcePixel}px`;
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

    // Diffed: the only reason to touch the radar badge and blips is the instant it's found.
    const unlocked = gameStore.getState().hasCollected(ItemId.RADAR);
    if (unlocked !== this.radarUnlocked) {
      this.radarUnlocked = unlocked;
      this.applyRadarMode();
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
    this.markers.place(this.project, MINIMAP_WIDTH_PX, MINIMAP_HEIGHT_PX);
  }

  /** The terrain moves opposite to the player so their spot stays under the centre dot. */
  private placeTerrain(playerCX: number, playerCY: number) {
    // Rounded to whole px so the pixelated canvas doesn't shimmer between screen pixels.
    const left = Math.round(MINIMAP_WIDTH_PX / 2 - playerCX * SCALE);
    const top = Math.round(MINIMAP_HEIGHT_PX / 2 - playerCY * SCALE);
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
      const p = clampToViewportEdge(
        (contacts[i].worldX - playerCX) * SCALE,
        (contacts[i].worldY - playerCY) * SCALE,
        MINIMAP_WIDTH_PX,
        MINIMAP_HEIGHT_PX,
      );
      const x = MINIMAP_WIDTH_PX / 2 + p.x - BLIP_SIZE_PX / 2;
      const y = MINIMAP_HEIGHT_PX / 2 + p.y - BLIP_SIZE_PX / 2;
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
    // Built lazily, once the HUD is actually up: the sprite atlas is loaded by then, but not
    // necessarily when the HUD is constructed, and an unloaded frame would latch an empty badge.
    if (this.radarUnlocked && this.wantVisible && !this.radarIconBuilt) {
      this.radarIcon.innerHTML = spriteIconHtml('radar');
      this.radarIconBuilt = true;
    }
    this.radarIcon.style.display = this.radarUnlocked ? 'block' : 'none';
    if (!this.radarUnlocked) {
      for (const el of this.blipEls) el.style.display = 'none';
    }
  }

  /** Shows or hides the minimap as far as the game loop is concerned. */
  setVisible(visible: boolean) {
    this.wantVisible = visible;
    // Re-read here as well as in `update`, so the frame the HUD comes up is already laid out.
    this.radarUnlocked = gameStore.getState().hasCollected(ItemId.RADAR);
    this.applyRadarMode();
    this.applyDisplay();
  }

  private applyDisplay() {
    this.container.style.display = this.wantVisible && !this.mounted ? 'block' : 'none';
  }
}
