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
  /** The lit top of a window's header strip, which fades down to `panelLight`. */
  windowHeaderLight: '#3a3b31',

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
  /** The face. Hover warms it to olive rather than just lightening it. */
  buttonBg: '#2a2b24',
  buttonHover: '#3c4233',
  /** The raised frame between the outline and the recess; `Light` is its lit top edge. */
  buttonFrame: '#575949',
  buttonFrameLight: '#737562',
  buttonFrameHover: '#80846d',
  /** The dark line sinking the face into the frame. */
  buttonRecess: '#12140e',
  buttonText: '#e6e1bf',
  /** Amber, not green — hover is "brighter and warmer", never a semantic colour. */
  buttonTextHover: '#dcc57a',

  // ═══ Positive / confirm ═══
  green: '#8f9c7d',
  greenBright: '#a7b595',
  greenDark: '#53634d',
  confirmBg: '#263329',
  confirmBgHover: '#334337',
  confirmBorderDark: '#0c110b',
  confirmBorder: '#6e8766',
  /** A confirm button's frame at rest — tinted, but dim enough that the cursor's lit frame reads. */
  confirmFrame: '#3f4c3b',
  confirmFrameLight: '#53634d',
  confirmTextRest: '#8a9e80',
  confirmText: '#a9c79b',

  // ═══ Warning / danger ═══
  red: '#814539',
  redBright: '#966562',
  redDark: '#5d302d',
  dangerBg: '#3e332c',
  dangerBgHover: '#4a3832',
  dangerBorderDark: '#0c0e08',
  dangerBorder: '#734b48',
  /** A danger button's frame at rest — see `confirmFrame`. */
  dangerFrame: '#4a3532',
  dangerFrameLight: '#5d403c',
  dangerTextRest: '#977061',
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
   * Originally sampled row-by-row from the painted bars of the card's old frame art (since
   * retired for a pure-CSS card), not derived from `health` / `damage` — tints of the flatter
   * world-space bar tokens read washed out at this size. Kept separate from `health` / `damage`
   * so the enemy and inventory bars that use those are unaffected. Since desaturated (~40% less
   * saturation, same hues) to sit in the muted palette; the stat icons in `64x64-stat-icons.png`
   * were toned down by the same amount, so retune the two together.
   */
  statBarHpLit: '#833839',
  statBarHp: '#6b2223',
  statBarHpShade: '#572525',
  statBarStamLit: '#506e4c',
  statBarStam: '#385432',
  statBarStamShade: '#435b3d',
  /*
   * The hunger bar's ramp, in the same three-band shape. Amber rather than a third green or red:
   * red is reserved for damage and green for health/stamina (see the semantic-color rule), and a
   * warm ration-tin amber is the one hue left that still sits inside the card's olive palette.
   * Hand-mixed to sit beside the two sampled ramps above rather than sampled itself, because the
   * old frame art never had a third bar to sample from.
   */
  statBarHungerLit: '#92764d',
  statBarHunger: '#6f5431',
  statBarHungerShade: '#58442a',
  /*
   * The damage-flash ramp: the same three HP bands lifted toward white, not white itself. A pure
   * white fill against the near-black frame is the highest contrast on screen and reads as a
   * rendering fault rather than a hit; keeping the hue means the bar still reads as the health
   * bar mid-flash.
   */
  statBarHpFlashLit: '#cc7370',
  statBarHpFlash: '#b65956',
  statBarHpFlashShade: '#8b5350',

  /*
   * ═══ Inventory grid ═══
   * Its own hierarchy, deliberately darker than any panel, so the grid reads as a
   * physically recessed matrix: recess < empty cell < occupied cell < hover < selected.
   * There is no outer-background or cell-border token because the slot sheet
   * (`hud/16x16-inventory-slots.png`) draws both — these are only the fills behind it.
   */
  inventoryRecess: '#101610',
  inventoryCellEmpty: '#20241e',
  inventoryCell: '#292b24',
  inventoryCellHover: '#3f4438',
  inventoryCellSelected: '#535947',

  /*
   * ═══ Radar ═══
   * The hostile contact on the minimap's radar mode. A deeper, more saturated red than `damage`,
   * because a blip is a few pixels across over busy terrain — and still semantic: red is the
   * threat. Two tones: the fill, and a darker hairline edge around it.
   */
  radarBlipHostile: '#c42412',
  radarBlipHostileEdge: '#8c190c',

  /*
   * ═══ Minimap ═══
   * `minimapNoData` is the one flat fill for "nothing to show here": off the edge of the map,
   * a transparent pixel, and a solid building footprint. Deliberately the same gray for all
   * three — a building reads as "can't go there", which is what off-map means too. Olive-tinted
   * and mid-value so it sits apart from both the green terrain and the near-black perimeter wall.
   * Hostile blips reuse `radarBlipHostile`.
   */
  minimapNoData: '#56584e',
  /**
   * The player's square on both maps: a light sage fill inside a darker edge, the same two-tone
   * build as a blip. Green because the player is the "safe" mark (see the semantic-color rule).
   */
  mapPlayerMark: '#a9c79b',
  mapPlayerMarkEdge: '#7c9a6e',

  /*
   * ═══ Bunker chrome ═══
   * The stepped, riveted plate-metal look of every `.ui-bunker` surface — see BunkerStyles.ts.
   * Additions only: the legacy chrome above still dresses the inventory and the HUDs.
   */
  /** A window's frame plate, lit top-left and shaded bottom-right. */
  metal: '#4a4c40',
  metalLight: '#6a6d5a',
  metalShade: '#33352b',
  /** Corrosion. Decorative only — never a semantic colour. The UI texture PNGs carry the same ramp. */
  rust: '#7a5236',
  rustDark: '#58442a',
  /** Title-plate rims, the slider fill, the hazard band. Warm, but not a warning. */
  brass: '#92764d',
  brassLight: '#b59a64',
  brassShade: '#5c5640',
  /** The Back button: a cooler bare-steel plate, so a retreat reads without borrowing red. */
  steel: '#3a3f3c',
  steelLight: '#5c6560',
  steelFrame: '#474e4a',
  steelShade: '#2a2f2c',
  steelHover: '#485049',
  steelFrameHover: '#7c8780',
  /** The one-art-pixel dark line under each face's top edge, per surface and state. */
  buttonFaceShade: '#1f201a',
  buttonHoverShade: '#2f3428',
  buttonPressed: '#1d1e19',
  buttonFrameHot: '#666955',
  confirmFaceShade: '#1b241d',
  confirmFrameShade: '#2a3328',
  dangerFaceShade: '#2c241f',
  dangerFrameShade: '#33241f',
  steelFaceShade: '#262a28',
  panelShade: '#1d1e18',
  panelDarkShade: '#141914',
  insetShade: '#2c2d25',
  rowActive: '#22281f',
  thumbHover: '#6a6d58',
  /** A disabled plate goes dead — a flat face and a dim label, never opacity. */
  disabledFace: '#1e1f1a',
  disabledText: '#50523f',
  /** Screen dims, darkest last. Alpha in the hex so every dim is still a token. */
  dimOverlay: '#0a0f0980',
  dimModal: '#0a0f099e',
  dimPause: '#0a0f09bd',
  dimDeath: '#300e0ca8',
  /** The drop line under YOU DIED. */
  deathTitleShadow: '#2c1210',
};

