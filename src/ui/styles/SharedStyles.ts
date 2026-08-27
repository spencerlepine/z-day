import { Action, getKeyForAction } from '../../components/Input';

/** Guard so the shared stylesheet is added once no matter how many screens ask for it. */
let injected = false;

/**
 * Theme tokens — the single source of truth for the "Protocol RED" palette: a retro
 * tactical / military terminal in dark olive-green and charcoal, with warm off-white type.
 *
 * Import these when you need a color in TypeScript (inline styles, canvas draws). Every key
 * is *also* emitted as a CSS custom property by `injectSharedUIStyles()` — `bgDeep` becomes
 * `--ui-bg-deep` — so stylesheets should reference `var(--ui-bg-deep)` rather than
 * interpolating the constant. That keeps one list of hexes for both worlds.
 *
 * Rules the palette encodes, worth keeping when adding a token:
 * - Nothing is pure black or pure white. Even the darkest surface carries an olive tint,
 *   and text tops out at a warm ivory — pure white reads as modern web, not as hardware.
 * - Red and green are *semantic only*: red for danger/cancel/damage, green for
 *   confirm/safe/health. Neither is a decorative accent.
 * - Depth comes from layered borders (2px dark outer + 1px light inner), not from shadows.
 */
export const UI_THEME = {
  // ═══ Backgrounds ═══
  bg: '#131d19',
  bgDeep: '#0a0f09',
  bgBlack: '#070804',

  // ═══ Panels ═══
  panel: '#272820',
  panelDark: '#1a201a',
  panelLight: '#303129',

  /**
   * The "you are here" corner brackets. Light enough to read as a marker at a glance, but
   * still warm and off-white rather than a pure gray — see `.ui-corner-marks`.
   */
  cornerMark: '#c5c3aa',

  // ═══ Borders (outer → inner → highlight) ═══
  borderDark: '#0a0f09',
  border: '#4e5245',
  borderLight: '#606758',
  borderHighlight: '#767c6a',
  innerLine: '#3c3d33',

  // ═══ Text ═══
  text: '#ebecd7',
  textPrimary: '#e2e4d5',
  textSecondary: '#c5c3aa',
  textMuted: '#979d8b',
  textDim: '#767c6a',
  /** Warm yellow-green used for headings and field labels. */
  textAccent: '#c3bd94',
  textAccentLight: '#dbdabd',

  // ═══ Buttons ═══
  buttonBg: '#292b23',
  buttonBgInner: '#3f4131',
  buttonHover: '#484a3d',
  buttonHoverInner: '#535748',
  buttonBorder: '#626656',

  // ═══ Positive / confirm ═══
  green: '#8f9c7d',
  greenBright: '#a7b595',
  greenDark: '#53634d',
  confirmBg: '#263329',
  confirmBgHover: '#334337',
  confirmBorderDark: '#0c110b',
  confirmBorder: '#6e8766',
  confirmText: '#a9c79b',

  // ═══ Warning / danger ═══
  red: '#814539',
  redBright: '#966562',
  redDark: '#5d302d',
  dangerBg: '#3e332c',
  dangerBgHover: '#4a3832',
  dangerBorderDark: '#0c0e08',
  dangerBorder: '#734b48',
  dangerText: '#b57d61',
  dangerTextHover: '#c08a73',

  // ═══ Status ═══
  health: '#739d50',
  damage: '#9a4d45',
  poison: '#729b55',
  rift: '#a74743',

  /*
   * ═══ Stat HUD bar fills ═══
   * The HP and STAM bars in the stat card, as a top-lit three-band ramp: a dark edge, a bright
   * strip across the upper half, the base below it, and a dark bottom edge. `StatHUD` lays them
   * out as hard gradient stops, never blends, so the fill stays pixel-crisp at any scale.
   *
   * **Sampled row-by-row from `ui/stat-hud-frame.png`'s own painted bars**, not derived from
   * `health` / `damage`. That is the point: the fill sits inside that frame's borders, so it has
   * to be lit the way the frame is. Tints of the flatter world-space bar tokens read washed out
   * beside it. Kept separate from `health` / `damage` so the enemy and inventory bars that use
   * those are unaffected — resample these if the frame art is ever repainted.
   */
  statBarHpLit: '#b22325',
  statBarHp: '#8a0a0c',
  statBarHpShade: '#6d1515',
  statBarStamLit: '#528a49',
  statBarStam: '#336429',
  statBarStamShade: '#416a36',
  /*
   * The hunger bar's ramp, in the same three-band shape. Amber rather than a third green or red:
   * red is reserved for damage and green for health/stamina (see the semantic-color rule), and a
   * warm ration-tin amber is the one hue left that still sits inside the card's olive palette.
   * Hand-mixed toward the frame's warmth rather than sampled, because the frame art has no third
   * bar to sample from yet — resample these when it gains one.
   */
  statBarHungerLit: '#c08a3e',
  statBarHunger: '#8a5c1e',
  statBarHungerShade: '#6d4a1c',
  /*
   * The damage-flash ramp: the same three HP bands lifted toward white, not white itself. A pure
   * white fill against the near-black frame is the highest contrast on screen and reads as a
   * rendering fault rather than a hit; keeping the hue means the bar still reads as the health
   * bar mid-flash.
   */
  statBarHpFlashLit: '#e8736f',
  statBarHpFlash: '#d4534f',
  statBarHpFlashShade: '#a94a45',

  /*
   * ═══ Inventory grid ═══
   * Its own hierarchy, deliberately darker than any panel, so the grid reads as a
   * physically recessed matrix: recess < empty cell < occupied cell < hover < selected.
   * There is no outer-background or cell-border token because the slot sheet
   * (`ui/inventory-slots.png`) draws both — these are only the fills behind it.
   */
  inventoryRecess: '#101610',
  inventoryCellEmpty: '#20241e',
  inventoryCell: '#292b24',
  inventoryCellHover: '#3f4438',
  inventoryCellSelected: '#535947',

  /*
   * ═══ Radar ═══
   * The one place the palette's olive discipline is deliberately set aside: a radar scope is
   * a phosphor CRT, and a desaturated olive green would read as a dead screen rather than as
   * live hardware. So these are a brighter, bluer green than `green`/`greenBright` and belong
   * to RadarHUD alone — don't reach for them for ordinary UI chrome.
   *
   * `radarLine` and `radarSweep` carry their own alpha in the hex (8-digit `#rrggbbaa`),
   * because the rings, spokes and sweep wedge are *translucent over the disc* rather than
   * flat fills — the alpha is part of the token, not something each rule re-picks.
   *
   * The blip colours still obey "red and green are semantic only": red is the threat, green
   * is safe. That is the rule working, not an exception to it.
   */
  radarDisc: '#050805',
  radarRing: '#4ec94e',
  radarLine: '#4ec94e66',
  radarSweep: '#4ec94eaa',
  radarBlipHostile: '#e0402a',
  radarBlipFriendly: '#4ec94e',
};

