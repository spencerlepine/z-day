import { claimSaveSlot, formatSaveLabel, listSaveSlots, switchSaveSlot } from '../../state/saveSlots';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { ButtonVariant, menuEntryHtml, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';

/**
 * ChooseSlotScreenUI — where "Play" lands: a filled slot continues that save, an empty slot
 * starts a new mission in it. Read-only; exporting, deleting and importing live in
 * SaveDataScreenUI. Like it, this is a menu, so it may call `switchSaveSlot` (see saveSlots.ts).
 */
export class ChooseSlotScreenUI implements Screen {
  readonly id = ScreenId.CHOOSE_SLOT;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  /** Bumped per `show`/`hide`, so a stale async `show` can't attach over a newer one. */
  private showToken = 0;

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'choose-slot-screen';
    // No .ui-screen fade-in, for the same reason as SaveDataScreenUI: a base screen has nothing behind it.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  async show() {
    const token = ++this.showToken;
    this.overlay.style.display = 'flex';
    await this.render();
    if (token !== this.showToken || this.overlay.style.display === 'none') return;
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE), startIndex: 0 });
  }

  hide() {
    this.showToken++;
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private async render() {
    const slots = await listSaveSlots();

    const slotButtons = slots.map(({ id, createdAt }, i) =>
      menuEntryHtml({
        label: id !== null && createdAt !== null ? formatSaveLabel(id, createdAt) : 'New Mission',
        data: { action: 'slot', position: String(i) },
      }),
    ).join('');

    this.overlay.innerHTML = windowHtml({
      title: 'Choose Slot',
      extraClass: 'choose-slot-content',
      body: `
        <div class="ui-menu">
          ${slotButtons}
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>`,
    });

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const el = e.currentTarget as HTMLElement;
        if (el.dataset.action === 'back') {
          screenManager.switchTo(ScreenId.TITLE);
          return;
        }
        void claimSaveSlot(Number(el.dataset.position))
          .then(switchSaveSlot)
          .then(() => screenManager.switchTo(ScreenId.GAME));
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #choose-slot-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .choose-slot-content {
        width: min(92vw, ${uiPx(400)});
        max-height: calc(100vh - ${uiPx(16)});
      }
      .choose-slot-content .ui-menu {
        max-width: none;
        margin-top: var(--ui-space-sm);
      }
    `;
    document.head.appendChild(style);
  }
}
