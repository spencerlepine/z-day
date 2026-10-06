import { getActiveSaveSlotId } from '../../state/saveSlotStorage';
import { claimSaveSlot, deleteSaveSlot, formatSaveDate, listSaveSlots, type SaveSlotInfo, switchSaveSlot } from '../../state/saveSlots';
import { exportSave, importSave, pickSaveFile } from '../../state/saveTransfer';
import { ConfirmModal } from '../components/ConfirmModal';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

/**
 * SaveDataScreenUI — save slot management: export or delete a filled slot, or import a save file
 * into the next empty slot. The slot labels are read-only; picking a slot to play is
 * ChooseSlotScreenUI's job.
 *
 * Slots are just filled/empty; the player never names them. This and ChooseSlotScreenUI are the
 * menus that call `switchSaveSlot` / `deleteSaveSlot` (see saveSlots.ts).
 *
 * Both destructive actions (deleting a slot, importing a file) route through the one shared
 * `ConfirmModal` — it takes the prompt text and what to run on Confirm, so a new destructive
 * action doesn't need a second modal.
 *
 * The transient result line above the save timestamp is intentionally in-memory only:
 * it reports the outcome of the last import this page-load and vanishes on refresh.
 */

/** Single-color pixel icons; they take the button's text color via `currentColor`. */
const EXPORT_ICON = `<svg class="save-slot-icon" viewBox="0 0 12 12" shape-rendering="crispEdges" fill="currentColor"><path d="M5 0h2v1h1v1h1v1H8V2H7v5H5V2H4v1H3V2h1V1h1zM1 7h2v3h6V7h2v5H1z"/></svg>`;
const DELETE_ICON = `<svg class="save-slot-icon" viewBox="0 0 12 12" shape-rendering="crispEdges" fill="currentColor"><path d="M4 0h4v1h3v2H1V1h3zM2 4h8v8H2zm2 1v6h1V5zm3 0v6h1V5z" fill-rule="evenodd"/></svg>`;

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
  private confirmModal = new ConfirmModal();
  private feedback: FeedbackMessage | null = null;
  /** Every menu position, read from storage on every `render`. */
  private slots: SaveSlotInfo[] = [];

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'load-game-screen';
    // Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
    // nothing behind it — fading in reveals the empty page for the fade's duration. See
    // .ui-screen in ui-styles.ts.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  async show() {
    this.overlay.style.display = 'flex';
    await this.render();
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
      void this.refresh();
    });
  }

  /** Re-renders and takes the keys back, keeping the cursor where it was. */
  private async refresh(cursor = this.nav.getCursor()) {
    await this.render();
    if (this.overlay.style.display === 'none') return;
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE), startIndex: cursor });
  }

  /** The first position with no save, or -1 when all are full. */
  private nextEmptyPosition(): number {
    return this.slots.findIndex((slot) => slot.createdAt === null);
  }

  /**
   * Import flow: picker → confirmation → parse. The file is only read after the player
   * confirms, so backing out of the dialog cannot touch an existing save.
   */
  private async startImport() {
    const target = this.nextEmptyPosition();
    if (target < 0) return;
    const file = await pickSaveFile();
    if (!file) return;
    this.openConfirm(`Import "${file.name}" into Save ${target + 1}?`, () => {
      void this.runImport(file, target);
    });
  }

  private async runImport(file: File, position: number) {
    const previous = getActiveSaveSlotId();
    await switchSaveSlot(await claimSaveSlot(position));
    const result = await importSave(file);
    // A rejected file must not leave the empty slot active.
    if (!result.ok) await switchSaveSlot(previous);
    this.feedback = { ok: result.ok, text: result.message };
    await this.refresh();
  }

  private async runExport(slotId: string) {
    await switchSaveSlot(slotId);
    const ok = exportSave();
    this.feedback = { ok, text: ok ? 'Save exported.' : 'Nothing to export.' };
    await this.refresh();
  }

  private async runDelete(slotId: string, position: number) {
    await deleteSaveSlot(slotId);
    this.feedback = { ok: true, text: `Save ${position + 1} deleted.` };
    await this.refresh();
  }

  private async render() {
    this.slots = await listSaveSlots();

    const slotRows = this.slots.map(({ id, createdAt }, i) => {
      const isFilled = id !== null && createdAt !== null;
      const slotBtn = menuEntryHtml({
        label: isFilled ? `Save ${i + 1} (${formatSaveDate(createdAt)})` : 'Empty',
        data: { action: 'slot', ...(isFilled && { filled: 'true' }) },
        variant: isFilled ? ButtonVariant.CONFIRM : ButtonVariant.PRIMARY,
        disabled: true,
      });
      const exportBtn = menuEntryHtml({ label: EXPORT_ICON, data: { action: 'export', position: String(i) }, small: true, disabled: !isFilled });
      const deleteBtn = menuEntryHtml({ label: DELETE_ICON, data: { action: 'delete', position: String(i) }, small: true, variant: ButtonVariant.DANGER, disabled: !isFilled });
      return `<div class="save-slot-row"><div class="save-slot-row__main">${slotBtn}</div>${exportBtn}${deleteBtn}</div>`;
    }).join('');

    const feedbackLine = this.feedback
      ? `<span class="load-feedback ${this.feedback.ok ? 'load-feedback--ok' : 'load-feedback--err'}">${
          this.feedback.ok ? '✔' : '✘'
        } ${this.feedback.text}</span>`
      : '';

    this.overlay.innerHTML = windowHtml({
      title: 'Save Data',
      extraClass: 'load-content',
      body: `
        ${feedbackLine}
        <div class="ui-menu">
          ${slotRows}
          ${menuEntryHtml({ label: 'Import', data: { action: 'import' }, disabled: this.nextEmptyPosition() < 0 })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
    });

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const el = e.currentTarget as HTMLElement;
        const position = Number(el.dataset.position);
        const slotId = this.slots[position]?.id ?? '';
        switch (el.dataset.action) {
          case 'export':
            void this.runExport(slotId);
            break;
          case 'delete':
            this.openConfirm(`Delete Save ${position + 1}?`, () => {
              void this.runDelete(slotId, position);
            });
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
      .save-slot-row {
        display: flex;
        gap: var(--ui-space-sm);
      }
      .save-slot-row__main {
        flex: 1;
        display: flex;
      }
      .save-slot-row__main > .ui-menu-row {
        flex: 1;
      }
      .save-slot-row > .ui-menu-row {
        width: ${uiPx(40)};
      }
      /* A filled slot stays inert (disabled) but keeps its confirm-green plate instead of going dead. */
      .save-slot-row [data-filled='true'] {
        --bv-frame-top: var(--ui-confirm-frame-light);
        --bv-frame: var(--ui-confirm-frame);
        --bv-frame-shade: var(--ui-confirm-frame-shade);
        --bv-face: var(--ui-confirm-bg);
        --bv-face-shade: var(--ui-confirm-face-shade);
        color: var(--ui-confirm-text-rest);
        cursor: default;
      }
      .save-slot-icon {
        width: ${uiPx(16)};
        height: ${uiPx(16)};
        display: block;
      }
      .save-slot-row [data-action='export']:not(:disabled) {
        color: var(--ui-text-accent);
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
