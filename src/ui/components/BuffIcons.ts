/**
 * BuffIcons — the one renderer for "a status icon in a square cell".
 *
 * Two surfaces show active buffs, and they show them differently enough that neither could just
 * call the other:
 *
 *  - **The stat card** (StatHUD) redraws every frame while gameplay runs, so it keeps the cells
 *    and re-points them — rebuilding the DOM at 60fps would restart each icon's image load. It
 *    uses `buffCellHtml` once per shape change and `syncBuffCell` per frame, which is what drains
 *    the timer fill.
 *  - **The inventory's player tab** re-renders its whole panel from an HTML string on each input,
 *    and the game loop is frozen while it's open, so a static snapshot is not just enough — it's
 *    correct. It uses `buffTableHtml`, which names each buff and prints its remaining seconds, so
 *    its timer fill is a still snapshot of the same level.
 *
 * What they share is everything that could drift: the markup, the icon lookup, the timer maths,
 * and the cell's colors — each def's `theme` (StatusIconTheme.ts), written onto the cell as
 * `--buff-border` / `--buff-fill`. The CSS lives in SharedStyles.ts as `.ui-buff*`.
 *
 * The same cells serve the damage-over-time afflictions of Debuffs.ts — always full, with one
 * shared danger-red border, and a flash as each ends; see `debuffCellHtml`. One component, two
 * opposite meanings, so a power-up and an affliction can never drift into looking like unrelated
 * features.
 */
import { BUFF_DEFS, buffRemaining, type BuffRecord } from '../../entities/traits/Buffs';
import {
  DEBUFF_DEFS,
  DEBUFF_FLASH_THRESHOLD,
  DebuffType,
  debuffRemaining,
  type DebuffRecord,
} from '../../entities/traits/Debuffs';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';

/** Class on the inner icon element. */
const ICON_CLASS = 'ui-buff__icon';
/** The clipped inner square that holds the fill and the icon; `sync*` rebuilds its contents. */
const BODY_CLASS = 'ui-buff__body';

/**
 * How much of a buff is still to come, as a CSS percentage — the height of the timer fill, which
 * drains from the top as the buff runs out. A zero-duration record reads as spent rather than
 * dividing by zero.
 */
function remainingPercent(record: BuffRecord): string {
  const remaining = record.duration > 0
    ? Math.max(0, Math.min(1, buffRemaining(record) / record.duration))
    : 0;
  return `${remaining * 100}%`;
}

/** The fill + icon inside a cell's body, for one sprite frame. */
function bodyContentHtml(sprite: string): string {
  return `<div class="ui-buff__fill"></div>${spriteIconHtml(sprite, ICON_CLASS)}`;
}

/** A buff cell's theme as inline custom properties. */
function buffThemeStyle(type: BuffRecord['type']): string {
  const { border, fill } = BUFF_DEFS[type].theme;
  return `--buff-border:${border};--buff-fill:${fill}`;
}

/**
 * One buff cell. Pass no record for an empty shell the caller will fill with `syncBuffCell` —
 * that's the stat card's path, where the cells outlive any particular buff.
 */
export function buffCellHtml(record?: BuffRecord): string {
  if (!record) return `<div class="ui-buff"><div class="${BODY_CLASS}"></div></div>`;
  const def = BUFF_DEFS[record.type];
  return `<div class="ui-buff" style="${buffThemeStyle(record.type)};--remaining:${remainingPercent(record)}"`
    + ` title="${def.name}"><div class="${BODY_CLASS}">${bodyContentHtml(def.sprite)}</div></div>`;
}

/**
 * The same buffs as a **vertical table**: one row per buff, `[ 29s (icon) Stamina Boost ]`.
 *
 * The inventory's form, where there is room to name things — the stat card's horizontal row of
 * bare icons is right for a HUD that has to stay out of the way, and wrong for a screen the
 * player opened specifically to read their status. Both are fed the same records and use the same
 * cells, so the two can't disagree about what is active or how much is left.
 *
 * Seconds are rounded **up**, so a buff never reads `0s` while it is still doing something.
 * Rows keep the least-remaining-first order of `records`, matching the stat card's left-to-right.
 */
export function buffTableHtml(records: readonly BuffRecord[]): string {
  if (records.length === 0) return '';
  const rows = records.map((record) => {
    const def = BUFF_DEFS[record.type];
    return '<div class="ui-buff-entry">'
      + `<span class="ui-buff-time">${Math.ceil(buffRemaining(record))}s</span>`
      + buffCellHtml(record)
      + `<span class="ui-buff-name">${def.name}</span>`
      + '</div>';
  });
  return `<div class="ui-buff-table">${rows.join('')}</div>`;
}

