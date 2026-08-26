/**
 * Player portrait resolution — the one place that maps equipped armor to a portrait image.
 *
 * Shared by `InventoryOverlay` (the player tab's full-body figure) and `StatHUD` (the HUD's
 * portrait square), because both have to answer the same question and a second copy of the
 * table would drift the moment a new suit ships.
 *
 * A boss portrait is *not* in here: `StatHUD` takes its portrait path as a parameter, so an
 * enemy variant passes its own sprite rather than extending this map.
 */
import { ItemId } from '../../entities/items/ItemRegistry';

/** Full-body portraits keyed by equipped armor; anything absent falls back to the default. */
const PORTRAIT_SPRITES: Record<string, string> = {
  [ItemId.BODY_ARMOR]: '/sprites/characters/player/portraits/body-armor.png',
  [ItemId.CHEM_SUIT]: '/sprites/characters/player/portraits/chem-suit.png',
  [ItemId.GHILLIE_SUIT]: '/sprites/characters/player/portraits/ghillie-suit.png',
};

/** The unarmored figure. */
export const DEFAULT_PORTRAIT_SPRITE = '/sprites/characters/player/portraits/default.png';

/**
 * Portrait path for the given equipped-armor item id.
 *
 * Deliberately takes the id rather than reading `gameStore` itself: callers already hold a
 * store snapshot for the frame, and a second read here could disagree with it.
 */
export function portraitForArmor(equippedArmor: string | null | undefined): string {
  return (equippedArmor && PORTRAIT_SPRITES[equippedArmor]) ?? DEFAULT_PORTRAIT_SPRITE;
}
