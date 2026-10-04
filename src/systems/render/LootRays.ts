/**
 * LootRays — the faint starburst behind a rare-or-better ground item.
 *
 * Eight short wedge rays round the item, alternating white and the rarity's colour (the same
 * `UI_THEME.rarity*` hues as the slot ring and the pickup log), just protruding past the art.
 * Drawn at **one texel per world pixel** with nearest sampling and stepped alpha, so the rays sit
 * on the same pixel grid as the tiles rather than reading as a smooth overlay.
 *
 * Baked once per rarity into a canvas texture, like `SpriteOutline` — every drop of that tier
 * shares it, and it batches with the item sprites.
 */
import { CanvasSource, Texture } from 'pixi.js';
import { Rarity } from '../../entities/items/Rarity';
import { UI_THEME } from '../../ui/styles/SharedStyles';

const RAY_COUNT = 8;
/** World px from the item's centre where the rays reach full strength, and where they end. */
const RAY_INNER = 5;
const RAY_OUTER = 10;
/** Share of each ray's sector it fills at the base; it narrows to 40% of that at the tip. */
const RAY_WIDTH = 0.35;
/** Peak opacity. The stepped falloff below drops to 55% of it, then to nothing. */
const RAY_ALPHA = 0.36;
/** Turns the burst off the cardinal axes, so no ray points straight along a tile edge. */
const RAY_ROTATION = Math.PI / 8;

/** Side of the texture, in world px; its centre is the item's centre. */
export const LOOT_RAYS_SIZE = RAY_OUTER * 2;

const RAY_COLORS: Partial<Record<Rarity, string>> = {
  [Rarity.RARE]: UI_THEME.rarityRare,
  [Rarity.EPIC]: UI_THEME.rarityEpic,
  [Rarity.LEGENDARY]: UI_THEME.rarityLegendary,
};

const cache = new Map<Rarity, Texture>();

/** The burst for `rarity`, or null for common and unrated items, which get none. */
export function getLootRaysTexture(rarity: Rarity | undefined): Texture | null {
  if (!rarity) return null;
  const color = RAY_COLORS[rarity];
  if (!color) return null;
  const cached = cache.get(rarity);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = LOOT_RAYS_SIZE;
  canvas.height = LOOT_RAYS_SIZE;
  const ctx = canvas.getContext('2d')!;
  const sector = (Math.PI * 2) / RAY_COUNT;
  const c = LOOT_RAYS_SIZE / 2;
  for (let y = 0; y < LOOT_RAYS_SIZE; y++) {
    for (let x = 0; x < LOOT_RAYS_SIZE; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const r = Math.hypot(dx, dy);
      if (r > RAY_OUTER || r < RAY_INNER / 2) continue;
      const angle = (((Math.atan2(dy, dx) + RAY_ROTATION) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const ray = Math.floor(angle / sector);
      // 0 on the ray's centre line, 1 at the edge of its sector.
      const off = Math.abs((angle % sector) / sector - 0.5) * 2;
      const along = Math.max(0, r - RAY_INNER) / (RAY_OUTER - RAY_INNER);
      if (off >= RAY_WIDTH * (1 - 0.6 * along)) continue;
      const fall = (1 - along) ** 1.2;
      const level = fall < 1 / 3 ? 0 : fall < 0.5 ? 0.55 : 1;
      if (level === 0) continue;
      ctx.globalAlpha = RAY_ALPHA * level;
      ctx.fillStyle = ray % 2 === 0 ? UI_THEME.text : color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const texture = new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: 'nearest' }) });
  cache.set(rarity, texture);
  return texture;
}
