import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml } from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { GAME_VERSION } from '../../constants';

/**
 * CreditsScreenUI — static attribution text. Same panel/background treatment as SaveDataScreenUI.
 *
 * Reached from the title screen, so Back returns there.
 * 
 * Licenses:
  ----
  CC0 (Public Domain): You can use, change, and sell these assets without any credit or money paid.
  CC-BY (Attribution): You can use and sell these assets, but you must write the creator's name in your game credits.
 */

export class CreditsScreenUI implements Screen {
  readonly id = ScreenId.CREDITS;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'credits-screen';
    // Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
    // nothing behind it — fading in reveals the empty page for the fade's duration. See
    // .ui-screen in ui-styles.ts.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);

    this.overlay.innerHTML = `
      <div class="credits-content">
        <h2 class="ui-heading">Credits</h2>
        <p class="credits-version">${GAME_VERSION}</p>
        <p>(c) Spencer Lepine 2026</p>
        <p>"Venciendo nuestros miedos" (Black Metal/Melodic Metal) by David J. Barrios, Free Music Archive, CC BY</p>
        <p>Rodent sprites by Tuomo Untinen (Reemax) & Jordan Irwin (AntumDeluge), CC BY 3.0</p>
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.DANGER })}
        </div>
      </div>
    `;

    this.overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => this.goBack());
  }

  private goBack() {
    screenManager.switchTo(ScreenId.TITLE);
  }

  show() {
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay, { onBack: () => this.goBack() });
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #credits-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .credits-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        width: 100%;
        max-width: 400px;
        padding: 0 16px;
        box-sizing: border-box;
      }
      .credits-content p {
        margin: 0;
        font-size: 12px;
        letter-spacing: 1px;
        color: var(--ui-text-secondary);
        text-align: center;
        overflow-wrap: break-word;
      }
      .credits-version {
        margin-top: -8px !important;
        font-size: 10px !important;
        color: var(--ui-text-muted) !important;
      }
    `;
    document.head.appendChild(style);
  }
}
