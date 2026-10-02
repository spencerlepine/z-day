import { onInputSourceChange } from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/**
 * PauseScreenUI — overlay shown while the game is paused.
 *
 * Owns no game state: it reports the chosen action via setOnAction and lets the game
 * loop decide what resuming or quitting actually does. The map is not here — it is a tab
 * of the inventory (`ui/MapOverlay`, hosted by `ui/InventoryOverlay`).
 */

/** Action chosen from the pause menu; handled by the game loop in index.ts. */
export enum PauseAction {
  RESUME = 'resume',
  GUIDE = 'guide',
  SETTINGS = 'settings',
  QUIT = 'quit',
}

export class PauseScreenUI implements Screen {
  readonly id = ScreenId.PAUSE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onAction: ((action: PauseAction) => void) | null = null;
  private unsubSource: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'pause-overlay';
    // Shared screen fade-in — see .ui-screen in ui-styles.ts.
    this.overlay.classList.add('ui-screen');
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  setOnAction(cb: (action: PauseAction) => void) {
    this.onAction = cb;
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    // index.ts shows the pause menu directly rather than through the manager, so no screen
    // transition runs to publish the hint for us.
    screenManager.setKeyHintsFor(ScreenId.PAUSE);
    this.attachNav();
    // Hints are baked in by render(), so switching keyboard↔controller while the menu is
    // open needs an explicit rebuild; the cursor is carried across it.
    this.unsubSource = onInputSourceChange(() => {
      const cursor = this.nav.getCursor();
      this.render();
      this.attachNav(cursor);
    });
  }

  private attachNav(startIndex = 0) {
    this.nav.attach(this.overlay, { onBack: () => this.onAction?.(PauseAction.RESUME), startIndex });
  }

  hide() {
    this.nav.detach();
    this.unsubSource?.();
    this.unsubSource = null;
    screenManager.setKeyHintsFor(null);
    this.overlay.style.display = 'none';
  }

  private render() {
    this.overlay.innerHTML = `
      <div class="pause-content">
        <div class="pause-box ui-panel--solid">
          <h2 class="section-title">Paused</h2>
          ${menuEntryHtml({ label: 'Resume', data: { action: PauseAction.RESUME }, variant: ButtonVariant.CONFIRM })}
          ${menuEntryHtml({ label: 'How to Play', data: { action: PauseAction.GUIDE } })}
          ${menuEntryHtml({ label: 'Settings', data: { action: PauseAction.SETTINGS } })}
          ${menuEntryHtml({ label: 'Quit', data: { action: PauseAction.QUIT }, variant: ButtonVariant.DANGER })}
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action as PauseAction;
        this.onAction?.(action);
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #pause-overlay {
        position: fixed;
        inset: 0;
        background: rgba(7, 8, 4, 0.9);
        z-index: ${UILayer.PAUSE};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .pause-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-xl);
      }
      .pause-box {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: var(--ui-space-sm);
        padding: var(--ui-space-md) var(--ui-space-lg);
        /* The shared menu-stack width plus this panel's padding, so the buttons read the
           same width as on the title. */
        width: min(90vw, calc(var(--ui-size-menu-width) + 2 * var(--ui-space-lg)));
        box-sizing: border-box;
      }
      /* Centered over the stack it heads, and tighter than the default section title —
         this is a small overlay panel, not a full console section. */
      .pause-box .section-title {
        padding: ${uiPx(2)} 0 var(--ui-space-sm);
        text-align: center;
      }
    `;
    document.head.appendChild(style);
  }
}
