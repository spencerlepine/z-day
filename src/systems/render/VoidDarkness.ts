/**
 * VoidDarkness — the pitch dark of a `_void` map, and how a worn light sees through it: no light the
 * small rings, a `_lightRadius` light the wider vignette, re-shaded by its `_shadeColor` if it has one.
 *
 * The `VOID_DARKNESS.rings` as one texture of hard-edged art pixels (`pixelSize`, nearest filtering,
 * so the circles step rather than blur), framed by a black square far past any screen edge. Worn
 * `_lightRadius` gear clears a circle that fraction of the viewport's width and pushes the same rings,
 * at the same widths, out past its edge — the light ends in the dark's own taper rather than a scaled
 * one. Rebuilt only when that radius changes (equip, unequip, resize, zoom) — otherwise only moved. It sits in its own
 * world-space container above the lighting grade and below the tooltips, mirrored to the camera by
 * hand like `entityLayer`.
 *
 * **The shade is one `ColorMatrixFilter`** on the world and entity layers (`shadeTargets`): each
 * pixel's brightness re-drawn in `_shadeColor` (gained and lifted, `VOID_SHADE`), mixed with its own
 * colour by `_shadeStrength` — the old monochrome night-vision look at 0.85, a warm cast at 0.2.
 * Attached only while shading and its matrix rewritten only when the worn light changes, so the
 * rest of the game pays no filter pass. The dark rings sit above it, unshaded.
 *
 * **Separate from `LightingSystem` on purpose.** Lighting is cosmetic and can be switched off
 * (`lightingRuntime`); the dark is gameplay, so it shows whatever the lighting toggle says and
 * whatever the hour.
 *
 * Renders only: gameplay, enemies and the AI contract never read it. The caller passes the worn
 * light (`getVoidLightItem` on the store), so this file imports no state.
 */
import { BufferImageSource, ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { ColorMatrix } from 'pixi.js';
import { LIGHTING_LAYER_Z, TILE_SIZE } from '../../constants';
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { VOID_DARKNESS, VOID_SHADE } from '../../entities/world/LightingConfig';

/** Half-size of the outer black square, in world px — past the screen edge at any zoom. */
const OUTER_EXTENT = 8192;

/** The last ring's radius from the lit edge, in tiles. */
const BASE_RADIUS = VOID_DARKNESS.rings.length > 0
  ? VOID_DARKNESS.rings[VOID_DARKNESS.rings.length - 1].radius
  : VOID_DARKNESS.clearRadius;

/** The darkness at a distance from the player's centre, in tiles, past a clear circle `lit` tiles wide. */
function alphaAt(distance: number, lit: number): number {
  const { clearRadius, rings, outerAlpha } = VOID_DARKNESS;
  const d = distance - lit;
  if (d < clearRadius) return 0;
  for (const ring of rings) {
    if (d < ring.radius) return ring.alpha;
  }
  return outerAlpha;
}

/** The rings out to the last one, one texel per art pixel, black at each texel's ring alpha. */
function ringsTexture(texels: number, lit: number): Texture {
  const data = new Uint8Array(texels * texels * 4);
  const tilesPerTexel = VOID_DARKNESS.pixelSize / TILE_SIZE;
  const mid = texels / 2;
  for (let y = 0; y < texels; y++) {
    for (let x = 0; x < texels; x++) {
      const d = Math.hypot(x + 0.5 - mid, y + 0.5 - mid) * tilesPerTexel;
      data[(y * texels + x) * 4 + 3] = Math.round(alphaAt(d, lit) * 255);
    }
  }
  return new Texture({
    source: new BufferImageSource({
      resource: data, width: texels, height: texels, scaleMode: 'nearest', addressMode: 'clamp-to-edge',
    }),
  });
}

/** Rec. 601 luma weights, for the shade's monochrome. */
const LUMA = [0.299, 0.587, 0.114] as const;

/** A colour matrix mixing the original by `1 - strength` with its brightness drawn in `color`. */
function shadeMatrix(color: number, strength: number): ColorMatrix {
  const tint = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff].map((c) => c / 255);
  const m: number[] = [];
  for (let row = 0; row < 3; row++) {
    const k = strength * VOID_SHADE.gain * tint[row];
    for (let col = 0; col < 3; col++) m.push((row === col ? 1 - strength : 0) + k * LUMA[col]);
    m.push(0, strength * VOID_SHADE.lift * tint[row]);
  }
  m.push(0, 0, 0, 1, 0);
  return m as ColorMatrix;
}

