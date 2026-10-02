/**
 * ConfirmModal — the shared "are you sure?" popup: a prompt line over Confirm/Cancel.
 *
 * Lifted out of `SaveDataScreenUI`, which owned it while it was the only surface asking the
 * question. It lives in `components/` for the usual reason (see CLAUDE.md): a second surface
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
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml, UI_THEME, uiPx } from '../styles/SharedStyles';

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
    injectSharedUIStyles();
    ConfirmModal.injectStyles();
    this.modal = document.createElement('div');
    this.modal.className = 'ui-confirm-modal';
    this.modal.style.display = 'none';
    this.modal.innerHTML = `
      <div class="ui-confirm-box ui-panel--solid">
        <span class="ui-confirm-text"></span>
        <div class="ui-confirm-actions"></div>
      </div>
    `;
    (document.getElementById('game-container') || document.body).appendChild(this.modal);
    /*
     * Delegated to the modal rather than bound to each button, because `open` rebuilds the
     * action row every time (to pick up the current key letters) and per-button listeners
     * would be thrown away with the old elements.
     */
    this.modal.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('.ui-btn') as HTMLElement | null;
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

  /** Opens the modal, handing the keyboard to its own cursor with Cancel pre-selected. */
  open(prompt: string, onConfirm: () => void, onClose?: () => void) {
    this.onConfirm = onConfirm;
    this.onClose = onClose ?? null;
    const text = this.modal.querySelector('.ui-confirm-text');
    if (text) text.textContent = prompt;
    // Rebuilt per open so the keycaps carry the letters for the live input source.
    const actions = this.modal.querySelector('.ui-confirm-actions');
    if (actions) {
      actions.innerHTML =
        menuEntryHtml({ label: 'Confirm', data: { confirm: 'yes' }, variant: ButtonVariant.CONFIRM, small: true })
        + menuEntryHtml({ label: 'Cancel', data: { confirm: 'no' }, variant: ButtonVariant.DANGER, small: true });
    }
    this.modal.style.display = 'flex';
    this.nav.attach(this.modal, { startIndex: 1, onBack: () => {
      const closed = this.onClose;
      this.close();
      closed?.();
    } });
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
        background: rgba(7, 8, 4, 0.75);
        font-family: var(--font-game);
      }
      /* Dense, like the reference's confirmation popup — a small nested panel with the
         same button language at a smaller scale, not a roomy modal. */
      .ui-confirm-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: ${uiPx(12)};
        padding: ${uiPx(16)} ${uiPx(20)};
        /* Capped so a long prompt wraps rather than running edge to edge on a narrow screen. */
        max-width: min(${uiPx(480)}, calc(100vw - ${uiPx(16)}));
        box-sizing: border-box;
      }
      .ui-confirm-text {
        font-size: var(--ui-font-body);
        color: ${UI_THEME.textAccentLight};
        letter-spacing: 0.07em;
        text-align: center;
        text-transform: uppercase;
      }
      .ui-confirm-actions {
        display: flex;
        gap: var(--ui-space-sm);
      }
    `;
    document.head.appendChild(style);
  }
}
