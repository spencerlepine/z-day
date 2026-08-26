import { Howler } from 'howler';
import { onInputSourceChange } from '../../components/Input';
import { setScreenShakeEnabled } from '../../constants';
import { gameStore, OnScreenControlsMode } from '../../state/gameStore';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml } from '../styles/SharedStyles';

/**
 * SettingsScreenUI — global options (master volume, music, screen shake, language).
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

export class SettingsScreenUI implements Screen {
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
    const { masterVolume, musicEnabled, screenShake, onScreenControls } = gameStore.getState();
    const pct = Math.round(masterVolume * 100);
    const volumeAtMin = masterVolume <= 0;
    const volumeAtMax = masterVolume >= 1;
    const musicRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Music</span>
        <div class="ui-settings-row__controls">
          <button class="ui-btn ui-btn--mini ui-settings-toggle ${musicEnabled ? 'on' : ''}" data-action="music-toggle">${musicEnabled ? 'ON' : 'OFF'}</button>
        </div>
      </div>`;
    const shakeRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Screen Shake</span>
        <div class="ui-settings-row__controls">
          <button class="ui-btn ui-btn--mini ui-settings-toggle ${screenShake ? 'on' : ''}" data-action="shake-toggle">${screenShake ? 'ON' : 'OFF'}</button>
        </div>
      </div>`;
    const languageRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Language</span>
        <div class="ui-settings-row__controls">
          <button class="ui-btn ui-btn--mini ui-settings-toggle ui-btn--disabled" data-action="language" disabled aria-disabled="true">En</button>
        </div>
      </div>`;
    const controlsRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">On-screen Controls</span>
        <div class="ui-settings-row__controls ui-settings-row__choices" role="radiogroup" aria-label="On-screen Controls">
          ${[OnScreenControlsMode.OFF, OnScreenControlsMode.AUTO, OnScreenControlsMode.ON].map((mode) => `
            <button class="ui-btn ui-btn--mini ui-settings-choice ${onScreenControls === mode ? 'on' : ''}" data-action="controls-mode" data-mode="${mode}" role="radio" aria-checked="${onScreenControls === mode}">${mode.toUpperCase()}</button>
          `).join('')}
        </div>
      </div>`;

    this.overlay.innerHTML = `
      <div class="settings-content">
        <h2 class="ui-heading">Settings</h2>
        <div class="ui-menu">
          <div class="ui-volume-row">
            <div class="ui-settings-row">
              <span class="ui-settings-row__label">Volume</span>
              <div class="ui-settings-row__controls">
                <button class="ui-btn ui-btn--mini ${volumeAtMin ? DISABLED_CLASS : ''}" data-action="vol-down"${volumeAtMin ? ' disabled' : ''}>-</button>
                <button class="ui-btn ui-btn--mini ${volumeAtMax ? DISABLED_CLASS : ''}" data-action="vol-up"${volumeAtMax ? ' disabled' : ''}>+</button>
                <span class="ui-settings-row__value">${pct}%</span>
              </div>
            </div>
          </div>
          ${musicRow}
          ${shakeRow}
          ${controlsRow}
          ${languageRow}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.DANGER })}
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        const { setMasterVolume, setMusicEnabled, setScreenShake, setOnScreenControls } = gameStore.getState();
        switch (action) {
          case 'vol-up': {
            const next = Math.min(1.0, gameStore.getState().masterVolume + 0.1);
            setMasterVolume(next);
            Howler.volume(next);
            this.updateVolumeDisplay();
            this.refreshNav();
            break;
          }
          case 'vol-down': {
            const next = Math.max(0, gameStore.getState().masterVolume - 0.1);
            setMasterVolume(next);
            Howler.volume(next);
            this.updateVolumeDisplay();
            this.refreshNav();
            break;
          }
          case 'music-toggle': {
            const next = !gameStore.getState().musicEnabled;
            setMusicEnabled(next);
            const pip = e.currentTarget as HTMLElement;
            pip.textContent = next ? 'ON' : 'OFF';
            pip.classList.toggle('on', next);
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
          case 'controls-mode': {
            const mode = (e.currentTarget as HTMLElement).dataset.mode as OnScreenControlsMode;
            setOnScreenControls(mode);
            this.render();
            this.attachNav(this.nav.getCursor());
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

  /**
   * Repaints the percentage and, with it, the two steppers' availability — the volume is
   * clamped to 0…1, so at either end one of them is a no-op and must stop looking live.
   *
  * Keep both the visual state and native button state in sync. The native attribute removes
  * an unavailable stepper from the browser's Tab order.
   */
  private updateVolumeDisplay() {
    const volume = gameStore.getState().masterVolume;
    const el = this.overlay.querySelector('.ui-settings-row__value');
    if (el) el.textContent = `${Math.round(volume * 100)}%`;
    const volumeDown = this.overlay.querySelector('[data-action="vol-down"]') as HTMLButtonElement | null;
    const volumeUp = this.overlay.querySelector('[data-action="vol-up"]') as HTMLButtonElement | null;
    volumeDown?.classList.toggle(DISABLED_CLASS, volume <= 0);
    volumeDown?.toggleAttribute('disabled', volume <= 0);
    volumeUp?.classList.toggle(DISABLED_CLASS, volume >= 1);
    volumeUp?.toggleAttribute('disabled', volume >= 1);
  }

  private refreshNav() {
    this.attachNav(this.nav.getCursor());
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
      .settings-content .ui-menu {
        max-width: min(92vw, 420px);
      }
      .ui-settings-row {
        width: min(100%, 420px);
      }
      .ui-settings-row__controls {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 4px;
        min-height: 42px;
        padding: 6px;
        background: var(--ui-button-bg);
        border: 2px solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 1px var(--ui-border),
          inset 0 1px 0 var(--ui-border-highlight);
        clip-path: polygon(0 4px, 4px 0, calc(100% - 4px) 0, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 0 calc(100% - 4px));
      }
      .ui-settings-toggle {
        width: clamp(42px, 12vw, 48px);
      }
      .ui-settings-choice {
        width: clamp(38px, 12vw, 52px);
      }
      .ui-settings-row__choices {
        flex-shrink: 0;
      }
      .ui-settings-row__value {
        min-width: 42px;
      }
    `;
    document.head.appendChild(style);
  }
}
