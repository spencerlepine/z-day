/**
 * ParticlePool — a fixed-capacity pool for short-lived effect objects (the trail particles'
 * sprites), so a held flamethrower recycles a few hundred sprites instead of allocating one per
 * particle.
 *
 * **The cap is hard and never stalls.** Asking for one more than `capacity` recycles the oldest
 * live item — at that density the oldest particle is nearly spent, so the cut is invisible —
 * rather than refusing (a gap in the stream) or growing. Pure: knows nothing about Pixi.
 */
export class ParticlePool<T> {
  readonly capacity: number;
  private readonly create: () => T;
  private free: T[] = [];
  /** Live items, oldest first. */
  private live: T[] = [];

  constructor(capacity: number, create: () => T) {
    this.capacity = capacity;
    this.create = create;
  }

  get liveCount(): number {
    return this.live.length;
  }

  /** Live items, oldest first. Don't mutate; use `release`. */
  get items(): readonly T[] {
    return this.live;
  }

  /**
   * A free item, made live — the oldest live one if the pool is at capacity. `recycled` is the
   * item that was taken from the live set to make room (the caller resets it), else null.
   */
  acquire(): { item: T; recycled: boolean } {
    if (this.live.length >= this.capacity) {
      const item = this.live.shift()!;
      this.live.push(item);
      return { item, recycled: true };
    }
    const item = this.free.pop() ?? this.create();
    this.live.push(item);
    return { item, recycled: false };
  }

  /** Returns a live item to the free list. */
  release(item: T): void {
    const i = this.live.indexOf(item);
    if (i < 0) return;
    this.live.splice(i, 1);
    this.free.push(item);
  }

  /** Releases every live item whose `isDone` is true, in one pass. */
  releaseWhere(isDone: (item: T) => boolean): void {
    let w = 0;
    for (let r = 0; r < this.live.length; r++) {
      const item = this.live[r];
      if (isDone(item)) this.free.push(item);
      else this.live[w++] = item;
    }
    this.live.length = w;
  }

  /** Every live item back to the free list. */
  releaseAll(): void {
    for (const item of this.live) this.free.push(item);
    this.live.length = 0;
  }
}
