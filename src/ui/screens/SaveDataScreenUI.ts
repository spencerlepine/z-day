import { gameStore } from '../../state/gameStore';
import { exportSave, importSave, pickSaveFile } from '../../state/saveTransfer';
import { ConfirmModal } from '../components/ConfirmModal';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, UI_BUNKER_CLASS, windowHtml } from '../styles/BunkerStyles';

/**
 * SaveDataScreenUI — save management: start over, or export/import a save file.
 *
 * Both destructive actions (wiping the save, importing over it) route through the one shared
 * `ConfirmModal` — it takes the prompt text and what to run on Confirm, so a new destructive
 * action doesn't need a second modal.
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
  /** Owns its own second cursor while it is up — see ConfirmModal. */
  private confirmModal = new ConfirmModal(UI_BUNKER_CLASS);
  private feedback: FeedbackMessage | null = null;

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'load-game-screen';
    // Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
    // nothing behind it — fading in reveals the empty page for the fade's duration. See
    // .ui-screen in ui-styles.ts.
    this.overlay.className = `ui-panel ${UI_BUNKER_CLASS}`;
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.attachNav();
  }

  hide() {
    this.confirmModal.close();
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private attachNav() {
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
  }

  /**
   * Raises the shared confirmation, standing this screen's own cursor down for as long as it is
   * up so only one is ever live. The `onClose` hook takes the keys back afterwards — and bails
   * if the confirmed action navigated away (e.g. `switchTo` TITLE), since re-rendering a hidden
   * screen would leave a stale keyboard listener running.
   */
  private openConfirm(prompt: string, onConfirm: () => void) {
    this.nav.detach();
    this.confirmModal.open(prompt, onConfirm, () => {
      if (this.overlay.style.display === 'none') return;
      this.render();
      this.attachNav();
    });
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
    const newGameBtn = menuEntryHtml({ label: 'Clear Data', data: { action: 'new' }, variant: ButtonVariant.DANGER, disabled: isEmpty });
    const exportBtn = menuEntryHtml({ label: 'Export', data: { action: 'export' }, disabled: isEmpty });

    const feedbackLine = this.feedback
      ? `<span class="load-feedback ${this.feedback.ok ? 'load-feedback--ok' : 'load-feedback--err'}">${
          this.feedback.ok ? '✔' : '✘'
        } ${this.feedback.text}</span>`
      : '';

    this.overlay.innerHTML = windowHtml({
      title: 'Save Data',
      extraClass: 'load-content',
      body: `
        <span class="load-save-info">Last save: ${saveInfo}</span>
        ${feedbackLine}
        <div class="ui-menu">
          ${newGameBtn}
          ${exportBtn}
          ${menuEntryHtml({ label: 'Import', data: { action: 'import' } })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
    });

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
        width: min(92vw, ${uiPx(400)});
        /* Fits the 500u-tall phone budget; scrolls internally rather than overflowing. */
        max-height: calc(100vh - ${uiPx(16)});
      }
      .load-content .ui-window__body {
        overflow-y: auto;
      }
      .load-content .ui-menu {
        max-width: none;
        margin-top: var(--ui-space-sm);
      }
      .load-save-info {
        font-size: var(--ui-font-body);
        color: var(--ui-text-muted);
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .load-feedback {
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        word-break: break-all;
      }
      .load-feedback--ok { color: var(--ui-confirm-text); }
      .load-feedback--err { color: var(--ui-danger-text); }
    `;
    document.head.appendChild(style);
  }
}
