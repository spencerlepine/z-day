/**
 * Bat — runtime instance of a spawned ambient bat.
 *
 * `AiActor(Entity)`, exactly as `Crow` is and for the same reasons: pure decoration. No health,
 * no damage, not a collider, an explicit row of NONE in `ActorCollision`, absent from every
 * target-acquisition list.
 *
 * **`x` / `y` are the ground point under the bat, even in flight and while hanging** — the hitbox
 * is what sits flush against the wall it roosts on; the sprite draws the bat hanging above it.
 * Altitude is a purely visual lift that `BatSystem` subtracts from the sprite.
 *
 * Ephemeral: re-rolled per chunk like crows, nothing in `gameStore`.
 */
import { Graphics } from 'pixi.js';
import { AiActor, Entity } from '../Entity';
import { randomInRange, rollWithPersonality } from './AiConfig';
import { BAT_AI_CONFIG, BatType, BatTypeDef } from './BatTypes';

/** Bat AI states — the crow's, with HANGING for PERCHED. A bat never leaves the map: it can't fly through the walls. */
export enum BatState {
  /** Roosting against a solid. The only state the player can startle it from. */
  HANGING = 'hanging',
  /** An unhurried flight to a new roost. */
  FLYING = 'flying',
  /** Startled: flying to a roost away from the player. */
  FLEEING = 'fleeing',
}

export class Bat extends AiActor(Entity) {
  typeName: BatType;
  typeDef: BatTypeDef;
  state: BatState = BatState.HANGING;

  /** Seconds left on the roost before the next flight. */
  hangTimer = 0;
  /** Seconds until the next squeak. */
  squeakTimer = 0;
  /** Visual lift in px above the fly sheet's own height while airborne; 0 once hanging (see `perchLiftPx`). */
  altitude = 0;
  /**
   * Whether the current flight ends on a roost. A flight that doesn't is a free one, to a random
   * clear spot in the air; it chains into another, and `perchSearchTimer` looks for a roost along the way.
   */
  landsAtEnd = false;
  /**
   * The flight's position along its straight line to the target (`x`/`y` add the weave to it), and where
   * that line started. A weave is the line's sideways offset: see `weaveAmp`.
   */
  baseX = 0;
  baseY = 0;
  legStartX = 0;
  legStartY = 0;
  /** Peak sideways swing of this flight's weave in px (signed: which way it swings first), 0 for none. */
  weaveAmp = 0;
  /** Swings (full left-right waves) over the flight. */
  weaveCycles = 1;
  /** Heading (radians, y-down) of the current flight, so the next free leg can curve on from it; null once hanging. */
  flightHeading: number | null = null;
  /** Seconds until a free flight next looks for a wall to hang from. */
  perchSearchTimer = 0;
  /** Seconds before a free flight with nowhere to go tries again. */
  repickTimer = 0;
  /**
   * Px the hanging sprite is drawn above its hitbox, so a bat sits partway up the wall face it hangs
   * under instead of along the wall's bottom edge. Visual only; set on landing from the wall's depth.
   */
  perchLiftPx = 0;
  /** `perchLiftPx` of the roost the current flight is heading to (0 for a free flight). */
  targetLiftPx = 0;
  /**
   * The side wall it hangs against: `east` (a solid right of its hitbox), `west`, or null (a south
   * face, or none). Set on landing; `BatSystem.syncDisplay` slides the art flush against that wall.
   */
  perchSide: 'east' | 'west' | null = null;
  /** Seconds before a hanging bat that found nowhere to flee tries again. */
  startleRetry = 0;
  /** Ground-level shadow shown while airborne. Owned by BatSystem. */
  shadow: Graphics | null = null;

  constructor(id: string, typeName: BatType, typeDef: BatTypeDef, x: number, y: number) {
    super(id, x, y, typeDef.stats);
    this.typeName = typeName;
    this.typeDef = typeDef;
    this.squeakTimer = randomInRange(typeDef.sounds.squeakIntervalRange);
    const { wander } = BAT_AI_CONFIG;
    this.hangTimer = rollWithPersonality(wander.pause, 1 - this.wanderSeed, wander.personalityWeight);
  }
}
