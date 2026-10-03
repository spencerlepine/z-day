/**
 * Player portrait paths — the one place the player's face and full-body figure are named.
 *
 * Shared by `InventoryOverlay` (the full-body figure beside the gear slots) and `DialogOverlay` (the
 * speaker portrait), because both answer the same question and a second copy of the path would
 * drift.
 *
 * There is deliberately **one** portrait, regardless of equipped armor. Armor used to swap it
 * (a per-suit portrait keyed off `equippedArmor`), which meant hand-drawing a new figure for
 * every suit that ships — unmaintainable. If armor should show on the portrait again, the
 * intended shape is a small overlay drawn on top of this base image rather than a table of
 * whole replacement portraits.
 */

/** The head-and-shoulders portrait (dialog speaker). */
export const PLAYER_PORTRAIT = '/sprites/characters/player/portrait.png';

/** The full-body standing figure (inventory, beside the gear slots). */
export const PLAYER_STANDING_PORTRAIT = 'sprites/characters/player/standing-portrait.png';
