import { Assets, Rectangle, Texture } from 'pixi.js';

interface FrameDef {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SheetDef {
  image: string;
  size: { w: number; h: number };
  frames: Record<string, FrameDef>;
}

interface AtlasData {
  sheets: Record<string, SheetDef>;
}

// Auto-discover every per-sheet JSON at build time. Each sheet PNG has a
// sibling `.json` (same basename) describing its frames; dropping a new one
// into these folders registers it automatically — no manifest to maintain.
const SHEET_MODULES = import.meta.glob<{ default: SheetDef }>(
  ['/src/assets/sprites/items/*.json', '/src/assets/sprites/world/objects/*.json', '/src/assets/sprites/ui/*.json'],
  { eager: true }
);

class SpriteAtlasManager {
  private data: AtlasData | null = null;
  private sheetTextures = new Map<string, Texture>();
  private frameTextures = new Map<string, Texture>();
  private loadingSheets = new Map<string, Promise<Texture>>();
  private frameLookup = new Map<string, { sheet: string; frame: FrameDef }>();

  /**
   * Builds the frame lookup from every sheet JSON discovered by the glob above.
   * Sheet definitions are inlined at build time, so this is synchronous work;
   * the method stays async only to preserve its call-site contract.
   */
  async load(): Promise<void> {
    const sheetDefs = Object.entries(SHEET_MODULES).map(
      ([path, mod]): [string, SheetDef] => [path, mod.default]
    );

    this.data = { sheets: Object.fromEntries(sheetDefs) };

    for (const [sheetKey, sheetDef] of Object.entries(this.data.sheets)) {
      for (const [frameName, frameDef] of Object.entries(sheetDef.frames)) {
        this.frameLookup.set(frameName, { sheet: sheetKey, frame: frameDef });
      }
    }
  }

  private async ensureSheet(sheetKey: string): Promise<Texture> {
    const cached = this.sheetTextures.get(sheetKey);
    if (cached) return cached;

    const loading = this.loadingSheets.get(sheetKey);
    if (loading) return loading;

    const def = this.data!.sheets[sheetKey];
    const promise = Assets.load(def.image).then((tex: Texture) => {
      tex.source.scaleMode = 'nearest';
      this.sheetTextures.set(sheetKey, tex);
      this.loadingSheets.delete(sheetKey);
      return tex;
    });

    this.loadingSheets.set(sheetKey, promise);
    return promise;
  }

  getTexture(frameName: string): Texture | null {
    const cached = this.frameTextures.get(frameName);
    if (cached) return cached;

    const lookup = this.frameLookup.get(frameName);
    if (!lookup) return null;

    const sheetTex = this.sheetTextures.get(lookup.sheet);
    if (!sheetTex) return null;

    const { x, y, w, h } = lookup.frame;
    const texture = new Texture({
      source: sheetTex.source,
      frame: new Rectangle(x, y, w, h),
    });
    this.frameTextures.set(frameName, texture);
    return texture;
  }

  async getTextureAsync(frameName: string): Promise<Texture | null> {
    const cached = this.frameTextures.get(frameName);
    if (cached) return cached;

    const lookup = this.frameLookup.get(frameName);
    if (!lookup) return null;

    const sheetTex = await this.ensureSheet(lookup.sheet);
    const { x, y, w, h } = lookup.frame;
    const texture = new Texture({
      source: sheetTex.source,
      frame: new Rectangle(x, y, w, h),
    });
    this.frameTextures.set(frameName, texture);
    return texture;
  }

  hasFrame(frameName: string): boolean {
    return this.frameLookup.has(frameName);
  }

  getFramePosition(frameName: string): FrameDef | null {
    const lookup = this.frameLookup.get(frameName);
    return lookup ? lookup.frame : null;
  }

  getSheetImage(frameName: string): string | null {
    const lookup = this.frameLookup.get(frameName);
    if (!lookup) return null;
    return this.data!.sheets[lookup.sheet].image;
  }

  getSheetSize(frameName: string): { w: number; h: number } | null {
    const lookup = this.frameLookup.get(frameName);
    if (!lookup) return null;
    return this.data!.sheets[lookup.sheet].size;
  }

  async preloadAll(): Promise<void> {
    if (!this.data) return;
    await Promise.all(
      Object.keys(this.data.sheets).map(key => this.ensureSheet(key))
    );
  }
}

export const spriteAtlas = new SpriteAtlasManager();

export function spriteIconHtml(frameName: string, cssClass = 'sprite-icon'): string {
  const pos = spriteAtlas.getFramePosition(frameName);
  const sheetImage = spriteAtlas.getSheetImage(frameName);
  if (!pos || !sheetImage) return `<div class="${cssClass}"></div>`;
  const sheetData = spriteAtlas.getSheetSize(frameName);
  if (!sheetData) return `<div class="${cssClass}"></div>`;
  const scaleX = (sheetData.w / pos.w) * 100;
  const scaleY = (sheetData.h / pos.h) * 100;
  const posX = pos.x === 0 ? '0' : `${(pos.x / (sheetData.w - pos.w)) * 100}%`;
  const posY = pos.y === 0 ? '0' : `${(pos.y / (sheetData.h - pos.h)) * 100}%`;
  return `<div class="${cssClass}" style="background-image:url(${sheetImage});background-size:${scaleX}% ${scaleY}%;background-position:${posX} ${posY};width:100%;height:100%;image-rendering:pixelated;"></div>`;
}
