import { GAME_VERSION } from '../constants';
import { gameStore } from '../state/gameStore';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * TitleScreenUI — the game's entry screen.
 *
 * The first button reads "Play" when a save exists and "New Game" when it doesn't,
 * which is why the screen re-renders on every show() rather than once at construction.
 */

export class TitleScreenUI implements Screen {
  readonly id = ScreenId.TITLE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'title-screen';
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay);
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    const hasExistingSave = gameStore.getState().visitedLocations && Object.keys(gameStore.getState().visitedLocations).length > 0;
    const playLabel = hasExistingSave ? 'Play' : 'New Game';

    this.overlay.innerHTML = `
      <div class="title-content">
        <h1 class="title-heading">Z-DAY</h1>
        <div class="title-menu">
          <button class="ui-btn" data-action="play">${playLabel}</button>
          <button class="ui-btn" data-action="load">Load Game</button>
          <button class="ui-btn" data-action="settings">Settings</button>
          <button class="ui-btn" data-action="guide">Guide</button>
        </div>
        <span class="title-version">${GAME_VERSION}</span>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'play':
            screenManager.switchTo(ScreenId.GAME);
            break;
          case 'load':
            screenManager.switchTo(ScreenId.LOAD_GAME);
            break;
          case 'settings':
            screenManager.switchTo(ScreenId.SETTINGS);
            break;
          case 'guide':
            screenManager.switchTo(ScreenId.GUIDE);
            break;
        }
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #title-screen {
        position: fixed;
        inset: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .title-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 32px;
      }
      .title-heading {
        font-size: 56px;
        letter-spacing: 10px;
        margin: 0;
        color: #fff;
        -webkit-text-stroke: 3px #000;
        paint-order: stroke fill;
      }
      .title-menu {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        min-width: 200px;
      }
      .title-version {
        font-size: 11px;
        color: #444;
      }
    `;
    document.head.appendChild(style);
  }
}