/**
 * The spacing scale — a 4px base, emitted as `--ui-space-xs` … `--ui-space-xl` beside the
 * colour tokens. Padding, gaps, and margins in the shared component classes come from here
 * so the whole console keeps one rhythm instead of ~115 independently-chosen px values.
 *
 * Deliberately narrow, and deliberately *only* for spacing. A control's own size (the 28px
 * `--mini` button, the 42px icon box), a `letter-spacing`, a border width, and a
 * `pixelCorners()` chamfer are not spacing and must not be expressed in these steps.
 *
 * Fluid `clamp()` bounds take a token only when the bound already sits exactly on the scale.
 * An off-scale bound (the 6px/10px floors on `.ui-btn`'s padding) is a tuned metric that
 * decides whether a button stays legible on a phone, so it stays a literal — rounding it to
 * the nearest step would be changing the design, not adopting a scale.
 */
export const UI_SPACE = {
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '24px',
};

/**
 * The repeating grid texture every dark UI surface is laid over — the "old military
 * computer" look: a thin green grid, faint scanlines, and grain.
 *
 * The tile's field is **transparent**; it carries only the lines, so the surface colour
 * comes from CSS underneath and each panel keeps its own tint. That is why there is no
 * `background-blend-mode` here — the previous tile was opaque near-black and had to be
 * *screened* over the olive base to avoid flattening a whole screen to black.
 *
 * `TILE_PX` is the knob to turn when experimenting with density: it scales the tile, so
 * a smaller value tightens the grid. The tile art was produced by hand-run dev
 * tooling that no longer ships with the repo.
 *
 * Callers supply their own surface colour, since it differs per panel:
 * `background: var(--ui-panel) ${UI_BG_TILE};`
 */
const TILE_PX = 32;
const TILE_SRC = '/sprites/hud/military-grid-tile.png';
export const UI_BG_TILE = `url(${TILE_SRC}) repeat`;

/** The `background-size` / `image-rendering` pair that must accompany `UI_BG_TILE`. */
export const UI_BG_TILE_PROPS = `
      background-size: ${TILE_PX}px ${TILE_PX}px;
      image-rendering: pixelated;`;

