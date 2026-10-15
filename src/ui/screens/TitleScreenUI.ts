import { GAME_VERSION } from '../../constants';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { SCREEN_EDGE_INSET_U } from '../SafeArea';
import {
	ButtonVariant,
	menuEntryHtml,
	UI_THEME,
	uiPx,
} from '../styles/SharedStyles';
import { injectBunkerStyles } from '../styles/BunkerStyles';
import {
	hardwareAccelerationHint,
	hasHardwareWebGL,
} from '../../utils/gpuSupport';

/**
 * TitleScreenUI — the game's entry screen.
 *
 * "Play" opens ChooseSlotScreenUI, where the player continues a save or starts a new mission.
 */

const TITLE_LOGO_URL = '/art/ui/branding/logo.png';
const TITLE_BG_URL = '/art/ui/branding/title-screen-bg.png';

export class TitleScreenUI implements Screen {
	readonly id = ScreenId.TITLE;
	private overlay: HTMLDivElement;
	private nav = new MenuNavigation();
	/**
	 * The two large title images, fetched and decoded from page load (behind the studio splash)
	 * so the first `show` doesn't flash while they download. Held so the decoded images stay cached.
	 */
	private readonly preloaded = [TITLE_LOGO_URL, TITLE_BG_URL].map((url) => {
		const img = new Image();
		img.src = url;
		return img;
	});
	/** Settles once both title images are decoded, or failed (a missing image never blocks the title). */
	readonly imagesReady: Promise<unknown> = Promise.allSettled(
		this.preloaded.map((img) => img.decode()),
	);

	constructor() {
		injectBunkerStyles();
		this.overlay = document.createElement('div');
		this.overlay.id = 'title-screen';
		// Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
		// the pause menu), and fading in over it flashes the lit world for the fade's duration —
		// the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
		this.overlay.style.display = 'none';
		this.injectStyles();
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);
	}

	show() {
		this.render();
		this.overlay.style.display = 'flex';
		this.nav.attach(this.overlay);
	}

	/**
	 * Instant, like every other screen's hide.
	 *
	 * This screen briefly had a fade-out, to crossfade into the pre-game loading overlay that
	 * appears beneath it. It was removed: the title also exits to Save Slots, How to Play, and
	 * Settings, and against a screen that fades *in*, two elements are mid-fade at once and the
	 * near-black backdrop shows through the pair of them — a visible dip. One animation per
	 * screen change is the rule that keeps every path clean, so the incoming screen owns it.
	 *
	 * The loading overlay needs nothing from here anyway: its own background is the same
	 * #0a0f09 as the page behind this screen, so it has nothing to fade in *from* except its
	 * sprite and progress bar, and the handover is already seamless.
	 */
	hide() {
		this.nav.detach();
		this.overlay.style.display = 'none';
	}

	private render() {
		const entry = (action: string, label: string, variant?: ButtonVariant) =>
			menuEntryHtml({ label, data: { action }, variant });

		this.overlay.innerHTML = `
      <div class="title-panel">
        <img class="title-logo" src="${TITLE_LOGO_URL}" alt="Z-Day New Dawn" />
        <div class="ui-menu">
          ${entry('play', 'Play')}
          ${/* Hidden until LAN is built: entry('lan', 'LAN', ButtonVariant.CONFIRM) */ ''}
          ${entry('load', 'Save Slots')}
          ${entry('guide', 'How to Play')}
          ${entry('credits', 'Credits')}
          ${entry('settings', 'Settings')}
        </div>
      </div>
      <span class="title-version">${GAME_VERSION}</span>
      ${
				hasHardwareWebGL()
					? ''
					: `
        <div class="title-gpu-warning">
          Hardware acceleration is off, so the game may render a black screen.<br />
          ${hardwareAccelerationHint()}
        </div>
      `
			}
    `;

		this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
			btn.addEventListener('click', (e) => {
				const action = (e.currentTarget as HTMLElement).dataset.action;
				switch (action) {
					case 'play':
						screenManager.switchTo(ScreenId.CHOOSE_SLOT);
						break;
					// Hidden until LAN is built:
					// case 'lan':
					//   screenManager.switchTo(ScreenId.LAN_OPTIONS);
					//   break;
					case 'load':
						screenManager.switchTo(ScreenId.LOAD_GAME);
						break;
					case 'guide':
						// GuideScreenUI's Back defaults to the title screen, so no setOnBack is needed here.
						screenManager.switchTo(ScreenId.GUIDE);
						break;
					case 'credits':
						screenManager.switchTo(ScreenId.CREDITS);
						break;
					case 'settings':
						screenManager.switchTo(ScreenId.SETTINGS);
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
        z-index: ${UILayer.SCREEN};
        display: flex;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
        background: var(--ui-bg) url('${TITLE_BG_URL}') left center / auto 100% no-repeat;
        background-position: center;
      }
      /* One centered column — logo, buttons — sitting in the right half, over the
         part of the background that has scrolled off-screen. (auto 100% above keeps the
         source aspect ratio and anchors the survivor to the left edge.) */
      .title-panel {
        margin: 0 auto;
        width: max(50vw, ${uiPx(320)});
        box-sizing: border-box;
        padding: ${uiPx(24)} ${uiPx(32)};
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--ui-space-xl);
      }
      .title-logo {
        /* Wider than tall (~3.2:1), so width is the binding constraint. Deliberately wider
           than the .ui-menu button stack so the logo leads the column; at 340u wide it is
           ~105u tall, which with the five buttons keeps the column inside the 500u-tall
           phone budget. */
        width: min(100%, ${uiPx(340)});
        image-rendering: pixelated;
      }
      /* Pinned to the screen's bottom-left corner, outside the column. Same gap as every
         HUD element (SCREEN_EDGE_INSET_U), positioned against #title-screen itself since
         the screen owns its DOM rather than mounting in the shared safe area. */
      .title-version {
        position: absolute;
        left: ${uiPx(SCREEN_EDGE_INSET_U)};
        bottom: ${uiPx(SCREEN_EDGE_INSET_U)};
        font-size: var(--ui-font-caption);
        color: ${UI_THEME.textDim};
      }
      /* Informational only: not focusable, not clickable, so menu navigation never lands on it. */
      .title-gpu-warning {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        padding: var(--ui-space-sm) var(--ui-space-md);
        background: #d98c1f;
        color: #1a1206;
        font-size: var(--ui-font-caption);
        text-align: center;
        pointer-events: none;
      }
      /* Small windows (narrow or short) — a half-width panel is too cramped to read, so
         center the panel over a cover-cropped background instead of pinning it right. */
      @media (max-width: 820px), (max-height: 520px) {
        #title-screen {
          background-size: cover;
          background-position: center;
        }
        .title-panel {
          margin: 0 auto;
          width: min(100%, ${uiPx(460)});
        }
      }
    `;
		document.head.appendChild(style);
	}
}
