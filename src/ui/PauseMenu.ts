/**
 * PauseMenu — full-screen overlay showing the game title, controls legend, and resume prompt.
 * Toggled by pressing P. While open the game loop is frozen.
 */
import { getKeyForAction } from '../components/Input';
import { GAME_VERSION } from '../constants';

export class PauseMenu {
  private overlay: HTMLDivElement;
  private isOpen = false;

  constructor() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'pause-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.render();
  }

  open() {
    this.isOpen = true;
    this.overlay.style.display = 'flex';
  }

  close() {
    this.isOpen = false;
    this.overlay.style.display = 'none';
  }

  getIsOpen(): boolean {
    return this.isOpen;
  }

  private render() {
    const attackKey = getKeyForAction('attack');
    const useKey = getKeyForAction('consume');
    const invKey = getKeyForAction('inventory_open');
    const backKey = getKeyForAction('back');

    this.overlay.innerHTML = `
      <div class="pause-content">
        <h1 class="pause-title">Z-DAY</h1>
        <p class="pause-prompt">Press 'P' to play</p>
        <p class="pause-sub-prompt">Press '${invKey}' to open map</p>
        <div class="pause-controls-legend">
          <div class="ctrl-group">
            <div class="ctrl-group-row"><div class="ctrl-btn">▲</div></div>
            <div class="ctrl-group-row"><div class="ctrl-btn">◄</div><div class="ctrl-btn-spacer"></div><div class="ctrl-btn">►</div></div>
            <div class="ctrl-group-row"><div class="ctrl-btn">▼</div></div>
          </div>
          <div class="pause-controls-divider"></div>
          <div class="ctrl-diamond">
            <div class="ctrl-diamond-top"><div class="ctrl-btn">${useKey}</div><span class="ctrl-diamond-label">Use</span></div>
            <div class="ctrl-diamond-mid">
              <div class="ctrl-diamond-left"><div class="ctrl-btn">${invKey}</div><span class="ctrl-diamond-label">Inv</span></div>
              <div class="ctrl-diamond-right"><div class="ctrl-btn">${attackKey}</div><span class="ctrl-diamond-label">Atk</span></div>
            </div>
            <div class="ctrl-diamond-bot"><div class="ctrl-btn">${backKey}</div><span class="ctrl-diamond-label">Back</span></div>
          </div>
        </div>
        <!-- TODO: Add "Export Save" and "Import Save" buttons here (.json file download/upload) -->
        <span class="pause-version">${GAME_VERSION}</span>
      </div>
    `;
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .pause-version {
        position: fixed;
        bottom: 12px;
        right: 16px;
        font-size: 11px;
        color: #444;
        pointer-events: none;
      }
      #pause-overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.88);
        z-index: 300;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .pause-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .pause-title {
        font-size: 48px;
        letter-spacing: 8px;
        margin: 0;
        color: #fff;
        text-shadow: 0 0 12px rgba(255, 80, 80, 0.6);
      }
      .pause-prompt {
        font-size: 16px;
        margin: 0;
        color: #aaa;
        animation: pause-blink 1.2s step-end infinite;
      }
      .pause-sub-prompt {
        font-size: 13px;
        margin: 0;
        color: #666;
      }
      @keyframes pause-blink {
        50% { opacity: 0; }
      }
      .pause-controls-legend {
        display: flex;
        align-items: center;
        gap: 16px;
        border: 1px solid #555;
        background: rgba(10, 10, 10, 0.95);
        padding: 10px 16px;
        border-radius: 4px;
      }
      .pause-controls-divider {
        width: 1px;
        height: 56px;
        background: #444;
      }
      .ctrl-group {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .ctrl-group-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .ctrl-btn-spacer {
        width: 22px;
        height: 22px;
      }
      .ctrl-btn {
        width: 22px;
        height: 22px;
        border: 1px solid #888;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        color: #fff;
        background: #222;
      }
      .ctrl-label {
        font-size: 9px;
        color: #aaa;
        margin-right: 8px;
      }
      .ctrl-label.invisible {
        visibility: hidden;
      }
      .ctrl-diamond {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .ctrl-diamond-top,
      .ctrl-diamond-bot {
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .ctrl-diamond-mid {
        display: flex;
        align-items: center;
        gap: 24px;
      }
      .ctrl-diamond-left,
      .ctrl-diamond-right {
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .ctrl-diamond-label {
        font-size: 8px;
        color: #888;
        margin-top: 1px;
      }
    `;
    document.head.appendChild(style);
  }
}
