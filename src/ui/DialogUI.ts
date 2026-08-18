import { Action, getKeyForAction, onInputSourceChange } from '../components/Input';
import { ScreenId } from './ScreenManager';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';
import { resolveAssetPath } from '../utils/assetPath';
import { UILayer } from './ui-layers';

/**
 * DialogUI — paginated text overlay for signs and NPC narration.
 *
 * Does NOT listen for keyboard input. The game loop in index.ts drives
 * pagination via nextPage() / hide(), same as InventoryMenu.update().
 */
export class DialogUI implements Screen {
  readonly id = ScreenId.DIALOG;
  private overlay: HTMLDivElement;
  private portrait: HTMLImageElement;
  private textEl: HTMLDivElement;
  private nextHintEl: HTMLSpanElement;
  private pages: string[] = [];
  private pageIndex = 0;
  private onClose: (() => void) | null = null;
  private backHintEl: HTMLSpanElement;
  private unsubSource: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'dialog-overlay';
    // Shared screen fade-in — see .ui-screen in ui-styles.ts.
    this.overlay.classList.add('ui-screen');
    this.overlay.style.display = 'none';
    this.injectStyles();

    this.overlay.innerHTML = `
      <img class="dialog-portrait" alt="" />
      <div class="dialog-text"></div>
      <div class="dialog-footer">
        <span class="dialog-hint-next"></span>
        <span class="dialog-hint-back"></span>
      </div>
    `;

    this.portrait = this.overlay.querySelector('.dialog-portrait') as HTMLImageElement;
    this.textEl = this.overlay.querySelector('.dialog-text') as HTMLDivElement;
    this.nextHintEl = this.overlay.querySelector('.dialog-hint-next') as HTMLSpanElement;
    this.backHintEl = this.overlay.querySelector('.dialog-hint-back') as HTMLSpanElement;

    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnClose(cb: () => void) {
    this.onClose = cb;
  }

  /** Overlay is displayed by show(pages, image); Screen.show() re-displays current content. */
  show(pages?: string[], image?: string) {
    if (pages) {
      this.pages = pages;
      this.pageIndex = 0;

      if (image) {
        this.portrait.src = resolveAssetPath(image);
        this.portrait.style.display = 'block';
      } else {
        this.portrait.removeAttribute('src');
        this.portrait.style.display = 'none';
      }
    }

    this.render();
    this.overlay.style.display = 'flex';
    // Dialogs only re-render on a page turn, so a mid-dialog switch to the controller
    // needs an explicit nudge for the hint letters to follow.
    this.unsubSource ??= onInputSourceChange(() => this.render());
  }

  hide() {
    this.unsubSource?.();
    this.unsubSource = null;
    this.overlay.style.display = 'none';
    this.pages = [];
    this.pageIndex = 0;
    this.onClose?.();
  }

  nextPage() {
    if (this.isOnLastPage()) return;
    this.pageIndex++;
    this.render();
  }

  isOnLastPage(): boolean {
    return this.pageIndex >= this.pages.length - 1;
  }

  /**
   * Both hints are written here rather than baked into the constructor's markup, so they
   * pick up the current input source's letters every time the dialog is shown or paged.
   */
  private render() {
    this.textEl.textContent = this.pages[this.pageIndex] ?? '';
    this.nextHintEl.textContent = this.isOnLastPage() ? '' : `(${getKeyForAction(Action.ATTACK)}) Next`;
    this.backHintEl.textContent = `(${getKeyForAction(Action.BACK)}) Back`;
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #dialog-overlay {
        position: fixed;
        bottom: 10%;
        left: 50%;
        transform: translateX(-50%);
        z-index: ${UILayer.MODAL};
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        width: 90%;
        max-width: 480px;
        box-sizing: border-box;
        padding: 20px;
        background: var(--ui-panel);
        border: 2px solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 1px var(--ui-border),
          inset 0 1px 0 var(--ui-border-light);
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .dialog-portrait {
        width: 200px;
        height: 200px;
        object-fit: contain;
        image-rendering: pixelated;
      }
      .dialog-text {
        align-self: stretch;
        font-size: 14px;
        line-height: 1.5;
        color: var(--ui-text-primary);
      }
      .dialog-footer {
        align-self: stretch;
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: 11px;
        color: var(--ui-text-muted);
      }
    `;
    document.head.appendChild(style);
  }
}
