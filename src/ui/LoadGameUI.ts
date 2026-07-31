import { gameStore } from '../state/gameStore';
import { exportSave, importSave, pickSaveFile } from '../state/saveTransfer';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles, UI_THEME } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * LoadGameUI — save management: start over, or export/import a save file.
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

export class LoadGameUI implements Screen {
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
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);

    this.confirmModal = document.createElement('div');
    this.confirmModal.id = 'load-confirm-modal';
    this.confirmModal.style.display = 'none';
    this.confirmModal.innerHTML = `
      <div class="load-confirm-box ui-panel--solid">
        <span class="load-confirm-text">Wipe the current save?</span>
        <div class="load-confirm-actions">
          <button class="ui-btn" data-confirm="yes">Confirm</button>
          <button class="ui-btn ui-btn--secondary" data-confirm="no">Cancel</button>
        </div>
      </div>
    `;
    // Sibling of the panel, not a child: `render()` replaces the panel's innerHTML,
    // and `nav` would otherwise pick up the modal's buttons as menu entries.
    (document.getElementById('game-container') || document.body).appendChild(this.confirmModal);
    this.confirmModal.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const confirmed = (e.currentTarget as HTMLElement).dataset.confirm === 'yes';
        const action = this.onConfirm;
        this.closeConfirm();
        if (confirmed) action?.();
        this.render();
        this.attachNav();
      });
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
    const newGameBtn = isEmpty
      ? `<button class="ui-btn ui-btn--secondary" data-action="new" disabled>New Game</button>`
      : `<button class="ui-btn" data-action="new">New Game</button>`;
    const exportBtn = isEmpty
      ? `<button class="ui-btn ui-btn--secondary" data-action="export" disabled>Export</button>`
      : `<button class="ui-btn" data-action="export">Export</button>`;

    const feedbackLine = this.feedback
      ? `<span class="load-feedback ${this.feedback.ok ? 'load-feedback--ok' : 'load-feedback--err'}">${
          this.feedback.ok ? '✔' : '✘'
        } ${this.feedback.text}</span>`
      : '';

    this.overlay.innerHTML = `
      <div class="load-content">
        <h2 class="ui-heading">Load Game</h2>
        ${feedbackLine}
        <span class="load-save-info">Last save: ${saveInfo}</span>
        <div class="ui-menu">
          ${newGameBtn}
          ${exportBtn}
          <button class="ui-btn" data-action="import">Import</button>
          <button class="ui-btn ui-btn--secondary" data-action="back">Back</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'new':
            this.openConfirm('Wipe the current save?', () => gameStore.getState().clearSave());
            break;
          case 'export':
            exportSave();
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
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .load-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .load-save-info {
        font-size: 11px;
        color: #888;
        letter-spacing: 1px;
      }
      .load-feedback {
        font-size: 11px;
        letter-spacing: 1px;
        max-width: 320px;
        text-align: center;
        word-break: break-all;
      }
      .load-feedback--ok { color: #6ec46e; }
      .load-feedback--err { color: #d05656; }
      #load-confirm-modal {
        position: fixed;
        inset: 0;
        z-index: 600;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.7);
        font-family: var(--font-game);
      }
      .load-confirm-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
        padding: 28px 32px;
      }
      .load-confirm-text {
        font-size: 14px;
        color: ${UI_THEME.textPrimary};
        letter-spacing: 1px;
        text-transform: uppercase;
      }
      .load-confirm-actions {
        display: flex;
        gap: 12px;
      }
    `;
    document.head.appendChild(style);
  }
}
