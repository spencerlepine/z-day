/**
 * BuffIcons — the one renderer for "a status icon in a square cell".
 *
 * Only the stat card (StatHUD) draws them, and it redraws every frame while gameplay runs, so it
 * keeps the cells and re-points them — rebuilding the DOM at 60fps would restart each icon's image
 * load. It uses `buffCellHtml` / `debuffCellHtml` for an empty shell once per shape change, and
 * `syncBuffCell` / `syncDebuffCell` per frame, which is what drains the timer fill.
 *
 * What lives here is everything that could drift if a second surface drew them: the markup, the
 * icon lookup, the timer maths, and the cell's colors — each def's `theme` (StatusIconTheme.ts),
 * written onto the cell as `--buff-border` / `--buff-fill`. The CSS lives in SharedStyles.ts as
 * `.ui-buff*`.
 *
 * The same cells serve the damage-over-time afflictions of Debuffs.ts — always full, with one
 * shared danger-red border, and a flash as each ends. One component, two opposite meanings, so a
 * power-up and an affliction can never drift into looking like unrelated features.
 */
import {
	BUFF_DEFS,
	buffRemaining,
	type BuffRecord,
} from '../../entities/traits/Buffs';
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
	const remaining =
		record.duration > 0
			? Math.max(0, Math.min(1, buffRemaining(record) / record.duration))
			: 0;
	return `${remaining * 100}%`;
}

/** The fill + icon inside a cell's body, for one sprite frame. */
function bodyContentHtml(sprite: string): string {
	return `<div class="ui-buff__fill"></div>${spriteIconHtml(sprite, ICON_CLASS)}`;
}

/** An empty buff cell, for `syncBuffCell` to fill — the cells outlive any particular buff. */
export function buffCellHtml(): string {
	return `<div class="ui-buff"><div class="${BODY_CLASS}"></div></div>`;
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
		(cell.firstElementChild as HTMLElement).innerHTML = bodyContentHtml(
			def.sprite,
		);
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
export function sortDebuffsForDisplay(
	records: readonly DebuffRecord[],
): DebuffRecord[] {
	return [...records].sort(
		(a, b) => DEBUFF_ORDER.indexOf(a.type) - DEBUFF_ORDER.indexOf(b.type),
	);
}

/**
 * An empty affliction cell — the buff cell always full (`--debuff`), with the shared danger-red
 * border in place of a per-type one — for `syncDebuffCell` to fill and flash.
 */
export function debuffCellHtml(): string {
	return `<div class="ui-buff ui-buff--debuff"><div class="${BODY_CLASS}"></div></div>`;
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
		(cell.firstElementChild as HTMLElement).innerHTML = bodyContentHtml(
			def.sprite,
		);
	}
	cell.classList.toggle(
		'ui-buff--flash',
		debuffRemaining(record) <= DEBUFF_FLASH_THRESHOLD,
	);
}
