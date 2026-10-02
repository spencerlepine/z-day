/**
 * MapOverlay — the full-screen world map, opened from gameplay with `Action.MAP_OPEN`.
 *
 * A dark see-through veil over the frozen game, and on it one near-full-screen panel: the world
 * minimap's static pixels (`world-minimap.json`, generated offline by `gen-minimap.mjs`), every
 * outdoor chunk at its `rect` over the world biome's terrain, which fills the gaps between them. No
 * pins, no labels, no fog — the pixels and a "you are here" mark.
 *
 * Its own surface rather than an inventory tab, opened and closed by `index.ts` the way the chest
 * is: the loop hands it the frame, in `InputMode.MAP`, until BACK.
 *
 * ### Camera
 *
 * Opens centred on the player at `DEFAULT_ZOOM_INDEX`, every time — the zoom is deliberately
 * ephemeral, reset on open and never stored. Arrows pan while held, at a constant *screen* speed
 * so a pan feels the same at every zoom; the view is clamped so it never runs past the world's
 * edge, and a view wider than the world simply centres it.
 *
 * Every zoom level is a whole number of *device* pixels per map pixel, so the map stays crisp
 * pixel art at every step rather than smearing at a fractional scale.
 *
 * ### Sizing
 *
 * The panel is a rectangle filling the window less a margin, so it fits any page shape — wide,
 * tall, phone — rather than a fixed aspect. Its canvas is re-measured every frame while open (a
 * resize or rotation just re-fits) and backed at `devicePixelRatio`, so a high-DPI screen gets
 * sharp map pixels instead of an upscaled blur. The camera is in map pixels throughout, so
 * nothing about the view changes when the panel does except how much of the world fits in it.
 *
 * **Indoors, the map still shows the overworld** — the inside of a building is never mapped. The
 * mark sits on the overworld door the building was entered by, however many rooms deep the player
 * has gone: each interior's manifest entry carries that `entrance`, derived offline from the
 * map-id tree, so it needs no state and is right straight after loading a save made indoors. The
 * area tab names the chunk that door is on.
 *
 * ### Chrome
 *
 * The bezel is the shared `.ui-map-frame` (LARGE) — the same component as the minimap HUD's, so
 * the two read as one device at two sizes. Everything else drawn over the screen is static CSS,
 * never repainted by `draw()`: a faint reticle grid, a tab naming the area, a north mark, and a
 * one-line legend for the player's mark. The grid is fixed to the *screen*, not the world — it is
 * the display's reticle, which is why it doesn't pan with the map.
 */
import { Action, Input } from '../../components/Input';
import { TILE_SIZE } from '../../constants';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import {
  drawWorldImage,
  loadMinimapManifest,
  type MinimapManifest,
  type MinimapRoom,
} from '../components/MapData';
import { UILayer } from '../Layers';
import { HintSource, menuKeyHint, type KeyHint } from '../MenuKeyHintHUD';
import { injectSharedUIStyles, MapFrameSize, pixelCorners, UI_THEME, uiPx } from '../styles/SharedStyles';

/**
 * Zoom steps, as multiples of the largest whole scale at which the entire world fits the panel.
 * Index 0 is the whole world; each step after shows less of it, larger.
 */
const ZOOM_LEVELS = [1, 2, 3, 4, 6];

/** Where every opening starts — enough to see the chunk the player is in and its neighbours. */
const DEFAULT_ZOOM_INDEX = 1;

/** Pan speed while an arrow is held, in CSS pixels per second — the same feel at every zoom. */
const PAN_SPEED_PX = 360;

/** The "you are here" mark's side, in CSS px — never smaller than one map pixel. */
const PLAYER_MARK_MIN_PX = 6;

/** Gap between the panel and the window's sides and top, in UI units — scales with the UI. */
const FRAME_MARGIN_U = 16;

/**
 * Extra room under the panel for the key-hint strip in the bottom-right corner, in UI units:
 * the strip's keycap row (~20u) plus a little air above it.
 */
const HINT_STRIP_RESERVE_U = 24;

/** Spacing of the reticle grid over the screen, in CSS px. */
const RETICLE_CELL_PX = 48;

