/**
 * Player portrait paths — the one place the player's face and full-body figure are named.
 *
 * Shared by `InventoryOverlay` (the player tab's full-body figure), `StatHUD` (the HUD's
 * portrait square) and `DialogOverlay` (the speaker portrait), because all three answer the
 * same question and a second copy of the path would drift.
 *
 * There is deliberately **one** portrait, regardless of equipped armor. Armor used to swap it
 * (a per-suit portrait keyed off `equippedArmor`), which meant hand-drawing a new figure for
 * every suit that ships — unmaintainable. If armor should show on the portrait again, the
 * intended shape is a small overlay drawn on top of this base image rather than a table of
 * whole replacement portraits.
 *
 * A boss portrait is *not* in here: `StatHUD` takes its portrait path as a parameter, so an
 * enemy variant passes its own sprite rather than reaching for these.
 */

/** The head-and-shoulders portrait (HUD stat card, dialog speaker). */
export const PLAYER_PORTRAIT = '/sprites/characters/player/portrait.png';

/** The full-body standing figure (inventory player tab). */
export const PLAYER_STANDING_PORTRAIT = 'sprites/characters/player/standing-portrait.png';
