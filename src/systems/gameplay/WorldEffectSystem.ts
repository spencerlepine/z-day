/**
 * WorldEffectSystem — draws the ambient effects a map places in its `effects` array (smouldering
 * fires, steam over grates; see `WorldEffectRegistry`). Purely visual: no collider, no state in the
 * store, nothing persisted — the map is the only source, so every visit shows the same effects.
 *
 * Each effect is one looping sprite in the depth-sorted `entityLayer`, its anchor (the sheet's
 * `meta.anchor`, its ground point) on its tile and its zIndex that ground y, so an actor in front
 * covers the smoke column and one behind is covered by it. Each starts on a frame hashed from its
 * id, so neighbours don't flicker in step.
 *
 * Off-screen effects (the camera's view plus `CULL_MARGIN_PX`) are hidden and not advanced, which
 * also pauses their animation. Populated from the three chunk-load sites in `index.ts` like every
 * other chunk population (`spawnForChunk` / `clearAll`).
 *
 * Lives in `gameplay/` because it needs both `render/` (AnimationSystem) and `world/` (MapChunk,
 * culling counts), and those two leaves may not import each other.
 */
import { Container, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { TILE_SIZE } from '../../constants';
import { effectPhase, isWorldEffectType, WORLD_EFFECT_DEFS } from '../../entities/world/WorldEffectRegistry';
import { AnimationSystem } from '../render/AnimationSystem';
import type { MapChunk } from '../world/MapSystem';
import { reportObjectCounts } from '../world/ObjectCulling';

/** Slack round the camera's view before an effect is culled — a tall column's full height. */
const CULL_MARGIN_PX = 2 * TILE_SIZE;

interface PlacedEffect {
  /** AnimationSystem state id; reset on removal. */
  animId: string;
  sprite: Sprite;
}

export class WorldEffectSystem {
  private effects: PlacedEffect[] = [];
  private loaded = false;
  /** A chunk handed in before the sheets arrived (boot), spawned once they do. */
  private pending: MapChunk | null = null;

  constructor(
    private entityLayer: Container,
    private animationSystem: AnimationSystem,
    private camera: Camera,
  ) {}

  /** Loads every effect sheet once. Safe to call `spawnForChunk` before it resolves. */
  async init() {
    const sheets = new Map(Object.values(WORLD_EFFECT_DEFS).map((def) => [def.sheet, def.atlas]));
    await Promise.all([...sheets].map(([sheet, atlas]) => this.animationSystem.load(sheet, atlas)));
    this.loaded = true;
    if (this.pending) this.spawnForChunk(this.pending);
  }

  /** Replaces the effects with the chunk's. Called from the three chunk-load sites in `index.ts`. */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    if (!this.loaded) {
      this.pending = chunk;
      return;
    }
    for (const placement of chunk.effects ?? []) {
      if (!isWorldEffectType(placement.type)) {
        console.warn(`[worldfx] unknown effect type '${placement.type}' (${placement.id})`);
        continue;
      }
      const def = WORLD_EFFECT_DEFS[placement.type];
      const set = this.animationSystem.getSet(def.sheet);
      if (!set) continue;
      const sprite = new Sprite();
      sprite.anchor.set(set.anchor?.x ?? 0.5, set.anchor?.y ?? 1);
      sprite.x = placement.x * TILE_SIZE + TILE_SIZE / 2;
      sprite.y = placement.y * TILE_SIZE + def.groundRow;
      sprite.zIndex = sprite.y;
      this.entityLayer.addChild(sprite);

      const animId = `worldfx_${placement.id}`;
      this.animationSystem.play(animId, def.sheet, def.sheet);
      // A full frame's worth of time per call steps exactly one frame, whatever the sheet's fps.
      const phase = effectPhase(placement.id, set.frameCounts[def.sheet] ?? 0);
      for (let k = 0; k < phase; k++) this.animationSystem.update(animId, Number.POSITIVE_INFINITY);
      sprite.texture = this.animationSystem.update(animId, 0) ?? sprite.texture;
      this.effects.push({ animId, sprite });
    }
  }

  clearAll() {
    this.pending = null;
    for (const fx of this.effects) {
      this.animationSystem.reset(fx.animId);
      fx.sprite.destroy();
    }
    this.effects = [];
  }

  /** Advances the on-screen effects; off-screen ones are hidden and hold their frame. */
  update(dt: number) {
    let visible = 0;
    for (const fx of this.effects) {
      const { sprite } = fx;
      const onScreen = this.camera.isVisible(
        sprite.x - TILE_SIZE / 2 - CULL_MARGIN_PX, sprite.y - sprite.height - CULL_MARGIN_PX,
        TILE_SIZE + 2 * CULL_MARGIN_PX, sprite.height + 2 * CULL_MARGIN_PX,
      );
      sprite.visible = onScreen;
      if (!onScreen) continue;
      visible++;
      const tex = this.animationSystem.update(fx.animId, dt);
      if (tex) sprite.texture = tex;
    }
    reportObjectCounts('worldEffects', visible, this.effects.length);
  }
}