const HINTS: KeyHint[] = [
  { action: Action.BACK, label: 'Close' },
  { action: Action.ZOOM_OUT, pairedAction: Action.ZOOM_IN, label: 'Zoom' },
];

export class MapOverlay {
  private input: Input;
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private manifest: MinimapManifest | null = null;
  /** The terrain and every outdoor chunk, composited once at 1px per map pixel; each frame crops and scales it. */
  private world: HTMLCanvasElement | null = null;
  private isOpen = false;
  private zoomIndex = DEFAULT_ZOOM_INDEX;
  /** Camera centre, in map pixels. */
  private centerX = 0;
  private centerY = 0;
  /** The player's mark, in map pixels, or null when there is nowhere to put it. */
  private mark: { x: number; y: number } | null = null;
  /** What was last drawn, so a still frame doesn't redraw the canvas. */
  private drawnKey = '';
  /** The area tab's name line — written on open, not per frame. */
  private areaName: HTMLElement;

  constructor(input: Input) {
    injectSharedUIStyles();
    injectStyles();
    this.input = input;

    this.root = document.createElement('div');
    this.root.id = 'map-overlay';
    this.root.innerHTML = `
      <div class="map-overlay__frame ui-map-frame ${MapFrameSize.LARGE}">
        <div class="ui-map-frame__screen map-overlay__screen">
          <canvas class="map-overlay__canvas"></canvas>
          <div class="map-overlay__reticle"></div>
          <div class="map-overlay__tab">
            <span class="map-overlay__tab-label">Area map</span>
            <span class="map-overlay__tab-name"></span>
          </div>
          <div class="map-overlay__north">N</div>
          <div class="map-overlay__legend"><i class="map-overlay__swatch"></i>You</div>
        </div>
      </div>`;
    this.canvas = this.root.querySelector('canvas')!;
    this.areaName = this.root.querySelector('.map-overlay__tab-name')!;
    this.ctx = this.canvas.getContext('2d')!;
    (document.getElementById('game-container') || document.body).appendChild(this.root);

    void this.load();
  }

  private async load() {
    const manifest = await loadMinimapManifest();
    const world = document.createElement('canvas');
    world.width = manifest.imageWidth;
    world.height = manifest.imageHeight;
    const ctx = world.getContext('2d')!;
    drawWorldImage(manifest, ctx);
    this.manifest = manifest;
    this.world = world;
    // Opened before the manifest arrived: centre now that there is something to centre on.
    if (this.isOpen) this.recentre();
  }

  /** Shows the map centred on the player at the default zoom. */
  open() {
    this.isOpen = true;
    this.root.style.display = 'flex';
    this.zoomIndex = DEFAULT_ZOOM_INDEX;
    this.recentre();
    menuKeyHint.set(HintSource.MAP, HINTS);
  }

  close() {
    this.isOpen = false;
    this.root.style.display = 'none';
    menuKeyHint.set(HintSource.MAP, null);
  }

  /** Zoom and pan for this frame, then redraw if anything moved. */
  update(dt: number) {
    if (!this.isOpen) return;
    // Re-asserted every frame (it diffs), so a keyboard→controller switch relabels the keys.
    menuKeyHint.set(HintSource.MAP, HINTS);
    this.fitCanvas();

    if (this.input.justPressed(Action.ZOOM_IN)) this.zoomIndex = Math.min(this.zoomIndex + 1, ZOOM_LEVELS.length - 1);
    if (this.input.justPressed(Action.ZOOM_OUT)) this.zoomIndex = Math.max(this.zoomIndex - 1, 0);

    const step = ((PAN_SPEED_PX * this.dpr()) / this.scale()) * dt;
    if (this.input.isActive(Action.LEFT)) this.centerX -= step;
    if (this.input.isActive(Action.RIGHT)) this.centerX += step;
    if (this.input.isActive(Action.UP)) this.centerY -= step;
    if (this.input.isActive(Action.DOWN)) this.centerY += step;
    this.clampCamera();
    this.draw();
  }

