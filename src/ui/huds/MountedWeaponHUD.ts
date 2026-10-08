/**
 * MountedWeaponHUD — the name of the gun being manned, in plain text at the top center.
 *
 * Shown while mounted and hidden otherwise. No chrome — the same plain text as the pickup log.
 */
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/** Capitalises the first letter of each word; the rest of a word is left as written ("M2" stays "M2"). */
function titleCase(text: string): string {
  return text.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());
}

export class MountedWeaponHUD {
  private container: HTMLDivElement;
  private shownName: string | null = null;
  private visible = true;

  constructor() {
    injectStyles();
    this.container = document.createElement('div');
    this.container.id = 'hud-mounted-weapon';
    safeAreaRoot().appendChild(this.container);
    this.render();
  }

  /** The manned gun's name, or null when dismounted. Cheap to call every frame. */
  setWeaponName(name: string | null) {
    if (name === this.shownName) return;
    this.shownName = name;
    this.container.textContent = name ? titleCase(name) : '';
    this.render();
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    this.render();
  }

  private render() {
    this.container.style.display = this.visible && this.shownName ? 'block' : 'none';
  }
}

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /* Flush with the safe area's top edge, centered. */
    #hud-mounted-weapon {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      display: none;
      z-index: ${UILayer.HUD};
      pointer-events: none;
      font-family: var(--font-game);
      font-size: var(--ui-font-caption);
      color: var(--ui-text);
      white-space: nowrap;
    }
  `;
  document.head.appendChild(style);
}