/**
 * Re-points an existing cell at `record` and re-drains its fill — the per-frame path.
 *
 * The theme and the icon's markup are only rewritten when the buff in that position actually
 * changes, so a steady set of buffs costs one custom-property write per cell per frame and no DOM
 * churn.
 */
export function syncBuffCell(cell: HTMLElement, record: BuffRecord) {
  const def = BUFF_DEFS[record.type];
  if (cell.dataset.buff !== record.type) {
    cell.dataset.buff = record.type;
    cell.title = def.name;
    cell.style.setProperty('--buff-border', def.theme.border);
    cell.style.setProperty('--buff-fill', def.theme.fill);
    (cell.firstElementChild as HTMLElement).innerHTML = bodyContentHtml(def.sprite);
  }
  cell.style.setProperty('--remaining', remainingPercent(record));
}

/** `DebuffType`'s declaration order — the stable order affliction rows are drawn in. */
const DEBUFF_ORDER: readonly DebuffType[] = Object.values(DebuffType);

/**
 * Afflictions in a **fixed per-type order**, for drawing a row of them.
 *
 * Deliberately not `DebuffSet.active`'s least-remaining-first: a lingering hazard refreshes its
 * affliction every tick (standing in fire re-applies BURN), so a time-sorted row would have burn
 * and bleed trading places as their clocks crossed — two icons swapping every second. Sorted by
 * type, each one holds its place for as long as it lasts. Freshly allocated.
 */
export function sortDebuffsForDisplay(records: readonly DebuffRecord[]): DebuffRecord[] {
  return [...records].sort((a, b) => DEBUFF_ORDER.indexOf(a.type) - DEBUFF_ORDER.indexOf(b.type));
}

/**
 * One affliction cell — the buff cell always full (`--debuff`), with the shared danger-red border
 * in place of a per-type one, optionally blinking once it is nearly over.
 *
 * `flash` is the caller's choice rather than derived here, because the same record should blink on
 * the HUD and sit still in the inventory: the inventory is a frozen snapshot, and a blinking icon
 * on a paused screen reads as a rendering fault. Pass no record for an empty shell to fill with
 * `syncDebuffCell`.
 */
export function debuffCellHtml(record?: DebuffRecord, flash = false): string {
  const classes = `ui-buff ui-buff--debuff${flash ? ' ui-buff--flash' : ''}`;
  if (!record) return `<div class="${classes}"><div class="${BODY_CLASS}"></div></div>`;
  const def = DEBUFF_DEFS[record.type];
  return `<div class="${classes}" style="--buff-fill:${def.theme.fill}" title="${def.name}">`
    + `<div class="${BODY_CLASS}">${bodyContentHtml(def.sprite)}</div></div>`;
}

/**
 * The status row as a rendered snapshot — buffs, then afflictions, exactly as the stat card lays
 * them out (`.ui-status-row`), for a panel that renders from an HTML string. The stat card builds
 * the same two groups once and keeps them in sync per frame instead; see StatHUD.
 *
 * `extraClass` is for placement (`ui-status-row--meter-aligned` hangs it from the meters' bars).
 * Empty string when there is nothing to show.
 */
export function statusRowHtml(
  buffs: readonly BuffRecord[],
  debuffs: readonly DebuffRecord[],
  extraClass = '',
): string {
  if (buffs.length === 0 && debuffs.length === 0) return '';
  const buffCells = buffs.map((r) => buffCellHtml(r)).join('');
  const debuffCells = sortDebuffsForDisplay(debuffs).map((r) => debuffCellHtml(r)).join('');
  return `<div class="ui-status-row ${extraClass}">`
    + `<div class="ui-status-row__group">${buffCells}</div>`
    + `<div class="ui-status-row__group">${debuffCells}</div></div>`;
}

/**
 * Re-points an existing affliction cell — the per-frame path, mirroring `syncBuffCell`. There is no
 * timer to drain, so the only per-frame work is toggling the flash as the affliction runs out.
 */
export function syncDebuffCell(cell: HTMLElement, record: DebuffRecord) {
  const def = DEBUFF_DEFS[record.type];
  if (cell.dataset.debuff !== record.type) {
    cell.dataset.debuff = record.type;
    cell.title = def.name;
    cell.style.setProperty('--buff-fill', def.theme.fill);
    (cell.firstElementChild as HTMLElement).innerHTML = bodyContentHtml(def.sprite);
  }
  cell.classList.toggle('ui-buff--flash', debuffRemaining(record) <= DEBUFF_FLASH_THRESHOLD);
}
