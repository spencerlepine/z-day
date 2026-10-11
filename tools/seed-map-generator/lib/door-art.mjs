// A door's frame override (`MapInteractable.sprites`, keyed by `MapObjectState`), per `CONFIG.doorArt`.

import { CONFIG } from './config.mjs';

const frames = (prefix, suffix = '') => ({
  intact: `${prefix}-closed${suffix}`,
  damaged: `${prefix}-open${suffix}`,
  highlight: `${prefix}-highlight${suffix}`,
});

/** The door of `type` drawn in a wall of `material` (`side`: 'indoor' room, 'outdoor' chunk ring), or undefined for a type that keeps its default art. */
export function doorSprites(type, material, side = 'indoor', shape = null) {
  const { themedTypes, indoorPrefix, outdoorPrefix } = CONFIG.doorArt;
  if (!material || !themedTypes.includes(type)) return undefined;
  // A shaped room's door is cut from its shaped `wall_run_north` (`doors-indoor-<material>--<shape>`).
  return frames(`${side === 'indoor' ? indoorPrefix : outdoorPrefix}${material}${shape ? `--${shape}` : ''}`);
}

/** A bottom-storey building door of `type`: plain wall where the standard art has the roof-edge strip. */
export function lowerStoreySprites(type) {
  const prefix = CONFIG.doorArt.lowerStorey[type];
  if (!prefix) throw new Error(`no lower-storey door art for "${type}" (CONFIG.doorArt.lowerStorey)`);
  return { intact: `${prefix}-closed-lower-storey`, damaged: `${prefix}-open-lower-storey`, highlight: `${prefix}-closed-lower-storey` };
}

/** A sheet building's door `sprites` with planks across it (`doors-boarded`). */
export function boardedSprites(sprites) {
  const { boardedSuffix } = CONFIG.doorArt;
  return Object.fromEntries(Object.entries(sprites).map(([state, frame]) => [state, `${frame}${boardedSuffix}`]));
}
