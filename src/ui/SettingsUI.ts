import { Howler } from 'howler';
import { DEBUG_MODE, debugRuntime, screenShakeEnabled, setScreenShakeEnabled } from '../constants';
import { Action, getKeyForAction } from '../components/Input';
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
  private onDebugToggle: ((enabled: boolean) => void) | null = null;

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

  setOnDebugToggle(cb: (enabled: boolean) => void) {
    this.onDebugToggle = cb;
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
    const onBack = this.onBack ?? (() => screenManager.switchTo(ScreenId.TITLE));
    this.nav.attach(this.overlay, { onBack });
  }

  private render() {
    const pct = Math.round(this.volume * 100);
    const debugOn = debugRuntime.overlayEnabled;
    const selectKey = getKeyForAction(Action.ATTACK);
    const backKey = getKeyForAction(Action.BACK);
    const shakeOn = screenShakeEnabled;
    const shakeRow = `
      <div class="settings-toggle-row">
        <span class="settings-toggle-label">Screen Shake</span>
        <button class="ui-btn settings-toggle-pip ${shakeOn ? 'on' : ''}" data-action="shake-toggle">${shakeOn ? 'ON' : 'OFF'}</button>
      </div>`;
    const debugRow = `
      <div class="settings-toggle-row">
        <span class="settings-toggle-label">Debug Mode</span>
        <button class="ui-btn settings-toggle-pip ${debugOn ? 'on' : ''}" data-action="debug-toggle">${debugOn ? 'ON' : 'OFF'}</button>
      </div>`;

    this.overlay.innerHTML = `
      <div class="settings-content">
        <h2 class="ui-heading">Settings</h2>
        <div class="settings-hint-bar">[${selectKey}] Select  [${backKey}] Back</div>
        <div class="settings-menu">
          <div class="settings-vol-row">
            <span class="settings-label">Master Volume</span>
            <button class="ui-btn settings-vol-btn" data-action="vol-down">-</button>
            <span class="settings-value">${pct}%</span>
            <button class="ui-btn settings-vol-btn" data-action="vol-up">+</button>
          </div>
          ${shakeRow}
          ${debugRow}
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
            this.updateVolumeDisplay();
            break;
          case 'vol-down':
            this.volume = Math.max(0, this.volume - 0.1);
            Howler.volume(this.volume);
            this.updateVolumeDisplay();
            break;
          case 'shake-toggle': {
            setScreenShakeEnabled(!screenShakeEnabled);
            const pip = e.currentTarget as HTMLElement;
            pip.textContent = screenShakeEnabled ? 'ON' : 'OFF';
            pip.classList.toggle('on', screenShakeEnabled);
            break;
          }
          case 'debug-toggle': {
            debugRuntime.overlayEnabled = !debugRuntime.overlayEnabled;
            this.onDebugToggle?.(debugRuntime.overlayEnabled);
            const pip = e.currentTarget as HTMLElement;
            pip.textContent = debugRuntime.overlayEnabled ? 'ON' : 'OFF';
            pip.classList.toggle('on', debugRuntime.overlayEnabled);
            break;
          }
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

  private updateVolumeDisplay() {
    const el = this.overlay.querySelector('.settings-value');
    if (el) el.textContent = `${Math.round(this.volume * 100)}%`;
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
      .settings-hint-bar {
        font-size: 12px;
        color: #888;
        letter-spacing: 1px;
        pointer-events: none;
        margin-bottom: -16px;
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
      .settings-vol-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 24px;
        background: #11100a;
        border: 3px solid #554b2c;
        box-shadow: inset 0 0 0 3px #38301c;
        font-family: var(--font-game);
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 2px;
      }
      .settings-label {
        font-size: 12px;
        color: #9b7627;
        flex: 1;
      }
      .settings-value {
        font-size: 12px;
        color: #c9982f;
        font-weight: bold;
        min-width: 42px;
        text-align: center;
        letter-spacing: 1px;
      }
      .settings-vol-btn {
        width: 28px;
        height: 28px;
        min-width: unset;
        padding: 0;
        font-size: 16px;
        line-height: 1;
        letter-spacing: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        color: #aaa;
        background: #1e2340;
        border: 2px solid #12172c;
        box-shadow: inset 2px 2px 0 #2e3560, inset -2px -2px 0 #0a0d1a;
      }
      .settings-vol-btn:hover,
      .settings-vol-btn.ui-btn--active {
        color: #c9982f;
        background: #3e476f;
        border-color: #12172c;
        box-shadow: inset -2px -2px 0 #6b77a8, inset 2px 2px 0 #1e2340;
        outline: none;
      }
      .settings-toggle-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 24px;
        background: #11100a;
        border: 3px solid #554b2c;
        box-shadow: inset 0 0 0 3px #38301c;
        color: #9b7627;
        font-family: var(--font-game);
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 2px;
      }
      .settings-toggle-label {
        font-size: 12px;
      }
      .settings-toggle-pip {
        padding: 2px 8px;
        font-size: 11px;
        letter-spacing: 1px;
        color: #aaa;
        background: #1e2340;
        border: 2px solid #12172c;
        box-shadow: inset 2px 2px 0 #2e3560, inset -2px -2px 0 #0a0d1a;
      }
      .settings-toggle-pip.on {
        color: #c9982f;
        background: #3e476f;
        border-color: #12172c;
        box-shadow: inset -2px -2px 0 #6b77a8, inset 2px 2px 0 #1e2340;
      }
    `;
    document.head.appendChild(style);
  }
}
