/**
 * AgentBridge — the in-browser handle an external driver (a Playwright proof of concept) plays the
 * game through. Exposed as `window.__zdayAgent` in dev builds only (see `index.ts`).
 *
 * While attached, its frames **replace** human input entirely, so a keyboard or pad can't leak
 * into an AI run. Frames queue: each loop iteration takes the next one, and once the queue is
 * empty the last frame keeps being held. So `setFrame(A)` then `setFrame(none)` is a one-frame tap
 * however fast the driver calls them, and a held direction needs only one call.
 *
 * Events are buffered here only while attached (the loop drains the game's queue every iteration
 * either way), and capped so a driver that never drains can't grow memory without bound.
 */
import { type ControllerFrame, EMPTY_FRAME, parseControllerFrame } from './ControllerFrame';
import type { ContractEvent } from './Events';
import { meta, type ContractMeta } from './meta';
import type { Observation } from './Observation';

/** Most events held for an undrained driver; older ones are dropped first. */
const MAX_BUFFERED_EVENTS = 10_000;

export interface AgentHandle {
  meta(): ContractMeta;
  attach(): void;
  detach(): void;
  /** Validates and queues one frame; throws on an invalid one. */
  setFrame(frame: unknown): void;
  observe(): Observation;
  drainEvents(): ContractEvent[];
}

export class AgentBridge {
  private attached = false;
  private queue: ControllerFrame[] = [];
  private current: ControllerFrame = EMPTY_FRAME;
  private events: ContractEvent[] = [];
  private observe: () => Observation;

  constructor(observe: () => Observation) {
    this.observe = observe;
  }

  attach() {
    this.attached = true;
    this.queue = [];
    this.current = EMPTY_FRAME;
    this.events = [];
  }

  detach() {
    this.attached = false;
    this.queue = [];
    this.current = EMPTY_FRAME;
    this.events = [];
  }

  setFrame(raw: unknown) {
    this.queue.push(parseControllerFrame(raw));
  }

  /**
   * This loop iteration's frame, given the human one: the human frame while detached; while
   * attached, the bridge's and never the human's.
   */
  select(human: ControllerFrame): ControllerFrame {
    return this.attached ? this.nextFrame() : human;
  }

  /** The next queued frame, or the last one again. */
  private nextFrame(): ControllerFrame {
    const next = this.queue.shift();
    if (next) this.current = next;
    return this.current;
  }

  /** Called by the loop with each iteration's drained events. */
  record(events: readonly ContractEvent[]) {
    if (!this.attached || events.length === 0) return;
    this.events.push(...events);
    if (this.events.length > MAX_BUFFERED_EVENTS) this.events.splice(0, this.events.length - MAX_BUFFERED_EVENTS);
  }

  drainEvents(): ContractEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  /** The plain-object handle for `window`. */
  handle(): AgentHandle {
    return {
      meta: () => meta(),
      attach: () => this.attach(),
      detach: () => this.detach(),
      setFrame: (frame) => this.setFrame(frame),
      observe: () => this.observe(),
      drainEvents: () => this.drainEvents(),
    };
  }
}
