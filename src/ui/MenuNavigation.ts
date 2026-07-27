import type { Action } from '../components/Input';

const MENU_KEY_MAP: Record<string, Action> = {
  KeyQ: 'slot_left',
  KeyE: 'slot_right',
  KeyD: 'attack',
  KeyX: 'back',
  Escape: 'back',
};

export class MenuNavigation {
  private buttons: HTMLElement[] = [];
  private cursor = 0;
  private active = false;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private onSelect: ((btn: HTMLElement) => void) | null = null;
  private onBack: (() => void) | null = null;

  attach(container: HTMLElement, opts?: { onSelect?: (btn: HTMLElement) => void; onBack?: () => void }) {
    this.detach();
    this.onSelect = opts?.onSelect ?? null;
    this.onBack = opts?.onBack ?? null;
    this.buttons = Array.from(container.querySelectorAll('.ui-btn'));
    this.cursor = 0;
    this.active = true;
    this.updateHighlight();

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
      const action = MENU_KEY_MAP[e.code];
      if (!action) return;

      e.preventDefault();
      if (action === 'slot_left') {
        this.cursor = (this.cursor - 1 + this.buttons.length) % this.buttons.length;
        this.updateHighlight();
      } else if (action === 'slot_right') {
        this.cursor = (this.cursor + 1) % this.buttons.length;
        this.updateHighlight();
      } else if (action === 'attack') {
        const btn = this.buttons[this.cursor];
        if (btn) {
          btn.click();
          this.onSelect?.(btn);
        }
      } else if (action === 'back') {
        this.onBack?.();
      }
    };

    window.addEventListener('keydown', this.keyHandler);
  }

  detach() {
    this.active = false;
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    for (const btn of this.buttons) {
      btn.classList.remove('ui-btn--active');
    }
    this.buttons = [];
  }

  private updateHighlight() {
    for (let i = 0; i < this.buttons.length; i++) {
      this.buttons[i].classList.toggle('ui-btn--active', i === this.cursor);
    }
  }
}
