/**
 * MapMenu — full-screen map overlay showing discovered locations as a node graph.
 *
 * Locations are pins on a stylized island shape, connected by dashed paths.
 * Unvisited locations show as "?" until the player enters the chunk.
 * D-pad navigates between pins; difficulty color outlines shown for loaded chunks.
 */
import { Input } from '../components/Input';
import { MapSystem } from '../systems/MapSystem';
import { gameStore } from '../state/gameStore';
import { MAP_LOCATIONS, MAP_PATHS, DIFFICULTY_COLORS, Difficulty } from './MapData';

export class MapMenu {
  private overlay: HTMLDivElement;
  private input: Input;
  private mapSystem: MapSystem;
  private cursorIndex: number = 0;
  private isOpen: boolean = false;

  constructor(input: Input, mapSystem: MapSystem) {
    this.input = input;
    this.mapSystem = mapSystem;
    this.overlay = document.createElement('div');
    this.overlay.id = 'map-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    document.body.appendChild(this.overlay);
  }

  open() {
    this.isOpen = true;
    const currentMap = gameStore.getState().currentMap;
    const idx = MAP_LOCATIONS.findIndex((loc) => loc.mapId === currentMap);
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
    if (!this.isOpen) return;

    if (this.input.justPressed('up')) {
      const next = this.findNearest('up');
      if (next !== -1) this.cursorIndex = next;
    }
    if (this.input.justPressed('down')) {
      const next = this.findNearest('down');
      if (next !== -1) this.cursorIndex = next;
    }
    if (this.input.justPressed('left')) {
      const next = this.findNearest('left');
      if (next !== -1) this.cursorIndex = next;
    }
    if (this.input.justPressed('right')) {
      const next = this.findNearest('right');
      if (next !== -1) this.cursorIndex = next;
    }

    this.render();
  }

  private findNearest(direction: 'up' | 'down' | 'left' | 'right'): number {
    const current = MAP_LOCATIONS[this.cursorIndex];
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < MAP_LOCATIONS.length; i++) {
      if (i === this.cursorIndex) continue;
      const loc = MAP_LOCATIONS[i];

      let valid = false;
      switch (direction) {
        case 'right': valid = loc.px > current.px; break;
        case 'left': valid = loc.px < current.px; break;
        case 'down': valid = loc.py > current.py; break;
        case 'up': valid = loc.py < current.py; break;
      }

      if (valid) {
        const dist = Math.hypot(loc.px - current.px, loc.py - current.py);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }

    return bestIdx;
  }

  private render() {
    const state = gameStore.getState();
    const currentMap = state.currentMap;

    let pathsSvg = '';
    for (const path of MAP_PATHS) {
      const fromLoc = MAP_LOCATIONS.find((l) => l.mapId === path.from);
      const toLoc = MAP_LOCATIONS.find((l) => l.mapId === path.to);
      if (fromLoc && toLoc) {
        pathsSvg += `<line x1="${fromLoc.px}%" y1="${fromLoc.py}%" x2="${toLoc.px}%" y2="${toLoc.py}%" stroke="#555" stroke-width="2" stroke-dasharray="6,4"/>`;
      }
    }

    let pinsHtml = '';
    for (let i = 0; i < MAP_LOCATIONS.length; i++) {
      const loc = MAP_LOCATIONS[i];
      const visited = state.isLocationVisited(loc.mapId);
      const isCurrent = loc.mapId === currentMap;
      const isCursor = i === this.cursorIndex;

      let pinClass = 'map-pin';
      if (isCurrent) pinClass += ' current';
      if (visited) pinClass += ' visited';
      if (isCursor) pinClass += ' highlighted';

      const label = visited ? loc.name : '?';
      const chunk = this.mapSystem.getChunk(loc.mapId);
      const diffColor = chunk?.difficulty ? DIFFICULTY_COLORS[chunk.difficulty as Difficulty] : null;
      const diffStyle = diffColor ? `outline: 2px solid ${diffColor}; outline-offset: 2px;` : '';

      pinsHtml += `<div class="${pinClass}" style="left:${loc.px}%;top:${loc.py}%">
        <div class="pin-dot" style="${diffStyle}"></div>
        <div class="pin-label">${label}</div>
      </div>`;
    }

    const highlighted = MAP_LOCATIONS[this.cursorIndex];
    const highlightedVisited = state.isLocationVisited(highlighted.mapId);
    const infoText = highlightedVisited ? highlighted.name : 'Unknown Location';

    this.overlay.innerHTML = `
      <div class="map-container">
        <div class="map-island">
          <svg class="map-paths" viewBox="0 0 100 100" preserveAspectRatio="none">${pathsSvg}</svg>
          ${pinsHtml}
        </div>
        <div class="map-info">${infoText}</div>
        <div class="map-controls">M=Close  Arrows=Navigate</div>
      </div>
    `;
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
        font-family: monospace;
        color: #ddd;
      }
      .map-container {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        width: 70vmin;
        height: 70vmin;
      }
      .map-island {
        position: relative;
        width: 100%;
        height: 100%;
        background: radial-gradient(ellipse at 45% 50%, #2a4a2a 0%, #1a3a1a 60%, #0f2a0f 100%);
        border-radius: 45% 55% 50% 45% / 50% 45% 55% 50%;
        border: 2px solid #3a5a3a;
        box-shadow: 0 0 30px rgba(0, 0, 0, 0.5);
      }
      .map-paths {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .map-pin {
        position: absolute;
        transform: translate(-50%, -50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }
      .pin-dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: #666;
        border: 2px solid #444;
      }
      .map-pin.visited .pin-dot {
        background: #ffcc00;
        border-color: #cc9900;
      }
      .map-pin.current .pin-dot {
        background: #ffcc00;
        border-color: #fff;
        box-shadow: 0 0 8px #ffcc00, 0 0 16px #ffcc0066;
        animation: pin-pulse 1.5s ease-in-out infinite;
      }
      .map-pin.highlighted .pin-dot {
        box-shadow: 0 0 0 3px #fff;
      }
      .pin-label {
        font-size: 10px;
        color: #999;
        white-space: nowrap;
        text-shadow: 1px 1px 2px #000;
      }
      .map-pin.visited .pin-label {
        color: #ddd;
      }
      .map-info {
        font-size: 14px;
        padding: 6px 16px;
        background: rgba(20, 20, 20, 0.9);
        border: 1px solid #555;
        min-width: 160px;
        text-align: center;
      }
      .map-controls {
        font-size: 10px;
        color: #666;
      }
      @keyframes pin-pulse {
        0%, 100% { box-shadow: 0 0 8px #ffcc00, 0 0 16px #ffcc0066; }
        50% { box-shadow: 0 0 12px #ffcc00, 0 0 24px #ffcc0088; }
      }
    `;
    document.head.appendChild(style);
  }
}
