import { gameStore } from '../state/gameStore';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * LoadGameUI — save management: start over, or export/import a save file.
 *
 * Export and import are not implemented yet (see the TODO-HUMAN markers below).
 */

export class LoadGameUI implements Screen {
  readonly id = ScreenId.LOAD_GAME;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'load-game-screen';
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private getLastSaveDate(): string {
    const state = gameStore.getState();
    if (!state.lastSaveTimestamp) return 'No save data';
    const d = new Date(state.lastSaveTimestamp);
    const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return `${date} ${time}`;
  }

  private render() {
    const saveInfo = this.getLastSaveDate();

    const isEmpty = !gameStore.getState().lastSaveTimestamp;
    const newGameBtn = isEmpty
      ? `<button class="ui-btn ui-btn--secondary" data-action="new" disabled>New Game</button>`
      : `<button class="ui-btn" data-action="new">New Game</button>`;

    this.overlay.innerHTML = `
      <div class="load-content">
        <h2 class="ui-heading">Load Game</h2>
        <span class="load-save-info">Last save: ${saveInfo}</span>
        <div class="ui-menu">
          ${newGameBtn}
          <button class="ui-btn" data-action="export">Export</button>
          <button class="ui-btn" data-action="import">Import</button>
          <button class="ui-btn ui-btn--secondary" data-action="back">Back</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'new':
            gameStore.getState().clearSave();
            this.render();
            this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
            break;
          case 'export':
            // TODO-HUMAN: add export save logic (download JSON blob)
            break;
          case 'import':
            // TODO-HUMAN: add import save logic (file picker, parse JSON, restore state)
            break;
          case 'back':
            screenManager.switchTo(ScreenId.TITLE);
            break;
        }
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #load-game-screen {
        position: fixed;
        inset: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .load-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .load-save-info {
        font-size: 11px;
        color: #888;
        letter-spacing: 1px;
      }
    `;
    document.head.appendChild(style);
  }
}
