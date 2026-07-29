/**
 * MapMenu — full-screen map overlay with canvas-rendered minimap.
 *
 * Only visited rooms are drawn onto the canvas at runtime — unvisited rooms have
 * no visual presence (pixel data stays in JSON, never rendered until discovered).
 * Pins overlay the canvas via absolute-positioned HTML.
 */
import { Action, Input, getKeyForAction } from '../components/Input';
import { MapSystem } from '../systems/MapSystem';
import { gameStore } from '../state/gameStore';
import { injectSharedUIStyles } from './ui-styles';
import {
  DIFFICULTY_COLORS,
  Difficulty,
  MinimapManifest,
  MinimapRoom,
  loadMinimapManifest,
} from './MapData';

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

  constructor(input: Input, _mapSystem: MapSystem) {
    injectSharedUIStyles();
    this.input = input;
    this.overlay = document.createElement('div');
    this.overlay.id = 'map-overlay';
    this.overlay.style.display = 'none';

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d')!;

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
    const { rect, pixels } = room;
    const imgData = this.ctx.createImageData(rect.w, rect.h);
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

    this.ctx.putImageData(imgData, rect.x, rect.y);
  }

  private render() {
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

    this.overlay.innerHTML = `
      <div class="map-container">
        <div class="map-wrapper" style="aspect-ratio: ${aspectRatio};">
          <canvas class="map-canvas" width="${imgW}" height="${imgH}"></canvas>
          <div class="map-pins">
            ${pinsHtml}
          </div>
        </div>
        <div class="ui-hint-bar">[${getKeyForAction(Action.BACK)}] Close  [Arrows] Navigate</div>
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
