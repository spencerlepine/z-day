/**
 * FixedStep — turns wall-clock animation frames into whole simulation ticks of `SIM_DT`.
 *
 * The browser driver feeds each `requestAnimationFrame` timestamp to `FixedStepClock.advance`,
 * runs `runTick()` as many times as it says, then renders once. The gap is clamped to
 * `MAX_FRAME_DT` before it is banked, and at most `MAX_CATCH_UP_TICKS` run per frame, so a stall
 * freezes the world rather than fast-forwarding it. A 144 Hz display runs zero ticks on some
 * frames; the input sources latch presses until a tick reads them (see `KeyboardFrameSource`).
 *
 * No interpolation: the scene is pixel art, and a tick at 60/s is what each rendered frame shows.
 */
import { MAX_FRAME_DT, SIM_DT } from './constants';
import { advanceWorldTick } from './contract/Events';
import { advanceWorldClock } from './state/globalStore';

/** Most ticks one animation frame may run; any further backlog is dropped. */
export const MAX_CATCH_UP_TICKS = 3;

/**
 * How close, in seconds, a frame gap must be to a whole or half tick to be read as exactly that.
 * Display timestamps jitter by a fraction of a millisecond; on a 60 Hz screen that would otherwise
 * straddle the tick boundary and alternate 0- and 2-tick frames, a visible stutter.
 */
const VSYNC_SNAP_S = 0.0005;

/** Gaps (in ticks) snapped to: 120 Hz, 60 Hz and 30 Hz displays. */
const VSYNC_MULTIPLES = [0.5, 1, 2];

export class FixedStepClock {
  private acc = 0;
  private last: number | null = null;

  /** Banks one animation frame (timestamp in ms) and returns how many ticks to run now. */
  advance(nowMs: number): number {
    if (this.last === null) {
      this.last = nowMs;
      return 0;
    }
    let dt = Math.min(Math.max(0, (nowMs - this.last) / 1000), MAX_FRAME_DT);
    this.last = nowMs;
    for (const k of VSYNC_MULTIPLES) {
      if (Math.abs(dt - k * SIM_DT) < VSYNC_SNAP_S) dt = k * SIM_DT;
    }
    this.acc += dt;
    let ticks = 0;
    while (this.acc >= SIM_DT && ticks < MAX_CATCH_UP_TICKS) {
      this.acc -= SIM_DT;
      ticks++;
    }
    if (this.acc >= SIM_DT) this.acc = 0;
    return ticks;
  }
}

/**
 * The one place game time moves forward: the contract's world tick and the world clock, by exactly
 * one `SIM_DT`. Called once by each `runTick` that reaches world simulation.
 */
export function advanceWorldTime(): void {
  advanceWorldTick();
  advanceWorldClock(SIM_DT);
}
