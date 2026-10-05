// The game repo root and the values read from its source rather than restated.

import { readFileSync } from 'fs';
import { join, resolve } from 'path';

export const GAME_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');

/**
 * The player's collider in px, `{ w, h }` — `PLAYER_STATS.hitboxW` / `hitboxH`, read from the game's
 * `PlayerConfig.ts` rather than restated, so the border can't be sealed against a box the player isn't.
 */
export function gamePlayerBox() {
  const source = readFileSync(join(GAME_ROOT, 'src', 'entities', 'actors', 'PlayerConfig.ts'), 'utf-8');
  const read = (key) => {
    const m = source.match(new RegExp(`\\b${key}:\\s*(\\d+)`));
    if (!m) throw new Error(`PlayerConfig.ts: no PLAYER_STATS.${key}`);
    return Number(m[1]);
  };
  return { w: read('hitboxW'), h: read('hitboxH') };
}