/*
 * ═══ UI scale — the one knob every DOM size hangs off ═══
 *
 * Every size in the interface — type, controls, cells, padding, the edge gap — is authored in
 * **UI units (u)**: CSS px at a 720px-tall reference screen. One unit is `--ui-u` on screen,
 * which is `uiScale()` px. Write sizes through `uiPx(n)` (CSS) or `uiPxValue(n)` (JS, a number)
 * and never as a bare px literal, so a new component scales with no media query of its own.
 *
 * **One global knob: `UI_SCALE_MULTIPLIER`.** Every DOM size is multiplied by it, so making the
 * whole interface bigger or smaller relative to the game is a one-number edit — nothing else needs
 * touching, and `uiScale.test.ts` is the table that changes with it.
 *
 * **The scale is stepped, not fluid** — the same decision `ViewportSystem` makes for the world
 * zoom. A smooth `clamp(…vh…)` lands text on a different fractional size at nearly every
 * viewport, and DotGothic16 is a pixel-grid face: glyphs are crisp at 16px multiples. So the
 * scale is `effectiveHeight / 720 × UI_SCALE_MULTIPLIER`, snapped *down* to a quarter step and
 * clamped to `UI_SCALE_MIN`…`UI_SCALE_MAX`. Two things fall out of that:
 *
 * - **Body text (16u) is on the font's grid at every integer step** — 16px at scale 1, 32px at 2,
 *   48px at 3 — and in between it is a quarter-grid size. Chromium hints those to clean
 *   whole-pixel strokes (thinner rather than blurred — see `.dev/screenshots/ratio/font/`), which
 *   is the trade taken for body text sized to the screen rather than to the font's grid.
 * - **Pixel art lands on whole pixels where it needs to.** Every step is a multiple of 0.25, so
 *   `uiPx(4)` is an integer at every step and the slot ring's 16-px art grid (`--ui-slot-art`) is
 *   always crisp. `--ui-line` — every hairline border — is `floor(scale)` px, at least 1, so it
 *   thickens only at whole multiples rather than smearing across two pixels.
 *
 * `effectiveHeight` is `min(innerHeight, innerWidth × 3/4)`: landscape screens are sized by
 * their height, and a window narrower than 4:3 is sized as if it were 4:3, so it steps down
 * rather than overflowing sideways. Phones floor at 0.75 — their real density is 2–3× and a
 * thumb needs the bigger target anyway (`ref-inventory-ui-2.png` puts cells at ~12% of height).
 *
 * At `UI_SCALE_MULTIPLIER = 1.25` (a step every 144px of height above 576):
 *
 * | screen | scale | body text | slot cell |
 * |---|---|---|---|
 * | phones (844×390, 932×430) | 0.75 | 12px | 48px |
 * | 1280×720, 1024×768, 1366×768 | 1.25 | 20px | 80px |
 * | 1440×900 | 1.5 | 24px | 96px |
 * | **1920×1080** | 1.75 | 28px | 112px |
 * | 2142×1366 | 2.25 | 36px | 144px |
 * | 2560×1440 | 2.5 | 40px | 160px |
 * | 3840×2160 | 3.75 | 60px | 240px |
 *
 * JS that lays things out by number (`ItemTooltip`'s placement, the minimap's blips) reads
 * `uiScale()` and re-reads on `onUiScaleChange`, so CSS and JS can never disagree: the CSS
 * variables are written *from* the same function, on the same resize.
 */

/** The reference screen height (CSS px) at which, before the multiplier, one UI unit is one px. */
export const UI_SCALE_REFERENCE_HEIGHT_PX = 720;

/**
 * **The global UI size knob.** Raise it and every HUD element, menu, tooltip and line of text
 * grows together, relative to the game world; lower it to shrink them. 1 sizes the UI for a
 * 720px-tall screen at scale 1; 1.25 is 25% bigger than that everywhere above the phone floor.
 */
export const UI_SCALE_MULTIPLIER = 1.25;

/** The smallest scale — phones — and the largest. */
export const UI_SCALE_MIN = 0.75;
export const UI_SCALE_MAX = 4;

/** Every scale is a whole multiple of this, which is what keeps `uiPx(4)` an integer. */
export const UI_SCALE_QUANTUM = 0.25;

/** The narrowest aspect the layout is designed for. Narrower windows are sized as if 4:3. */
const UI_MIN_ASPECT = 4 / 3;

/** The scale for a viewport of `width` × `height` CSS px. Pure, so tests can pin the steps. */
export function uiScaleFor(width: number, height: number): number {
  const effective = Math.min(height, width / UI_MIN_ASPECT);
  const ideal = (effective / UI_SCALE_REFERENCE_HEIGHT_PX) * UI_SCALE_MULTIPLIER;
  const snapped = Math.floor(ideal / UI_SCALE_QUANTUM) * UI_SCALE_QUANTUM;
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, snapped));
}

/** Hairline width at `scale`: whole pixels only, and never thinner than one. */
export function uiLineFor(scale: number): number {
  return Math.max(1, Math.floor(scale));
}

/**
 * One pixel of the bunker chrome's art (`--ui-art`) at `scale`: about 2u, but always whole screen
 * pixels, so frames, rivets and textures never smear — the frame weight steps at half-scale steps
 * instead of tracking the unit exactly. See BunkerStyles.ts.
 */
export function uiArtFor(scale: number): number {
  return Math.max(1, Math.floor(scale * 2));
}

let currentScale = 1;
const scaleListeners: Array<(scale: number) => void> = [];

/** The live UI scale (CSS px per UI unit). */
export function uiScale(): number {
  return currentScale;
}

/** `n` UI units in CSS px at the live scale — for JS that positions by number. */
export function uiPxValue(n: number): number {
  return n * currentScale;
}

/** `n` UI units as a CSS length that follows the live scale. */
export function uiPx(n: number): string {
  return `calc(var(--ui-u) * ${n})`;
}

/** Called after the scale changes step (not on every resize). */
export function onUiScaleChange(listener: (scale: number) => void) {
  scaleListeners.push(listener);
}

/**
 * Recomputes the scale from the window and writes it to `:root`. Runs once from
 * `injectSharedUIStyles()` — which every screen and HUD calls before building DOM — and then on
 * every resize; listeners only hear about a change of step.
 */
function applyUiScale() {
  const scale = uiScaleFor(window.innerWidth, window.innerHeight);
  const root = document.documentElement.style;
  root.setProperty('--ui-scale', String(scale));
  root.setProperty('--ui-line', `${uiLineFor(scale)}px`);
  root.setProperty('--ui-art', `${uiArtFor(scale)}px`);
  if (scale === currentScale) return;
  currentScale = scale;
  for (const listener of scaleListeners) listener(scale);
}

/**
 * The type scale, in UI units — five sizes and no others. Emitted as `--ui-font-*`.
 * At 1080p (scale 1.75): 21 / 28 / 35 / 42 / 84px (1.9% / 2.6% / 3.2% / 3.9% / 7.8% of height).
 */
export const UI_TYPE = {
  /** Metadata that must not compete: stack counts' slot numbers, timers, version strings. */
  caption: 12,
  /** Everything read as prose or a label: buttons, tooltips, dialog, hints, settings. */
  body: 16,
  /** A section's own heading, a tooltip's item name. */
  heading: 20,
  /** A screen's title (PAUSED, SETTINGS). */
  title: 24,
  /** The one-word banner (YOU DIED). */
  display: 48,
};

/**
 * Control and cell sizes, in UI units. Emitted as `--ui-size-*` (camelCase → kebab). These are
 * the sizes two or more surfaces must agree on; a size only one surface uses stays in it, written
 * through `uiPx()`.
 */
export const UI_SIZE = {
  /** A menu button's height: 63px at 1080p, ~6% of height (`ref-game-ui-1.jpeg` is ~5%). */
  button: 36,
  /** The dense row button (confirm popups, OK/CANCEL). */
  buttonSmall: 28,
  /** The square settings toggle. */
  buttonMini: 24,
  /** The vertical menu stack's maximum width. */
  menuWidth: 256,
  /**
   * Key badges. Every cap sits beside a body-size label (the hint strip, the inventory's action
   * popup, the Q/E tab keys), so the box is sized against that label — a 16u cap read as a speck
   * next to its own text. The letter stays caption size so it has room inside the border.
   */
  keycap: 28,
  keycapSmall: 24,
  iconBox: 40,
  iconBoxSmall: 32,
  /** A status (buff/debuff) cell where a surface doesn't stretch it. */
  buff: 24,
};

