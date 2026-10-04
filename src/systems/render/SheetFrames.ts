/**
 * SheetFrames — which frame of a sheet animation shows after `elapsed` seconds, for sprites that
 * keep their own clock instead of an `AnimationSystem` state: pooled trail particles (hundreds,
 * recycled) and effects that start on a random frame (molotov flames, a burning flare), which
 * `AnimationSystem.play` can't do. Same rules as `AnimationSystem.update`: `fps` paces it, a
 * looping set wraps, a one-shot ends after showing its last frame for a full frame. Pure.
 */
import { FRAME_DURATION, type AnimationSet } from './AnimationSystem';

/** Frames per second a set plays at — its `meta.fps`, else the global `FRAME_DURATION`. */
export function setFps(set: Pick<AnimationSet, 'fps'>): number {
  return set.fps ?? 1 / FRAME_DURATION;
}

/**
 * Frame index at `elapsed` seconds, or null once a one-shot (`loop === false`) has finished.
 * `startFrame` offsets the clock, so a looping effect can begin mid-cycle.
 */
export function frameIndexAt(
  frameCount: number, fps: number, elapsed: number, loop: boolean, startFrame = 0,
): number | null {
  if (frameCount <= 0) return null;
  const frame = Math.floor(elapsed * fps + 1e-9) + startFrame;
  if (loop) return frame % frameCount;
  return frame < frameCount ? frame : null;
}

/** Seconds a one-shot animation runs, last frame included. */
export function oneShotDuration(frameCount: number, fps: number): number {
  return frameCount / fps;
}
