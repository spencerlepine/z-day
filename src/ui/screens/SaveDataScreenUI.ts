import { gameStore } from '../../state/gameStore';
import { exportSave, importSave, pickSaveFile } from '../../state/saveTransfer';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml, UI_THEME } from '../styles/SharedStyles';

/**
 * SaveDataScreenUI — save management: start over, or export/import a save file.
 *
 * Both destructive actions (wiping the save, importing over it) route through the one
 * `openConfirm` modal — it takes the prompt text and what to run on Confirm, so a new
 * destructive action doesn't need a second modal.
 *
 * The transient result line above the save timestamp is intentionally in-memory only:
 * it reports the outcome of the last import this page-load and vanishes on refresh.
 */

/** Outcome of the last import attempt, or null when none has run this page-load. */
interface FeedbackMessage {
  ok: boolean;
  text: string;
}

export class SaveDataScreenUI implements Screen {
  readonly id = ScreenId.LOAD_GAME;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  /** Second cursor, live only while a confirmation is showing. */
  private confirmNav = new MenuNavigation();
  private confirmModal: HTMLDivElement;
  /** Run when the open confirmation's Confirm button is chosen. */
  private onConfirm: (() => void) | null = null;
  private feedback: FeedbackMessage | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'load-game-screen';
    // Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
    // nothing behind it — fading in reveals the empty page for the fade's duration. See
    // .ui-screen in ui-styles.ts.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);

    this.confirmModal = document.createElement('div');
    this.confirmModal.id = 'load-confirm-modal';
    this.confirmModal.style.display = 'none';
    this.confirmModal.innerHTML = `
      <div class="load-confirm-box ui-panel--solid">
        <span class="load-confirm-text"></span>
        <div class="load-confirm-actions"></div>
      </div>
    `;
    // Sibling of the panel, not a child: `render()` replaces the panel's innerHTML,
    // and `nav` would otherwise pick up the modal's buttons as menu entries.
    (document.getElementById('game-container') || document.body).appendChild(this.confirmModal);
    /*
     * Delegated to the modal rather than bound to each button, because `openConfirm`
     * rebuilds the action row every time it opens (to pick up the current key letters) and
     * per-button listeners would be thrown away with the old elements.
     */
    this.confirmModal.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('.ui-btn') as HTMLElement | null;
      if (!btn) return;
      const confirmed = btn.dataset.confirm === 'yes';
      const action = this.onConfirm;
      this.closeConfirm();
      if (confirmed) action?.();
      // If the action navigated away (e.g. switchTo TITLE), the overlay is now hidden —
      // don't re-render or re-attach nav or we leave a stale keyboard listener running.
      if (this.overlay.style.display === 'none') return;
      this.render();
      this.attachNav();
    });
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.attachNav();
  }

  hide() {
    this.closeConfirm();
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private attachNav() {
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
  }

  /** Opens the modal, handing the keyboard to `confirmNav` with Cancel pre-selected. */
  private openConfirm(prompt: string, onConfirm: () => void) {
    this.onConfirm = onConfirm;
    const text = this.confirmModal.querySelector('.load-confirm-text');
    if (text) text.textContent = prompt;
    // Rebuilt per open so the keycaps carry the letters for the live input source.
    const actions = this.confirmModal.querySelector('.load-confirm-actions');
    if (actions) {
      actions.innerHTML =
        menuEntryHtml({ label: 'Confirm', data: { confirm: 'yes' }, variant: ButtonVariant.CONFIRM, small: true })
        + menuEntryHtml({ label: 'Cancel', data: { confirm: 'no' }, variant: ButtonVariant.DANGER, small: true });
    }
    this.nav.detach();
    this.confirmModal.style.display = 'flex';
    this.confirmNav.attach(this.confirmModal, { startIndex: 1, onBack: () => {
      this.closeConfirm();
      this.attachNav();
    } });
  }

  private closeConfirm() {
    this.onConfirm = null;
    this.confirmNav.detach();
    this.confirmModal.style.display = 'none';
  }

  /**
   * Import flow: picker → confirmation → parse. The file is only read after the player
   * confirms, so backing out of the dialog cannot touch the current save.
   */
  private async startImport() {
    const file = await pickSaveFile();
    if (!file) return;
    this.openConfirm(`Import "${file.name}"?`, () => {
      void this.runImport(file);
    });
  }

  private async runImport(file: File) {
    const result = await importSave(file);
    this.feedback = { ok: result.ok, text: result.message };
    // Re-render now that the async parse has settled — the click handler's own
    // render() ran before this resolved.
    this.render();
    this.attachNav();
  }

  private getLastSaveDate(): string {
    const state = gameStore.getState();
    if (!state.lastSaveTimestamp) return 'No save data';
    const d = new Date(state.lastSaveTimestamp);
    const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return `${date} ${time}`;
  }

  private render() {
    const saveInfo = this.getLastSaveDate();

    // No timestamp means no save worth wiping or exporting.
    const isEmpty = !gameStore.getState().lastSaveTimestamp;
    const newGameBtn = menuEntryHtml({ label: 'Clear Data', data: { action: 'new' }, disabled: isEmpty });
    const exportBtn = menuEntryHtml({ label: 'Export', data: { action: 'export' }, disabled: isEmpty });

    const feedbackLine = this.feedback
      ? `<span class="load-feedback ${this.feedback.ok ? 'load-feedback--ok' : 'load-feedback--err'}">${
          this.feedback.ok ? '✔' : '✘'
        } ${this.feedback.text}</span>`
      : '';

    this.overlay.innerHTML = `
      <div class="load-content">
        <h2 class="ui-heading">Save Data</h2>
        ${feedbackLine}
        <span class="load-save-info">Last save: ${saveInfo}</span>
        <div class="ui-menu">
          ${newGameBtn}
          ${exportBtn}
          ${menuEntryHtml({ label: 'Import', data: { action: 'import' } })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.DANGER })}
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'new':
            this.openConfirm('Wipe the current save?', () => {
              gameStore.getState().clearSave();
              screenManager.switchTo(ScreenId.TITLE);
            });
            break;
          case 'export':
            exportSave();
            this.feedback = { ok: true, text: 'Save exported.' };
            this.render();
            this.attachNav();
            break;
          case 'import':
            void this.startImport();
            break;
          case 'back':
            screenManager.switchTo(ScreenId.TITLE);
            break;
        }
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #load-game-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .load-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .load-save-info {
        font-size: 12px;
        color: var(--ui-text-muted);
        letter-spacing: 1px;
        text-transform: uppercase;
      }
      .load-feedback {
        font-size: 11px;
        letter-spacing: 1px;
        max-width: 320px;
        text-align: center;
        word-break: break-all;
      }
      .load-feedback--ok { color: var(--ui-confirm-text); }
      .load-feedback--err { color: var(--ui-danger-text); }
      #load-confirm-modal {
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
      .load-confirm-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 12px 14px;
      }
      .load-confirm-text {
        font-size: 14px;
        color: ${UI_THEME.textAccentLight};
        letter-spacing: 1px;
        text-transform: uppercase;
      }
      .load-confirm-actions {
        display: flex;
        gap: 8px;
      }
    `;
    document.head.appendChild(style);
  }
}
