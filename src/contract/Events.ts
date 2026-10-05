/**
 * Events — what happened this tick, for the AI contract's reward and stats.
 *
 * `emit` is called only at the game's existing choke points (see AGENTS.md) and does nothing but
 * queue a record: no gameplay reads the queue, so emitting can never change how the game plays.
 * The loop drains the queue once per iteration and hands it to whoever is listening (the debug
 * bridge, later the headless server); with nobody listening the batch is simply dropped.
 *
 * Two clocks stamp each event. `frame` counts every loop iteration; `tick` counts only the
 * iterations that reach world simulation, so paused and menu frames never advance it — the fitness
 * counts survival in ticks. Both are runtime only and never persisted.
 *
 * **Every event type and payload field is frozen.** Append new types and new fields; never rename,
 * remove, retype or re-mean one.
 */
import type {
  EquipSlot,
  ItemCategoryContract,
  DebuffCategory,
  MenuSurface,
  PickupSource,
  SleepRefusal,
} from './Categories';

export enum ContractEventType {
  ROOM_ENTERED = 'room_entered',
  ENEMY_KILLED = 'enemy_killed',
  ANIMAL_KILLED = 'animal_killed',
  ITEM_PICKED_UP = 'item_picked_up',
  ITEM_DROPPED = 'item_dropped',
  ITEM_USED = 'item_used',
  ITEM_EQUIPPED = 'item_equipped',
  DAMAGE_TAKEN = 'damage_taken',
  HEALED = 'healed',
  DEBUFF_ADDED = 'debuff_added',
  DEBUFF_REMOVED = 'debuff_removed',
  CHEST_OPENED = 'chest_opened',
  DOOR_UNLOCKED = 'door_unlocked',
  SLEEP_STARTED = 'sleep_started',
  SLEEP_ENDED = 'sleep_ended',
  SLEEP_REFUSED = 'sleep_refused',
  DOG_TAMED = 'dog_tamed',
  DOG_DIED = 'dog_died',
  OBJECT_PLACED = 'object_placed',
  MENU_OPENED = 'menu_opened',
  MENU_CLOSED = 'menu_closed',
  PLAYER_DIED = 'player_died',
}

/**
 * Each event's payload. Ids (`room_id`, `item_id`, `enemy_type`, `source`) are content strings,
 * for stats and labels only; anything the policy may read is a contract category.
 */
export interface ContractEventData {
  /** On every map entry (door, new game, resume). `first_visit` is read before the visit is marked. */
  [ContractEventType.ROOM_ENTERED]: { room_id: string; first_visit: boolean };
  /** Every hostile kill, bosses included. `source` is the weapon/item id or hazard that landed it. */
  [ContractEventType.ENEMY_KILLED]: { enemy_type: string; is_boss: boolean; source: string };
  /** Wildlife and wild dogs. */
  [ContractEventType.ANIMAL_KILLED]: { animal_type: string };
  /**
   * One per transfer into the inventory. `first_collection` is false for anything the player put
   * back into the world themselves (dropped, deposited, placed), so summing `count` where it is true
   * counts each world item once.
   */
  [ContractEventType.ITEM_PICKED_UP]: {
    item_id: string;
    count: number;
    item_category: ItemCategoryContract;
    source: PickupSource;
    first_collection: boolean;
  };
  [ContractEventType.ITEM_DROPPED]: { item_id: string; count: number };
  [ContractEventType.ITEM_USED]: { item_id: string; item_category: ItemCategoryContract };
  /** `equipped` false is an unequip. `slot_index` is the weapon slot, -1 for gear. */
  [ContractEventType.ITEM_EQUIPPED]: { item_id: string; slot: EquipSlot; slot_index: number; equipped: boolean };
  /** `source` is an enemy type, item id or affliction; `damage_type` the game's damage type. */
  [ContractEventType.DAMAGE_TAKEN]: { amount: number; source: string; damage_type: string };
  [ContractEventType.HEALED]: { amount: number; source: string };
  [ContractEventType.DEBUFF_ADDED]: { debuff: DebuffCategory; debuff_type: string };
  [ContractEventType.DEBUFF_REMOVED]: { debuff: DebuffCategory; debuff_type: string };
  [ContractEventType.CHEST_OPENED]: { chest_id: string };
  /** `item_id` is the key or tool that opened it. */
  [ContractEventType.DOOR_UNLOCKED]: { door_id: string; item_id: string };
  [ContractEventType.SLEEP_STARTED]: { bed_id: string };
  [ContractEventType.SLEEP_ENDED]: { hp_restored: number };
  [ContractEventType.SLEEP_REFUSED]: { reason: SleepRefusal };
  [ContractEventType.DOG_TAMED]: { dog_id: string };
  [ContractEventType.DOG_DIED]: { dog_id: string };
  /** Tile coordinates. */
  [ContractEventType.OBJECT_PLACED]: { item_id: string; x: number; y: number };
  [ContractEventType.MENU_OPENED]: { surface: MenuSurface };
  [ContractEventType.MENU_CLOSED]: { surface: MenuSurface };
  /** `cause` is the last damage source. */
  [ContractEventType.PLAYER_DIED]: { cause: string };
}

export interface ContractEvent<T extends ContractEventType = ContractEventType> {
  type: T;
  /** World tick it happened on. */
  tick: number;
  /** Loop iteration it happened on. */
  frame: number;
  data: ContractEventData[T];
}

let queue: ContractEvent[] = [];
let tick = 0;
let frameIndex = 0;

/** Queues an event for this tick. No side effects beyond the queue. */
export function emit<T extends ContractEventType>(type: T, data: ContractEventData[T]): void {
  queue.push({ type, tick, frame: frameIndex, data } as ContractEvent);
}

/** Returns every event queued since the last drain, and clears the queue. */
export function drainEvents(): ContractEvent[] {
  const drained = queue;
  queue = [];
  return drained;
}

/** Called once at the top of every loop iteration. */
export function beginFrame(): void {
  frameIndex++;
}

/** Called once per loop iteration that reaches world simulation. */
export function advanceWorldTick(): void {
  tick++;
}

export function getWorldTick(): number {
  return tick;
}

export function getFrameIndex(): number {
  return frameIndex;
}
