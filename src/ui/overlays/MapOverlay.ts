/**
 * MapOverlay — the map, rendered as a fixed-size panel inside another screen's frame.
 *
 * It is not a screen: it owns no overlay, no open/close key handling, and no BACK. The
 * host (`InventoryOverlay`, as its Map tab) decides when it is visible, calls `update()` on
 * the frames it owns the cursor, and splices `renderHtml()` into its own markup — then
 * calls `paint()` once the markup is live so the canvas can be blitted into the DOM.
 *
 * Two views, toggled with ATTACK (D) — the zoom: a Room View of a single room, and the
 * World View of every visited room with a navigable pin cursor (arrow keys).
 *
 * Only visited rooms are drawn onto the canvas at runtime — unvisited rooms have
 * no visual presence (pixel data stays in JSON, never rendered until discovered).
 * Pins overlay the canvas via absolute-positioned HTML.
 *
 * Both views letterbox nothing: the map is scaled and then *cropped* to the host's panel,
 * which is why the panel can be a rectangle of the host's choosing rather than the map's
 * own aspect ratio. Room View additionally zooms past the fit and keeps the crop centred
 * on the player, so opening the map lands on where they are standing.
 */
import { Action, Input, getKeyForAction } from '../../components/Input';
import { gameStore } from '../../state/gameStore';
import { TILE_SIZE } from '../../constants';
import { injectSharedUIStyles, UI_THEME } from '../styles/SharedStyles';
import {
  DIFFICULTY_COLORS,
  Difficulty,
  MinimapManifest,
  MinimapRoom,
  loadMinimapManifest,
} from '../components/MapData';

enum MapView {
  ROOM = 'room',
  WORLD = 'world',
}

enum MapNavDirection {
  UP = 'up',
  DOWN = 'down',
  LEFT = 'left',
  RIGHT = 'right',
}

/**
 * How far past a plain fit Room View zooms. Above 1 the room is cropped by the panel and
 * the crop follows the player — the point of the zoom — so raising this shows less of the
 * room and more detail. At 1 the whole room fits and the crop never moves.
 */
const ROOM_VIEW_ZOOM = 1.35;

/** Placement of a scaled map inside the panel: content size plus the crop offset. */
interface MapLayout {
  contentW: number;
  contentH: number;
  offsetX: number;
  offsetY: number;
}

export class MapOverlay {
  private input: Input;
  private cursorIndex: number = 0;
  private manifest: MinimapManifest | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private currentView: MapView = MapView.ROOM;
  /** Room shown by Room View — the player's room on open, or whichever room was zoomed into. */
  private viewingMapId: string = '';
  /** Scratch canvas for the single-room render, sized per room. */
  private roomCanvas: HTMLCanvasElement;
  private roomCtx: CanvasRenderingContext2D;
  /** Outer size of the panel, in px — dictated by the host frame, not by the map. */
  private panelW: number;
  private panelH: number;

  constructor(input: Input, panelWidthPx: number, panelHeightPx: number) {
    injectSharedUIStyles();
    this.input = input;
    this.panelW = panelWidthPx;
    this.panelH = panelHeightPx;

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.roomCanvas = document.createElement('canvas');
    this.roomCtx = this.roomCanvas.getContext('2d')!;

    this.injectStyles();
    this.loadManifest();
  }

  private async loadManifest() {
    this.manifest = await loadMinimapManifest();
    if (this.manifest) {
      this.canvas.width = this.manifest.imageWidth;
      this.canvas.height = this.manifest.imageHeight;
    }
  }

  /** Seeds the cursor and view from where the player is standing. Called on becoming visible. */
  open() {
    if (!this.manifest) return;
    const currentMap = gameStore.getState().currentMap;
    const idx = this.manifest.rooms.findIndex((r) => r.mapId === currentMap);
    this.cursorIndex = idx >= 0 ? idx : 0;
    this.viewingMapId = currentMap;
    // No pixel data for the current room (unmapped interior) — nothing to zoom into.
    this.currentView = idx >= 0 ? MapView.ROOM : MapView.WORLD;
  }

  /**
   * Drives the view toggle and the pin cursor. BACK is deliberately not handled — the host
   * owns closing, so the map can never disagree with it about what backing out means.
   */
  update() {
    if (!this.manifest) return;

    if (this.currentView === MapView.ROOM) {
      if (this.input.justPressed(Action.ATTACK)) {
        this.currentView = MapView.WORLD;
      }
      return;
    }

    const moves: [Action, MapNavDirection][] = [
      [Action.UP, MapNavDirection.UP],
      [Action.DOWN, MapNavDirection.DOWN],
      [Action.LEFT, MapNavDirection.LEFT],
      [Action.RIGHT, MapNavDirection.RIGHT],
    ];
    for (const [action, direction] of moves) {
      if (!this.input.justPressed(action)) continue;
      const next = this.findNearest(direction);
      if (next !== -1) this.cursorIndex = next;
    }

    if (this.input.justPressed(Action.ATTACK) && this.canZoomIn()) {
      this.viewingMapId = this.manifest.rooms[this.cursorIndex].mapId;
      this.currentView = MapView.ROOM;
    }
  }

