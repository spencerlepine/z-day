import { Action, getKeyForAction } from '../components/Input';
import { GAME_VERSION } from '../constants';
import { MenuNavigation } from './MenuNavigation';
import type { Screen } from './ScreenManager';
import { ScreenId } from './ScreenManager';
import { injectSharedUIStyles } from './ui-styles';

/**
 * PauseUI — overlay shown while the game is paused.
 *
 * Owns no game state: it reports the chosen action via setOnAction and lets the game
 * loop decide what resuming, opening the map, or quitting actually does.
 */

/** Action chosen from the pause menu; handled by the game loop in index.ts. */
export enum PauseAction {
  RESUME = 'resume',
  MAP = 'map',
  SETTINGS = 'settings',
  QUIT = 'quit',
}

export class PauseUI implements Screen {
  readonly id = ScreenId.PAUSE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onAction: ((action: PauseAction) => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'pause-overlay';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnAction(cb: (action: PauseAction) => void) {
    this.onAction = cb;
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay, { onBack: () => this.onAction?.(PauseAction.RESUME) });
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    const pauseKey = getKeyForAction(Action.PAUSE);
    const invKey = getKeyForAction(Action.INVENTORY_OPEN);
    const selectKey = getKeyForAction(Action.ATTACK);
    const backKey = getKeyForAction(Action.BACK);

    this.overlay.innerHTML = `
      <div class="pause-content">
        <div class="pause-hint-bar">[${selectKey}] Select  [${backKey}] Back</div>
<div class="pause-box ui-panel">
          <button class="ui-btn" data-action="resume">Resume</button>
          <button class="ui-btn" data-action="map">Map</button>
          <button class="ui-btn" data-action="settings">Settings</button>
          <button class="ui-btn" data-action="quit">Main Menu</button>
        </div>
        <span class="pause-version">${GAME_VERSION}</span>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action as PauseAction;
        this.onAction?.(action);
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .pause-hint-bar {
        font-size: 12px;
        color: #888;
        letter-spacing: 1px;
        pointer-events: none;
        margin-bottom: -16px;
      }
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
        -webkit-text-stroke: 3px #000;
        paint-order: stroke fill;
      }
      .pause-box {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        padding: 12px 16px;
        min-width: 200px;
        border: 3px solid #0f0e06;
        box-shadow: inset 0 0 0 3px #4a4432;
      }
    `;
    document.head.appendChild(style);
  }
}
