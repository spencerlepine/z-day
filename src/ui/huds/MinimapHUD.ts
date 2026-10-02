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
 * **Markers are a compass.** A marker inside the viewport sits on its spot; one outside is pinned
 * *onto* the screen's edge — its centre on the edge itself, half of it hanging over the bezel —
 * on the line from the player towards it (`clampToViewportEdge`), so it slides along the border
 * as the player walks. Hanging off the map is what says "this is out there, far". Hostile blips
 * in radar mode follow the same rule. Both live in a layer above the frame rather than inside
 * its clipped screen, or the overhang would be cut off.
 *
 * The bezel is the shared `.ui-map-frame` (COMPACT), the same component as the full-screen map's.
 * Doors are re-scanned only when `InteractableSystem` hands back a new door array, which happens
 * on a map load and when a door opens — never by reading the store per frame.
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
// Type-only: both systems are injected after construction rather than via the constructor.
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import { decodeRoomPixels, findMinimapRoom, loadMinimapManifest } from '../components/MapData';
import { RadarSampler } from '../components/RadarSampler';
import {
  injectSharedUIStyles,
  MAP_FRAME_INSET_PX,
  MapFrameSize,
  UI_THEME,
} from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/**
 * How many tiles the viewport spans vertically, edge to edge. With `MINIMAP_TILE_PX` this fixes
 * the height; the width is set separately, so widening the panel shows more tiles east–west
 * rather than zooming.
 */
const MINIMAP_VIEWPORT_TILES = 20;

/** On-screen size of one tile, in CSS px. An integer, so the pixelated scale-up stays crisp. */
const MINIMAP_TILE_PX = 6;

/** On-screen height of the panel: the viewport's tile count at `MINIMAP_TILE_PX` (120px). */
const MINIMAP_HEIGHT_PX = MINIMAP_VIEWPORT_TILES * MINIMAP_TILE_PX;

/** On-screen width of the panel — wider than tall, so it reads as a landscape strip. */
const MINIMAP_WIDTH_PX = 180;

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

/** Marker icons are 9×9 art drawn at 2×, integer-scaled so the pixels stay crisp. */
const MARKER_ICON_PX = 18;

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
const RADAR_ICON_PX = 60;
const RADAR_ICON_OVERHANG_TOP_PX = 13;
const RADAR_ICON_OVERHANG_RIGHT_PX = 22;

/** CSS px per world pixel: a tile is `MINIMAP_TILE_PX` px across. */
const SCALE = MINIMAP_TILE_PX / TILE_SIZE;

/** A kind of location marker. Adding a third is an entry here and in `MARKER_ICONS`. */
export enum MarkerKind {
  DOOR = 'door',
  BOSS = 'boss',
}

/** SpriteAtlas frames of `hud/map-marker-icons.json`. */
const MARKER_ICONS: Record<MarkerKind, string> = {
  [MarkerKind.DOOR]: 'map-marker-door',
  [MarkerKind.BOSS]: 'map-marker-skull',
};

/** A point on the viewport, as an offset from its centre in CSS pixels. */
export interface ViewportPoint {
  x: number;
  y: number;
}

/**
 * Where the centre of an icon goes on a `viewportW`×`viewportH` viewport, given the target's
 * offset from the viewport's centre (the player) in CSS px. **The one placement rule**, shared
 * by markers and radar blips.
 *
 * A target inside the viewport stays exactly where it is. One outside is pulled back along the
 * ray from the centre until it lies *on* the viewport's edge, so it points the right way and its
 * icon straddles the border — at most half of it hanging outside, whatever its size.
 */
export function clampToViewportEdge(
  dx: number,
  dy: number,
  viewportW: number,
  viewportH: number,
): ViewportPoint {
  const limitX = viewportW / 2;
  const limitY = viewportH / 2;
  // The fraction of the way out at which the ray meets each pair of edges; the nearer one wins.
  const t = Math.min(
    dx === 0 ? Infinity : limitX / Math.abs(dx),
    dy === 0 ? Infinity : limitY / Math.abs(dy),
  );
  if (t >= 1) return { x: dx, y: dy };
  return { x: dx * t, y: dy * t };
}

/** One placed marker: where it points in the world, and its element. */
interface Marker {
  worldX: number;
  worldY: number;
  el: HTMLDivElement;
}

