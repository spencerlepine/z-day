/**
 * ActorCollision — who blocks whom, and how hard, in one table.
 *
 * Three systems used to each hand-write their slice of this ("the player is solid to a boss
 * but walks through a horde, except while rolling…"), and the slices had already drifted
 * out of agreement: the dog stayed solid against a dead player while the boss did not, and
 * nothing at all kept a dog out of the Brute. This file is the whole rule set as data;
 * `CollisionWorld.bodiesFor` / `.separation` are the only readers, and every mover goes
 * through them.
 *
 * **Two kinds of blocking, and the distinction is what makes pinning impossible.**
 * - `HARD` is an ordinary solid: `resolve` refuses to move the mover into it, exactly as a
 *   wall. Reserved for the boss ↔ player pair — one body that *should* wall you.
 * - `SOFT` is a separation push: two overlapping bodies each receive a velocity nudge apart,
 *   added to their own movement *before* `resolve`, so the push obeys walls like any other
 *   movement. The mover's own input is always applied in full; bodies only add to it. So a
 *   crowd slows the player (they are pushing through it) but can never form a wall, and a
 *   horde converging on one point spreads itself out instead of stacking into one sprite.
 *
 * **Mass decides who moves.** A soft push is split in inverse proportion to `ACTOR_MASS`:
 * the player (3) shoves a shambler (1) aside and takes a quarter of the correction itself;
 * a boss (8) barely moves for anything. Masses are relative — only the ratios matter.
 */

/** The actor families collision tells apart. A boss is an enemy with its own row. */
export enum ActorKind {
  PLAYER = 'player',
  ENEMY = 'enemy',
  BOSS = 'boss',
  DOG = 'dog',
  RODENT = 'rodent',
  CROW = 'crow',
  BAT = 'bat',
  DEER = 'deer',
}

/** How a mover treats another actor's body. */
export enum BodyRule {
  /** Passes straight through. */
  NONE = 'none',
  /** A solid, like a wall — `resolve` blocks on it. */
  HARD = 'hard',
  /** Overlap produces a push apart, shared by mass. */
  SOFT = 'soft',
}

/**
 * Runtime state that can override the table for one mover for one frame. Deliberately tiny:
 * the only exception worth encoding is the player's roll, which passes *through* a crowd
 * (the roll is the escape from being surrounded). The other runtime exception — a dead
 * player's body blocks nothing — lives in the PLAYER body provider in `index.ts`, which
 * returns no body at all while dead, so it never has to be checked here.
 */
export interface MoverFlags {
  rolling?: boolean;
}

/**
 * `ACTOR_BLOCKS[mover][other]`: does the *mover* (row) treat the *other* (column) as solid,
 * and how. Rows and columns are the eight kinds, in enum order.
 *
 *                Player  Enemy  Boss  Dog  Rodent  Crow  Bat  Deer
 *   Player         —      S      H     S     ·      ·     ·     ·    (S → · while rolling)
 *   Enemy          S      S      S     S     ·      ·     ·     ·
 *   Boss           H      S      —     S     ·      ·     ·     ·
 *   Dog            S      S      S     S     ·      ·     ·     ·
 *   Rodent         ·      ·      ·     ·     ·      ·     ·     ·
 *   Crow           ·      ·      ·     ·     ·      ·     ·     ·
 *   Bat            ·      ·      ·     ·     ·      ·     ·     ·
 *   Deer           ·      ·      ·     ·     ·      ·     ·     ·
 *
 * Rodents, crows, bats and deer collide with nothing and block nothing — an explicit row and column
 * of NONE each, rather than their absence, so the rule is visible. (A deer is shootable, but
 * that is `DeerSystem`'s hit tests, not a body: a herd must never pin the player.) (A crow doesn't even meet
 * walls in flight; see CrowSystem.) The diagonal is SOFT where a kind
 * has several members (enemies, dogs) and NONE where there is only ever one.
 */
