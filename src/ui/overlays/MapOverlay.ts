/**
 * MapOverlay — the full-screen world map, opened from gameplay with `Action.MAP_OPEN`.
 *
 * A dark see-through veil over the frozen game, and on it one near-full-screen panel: the world
 * minimap's static pixels (`world-minimap.json`, generated offline by `gen-minimap.mjs`), every
 * outdoor chunk at its `rect` over the world biome's terrain, which fills the gaps between them —
 * under a fog of war the player clears by walking, with pins, names and markers on top (see Fog
 * and Chrome below).
 *
 * Its own surface rather than an inventory tab, opened and closed by `index.ts` the way the chest
 * is: the loop hands it the frame, in `InputMode.MAP`, until BACK.
 *
 * ### Camera
 *
 * Opens centred on the player, every time, at the closest zoom step that still fits the whole of
 * their area chunk — the zoom is deliberately ephemeral, reset on open and never stored. Arrows pan
 * while held, at a constant *screen* speed so a pan feels the same at every zoom; only the camera's
 * centre is clamped to the world, so the player stays centred even beside the world's edge.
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
 * map-id tree, so it needs no state and is right straight after loading a save made indoors.
 *
 * ### Fog
 *
 * The world starts black and is uncovered as the player walks the overworld: `MapDiscovery`
 * (`ui/components/`, ticked from the game loop) owns which cells are uncovered and persists them.
 * This surface only draws them — one canvas at the world image's resolution, rebuilt on every
 * opening (the world is frozen while it is up), black with a hard-edged disc cleared per
 * uncovered cell, and scaled with the terrain so its edge steps in whole map pixels. It sits over
 * the terrain and under everything else. A chunk's pin and name show once the player has *entered*
 * that chunk (`visitedLocations`), not when its pin's pixel is uncovered; doors (once discovered —
 * see `MapMarkerLayer`) and the boss show only on uncovered ground, while the player's mark and tamed dogs always show. With
 * `debugRuntime.overlayEnabled` the fog is see-through and every pin and marker shows.
 *
 * ### Chrome
 *
 * The bezel is the shared `.ui-map-frame` (LARGE) — the same component as the minimap HUD's, so
 * the two read as one device at two sizes. On the map itself, every outdoor chunk has a red pin at
 * its centre (the manifest's `pinX`/`pinY`), and the one the centre crosshair hovers shows its name
 * on a plate above it; the pins are painted by `draw()`, the names are DOM labels it moves. Outdoors, the minimap's markers — doors, the
 * boss, tamed dogs, but never radar blips — are gathered from the live systems on open. Anything
 * off screen, the player's mark included, pins to the screen's edge on the line towards it
 * (`clampToViewportEdge`, the minimap's rule). The rest
 * is static CSS: a faint reticle grid fixed to the *screen*, not the world — it is the display's
 * reticle, which is why it doesn't pan — and a one-line legend for the player's mark.
 */
import { Action, Input } from '../../components/Input';
import { DEBUG_MODE, debugRuntime } from '../../constants';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import {
  chunkToMapPoint,
  drawWorldImage,
  loadMinimapManifest,
  type MinimapManifest,
  type MinimapRoom,
} from '../components/MapData';
import { DiscoveryGrid, paintFog, type MapDiscovery } from '../components/MapDiscovery';
// Type-only: the systems are injected after construction rather than via the constructor.
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import { MapMarkerLayer, MarkerEdge } from '../components/MapMarkerLayer';
import { clampToViewportEdge } from '../components/ViewportEdge';
import { UILayer } from '../Layers';
import { HintSource, menuKeyHint, type KeyHint } from '../MenuKeyHintHUD';
import { MAP_FRAME_INSET_PX, MapFrameSize, UI_THEME, uiPx, uiPxValue } from '../styles/SharedStyles';
import { artPx, bunkerBevelCss, injectBunkerStyles, PLATE_ART, plateCss, UI_BUNKER_CLASS } from '../styles/BunkerStyles';

/**
 * Zoom steps, as multiples of the largest whole scale at which the entire world fits the panel.
 * Index 0 is the whole world; each step after shows less of it, larger.
 */
const ZOOM_LEVELS = [1, 2, 3, 4, 6, 8, 12, 16];

/** Fallback opening zoom, used only when there is no area chunk to fit (see `fitAreaZoomIndex`). */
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
  { action: Action.ZOOM_OUT, pairedAction: Action.ZOOM_IN, label: 'Zoom' },
  { action: Action.BACK, label: 'Close' },
];