  /** Whether the highlighted pin is a room the player has actually been to. */
  private canZoomIn(): boolean {
    const room = this.manifest?.rooms[this.cursorIndex];
    return !!room && gameStore.getState().isLocationVisited(room.mapId);
  }

  /**
   * Key hints for the live view, for the host to render in its own hint list. Zoom-in is
   * only advertised when the selected room can actually be entered.
   */
  hintLines(): string[] {
    const attack = getKeyForAction(Action.ATTACK);
    // Named as the zoom rather than as the destination view: confirm is a zoom axis now,
    // and "Zoom Out"/"Zoom In" reads as one key doing one thing in both directions.
    if (this.currentView === MapView.ROOM) return [`[${attack}] Zoom Out`];
    return [
      '[Arrows] Navigate',
      ...(this.canZoomIn() ? [`[${attack}] Zoom In`] : []),
    ];
  }

  private findNearest(direction: MapNavDirection): number {
    if (!this.manifest) return -1;
    const rooms = this.manifest.rooms;
    const current = rooms[this.cursorIndex];
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < rooms.length; i++) {
      if (i === this.cursorIndex) continue;
      const room = rooms[i];

      let valid = false;
      switch (direction) {
        case MapNavDirection.RIGHT: valid = room.pinX > current.pinX; break;
        case MapNavDirection.LEFT: valid = room.pinX < current.pinX; break;
        case MapNavDirection.DOWN: valid = room.pinY > current.pinY; break;
        case MapNavDirection.UP: valid = room.pinY < current.pinY; break;
      }

      if (valid) {
        const dist = Math.hypot(room.pinX - current.pinX, room.pinY - current.pinY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }

    return bestIdx;
  }

  /**
   * Decodes a room's run-length hex pixels into `target` at the given offset.
   * Shared by the world composite and the single-room zoom.
   */
  private decodeRoomPixels(room: MinimapRoom, ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number) {
    const { rect, pixels } = room;
    const imgData = ctx.createImageData(rect.w, rect.h);
    let pixelIdx = 0;
    let strIdx = 0;

    while (strIdx < pixels.length && pixelIdx < rect.w * rect.h) {
      if (pixels[strIdx] === '.') {
        // Transparent pixel
        const base = pixelIdx * 4;
        imgData.data[base] = 0;
        imgData.data[base + 1] = 0;
        imgData.data[base + 2] = 0;
        imgData.data[base + 3] = 0;
        strIdx += 1;
      } else {
        // 6-char hex RRGGBB
        const r = parseInt(pixels.slice(strIdx, strIdx + 2), 16);
        const g = parseInt(pixels.slice(strIdx + 2, strIdx + 4), 16);
        const b = parseInt(pixels.slice(strIdx + 4, strIdx + 6), 16);
        const base = pixelIdx * 4;
        imgData.data[base] = r;
        imgData.data[base + 1] = g;
        imgData.data[base + 2] = b;
        imgData.data[base + 3] = 255;
        strIdx += 6;
      }
      pixelIdx++;
    }

    ctx.putImageData(imgData, offsetX, offsetY);
  }

  /**
   * Scales a map of `srcW`×`srcH` source pixels into the panel and works out where to crop
   * it. `zoom` above 1 makes the content overflow the panel; `focusX`/`focusY` (source
   * pixels) are then held in the middle of the visible window, clamped so the crop never
   * runs off the content. Content smaller than the panel is centred instead.
   */
  private layout(srcW: number, srcH: number, zoom: number, focusX: number, focusY: number): MapLayout {
    const scale = Math.min(this.panelW / srcW, this.panelH / srcH) * zoom;
    const contentW = srcW * scale;
    const contentH = srcH * scale;
    const axis = (content: number, panel: number, focus: number) => {
      const overflow = content - panel;
      if (overflow <= 0) return overflow / 2; // negative — centres the content
      return Math.max(0, Math.min(overflow, focus * scale - panel / 2));
    };
    return {
      contentW,
      contentH,
      offsetX: axis(contentW, this.panelW, focusX),
      offsetY: axis(contentH, this.panelH, focusY),
    };
  }

  /** The panel markup for the live view. Follow it with `paint()` once it's in the DOM. */
  renderHtml(): string {
    if (this.currentView === MapView.ROOM) {
      const html = this.renderRoomView();
      // No pixel data for the room being viewed — fall back rather than render an empty
      // frame. The view flip has to happen before the markup is built, hence the retry.
      if (html !== null) return html;
      this.currentView = MapView.WORLD;
    }
    return this.renderWorldView();
  }

  /**
   * Copies the offscreen canvas into the live DOM canvas. Separate from `renderHtml`
   * because the host owns the innerHTML write that puts that canvas on the page.
   */
  paint(root: HTMLElement) {
    const domCanvas = root.querySelector('.map-canvas') as HTMLCanvasElement | null;
    if (!domCanvas) return;
    const source = this.currentView === MapView.ROOM ? this.roomCanvas : this.canvas;
    if (source.width === 0 || source.height === 0) return;
    domCanvas.getContext('2d')!.drawImage(source, 0, 0);
  }

  /**
   * Room View — one room's pixels blown up past the panel, cropped around the player when
   * the room being viewed is the one they're standing in. Returns null when the room has no
   * pixel data, so the caller can fall back to World View.
   */
  private renderRoomView(): string | null {
    if (!this.manifest) return null;
    const state = gameStore.getState();
    const room = this.manifest.rooms.find((r) => r.mapId === this.viewingMapId);
    if (!room) return null;

    const { w, h } = room.rect;
    this.roomCanvas.width = w;
    this.roomCanvas.height = h;
    this.roomCtx.clearRect(0, 0, w, h);
    this.decodeRoomPixels(room, this.roomCtx, 0, 0);

    // The player marker — and the crop's focus — only make sense in the room they occupy;
    // any other room is framed on its own centre.
    const isCurrentRoom = room.mapId === state.currentMap;
    // playerPosition is map-local pixels; the minimap is 1px per tile.
    const localTileX = Math.floor(state.playerPosition.x / TILE_SIZE);
    const localTileY = Math.floor(state.playerPosition.y / TILE_SIZE);
    const onMap = isCurrentRoom
      && localTileX >= 0 && localTileX < w && localTileY >= 0 && localTileY < h;

    const layout = this.layout(
      w, h, ROOM_VIEW_ZOOM,
      onMap ? localTileX + 0.5 : w / 2,
      onMap ? localTileY + 0.5 : h / 2,
    );

    let markerHtml = '';
    if (onMap) {
      // Center on the tile, so +0.5, expressed as a percentage of the scaled-up content.
      const leftPercent = ((localTileX + 0.5) / w) * 100;
      const topPercent = ((localTileY + 0.5) / h) * 100;
      markerHtml = `<div class="room-player-marker" style="left:${leftPercent.toFixed(3)}%;top:${topPercent.toFixed(3)}%">
        <div class="player-pulse"></div>
        <div class="player-figure">
          <div class="player-head"></div>
          <div class="player-body"></div>
        </div>
        <div class="player-label">YOU</div>
      </div>`;
    }

    const diffColor = DIFFICULTY_COLORS[room.difficulty as Difficulty] || UI_THEME.textDim;
    const title = `<div class="map-room-title" style="border-color:${diffColor}">${room.name}</div>`;
    return this.renderViewport(w, h, layout, markerHtml, title);
  }

  private renderWorldView(): string {
    if (!this.manifest) return '<div class="map-panel"></div>';
    const state = gameStore.getState();
    const rooms = this.manifest.rooms;
    const imgW = this.manifest.imageWidth;
    const imgH = this.manifest.imageHeight;

    // Clear and redraw only visited rooms
    this.ctx.clearRect(0, 0, imgW, imgH);
    for (const room of rooms) {
      if (state.isLocationVisited(room.mapId)) {
        this.decodeRoomPixels(room, this.ctx, room.rect.x, room.rect.y);
      }
    }

    // Build pin overlay HTML
    let pinsHtml = '';
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i];
      const visited = state.isLocationVisited(room.mapId);
      const isCursor = i === this.cursorIndex;

      let pinClass = 'map-pin';
      if (visited) pinClass += ' visited';
      if (isCursor) pinClass += ' highlighted';

      const diffColor = visited
        ? (DIFFICULTY_COLORS[room.difficulty as Difficulty] || UI_THEME.textDim)
        : UI_THEME.innerLine;

      const pxPercent = (room.pinX / imgW) * 100;
      const pyPercent = (room.pinY / imgH) * 100;

      const label = visited ? `<div class="pin-label">${room.name}</div>` : '';

      pinsHtml += `<div class="${pinClass}" style="left:${pxPercent.toFixed(2)}%;top:${pyPercent.toFixed(2)}%">
        <div class="pin-outline">
          <div class="pin-dot" style="background: ${diffColor};">
            <div class="pin-center"></div>
          </div>
        </div>
        ${label}
      </div>`;
    }