export const ACTOR_BLOCKS: Readonly<Record<ActorKind, Readonly<Record<ActorKind, BodyRule>>>> = {
  [ActorKind.PLAYER]: {
    [ActorKind.PLAYER]: BodyRule.NONE,
    [ActorKind.ENEMY]: BodyRule.SOFT,
    [ActorKind.BOSS]: BodyRule.HARD,
    [ActorKind.DOG]: BodyRule.SOFT,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.ENEMY]: {
    [ActorKind.PLAYER]: BodyRule.SOFT,
    [ActorKind.ENEMY]: BodyRule.SOFT,
    [ActorKind.BOSS]: BodyRule.SOFT,
    [ActorKind.DOG]: BodyRule.SOFT,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.BOSS]: {
    [ActorKind.PLAYER]: BodyRule.HARD,
    [ActorKind.ENEMY]: BodyRule.SOFT,
    [ActorKind.BOSS]: BodyRule.NONE,
    [ActorKind.DOG]: BodyRule.SOFT,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.DOG]: {
    [ActorKind.PLAYER]: BodyRule.SOFT,
    [ActorKind.ENEMY]: BodyRule.SOFT,
    [ActorKind.BOSS]: BodyRule.SOFT,
    [ActorKind.DOG]: BodyRule.SOFT,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.RODENT]: {
    [ActorKind.PLAYER]: BodyRule.NONE,
    [ActorKind.ENEMY]: BodyRule.NONE,
    [ActorKind.BOSS]: BodyRule.NONE,
    [ActorKind.DOG]: BodyRule.NONE,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.CROW]: {
    [ActorKind.PLAYER]: BodyRule.NONE,
    [ActorKind.ENEMY]: BodyRule.NONE,
    [ActorKind.BOSS]: BodyRule.NONE,
    [ActorKind.DOG]: BodyRule.NONE,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.BAT]: {
    [ActorKind.PLAYER]: BodyRule.NONE,
    [ActorKind.ENEMY]: BodyRule.NONE,
    [ActorKind.BOSS]: BodyRule.NONE,
    [ActorKind.DOG]: BodyRule.NONE,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
  [ActorKind.DEER]: {
    [ActorKind.PLAYER]: BodyRule.NONE,
    [ActorKind.ENEMY]: BodyRule.NONE,
    [ActorKind.BOSS]: BodyRule.NONE,
    [ActorKind.DOG]: BodyRule.NONE,
    [ActorKind.RODENT]: BodyRule.NONE,
    [ActorKind.CROW]: BodyRule.NONE,
    [ActorKind.BAT]: BodyRule.NONE,
    [ActorKind.DEER]: BodyRule.NONE,
  },
};

/**
 * The table rule for one mover against one other kind, with the runtime flags applied. This
 * is the single lookup `CollisionWorld` makes — nothing else reads `ACTOR_BLOCKS` directly,
 * so the roll exception is expressed exactly once.
 */
export function bodyRuleFor(mover: ActorKind, other: ActorKind, flags?: MoverFlags): BodyRule {
  if (flags?.rolling && mover === ActorKind.PLAYER && other === ActorKind.ENEMY) return BodyRule.NONE;
  return ACTOR_BLOCKS[mover][other];
}

/**
 * Relative mass, for splitting a soft push. A mover's share of the correction is
 * `otherMass / (selfMass + otherMass)` — so against a shambler the player takes a quarter and
 * the shambler three quarters; against a boss an enemy takes eight ninths. Rodents,
 * crows, bats and deer never take part in a push (every rule involving them is NONE), so their entries are nominal.
 */
export const ACTOR_MASS: Readonly<Record<ActorKind, number>> = {
  [ActorKind.BOSS]: 8,
  [ActorKind.PLAYER]: 3,
  [ActorKind.DOG]: 2,
  [ActorKind.ENEMY]: 1,
  [ActorKind.RODENT]: 1,
  [ActorKind.CROW]: 1,
  [ActorKind.BAT]: 1,
  [ActorKind.DEER]: 1,
};

/**
 * Soft-separation tuning.
 *
 * - `strength`: the fraction of the current penetration resolved per frame, before the mass
 *   split. Under 1 so two bodies ease apart over a few frames rather than snapping, which
 *   would read as a hit.
 * - `maxPushPerFrame`: a cap on the total push a mover receives, in pixels, whatever the
 *   crowd. Keeps a body buried in six others from being flung, and keeps the push well
 *   under `MAX_RESOLVE_STEP` so it never costs an extra resolve slice.
 */
export const SEPARATION = {
  strength: 0.5,
  maxPushPerFrame: 2,
} as const;
