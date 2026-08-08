import { Howler } from 'howler';
import { debugRuntime, setScreenShakeEnabled } from '../constants';
import { Action, getKeyForAction, onInputSourceChange } from '../components/Input';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import { gameStore } from '../state/gameStore';
import type { Screen } from './ScreenManager';

/**
 * SettingsUI — global options (volume, screen shake, debug overlay).
 *
 * Reachable from both the title screen and (via setOnBack) the pause menu, so the back
 * action is injected rather than hardcoded.
 *
 * ### Adding a new setting
 * 1. Add the field + setter to `gameStore` (`src/state/gameStore.ts`) —
 *    `DEFAULT_GAME_STATE`, `GameState` interface, and the store implementation.
 * 2. Read from `gameStore.getState()` in `render()` and write via the setter in the
 *    click handler. Apply any live side-effect (e.g. `Howler.volume()`) immediately.
 * 3. In `src/index.ts` → `showTitleScreen()`, read the stored value after hydration and
 *    apply the same side-effect so the previous session's setting is restored on reload.
 */

export class SettingsUI implements Screen {
  readonly id = ScreenId.SETTINGS;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onBack: (() => void) | null = null;
  private unsubSource: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'settings-screen';
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnBack(cb: () => void) {
    this.onBack = cb;
  }

  show() {
    Howler.volume(gameStore.getState().masterVolume);
    this.render();
    this.overlay.style.display = 'flex';
    this.attachNav();
    // render() bakes the hint letters in, so a keyboard↔controller switch while this
    // screen is open needs an explicit rebuild; the cursor is carried across it.
    this.unsubSource = onInputSourceChange(() => {
      const cursor = this.nav.getCursor();
      this.render();
      this.attachNav(cursor);
    });
  }

  hide() {
    this.nav.detach();
    this.unsubSource?.();
    this.unsubSource = null;
    this.overlay.style.display = 'none';
  }

  private attachNav(startIndex = 0) {
    const onBack = this.onBack ?? (() => screenManager.switchTo(ScreenId.TITLE));
    this.nav.attach(this.overlay, { onBack, startIndex });
  }

  private render() {
    const { masterVolume, screenShake, debugOverlay } = gameStore.getState();
    const pct = Math.round(masterVolume * 100);
    const selectKey = getKeyForAction(Action.ATTACK);
    const backKey = getKeyForAction(Action.BACK);
    const shakeRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Screen Shake</span>
        <button class="ui-btn ui-btn--mini ${screenShake ? 'on' : ''}" data-action="shake-toggle">${screenShake ? 'ON' : 'OFF'}</button>
      </div>`;
    const debugRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Debug Mode</span>
        <button class="ui-btn ui-btn--mini ${debugOverlay ? 'on' : ''}" data-action="debug-toggle">${debugOverlay ? 'ON' : 'OFF'}</button>
      </div>`;

    this.overlay.innerHTML = `
      <div class="settings-content">
        <h2 class="ui-heading">Settings</h2>
        <div class="ui-hint-bar">[${selectKey}] Select  [${backKey}] Back</div>
        <div class="ui-menu">
          <div class="ui-settings-row">
            <span class="ui-settings-row__label">Master Volume</span>
            <button class="ui-btn ui-btn--mini" data-action="vol-down">-</button>
            <span class="ui-settings-row__value">${pct}%</span>
            <button class="ui-btn ui-btn--mini" data-action="vol-up">+</button>
          </div>
          ${shakeRow}
          ${debugRow}
          <button class="ui-btn ui-btn--secondary" data-action="back">Back</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        const { setMasterVolume, setScreenShake, setDebugOverlay } = gameStore.getState();
        switch (action) {
          case 'vol-up': {
            const next = Math.min(1.0, gameStore.getState().masterVolume + 0.1);
            setMasterVolume(next);
            Howler.volume(next);
            this.updateVolumeDisplay();
            break;
          }
          case 'vol-down': {
            const next = Math.max(0, gameStore.getState().masterVolume - 0.1);
            setMasterVolume(next);
            Howler.volume(next);
            this.updateVolumeDisplay();
            break;
          }
          case 'shake-toggle': {
            const next = !gameStore.getState().screenShake;
            setScreenShake(next);
            setScreenShakeEnabled(next);
            const pip = e.currentTarget as HTMLElement;
            pip.textContent = next ? 'ON' : 'OFF';
            pip.classList.toggle('on', next);
            break;
          }
          case 'debug-toggle': {
            const next = !gameStore.getState().debugOverlay;
            setDebugOverlay(next);
            // Single entry point — setOverlay flips visibility and fires the redraw
            // subscribers every debug overlay owner registers.
            debugRuntime.setOverlay(next);
            const pip = e.currentTarget as HTMLElement;
            pip.textContent = next ? 'ON' : 'OFF';
            pip.classList.toggle('on', next);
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
    const el = this.overlay.querySelector('.ui-settings-row__value');
    if (el) el.textContent = `${Math.round(gameStore.getState().masterVolume * 100)}%`;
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
    `;
    document.head.appendChild(style);
  }
}
