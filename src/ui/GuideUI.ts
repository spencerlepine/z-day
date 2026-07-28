import { Action, getKeyForAction } from '../components/Input';
import { screenManager, ScreenId } from './ScreenManager';
import { MenuNavigation } from './MenuNavigation';
import { injectSharedUIStyles } from './ui-styles';
import type { Screen } from './ScreenManager';

/**
 * GuideUI — controls reference and survival tips.
 *
 * Key labels are resolved through getKeyForAction rather than hardcoded, so the guide
 * stays accurate if a binding changes in Input.ts.
 */

export class GuideUI implements Screen {
  readonly id = ScreenId.GUIDE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'guide-screen';
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.render();
  }

  show() {
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay, { onBack: () => screenManager.switchTo(ScreenId.TITLE) });
  }

  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    const attackKey = getKeyForAction(Action.ATTACK);
    const useKey = getKeyForAction(Action.CONSUME);
    const invKey = getKeyForAction(Action.INVENTORY_OPEN);
    const backKey = getKeyForAction(Action.BACK);
    const pauseKey = getKeyForAction(Action.PAUSE);
    const slotLeftKey = getKeyForAction(Action.SLOT_LEFT);
    const slotRightKey = getKeyForAction(Action.SLOT_RIGHT);

    this.overlay.innerHTML = `
      <div class="guide-content">
        <h2 class="ui-heading">Guide</h2>
        <div class="guide-body">
          <div class="guide-section">
            <h3>Controls</h3>
            <p>Arrow Keys — Move / Navigate menus</p>
            <p>${attackKey} — Attack / Select</p>
            <p>${useKey} — Use / Interact / Pickup</p>
            <p>${invKey} — Inventory</p>
            <p>${backKey} — Back / Close</p>
            <p>${slotLeftKey} / ${slotRightKey} — Cycle slots / Navigate menus</p>
            <p>${pauseKey} — Pause</p>
          </div>
          <div class="guide-section">
            <h3>Survival Tips</h3>
            <p>Scavenge containers for supplies.</p>
            <p>Equip weapons from inventory to fight.</p>
            <p>Use consumables to heal.</p>
            <p>Watch your ammo count.</p>
          </div>
        </div>
        <div class="controls-legend">
          <div class="ctrl-group">
            <div class="ctrl-group-row"><div class="ctrl-btn">&#9650;</div></div>
            <div class="ctrl-group-row"><div class="ctrl-btn">&#9664;</div><div class="ctrl-btn-spacer"></div><div class="ctrl-btn">&#9654;</div></div>
            <div class="ctrl-group-row"><div class="ctrl-btn">&#9660;</div></div>
          </div>
          <div class="controls-divider"></div>
          <div class="ctrl-diamond">
            <div class="ctrl-diamond-top"><div class="ctrl-btn">${useKey}</div><span class="ctrl-diamond-label">Use</span></div>
            <div class="ctrl-diamond-mid">
              <div class="ctrl-diamond-left"><div class="ctrl-btn">${invKey}</div><span class="ctrl-diamond-label">Inv</span></div>
              <div class="ctrl-diamond-right"><div class="ctrl-btn">${attackKey}</div><span class="ctrl-diamond-label">Atk</span></div>
            </div>
            <div class="ctrl-diamond-bot"><div class="ctrl-btn">${backKey}</div><span class="ctrl-diamond-label">Back</span></div>
          </div>
        </div>
        <button class="ui-btn" data-action="back">Back</button>
      </div>
    `;

    this.overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      screenManager.switchTo(ScreenId.TITLE);
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #guide-screen {
        position: fixed;
        inset: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: #ddd;
      }
      .guide-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
        max-width: 400px;
        max-height: 80vh;
      }
      .guide-body {
        overflow-y: auto;
        max-height: 40vh;
        padding: 12px 16px;
        background: rgba(0, 0, 0, 0.5);
        border: 2px solid #464030;
      }
      .guide-section {
        margin-bottom: 16px;
      }
      .guide-section h3 {
        font-size: 14px;
        color: #c9982f;
        margin: 0 0 8px;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      .guide-section p {
        font-size: 12px;
        color: #bbb;
        margin: 4px 0;
        line-height: 1.4;
      }
      .controls-legend {
        display: flex;
        align-items: center;
        gap: 16px;
        border: 1px solid #555;
        background: rgba(10, 10, 10, 0.95);
        padding: 10px 16px;
        border-radius: 4px;
      }
      .controls-divider {
        width: 1px;
        height: 56px;
        background: #444;
      }
      .ctrl-group {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .ctrl-group-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .ctrl-btn-spacer {
        width: 22px;
        height: 22px;
      }
      .ctrl-btn {
        width: 22px;
        height: 22px;
        border: 1px solid #888;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        color: #fff;
        background: #222;
      }
      .ctrl-diamond {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
      }
      .ctrl-diamond-top,
      .ctrl-diamond-bot {
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .ctrl-diamond-mid {
        display: flex;
        align-items: center;
        gap: 24px;
      }
      .ctrl-diamond-left,
      .ctrl-diamond-right {
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .ctrl-diamond-label {
        font-size: 8px;
        color: #888;
        margin-top: 1px;
      }
    `;
    document.head.appendChild(style);
  }
}