    // The world fits whole (zoom 1), so the focus is only a tie-breaker for centring.
    const layout = this.layout(imgW, imgH, 1, imgW / 2, imgH / 2);
    return this.renderViewport(imgW, imgH, layout, pinsHtml);
  }

  /**
   * The shared frame: a fixed-size window clipping a scaled canvas plus its pin overlay.
   * Both live in one shifted content box, so pin percentages stay relative to the map.
   */
  private renderViewport(
    srcW: number,
    srcH: number,
    layout: MapLayout,
    pinsHtml: string,
    titleHtml = '',
  ): string {
    const { contentW, contentH, offsetX, offsetY } = layout;
    const box = `left:${(-offsetX).toFixed(2)}px;top:${(-offsetY).toFixed(2)}px;`
      + `width:${contentW.toFixed(2)}px;height:${contentH.toFixed(2)}px`;
    return `
      <div class="map-panel">
        <div class="map-content" style="${box}">
          <canvas class="map-canvas" width="${srcW}" height="${srcH}"></canvas>
          <div class="map-pins">${pinsHtml}</div>
        </div>
        ${titleHtml}
      </div>
    `;
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      /*
       * The clipping window. Its size comes from the host frame, so the map is cropped to
       * fit the surrounding UI rather than the UI stretching to the map's aspect ratio.
       */
      .map-panel {
        position: relative;
        box-sizing: border-box;
        width: ${this.panelW}px;
        height: ${this.panelH}px;
        overflow: hidden;
        background: var(--ui-bg-deep);
        border: 2px solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 1px var(--ui-border);
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      /* The scaled map, shifted by the crop offset. */
      .map-content {
        position: absolute;
      }
      .map-canvas {
        width: 100%;
        height: 100%;
        image-rendering: pixelated;
      }
      .map-pins {
        position: absolute;
        inset: 0;
      }
      .map-pin {
        position: absolute;
        transform: translate(-50%, -50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      /* Square, hard-edged pins — the map is part of the same pixel console as the panels
         around it, so nothing here is a smooth circle. */
      .pin-outline {
        border: 2px solid var(--ui-bg-black);
        box-shadow: inset 0 0 0 1px var(--ui-border-light);
        padding: 1px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pin-dot {
        width: 8px;
        height: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pin-center {
        width: 4px;
        height: 4px;
        background: transparent;
      }
      .map-pin.highlighted .pin-center {
        background: rgba(7, 8, 4, 0.5);
      }
      /* The cursor pin is picked out by a brighter rim, not by a glow. */
      .map-pin.highlighted .pin-outline {
        box-shadow: inset 0 0 0 1px var(--ui-text-accent-light);
      }
      /* Room name, over the map rather than above it — the panel height is fixed. */
      .map-room-title {
        position: absolute;
        left: 0;
        top: 0;
        font-size: 10px;
        color: var(--ui-text);
        letter-spacing: 1px;
        text-transform: uppercase;
        padding: 2px 8px;
        background: rgba(7, 8, 4, 0.72);
        border-bottom: 2px solid var(--ui-border);
        text-shadow: 1px 1px 2px #000;
        pointer-events: none;
      }
      /* Player ping: a small head-and-body figure over an expanding pulse ring. */
      .room-player-marker {
        position: absolute;
        transform: translate(-50%, -50%);
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .player-pulse {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 28px;
        height: 28px;
        margin: -14px 0 0 -14px;
        border-radius: 50%;
        border: 2px solid rgba(169, 199, 155, 0.9);
        animation: player-ping 1.6s ease-out infinite;
      }
      @keyframes player-ping {
        0% { transform: scale(0.4); opacity: 0.9; }
        100% { transform: scale(1.6); opacity: 0; }
      }
      .player-figure {
        display: flex;
        flex-direction: column;
        align-items: center;
        filter: drop-shadow(0 0 3px rgba(169, 199, 155, 0.8));
      }
      .player-head {
        width: 8px;
        height: 8px;
        background: var(--ui-text);
        border: 2px solid var(--ui-bg-black);
      }
      .player-body {
        width: 14px;
        height: 9px;
        margin-top: -1px;
        background: var(--ui-text);
        border: 2px solid var(--ui-bg-black);
      }
      /* Absolute so it doesn't shift the figure off the player's actual tile. */
      .player-label {
        position: absolute;
        top: 100%;
        white-space: nowrap;
        font-size: 8px;
        letter-spacing: 1px;
        color: var(--ui-confirm-text);
        text-shadow: 1px 1px 2px #000;
      }
      .pin-label {
        font-size: 8px;
        color: var(--ui-text-primary);
        white-space: nowrap;
        text-shadow: 1px 1px 2px #000;
      }
    `;
    document.head.appendChild(style);
  }
}
