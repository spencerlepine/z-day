import { onInputSourceChange } from '../components/Input';
import { MenuNavigation } from './MenuNavigation';
import type { Screen } from './ScreenManager';
import { ScreenId } from './ScreenManager';
import { injectSharedUIStyles } from './ui-styles';

/**
 * PauseUI — overlay shown while the game is paused.
 *
 * Owns no game state: it reports the chosen action via setOnAction and lets the game
 * loop decide what resuming or quitting actually does. The map is not here — it is a tab
 * of the inventory (`ui/MapMenu`, hosted by `ui/InventoryMenu`).
 */

/** Action chosen from the pause menu; handled by the game loop in index.ts. */
export enum PauseAction {
  RESUME = 'resume',
  SETTINGS = 'settings',
  QUIT = 'quit',
}

export class PauseUI implements Screen {
  readonly id = ScreenId.PAUSE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onAction: ((action: PauseAction) => void) | null = null;
  private unsubSource: (() => void) | null = null;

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
    this.attachNav();
    // Hints are baked in by render(), so switching keyboard↔controller while the menu is
    // open needs an explicit rebuild; the cursor is carried across it.
    this.unsubSource = onInputSourceChange(() => {
      const cursor = this.nav.getCursor();
      this.render();
      this.attachNav(cursor);
    });
  }

  private attachNav(startIndex = 0) {
    this.nav.attach(this.overlay, { onBack: () => this.onAction?.(PauseAction.RESUME), startIndex });
  }

  hide() {
    this.nav.detach();
    this.unsubSource?.();
    this.unsubSource = null;
    this.overlay.style.display = 'none';
  }

  private render() {
    this.overlay.innerHTML = `
      <div class="pause-content">
        <div class="pause-box ui-panel--solid">
          <button class="ui-btn" data-action="resume">Resume</button>
          <button class="ui-btn" data-action="settings">Settings</button>
          <button class="ui-btn" data-action="quit">Quit</button>
        </div>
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
      .pause-box {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        padding: 12px 16px;
        min-width: 200px;
      }
    `;
    document.head.appendChild(style);
  }
}
