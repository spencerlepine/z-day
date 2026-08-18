import { Howler } from 'howler';
import { onInputSourceChange } from '../components/Input';
import { debugRuntime, setScreenShakeEnabled } from '../constants';
import { gameStore } from '../state/gameStore';
import { MenuNavigation } from './MenuNavigation';
import type { Screen } from './ScreenManager';
import { ScreenId, screenManager } from './ScreenManager';
import { UILayer } from './ui-layers';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml } from './ui-styles';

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

/** The shared inactive-button class — see `.ui-btn--disabled` in `ui-styles.ts`. */
const DISABLED_CLASS = 'ui-btn--disabled';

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
    // Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
    // the pause menu), and fading in over it flashes the lit world for the fade's duration —
    // the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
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
    const volumeAtMin = masterVolume <= 0;
    const volumeAtMax = masterVolume >= 1;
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
        <div class="ui-menu">
          <div class="ui-volume-row">
            <div class="ui-settings-row">
              <span class="ui-settings-row__label">Volume</span>
              <button class="ui-btn ui-btn--mini ${volumeAtMin ? DISABLED_CLASS : ''}" data-action="vol-down">-</button>
              <button class="ui-btn ui-btn--mini ${volumeAtMax ? DISABLED_CLASS : ''}" data-action="vol-up">+</button>
            </div>
            <span class="ui-settings-row__value">${pct}%</span>
          </div>
          ${shakeRow}
          ${debugRow}
          ${menuEntryHtml({ label: 'Credits', data: { action: 'credits' } })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.DANGER })}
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
          case 'credits':
            // CreditsUI's Back returns here, so no back target has to be injected.
            screenManager.switchTo(ScreenId.CREDITS);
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

  /**
   * Repaints the percentage and, with it, the two steppers' availability — the volume is
   * clamped to 0…1, so at either end one of them is a no-op and must stop looking live.
   *
   * Only the class is applied, never the `disabled` attribute: `MenuNavigation` captures its
   * entries at attach time, so disabling one of these mid-screen would leave the cursor able
   * to land on a button whose click event the attribute then swallows. The class alone makes
   * the state legible, and the handler's own `Math.min`/`Math.max` already makes the press
   * harmless.
   */
  private updateVolumeDisplay() {
    const volume = gameStore.getState().masterVolume;
    const el = this.overlay.querySelector('.ui-settings-row__value');
    if (el) el.textContent = `${Math.round(volume * 100)}%`;
    this.overlay.querySelector('[data-action="vol-down"]')?.classList.toggle(DISABLED_CLASS, volume <= 0);
    this.overlay.querySelector('[data-action="vol-up"]')?.classList.toggle(DISABLED_CLASS, volume >= 1);
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #settings-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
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
