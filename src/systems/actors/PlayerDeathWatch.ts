/**
 * PlayerDeathWatch — the latch the game loop's death check goes through, so a death is noticed
 * exactly once however many frames see the player at zero health. That first frame is the one that
 * emits the AI contract's `player_died`, with the last damage source as its cause.
 *
 * Runtime only: a new game or a resume calls `reset`.
 */
import { ContractEventType, emit } from '../../contract/Events';

export class PlayerDeathWatch {
  private dead = false;

  get isDead(): boolean {
    return this.dead;
  }

  /** True only on the first check that finds the player dead. */
  check(health: number, cause: string): boolean {
    if (this.dead || health > 0) return false;
    this.dead = true;
    emit(ContractEventType.PLAYER_DIED, { cause });
    return true;
  }

  reset() {
    this.dead = false;
  }
}