/**
 * The spacing scale — a 4u base, emitted as `--ui-space-xs` … `--ui-space-xl` beside the
 * colour tokens. Padding, gaps, and margins in the shared component classes come from here
 * so the whole console keeps one rhythm instead of ~115 independently-chosen px values.
 *
 * Deliberately narrow, and deliberately *only* for spacing. A control's own size (`UI_SIZE`), a
 * `letter-spacing`, a border width (`--ui-line`), and a `pixelCorners()` chamfer are not spacing
 * and must not be expressed in these steps.
 */
export const UI_SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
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
/** The grid tile's path — BunkerStyles lays it at art-pixel scale rather than `TILE_PX`. */
export const UI_BG_TILE_SRC = '/sprites/hud/military-grid-tile.png';
export const UI_BG_TILE = `url(${UI_BG_TILE_SRC}) repeat`;

/** The `background-size` / `image-rendering` pair that must accompany `UI_BG_TILE`. */
export const UI_BG_TILE_PROPS = `
      background-size: ${TILE_PX}px ${TILE_PX}px;
      image-rendering: pixelated;`;

/** `bgDeep` → `--ui-bg-deep`. */
function cssVarName(key: string): string {
  return `--ui-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** `buttonSmall` → `button-small`. */
function kebab(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * The `:root` block, generated from UI_THEME, the size tables, and UI_SPACE so there is only
 * ever one list of hexes and one list of each kind of size. `--ui-scale` and `--ui-line` are not
 * here: they are live values, written by `applyUiScale()`.
 */
function themeVariablesCss(): string {
  const lines = [
    ...Object.entries(UI_THEME).map(([key, value]) => `      ${cssVarName(key)}: ${value};`),
    `      --ui-u: calc(var(--ui-scale, 1) * 1px);`,
    `      --ui-line-2: calc(var(--ui-line, 1px) * 2);`,
    `      --ui-slot-art: ${uiPx(4)};`,
    ...Object.entries(UI_TYPE).map(([key, value]) => `      --ui-font-${key}: ${uiPx(value)};`),
    ...Object.entries(UI_SIZE).map(([key, value]) => `      --ui-size-${kebab(key)}: ${uiPx(value)};`),
    ...Object.entries(UI_SPACE).map(([key, value]) => `      --ui-space-${key}: ${uiPx(value)};`),
  ];
  return `    :root {\n${lines.join('\n')}\n    }`;
}

/**
 * Chamfered "pixel" corners — the hard 45° step that replaces `border-radius` throughout.
 * `size` is the bite taken out of each corner, in UI units — 3 for small controls, 5 for normal
 * ones, 7 for large panels — so the ratio holds as the UI scales. Pass `fixed` for a chamfer on
 * something that doesn't scale (the map frames, whose bezels are fixed px).
 */
export function pixelCorners(size: number, fixed = false): string {
  const s = fixed ? `${size}px` : uiPx(size);
  const rest = `calc(100% - ${s})`;
  return `polygon(${s} 0, ${rest} 0, 100% ${s}, 100% ${rest}, ${rest} 100%, ${s} 100%, 0 ${rest}, 0 ${s})`;
}

/**
 * The two sizes of `.ui-map-frame`. COMPACT is the minimap's 6px bezel with N/E/S/W ticks;
 * LARGE is the full-screen map's thicker bezel with corner rivets.
 */
export enum MapFrameSize {
  COMPACT = '',
  LARGE = 'ui-map-frame--large',
}

/** Bezel thickness from the frame's outer edge to its screen, per size — hosts lay out by it. */
export const MAP_FRAME_INSET_PX: Record<MapFrameSize, number> = {
  [MapFrameSize.COMPACT]: 6,
  [MapFrameSize.LARGE]: 10,
};

/**
 * The CSS for one size of map frame. Every layer is its own chamfered polygon rather than a
 * `border` plus an inset shadow, because `clip-path` cuts a border off at the corner and leaves
 * the 45° edge bare — nesting clipped layers is what carries each line round the chamfer.
 *
 * Outside in: a 2px dark rim (the element itself), a 1px bevel line lit top-left and shaded
 * bottom-right (`::before`), the panel band (`::after`, which also carries the ticks or rivets),
 * and the screen, recessed by a 1px black line with a second dark line along its top-left edge.
 */
function mapFrameCss(size: MapFrameSize, chamfer: number, studs: string): string {
  const sel = size ? `.ui-map-frame.${size}` : '.ui-map-frame';
  const inset = MAP_FRAME_INSET_PX[size];
  return `
    ${sel} {
      background: var(--ui-border-dark);
      clip-path: ${pixelCorners(chamfer, true)};
    }
    ${sel}::before {
      content: '';
      position: absolute;
      inset: 2px;
      clip-path: ${pixelCorners(chamfer - 1, true)};
      background: linear-gradient(135deg, var(--ui-border-highlight), var(--ui-border) 40%, var(--ui-border-dark));
    }
    ${sel}::after {
      content: '';
      position: absolute;
      inset: 3px;
      clip-path: ${pixelCorners(chamfer - 1, true)};
      background: ${studs}, linear-gradient(180deg, var(--ui-panel-light), var(--ui-panel));
    }
    ${sel} > .ui-map-frame__screen {
      position: absolute;
      inset: ${inset}px;
      z-index: 1;
      overflow: hidden;
      clip-path: ${pixelCorners(Math.max(2, chamfer - 3), true)};
    }`;
}

/** `#rrggbb` → the three 0–1 channels an SVG colour matrix takes. */
function hexChannels(hex: string): string {
  return [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
}

/**
 * A tiling speckle of `color`, generated as an SVG `feTurbulence` data URI so no texture is
 * shipped. The noise's red channel drives alpha through `alpha = gain·R + bias`: a steep gain
 * with a negative bias keeps only the noise's peaks, so the result is sparse blotches rather
 * than an even haze. `freq` sets blotch size; `seed` keeps stacked layers from lining up.
 * Drawn at 1 SVG px per `--ui-line`, so a speck is always a whole screen pixel.
 */
function grain(color: string, freq: number, gain: number, bias: number, seed: number): string {
  const rgb = hexChannels(color).split(' ');
  const matrix = `0 0 0 0 ${rgb[0]} 0 0 0 0 ${rgb[1]} 0 0 0 0 ${rgb[2]} ${gain} 0 0 0 ${bias}`;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${GRAIN_PX}' height='${GRAIN_PX}'>` +
    `<filter id='g' x='0' y='0'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='${seed}' stitchTiles='stitch'/>` +
    `<feColorMatrix values='${matrix}'/></filter><rect width='100%' height='100%' filter='url(%23g)'/></svg>`;
  const size = `calc(var(--ui-line) * ${GRAIN_PX})`;
  return `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E')}") 0 0 / ${size} ${size} repeat`;
}

/** The grain tile's side in SVG px — large enough that the repeat doesn't read. */
const GRAIN_PX = 96;

/**
 * The worn-metal textures a bevel can wear — dark pitting plus a few lighter scuffs, so a surface
 * isn't one flat colour. Each is a list of background layers; `bevelCss` takes one per layer.
 * FULL is for big chrome (window and inventory frames); LIGHT for controls, where the label must
 * stay the loudest thing on the face.
 */
export const FRAME_GRAIN_FULL = [
  grain(UI_THEME.borderDark, 0.06, 1.5, -0.72, 3),
  grain(UI_THEME.borderDark, 0.7, 2.6, -1.5, 11),
  grain(UI_THEME.cornerMark, 0.55, 2.4, -1.55, 7),
];
const FRAME_GRAIN_LIGHT = [
  grain(UI_THEME.borderDark, 0.06, 1.0, -0.52, 3),
  grain(UI_THEME.borderDark, 0.7, 1.8, -1.2, 11),
  grain(UI_THEME.cornerMark, 0.55, 1.6, -1.15, 7),
];
const FACE_GRAIN_LIGHT = [
  grain(UI_THEME.borderDark, 0.8, 1.2, -0.78, 13),
  grain(UI_THEME.cornerMark, 0.6, 1.0, -0.74, 17),
];

/** The light face grain as one background value, for chrome that isn't a bevel (tab chips). */
export const UI_GRAIN = FACE_GRAIN_LIGHT.join(', ');

/** What a bevel's frame and face wear — see {@link bevelCss}. */
export interface BevelTexture {
  /** Grain over the frame. Default none. */
  frame?: string[];
  /** Grain over the face. Default none. */
  face?: string[];
  /** Lays the grid tile over the face, for panel-sized surfaces that keep the backdrop's look. */
  tiled?: boolean;
}

/**
 * The layered bevel shared by `.ui-btn`, `.ui-window` and `.ui-inset` — three nested chamfered layers, the
 * same trick as `.ui-map-frame`, because clip-path cuts a border off at the corner and leaves
 * the 45° edge bare. Outside in:
 *   1. the element itself: a 1-line dark outline (`--bevel-outline`);
 *   2. `::before` — the raised frame, lit along the top (`--bevel-frame-top` → `--bevel-frame`,
 *      fading by `--bevel-light-stop`);
 *   3. `::after` — a dark recess (`--bevel-recess`, `--bevel-recess-w` thick) as its padding box
 *      around the face (`--bevel-face`) as its content box.
 * `texture` picks the grain each wears (see FRAME_GRAIN_FULL etc.) and whether the face is tiled.
 * Both pseudos sit at z-index -1 inside the element's own stacking context, so content paints
 * above them. The host sets the vars; `chamfer` is the outer bite in UI units.
 */
export function bevelCss(sel: string, chamfer: number, texture: BevelTexture = {}): string {
  const frameLayers = (texture.frame ?? []).map((l) => `${l}, `).join('');
  const faceLayers = [
    ...(texture.tiled ? [`${UI_BG_TILE} 0 0 / ${TILE_PX}px ${TILE_PX}px`] : []),
    ...(texture.face ?? []),
    'linear-gradient(var(--bevel-face), var(--bevel-face))',
  ];
  return `
    ${sel} {
      position: relative;
      isolation: isolate;
      background: var(--bevel-outline);
      /* A square bevel skips the host clip, so children may hang past its edge (the inventory's
         capacity badge); the pseudos are still clipped to their own layers. */
      ${chamfer ? `clip-path: ${pixelCorners(chamfer)};` : ''}
    }
    ${sel}::before,
    ${sel}::after {
      content: '';
      position: absolute;
      z-index: -1;
      pointer-events: none;
    }
    ${sel}::before {
      inset: var(--ui-line);
      clip-path: ${pixelCorners(Math.max(0, chamfer - 0.5))};
      background: ${frameLayers}linear-gradient(180deg, var(--bevel-frame-top), var(--bevel-frame) var(--bevel-light-stop, 45%));
    }
    ${sel}::after {
      inset: calc(var(--ui-line) + var(--bevel-frame-w));
      padding: var(--bevel-recess-w, var(--ui-line-2));
      box-sizing: border-box;
      clip-path: ${pixelCorners(chamfer ? Math.max(1.5, chamfer - 2) : 0)};
      background: ${faceLayers.join(', ')}, var(--bevel-recess);
      background-clip: ${'content-box, '.repeat(faceLayers.length)}padding-box;
      background-origin: content-box;
      image-rendering: pixelated;
    }`;
}

/** A flat, hard-edged rectangle as a background layer — the building block of ticks and rivets. */
function solid(color: string, x: string, y: string, w: number, h: number): string {
  return `linear-gradient(${color}, ${color}) ${x} ${y} / ${w}px ${h}px no-repeat`;
}

/** The map frame component — see `mapFrameCss`. Hosts position `.ui-map-frame` themselves. */
function mapFrameStyles(): string {
  // COMPACT: a 3px band carries a short lit tick centred on each edge — a compass, so north is
  // legible on a map that never rotates.
  const tick = 'var(--ui-text-dim)';
  const compactTicks = [
    solid(tick, '50%', '1px', 8, 1),
    solid(tick, '50%', 'calc(100% - 1px)', 8, 1),
    solid(tick, '1px', '50%', 1, 8),
    solid(tick, 'calc(100% - 1px)', '50%', 1, 8),
  ].join(', ');
  // LARGE: a 7px band with a 3px rivet near each end of the top and bottom runs, clear of the
  // chamfer — pixel hardware, not decoration that floats.
  const rivet = 'var(--ui-border-highlight)';
  const largeRivets = [
    solid(rivet, '18px', '2px', 3, 3),
    solid(rivet, 'calc(100% - 18px)', '2px', 3, 3),
    solid(rivet, '18px', 'calc(100% - 2px)', 3, 3),
    solid(rivet, 'calc(100% - 18px)', 'calc(100% - 2px)', 3, 3),
  ].join(', ');
  return `
    ${mapFrameCss(MapFrameSize.COMPACT, 6, compactTicks)}
    ${mapFrameCss(MapFrameSize.LARGE, 10, largeRivets)}
    /* Drawn over the screen's content, so the recess reads whatever the map paints. */
    .ui-map-frame__screen::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      box-shadow:
        inset 0 0 0 1px var(--ui-bg-black),
        inset 1px 1px 0 1px var(--ui-border-dark);
    }`;
}

/** Semantic flavour of a menu button. Empty string is the plain olive default. */
export enum ButtonVariant {
  PRIMARY = '',
  CONFIRM = 'ui-btn--confirm',
  /** Destructive or exiting: Quit, Clear Data, Cancel. */
  DANGER = 'ui-btn--danger',
  /** A retreat to the previous screen. Drawn only by the bunker chrome (steel plate + chevron). */
  BACK = 'ui-btn--back',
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
  // The letter gets its own element so the cap-height trim below has a box to apply to.
  return `<span class="${classes}"><span class="ui-keycap__glyph">${getKeyForAction(action)}</span></span>`;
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
 * - `:root` — every `UI_THEME` token as a `--ui-*` custom property; the scale unit `--ui-u`, the
 *   slot art pixel `--ui-slot-art`, and `--ui-line-2`; and every `UI_TYPE` / `UI_SIZE` / `UI_SPACE`
 *   entry as `--ui-font-*` / `--ui-size-*` / `--ui-space-*`. Prefer them in CSS over a literal
 *   hex or px. (`--ui-scale` and `--ui-line` are set live on `<html>` by `applyUiScale()`.)
 * - `.pixel-corners`, `--small`, `--large` — the chamfer utility, on its own so any element
 *   can take it without inheriting a whole component's styling.
 *
 * ### Surfaces
 * - `.ui-section` — a top-level region of the console (menu, map, armor, inventory).
 *   Deliberately *not* a floating card: structure comes from its borders, and sections are
 *   meant to read as connected panels of one machine.
 * - `.ui-panel` — tiled-texture background container (full-screen backdrop for a screen).
 * - `.ui-window` + `__header` / `__title` / `__body` — a framed console panel; a menu screen's box.
 * - `.ui-panel--solid` / `--inner` — solid containers with layered borders.
 * - `.ui-panel--nested` + `.ui-panel-title` / `.ui-panel-content` — the darker, more
 *   strongly bordered box used *inside* a section (objective, legend, item specs, help).
 * - `.ui-icon-box` (+ `--small`) — recessed square that holds an icon.
 * - `.ui-help-box` — small informational rectangle (navigation help).
 *
 * ### Controls
 * - `.ui-btn` — the one button. Dark outline, raised taupe frame lit along the top, dark
 *   recess, charcoal face; chamfered corners, uppercase cream text. Hover warms the face to
 *   olive and the label to amber — *brighter*, never glowing.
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
 * - `.ui-inset` — the quiet bevel for list rows and cards.
 * - `.ui-settings-row` — an inset strip: label, then `__controls` in a recessed well.
 * - `.ui-meter` + `.ui-meter__fill` — recessed track with a status-colored fill (health,
 *   armor durability). Set `--value` as a percentage.
 * - `.ui-buff--debuff` / `--flash` — the same cell for a damage-over-time affliction: always
 *   full, a shared danger-red border, and a blink once it is nearly over. See BuffIcons.ts.
 * - `.ui-status-row` + `__group` (+ `--meter-aligned`) — the strip of status cells, buffs then
 *   afflictions, built by StatHUD from BuffIcons.ts's cells.
 * - `.ui-stat-meter` + `__icon` / `__bar` / `__fill` / `__ticks` — the player's icon-and-segmented-
 *   bar meters (health, food, stamina), from `statMeterHtml()` in StatMeter.ts. Scale with
 *   `--meter-u`; flash with `__bar--damage-flash` / `--heal-flash` / `--exhaust-flash`.
 * - `.ui-buff` + `.ui-buff__body` / `__fill` / `__icon` — a timed power-up as a chamfered square
 *   in its def's colors, its fill draining from the top as it runs out. Built through BuffIcons.ts
 *   rather than by hand; drawn by the stat card's status row.
 *
 * Every metric in these classes — type, control size, padding, chamfer, hairline — is a UI-scale
 * token (`--ui-font-*`, `--ui-size-*`, `--ui-space-*`, `uiPx()`, `--ui-line`), so every screen
 * scales from phone to 4K with no per-screen media query. See "UI scale" at the top of this file.
 * Override sizes locally only if a screen genuinely needs different proportions, and then still
 * in UI units.
 *
 * Transitions are deliberately 80ms and limited to color: this is a physical console, so
 * it responds immediately. No glow, no blur, no glassmorphism, no soft floating cards.
 */
/**
 * Stat-meter geometry, in units of `--meter-u` (one CSS px unless a surface scales it — the stat
 * card does, by its `METER_SCALE`). Each bar's height **includes** its 1px outline on both edges,
 * so the lit fill inside is two less. Health and food match: they're the two meters you manage,
 * and tall enough to carry the stat card's `160/420` values text. Stamina is thinner because it's
 * a moment-to-moment readout that refills on its own.
 */
const METER_ICON_U = 16;
/**
 * How far the icon overlaps the start of its bar, so the bar reads as coming *out of* the icon
 * rather than sitting beside it. Half the icon, so each bar starts under its icon's middle.
 */
const METER_ICON_OVERLAP_U = 8;
const METER_BAR_U = { hp: 12, hunger: 12, stam: 8 };

/** A length of `n` meter units. */
function meterU(n: number): string {
  return `calc(var(--meter-u, var(--ui-u)) * ${n})`;
}

/**
 * The hard-stop lit fill for one stat-bar palette: a dark top edge, a bright strip across the
 * upper half, the base below it, and a dark bottom edge — the light reads as coming from above,
 * which is what makes a flat bar look like a physical one. Hard stops (each color repeated at both
 * ends of its band) so these are four flat bands, not a blend: a gradient that actually
 * interpolates reads as glossy modern UI rather than pixel art.
 */
function statBarFill(name: string): string {
  return `linear-gradient(
        to bottom,
        var(--ui-stat-bar-${name}-shade) 0%, var(--ui-stat-bar-${name}-shade) 17%,
        var(--ui-stat-bar-${name}-lit) 17%, var(--ui-stat-bar-${name}-lit) 50%,
        var(--ui-stat-bar-${name}) 50%, var(--ui-stat-bar-${name}) 93%,
        var(--ui-stat-bar-${name}-shade) 93%, var(--ui-stat-bar-${name}-shade) 100%
      )`;
}

export function injectSharedUIStyles() {
  if (injected) return;
  injected = true;

  // Before any DOM is built, so the first layout is already at the right step.
  applyUiScale();
  window.addEventListener('resize', applyUiScale);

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

    /* ═══ Button (one visual language, three semantic variants, two sizes) ═══
       Drawn by bevelCss(); variants and states only swap its --bevel-* vars. */
    .ui-btn {
      --bevel-outline: var(--ui-border-dark);
      --bevel-frame-top: var(--ui-button-frame-light);
      --bevel-frame: var(--ui-button-frame);
      --bevel-recess: var(--ui-button-recess);
      --bevel-face: var(--ui-button-bg);
      --bevel-frame-w: calc(var(--ui-line) * 4);
      /* Every metric is a UI-scale token, so one rule covers phone → 4K on every screen. */
      min-height: var(--ui-size-button);
      padding: var(--ui-space-sm) var(--ui-space-xl);
      color: var(--ui-button-text);
      border: 0;
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      letter-spacing: 0.02em;
      text-transform: uppercase;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      /* Backstop for buttons stretched by a parent outside .ui-menu. */
      max-width: min(90vw, ${uiPx(320)});
      cursor: pointer;
      transition: color 80ms linear;
    }
${bevelCss('.ui-btn', 4, { frame: FRAME_GRAIN_LIGHT, face: FACE_GRAIN_LIGHT })}
    /* Hover and the keyboard cursor are the same state: the face warms to olive and the label
       to amber. Not neon — there is deliberately no glow or outline here. */
    .ui-btn:hover,
    .ui-btn--active {
      --bevel-face: var(--ui-button-hover);
      --bevel-frame-top: var(--ui-button-frame-hover);
      color: var(--ui-button-text-hover);
    }
    /*
     * A physical key press, kept to a single pixel of travel.
     *
     * :active only ever covers the *mouse*, and this game is driven from the keyboard — so
     * MenuNavigation applies .ui-btn--pressed for a few frames on the confirm key and both
     * states share one rule. Instantaneous by design (no transition on transform), which is
     * also why it needs no prefers-reduced-motion guard. The frame loses its top light, so
     * the button reads as pushed in.
     */
    .ui-btn:active,
    .ui-btn--pressed {
      transform: translateY(var(--ui-line));
      --bevel-frame-top: var(--bevel-frame);
    }
    .ui-btn:focus-visible {
      outline: none;
      --bevel-frame-top: var(--ui-text-accent);
      --bevel-frame: var(--ui-text-accent);
    }

    /* ═══ Confirm (positive — muted green) ═══
       At rest the tint is held back — dim frame, muted label — so the cursor's step up to the
       lit frame and bright label is as visible as on a plain button. */
    .ui-btn--confirm {
      --bevel-outline: var(--ui-confirm-border-dark);
      --bevel-frame-top: var(--ui-confirm-frame-light);
      --bevel-frame: var(--ui-confirm-frame);
      --bevel-face: var(--ui-confirm-bg);
      color: var(--ui-confirm-text-rest);
    }
    .ui-btn--confirm:hover,
    .ui-btn--confirm.ui-btn--active {
      --bevel-frame-top: var(--ui-green-bright);
      --bevel-frame: var(--ui-confirm-border);
      --bevel-face: var(--ui-confirm-bg-hover);
      color: var(--ui-green-bright);
    }

    /* ═══ Danger (cancel / back / exit / destructive — muted red) ═══
       Every "back" in this game is a retreat, and the palette reserves red for exactly
       that — so there is no separate "secondary" button, only this one. */
    .ui-btn--danger {
      --bevel-outline: var(--ui-danger-border-dark);
      --bevel-frame-top: var(--ui-danger-frame-light);
      --bevel-frame: var(--ui-danger-frame);
      --bevel-face: var(--ui-danger-bg);
      color: var(--ui-danger-text-rest);
    }
    .ui-btn--danger:hover,
    .ui-btn--danger.ui-btn--active {
      --bevel-frame-top: var(--ui-red-bright);
      --bevel-frame: var(--ui-danger-border);
      --bevel-face: var(--ui-danger-bg-hover);
      color: var(--ui-danger-text-hover);
    }

    /* ═══ Small button (same language, tighter metrics) ═══ */
    .ui-btn--small {
      --bevel-frame-w: calc(var(--ui-line) * 3);
      min-height: var(--ui-size-button-small);
      padding: 0 var(--ui-space-md);
      font-size: var(--ui-font-body);
      clip-path: ${pixelCorners(3)};
    }
    .ui-btn--small::before { clip-path: ${pixelCorners(2.5)}; }
    .ui-btn--small::after  { clip-path: ${pixelCorners(1.5)}; }

    /* ═══ Disabled (visible but inactive) ═══ */
    .ui-btn--disabled,
    .ui-btn--disabled:hover,
    .ui-btn--disabled.ui-btn--active {
      --bevel-outline: var(--ui-border-dark);
      --bevel-frame-top: var(--ui-button-frame);
      --bevel-frame: var(--ui-button-frame);
      --bevel-face: var(--ui-button-bg);
      color: var(--ui-text-dim);
      opacity: 0.45;
      filter: grayscale(0.3);
      cursor: not-allowed;
      transform: none;
    }

    /* ═══ MiniButton (settings +/- and toggles) ═══ */
    .ui-btn--mini {
      --bevel-frame-w: var(--ui-line);
      width: var(--ui-size-button-mini);
      height: var(--ui-size-button-mini);
      min-width: unset;
      min-height: unset;
      padding: 0;
      font-size: var(--ui-font-body);
      line-height: 1;
      letter-spacing: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      /* Deliberately NOT chamfered, unlike every other .ui-btn size. At its small square the
         three cut corners are a quarter of each edge, so the notches read as the cursor's
         four corner marks rather than as a bevel — see .ui-corner-marks. A plain square
         keeps the chamfer language for controls big enough to carry it. */
      clip-path: none;
    }
    .ui-btn--mini::before,
    .ui-btn--mini::after {
      clip-path: none;
    }
    .ui-btn--mini::after {
      padding: var(--ui-line);
    }
    /* Toggled on reads as a confirmed/active state, so it borrows the green. */
    .ui-btn--mini.on {
      --bevel-frame-top: var(--ui-green);
      --bevel-frame: var(--ui-confirm-border);
      --bevel-face: var(--ui-confirm-bg);
      color: var(--ui-confirm-text);
    }
    /*
     * The cursor on a mini, in place of the corner marks a full menu entry gets.
     *
     * A mini is too small to hang a bracket frame off — at that size the four marks close up into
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
      outline: var(--ui-line-2) solid var(--ui-corner-mark);
      outline-offset: var(--ui-line);
    }
    .ui-btn--mini.on:hover,
    .ui-btn--mini.on.ui-btn--active {
      --bevel-frame-top: var(--ui-green-bright);
      --bevel-face: var(--ui-confirm-bg-hover);
      color: var(--ui-green-bright);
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
      inset: var(--corner-inset, ${uiPx(-3)});
      pointer-events: none;
      background:
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top left / var(--corner-arm, ${uiPx(8)}) var(--ui-line-2) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top right / var(--corner-arm, ${uiPx(8)}) var(--ui-line-2) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom left / var(--corner-arm, ${uiPx(8)}) var(--ui-line-2) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom right / var(--corner-arm, ${uiPx(8)}) var(--ui-line-2) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top left / var(--ui-line-2) var(--corner-arm, ${uiPx(8)}) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) top right / var(--ui-line-2) var(--corner-arm, ${uiPx(8)}) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom left / var(--ui-line-2) var(--corner-arm, ${uiPx(8)}) no-repeat,
        linear-gradient(var(--ui-corner-mark), var(--ui-corner-mark)) bottom right / var(--ui-line-2) var(--corner-arm, ${uiPx(8)}) no-repeat;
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
      right: ${uiPx(-6)};
      bottom: ${uiPx(-6)};
      z-index: 1;
      display: grid;
      place-items: center;
      width: var(--ui-size-keycap);
      height: var(--ui-size-keycap);
      background: var(--ui-button-hover);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-border-highlight),
        inset 0 var(--ui-line) 0 var(--ui-text-accent);
      color: var(--ui-text-accent-light);
      font-family: var(--font-game);
      font-size: var(--ui-font-caption);
      line-height: 1;
      text-transform: uppercase;
      pointer-events: none;
    }
    /*
     * Centre the glyph, not the line box. GameFont's ascent + descent is ~1.45em, so the capital
     * sits low in its line and grid centring alone leaves the letter heavy at the bottom of the
     * cap. Trimming to cap height / baseline makes the grid item exactly the ink. It has to be on
     * a real child: on the cap itself it never reaches the anonymous box around bare text.
     */
    .ui-keycap__glyph {
      text-box: trim-both cap alphabetic;
    }
    /* Scaled down, so the badge never outweighs a short control. */
    .ui-keycap--small {
      right: ${uiPx(-5)};
      bottom: ${uiPx(-5)};
      width: var(--ui-size-keycap-small);
      height: var(--ui-size-keycap-small);
    }
    /* Centred on one edge instead of a corner — for keys that step along a strip. */
    .ui-keycap--edge-left,
    .ui-keycap--edge-right {
      top: 50%;
      bottom: auto;
      transform: translateY(-50%);
    }
    .ui-keycap--edge-left {
      left: ${uiPx(-6)};
      right: auto;
    }
    .ui-keycap--edge-right {
      right: ${uiPx(-6)};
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
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 var(--ui-line) 0 rgba(118, 124, 106, 0.18),
        inset 0 calc(var(--ui-line) * -1) 0 rgba(0, 0, 0, 0.55);
    }
    .section-title {
      margin: 0;
      padding: var(--ui-space-sm) var(--ui-space-md);
      color: var(--ui-text);
      font-size: var(--ui-font-heading);
      line-height: 1;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }

    /* ═══ Panels ═══ */
    /* The full-screen backdrop for a menu screen — see UI_BG_TILE for the texture. */
    /*
     * ═══ Map frame ═══
     * The bezel around a map screen — the minimap HUD (COMPACT) and the full-screen map (LARGE).
     * Markup: \`<div class="ui-map-frame [size]"><div class="ui-map-frame__screen">…</div></div>\`,
     * the outer element positioned by its host. See \`mapFrameCss\` for the layering.
     */
${mapFrameStyles()}

    .ui-panel {
      background: var(--ui-bg) ${UI_BG_TILE};${UI_BG_TILE_PROPS}
    }
    .ui-panel--solid {
      background: var(--ui-panel-dark);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-border),
        inset 0 var(--ui-line) 0 var(--ui-border-light);
    }
    .ui-panel--inner {
      background: var(--ui-panel);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 var(--ui-line) var(--ui-inner-line);
    }
    /* Nested inside a section: darker and more strongly defined than its parent. */
    .ui-panel--nested {
      position: relative;
      padding: var(--ui-space-sm) var(--ui-space-md);
      background: var(--ui-panel);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-border),
        inset 0 var(--ui-line) 0 var(--ui-border-light);
    }
    .ui-panel-title {
      color: var(--ui-text-accent);
      font-size: var(--ui-font-body);
      line-height: 1.1;
      text-transform: uppercase;
    }
    .ui-panel-content {
      color: var(--ui-text-primary);
      font-size: var(--ui-font-body);
      line-height: 1.2;
    }

    /*
     * ═══ Window — a framed console panel with a header strip ═══
     * The bevel of a button scaled up: a thicker frame lit only along its top run, the same
     * dark recess, and a solid panel-shade face under a lighter header strip. Markup:
     *   <section class="ui-window">
     *     <header class="ui-window__header"><h2 class="ui-window__title">…</h2></header>
     *     <div class="ui-window__body">…</div>
     *   </section>
     * The padding is exactly outline + frame + recess, so the header sits flush on the face.
     */
    .ui-window {
      --bevel-outline: var(--ui-border-dark);
      --bevel-frame-top: var(--ui-button-frame-light);
      --bevel-frame: var(--ui-button-frame);
      --bevel-recess: var(--ui-button-recess);
      /* A solid panel shade, not the grid — the window is a surface over the backdrop. */
      --bevel-face: var(--ui-panel);
      --bevel-frame-w: calc(var(--ui-line) * 5);
      --bevel-light-stop: ${uiPx(12)};
      display: flex;
      flex-direction: column;
      min-height: 0;
      padding: calc(var(--ui-line) * 3 + var(--bevel-frame-w));
      box-sizing: border-box;
      color: var(--ui-text);
    }
${bevelCss('.ui-window', 6, { frame: FRAME_GRAIN_FULL })}
    /* A raised strip across the top of the face, divided from the body by a recessed line. */
    .ui-window__header {
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
      flex-shrink: 0;
      padding: var(--ui-space-sm) var(--ui-space-md);
      background: ${UI_GRAIN}, linear-gradient(180deg, var(--ui-window-header-light), var(--ui-panel-light));
      border-bottom: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow: 0 var(--ui-line) 0 var(--ui-inner-line);
    }
    .ui-window__title {
      margin: 0;
      color: var(--ui-text-accent-light);
      font-size: var(--ui-font-heading);
      line-height: 1;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .ui-window__body {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-sm);
      min-height: 0;
      padding: var(--ui-space-lg);
    }

    /* ═══ Icon box (recessed square holding an icon) ═══ */
    .ui-icon-box {
      width: var(--ui-size-icon-box);
      height: var(--ui-size-icon-box);
      display: grid;
      place-items: center;
      background: var(--ui-panel);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-border),
        inset 0 var(--ui-line) 0 var(--ui-border-light);
    }
    .ui-icon-box--small {
      width: var(--ui-size-icon-box-small);
      height: var(--ui-size-icon-box-small);
    }

    /* ═══ Help box (navigation hints, dense) ═══ */
    .ui-help-box {
      padding: var(--ui-space-sm) var(--ui-space-md);
      background: var(--ui-panel);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow: inset 0 0 0 var(--ui-line) var(--ui-border);
      color: var(--ui-text-accent-light);
      font-size: var(--ui-font-body);
      line-height: 1.2;
    }

    /* ═══ Heading ═══ */
    .ui-heading {
      font-size: var(--ui-font-title);
      letter-spacing: ${uiPx(2)};
      margin: 0;
      color: var(--ui-text);
      text-transform: uppercase;
    }

    /* ═══ Key Hint Bar ═══ */
    .ui-hint-bar {
      font-size: var(--ui-font-body);
      color: var(--ui-text-muted);
      letter-spacing: 0.06em;
      pointer-events: none;
    }

    /* ═══ Meter (recessed track + status fill) — set --value to a percentage ═══ */
    .ui-meter {
      height: ${uiPx(8)};
      background: var(--ui-bg-deep);
      border: var(--ui-line) solid var(--ui-bg-black);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.7);
    }
    .ui-meter__fill {
      width: var(--value, 0%);
      height: 100%;
      background: var(--ui-health);
    }

    /* ═══ Buff icons (timed power-ups) ═══
     *
     * One chamfered square cell per active buff: the icon art on top of a tinted fill that drains
     * from the top as the buff runs out. Only the stat card draws them today; the cell lives here
     * with the rest of the component vocabulary so a second surface can't hand-roll its own.
     *
     * Sizing is the caller's: set --buff-size (or let the flex parent stretch the row, as the
     * stat card does with a fixed-height row). The colors are the def's, arriving as
     * --buff-border / --buff-fill on the cell, and --remaining is the fill's height — see
     * BuffIcons.ts, which owns both. So the cell's chrome is defined once, here, and no icon PNG
     * carries a border or a background of its own.
     *
     * Chamfered squares, like every other control: the round cells this replaced needed the circle
     * for a conic countdown ring. The timer is a vertical fill now — the stat bars' language turned
     * on its side, drained part and all — so nothing calls for the one round shape in the UI.
     */
    /*
     * Two clipped layers make the border, because a real CSS border is cut off along the
     * chamfer's diagonals by clip-path: the cell is a square of the border color, and the body
     * inset 1px inside it is a square of the drained track. The body's chamfer is one less, so the
     * border runs on round the corners instead of thinning to nothing there.
     */
    .ui-buff {
      position: relative;
      width: var(--buff-size, var(--ui-size-buff));
      height: var(--buff-size, var(--ui-size-buff));
      flex: none;
      box-sizing: border-box;
      padding: var(--ui-line);
      background: var(--buff-border, var(--ui-border));
      clip-path: ${pixelCorners(3)};
    }
    .ui-buff__body {
      position: relative;
      width: 100%;
      height: 100%;
      /* The drained part: the same recessed track the stat bars empty into. */
      background: var(--ui-bg-black);
      clip-path: ${pixelCorners(2)};
    }
    /*
     * An element rather than a background-size, for the same reason the stat bars' ticks are:
     * box edges snap to whole pixels, so the level drops a clean row at a time instead of
     * smearing a half-tinted line across the cell.
     */
    .ui-buff__fill {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: var(--remaining, 100%);
      background: var(--buff-fill, var(--ui-panel));
    }
    .ui-buff__icon {
      position: absolute;
      inset: 0;
      image-rendering: pixelated;
    }

    /*
     * ═══ Debuff cells (damage-over-time afflictions) ═══
     *
     * The same square cell as a buff, always full: an affliction lasts one to three seconds and
     * refreshes while its hazard persists, so a draining level would be an unreadable flicker. The
     * --flash blink is the "about to end" signal instead, and it is HUD-only — the inventory shows
     * a still snapshot, and a panel of blinking icons on a frozen screen would read as a fault
     * rather than as urgency.
     *
     * Every affliction takes the same danger-red border rather than one of its own. Red means
     * harm everywhere in this UI, and the border is the tell that survives similar art: the stamina
     * boost, the electricity buff and shock are all lightning bolts, and only the frame says which
     * one is hurting you.
     */
    /*
     * --ui-damage rather than --ui-danger-border: the button-border token is a brown-red tuned to
     * sit quietly on a panel, and as a 1px frame around a dark fill it all but disappears. An
     * affliction *is* damage, so the damage token is the literal reading as well as the legible one.
     */
    .ui-buff--debuff {
      --buff-border: var(--ui-damage);
      --remaining: 100%;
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

    /* ═══ Status row (buffs, then afflictions) ═══
     *
     * The one horizontal strip of status cells, used by the stat card. Buffs first, afflictions after them, in two
     * groups a wider gap apart. Afflictions come and go every second or two (a burn refreshes on
     * every tick), so on the left they would shove the long-lived buffs back and forth; on the
     * right they only move when a buff starts or ends.
     *
     * Cell size is --buff-size, as everywhere; the stat card instead stretches the cells to the
     * row's height.
     */
    .ui-status-row {
      display: flex;
      align-items: center;
      gap: var(--status-group-gap, ${uiPx(5)});
    }
    .ui-status-row__group {
      display: flex;
      height: 100%;
      gap: var(--status-cell-gap, ${uiPx(2)});
    }
    /* An empty group takes no space, so the group gap only opens when both are present. */
    .ui-status-row__group:empty { display: none; }
    /* Starts where the stat meters' bars start, so the row hangs from the same left edge. */
    .ui-status-row--meter-aligned {
      padding-left: ${meterU(METER_ICON_U - METER_ICON_OVERLAP_U)};
    }

    /* ═══ Stat meters (icon + segmented bar) ═══
     *
     * The player's health / food / stamina meter, on the stat card — markup from StatMeter.ts. Sized by --meter-u (default one UI unit), so a surface scales the
     * whole meter with one number. The outlines are --ui-line rather than --meter-u, because a
     * hairline that thickens with the card stops being a hairline: they step only at whole pixels.
     *
     * Deliberately NOT .ui-meter: that component's inset blur shadow is the soft modern depth the
     * visual-language rules forbid here, and it has no room for ticks.
     */
    .ui-stat-meter {
      display: flex;
      align-items: center;
      min-width: 0;
    }
    /* Above the bar, and pulled over its start, so the bar comes out of the icon. */
    .ui-stat-meter__icon {
      position: relative;
      z-index: 1;
      width: ${meterU(METER_ICON_U)};
      height: ${meterU(METER_ICON_U)};
      margin-right: ${meterU(-METER_ICON_OVERLAP_U)};
      flex: none;
      display: block;
      image-rendering: pixelated;
    }
    /*
     * The chrome is two hard 1px rings: a lit outline as the border, and a dark one outside it as a
     * zero-blur box-shadow. The dark ring is what keeps the lit one legible over bright grass; the
     * lit one is what keeps the bar legible over dark interiors. Depth from borders, no blur.
     */
    .ui-stat-meter__bar {
      position: relative;
      flex: 1;
      min-width: 0;
      box-sizing: border-box;
      border: var(--ui-line) solid var(--ui-border-light);
      box-shadow: 0 0 0 var(--ui-line) var(--ui-border-dark);
      /* The recessed track: darker than every panel, so the empty part reads as a hollow. */
      background: var(--ui-bg-black);
    }
    .ui-stat-meter--hp .ui-stat-meter__bar { height: ${meterU(METER_BAR_U.hp)}; }
    .ui-stat-meter--hunger .ui-stat-meter__bar { height: ${meterU(METER_BAR_U.hunger)}; }
    .ui-stat-meter--stam .ui-stat-meter__bar { height: ${meterU(METER_BAR_U.stam)}; }
    /*
     * No width transition: health must read instantly, and the stamina refill is already smooth
     * because its fraction is recomputed every frame — animating on top of that would lag it.
     */
    .ui-stat-meter__fill {
      height: 100%;
    }
    .ui-stat-meter--hp .ui-stat-meter__fill { background: ${statBarFill('hp')}; }
    .ui-stat-meter--hunger .ui-stat-meter__fill { background: ${statBarFill('hunger')}; }
    .ui-stat-meter--stam .ui-stat-meter__fill { background: ${statBarFill('stam')}; }
    /*
     * Damage: the FILL lifts to a pale version of the same bands — not to white, which is the
     * highest contrast on screen and reads as a glitch. Same band boundaries, so only the palette
     * changes and the bar keeps its lit shape.
     */
    .ui-stat-meter__bar--damage-flash .ui-stat-meter__fill { background: ${statBarFill('hp-flash')}; }
    /*
     * The break lines. Dark on dark, they vanish over the empty track and show only where there's
     * fill to cut. Over the whole track rather than inside the fill, so a tick never moves as the
     * fill shrinks — it's the fill's end that crosses them.
     */
    .ui-stat-meter__ticks {
      position: absolute;
      inset: 0;
      display: flex;
      pointer-events: none;
    }
    .ui-stat-meter__ticks > span { flex: 1; }
    .ui-stat-meter__ticks > span:not(:last-child) {
      border-right: var(--ui-line) solid var(--ui-bg-black);
    }
    /*
     * Heal: the bar's outline lights to ivory, drawn as a pseudo-element laid exactly over the
     * border (inset -1px) rather than by recoloring the border itself — it paints after the fill
     * and the ticks, so nothing can cover it, and the exhaustion blink below can reuse it without
     * the two fighting over one border-color.
     */
    .ui-stat-meter__bar::after {
      content: '';
      position: absolute;
      inset: calc(var(--ui-line) * -1);
      border: var(--ui-line) solid var(--ui-text);
      opacity: 0;
      pointer-events: none;
    }
    .ui-stat-meter__bar--heal-flash::after { opacity: 1; }
    /*
     * Exhaustion: the same outline, blinking — a second use of the heal outline's machinery rather
     * than a third flash mechanism. A blink and not a fill change, because an empty bar has almost
     * no fill left to recolor. Ivory rather than red: red is reserved for damage, and this is a
     * spent resource, not a wound. Two blinks a second — under the photosensitivity guideline, and
     * slow enough to read as pulsing rather than flickering.
     */
    .ui-stat-meter__bar--exhaust-flash::after {
      animation: ui-stat-meter-exhaust 500ms steps(1, end) infinite;
    }
    @keyframes ui-stat-meter-exhaust {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    /* Same accommodation the debuff cells make: a steady outline still carries the warning. */
    @media (prefers-reduced-motion: reduce) {
      .ui-stat-meter__bar--exhaust-flash::after { animation: none; opacity: 0.7; }
    }

    /* ═══ Menu (vertical button stack) ═══ */
    .ui-menu {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      /* Dense by design — this is a tactical console, not a web form. */
      gap: var(--ui-space-sm);
      /* Fill the container it's dropped into, up to ~20% of a 16:9 screen at every scale,
         so buttons never stretch into banners. The min() keeps it inside a narrow viewport. */
      width: 100%;
      max-width: min(90vw, var(--ui-size-menu-width));
      min-width: 0;
    }

    /*
     * ═══ Inset — the quiet bevel for list rows and cards ═══
     * A 1-line frame and recess around a dark face: the same layering as a button, turned down
     * so a stack of them reads as one list rather than a column of controls. Settings rows and
     * Monsterdex cards wear it.
     */
    .ui-inset,
    .ui-settings-row {
      --bevel-outline: var(--ui-border-dark);
      --bevel-frame-top: var(--ui-border);
      --bevel-frame: var(--ui-inner-line);
      --bevel-recess: var(--ui-button-recess);
      --bevel-face: var(--ui-panel-dark);
      --bevel-frame-w: var(--ui-line);
      --bevel-recess-w: var(--ui-line);
    }
    .ui-inset {
      padding: var(--ui-space-sm) var(--ui-space-md);
    }
${bevelCss('.ui-inset', 3)}

    /*
     * ═══ Settings row — an inset strip: label left, controls in a recessed well right ═══
     * Wears the .ui-inset bevel. The row holding the cursor lights its frame and label, the way
     * a selected list row does — the minis inside carry their own ring.
     */
    .ui-settings-row {
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
      /* Same height as a menu button, so the rows and Back keep one rhythm. */
      min-height: var(--ui-size-button);
      box-sizing: border-box;
      padding: 0 var(--ui-space-xs) 0 var(--ui-space-md);
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
${bevelCss('.ui-settings-row', 3)}
    .ui-settings-row:has(.ui-btn--active) {
      --bevel-frame-top: var(--ui-button-frame-light);
      --bevel-frame: var(--ui-button-frame);
    }
    .ui-settings-row:has(.ui-btn--active) .ui-settings-row__label {
      color: var(--ui-text-accent-light);
    }
    /* Square, not chamfered: a clip would cut off the minis' cursor ring, which the padding
       is sized to hold. */
    .ui-settings-row__controls {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--ui-space-xs);
      padding: var(--ui-space-xs);
      background: var(--ui-button-recess);
    }
    .ui-settings-row__label {
      font-size: var(--ui-font-body);
      color: var(--ui-text-secondary);
      /* One line: a wrapped label makes its row taller than its neighbours and breaks the
         even rhythm of the stack. */
      white-space: nowrap;
      flex: 1 1 auto;
      min-width: 0;
    }
    .ui-settings-row__value {
      font-size: var(--ui-font-body);
      color: var(--ui-text-accent-light);
      min-width: ${uiPx(40)};
      text-align: center;
      letter-spacing: 1px;
    }
  `;
  document.head.appendChild(style);
}
