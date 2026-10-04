/**
 * Emitters — when to drop a trail particle. Pure and `dt`-driven, so a trail looks the same at any
 * frame rate and freezes with the game.
 *
 * - `DistanceEmitter`: one particle every `spacing` px of path travelled — the rocket's smoke and
 *   the flare's sparks. By distance, not time, so a fast frame can't leave a gap in the line.
 * - `RateEmitter`: so many particles a second — a held spray, whose origin barely moves.
 */

export class DistanceEmitter {
  readonly spacing: number;
  private lastX = 0;
  private lastY = 0;
  private started = false;
  /** Path px since the last particle. */
  private carried = 0;

  constructor(spacing: number) {
    this.spacing = spacing;
  }

  /** Begins the trail at a point (emitting one particle there). */
  start(x: number, y: number, emit: (x: number, y: number) => void): void {
    this.lastX = x;
    this.lastY = y;
    this.carried = 0;
    this.started = true;
    emit(x, y);
  }

  /**
   * The source has moved to (x, y): emits one particle every `spacing` px along the straight
   * segment from its last position, carrying the remainder into the next call.
   */
  moveTo(x: number, y: number, emit: (x: number, y: number) => void): void {
    if (!this.started) { this.start(x, y, emit); return; }
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      let d = this.spacing - this.carried;
      while (d <= len) {
        emit(this.lastX + (dx * d) / len, this.lastY + (dy * d) / len);
        d += this.spacing;
      }
      this.carried = len - (d - this.spacing);
    }
    this.lastX = x;
    this.lastY = y;
  }
}

export class RateEmitter {
  /** Particles per second. */
  rate: number;
  private owed = 0;

  constructor(rate: number) {
    this.rate = rate;
  }

  /** How many particles fall due over `dt` seconds, carrying the fraction. */
  advance(dt: number): number {
    this.owed += this.rate * dt;
    const n = Math.floor(this.owed);
    this.owed -= n;
    return n;
  }

  reset(): void {
    this.owed = 0;
  }
}

/**
 * Launch speed (px/s) for a particle that should drift `distance` px over `lifetime` seconds
 * while slowing under exponential `drag` (per second): v(t) = v0·e^(−drag·t).
 */
export function launchSpeedFor(distance: number, lifetime: number, drag: number): number {
  if (lifetime <= 0) return 0;
  if (drag <= 0) return distance / lifetime;
  return (distance * drag) / (1 - Math.exp(-drag * lifetime));
}
