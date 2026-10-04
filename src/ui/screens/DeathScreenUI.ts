import { ScreenId, screenManager } from '../ScreenManager';
import { MenuNavigation } from '../components/MenuNavigation';
import { ButtonVariant, menuEntryHtml } from '../styles/SharedStyles';
import { artPx, injectBunkerStyles, UI_BUNKER_CLASS } from '../styles/BunkerStyles';
import type { Screen } from '../ScreenManager';
import { UILayer } from '../Layers';

/**
 * DeathScreenUI — shown when the player's health reaches zero.
 *
 * Offers only a return to the main menu; the caller is responsible for clearing the
 * save, since death is permanent.
 */

export class DeathScreenUI implements Screen {
  readonly id = ScreenId.DEATH;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onMainMenu: (() => void) | null = null;

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'death-screen';
    // Shared screen fade-in — see .ui-screen in ui-styles.ts.
    this.overlay.classList.add('ui-screen', UI_BUNKER_CLASS);
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.render();
  }

  setOnMainMenu(cb: () => void) {
    this.onMainMenu = cb;
  }

  show() {
    this.overlay.style.display = 'flex';
    // Shown directly by index.ts on death, not through a screen transition — so the hint
    // has to be published here. Same reason as PauseScreenUI.
    screenManager.setKeyHintsFor(ScreenId.DEATH);
    this.nav.attach(this.overlay);
  }

  hide() {
    this.nav.detach();
    screenManager.setKeyHintsFor(null);
    this.overlay.style.display = 'none';
  }

  private render() {
    this.overlay.innerHTML = `
      <div class="death-content">
        <h1 class="death-heading">You Died</h1>
        ${menuEntryHtml({ label: 'Main Menu', data: { action: 'menu' }, variant: ButtonVariant.DANGER })}
      </div>
    `;

    this.overlay.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
      this.onMainMenu?.();
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #death-screen {
        position: fixed;
        inset: 0;
        background: var(--ui-dim-death);
        z-index: ${UILayer.MODAL};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .death-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-xl);
      }
      .death-heading {
        font-size: var(--ui-font-display);
        letter-spacing: 0.125em;
        margin: 0;
        color: var(--ui-damage);
        text-transform: uppercase;
        /* A one-art-pixel hard outline plus a drop line — pixel type, not a stroked web font. */
        text-shadow:
          ${artPx(1)} 0 0 var(--ui-bg-black), ${artPx(-1)} 0 0 var(--ui-bg-black),
          0 ${artPx(1)} 0 var(--ui-bg-black), 0 ${artPx(-1)} 0 var(--ui-bg-black),
          ${artPx(1)} ${artPx(2)} 0 var(--ui-death-title-shadow);
      }
    `;
    document.head.appendChild(style);
  }
}
