/**
 * The colors of a status cell — the square a buff or an affliction is drawn in on the HUD and in
 * the inventory. A leaf, imported by both `Buffs.ts` and `Debuffs.ts`, so neither has to host a
 * shape the other needs.
 *
 * **Data on the def, not baked into the icon art.** The icon PNGs are the art alone on
 * transparency; `BuffIcons.ts` paints the cell behind them from these values, so changing the
 * cell's chrome is one CSS edit and recoloring an effect is one field here. Hex strings rather than
 * `UI_THEME` tokens because `entities/` must not import `ui/` — the same reason
 * `InteractableRegistry` carries its own `fallbackColor`.
 */

/** A debuff's cell: the fill only. Every affliction shares one danger-red border, set in CSS. */
export interface StatusIconFill {
  /** Behind the icon, and the level that drains as a buff runs out. */
  fill: string;
}

/** A buff's cell: its own border color, around its fill. */
export interface StatusIconTheme extends StatusIconFill {
  border: string;
}
