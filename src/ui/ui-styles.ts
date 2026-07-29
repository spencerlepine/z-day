/** Guard so the shared stylesheet is added once no matter how many screens ask for it. */
let injected = false;

/**
 * Injects the styles shared by every menu screen: the `.ui-btn` button, `.ui-panel`
 * background, and `.ui-heading` title treatment.
 *
 * `.ui-btn--active` is the keyboard-cursor highlight applied by MenuNavigation, and is
 * styled identically to `:hover` so mouse and keyboard focus look the same.
 * Screens call this from their constructor; extra calls are no-ops.
 */
export function injectSharedUIStyles() {
  if (injected) return;
  injected = true;

  const style = document.createElement('style');
  style.id = 'shared-ui-styles';
  style.textContent = `
    .ui-btn {
      padding: 10px 24px;
      background: #11100a;
      border: 3px solid #554b2c;
      box-shadow: inset 0 0 0 3px #38301c;
      color: #9b7627;
      font-family: var(--font-game);
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 2px;
      text-align: center;
      cursor: pointer;
      transition: background 0.1s;
    }
    .ui-btn:hover,
    .ui-btn--active {
      background: #1a1808;
      color: #c9982f;
      outline: 2px solid #aaa;
      outline-offset: 2px;
    }
    .ui-btn:active {
      background: #0a0900;
    }
    .ui-panel {
      background: #0a0a0a url(/sprites/ui/tactical-background-tile.png) repeat;
      background-size: 100px 100px;
      image-rendering: pixelated;
    }
    .ui-heading {
      font-size: 28px;
      letter-spacing: 4px;
      margin: 0;
      color: #fff;
      text-transform: uppercase;
    }
  `;
  document.head.appendChild(style);
}
