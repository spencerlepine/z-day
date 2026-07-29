/** Guard so the shared stylesheet is added once no matter how many screens ask for it. */
let injected = false;

/**
 * Theme tokens — the single source of truth for the gothic pixel-art palette.
 * Import these when you need a color in TypeScript (inline styles, canvas draws).
 */
export const UI_THEME = {
  // Button layers (outer → inner → fill)
  btnBorderOuter: '#554b2c',
  btnBorderInner: '#38301c',
  btnFill: '#11100a',
  btnFillHover: '#1a1808',
  btnFillPress: '#0a0900',
  btnText: '#9b7627',
  btnTextHover: '#c9982f',
  btnHighlight: '#aaa',

  // Secondary button (back/cancel — cool gray-blue)
  btnSecBorderOuter: '#3a4a5c',
  btnSecBorderInner: '#2a3644',
  btnSecFill: '#0e1218',
  btnSecFillHover: '#161c24',
  btnSecText: '#7a9bb8',
  btnSecTextHover: '#a8cce8',

  // Mini button (settings toggles — dark blue)
  miniBtnBg: '#1e2340',
  miniBtnBorder: '#12172c',
  miniBtnShadowLight: '#2e3560',
  miniBtnShadowDark: '#0a0d1a',
  miniBtnBgHover: '#3e476f',
  miniBtnShadowLightHover: '#6b77a8',
  miniBtnText: '#aaa',

  // Panels
  panelBg: '#0a0a0a',
  panelBorder: '#0f0e06',
  panelBorderLight: '#464030',
  panelInner: '#1d1806',
  panelInnerBorder: '#1b1406',

  // Text
  textPrimary: '#ddd',
  textMuted: '#888',
  textDim: '#444',
  textGold: '#c9982f',
  textHeading: '#fff',
};

/**
 * Injects the shared stylesheet used by every menu screen and HUD element.
 * Screens call this from their constructor; extra calls are no-ops.
 *
 * Components defined here:
 * - `.ui-btn` — primary MenuButton (gold text, layered brown borders)
 * - `.ui-btn--secondary` — BackButton variant (cool gray-blue)
 * - `.ui-btn--mini` — MiniButton for settings (compact, dark blue)
 * - `.ui-btn--active` — keyboard cursor highlight (matches :hover)
 * - `.ui-panel` — tiled background container
 * - `.ui-panel--solid` — solid dark background container with border
 * - `.ui-heading` — screen title
 * - `.ui-hint-bar` — key hint text (`[W] Use  [A] Equip`)
 * - `.ui-menu` — vertical button stack with standard gap/width
 */
export function injectSharedUIStyles() {
  if (injected) return;
  injected = true;

  const style = document.createElement('style');
  style.id = 'shared-ui-styles';
  style.textContent = `
    /* ═══ MenuButton (primary) ═══ */
    .ui-btn {
      padding: 10px 24px;
      background: ${UI_THEME.btnFill};
      border: 3px solid ${UI_THEME.btnBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnBorderInner};
      color: ${UI_THEME.btnText};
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
      background: ${UI_THEME.btnFillHover};
      color: ${UI_THEME.btnTextHover};
      outline: 2px solid ${UI_THEME.btnHighlight};
      outline-offset: 2px;
    }
    .ui-btn:active {
      background: ${UI_THEME.btnFillPress};
    }

    /* ═══ BackButton (secondary — gray-blue) ═══ */
    .ui-btn--secondary {
      background: ${UI_THEME.btnSecFill};
      border-color: ${UI_THEME.btnSecBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnSecBorderInner};
      color: ${UI_THEME.btnSecText};
    }
    .ui-btn--secondary:hover,
    .ui-btn--secondary.ui-btn--active {
      background: ${UI_THEME.btnSecFillHover};
      color: ${UI_THEME.btnSecTextHover};
      outline-color: ${UI_THEME.btnSecText};
    }

    /* ═══ MiniButton (settings +/- and toggles) ═══ */
    .ui-btn--mini {
      width: 28px;
      height: 28px;
      min-width: unset;
      padding: 0;
      font-size: 16px;
      line-height: 1;
      letter-spacing: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: ${UI_THEME.miniBtnText};
      background: ${UI_THEME.miniBtnBg};
      border: 2px solid ${UI_THEME.miniBtnBorder};
      box-shadow: inset 2px 2px 0 ${UI_THEME.miniBtnShadowLight}, inset -2px -2px 0 ${UI_THEME.miniBtnShadowDark};
    }
    .ui-btn--mini:hover,
    .ui-btn--mini.ui-btn--active {
      color: ${UI_THEME.btnTextHover};
      background: ${UI_THEME.miniBtnBgHover};
      border-color: ${UI_THEME.miniBtnBorder};
      box-shadow: inset -2px -2px 0 ${UI_THEME.miniBtnShadowLightHover}, inset 2px 2px 0 ${UI_THEME.miniBtnBg};
      outline: 2px solid ${UI_THEME.btnHighlight};
      outline-offset: 1px;
    }
    .ui-btn--mini.on {
      color: ${UI_THEME.btnTextHover};
      background: ${UI_THEME.miniBtnBgHover};
      border-color: ${UI_THEME.miniBtnBorder};
      box-shadow: inset -2px -2px 0 ${UI_THEME.miniBtnShadowLightHover}, inset 2px 2px 0 ${UI_THEME.miniBtnBg};
    }

    /* ═══ Panels ═══ */
    .ui-panel {
      background: ${UI_THEME.panelBg} url(/sprites/ui/tactical-background-tile.png) repeat;
      background-size: 100px 100px;
      image-rendering: pixelated;
    }
    .ui-panel--solid {
      background: ${UI_THEME.panelBg};
      border: 3px solid ${UI_THEME.panelBorder};
      box-shadow: inset 0 0 0 3px ${UI_THEME.panelBorderLight};
    }
    .ui-panel--inner {
      background: ${UI_THEME.panelInner};
      border: 3px solid ${UI_THEME.panelInnerBorder};
      outline: 3px solid ${UI_THEME.panelBorderLight};
      outline-offset: -2px;
    }

    /* ═══ Heading ═══ */
    .ui-heading {
      font-size: 28px;
      letter-spacing: 4px;
      margin: 0;
      color: ${UI_THEME.textHeading};
      text-transform: uppercase;
    }

    /* ═══ Key Hint Bar ═══ */
    .ui-hint-bar {
      font-size: 12px;
      color: ${UI_THEME.textMuted};
      letter-spacing: 1px;
      pointer-events: none;
    }

    /* ═══ Menu (vertical button stack) ═══ */
    .ui-menu {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      min-width: 200px;
    }

    /* ═══ Settings row (label + controls in a bordered row) ═══ */
    .ui-settings-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 24px;
      background: ${UI_THEME.btnFill};
      border: 3px solid ${UI_THEME.btnBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnBorderInner};
      font-family: var(--font-game);
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    .ui-settings-row__label {
      font-size: 12px;
      color: ${UI_THEME.btnText};
      flex: 1;
    }
    .ui-settings-row__value {
      font-size: 12px;
      color: ${UI_THEME.btnTextHover};
      font-weight: bold;
      min-width: 42px;
      text-align: center;
      letter-spacing: 1px;
    }
  `;
  document.head.appendChild(style);
}
