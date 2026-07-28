/**
 * MapMenu — full-screen map overlay showing discovered locations as a node graph.
 *
 * Locations are pins on a stylized island shape, connected by dashed paths.
 * Unvisited locations show as "?" until the player enters the chunk.
 * D-pad navigates between pins; difficulty color outlines shown for loaded chunks.
 */
import { Action, Input, getKeyForAction } from '../components/Input';
import { MapSystem } from '../systems/MapSystem';
import { gameStore } from '../state/gameStore';
import { MAP_LOCATIONS, MAP_PATHS, DIFFICULTY_COLORS, Difficulty } from './MapData';

/** Axis a cursor move travels along when hopping between map pins. */
enum MapNavDirection {
  UP = 'up',
  DOWN = 'down',
  LEFT = 'left',
  RIGHT = 'right',
}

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
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  /** Opens the map with the cursor on the player's current location, if it's on the map. */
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

  /** Moves the pin cursor with the arrow keys. */
  update() {
    if (!this.isOpen) return;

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

  /**
   * Nearest pin in a direction, or -1 if none lies that way. Candidates are filtered to
   * those strictly beyond the current pin on the relevant axis, then the closest by
   * straight-line distance wins — so navigation follows the visual layout rather than
   * pin declaration order.
   */
  private findNearest(direction: MapNavDirection): number {
    const current = MAP_LOCATIONS[this.cursorIndex];
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < MAP_LOCATIONS.length; i++) {
      if (i === this.cursorIndex) continue;
      const loc = MAP_LOCATIONS[i];

      let valid = false;
      switch (direction) {
        case MapNavDirection.RIGHT: valid = loc.px > current.px; break;
        case MapNavDirection.LEFT: valid = loc.px < current.px; break;
        case MapNavDirection.DOWN: valid = loc.py > current.py; break;
        case MapNavDirection.UP: valid = loc.py < current.py; break;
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

  /**
   * Redraws pins and the paths between them. Unvisited locations show as "?" so the
   * world reveals itself as the player explores; difficulty outlines appear only for
   * maps already loaded, since that data comes from the chunk.
   */
  private render() {
    const state = gameStore.getState();
    const currentMap = state.currentMap;

    let pathsSvg = '';
    for (const path of MAP_PATHS) {
      const fromLoc = MAP_LOCATIONS.find((l) => l.mapId === path.from);
      const toLoc = MAP_LOCATIONS.find((l) => l.mapId === path.to);
      if (fromLoc && toLoc) {
        pathsSvg += `<line x1="${fromLoc.px}%" y1="${fromLoc.py}%" x2="${toLoc.px}%" y2="${toLoc.py}%" stroke="#8b7355" stroke-width="2" stroke-dasharray="6,4"/>`;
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

    this.overlay.innerHTML = `
      <div class="map-container">
        <div class="map-island">
          <svg class="map-paths" viewBox="0 0 100 100" preserveAspectRatio="none">${pathsSvg}</svg>
          ${pinsHtml}
        </div>
        <div class="map-controls">${getKeyForAction(Action.BACK)}=Close  Arrows=Navigate</div>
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
        font-family: var(--font-game);
        color: #ddd;
      }
      .map-container {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        width: 85vmin;
        height: 85vmin;
      }
      .map-island {
        position: relative;
        width: 100%;
        height: 100%;
        background: #fdf6e3;
        background-image:
          linear-gradient(rgba(180, 210, 220, 0.3) 1px, transparent 1px);
        background-size: 100% 24px;
        border: 2px solid #c9b99a;
        box-shadow: 2px 3px 12px rgba(0, 0, 0, 0.4);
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
        background: #aaa;
        border: 2px solid #888;
      }
      .map-pin.visited .pin-dot {
        background: #d44;
        border-color: #a22;
      }
      .map-pin.current .pin-dot {
        background: #d44;
        border-color: #222;
        box-shadow: 0 0 8px #d44, 0 0 16px #d4444466;
        animation: pin-pulse 1.5s ease-in-out infinite;
      }
      .map-pin.highlighted .pin-dot {
        box-shadow: 0 0 0 3px #333;
      }
      .pin-label {
        font-size: 10px;
        color: #555;
        white-space: nowrap;
      }
      .map-pin.visited .pin-label {
        color: #333;
      }
      .map-controls {
        font-size: 10px;
        color: #888;
      }
      @keyframes pin-pulse {
        0%, 100% { box-shadow: 0 0 8px #d44, 0 0 16px #d4444466; }
        50% { box-shadow: 0 0 12px #d44, 0 0 24px #d4444488; }
      }
    `;
    document.head.appendChild(style);
  }
}
