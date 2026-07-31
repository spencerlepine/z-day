/**
 * MapMenu — full-screen map overlay with canvas-rendered minimap.
 *
 * Two views, toggled with ATTACK (D): a zoomed Room View of a single room, and the
 * World View of every visited room with a navigable pin cursor. BACK always closes.
 *
 * Only visited rooms are drawn onto the canvas at runtime — unvisited rooms have
 * no visual presence (pixel data stays in JSON, never rendered until discovered).
 * Pins overlay the canvas via absolute-positioned HTML.
 */
import { Action, Input, getKeyForAction } from '../components/Input';
import { MapSystem } from '../systems/MapSystem';
import { gameStore } from '../state/gameStore';
import { TILE_SIZE } from '../constants';
import { injectSharedUIStyles } from './ui-styles';
import {
  DIFFICULTY_COLORS,
  Difficulty,
  MinimapManifest,
  MinimapRoom,
  loadMinimapManifest,
} from './MapData';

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

export class MapMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private cursorIndex: number = 0;
  private isOpen: boolean = false;
  private manifest: MinimapManifest | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private currentView: MapView = MapView.ROOM;
  /** Room shown by Room View — the player's room on open, or whichever room was zoomed into. */
  private viewingMapId: string = '';
  /** Scratch canvas for the single-room render, sized per room. */
  private roomCanvas: HTMLCanvasElement;
  private roomCtx: CanvasRenderingContext2D;

  constructor(input: Input, _mapSystem: MapSystem) {
    injectSharedUIStyles();
    this.input = input;
    this.overlay = document.createElement('div');
    this.overlay.id = 'map-overlay';
    this.overlay.style.display = 'none';

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.roomCanvas = document.createElement('canvas');
    this.roomCtx = this.roomCanvas.getContext('2d')!;

    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.loadManifest();
  }

  private async loadManifest() {
    this.manifest = await loadMinimapManifest();
    if (this.manifest) {
      this.canvas.width = this.manifest.imageWidth;
      this.canvas.height = this.manifest.imageHeight;
    }
  }

  open() {
    this.isOpen = true;
    if (!this.manifest) return;
    const currentMap = gameStore.getState().currentMap;
    const idx = this.manifest.rooms.findIndex((r) => r.mapId === currentMap);
    this.cursorIndex = idx >= 0 ? idx : 0;
    this.viewingMapId = currentMap;
    // No pixel data for the current room (unmapped interior) — nothing to zoom into.
    this.currentView = idx >= 0 ? MapView.ROOM : MapView.WORLD;
    this.overlay.style.display = 'flex';
    this.render();
  }

  close() {
    this.isOpen = false;
    this.overlay.style.display = 'none';
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  update() {
    if (!this.isOpen || !this.manifest) return;

    // BACK closes outright from either view — it is never a "zoom out".
    if (this.input.justPressed(Action.BACK)) {
      this.close();
      return;
    }

    if (this.currentView === MapView.ROOM) {
      if (this.input.justPressed(Action.ATTACK)) {
        this.currentView = MapView.WORLD;
      }
    } else {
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

      if (this.input.justPressed(Action.ATTACK)) {
        const room = this.manifest.rooms[this.cursorIndex];
        if (room && gameStore.getState().isLocationVisited(room.mapId)) {
          this.viewingMapId = room.mapId;
          this.currentView = MapView.ROOM;
        }
      }
    }

    this.render();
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

  private drawRoomToCanvas(room: MinimapRoom) {
    this.decodeRoomPixels(room, this.ctx, room.rect.x, room.rect.y);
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

  private render() {
    if (this.currentView === MapView.ROOM) {
      this.renderRoomView();
    } else {
      this.renderWorldView();
    }
  }

  /**
   * Room View — one room's pixels blown up to fill the wrapper, with a marker at the
   * player's tile when the room being viewed is the one they're standing in.
   */
  private renderRoomView() {
    if (!this.manifest) return;
    const state = gameStore.getState();
    const room = this.manifest.rooms.find((r) => r.mapId === this.viewingMapId);
    if (!room) {
      // Nothing to zoom into — fall back rather than render an empty frame.
      this.currentView = MapView.WORLD;
      this.renderWorldView();
      return;
    }

    const { w, h } = room.rect;
    this.roomCanvas.width = w;
    this.roomCanvas.height = h;
    this.roomCtx.clearRect(0, 0, w, h);
    this.decodeRoomPixels(room, this.roomCtx, 0, 0);

    // The player marker only makes sense in the room they actually occupy.
    let markerHtml = '';
    if (room.mapId === state.currentMap) {
      // playerPosition is map-local pixels; the minimap is 1px per tile.
      const localTileX = Math.floor(state.playerPosition.x / TILE_SIZE);
      const localTileY = Math.floor(state.playerPosition.y / TILE_SIZE);
      if (localTileX >= 0 && localTileX < w && localTileY >= 0 && localTileY < h) {
        // Center on the tile, so +0.5, expressed as a percentage of the scaled-up canvas.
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
    }

    const diffColor = DIFFICULTY_COLORS[room.difficulty as Difficulty] || '#666';

    this.overlay.innerHTML = `
      <div class="map-container">
        <div class="room-title" style="border-color:${diffColor}">${room.name}</div>
        <div class="map-wrapper" style="aspect-ratio: ${w} / ${h};">
          <canvas class="map-canvas" width="${w}" height="${h}"></canvas>
          <div class="map-pins">${markerHtml}</div>
        </div>
        <div class="ui-hint-bar">[${getKeyForAction(Action.BACK)}] Close  [${getKeyForAction(Action.ATTACK)}] World Map</div>
      </div>
    `;

    const domCanvas = this.overlay.querySelector('.map-canvas') as HTMLCanvasElement;
    if (domCanvas) {
      domCanvas.getContext('2d')!.drawImage(this.roomCanvas, 0, 0);
    }
  }

  private renderWorldView() {
    if (!this.manifest) return;
    const state = gameStore.getState();
    const rooms = this.manifest.rooms;
    const imgW = this.manifest.imageWidth;
    const imgH = this.manifest.imageHeight;

    // Clear and redraw only visited rooms
    this.ctx.clearRect(0, 0, imgW, imgH);
    for (const room of rooms) {
      if (state.isLocationVisited(room.mapId)) {
        this.drawRoomToCanvas(room);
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

      const diffColor = visited ? (DIFFICULTY_COLORS[room.difficulty as Difficulty] || '#666') : '#555';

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

    const aspectRatio = `${imgW} / ${imgH}`;

    // Only advertise zoom-in when the selected room can actually be entered.
    const selected = rooms[this.cursorIndex];
    const canZoom = selected ? state.isLocationVisited(selected.mapId) : false;
    const zoomHint = canZoom ? `  [${getKeyForAction(Action.ATTACK)}] Zoom In` : '';

    this.overlay.innerHTML = `
      <div class="map-container">
        <div class="map-wrapper" style="aspect-ratio: ${aspectRatio};">
          <canvas class="map-canvas" width="${imgW}" height="${imgH}"></canvas>
          <div class="map-pins">
            ${pinsHtml}
          </div>
        </div>
        <div class="ui-hint-bar">[${getKeyForAction(Action.BACK)}] Close  [Arrows] Navigate${zoomHint}</div>
      </div>
    `;

    // Copy our rendered canvas into the DOM canvas
    const domCanvas = this.overlay.querySelector('.map-canvas') as HTMLCanvasElement;
    if (domCanvas) {
      const domCtx = domCanvas.getContext('2d')!;
      domCtx.drawImage(this.canvas, 0, 0);
    }
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #map-overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.88);
        z-index: 200;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .map-container {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }
      .map-wrapper {
        position: relative;
        height: 80vmin;
        border: 2px solid #555;
        box-shadow: 2px 3px 12px rgba(0, 0, 0, 0.6);
      }
      .map-canvas {
        width: 100%;
        height: 100%;
        image-rendering: pixelated;
        background: #111;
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
        gap: 4px;
      }
      .pin-outline {
        border-radius: 50%;
        border: 3px solid #eee;
        padding: 2px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pin-dot {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pin-center {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: transparent;
      }
      .map-pin.highlighted .pin-center {
        background: rgba(0, 0, 0, 0.4);
      }
      .map-pin.highlighted .pin-outline {
        border-color: #fff;
        box-shadow: 0 0 6px rgba(255, 255, 255, 0.5);
      }
      .room-title {
        font-size: 12px;
        color: #eee;
        padding: 3px 10px;
        border-bottom: 2px solid #666;
        text-shadow: 1px 1px 2px #000;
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
        border: 2px solid rgba(120, 220, 255, 0.9);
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
        filter: drop-shadow(0 0 4px rgba(120, 220, 255, 0.9));
      }
      .player-head {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #fff;
        border: 2px solid #123;
      }
      .player-body {
        width: 14px;
        height: 9px;
        margin-top: -1px;
        background: #fff;
        border: 2px solid #123;
        border-radius: 5px 5px 3px 3px;
      }
      /* Absolute so it doesn't shift the figure off the player's actual tile. */
      .player-label {
        position: absolute;
        top: 100%;
        white-space: nowrap;
        font-size: 8px;
        letter-spacing: 1px;
        color: #9fe8ff;
        text-shadow: 1px 1px 2px #000;
      }
      .pin-label {
        font-size: 9px;
        color: #eee;
        white-space: nowrap;
        text-shadow: 1px 1px 2px #000;
      }
    `;
    document.head.appendChild(style);
  }
}