export class VoidDarkness {
  private readonly root: Container;
  private readonly darkness = new Container();
  /** The layers the shade filters, and the filter itself — attached only while shading. */
  private readonly shadeTargets: Container[];
  private readonly shade = new ColorMatrixFilter();
  /** The light item the shade was last set for (`undefined` before the first). */
  private shadedFor: string | null | undefined = undefined;
  private screenWidth: number;
  private scale: number;
  /** Whether the current map is `_void`. */
  private active = false;
  /** The worn light the rings were last built for, and the texture of that build. */
  private builtFor = NaN;
  private texture: Texture | null = null;

  constructor(stage: Container, screenWidth: number, scale: number, shadeTargets: Container[]) {
    this.shadeTargets = shadeTargets;
    this.screenWidth = screenWidth;
    this.scale = scale;
    this.root = new Container();
    this.root.zIndex = LIGHTING_LAYER_Z + 1;
    this.root.scale.set(scale);
    this.root.visible = false;
    this.root.addChild(this.darkness);
    stage.addChild(this.root);
  }

  /** Call wherever a chunk is populated, beside `lighting.setMap`. */
  setMap(isVoid: boolean): void {
    this.active = isVoid;
    if (!isVoid) {
      this.root.visible = false;
      this.applyShade(null);
    }
  }

  /** Centres the dark on the player for the worn light (null for none). Every tick, beside `lighting.update`. */
  update(playerCenterX: number, playerCenterY: number, lightItem: string | null): void {
    this.root.visible = this.active;
    if (!this.active) return;
    if (lightItem !== this.shadedFor) this.applyShade(lightItem);
    const lit = (lightItem && ITEM_REGISTRY[lightItem]?.metadata?._lightRadius) || 0;
    if (lit !== this.builtFor) this.build(lit);
    // Snapped to the art-pixel grid, so the stepped edge doesn't shimmer as the player walks.
    const step = VOID_DARKNESS.pixelSize;
    this.darkness.x = Math.round(playerCenterX / step) * step;
    this.darkness.y = Math.round(playerCenterY / step) * step;
  }

  /** Attaches the shade for `lightItem`'s `_shadeColor`, or detaches it when there is none. */
  private applyShade(lightItem: string | null): void {
    this.shadedFor = lightItem;
    const meta = lightItem ? ITEM_REGISTRY[lightItem]?.metadata : undefined;
    const shading = meta?._shadeColor !== undefined && (meta._shadeStrength ?? 0) > 0;
    if (shading) this.shade.matrix = shadeMatrix(meta!._shadeColor!, meta!._shadeStrength!);
    for (const target of this.shadeTargets) target.filters = shading ? [this.shade] : null;
  }

  /** From viewport.onScaleChange, beside lighting.setScale. */
  setScale(scale: number): void {
    this.scale = scale;
    this.root.scale.set(scale);
    this.builtFor = NaN;
  }

  /** From the window resize handler: a worn light's radius follows the viewport's width. */
  resize(screenWidth: number): void {
    this.screenWidth = screenWidth;
    this.builtFor = NaN;
  }

  /** From syncCameraTransform; pass worldContainer.x / .y. */
  syncTransform(x: number, y: number): void {
    this.root.x = x;
    this.root.y = y;
  }

  /** On transition teardown, beside lighting.clear; `setMap` re-arms it. */
  clear(): void {
    this.setMap(false);
  }

  /** The rings and their frame, past a clear circle `lightRadius` of the viewport's width (0 for none). */
  private build(lightRadius: number): void {
    this.builtFor = lightRadius;
    const lit = lightRadius * (this.screenWidth / this.scale / TILE_SIZE);
    const { outerAlpha, pixelSize } = VOID_DARKNESS;
    // Even, and one texel past the last ring so its edge is drawn by the texture, not the frame.
    const texels = 2 * (Math.ceil(((lit + BASE_RADIUS) * TILE_SIZE) / pixelSize) + 1);
    const half = (texels * pixelSize) / 2;
    const texture = ringsTexture(texels, lit);
    const rings = new Sprite(texture);
    rings.anchor.set(0.5);
    rings.scale.set(pixelSize);
    // The frame's hole is one texel smaller than the texture, so no seam opens between them.
    const inset = half - pixelSize;
    const frame = new Graphics()
      .rect(-OUTER_EXTENT, -OUTER_EXTENT, OUTER_EXTENT * 2, OUTER_EXTENT * 2)
      .fill({ color: 0x000000, alpha: outerAlpha })
      .rect(-inset, -inset, inset * 2, inset * 2)
      .cut();

    for (const child of this.darkness.removeChildren()) child.destroy();
    this.texture?.destroy(true);
    this.texture = texture;
    this.darkness.addChild(frame, rings);
  }
}
