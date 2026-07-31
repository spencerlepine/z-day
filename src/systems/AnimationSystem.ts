/**
 * AnimationSystem — sprite frame sequencing and state machine.
 *
 * Each animation set is loaded from a spritesheet JSON atlas.
 * Frame keys follow the pattern: "{animationName}_{frameIndex}"
 * Animation names are derived by stripping the trailing _N from frame keys.
 *
 * State machine per entity tracks: current animation name, elapsed time, frame index.
 * Calling play() with a new animation resets the frame counter.
 * Calling update() advances the frame based on elapsed dt and frameDuration.
 */
import { Assets, Spritesheet, Texture } from 'pixi.js';
import { resolveAssetPath } from '../utils/assetPath';

/**
 * Seconds each animation frame is held — the global playback speed for every
 * animated sprite. Lower is faster. Callers that need to know how long a whole
 * sequence runs (e.g. the enemy spawn emergence) multiply this by their frame count.
 */
export const FRAME_DURATION = 0.10;

export interface AnimationSet {
  textures: Record<string, Texture>;
  frameCounts: Record<string, number>;
  frameWidth: number;
  frameHeight: number;
}

export class AnimationSystem {
  private sets = new Map<string, AnimationSet>();
  private states = new Map<string, { animation: string; setName: string; elapsed: number; frameIndex: number }>();
  private frameDuration = FRAME_DURATION;

  /** Loads a spritesheet + JSON atlas pair and registers it under `name`. */
  async load(name: string, jsonPath: string) {
    const response = await fetch(resolveAssetPath(jsonPath));
    const data = await response.json();

    const imagePath = jsonPath.replace(/[^/]+$/, data.meta.image);
    const texture = await Assets.load(resolveAssetPath(imagePath));
    texture.source.scaleMode = 'nearest';

    const sheet = new Spritesheet(texture, data);
    await sheet.parse();

    const frameCounts: Record<string, number> = {};
    for (const key of Object.keys(data.frames)) {
      const animName = key.replace(/_\d+$/, '');
      frameCounts[animName] = (frameCounts[animName] || 0) + 1;
    }

    const firstFrame = Object.values(data.frames)[0] as { frame: { w: number; h: number } };
    const frameWidth = firstFrame.frame.w;
    const frameHeight = firstFrame.frame.h;

    this.sets.set(name, { textures: sheet.textures, frameCounts, frameWidth, frameHeight });
  }

  getSet(name: string): AnimationSet | undefined {
    return this.sets.get(name);
  }

  /**
   * Switches an entity to an animation, restarting from frame 0. Re-requesting the
   * animation already playing is a no-op, so callers can call this every frame.
   */
  play(entityId: string, animation: string, setName?: string) {
    const current = this.states.get(entityId);
    if (current?.animation === animation) return;
    const resolvedSet = setName ?? animation.split('_')[0];
    this.states.set(entityId, { animation, setName: resolvedSet, elapsed: 0, frameIndex: 0 });
  }

  /**
   * Drops an entity's animation state so the next play() starts from frame 0 even if
   * it requests the animation that was already running (which play() otherwise skips).
   */
  /** Test-only: live animation-state count, used by the perf harness to detect leaks. */
  debugStateCount(): number {
    return this.states.size;
  }

  reset(entityId: string) {
    this.states.delete(entityId);
  }

  /**
   * Advances an entity's animation by `dt` and returns the texture to display,
   * or null if the entity has no animation or the set/frame is missing.
   * Animations loop — the frame index wraps back to 0 past the last frame.
   */
  update(entityId: string, dt: number, frameDuration?: number): Texture | null {
    const state = this.states.get(entityId);
    if (!state) return null;

    const set = this.sets.get(state.setName);
    if (!set) return null;

    const maxFrames = set.frameCounts[state.animation];
    if (!maxFrames) return null;

    const duration = frameDuration ?? this.frameDuration;
    state.elapsed += dt;
    if (state.elapsed >= duration) {
      state.elapsed = 0;
      state.frameIndex = (state.frameIndex + 1) % maxFrames;
    }

    const frameKey = `${state.animation}_${state.frameIndex}`;
    return set.textures[frameKey] ?? null;
  }
}
