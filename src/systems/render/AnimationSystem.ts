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
import { resolveAssetPath } from '../../utils/assetPath';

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
  /** Cached result of `headroom()`; absent until first asked. */
  headroom?: number;
  /** Playback rate from the atlas `meta.fps`; absent = `FRAME_DURATION` per frame. */
  fps?: number;
  /** From `meta.loop`; `false` holds the last frame instead of wrapping. Absent = loops. */
  loop?: boolean;
  /** `meta.anchor` normalised to 0..1 of the cell (`x / frameWidth`, `y / frameHeight`). */
  anchor?: { x: number; y: number };
}

export class AnimationSystem {
  private sets = new Map<string, AnimationSet>();
  private states = new Map<string, { animation: string; setName: string; elapsed: number; frameIndex: number; finished: boolean }>();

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

    const set: AnimationSet = { textures: sheet.textures, frameCounts, frameWidth, frameHeight };
    const meta = data.meta ?? {};
    if (typeof meta.fps === 'number' && meta.fps > 0) set.fps = meta.fps;
    if (typeof meta.loop === 'boolean') set.loop = meta.loop;
    if (meta.anchor && typeof meta.anchor.x === 'number' && typeof meta.anchor.y === 'number') {
      set.anchor = { x: meta.anchor.x / frameWidth, y: meta.anchor.y / frameHeight };
    }
    this.sets.set(name, set);
  }

  getSet(name: string): AnimationSet | undefined {
    return this.sets.get(name);
  }

  /**
   * Rows of transparent padding above the art in a set — the smallest gap, across every frame,
   * between a cell's top edge and its first opaque pixel. So it is where the character's head
   * actually is, for anything that has to sit just above it rather than above the whole cell.
   *
   * Measured from the pixels once and cached, so new art needs no hand-entered offset. Returns 0
   * (the cell top) for an unknown set or where pixels can't be read, which is a safe placement.
   */
  headroom(name: string): number {
    const set = this.sets.get(name);
    if (!set) return 0;
    if (set.headroom !== undefined) return set.headroom;

    const frames = Object.values(set.textures);
    const image = frames[0]?.source.resource as CanvasImageSource | undefined;
    const ctx = image ? document.createElement('canvas').getContext('2d', { willReadFrequently: true }) : null;
    if (!image || !ctx) return (set.headroom = 0);

    const { pixelWidth: width, pixelHeight: height } = frames[0].source;
    ctx.canvas.width = width;
    ctx.canvas.height = height;
    ctx.drawImage(image, 0, 0);
    const alpha = ctx.getImageData(0, 0, width, height).data;

    let min = set.frameHeight;
    for (const { frame } of frames) {
      // Only rows above the best found so far can improve on it.
      for (let row = 0; row < Math.min(min, frame.height); row++) {
        const rowStart = ((frame.y + row) * width + frame.x) * 4;
        let opaque = false;
        for (let col = 0; col < frame.width && !opaque; col++) {
          opaque = alpha[rowStart + col * 4 + 3] > 0;
        }
        if (opaque) {
          min = row;
          break;
        }
      }
    }
    // An all-transparent set has no head to sit over; fall back to the cell top.
    return (set.headroom = min === set.frameHeight ? 0 : min);
  }

  /**
   * Switches an entity to an animation, restarting from frame 0. Re-requesting the
   * animation already playing is a no-op, so callers can call this every frame.
   * `startFrame` begins the animation partway in instead of at frame 0.
   */
  play(entityId: string, animation: string, setName?: string, startFrame = 0) {
    const current = this.states.get(entityId);
    if (current?.animation === animation) return;
    const resolvedSet = setName ?? animation.split('_')[0];
    this.states.set(entityId, { animation, setName: resolvedSet, elapsed: 0, frameIndex: startFrame, finished: false });
  }

  /** Test-only: live animation-state count, used by the perf harness to detect leaks. */
  debugStateCount(): number {
    return this.states.size;
  }

  /**
   * Drops an entity's animation state so the next play() starts from frame 0 even if
   * it requests the animation that was already running (which play() otherwise skips).
   */
  reset(entityId: string) {
    this.states.delete(entityId);
  }

  /**
   * True once a non-looping animation has shown its last frame for a full frame duration.
   * Always false for looping sets and for an entity with no animation.
   */
  isFinished(entityId: string): boolean {
    return this.states.get(entityId)?.finished ?? false;
  }

  /**
   * Advances an entity's animation by `dt` and returns the texture to display,
   * or null if the entity has no animation or the set/frame is missing.
   * Animations loop — the frame index wraps back to 0 past the last frame — unless the set's
   * `loop` is false, which holds the last frame (see `isFinished`). With no `frameDuration`
   * the set's `fps` sets the pace, else `FRAME_DURATION`.
   */
  update(entityId: string, dt: number, frameDuration?: number): Texture | null {
    const state = this.states.get(entityId);
    if (!state) return null;

    const set = this.sets.get(state.setName);
    if (!set) return null;

    const maxFrames = set.frameCounts[state.animation];
    if (!maxFrames) return null;

    const duration = frameDuration ?? (set.fps ? 1 / set.fps : FRAME_DURATION);
    state.elapsed += dt;
    if (state.elapsed >= duration) {
      state.elapsed = 0;
      if (set.loop === false && state.frameIndex === maxFrames - 1) state.finished = true;
      else state.frameIndex = (state.frameIndex + 1) % maxFrames;
    }

    const frameKey = `${state.animation}_${state.frameIndex}`;
    return set.textures[frameKey] ?? null;
  }
}
