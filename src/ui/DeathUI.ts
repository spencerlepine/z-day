import { ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * DeathUI — shown when the player's health reaches zero.
 *
 * Offers only a return to the main menu; the caller is responsible for clearing the
 * save, since death is permanent.
 */

export class DeathUI implements Screen {
  readonly id = ScreenId.DEATH;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private onMainMenu: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'death-screen';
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
    this.nav.attach(this.overlay);
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    this.overlay.innerHTML = `
      <div class="death-content">
        <h1 class="death-heading">You Died</h1>
        <button class="ui-btn" data-action="menu">Main Menu</button>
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
        background: rgba(20, 0, 0, 0.85);
        z-index: 400;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .death-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 32px;
      }
      .death-heading {
        font-size: 48px;
        letter-spacing: 6px;
        margin: 0;
        color: #cc2222;
        text-transform: uppercase;
        -webkit-text-stroke: 2px #000;
        paint-order: stroke fill;
      }
    `;
    document.head.appendChild(style);
  }
}