  /** Puts the camera on the player and refreshes their mark and the area tab. */
  private recentre() {
    this.mark = this.playerPoint();
    this.areaName.textContent = this.areaChunk()?.name ?? '';
    const fallback = this.manifest
      ? { x: this.manifest.imageWidth / 2, y: this.manifest.imageHeight / 2 } : { x: 0, y: 0 };
    ({ x: this.centerX, y: this.centerY } = this.mark ?? fallback);
    this.fitCanvas();
    this.clampCamera();
    this.drawnKey = '';
    this.draw();
  }

  /** The player's spot on the world image, in map pixels. */
  private playerPoint(): { x: number; y: number } | null {
    if (!this.manifest) return null;
    const { currentMap } = gameStore.getState();
    const chunk = this.manifest.rooms.find((r) => r.mapId === currentMap);
    if (chunk) {
      const perPixel = TILE_SIZE * this.manifest.tilesPerPixel;
      return { x: chunk.rect.x + player.centerX / perPixel, y: chunk.rect.y + player.centerY / perPixel };
    }
    // Indoors: the overworld door the building was entered by (see the docblock).
    return this.manifest.interiors.find((r) => r.mapId === currentMap)?.entrance ?? null;
  }

  /**
   * The outdoor chunk the player is in — or, indoors, the one their building's door is on: the
   * first segment of the map id (`001-002_room` → `001_overworld`).
   */
  private areaChunk(): MinimapRoom | null {
    if (!this.manifest) return null;
    const chunkId = `${gameStore.getState().currentMap.split(/[-_]/)[0]}_overworld`;
    return this.manifest.rooms.find((r) => r.mapId === chunkId) ?? null;
  }

  /**
   * Device pixels per map pixel at the current zoom — always a whole number. The base is the
   * largest whole scale at which the entire world fits the panel's *shorter* fit, so zoom index 0
   * shows all of it whatever the panel's shape.
   */
  private scale(): number {
    if (!this.manifest) return 1;
    const fit = Math.floor(Math.min(
      this.canvas.width / this.manifest.imageWidth,
      this.canvas.height / this.manifest.imageHeight,
    ));
    return Math.max(1, fit) * ZOOM_LEVELS[this.zoomIndex];
  }

  private dpr(): number {
    return window.devicePixelRatio || 1;
  }

  /** Keeps the canvas backing store the panel's on-screen size in device pixels. */
  private fitCanvas() {
    const frame = this.canvas.parentElement!;
    const w = Math.round(frame.clientWidth * this.dpr());
    const h = Math.round(frame.clientHeight * this.dpr());
    if (w === this.canvas.width && h === this.canvas.height) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.drawnKey = '';
  }

  /** Holds the view inside the world; a view wider than the world centres it on that axis. */
  private clampCamera() {
    if (!this.manifest) return;
    const scale = this.scale();
    const axis = (center: number, viewPx: number, worldPx: number) => {
      const half = viewPx / scale / 2;
      if (half * 2 >= worldPx) return worldPx / 2;
      return Math.min(Math.max(center, half), worldPx - half);
    };
    this.centerX = axis(this.centerX, this.canvas.width, this.manifest.imageWidth);
    this.centerY = axis(this.centerY, this.canvas.height, this.manifest.imageHeight);
  }

