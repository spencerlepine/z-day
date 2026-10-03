/**
 * StatMeter — the icon + segmented bar the player's meters are drawn with: health, food, stamina.
 *
 * Drawn by the stat card (`StatHUD`), which keeps the elements and rewrites the fill per frame. The
 * markup and the break-line counts live here; the CSS is `.ui-stat-meter*` in SharedStyles.ts, and
 * is sized by one custom property, `--meter-u` (one CSS px by default), so a surface scales the
 * whole meter with a single number.
 */
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';

export enum StatMeterKind {
  HEALTH = 'hp',
  HUNGER = 'hunger',
  STAMINA = 'stam',
}

/**
 * The icon beside each bar, as a SpriteAtlas frame of `hud/stat-icons.json`. 16×16 pixel art
 * exported at 4× (64×64) — drawn at 16 CSS px, where every art pixel lands on whole screen pixels.
 */
const ICONS: Record<StatMeterKind, string> = {
  [StatMeterKind.HEALTH]: 'stat-health',
  [StatMeterKind.HUNGER]: 'stat-hunger',
  [StatMeterKind.STAMINA]: 'stat-stamina',
};

/**
 * Break-line counts — how many equal segments the ticks divide each bar into. Health gets many so a
 * single hit reads as "about one notch"; food gets a few, because it's a slow meter checked at a
 * glance ("a quarter left"). Stamina gets none: it moves too fast for notches to mean anything,
 * and the thin bar has no room for them. `1` draws no line at all.
 */
const SEGMENTS: Record<StatMeterKind, number> = {
  [StatMeterKind.HEALTH]: 10,
  [StatMeterKind.HUNGER]: 4,
  [StatMeterKind.STAMINA]: 1,
};

/** Width for a fill, as the CSS percentage the per-frame writer sets. */
export function meterFillWidth(fraction: number): string {
  return `${Math.max(0, Math.min(1, fraction)) * 100}%`;
}

/**
 * One meter row: icon, then the outlined bar with its fill and break lines.
 *
 * The ticks are one flex cell per segment laid over the WHOLE track, not over the fill, so they stay
 * put while the fill moves under them. Cells rather than a `repeating-linear-gradient` because box
 * edges snap to device pixels and gradient stops don't: at a track width that isn't a multiple of
 * the segment count, gradient ticks smear into two-pixel gray blurs.
 */
export function statMeterHtml(kind: StatMeterKind): string {
  const segments = SEGMENTS[kind];
  // A single segment draws no line at all, so a tickless bar needs no overlay.
  const ticks = segments > 1
    ? `<div class="ui-stat-meter__ticks">${'<span></span>'.repeat(segments)}</div>`
    : '';
  return `<div class="ui-stat-meter ui-stat-meter--${kind}">`
    + `<div class="ui-stat-meter__icon">${spriteIconHtml(ICONS[kind])}</div>`
    + `<div class="ui-stat-meter__bar">`
    + `<div class="ui-stat-meter__fill" style="width:0%"></div>`
    + `${ticks}<div class="ui-stat-meter__value"></div></div></div>`;
}