/** `bgDeep` → `--ui-bg-deep`. */
function cssVarName(key: string): string {
  return `--ui-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/**
 * The `:root` block, generated from UI_THEME and UI_SPACE so there is only ever one list of
 * hexes and one list of spacing steps.
 */
function themeVariablesCss(): string {
  const lines = [
    ...Object.entries(UI_THEME).map(([key, value]) => `      ${cssVarName(key)}: ${value};`),
    ...Object.entries(UI_SPACE).map(([key, value]) => `      --ui-space-${key}: ${value};`),
  ];
  return `    :root {\n${lines.join('\n')}\n    }`;
}

/**
 * Chamfered "pixel" corners — the hard 45° step that replaces `border-radius` throughout.
 * `size` is the bite taken out of each corner: 3px for small controls, 5px for normal
 * ones, 6–8px for large panels.
 */
export function pixelCorners(size: number): string {
  const s = `${size}px`;
  const rest = `calc(100% - ${size}px)`;
  return `polygon(${s} 0, ${rest} 0, 100% ${s}, 100% ${rest}, ${rest} 100%, ${s} 100%, 0 ${rest}, 0 ${s})`;
}

/** Semantic flavour of a menu button. Empty string is the plain olive default. */
export enum ButtonVariant {
  PRIMARY = '',
  CONFIRM = 'ui-btn--confirm',
  DANGER = 'ui-btn--danger',
}

/**
 * Where a keycap sits relative to the thing it labels. It is always absolutely positioned
 * and always overlaps its target slightly — that overlap is what reads as "this key drives
 * this control" rather than as a caption sitting nearby.
 */
export enum KeycapPlacement {
  /** Hanging off the bottom-right corner. The default, and what a menu entry uses. */
  CORNER = '',
  /** Centred on the left edge — for a key that steps *backwards* along a strip. */
  EDGE_LEFT = 'ui-keycap--edge-left',
  /** Centred on the right edge — for a key that steps *forwards* along a strip. */
  EDGE_RIGHT = 'ui-keycap--edge-right',
  /**
   * In normal flow rather than positioned at all — for a hint strip that lays its own caps
   * out beside their labels (see `GlobalKeyHintHUD`). The only placement that doesn't
   * overlap anything, because there is no single control for it to point at.
   */
  STATIC = 'ui-keycap--static',
}

/** Options for {@link keycapHtml}. */
export interface KeycapOptions {
  placement?: KeycapPlacement;
  /** The 18px size. Use it against anything shorter than a full-height button. */
  small?: boolean;
}

/**
 * A single key badge — the little chamfered cap showing one letter.
 *
 * Its **parent must be `position: relative`**, since the cap is positioned against it.
 * The letter is resolved from the live binding at call time, so it follows a rebind and
 * relabels itself when a controller becomes the active input source.
 *
 * Every cap is always shown; there is no cursor-driven flavour. Menu entries deliberately
 * carry no cap of their own — the confirm key is advertised once per screen by
 * `GlobalKeyHintHUD` instead of once per button. What's left are caps labelling a
 * permanently live control (the inventory's Q/E tab-scroll keys) and the hint strip's own
 * `STATIC` caps.
 */
export function keycapHtml(action: Action, opts: KeycapOptions = {}): string {
  const { placement = KeycapPlacement.CORNER, small = false } = opts;
  const classes = ['ui-keycap', placement, small ? 'ui-keycap--small' : '', 'pixel-corners--small']
    .filter(Boolean)
    .join(' ');
  return `<span class="${classes}">${getKeyForAction(action)}</span>`;
}

/** Options for {@link menuEntryHtml}. */
export interface MenuEntryOptions {
  label: string;
  /**
   * `data-*` attributes to put on the button, e.g. `{ action: 'play' }` →
   * `data-action="play"`. Screens read these back in their click handlers, and the
   * attribute name varies by screen (`data-action`, `data-confirm`), so it isn't fixed here.
   */
  data?: Record<string, string>;
  variant?: ButtonVariant;
  /** Renders at the `--small` scale (32px) — for dense rows like a confirmation popup. */
  small?: boolean;
  /** Renders inert and unreachable. `MenuNavigation` skips disabled buttons. */
  disabled?: boolean;
}

/**
 * One menu entry: a `.ui-btn` in a `.ui-menu-row` wrapper carrying the cursor's corner
 * marks. **Use this for every keyboard-navigable menu button** rather than writing the
 * `<button class="ui-btn">` by hand, so a new screen picks up the cursor treatment and its
 * look stays editable in one place.
 *
 * **The entry deliberately carries no keycap.** The confirm key used to be badged on
 * whichever button held the cursor, overlapping its bottom-right corner; that repeated the
 * same letter on every screen and cluttered the button it labelled. The key is now
 * advertised once per screen by `GlobalKeyHintHUD` in the bottom-right of the viewport, so
 * the cursor is marked by the corner brackets alone.
 *
 * The wrapper survives the keycap's removal because `.ui-corner-marks` needs a positioned
 * host that isn't clipped: `.ui-btn` is clipped to its chamfer and would cut off brackets
 * drawn outside it.
 */
export function menuEntryHtml(opts: MenuEntryOptions): string {
  const { label, data = {}, variant = ButtonVariant.PRIMARY, small = false, disabled = false } = opts;
  const classes = ['ui-btn', variant, small ? 'ui-btn--small' : '', disabled ? 'ui-btn--disabled' : '']
    .filter(Boolean)
    .join(' ');
  const attrs = Object.entries(data).map(([key, value]) => ` data-${key}="${value}"`).join('');
  return `
      <div class="ui-menu-row ui-corner-marks">
        <button class="${classes}"${attrs}${disabled ? ' disabled' : ''}>${label}</button>
      </div>`;
}

/**
 * Injects the shared stylesheet used by every menu screen and HUD element.
 * Screens call this from their constructor; extra calls are no-ops.
 *
 * ### Structure
 * - `:root` — every `UI_THEME` token as a `--ui-*` custom property, plus every `UI_SPACE`
 *   step as `--ui-space-*`. Prefer both in CSS over a literal hex or px.
 * - `.pixel-corners`, `--small`, `--large` — the chamfer utility, on its own so any element
 *   can take it without inheriting a whole component's styling.
 *
 * ### Surfaces
 * - `.ui-section` — a top-level region of the console (menu, map, armor, inventory).
 *   Deliberately *not* a floating card: structure comes from its borders, and sections are
 *   meant to read as connected panels of one machine.
 * - `.ui-panel` — tiled-texture background container (full-screen backdrop for a screen).
 * - `.ui-panel--solid` / `--inner` — solid containers with layered borders.
 * - `.ui-panel--nested` + `.ui-panel-title` / `.ui-panel-content` — the darker, more
 *   strongly bordered box used *inside* a section (objective, legend, item specs, help).
 * - `.ui-icon-box` (+ `--small`) — recessed square that holds an icon.
 * - `.ui-help-box` — small informational rectangle (navigation help).
 *
 * ### Controls
 * - `.ui-btn` — the one button. Dark 2px outer border, 1px lit inner border, olive fill,
 *   chamfered corners, uppercase warm text. Hover is *brighter*, never glowing.
 * - `.ui-btn--confirm` / `--danger` — semantic variants (muted green / muted red). There
 *   is no "secondary": every back/cancel is a retreat, so it takes `--danger`. Reach for
 *   these through `ButtonVariant`, not by writing the class name.
 * - `.ui-btn--small` — same visual language at ~32px; not a different button.
 * - `.ui-btn--mini` — the compact square settings toggle.
 * - `.ui-btn--disabled` — visible but inactive.
 * - `.ui-btn--active` — the keyboard/D-pad cursor. Matches `:hover`, since the game is
 *   navigated by key rather than pointer; `MenuNavigation` applies it.
 *
 * ### Text & layout
 * - `.ui-heading` — screen title. `.section-title` — a section's own heading.
 * - `.ui-hint-bar` — key hint text (`[W] Use  [A] Equip`).
 * - `.ui-menu` — vertical button stack; fills its container up to a max width.
 * - `.ui-menu-row` — one navigable entry. Build these with `menuEntryHtml()`, not by hand.
 *   It carries no keycap: the confirm key is advertised once per screen by
 *   `GlobalKeyHintHUD`, not once per button.
 * - `.ui-keycap` — a standalone key badge for a permanently live control, from
 *   `keycapHtml()`; place it with `KeycapPlacement`.
 * - `.ui-corner-marks` — the four pixel brackets that mark the *cursor* (as opposed to
 *   hover). Add the class to a positioned host and reveal it from that host's own
 *   selected-state rule; tune placement with `--corner-inset` / `--corner-arm`.
 * - `.ui-settings-row` — label + controls sharing the button chrome.
 * - `.ui-meter` + `.ui-meter__fill` — recessed track with a status-colored fill (health,
 *   armor durability). Set `--value` as a percentage.
 * - `.ui-buff--plain` / `--flash` — the same cell for a damage-over-time affliction: no ring, and
 *   a blink once it is nearly over. See BuffIcons.ts.
 * - `.ui-buff` + `.ui-buff__icon` — a timed power-up as a round icon inside a countdown ring, plus
 *   `.ui-buff-table` / `.ui-buff-entry` / `.ui-buff-time` / `.ui-buff-name` for the named,
 *   seconds-labelled table form. Built through BuffIcons.ts rather than by hand; the cell is
 *   shared by the stat card's boost row and the inventory's player tab.
 *
 * Button, heading, and settings-row metrics (padding, font-size, letter-spacing, gap) are
 * fluid `clamp()` values rather than fixed px, so every screen scales down on small
 * viewports without per-screen media queries. Override sizes locally only if a screen
 * genuinely needs different proportions.
 *
 * Transitions are deliberately 80ms and limited to color: this is a physical console, so
 * it responds immediately. No glow, no blur, no glassmorphism, no soft floating cards.
 */
export function injectSharedUIStyles() {
  if (injected) return;
  injected = true;

  const style = document.createElement('style');
  style.id = 'shared-ui-styles';
  style.textContent = `
${themeVariablesCss()}

    /*
     * ═══ Screen fade-in ═══
     *
     * Screen roots opt in by carrying .ui-screen (see the Screen interface in ScreenManager).
     *
     * **Only an OVERLAY may fade in. A base screen never does.** An overlay (pause, dialog,
     * death) is laid over a world that stays visible underneath, so a fade genuinely reveals
     * that world and reads as the overlay arriving. A base-screen switch — title to Save Data,
     * or quitting from gameplay to the title — has nothing legitimate behind it: the outgoing
     * screen is gone on the same frame, so the fade exposes the bare page (or, on a quit, the
     * fully-lit world the pause dim had been covering) for its whole duration. Bright screen →
     * void → dark screen is the flash. Every base screen is therefore opaque from frame one.
     *
     * That is why fixing this is not a matter of tuning the duration: a shorter fade shows the
     * void for less time, never for none. Only having something correct underneath would fix
     * it, and a base switch has nothing — hence the instant.
     *
     * The pre-game loading overlay (BootOverlay) is the one non-overlay that keeps the fade,
     * and only because it is the exception that proves the rule: its own background is the same
     * #0a0f09 as the page behind it, so there is no void to expose — what fades is its sprite
     * and progress bar, over a backdrop that already matches.
     *
     * Beware assigning className after adding this class: several screens set 'ui-panel' that
     * way, which silently drops it. Assign both in one string.
     *
     * The whole effect is one CSS animation and no JavaScript: an animation restarts
     * whenever an element goes from display:none back to rendered, which is exactly what
     * every screen's show() does — so ScreenManager needs no new responsibility and a
     * screen added later inherits the fade by taking the class.
     *
     * **The out is always instant, so exactly one element animates per screen change.** That
     * is not just to avoid bookkeeping (a hide animation needs a delayed display:none and a
     * cancel path for a screen reopened mid-fade) — it is what keeps the effect correct. Two
     * screens cross-fading are both partially transparent at the midpoint, and the backdrop
     * shows through the pair of them as a luminance dip. It was tried on the title screen and
     * every exit from it flashed. The incoming screen owns the transition; the outgoing one
     * simply stops existing.
     *
     * Opacity only, deliberately: a transform on a screen root would make it the containing
     * block for any position:fixed descendant (a modal, a HUD element) and shift it mid-
     * animation. The fade alone is what stops a menu from popping.
     */
    .ui-screen {
      animation: ui-screen-in 120ms ease-out;
    }
    @keyframes ui-screen-in {
      from { opacity: 0; }
      to   { opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .ui-screen { animation: none; }
    }

    /* ═══ Pixel-chamfered corners ═══ */
    .pixel-corners        { clip-path: ${pixelCorners(5)}; }
    .pixel-corners--small { clip-path: ${pixelCorners(3)}; }
    .pixel-corners--large { clip-path: ${pixelCorners(7)}; }

    /* ═══ Button (one visual language, three semantic variants, two sizes) ═══ */
    .ui-btn {
      /* Fluid metrics: every value scales with the viewport between a legible floor and
         the original desktop size, so one rule covers phone → desktop on every screen. */
      min-height: clamp(30px, 5vh, 42px);
      padding: clamp(6px, 1.4vh, 10px) clamp(10px, 2.4vw, var(--ui-space-xl));
      background: var(--ui-button-bg);
      color: var(--ui-text);
      border: 2px solid var(--ui-border-dark);
      font-family: var(--font-game);
      font-size: clamp(11px, 1.6vw, 17px);
      letter-spacing: 0.02em;
      text-transform: uppercase;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      /* Backstop for buttons stretched by a parent outside .ui-menu. */
      max-width: min(90vw, 280px);
      cursor: pointer;
      clip-path: ${pixelCorners(5)};
      box-shadow:
        inset 0 0 0 1px var(--ui-border),
        inset 0 1px 0 var(--ui-border-highlight);
      transition: background-color 80ms linear, border-color 80ms linear, color 80ms linear;
    }
    /* Hover and the keyboard cursor are the same state: brighter and slightly warmer.
       Not neon — there is deliberately no glow or outline here, which also means the
       chamfer can't clip a highlight that sits outside the shape. */
    .ui-btn:hover,
    .ui-btn--active {
      background: var(--ui-button-hover);
      color: var(--ui-text-accent-light);
      box-shadow:
        inset 0 0 0 1px var(--ui-button-hover-inner),
        inset 0 1px 0 var(--ui-border-highlight);
    }
    /*
     * A physical key press, kept to a single pixel of travel.
     *
     * :active only ever covers the *mouse*, and this game is driven from the keyboard — so
     * MenuNavigation applies .ui-btn--pressed for a few frames on the confirm key and both
     * states share one rule. Instantaneous by design (no transition on transform), which is
     * also why it needs no prefers-reduced-motion guard.
     */
    .ui-btn:active,
    .ui-btn--pressed {
      transform: translateY(1px);
      box-shadow:
        inset 0 0 0 1px var(--ui-border),
        inset 0 1px 0 var(--ui-border-dark);
    }
    .ui-btn:focus-visible {
      box-shadow:
        inset 0 0 0 1px var(--ui-text-accent),
        inset 0 1px 0 var(--ui-text-accent);
    }

    /* ═══ Confirm (positive — muted green) ═══ */
    .ui-btn--confirm {
      background: var(--ui-confirm-bg);
      color: var(--ui-confirm-text);
      border-color: var(--ui-confirm-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-confirm-border),
        inset 0 1px 0 var(--ui-green);
    }
    .ui-btn--confirm:hover,
    .ui-btn--confirm.ui-btn--active {
      background: var(--ui-confirm-bg-hover);
      color: var(--ui-green-bright);
      box-shadow:
        inset 0 0 0 1px var(--ui-confirm-border),
        inset 0 1px 0 var(--ui-green-bright);
    }

    /* ═══ Danger (cancel / back / exit / destructive — muted red) ═══
       Every "back" in this game is a retreat, and the palette reserves red for exactly
       that — so there is no separate "secondary" button, only this one. */
    .ui-btn--danger {
      background: var(--ui-danger-bg);
      color: var(--ui-danger-text);
      border-color: var(--ui-danger-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-danger-border),
        inset 0 1px 0 var(--ui-red-bright);
    }
    .ui-btn--danger:hover,
    .ui-btn--danger.ui-btn--active {
      background: var(--ui-danger-bg-hover);
      color: var(--ui-danger-text-hover);
      box-shadow:
        inset 0 0 0 1px var(--ui-danger-border),
        inset 0 1px 0 var(--ui-red-bright);
    }

    /* ═══ Small button (same language, tighter metrics) ═══ */
    .ui-btn--small {
      min-height: 32px;
      padding: 0 var(--ui-space-md);
      font-size: clamp(11px, 1.2vw, 14px);
      clip-path: ${pixelCorners(3)};
    }

    /* ═══ Disabled (visible but inactive) ═══ */
    .ui-btn--disabled,
    .ui-btn--disabled:hover,
    .ui-btn--disabled.ui-btn--active {
      background: var(--ui-button-bg);
      color: var(--ui-text-dim);
      border-color: var(--ui-border-dark);
      box-shadow: inset 0 0 0 1px var(--ui-inner-line);
      opacity: 0.45;
      filter: grayscale(0.3);
      cursor: not-allowed;
      transform: none;
    }

    /* ═══ MiniButton (settings +/- and toggles) ═══ */
    .ui-btn--mini {
      width: 28px;
      height: 28px;
      min-width: unset;
      min-height: unset;
      padding: 0;
      font-size: 14px;
      line-height: 1;
      letter-spacing: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      /* Deliberately NOT chamfered, unlike every other .ui-btn size. At 28px square the
         three cut corners are a quarter of each edge, so the notches read as the cursor's
         four corner marks rather than as a bevel — see .ui-corner-marks. A plain square
         keeps the chamfer language for controls big enough to carry it. */
      clip-path: none;
    }
    /* Toggled on reads as a confirmed/active state, so it borrows the green. */
    .ui-btn--mini.on {
      background: var(--ui-confirm-bg);
      color: var(--ui-confirm-text);
      box-shadow:
        inset 0 0 0 1px var(--ui-confirm-border),
        inset 0 1px 0 var(--ui-green);
    }
    /*
     * The cursor on a mini, in place of the corner marks a full menu entry gets.
     *
     * A mini is too small to hang a bracket frame off — at 28px the four marks close up into
     * a box and read as chrome, which is exactly the confusion the chamfer used to cause
     * above. So the cursor is a single hard 2px ring instead: no blur, no glow, and legal
     * here only because 'clip-path: none' means there is no chamfer to clip an outline away
     * (see '.ui-corner-marks' for why the big buttons can't use one).
     *
     * The '.on' pair exists because '.ui-btn--mini.on' outranks '.ui-btn--active' by source
     * order at equal specificity — without it, cursoring a lit toggle changed nothing at all.
     */
    .ui-btn--mini:hover,
    .ui-btn--mini.ui-btn--active {
      outline: 2px solid var(--ui-corner-mark);
      outline-offset: 1px;
    }
    .ui-btn--mini.on:hover,
    .ui-btn--mini.on.ui-btn--active {
      background: var(--ui-confirm-bg-hover);
      color: var(--ui-green-bright);
      box-shadow:
        inset 0 0 0 1px var(--ui-confirm-border),
        inset 0 1px 0 var(--ui-green-bright);
    }
    /* A disabled stepper must not look cursorable — see .ui-btn--disabled above, which this
       mirrors for the ring the base rule would otherwise still draw. */
    .ui-btn--mini.ui-btn--disabled,
    .ui-btn--mini.ui-btn--disabled:hover,
    .ui-btn--mini.ui-btn--disabled.ui-btn--active {
      outline: none;
    }

    /* ═══ Menu entry: the .ui-btn wrapper carrying the cursor's corner marks ═══
       See menuEntryHtml() above — it deliberately emits no keycap, and the wrapper
       exists because .ui-corner-marks needs a positioned, unclipped host. */
    .ui-menu-row {
      position: relative;
      display: flex;
    }
    .ui-menu-row > .ui-btn {
      flex: 1;
      /* Overrides .ui-btn's own backstop: inside a row the wrapper decides the width. */
      max-width: none;
    }
    /*
     * ═══ Corner marks — the "you are here" frame ═══
     *
     * Four small pixel brackets sitting just outside the thing they mark, drawn as eight
     * hard-edged gradient arms (no border-radius, no glow) so they read as a deliberate
     * pixel-art element rather than a web focus ring.
     *
     * This is an *additional* layer on top of the brighter hover fill, and it is what
     * finally separates the two states that used to look identical: hover means "the
     * pointer is over this", corner marks mean "the cursor is ON this". So they are shown
     * by the selected state only, never by :hover.
     *
     * The frame lives on a wrapper (or on the tab itself) rather than on .ui-btn, because
     * .ui-btn is clipped to its chamfer and would cut off anything drawn outside it —
     * the same constraint that puts the keycap in a wrapper.
     *
     * --corner-inset places the frame: negative hangs it outside (a standalone button),
     * positive tucks it inside (a tab flush against its neighbours, where an outside frame
     * would collide with them). --corner-arm is the length of each bracket arm.
     */
    .ui-corner-marks::before {
      content: "";
      position: absolute;
      inset: var(--corner-inset, -3px);
      pointer-events: none;
      background:
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top left / var(--corner-arm, 8px) 2px no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top right / var(--corner-arm, 8px) 2px no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom left / var(--corner-arm, 8px) 2px no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom right / var(--corner-arm, 8px) 2px no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top left / 2px var(--corner-arm, 8px) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top right / 2px var(--corner-arm, 8px) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom left / 2px var(--corner-arm, 8px) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom right / 2px var(--corner-arm, 8px) no-repeat;
      opacity: 0;
      transition: opacity 80ms linear;
    }
    /* Revealed by whoever owns the selected state — see the menu-entry rule below, and
       .inv-tab.active in InventoryOverlay. */
    .ui-menu-row.ui-corner-marks:has(.ui-btn--active)::before {
      opacity: 1;
    }

    /*
     * A key badge, positioned against its position:relative parent and deliberately
     * overlapping it — the overlap is what reads as "this key drives this control".
     * Default placement is the bottom-right corner.
     *
     * Always visible: every remaining cap labels a permanently live control (the
     * inventory's Q/E tab keys) or sits in the global hint strip. The menu cursor no
     * longer badges its button — see menuEntryHtml().
     */
    .ui-keycap {
      position: absolute;
      right: -7px;
      bottom: -7px;
      z-index: 1;
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      background: var(--ui-button-hover);
      border: 2px solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-border-highlight),
        inset 0 1px 0 var(--ui-text-accent);
      color: var(--ui-text-accent-light);
      font-family: var(--font-game);
      font-size: 12px;
      line-height: 1;
      text-transform: uppercase;
      pointer-events: none;
    }
    /* Scaled down, so the badge never outweighs a short control. */
    .ui-keycap--small {
      right: -6px;
      bottom: -6px;
      width: 18px;
      height: 18px;
      font-size: 10px;
    }
    /* Centred on one edge instead of a corner — for keys that step along a strip. */
    .ui-keycap--edge-left,
    .ui-keycap--edge-right {
      top: 50%;
      bottom: auto;
      transform: translateY(-50%);
    }
    .ui-keycap--edge-left {
      left: -6px;
      right: auto;
    }
    .ui-keycap--edge-right {
      right: -6px;
    }
    /* In normal flow — the hint strip lays its own caps out, so nothing to position against. */
    .ui-keycap--static {
      position: static;
      right: auto;
      bottom: auto;
    }

    /* ═══ Sections (top-level regions of the console) ═══ */
    .ui-section {
      position: relative;
      background: var(--ui-bg);
      border: 2px solid var(--ui-border-dark);
      box-shadow:
        inset 0 1px 0 rgba(118, 124, 106, 0.18),
        inset 0 -1px 0 rgba(0, 0, 0, 0.55);
    }
    .section-title {
      margin: 0;
      padding: var(--ui-space-sm) var(--ui-space-md);
      color: var(--ui-text);
      font-size: clamp(14px, 2vw, 20px);
      line-height: 1;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }

    /* ═══ Panels ═══ */
    /* The full-screen backdrop for a menu screen — see UI_BG_TILE for the texture. */
    .ui-panel {
      background: var(--ui-bg) ${UI_BG_TILE};${UI_BG_TILE_PROPS}
    }
    .ui-panel--solid {
      background: var(--ui-panel-dark);
      border: 2px solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-border),
        inset 0 1px 0 var(--ui-border-light);
    }
    .ui-panel--inner {
      background: var(--ui-panel);
      border: 2px solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 1px var(--ui-inner-line);
    }
    /* Nested inside a section: darker and more strongly defined than its parent. */
    .ui-panel--nested {
      position: relative;
      padding: var(--ui-space-sm) var(--ui-space-md);
      background: var(--ui-panel);
      border: 2px solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-border),
        inset 0 1px 0 var(--ui-border-light);
    }
    .ui-panel-title {
      color: var(--ui-text-accent);
      font-size: 13px;
      line-height: 1.1;
      text-transform: uppercase;
    }
    .ui-panel-content {
      color: var(--ui-text-primary);
      font-size: 14px;
      line-height: 1.2;
    }

    /* ═══ Icon box (recessed square holding an icon) ═══ */
    .ui-icon-box {
      width: 42px;
      height: 42px;
      display: grid;
      place-items: center;
      background: var(--ui-panel);
      border: 2px solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 1px var(--ui-border),
        inset 0 1px 0 var(--ui-border-light);
    }
    .ui-icon-box--small {
      width: 32px;
      height: 32px;
    }

    /* ═══ Help box (navigation hints, dense) ═══ */
    .ui-help-box {
      padding: var(--ui-space-sm) var(--ui-space-md);
      background: var(--ui-panel);
      border: 2px solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 1px var(--ui-border);
      color: var(--ui-text-accent-light);
      font-size: 12px;
      line-height: 1.2;
    }

    /* ═══ Heading ═══ */
    .ui-heading {
      font-size: clamp(16px, 3vw, 22px);
      letter-spacing: clamp(1px, 0.4vw, 3px);
      margin: 0;
      color: var(--ui-text);
      text-transform: uppercase;
    }

    /* ═══ Key Hint Bar ═══ */
    .ui-hint-bar {
      font-size: 12px;
      color: var(--ui-text-muted);
      letter-spacing: 1px;
      pointer-events: none;
    }

    /* ═══ Meter (recessed track + status fill) — set --value to a percentage ═══ */
    .ui-meter {
      height: 10px;
      background: var(--ui-bg-deep);
      border: 1px solid var(--ui-bg-black);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.7);
    }
    .ui-meter__fill {
      width: var(--value, 0%);
      height: 100%;
      background: var(--ui-health);
    }

    /* ═══ Buff icons (timed power-ups) ═══
     *
     * One round cell per active buff: the item's icon inside a conic-gradient ring that unwinds
     * as the buff runs out. Promoted here from StatHUD because the stat card and the inventory's
     * player tab both draw the same thing, and drawing it twice is how the two would drift.
     *
     * Sizing is the caller's: set --buff-size (or let the flex parent stretch the row, as the
     * stat card does with a percentage-height row). The ring's --sweep is the *elapsed* angle,
     * so the lit arc shrinks with the remaining time — see BuffIcons.ts, which owns that maths.
     *
     * Round rather than the chamfered squares used everywhere else, deliberately: a buff is a
     * transient status, not a control, and the circle is what carries the countdown ring.
     */
    /*
     * The table form: one row per buff — 29s, icon, name — used where there is room
     * to name things (the inventory). The seconds column is fixed-width and right-aligned so the
     * icons line up in a column however many digits the countdowns have.
     */
    .ui-buff-table {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-xs);
    }
    .ui-buff-entry {
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
    }
    /*
     * Left-aligned, so the first digit sits flush with whatever heading the table is under rather
     * than floating in from the right — but still a fixed width, which is what keeps the icons in a
     * column when one countdown is two digits and the next is one. Tabular numerals stop the text
     * itself from shuffling as the number ticks down.
     */
    .ui-buff-time {
      width: 22px;
      text-align: left;
      font-size: 10px;
      color: var(--ui-text-accent);
      font-variant-numeric: tabular-nums;
    }
    .ui-buff-name {
      font-size: 10px;
      color: var(--ui-text-secondary);
      text-transform: uppercase;
      white-space: nowrap;
    }
    .ui-buff {
      position: relative;
      width: var(--buff-size, 26px);
      height: var(--buff-size, 26px);
      flex: none;
      border-radius: 50%;
      background: var(--ui-panel-dark);
      background-image: conic-gradient(
        var(--ui-panel-dark) 0deg var(--sweep, 0deg),
        var(--ui-text-accent) var(--sweep, 0deg) 360deg
      );
      /*
       * The ring's thickness, and deliberately a fixed 2px rather than a percentage: the ring is
       * a hairline indicator around an *icon*, and the icon is the thing worth seeing. A
       * percentage looked reasonable while the cells were being sized in the abstract and turned
       * into a fat band with a postage stamp in it at the ~19px the stat card actually draws.
       * 2px stays a ring at every size these cells are used at (roughly 19–26px).
       */
      padding: 2px;
      box-sizing: border-box;
    }
    .ui-buff__icon {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background-color: var(--ui-bg-deep);
      image-rendering: pixelated;
    }

    /*
     * ═══ Debuff cells (damage-over-time afflictions) ═══
     *
     * The same round cell as a buff, minus the countdown ring: an affliction lasts one to two
     * seconds, where a ring would be an unreadable blur. The --flash blink is the "about to end" signal
     * instead, and it is HUD-only — the inventory shows a still snapshot, and a panel of blinking
     * icons on a frozen screen would read as a fault rather than as urgency.
     */
    /* A horizontal strip of cells — what the affliction row is, on the HUD and in the inventory. */
    .ui-buff-row {
      display: flex;
      align-items: center;
      gap: var(--ui-space-xs);
    }
    .ui-buff--plain {
      background-image: none;
      background: var(--ui-panel-dark);
    }
    .ui-buff--flash {
      animation: ui-debuff-flash 260ms steps(1, end) infinite;
    }
    @keyframes ui-debuff-flash {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0.25; }
    }
    @media (prefers-reduced-motion: reduce) {
      /* Still readable as "ending" without the blink: dimmed rather than animated. */
      .ui-buff--flash { animation: none; opacity: 0.6; }
    }

    /* ═══ Menu (vertical button stack) ═══ */
    .ui-menu {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      /* Dense by design — this is a tactical console, not a web form. */
      gap: clamp(var(--ui-space-xs), 0.8vh, var(--ui-space-sm));
      /* Fill the container it's dropped into, but cap the width against the viewport:
         ~20% of the screen, floored at 160px so labels stay readable on phones, ceilinged
         at 280px so buttons never stretch into ugly banners on a wide monitor. The outer
         min() keeps it inside a very narrow viewport. */
      width: 100%;
      max-width: min(90vw, clamp(160px, 20vw, 280px));
      min-width: 0;
    }

    /* ═══ Settings row (label beside a separate clickable control box) ═══ */
    .ui-settings-row {
      display: flex;
      align-items: center;
      gap: clamp(var(--ui-space-xs), 1vw, var(--ui-space-sm));
      font-family: var(--font-game);
      font-size: clamp(11px, 1.6vw, 17px);
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .ui-settings-row__label {
      font-size: clamp(10px, 1.1vw, 13px);
      color: var(--ui-text-secondary);
      /* One line: a wrapped label makes its row taller than its neighbours and breaks the
         even rhythm of the stack. */
      white-space: nowrap;
      flex: 1 1 auto;
      min-width: 0;
    }
    .ui-settings-row__value {
      font-size: clamp(10px, 1.2vw, 14px);
      color: var(--ui-text-accent-light);
      min-width: clamp(30px, 4vw, 42px);
      text-align: center;
      letter-spacing: 1px;
    }
  `;
  document.head.appendChild(style);
}
