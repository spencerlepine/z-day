/**
 * ConfirmModal — the shared "are you sure?" popup: a prompt line over Confirm/Cancel.
 *
 * Lifted out of `SaveDataScreenUI`, which owned it while it was the only surface asking the
 * question. It lives in `components/` for the usual reason (see AGENTS.md): a second surface
 * needed it, and a surface must never import another surface.
 *
 * It owns its own keyboard cursor — a `MenuNavigation` attached to the modal itself, with Cancel
 * pre-selected, so the destructive answer is never one blind press away. **The caller is
 * responsible for standing down whatever cursor it had**: pass `onOpen`/`onClose` (or check
 * `getIsOpen()` from a per-frame update, as the inventory does) so two cursors are never live at
 * once.
 */
import { MenuNavigation } from './MenuNavigation';
import { UILayer } from '../Layers';
import {
	ButtonVariant,
	menuEntryHtml,
	UI_THEME,
	uiPx,
} from '../styles/SharedStyles';
import { injectBunkerStyles } from '../styles/BunkerStyles';

/** Marks the injected stylesheet, so repeat constructions don't stack duplicates. */
const STYLE_ID = 'ui-confirm-modal-styles';

export class ConfirmModal {
	private modal: HTMLDivElement;
	private nav = new MenuNavigation();
	/** Run when Confirm is chosen, or null when the modal is closed. */
	private onConfirm: (() => void) | null = null;
	/** Run after the modal closes, whichever way it closed — the caller's cue to take its keys back. */
	private onClose: (() => void) | null = null;

	constructor() {
		injectBunkerStyles();
		ConfirmModal.injectStyles();
		this.modal = document.createElement('div');
		this.modal.className = 'ui-confirm-modal';
		this.modal.style.display = 'none';
		this.modal.innerHTML = `
      <section class="ui-confirm-box ui-window">
        <header class="ui-window__header"><h2 class="ui-window__title">Confirm</h2></header>
        <div class="ui-window__body ui-confirm-body">
          <span class="ui-confirm-text"></span>
          <div class="ui-confirm-actions"></div>
        </div>
      </section>
    `;
		(document.getElementById('game-container') || document.body).appendChild(
			this.modal,
		);
		/*
		 * Delegated to the modal rather than bound to each button, because `open` rebuilds the
		 * action row every time (to pick up the current key letters) and per-button listeners
		 * would be thrown away with the old elements.
		 */
		this.modal.addEventListener('click', (e) => {
			const btn = (e.target as HTMLElement).closest(
				'.ui-btn',
			) as HTMLElement | null;
			if (!btn) return;
			const confirmed = btn.dataset.confirm === 'yes';
			const action = this.onConfirm;
			const closed = this.onClose;
			this.close();
			if (confirmed) action?.();
			closed?.();
		});
	}

	getIsOpen(): boolean {
		return this.modal.style.display !== 'none';
	}

	/** The focused button, by position: left is 0, right is 1 (Confirm on the left unless `confirmOnRight`). */
	getCursor(): number {
		return this.nav.getCursor();
	}

	/**
	 * Opens the modal, handing the keyboard to its own cursor with the right-hand button
	 * pre-selected — Cancel by default. `confirmOnRight` swaps the order, so Confirm sits on the
	 * right and is the one pre-selected.
	 */
	open(
		prompt: string,
		onConfirm: () => void,
		onClose?: () => void,
		confirmOnRight = false,
	) {
		this.onConfirm = onConfirm;
		this.onClose = onClose ?? null;
		const text = this.modal.querySelector('.ui-confirm-text');
		if (text) text.textContent = prompt;
		// Rebuilt per open so the keycaps carry the letters for the live input source.
		const actions = this.modal.querySelector('.ui-confirm-actions');
		if (actions) {
			const confirmBtn = menuEntryHtml({
				label: 'Confirm',
				data: { confirm: 'yes' },
				variant: ButtonVariant.CONFIRM,
			});
			const cancelBtn = menuEntryHtml({
				label: 'Cancel',
				data: { confirm: 'no' },
				variant: ButtonVariant.DANGER,
			});
			actions.innerHTML = confirmOnRight
				? cancelBtn + confirmBtn
				: confirmBtn + cancelBtn;
		}
		this.modal.style.display = 'flex';
		this.nav.attach(this.modal, {
			startIndex: 1,
			onBack: () => {
				const closed = this.onClose;
				this.close();
				closed?.();
			},
		});
	}

	/** Closes without answering. Safe to call when already closed. */
	close() {
		this.onConfirm = null;
		this.onClose = null;
		this.nav.detach();
		this.modal.style.display = 'none';
	}

	private static injectStyles() {
		if (document.getElementById(STYLE_ID)) return;
		const style = document.createElement('style');
		style.id = STYLE_ID;
		style.textContent = `
      .ui-confirm-modal {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN_POPUP};
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ui-dim-modal);
        font-family: var(--font-game);
      }
      /* A small window with full-size buttons. Capped so a long prompt wraps rather than
         running edge to edge on a narrow screen. */
      .ui-confirm-box {
        min-width: min(${uiPx(360)}, calc(100vw - ${uiPx(16)}));
        max-width: min(${uiPx(480)}, calc(100vw - ${uiPx(16)}));
      }
      .ui-confirm-body {
        align-items: stretch;
        gap: var(--ui-space-xl);
        padding: var(--ui-space-xl);
      }
      .ui-confirm-text {
        padding: 0 var(--ui-space-sm);
        line-height: 1.4;
        font-size: var(--ui-font-body);
        color: ${UI_THEME.textAccentLight};
        letter-spacing: 0.07em;
        text-align: center;
        text-transform: uppercase;
      }
      /* Two full-size buttons sharing the row equally. */
      .ui-confirm-actions {
        display: flex;
        gap: var(--ui-space-md);
      }
      .ui-confirm-actions > .ui-menu-row {
        flex: 1;
      }
      .ui-confirm-actions .ui-btn {
        flex: 1;
        max-width: none;
      }
    `;
		document.head.appendChild(style);
	}
}
