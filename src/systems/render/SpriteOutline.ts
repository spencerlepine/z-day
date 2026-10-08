/**
 * SpriteOutline — a solid outline traced around a sprite's own silhouette at runtime, so the art
 * never has to carry one.
 *
 * The result is a **silhouette texture**: the art's shape grown by the outline width and filled
 * with one colour. Drawn as a sprite directly *behind* the art, only the grown rim shows — so the
 * art itself is untouched and draws exactly as it would bare.
 *
 * **Baked once per frame, not a filter.** A Pixi `Filter` would be a real shader, but every
 * filtered sprite is its own render pass, so a floor of loot would break batching item by item —
 * and a screen-space filter's "1px" is a *screen* pixel, which means a different weight at every
 * world zoom. A baked texture draws in the same batch as any other sprite.
 *
 * **The width is a fraction of the art, not a count of its texels.** Item art ranges from 16² to
 * 1024² and is all drawn into the same slot, so one texel of a 1024² sheet is ~1/20 of a screen
 * pixel. The width is stated relative to the frame instead, and the trace runs at a capped
 * resolution (`TRACE_MAX_SIZE`) — a 1024² frame and a 16² one end up with the same weight of line,
 * and the big one costs no more to trace than a 128² one.
 *
 * **The texture keeps the frame's `orig` size**, with a trim hanging the rim off every side. So a
 * sprite given the art sprite's position and `width` / `height` lines up with it exactly, and
 * nothing measured against the art sprite needs to know the outline exists.
 */
import { CanvasSource, Rectangle, Texture } from 'pixi.js';

/** The rim colour for every highlight outline in the game (interactables, loot, mountable guns, tameable dogs, beds): bright, but a notch off pure white. */
export const OUTLINE_COLOR = 0xf2f2f2;

/** The secondary rim colour, a soft grey: map transitions (doors, stairs, ladders, hatches, mine portals) and mountables (guns, vehicles). */
export const OUTLINE_COLOR_SECONDARY = 0xb4b4b4;

/** Longest side, in texels, the silhouette is traced at. Larger art is downsampled to it first. */
const TRACE_MAX_SIZE = 128;

/**
 * Alpha (0–255) a downsampled texel needs to count as part of the silhouette. Above zero so faint
 * stray pixels in painted art don't sprout blobs of outline; low enough that an edge texel only
 * partly covered by the art still counts, leaving no gap between the art and its rim.
 */
const SILHOUETTE_ALPHA = 32;

/**
 * The silhouette of an RGBA image grown by `radius` texels — every texel within `radius`
 * (Euclidean) of an opaque one — on a grid padded by `radius` on each side so the rim has room.
 * Returns one byte per texel, 1 inside. At radius 1 the disk is the four cardinal neighbours,
 * which is the classic pixel-art outline; diagonals would square off every corner.
 *
 * Pure array work, kept apart from the canvas plumbing so it can be tested without a DOM.
 */
export function dilateSilhouette(src: Uint8ClampedArray, width: number, height: number, radius: number, alphaThreshold = 1): Uint8Array {
  const outW = width + radius * 2;
  const outH = height + radius * 2;
  const out = new Uint8Array(outW * outH);
  const offsets: Array<[number, number]> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= radius * radius) offsets.push([dx, dy]);
    }
  }

  // Stamped from each opaque texel rather than searched from each output one: the art is
  // usually a small part of its frame, so most of the grid is never visited.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (src[(y * width + x) * 4 + 3] < alphaThreshold) continue;
      for (const [dx, dy] of offsets) {
        out[(y + radius + dy) * outW + (x + radius + dx)] = 1;
      }
    }
  }
  return out;
}

/**
 * The silhouette texture for `texture`, outlined `widthFraction` of its longer side thick in
 * `color` (see the module doc for how to draw it). Null when the frame's pixels can't be read —
 * the white placeholder, a source with no image behind it — so a caller simply shows no outline.
 */
export function createOutlineTexture(texture: Texture, color: number, widthFraction: number): Texture | null {
  if (texture === Texture.WHITE) return null;
  const image = texture.source.resource as CanvasImageSource | undefined;
  const { x, y, width, height } = texture.frame;
  const read = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!image || !read || width === 0 || height === 0) return null;

  const scale = Math.min(1, TRACE_MAX_SIZE / Math.max(width, height));
  const traceW = Math.max(1, Math.round(width * scale));
  const traceH = Math.max(1, Math.round(height * scale));
  const radius = Math.max(1, Math.round(widthFraction * Math.max(traceW, traceH)));
  read.canvas.width = traceW;
  read.canvas.height = traceH;
  read.drawImage(image, x, y, width, height, 0, 0, traceW, traceH);
  const alphaThreshold = scale < 1 ? SILHOUETTE_ALPHA : 1;
  const mask = dilateSilhouette(read.getImageData(0, 0, traceW, traceH).data, traceW, traceH, radius, alphaThreshold);

  const outW = traceW + radius * 2;
  const outH = traceH + radius * 2;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const write = canvas.getContext('2d')!;
  const pixels = write.createImageData(outW, outH);
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    pixels.data[i * 4] = r;
    pixels.data[i * 4 + 1] = g;
    pixels.data[i * 4 + 2] = b;
    pixels.data[i * 4 + 3] = 0xff;
  }
  write.putImageData(pixels, 0, 0);

  return new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: 'nearest' }),
    orig: new Rectangle(0, 0, traceW, traceH),
    trim: new Rectangle(-radius, -radius, outW, outH),
  });
}
