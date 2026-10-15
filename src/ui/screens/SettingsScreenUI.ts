import { Howler } from 'howler';
import { onInputSourceChange } from '../../components/Input';
import {
	isDebugMode,
	setDebugMode,
	setScreenShakeEnabled,
} from '../../constants';
import { gameStore } from '../../state/gameStore';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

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

/** A slide toggle (`.ui-toggle` in BunkerStyles). Still a `.ui-btn`, so MenuNavigation reaches it. */
function toggleHtml(action: string, on: boolean): string {
	return `<button class="ui-btn ui-toggle${on ? ' on' : ''}" data-action="${action}"><span class="ui-toggle__knob"></span><span class="ui-toggle__label">${on ? 'ON' : 'OFF'}</span></button>`;
}

/** Flips a toggle built by {@link toggleHtml} to `on` in place. */
function setToggle(btn: HTMLElement, on: boolean) {
	btn.classList.toggle('on', on);
	const label = btn.querySelector('.ui-toggle__label');
	if (label) label.textContent = on ? 'ON' : 'OFF';
}

export class SettingsScreenUI implements Screen {
	readonly id = ScreenId.SETTINGS;
	private overlay: HTMLDivElement;
	private nav = new MenuNavigation();
	private onBack: (() => void) | null = null;
	private unsubSource: (() => void) | null = null;

	constructor() {
		injectBunkerStyles();
		this.overlay = document.createElement('div');
		this.overlay.id = 'settings-screen';
		// Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
		// the pause menu), and fading in over it flashes the lit world for the fade's duration —
		// the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
		this.overlay.className = 'ui-panel';
		this.overlay.style.display = 'none';
		this.injectStyles();
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);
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
		const onBack =
			this.onBack ?? (() => screenManager.switchTo(ScreenId.TITLE));
		this.nav.attach(this.overlay, { onBack, startIndex });
	}

	private render() {
		const { masterVolume, musicEnabled, screenShake, mobileControls } =
			gameStore.getState();
		const pct = Math.round(masterVolume * 100);
		const volumeAtMin = masterVolume <= 0;
		const volumeAtMax = masterVolume >= 1;
		const musicRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Music</span>
        <div class="ui-settings-row__controls">
          ${toggleHtml('music-toggle', musicEnabled)}
        </div>
      </div>`;
		const shakeRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Screen Shake</span>
        <div class="ui-settings-row__controls">
          ${toggleHtml('shake-toggle', screenShake)}
        </div>
      </div>`;
		const languageRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Language</span>
        <div class="ui-settings-row__controls">
          <button class="ui-btn ui-btn--mini ui-btn--disabled" data-action="language" disabled aria-disabled="true">En</button>
        </div>
      </div>`;
		const debugRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Debug Mode</span>
        <div class="ui-settings-row__controls">
          ${toggleHtml('debug-toggle', isDebugMode())}
        </div>
      </div>`;

		const mobileControlsRow = `
      <div class="ui-settings-row">
        <span class="ui-settings-row__label">Mobile Controls</span>
        <div class="ui-settings-row__controls">
          ${toggleHtml('mobile-controls-toggle', mobileControls)}
        </div>
      </div>`;

		// The slider only displays the level; the two steppers either side of it drive it.
		this.overlay.innerHTML = windowHtml({
			title: 'Settings',
			extraClass: 'settings-content',
			body: `
        <div class="ui-menu">
          <div class="ui-settings-row">
            <span class="ui-settings-row__label">Volume</span>
            <div class="ui-settings-row__controls settings-volume">
              <button class="ui-btn ui-btn--mini ${volumeAtMin ? DISABLED_CLASS : ''}" data-action="vol-down"${volumeAtMin ? ' disabled' : ''}>-</button>
              <div class="ui-slider" style="--value: ${pct}%"><div class="ui-slider__track"><div class="ui-slider__fill"></div></div><div class="ui-slider__thumb"></div></div>
              <button class="ui-btn ui-btn--mini ${volumeAtMax ? DISABLED_CLASS : ''}" data-action="vol-up"${volumeAtMax ? ' disabled' : ''}>+</button>
              <span class="ui-settings-row__value">${pct}%</span>
            </div>
          </div>
          ${musicRow}
          ${shakeRow}
          ${languageRow}
          ${debugRow}
          ${mobileControlsRow}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
		});

		this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
			btn.addEventListener('click', (e) => {
				const action = (e.currentTarget as HTMLElement).dataset.action;
				const { setMasterVolume, setMusicEnabled, setScreenShake } =
					gameStore.getState();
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
						setToggle(e.currentTarget as HTMLElement, next);
						break;
					}
					case 'shake-toggle': {
						const next = !gameStore.getState().screenShake;
						setScreenShake(next);
						setScreenShakeEnabled(next);
						setToggle(e.currentTarget as HTMLElement, next);
						break;
					}
					case 'debug-toggle': {
						const next = !isDebugMode();
						gameStore.getState().setDebugMode(next);
						setDebugMode(next);
						setToggle(e.currentTarget as HTMLElement, next);
						break;
					}
					case 'mobile-controls-toggle': {
						const next = !gameStore.getState().mobileControls;
						gameStore.getState().setMobileControls(next);
						setToggle(e.currentTarget as HTMLElement, next);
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
		const slider = this.overlay.querySelector(
			'.ui-slider',
		) as HTMLElement | null;
		slider?.style.setProperty('--value', `${Math.round(volume * 100)}%`);
		const volumeDown = this.overlay.querySelector(
			'[data-action="vol-down"]',
		) as HTMLButtonElement | null;
		const volumeUp = this.overlay.querySelector(
			'[data-action="vol-up"]',
		) as HTMLButtonElement | null;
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
        width: min(92vw, ${uiPx(400)});
        max-height: calc(100vh - ${uiPx(16)});
      }
      .settings-content .ui-window__body {
        overflow-y: auto;
      }
      .settings-content .ui-menu {
        max-width: none;
      }
      .ui-settings-row {
        width: 100%;
      }
      /* The slider takes whatever the label leaves. */
      .settings-volume {
        flex: 1 1 auto;
        min-width: 0;
      }
    `;
		document.head.appendChild(style);
	}
}