  private draw() {
    if (!this.world || this.canvas.width === 0) return;
    const scale = this.scale();
    // Snapped to whole device pixels, so a pan never lands map pixels on a half-pixel and shimmers.
    const left = Math.round(this.centerX * scale - this.canvas.width / 2);
    const top = Math.round(this.centerY * scale - this.canvas.height / 2);
    const key = `${left},${top},${scale},${this.canvas.width},${this.canvas.height}`;
    if (key === this.drawnKey) return;
    this.drawnKey = key;

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // The whole world image, placed so the camera centre lands mid-canvas; the canvas clips it.
    ctx.drawImage(this.world, -left, -top, this.world.width * scale, this.world.height * scale);

    if (this.mark) {
      const outline = Math.round(this.dpr());
      const size = Math.max(Math.round(PLAYER_MARK_MIN_PX * this.dpr()), scale);
      const x = Math.round(this.mark.x * scale - left - size / 2);
      const y = Math.round(this.mark.y * scale - top - size / 2);
      ctx.fillStyle = UI_THEME.bgBlack;
      ctx.fillRect(x - outline, y - outline, size + outline * 2, size + outline * 2);
      ctx.fillStyle = UI_THEME.confirmText;
      ctx.fillRect(x, y, size, size);
    }
  }
}

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /* The veil: the frozen game stays faintly visible behind it, so the map reads as an overlay. */
    #map-overlay {
      position: fixed;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--ui-bg-deep) 82%, transparent);
      z-index: ${UILayer.MENU};
    }
    /*
     * Pinned in from every edge rather than given a size or an aspect, so it is whatever rectangle
     * the window leaves — with extra room at the bottom for the key-hint strip. The bezel itself is
     * the shared \`.ui-map-frame\`; this only places it.
     */
    .map-overlay__frame {
      position: absolute;
      top: ${uiPx(FRAME_MARGIN_U)};
      left: ${uiPx(FRAME_MARGIN_U)};
      right: ${uiPx(FRAME_MARGIN_U)};
      bottom: ${uiPx(FRAME_MARGIN_U + HINT_STRIP_RESERVE_U)};
    }
    .map-overlay__screen {
      background: var(--ui-bg-deep);
    }
    .map-overlay__canvas {
      display: block;
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
    }
    /*
     * The reticle: hairlines every RETICLE_CELL_PX, plus a brighter pair through the centre — the
     * crosshair a pan is steering. Translucent ivory, so it reads over grass, dirt and the void
     * alike without hiding any of them.
     */
    .map-overlay__reticle {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        linear-gradient(color-mix(in srgb, var(--ui-text) 22%, transparent), color-mix(in srgb, var(--ui-text) 22%, transparent))
          50% 0 / 1px 100% no-repeat,
        linear-gradient(color-mix(in srgb, var(--ui-text) 22%, transparent), color-mix(in srgb, var(--ui-text) 22%, transparent))
          0 50% / 100% 1px no-repeat,
        repeating-linear-gradient(90deg, color-mix(in srgb, var(--ui-text) 7%, transparent) 0 1px, transparent 1px ${RETICLE_CELL_PX}px),
        repeating-linear-gradient(0deg, color-mix(in srgb, var(--ui-text) 7%, transparent) 0 1px, transparent 1px ${RETICLE_CELL_PX}px);
    }
    /*
     * The labels share one look: a small chamfered plate of the bezel's own panel colour, lit
     * hairline inside, so they read as part of the hardware rather than as text floating on
     * the map.
     */
    .map-overlay__tab,
    .map-overlay__north,
    .map-overlay__legend {
      position: absolute;
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
      padding: var(--ui-space-xs) var(--ui-space-sm);
      background: var(--ui-panel-dark);
      box-shadow: inset 0 0 0 var(--ui-line) var(--ui-border);
      clip-path: ${pixelCorners(3)};
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      line-height: 1;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ui-text-secondary);
      pointer-events: none;
    }
    .map-overlay__tab {
      top: var(--ui-space-sm);
      left: var(--ui-space-sm);
      padding: var(--ui-space-sm) var(--ui-space-md);
    }
    .map-overlay__tab-label {
      color: var(--ui-text-dim);
    }
    .map-overlay__tab-name {
      color: var(--ui-text-accent);
      font-size: var(--ui-font-heading);
    }
    /* Square, so the letter sits like a compass rose's cap. */
    .map-overlay__north {
      top: var(--ui-space-sm);
      right: var(--ui-space-sm);
      width: ${uiPx(28)};
      height: ${uiPx(28)};
      padding: 0;
      justify-content: center;
      color: var(--ui-text-accent);
    }
    .map-overlay__legend {
      bottom: var(--ui-space-sm);
      left: var(--ui-space-sm);
      font-size: var(--ui-font-caption);
    }
    /* The player's mark in miniature — same fill and outline \`draw()\` paints. */
    .map-overlay__swatch {
      width: ${uiPx(8)};
      height: ${uiPx(8)};
      background: var(--ui-confirm-text);
      box-shadow: 0 0 0 var(--ui-line) var(--ui-bg-black);
    }
  `;
  document.head.appendChild(style);
}