export class MinimapHUD {
  private container: HTMLDivElement;
  private terrain: HTMLCanvasElement;
  private blipLayer: HTMLDivElement;
  private markerLayer: HTMLDivElement;
  private radarIcon: HTMLDivElement;
  private bossMarker: HTMLDivElement;
  /**
   * Door marker pool. The first `doorCount` are this map's doors; the rest are hidden, kept for a
   * later map with more doors. Rebuilt only when the door array changes identity.
   */
  private doorMarkers: Marker[] = [];
  private doorCount = 0;
  /** Blip elements, reused across sweeps; surplus are hidden, not removed. */
  private blipEls: HTMLDivElement[] = [];
  private sampler = new RadarSampler(player, MINIMAP_RADAR_RANGE_TILES, MINIMAP_RADAR_SWEEP_INTERVAL);
  private enemySystem: EnemySystem | null = null;
  private interactableSystem: InteractableSystem | null = null;
  /** The door array last turned into markers — compared by reference, see `syncDoorMarkers`. */
  private scannedDoors: readonly unknown[] | null = null;
  /** The map the terrain canvas currently holds, so a stale async decode can tell it lost. */
  private mapId = '';
  /**
   * Kept apart: the game loop's intent, and whether the radar collectible is found. The unlock
   * doesn't hide anything — it only switches radar mode on.
   */
  private wantVisible = false;
  private radarUnlocked = false;
  private radarIconBuilt = false;
  private bossShown = false;
  /**
   * The player position everything static was last placed against. Doors, the terrain and
   * latched blips only move when the player does (or on a rescan / sweep, which clear this), so
   * a frame standing still costs one comparison instead of a style write per element.
   */
  private placedAtX = NaN;
  private placedAtY = NaN;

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
         */
        #hud-minimap .minimap-pins {
          position: absolute;
          left: ${BEZEL_PX}px;
          top: ${BEZEL_PX}px;
          width: ${MINIMAP_WIDTH_PX}px;
          height: ${MINIMAP_HEIGHT_PX}px;
          z-index: 2;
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
        /* Positioned by transform from the screen's top-left; see \`place\`. */
        #hud-minimap .minimap-marker {
          position: absolute;
          left: 0;
          top: 0;
          width: ${MARKER_ICON_PX}px;
          height: ${MARKER_ICON_PX}px;
        }
        #hud-minimap .minimap-blip {
          position: absolute;
          left: 0;
          top: 0;
          width: ${BLIP_SIZE_PX}px;
          height: ${BLIP_SIZE_PX}px;
          border-radius: 50%;
          background: var(--ui-radar-blip-hostile);
          /* The player dot's dark ring, so a blip holds its edge over red-brown dirt too. */
          box-shadow: 0 0 0 1px var(--ui-border-dark);
        }
        #hud-minimap .minimap-player {
          position: absolute;
          left: ${(MINIMAP_WIDTH_PX - PLAYER_DOT_PX) / 2}px;
          top: ${(MINIMAP_HEIGHT_PX - PLAYER_DOT_PX) / 2}px;
          width: ${PLAYER_DOT_PX}px;
          height: ${PLAYER_DOT_PX}px;
          border-radius: 50%;
          background: var(--ui-text);
          box-shadow: 0 0 0 1px var(--ui-border-dark);
        }
        /* A sibling of the clipped frame, not a child — the chamfer would cut the overhang off. */
        #hud-minimap .minimap-radar-icon {
          position: absolute;
          top: -${RADAR_ICON_OVERHANG_TOP_PX}px;
          right: -${RADAR_ICON_OVERHANG_RIGHT_PX}px;
          width: ${RADAR_ICON_PX}px;
          height: ${RADAR_ICON_PX}px;
          z-index: 3;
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

    this.markerLayer = document.createElement('div');
    this.markerLayer.className = 'minimap-layer';
    pins.appendChild(this.markerLayer);

    // One boss element for the life of the HUD: at most one boss per map (see CLAUDE.md).
    this.bossMarker = this.createMarker(MarkerKind.BOSS);
    this.bossMarker.style.display = 'none';

    this.radarIcon = document.createElement('div');
    this.radarIcon.className = 'minimap-radar-icon';
    this.container.appendChild(this.radarIcon);

    safeAreaRoot().appendChild(this.container);

    // Hidden until `index.ts` finishes booting and turns the gameplay HUD on — see SlotBarHUD.
    this.setVisible(false);
  }

  setEnemySystem(sys: EnemySystem) {
    this.enemySystem = sys;
    // Hostiles only: no dog or rodent system is handed to the sampler, so none are sampled.
    this.sampler.setEnemySystem(sys);
  }

  setInteractableSystem(sys: InteractableSystem) { this.interactableSystem = sys; }

  /**
   * Re-initialises for a new map. Called from each place `index.ts` populates a chunk (boot,
   * resume, door transition), rather than by polling `currentMap` every frame.
   */
  setMap(mapId: string) {
    this.mapId = mapId;
    this.terrain.style.display = 'none';
    // Every latched contact and every door marker belongs to the map just left.
    this.sampler.clear();
    this.scannedDoors = null;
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
    if (this.syncDoorMarkers()) this.placedAtX = NaN;

    if (playerCX !== this.placedAtX || playerCY !== this.placedAtY) {
      this.placedAtX = playerCX;
      this.placedAtY = playerCY;
      this.placeStatic(playerCX, playerCY, unlocked);
    }

    // The boss moves on its own, so it is the one thing placed every frame. Read live rather than
    // cached, like the boss stat card: a killed boss is simply gone.
    const boss = this.enemySystem?.getBoss() ?? null;
    if (!!boss !== this.bossShown) {
      this.bossShown = !!boss;
      this.bossMarker.style.display = boss ? 'block' : 'none';
    }
    if (boss) this.place(this.bossMarker, boss.centerX - playerCX, boss.centerY - playerCY, MARKER_ICON_PX);
  }

  /** Places everything that only moves relative to the player: terrain, doors, latched blips. */
  private placeStatic(playerCX: number, playerCY: number, radar: boolean) {
    // The terrain moves opposite to the player so their spot stays under the centre dot.
    // Rounded to whole px so the pixelated canvas doesn't shimmer between screen pixels.
    const left = Math.round(MINIMAP_WIDTH_PX / 2 - playerCX * SCALE);
    const top = Math.round(MINIMAP_HEIGHT_PX / 2 - playerCY * SCALE);
    this.terrain.style.transform = `translate(${left}px, ${top}px)`;

    for (let i = 0; i < this.doorCount; i++) {
      const marker = this.doorMarkers[i];
      this.place(marker.el, marker.worldX - playerCX, marker.worldY - playerCY, MARKER_ICON_PX);
    }
    if (radar) this.placeBlips(playerCX, playerCY);
  }

  /**
   * Rebuilds the door markers when `InteractableSystem` hands back a different array — which it
   * does only on a rebuild of its cache (a map load, a door opening). An unchanged reference
   * means unchanged doors, so this is one comparison on every other frame. Returns whether it
   * rebuilt, so the caller re-places them.
   */
  private syncDoorMarkers(): boolean {
    const doors = this.interactableSystem?.getOpenedDoorsWithDestination();
    if (!doors || doors === this.scannedDoors) return false;
    this.scannedDoors = doors;

    // Elements are reused across rescans; only a map with more doors than any before adds one.
    for (let i = 0; i < doors.length; i++) {
      let marker = this.doorMarkers[i];
      if (!marker) {
        marker = { worldX: 0, worldY: 0, el: this.createMarker(MarkerKind.DOOR) };
        this.doorMarkers.push(marker);
      }
      // A door's x/y is its tile; the marker points at that tile's centre.
      marker.worldX = (doors[i].x + 0.5) * TILE_SIZE;
      marker.worldY = (doors[i].y + 0.5) * TILE_SIZE;
      marker.el.style.display = 'block';
    }
    for (let i = doors.length; i < this.doorMarkers.length; i++) {
      this.doorMarkers[i].el.style.display = 'none';
    }
    this.doorCount = doors.length;
    return true;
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
      this.place(el, contacts[i].worldX - playerCX, contacts[i].worldY - playerCY, BLIP_SIZE_PX);
    }
    for (let i = contacts.length; i < this.blipEls.length; i++) {
      this.blipEls[i].style.display = 'none';
    }
  }

  /** Centres `el` (`sizePx` square) on a world offset from the player, pinned to the edge. */
  private place(el: HTMLElement, worldDX: number, worldDY: number, sizePx: number) {
    const p = clampToViewportEdge(worldDX * SCALE, worldDY * SCALE, MINIMAP_WIDTH_PX, MINIMAP_HEIGHT_PX);
    const x = MINIMAP_WIDTH_PX / 2 + p.x - sizePx / 2;
    const y = MINIMAP_HEIGHT_PX / 2 + p.y - sizePx / 2;
    el.style.transform = `translate(${x}px, ${y}px)`;
  }

  private createMarker(kind: MarkerKind): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'minimap-marker';
    // spriteIconHtml fills the element and sets nearest-neighbour scaling inline.
    el.innerHTML = spriteIconHtml(MARKER_ICONS[kind]);
    this.markerLayer.appendChild(el);
    return el;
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
    this.container.style.display = visible ? 'block' : 'none';
  }
}
