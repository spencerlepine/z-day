export const TILE_SIZE = 16;
export const SCALE = 2;
export const DEBUG_MODE = false;

// Smooth camera follow — when true, the camera eases toward the player instead of
// snapping 1:1, giving a short "catch-up" buffer where the player can start moving
// before the view slides after them. Set false to restore the rigid follow.
export const SMOOTH_CAMERA = true;
// Catch-up rate (exponential decay, units: 1/second). Higher = snappier / less lag.
export const CAMERA_FOLLOW_SPEED = 8;
// Hard cap (world units) on how far the camera may trail the player, so no matter
// the framerate the player can never run out of view.
export const CAMERA_MAX_LAG = 4;

// Camera shake defaults (used by explosions and any future trigger).
// Intensity is the max displacement in world units; duration is in seconds.
export const CAMERA_SHAKE_INTENSITY = 3;
export const CAMERA_SHAKE_DURATION = 0.3;

export const GAME_VERSION = 'v0.1.5';
export const RESET_GAME_STORE_ON_VERSION_BUMP = true; // TODO-HUMAN: dev testing only
