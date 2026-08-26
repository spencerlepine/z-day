/**
 * BuffIcons — the one renderer for "a power-up icon with a countdown ring".
 *
 * Two surfaces show active buffs, and they show them differently enough that neither could just
 * call the other:
 *
 *  - **The stat card** (StatHUD) redraws every frame while gameplay runs, so it keeps the cells
 *    and re-points them — rebuilding the DOM at 60fps would restart each icon's image load. It
 *    uses `buffCellHtml` once per shape change and `syncBuffCell` per frame.
 *  - **The inventory's player tab** re-renders its whole panel from an HTML string on each input,
 *    and the game loop is frozen while it's open, so a static snapshot is not just enough — it's
 *    correct. It uses `buffTableHtml`, which names each buff and prints its remaining seconds.
 *
 * What they share is everything that could drift: the markup, the icon lookup, and the sweep
 * maths. The CSS lives in ui-styles.ts as `.ui-buff*`.
 *
 * The same cells serve the damage-over-time afflictions of Debuffs.ts, with the ring suppressed and
 * a flash instead — see `debuffCellHtml`. One component, two opposite meanings, so a power-up and
 * an affliction can never drift into looking like unrelated features.
 */
import { BUFF_DEFS, buffRemaining, type BuffRecord } from '../../entities/traits/Buffs';
import {
  DEBUFF_DEFS,
  DEBUFF_FLASH_THRESHOLD,
  debuffRemaining,
  type DebuffRecord,
} from '../../entities/traits/Debuffs';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';

/** Class on the inner icon element, kept here so `syncBuffCell` can find it. */
const ICON_CLASS = 'ui-buff__icon';

/**
 * The *elapsed* fraction of a buff as a CSS angle, which is what the ring is drawn from: the lit
 * arc covers the time still to come, so it unwinds as the buff runs out. A zero-duration record
 * reads as fully elapsed rather than dividing by zero.
 */
function sweepDegrees(record: BuffRecord): string {
  const elapsed = record.duration > 0
    ? Math.max(0, Math.min(1, 1 - buffRemaining(record) / record.duration))
    : 1;
  return `${elapsed * 360}deg`;
}

/**
 * One buff cell. Pass no record for an empty shell the caller will fill with `syncBuffCell` —
 * that's the stat card's path, where the cells outlive any particular buff.
 */
export function buffCellHtml(record?: BuffRecord): string {
  if (!record) return `<div class="ui-buff"><div class="${ICON_CLASS}"></div></div>`;
  const def = BUFF_DEFS[record.type];
  return `<div class="ui-buff" style="--sweep:${sweepDegrees(record)}" title="${def.name}">`
    + `${spriteIconHtml(def.sprite, ICON_CLASS)}</div>`;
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
 * Re-points an existing cell at `record` and re-sweeps its ring — the per-frame path.
 *
 * The icon's markup is only rewritten when the buff in that position actually changes, so a
 * steady set of buffs costs one custom-property write per cell per frame and no DOM churn.
 */
export function syncBuffCell(cell: HTMLElement, record: BuffRecord) {
  const def = BUFF_DEFS[record.type];
  if (cell.dataset.buff !== record.type) {
    cell.dataset.buff = record.type;
    cell.title = def.name;
    cell.innerHTML = spriteIconHtml(def.sprite, ICON_CLASS);
  }
  cell.style.setProperty('--sweep', sweepDegrees(record));
}

/**
 * One affliction cell — the buff cell without its countdown ring (`--plain`), optionally blinking
 * once it is nearly over.
 *
 * `flash` is the caller's choice rather than derived here, because the same record should blink on
 * the HUD and sit still in the inventory: the inventory is a frozen snapshot, and a blinking icon
 * on a paused screen reads as a rendering fault. Pass no record for an empty shell to fill with
 * `syncDebuffCell`.
 */
export function debuffCellHtml(record?: DebuffRecord, flash = false): string {
  const classes = `ui-buff ui-buff--plain${flash ? ' ui-buff--flash' : ''}`;
  if (!record) return `<div class="${classes}"><div class="${ICON_CLASS}"></div></div>`;
  const def = DEBUFF_DEFS[record.type];
  return `<div class="${classes}" title="${def.name}">${spriteIconHtml(def.sprite, ICON_CLASS)}</div>`;
}

/** A row of affliction cells for a rendered panel. Empty string for none. */
export function debuffRowHtml(records: readonly DebuffRecord[]): string {
  if (records.length === 0) return '';
  return `<div class="ui-buff-row">${records.map((r) => debuffCellHtml(r)).join('')}</div>`;
}

/**
 * Re-points an existing affliction cell — the per-frame path, mirroring `syncBuffCell`. There is no
 * ring to sweep, so the only per-frame work is toggling the flash as the affliction runs out.
 */
export function syncDebuffCell(cell: HTMLElement, record: DebuffRecord) {
  const def = DEBUFF_DEFS[record.type];
  if (cell.dataset.debuff !== record.type) {
    cell.dataset.debuff = record.type;
    cell.title = def.name;
    cell.innerHTML = spriteIconHtml(def.sprite, ICON_CLASS);
  }
  cell.classList.toggle('ui-buff--flash', debuffRemaining(record) <= DEBUFF_FLASH_THRESHOLD);
}
