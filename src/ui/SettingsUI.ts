import { Howler } from 'howler';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * SettingsUI — global options. Currently just master volume, applied straight to
 * Howler so it affects every sound and music layer at once.
 *
 * Reachable from both the title screen and (via setOnBack) the pause menu, so the back
 * action is injected rather than hardcoded.
 */

export class SettingsUI implements Screen {
  readonly id = ScreenId.SETTINGS;
  private overlay: HTMLDivElement;
  private volume = 1.0;
  private nav = new MenuNavigation();
  private onBack: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'settings-screen';
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.volume = Howler.volume();
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnBack(cb: () => void) {
    this.onBack = cb;
  }

  show() {
    this.volume = Howler.volume();
    this.render();
    this.overlay.style.display = 'flex';
    this.attachNav();
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private attachNav() {
    const backAction = this.onBack ?? (() => screenManager.switchTo(ScreenId.TITLE));
    this.nav.attach(this.overlay, { onBack: backAction });
  }

  private render() {
    const pct = Math.round(this.volume * 100);
    this.overlay.innerHTML = `
      <div class="settings-content">
        <h2 class="ui-heading">Settings</h2>
        <div class="settings-menu">
          <div class="settings-row">
            <span class="settings-label">Master Volume</span>
            <span class="settings-value">${pct}%</span>
          </div>
          <button class="ui-btn" data-action="vol-up">Volume Up</button>
          <button class="ui-btn" data-action="vol-down">Volume Down</button>
          <button class="ui-btn" data-action="back">Back</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'vol-up':
            this.volume = Math.min(1.0, this.volume + 0.1);
            Howler.volume(this.volume);
            this.render();
            this.attachNav();
            break;
          case 'vol-down':
            this.volume = Math.max(0, this.volume - 0.1);
            Howler.volume(this.volume);
            this.render();
            this.attachNav();
            break;
          case 'back':
            if (this.onBack) {
              this.onBack();
            } else {
              screenManager.switchTo(ScreenId.TITLE);
            }
            break;
        }
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #settings-screen {
        position: fixed;
        inset: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .settings-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .settings-menu {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        min-width: 200px;
      }
      .settings-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 8px 12px;
        background: rgba(0, 0, 0, 0.4);
        border: 1px solid #464030;
      }
      .settings-label {
        font-size: 12px;
        color: #bbb;
      }
      .settings-value {
        font-size: 14px;
        color: #c9982f;
        font-weight: bold;
      }
    `;
    document.head.appendChild(style);
  }
}
