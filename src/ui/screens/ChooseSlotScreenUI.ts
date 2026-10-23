import {
	claimSaveSlot,
	formatSaveLabel,
	listSaveSlots,
	switchSaveSlot,
} from '../../state/saveSlots';
import { setDebugMode } from '../../constants';
import { gameStore } from '../../state/gameStore';
import { ensurePlayerId } from '../../state/playerId';
import { PLAY_TESTING_SAVE_SLOT_ID } from '../../state/saveSlotStorage';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

/**
 * ChooseSlotScreenUI — where "Play" lands: a filled slot continues that save, an empty slot
 * starts a new mission in it. Read-only; exporting, deleting and importing live in
 * SaveDataScreenUI. Like it, this is a menu, so it may call `switchSaveSlot` (see saveSlots.ts).
 * On the dev server, a "Demo World" button under the slots enters the dev testing world on a wiped slot.
 * Asks for the player id (`ensurePlayerId`) on open if none is saved yet, so the splash, loading and
 * title screens play through uninterrupted.
 */
export class ChooseSlotScreenUI implements Screen {
	readonly id = ScreenId.CHOOSE_SLOT;
	private overlay: HTMLDivElement;
	private nav = new MenuNavigation();
	/** Bumped per `show`/`hide`, so a stale async `show` can't attach over a newer one. */
	private showToken = 0;

	constructor() {
		injectBunkerStyles();
		this.overlay = document.createElement('div');
		this.overlay.id = 'choose-slot-screen';
		// No .ui-screen fade-in, for the same reason as SaveDataScreenUI: a base screen has nothing behind it.
		this.overlay.className = 'ui-panel';
		this.overlay.style.display = 'none';
		this.injectStyles();
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);
	}

	async show() {
		const token = ++this.showToken;
		this.overlay.style.display = 'flex';
		await this.render();
		if (token !== this.showToken) return;
		await ensurePlayerId();
		if (token !== this.showToken || this.overlay.style.display === 'none')
			return;
		this.nav.attach(this.overlay, {
			onBack: () => screenManager.switchTo(ScreenId.TITLE),
			startIndex: 0,
		});
	}

	hide() {
		this.showToken++;
		this.nav.detach();
		this.overlay.style.display = 'none';
	}

	private async render() {
		const slots = await listSaveSlots();

		const slotButtons = slots
			.map(({ id, createdAt }, i) =>
				menuEntryHtml({
					label:
						id !== null && createdAt !== null
							? formatSaveLabel(id, createdAt)
							: 'New Mission',
					data: { action: 'slot', position: String(i) },
				}),
			)
			.join('');

		this.overlay.innerHTML = windowHtml({
			title: 'Choose Slot',
			extraClass: 'choose-slot-content',
			body: `
        <div class="ui-menu">
          ${slotButtons}
          ${/* TEMP: Demo World shown in production builds too. Original dev-only gate:
          import.meta.env.DEV ? menuEntryHtml({ label: 'Demo World', data: { action: 'demo' } }) : '' */
					menuEntryHtml({ label: 'Demo World', data: { action: 'demo' } })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
		});

		this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
			btn.addEventListener('click', (e) => {
				const el = e.currentTarget as HTMLElement;
				if (el.dataset.action === 'back') {
					screenManager.switchTo(ScreenId.TITLE);
					return;
				}
				if (el.dataset.action === 'demo') {
					void this.enterDemoWorld();
					return;
				}
				void claimSaveSlot(Number(el.dataset.position))
					.then(switchSaveSlot)
					.then(() => screenManager.switchTo(ScreenId.GAME));
			});
		});
	}

	/** The dev testing world: the fixed `play-testing` slot, wiped so every entry starts fresh. */
	private async enterDemoWorld() {
		await switchSaveSlot(PLAY_TESTING_SAVE_SLOT_ID);
		gameStore.getState().clearSave();
		// Settings saves the toggle to this slot, so the runtime flag must follow it.
		setDebugMode(gameStore.getState().debugMode === true);
		screenManager.switchTo(ScreenId.GAME);
	}

	private injectStyles() {
		const style = document.createElement('style');
		style.textContent = `
      #choose-slot-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .choose-slot-content {
        width: min(92vw, ${uiPx(400)});
        max-height: calc(100vh - ${uiPx(16)});
      }
      .choose-slot-content .ui-menu {
        max-width: none;
        margin-top: var(--ui-space-sm);
      }
      /* TEMPORARY: blue tint so the dev-only Demo World button stands out. */
      .choose-slot-content .ui-btn[data-action="demo"] {
        --bv-frame-top: #6fa8e8;
        --bv-frame: #3d6fae;
        --bv-frame-shade: #274a78;
        --bv-face: #1f3a5c;
        --bv-face-shade: #162a44;
        color: #a9cdf5;
      }
      .choose-slot-content .ui-btn[data-action="demo"]:hover,
      .choose-slot-content .ui-btn[data-action="demo"].ui-btn--active {
        --bv-frame-top: #9cc7f5;
        --bv-face: #2a4d7a;
        color: #d4e8ff;
      }
      .choose-slot-content .ui-btn[data-action="demo"].ui-btn--active { --bv-outline: #9cc7f5; }
    `;
		document.head.appendChild(style);
	}
}
