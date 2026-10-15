import { Action, getScrollDirectionForKey } from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import {
	ButtonVariant,
	menuEntryHtml,
	uiPx,
	uiPxValue,
} from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';
import {
	injectScrollBarStyles,
	scrollBarHtml,
	syncScrollBarToPane,
} from '../components/ScrollBar';
import { UILayer } from '../Layers';
import { GAME_VERSION } from '../../constants';
import { parse } from 'yaml';
import creditsYaml from '../../../content/data/credits.yaml?raw';

/**
 * CreditsScreenUI — static attribution text. Same panel/background treatment as SaveDataScreenUI.
 *
 * Reached from the title screen, so Back returns there. The list is long, so the arrow keys
 * scroll it (as on the guide screen) and the cursor stays on Back.
 *
 * The credits live in `content/data/credits.yaml`, one entry per author, each work pointing at the
 * `<name>-license.txt` beside its file (the source of truth; content.test.ts checks they exist).
 * Adding a sound means adding its license file and its entry there.
 *
 * Licenses:
  ----
  CC0 (Public Domain): You can use, change, and sell these assets without any credit or money paid.
  CC-BY (Attribution): You can use and sell these assets, but you must write the creator's name in your game credits.
 */

/** One arrow press scrolls the credits this far, in UI units. */
const SCROLL_STEP_U = 60;

type CreditSection = 'music' | 'sound' | 'art';

/** One entry of content/data/credits.yaml; the game reads only what it shows (the license files are test-checked). */
interface Credit {
	section: CreditSection;
	author: string;
	license: string;
	text?: string;
	works: { title: string }[];
}

const CREDITS = parse(creditsYaml) as Credit[];

/** The credit text is plain data, but titles carry quotes and ampersands. */
function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function creditHtml(credit: Credit): string {
	if (credit.text)
		return `<p>${credit.text.trim().split('\n').map(escapeHtml).join('<br>')}</p>`;
	return (
		`<p><span class="credits-author">${escapeHtml(credit.author)}</span>` +
		` — ${escapeHtml(credit.works.map((w) => w.title).join(', '))} <span class="credits-license">(${escapeHtml(credit.license)})</span></p>`
	);
}

const sectionHtml = (section: CreditSection) =>
	CREDITS.filter((c) => c.section === section)
		.map(creditHtml)
		.join('\n        ');

export class CreditsScreenUI implements Screen {
	readonly id = ScreenId.CREDITS;
	private overlay: HTMLDivElement;
	private nav = new MenuNavigation();
	private scrollHandler: ((e: KeyboardEvent) => void) | null = null;

	constructor() {
		injectBunkerStyles();
		injectScrollBarStyles();
		this.overlay = document.createElement('div');
		this.overlay.id = 'credits-screen';
		// Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
		// nothing behind it — fading in reveals the empty page for the fade's duration. See
		// .ui-screen in ui-styles.ts.
		this.overlay.className = 'ui-panel';
		this.overlay.style.display = 'none';
		this.injectStyles();
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);

		this.overlay.innerHTML = `
      <div class="credits-layout">
        ${windowHtml({
					title: 'Credits',
					extraClass: 'credits-window',
					body: `
        <div class="credits-content">
        <p class="credits-version">${GAME_VERSION}</p>
        <p>(c) Spencer Lepine 2026</p>
        <h3 class="section-title">Music</h3>
        ${sectionHtml('music')}
        <h3 class="section-title">Sound</h3>
        ${sectionHtml('sound')}
        <h3 class="section-title">Art</h3>
        ${sectionHtml('art')}
        </div>
        ${scrollBarHtml()}`,
				})}
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>
      </div>
    `;

		this.overlay
			.querySelector('[data-action="back"]')
			?.addEventListener('click', () => this.goBack());
	}

	private goBack() {
		screenManager.switchTo(ScreenId.TITLE);
	}

	show() {
		this.overlay.style.display = 'flex';
		// Arrows scroll the list, so they must not also step the cursor.
		this.nav.attach(this.overlay, {
			onBack: () => this.goBack(),
			arrowKeysStepCursor: false,
		});
		const pane = this.overlay.querySelector(
			'.credits-content',
		) as HTMLElement | null;
		if (!pane) return;
		const bar = this.overlay.querySelector(
			'.ui-scrollbar',
		) as HTMLElement | null;
		pane.scrollTop = 0;
		if (bar) syncScrollBarToPane(bar, pane);
		this.scrollHandler = (e: KeyboardEvent) => {
			const direction = getScrollDirectionForKey(e.code);
			if (!direction) return;
			e.preventDefault();
			const step = uiPxValue(SCROLL_STEP_U);
			pane.scrollTop += direction === Action.DOWN ? step : -step;
			if (bar) syncScrollBarToPane(bar, pane);
		};
		window.addEventListener('keydown', this.scrollHandler);
	}

	hide() {
		this.nav.detach();
		if (this.scrollHandler) {
			window.removeEventListener('keydown', this.scrollHandler);
			this.scrollHandler = null;
		}
		this.overlay.style.display = 'none';
	}

	private injectStyles() {
		const style = document.createElement('style');
		style.textContent = `
      #credits-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      /* Window above, Back below; the column fits the 500u-tall phone budget, and the window's
         list scrolls internally rather than overflowing. */
      .credits-layout {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-lg);
        width: 100%;
        max-width: ${uiPx(640)};
        max-height: calc(100vh - ${uiPx(32)});
        padding: var(--ui-space-lg);
        box-sizing: border-box;
      }
      .credits-window {
        width: 100%;
        flex: 1 1 auto;
        min-height: 0;
      }
      .credits-window .ui-window__body {
        flex: 1 1 auto;
        flex-direction: row;
        min-height: 0;
      }
      .credits-content {
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-lg);
        min-height: 0;
        overflow-y: auto;
        scrollbar-width: none;
      }
      .credits-content::-webkit-scrollbar {
        display: none;
      }
      .credits-content p {
        margin: 0;
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        color: var(--ui-text-secondary);
        text-align: center;
        overflow-wrap: break-word;
      }
      /* A stencil label between two rule lines — lighter than a plate, so the window's plate
         stays the only title. */
      .credits-content .section-title {
        display: flex;
        align-items: center;
        gap: var(--ui-space-md);
        align-self: stretch;
        margin-top: var(--ui-space-md);
        padding: 0;
        font-size: var(--ui-font-body);
        font-weight: normal;
        color: var(--ui-text-accent);
        letter-spacing: 0.12em;
      }
      .credits-content .section-title::before,
      .credits-content .section-title::after {
        content: '';
        flex: 1;
        height: var(--ui-line);
        background: var(--ui-inner-line);
      }
      .credits-author {
        color: var(--ui-text);
      }
      .credits-license {
        color: var(--ui-text-muted);
      }
      .credits-content .credits-version {
        font-size: var(--ui-font-caption);
        color: var(--ui-text-muted);
      }
    `;
		document.head.appendChild(style);
	}
}
