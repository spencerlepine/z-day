/**
 * Player portrait path — the one place the player's face is named, for `DialogOverlay`'s speaker
 * portrait.
 *
 * There is deliberately **one** portrait, regardless of equipped armor. Armor used to swap it
 * (a per-suit portrait keyed off `equippedArmor`), which meant hand-drawing a new figure for
 * every suit that ships — unmaintainable. If armor should show on the portrait again, the
 * intended shape is a small overlay drawn on top of this base image rather than a table of
 * whole replacement portraits.
 */

/** The head-and-shoulders portrait (dialog speaker). */
export const PLAYER_PORTRAIT = '/art/world/characters/player/portrait.png';
