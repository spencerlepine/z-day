import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

/**
 * LANOptionsScreenUI — the LAN entry point (a hidden-feature scaffold). Host continues into the
 * existing ChooseSlotScreenUI flow; Join is a no-op until LAN discovery exists, at which point it
 * will find an available game and connect automatically, with no further screens.
 */
export class LANOptionsScreenUI implements Screen {
  readonly id = ScreenId.LAN_OPTIONS;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'lan-options-screen';
    // No .ui-screen fade-in, for the same reason as the other base screens: a base screen has nothing behind it.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  show() {
    this.overlay.style.display = 'flex';
    this.render();
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    this.overlay.innerHTML = windowHtml({
      title: 'LAN',
      extraClass: 'lan-options-content',
      body: `
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Host', data: { action: 'host' } })}
          ${menuEntryHtml({ label: 'Join', data: { action: 'join' } })}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
    });

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        switch ((e.currentTarget as HTMLElement).dataset.action) {
          case 'host':
            screenManager.switchTo(ScreenId.CHOOSE_SLOT);
            break;
          case 'join':
            // Not built yet.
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
      #lan-options-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .lan-options-content {
        width: min(92vw, ${uiPx(400)});
        max-height: calc(100vh - ${uiPx(16)});
      }
      .lan-options-content .ui-menu {
        max-width: none;
        margin-top: var(--ui-space-sm);
      }
    `;
    document.head.appendChild(style);
  }
}