/**
 * The area pin, as pixel art: `R` body, `H` highlight, `S` stem; the bottom row's stem is the tip
 * that sits on the area's centre.
 */
const PIN_ART = [
  '.RRR.',
  'RRHRR',
  'RRRRR',
  '.RRR.',
  '..S..',
  '..S..',
];

/** CSS px per pin art pixel — rounded to whole device pixels when drawn. */
const PIN_PIXEL_PX = 2;

/**
 * How close the centre crosshair — the map's cursor, steered by panning — must come to a pin for
 * its town's name to show, in UI units. Measured on screen, so it feels the same at every zoom.
 */
const PIN_HOVER_RADIUS_U = 40;

/** The fog's opacity, 0–255: opaque in play, see-through in the debug view (`debugRuntime`). */
const FOG_ALPHA = 255;
const FOG_DEBUG_ALPHA = 128;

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
  /** One name label per outdoor chunk, built once the manifest loads, repositioned by `draw()`. */
  private labelLayer: HTMLElement;
  private labels: { room: MinimapRoom; el: HTMLElement }[] = [];
  /** Doors, the boss and tamed dogs, in map pixels — gathered on open, since the world is frozen. */
  private markers = new MapMarkerLayer(MarkerEdge.INSIDE);
  /** The chunk the markers stand on, or null indoors, where they are hidden. */
  private markerChunk: MinimapRoom | null = null;
  /** Injected by `index.ts`; until it is, nothing is uncovered and the whole map is fogged. */
  private discovery: MapDiscovery | null = null;
  /** The uncovered cells as of this opening — the world is frozen while the map is up. */
  private grid: DiscoveryGrid | null = null;
  /** The fog over the world image, at its resolution — rebuilt on every opening. */
  private fog: HTMLCanvasElement | null = null;
  /** The debug view, read once per opening: see-through fog, every pin and marker shown. */
  private seeThrough = false;
  /** Each pin's head as last drawn, in canvas (device) px — what a `DEBUG_MODE` click hit-tests. */
  private pinHeads: { mapId: string; x: number; y: number }[] = [];
  /** `DEBUG_MODE` only: a click on a pin hands its chunk here. Injected by `index.ts`. */
  private onDebugTeleport: ((mapId: string) => void) | null = null;

  constructor(input: Input) {
    injectBunkerStyles();
    injectStyles();
    this.input = input;

    this.root = document.createElement('div');
    this.root.id = 'map-overlay';
    this.root.className = UI_BUNKER_CLASS;
    this.root.innerHTML = `
      <div class="map-overlay__plate">Field Map</div>
      <div class="map-overlay__frame ui-map-frame ${MapFrameSize.LARGE}">
        <div class="ui-map-frame__screen map-overlay__screen">
          <canvas class="map-overlay__canvas"></canvas>
          <div class="map-overlay__reticle"></div>
          <div class="map-overlay__labels"></div>
          <div class="map-overlay__legend"><i class="map-overlay__swatch"></i>You</div>
        </div>
      </div>`;
    this.canvas = this.root.querySelector('canvas')!;
    this.labelLayer = this.root.querySelector('.map-overlay__labels')!;
    // Under the town labels, so a name stays legible over a marker standing on it.
    this.labelLayer.before(this.markers.el);
    this.ctx = this.canvas.getContext('2d')!;
    if (DEBUG_MODE) {
      const screen = this.root.querySelector<HTMLElement>('.map-overlay__screen')!;
      screen.addEventListener('click', (e) => this.handleDebugClick(e));
      screen.addEventListener('mousemove', (e) => {
        screen.style.cursor = this.pinAt(e) ? 'pointer' : '';
      });
    }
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
    for (const room of manifest.rooms) {
      const el = document.createElement('div');
      el.className = 'map-overlay__label';
      el.textContent = room.name;
      this.labelLayer.appendChild(el);
      this.labels.push({ room, el });
    }
    // Opened before the manifest arrived: centre now that there is something to centre on.
    if (this.isOpen) this.recentre();
  }

  setEnemySystem(sys: EnemySystem) { this.markers.setEnemySystem(sys); }

  setDogSystem(sys: DogSystem) { this.markers.setDogSystem(sys); }

  setInteractableSystem(sys: InteractableSystem) { this.markers.setInteractableSystem(sys); }

  setMapDiscovery(discovery: MapDiscovery) { this.discovery = discovery; }

  /** Dev-only: clicking a pin teleports to its chunk. Never wired outside `DEBUG_MODE`. */
  setOnDebugTeleport(cb: (mapId: string) => void) { this.onDebugTeleport = cb; }

  /** The pin under a mouse event, by the same radius the crosshair hover uses, or null. */
  private pinAt(e: MouseEvent): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.dpr();
    const x = (e.clientX - rect.left) * dpr;
    const y = (e.clientY - rect.top) * dpr;
    let best = (uiPxValue(PIN_HOVER_RADIUS_U) * dpr) ** 2;
    let hit: string | null = null;
    for (const pin of this.pinHeads) {
      const d2 = (pin.x - x) ** 2 + (pin.y - y) ** 2;
      if (d2 <= best) {
        best = d2;
        hit = pin.mapId;
      }
    }
    return hit;
  }

  private handleDebugClick(e: MouseEvent) {
    if (!this.isOpen || !this.onDebugTeleport) return;
    const mapId = this.pinAt(e);
    if (!mapId) return;
    debugRuntime.log(`[DEBUG] map teleport → ${mapId}`);
    this.onDebugTeleport(mapId);
  }

  /** Shows the map centred on the player, zoomed to fit the area they are in. */
  open() {
    this.isOpen = true;
    this.root.style.display = 'flex';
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

  /** Puts the camera on the player, zooms to their area, and refreshes their mark. */
  private recentre() {
    this.buildFog();
    this.mark = this.playerPoint();
    this.collectMarkers();
    const area = this.areaChunk();
    const fallback = this.manifest
      ? { x: this.manifest.imageWidth / 2, y: this.manifest.imageHeight / 2 } : { x: 0, y: 0 };
    ({ x: this.centerX, y: this.centerY } = this.mark ?? fallback);
    this.fitCanvas();
    this.zoomIndex = area ? this.fitAreaZoomIndex(area) : DEFAULT_ZOOM_INDEX;
    this.clampCamera();
    this.drawnKey = '';
    this.draw();
  }

  /** The outdoor chunk the player is standing in, or null indoors. */
  private currentChunk(): MinimapRoom | null {
    const { currentMap } = gameStore.getState();
    return this.manifest?.rooms.find((r) => r.mapId === currentMap) ?? null;
  }

  /** A world-pixel point on the current chunk, as map pixels on the world image. */
  private toMap(chunk: MinimapRoom, worldX: number, worldY: number): { x: number; y: number } {
    return chunkToMapPoint(this.manifest!, chunk, worldX, worldY);
  }

  /**
   * Paints the fog for this opening: `bgBlack` over the whole world image, a disc cleared around
   * every uncovered cell (`paintFog`). At the world image's own resolution, so `draw()` scales it
   * with the terrain and its pixel-stepped edge lands on whole map pixels.
   */
  private buildFog() {
    const manifest = this.manifest;
    if (!manifest) return;
    this.seeThrough = debugRuntime.overlayEnabled;
    this.grid = this.discovery?.gridFor(manifest)
      ?? new DiscoveryGrid(manifest.imageWidth, manifest.imageHeight, manifest.tilesPerPixel);
    if (!this.fog) {
      this.fog = document.createElement('canvas');
      this.fog.width = manifest.imageWidth;
      this.fog.height = manifest.imageHeight;
    }
    const ctx = this.fog.getContext('2d')!;
    const image = ctx.createImageData(manifest.imageWidth, manifest.imageHeight);
    const rgb = [1, 3, 5].map((o) => parseInt(UI_THEME.bgBlack.slice(o, o + 2), 16)) as [number, number, number];
    const alpha = this.seeThrough ? FOG_DEBUG_ALPHA : FOG_ALPHA;
    paintFog(this.grid, image.data, image.width, image.height, rgb, alpha);
    ctx.putImageData(image, 0, 0);
  }

  /** Whether a point on the current chunk is uncovered — always, in the debug view. */
  private isRevealed = (worldX: number, worldY: number): boolean => {
    if (this.seeThrough) return true;
    if (!this.grid || !this.markerChunk) return false;
    const p = this.toMap(this.markerChunk, worldX, worldY);
    return this.grid.isRevealedAt(p.x, p.y);
  };

  /**
   * Syncs the shared markers once per opening — the world is frozen while the map is up.
   * Outdoors only: an interior has no place on the world image to put its occupants.
   */
  private collectMarkers() {
    this.markerChunk = this.currentChunk();
    if (this.markerChunk) this.markers.sync();
    else this.markers.clear();
  }

  /** The player's spot on the world image, in map pixels. */
  private playerPoint(): { x: number; y: number } | null {
    if (!this.manifest) return null;
    const { currentMap } = gameStore.getState();
    const chunk = this.currentChunk();
    if (chunk) return this.toMap(chunk, player.centerX, player.centerY);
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
  private scale(zoomIndex = this.zoomIndex): number {
    if (!this.manifest) return 1;
    const fit = Math.floor(Math.min(
      this.canvas.width / this.manifest.imageWidth,
      this.canvas.height / this.manifest.imageHeight,
    ));
    return Math.max(1, fit) * ZOOM_LEVELS[zoomIndex];
  }

  /** The closest zoom step at which the whole of `area` still fits the panel. */
  private fitAreaZoomIndex(area: MinimapRoom): number {
    for (let i = ZOOM_LEVELS.length - 1; i > 0; i--) {
      const scale = this.scale(i);
      if (area.rect.w * scale <= this.canvas.width && area.rect.h * scale <= this.canvas.height) return i;
    }
    return 0;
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

  /**
   * Holds the camera *centre* inside the world, not the whole view, so any point on the map —
   * the player's mark beside the world's edge included — can sit dead centre.
   */
  private clampCamera() {
    if (!this.manifest) return;
    this.centerX = Math.min(Math.max(this.centerX, 0), this.manifest.imageWidth);
    this.centerY = Math.min(Math.max(this.centerY, 0), this.manifest.imageHeight);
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
    // The fog, over the terrain and under everything drawn on it.
    if (this.fog) ctx.drawImage(this.fog, -left, -top, this.fog.width * scale, this.fog.height * scale);

    this.drawPins(scale, left, top);
    this.placeMarkers(scale, left, top);

    if (this.mark) {
      const outline = Math.round(this.dpr());
      const size = Math.max(Math.round(PLAYER_MARK_MIN_PX * this.dpr()), scale);
      const box = size + outline * 2;
      const w = this.canvas.width;
      const h = this.canvas.height;
      // Panned away, the mark pins to the screen's edge on the line towards the player — inset by
      // its own box, since the screen clips and a half-hidden mark reads as a glitch.
      const p = clampToViewportEdge(this.mark.x * scale - left - w / 2, this.mark.y * scale - top - h / 2, w - box, h - box);
      const x = Math.round(w / 2 + p.x - size / 2);
      const y = Math.round(h / 2 + p.y - size / 2);
      ctx.fillStyle = UI_THEME.bgBlack;
      ctx.fillRect(x - outline, y - outline, box, box);
      // The darker edge, then the fill one hairline in — the minimap dot's two-tone build.
      ctx.fillStyle = UI_THEME.mapPlayerMarkEdge;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = UI_THEME.mapPlayerMark;
      ctx.fillRect(x + outline, y + outline, size - outline * 2, size - outline * 2);
    }
  }

  /** Projects the markers through this frame's camera, in CSS px from the screen's centre. */
  private placeMarkers(scale: number, left: number, top: number) {
    const chunk = this.markerChunk;
    if (!chunk) return;
    const dpr = this.dpr();
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.markers.place((worldX, worldY) => {
      const p = this.toMap(chunk, worldX, worldY);
      return { x: (p.x * scale - left - w / 2) / dpr, y: (p.y * scale - top - h / 2) / dpr };
    }, w / dpr, h / dpr, this.isRevealed);
  }

  /**
   * Paints a pin on the centre of each outdoor chunk the player has entered at least once, and
   * shows the name of the one pin the crosshair is hovering — the nearest within
   * `PIN_HOVER_RADIUS_U` — above it. One at most, so names never collide however far out the map
   * is zoomed. A chunk never entered has neither, whatever of it is uncovered; the debug view
   * shows them all.
   */
  private drawPins(scale: number, left: number, top: number) {
    const ctx = this.ctx;
    const dpr = this.dpr();
    const px = Math.max(1, Math.round(PIN_PIXEL_PX * dpr));
    const artW = PIN_ART[0].length * px;
    const artH = PIN_ART.length * px;
    const colors: Record<string, string> = {
      R: UI_THEME.radarBlipHostile,
      H: UI_THEME.text,
      S: UI_THEME.bgBlack,
    };
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    let hoverDist2 = (uiPxValue(PIN_HOVER_RADIUS_U) * dpr) ** 2;
    let hovered: HTMLElement | null = null;
    const { visitedLocations } = gameStore.getState();
    this.pinHeads = [];
    for (const { room, el } of this.labels) {
      el.style.display = 'none';
      if (!this.seeThrough && !visitedLocations[room.mapId]) continue;
      // The tip sits on the centre of the pin pixel; the art rises above it.
      const tipX = Math.round((room.pinX + 0.5) * scale - left);
      const tipY = Math.round((room.pinY + 0.5) * scale - top);
      const x0 = tipX - Math.floor(artW / 2);
      const y0 = tipY - artH;
      PIN_ART.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          const color = colors[row[c]];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(x0 + c * px, y0 + r * px, px, px);
        }
      });
      el.style.transform = `translate(${tipX / dpr}px, ${y0 / dpr}px) translate(-50%, -100%)`;
      this.pinHeads.push({ mapId: room.mapId, x: tipX, y: tipY - artH / 2 });
      // Measured to the pin's head, the part the eye aims the crosshair at.
      const d2 = (tipX - cx) ** 2 + (tipY - artH / 2 - cy) ** 2;
      if (d2 <= hoverDist2) {
        hoverDist2 = d2;
        hovered = el;
      }
    }
    if (hovered) hovered.style.display = '';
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
      background: var(--ui-dim-pause);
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
    /*
     * The frame's title, riding the top bezel run. A sibling of the frame rather than a child: the
     * frame pins its art pixel to the fixed-px bezel, and the plate has to follow the UI scale with
     * its text. Centred on the bezel band, MAP_FRAME_INSET_PX[LARGE] / 2 below the frame's top.
     */
${plateCss('.map-overlay__plate')}
    .map-overlay__plate {
      position: absolute;
      z-index: 1;
      top: calc(${uiPx(FRAME_MARGIN_U)} + ${MAP_FRAME_INSET_PX[MapFrameSize.LARGE] / 2}px - ${artPx(PLATE_ART / 2)});
      left: calc(${uiPx(FRAME_MARGIN_U)} + var(--ui-space-xl));
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--ui-text-accent-light);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
      pointer-events: none;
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
     * alike without hiding any of them. The grid tiles are anchored on the centre, not the corner:
     * a percentage position puts a tile's start at (size − tile) × 50%, and the offset lands each
     * tile's line on the crosshair's own (size − 1px) × 50%, so one grid line is always the cross.
     */
    .map-overlay__reticle {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        linear-gradient(color-mix(in srgb, var(--ui-text) 22%, transparent), color-mix(in srgb, var(--ui-text) 22%, transparent))
          50% 0 / var(--ui-line) 100% no-repeat,
        linear-gradient(color-mix(in srgb, var(--ui-text) 22%, transparent), color-mix(in srgb, var(--ui-text) 22%, transparent))
          0 50% / 100% var(--ui-line) no-repeat,
        linear-gradient(90deg, color-mix(in srgb, var(--ui-text) 7%, transparent) 0 1px, transparent 1px)
          calc(50% + ${(RETICLE_CELL_PX - 1) / 2}px) 0 / ${RETICLE_CELL_PX}px 100% repeat-x,
        linear-gradient(180deg, color-mix(in srgb, var(--ui-text) 7%, transparent) 0 1px, transparent 1px)
          0 calc(50% + ${(RETICLE_CELL_PX - 1) / 2}px) / 100% ${RETICLE_CELL_PX}px repeat-y;
    }
    /*
     * The labels share one look: a small stepped plate in the bezel's metal, so they read as part of
     * the hardware rather than as text floating on the map.
     */
    .map-overlay__label,
    .map-overlay__legend {
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-metal-light);
      --bv-frame: var(--ui-metal);
      --bv-frame-shade: var(--ui-metal-shade);
      --bv-recess: var(--ui-button-recess);
      --bv-face: var(--ui-panel-dark);
      --bv-face-shade: var(--ui-panel-dark-shade);
      position: absolute;
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
      padding: calc(${artPx(3)} + var(--ui-space-xs)) calc(${artPx(3)} + var(--ui-space-sm));
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      line-height: 1;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ui-text-secondary);
      pointer-events: none;
    }
${bunkerBevelCss('.map-overlay__label', { chamfer: 1, frame: 1, positioned: false })}
${bunkerBevelCss('.map-overlay__legend', { chamfer: 1, frame: 1, positioned: false })}
    /* Over the canvas, same coordinates: 0,0 is the screen's top-left; \`draw()\` places each label. */
    .map-overlay__labels {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    /* Sits above its pin, a hair clear of the pin's head. */
    .map-overlay__label {
      left: 0;
      top: calc(-1 * var(--ui-space-xs));
      white-space: nowrap;
      font-size: var(--ui-font-caption);
      color: var(--ui-text);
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
      background: var(--ui-map-player-mark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-map-player-mark-edge),
        0 0 0 var(--ui-line) var(--ui-bg-black);
    }
  `;
  document.head.appendChild(style);
}
