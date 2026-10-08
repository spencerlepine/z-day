/**
 * CollisionWorld — the single place to ask "what is solid here?".
 *
 * `Physics` is the pure AABB maths and `MapSystem` owns the static tile geometry. This sits
 * between them and answers collision questions about the *whole* world — static tiles plus
 * every dynamic obstacle — so no caller has to assemble that picture itself.
 *
 * It replaces three separate problems:
 *
 * 1. **Hand-assembled dynamic collider lists.** Six call sites wrote
 *    `interactableSystem.getColliders().concat(placingSystem.getColliders())`, allocating two
 *    arrays each time and each having to remember both sources. `PlayerSystem` got it subtly
 *    wrong in a different way — the game loop passed it only the *placing* colliders and it
 *    added the interactable ones itself, so "extraColliders" meant something different for
 *    the player than for every other entity. Adding a third dynamic source meant finding all
 *    six. Now sources register once and every caller reads `dynamicColliders`.
 *
 * 2. **Two divergent line-of-sight implementations.** `CombatSystem` had a tiles-only,
 *    zero-width ray; `EnemySystem` had one that also tested dynamic colliders and swept a
 *    box of a given half-extent (added after grenades were found detonating at the thrower's
 *    feet, having "cleared" a chest corner a hairline ray threaded through). Player gunfire
 *    used the weaker one. There is now one implementation, and the caller chooses width.
 *
 * 3. **The active chunk re-derived everywhere.** Nine sites each ran
 *    `mapSystem.getChunk(gameStore.getState().currentMap)`. The chunk is set once per
 *    transition here instead.
 *
 * **Frame contract:** `refresh()` must be called once per frame, before anything queries
 * `dynamicColliders`. It re-merges the registered providers into one reused array — so the
 * returned array is only valid for the current frame and must not be retained. The providers
 * themselves already cache internally and only rebuild when their contents change, so this
 * is a copy, not a recompute.
 */
import { TILE_SIZE } from '../constants';
import {
  ACTOR_MASS, ActorKind, BodyRule, MoverFlags, SEPARATION, bodyRuleFor,
} from '../entities/actors/ActorCollision';
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';
import { AABB, Physics, Translation } from './Physics';

/** Returns a source's current solid boxes. Called once per frame by `refresh`. */
export type ColliderProvider = () => readonly AABB[];

/**
 * Where a body provider writes the boxes of its actors. A sink rather than a returned array
 * because `Entity.bounds` allocates: `add` copies the four numbers into a pooled box, so a
 * frame of a hundred actors allocates nothing in steady state.
 *
 * `owner` is the actor the box belongs to — the entity object itself. It is what lets a mover
 * leave its *own* body out of `bodiesFor` / `separation`. Identity, not box equality: the
 * list is a snapshot from `refresh()`, and an actor that has stepped since no longer matches
 * its own snapshot by value, so a value test re-found the stale box as "another actor" pressed
 * against the mover and shoved it 2 px further along every frame it moved.
 */
export interface BodySink {
  add(owner: object, x: number, y: number, width: number, height: number): void;
}

/** Writes every live body of one `ActorKind` into the sink. Called once per frame by `refresh`. */
export type BodyProvider = (sink: BodySink) => void;

/** A pooled body: the snapshot box plus the actor it was taken from. */
interface ActorBody extends AABB {
  owner: object;
}

/** The pooled, per-kind body list behind `BodySink`. */
class BodyList implements BodySink {
  /** Live boxes this frame — the first `count` entries of `pool`. */
  readonly boxes: ActorBody[] = [];
  private pool: ActorBody[] = [];

  reset(): void {
    this.boxes.length = 0;
  }

  add(owner: object, x: number, y: number, width: number, height: number): void {
    const i = this.boxes.length;
    let box = this.pool[i];
    if (!box) {
      box = { owner, x: 0, y: 0, width: 0, height: 0 };
      this.pool[i] = box;
    }
    box.owner = owner;
    box.x = x;
    box.y = y;
    box.width = width;
    box.height = height;
    this.boxes.push(box);
  }
}

/** Pixels advanced per line-of-sight sample. Smaller is more accurate but costlier. */
const LOS_STEP = 4;

/**
 * The thinnest collider in the world, in pixels — a building's base strip is 6 px deep.
 * `Physics.resolveCollision` tests only the destination box, so a step longer than this
 * extent can land clean on the far side of a collider it never touched. The sub-step size
 * below is derived from it; if a thinner collider is ever authored, lower this.
 */
export const MIN_COLLIDER_EXTENT = 6;

/**
 * Longest single slice `resolve` moves a body per narrowphase test. Half the thinnest
 * collider, so a slice can never start on one side of it and end on the other: with a step
 * this short, the destination box of any slice that would cross a collider overlaps it. An
 * ordinary walk (~1-2 px/frame) stays at one slice and behaves exactly as before; only the
 * roll, a sprint or a long frame pay for more.
 */
export const MAX_RESOLVE_STEP = MIN_COLLIDER_EXTENT / 2;

/**
 * Furthest a wedged body is pushed free per `resolve`, in pixels. One tile: enough to leave
 * any sub-tile collider or crate in one step, small enough that a body deep in a wall slides
 * out over a few frames rather than teleporting across it.
 */
export const DEPENETRATE_MAX = TILE_SIZE;

/** Options for `hasLineOfSight`. */
export interface LineOfSightOptions {
  /**
   * Half-width of the corridor swept along the ray, in pixels. Zero (the default) tests a
   * hairline ray — correct for "can this enemy see the player", where the thing travelling
   * has no size.
   *
   * Pass the moving object's half-extent when something with a body has to fit: a grenade
   * flies as an 8x8 AABB, and a hairline ray happily threads past a chest corner the box
   * then catches a few pixels later. Sub-tile tile colliders make this a real case, not a
   * theoretical one.
   */
  halfExtent?: number;
  /**
   * Also test the dynamic colliders (crates, chests, placed objects). Default false —
   * true for anything that physically travels, since a grenade stops on a crate exactly as
   * it stops on a wall. Sight checks generally want tiles only.
   */
  includeDynamic?: boolean;
  /**
   * Treat water as open. Water is the one ground tile that collides, so nothing can wade
   * into it — but a bullet, a sight line and a thrown grenade all cross a river, and a
   * zombie standing in one has to be shootable. Default false, so movement-facing callers
   * are unaffected.
   */
  ignoreLiquid?: boolean;
}

export class CollisionWorld {
  private mapSystem: MapSystem;
  private providers: { name: string; get: ColliderProvider }[] = [];
  private actorBlockerProviders: { name: string; get: ColliderProvider }[] = [];

  /** `merged` plus every actor blocker — what a non-player mover treats as solid. Same frame contract. */
  private actorMerged: AABB[] = [];
  /** The actor blockers alone, this frame. */
  private actorBlockerList: AABB[] = [];

  /** Reused merge target — see the frame contract in the class docblock. */
  private merged: AABB[] = [];

  /** Reused scratch buffer for this class's own broadphase queries. */
  private queryBuf: AABB[] = [];

  /** Reused merge of `merged` + a mover's `extra` bodies inside `resolve`. */
  private extraBuf: AABB[] = [];

  /** Reused merge of nearby tiles + `merged` for `depenetrateAgainst`. */
  private depenetrateBuf: AABB[] = [];

  /** Reused subset of `merged` near one segment — see `dynamicNearSegment`. */
  private segmentBuf: AABB[] = [];

  /** One pooled list per `ActorKind`, refilled by the body providers each `refresh`. */
  private bodies: Record<ActorKind, BodyList>;
  private bodyProviders: { kind: ActorKind; write: BodyProvider }[] = [];

  private activeChunk: MapChunk | null = null;

  constructor(mapSystem: MapSystem) {
    this.mapSystem = mapSystem;
    const bodies = {} as Record<ActorKind, BodyList>;
    for (const kind of Object.values(ActorKind)) bodies[kind] = new BodyList();
    this.bodies = bodies;
  }

  /**
   * Registers the source of one actor kind's bodies — the counterpart of
   * `registerColliderProvider` for things that move. Wired once in `index.ts`; the runtime
   * exceptions that aren't in `ACTOR_BLOCKS` live in these providers (the PLAYER provider
   * writes nothing while the player is dead). Several providers may feed one kind.
   */
  registerBodyProvider(kind: ActorKind, write: BodyProvider): void {
    this.bodyProviders.push({ kind, write });
  }

  /**
   * Registers a source of dynamic colliders. Called once per source at wiring time; the
   * `name` is for debugging only. A new kind of world obstacle becomes one registration
   * here rather than an edit at every collision call site.
   */
  registerColliderProvider(name: string, get: ColliderProvider): void {
    this.providers.push({ name, get });
  }

  /**
   * Registers a source of boxes solid to every actor except the player — the doors, stairs and
   * hatches only the player may walk through. Read through `actorColliders` and `resolve(…, actor)`.
   */
  registerActorBlockerProvider(name: string, get: ColliderProvider): void {
    this.actorBlockerProviders.push({ name, get });
  }

  /** The chunk collision is resolved against. Set on load and on every map transition. */
  setActiveChunk(chunk: MapChunk | null): void {
    this.activeChunk = chunk;
  }

  get chunk(): MapChunk | null {
    return this.activeChunk;
  }

  /**
   * Re-merges every provider's colliders. Call once per frame before any query.
   * Length is reset rather than the array replaced, so this allocates nothing in steady
   * state.
   */
  refresh(): void {
    this.merged.length = 0;
    for (const provider of this.providers) {
      const list = provider.get();
      for (let i = 0; i < list.length; i++) this.merged.push(list[i]);
    }
    this.actorBlockerList.length = 0;
    for (const provider of this.actorBlockerProviders) {
      const list = provider.get();
      for (let i = 0; i < list.length; i++) this.actorBlockerList.push(list[i]);
    }
    this.actorMerged.length = 0;
    for (let i = 0; i < this.merged.length; i++) this.actorMerged.push(this.merged[i]);
    for (let i = 0; i < this.actorBlockerList.length; i++) this.actorMerged.push(this.actorBlockerList[i]);
    for (const kind of Object.values(ActorKind)) this.bodies[kind].reset();
    for (const provider of this.bodyProviders) provider.write(this.bodies[provider.kind]);
  }

  /**
   * The actor bodies a mover of `moverKind` must treat as solid this frame — every body whose
   * rule for it is `HARD` — written into `out` for passing to `resolve` as `extra`. The mover's
   * own body (the one whose `owner` is `self`) is left out, so an actor can be both a provider
   * and a mover without blocking on itself. Valid until the next `refresh()`.
   */
  bodiesFor(moverKind: ActorKind, self: object, out: AABB[], flags?: MoverFlags): AABB[] {
    out.length = 0;
    for (const kind of Object.values(ActorKind)) {
      if (bodyRuleFor(moverKind, kind, flags) !== BodyRule.HARD) continue;
      const list = this.bodies[kind].boxes;
      for (let i = 0; i < list.length; i++) {
        const body = list[i];
        if (body.owner === self) continue;
        out.push(body);
      }
    }
    return out;
  }

  /**
   * The soft-separation push on a mover of `moverKind` whose body is currently `selfBox`,
   * written to `out`: for every overlapping body whose rule is `SOFT`, the minimum translation
   * out of it, scaled by the mover's inverse-mass share and `SEPARATION.strength`, summed, and
   * capped at `SEPARATION.maxPushPerFrame`. Zero when nothing overlaps — the common case, and
   * the only work done then is the overlap tests.
   *
   * The caller **adds this to its movement and feeds the sum through `resolve`**, which is what
   * keeps a push from shoving a body into a wall: it is movement like any other. Nothing here
   * moves anything, and the other body is not touched — it gets its own share when it moves.
   * `selfBox` is the mover's box *now* — it may have stepped since `refresh()` — and `self` is
   * what excludes its own snapshot, the same identity rule as `bodiesFor`.
   */
  separation(
    moverKind: ActorKind, self: object, selfBox: AABB, out: Translation, flags?: MoverFlags,
  ): Translation {
    let px = 0;
    let py = 0;
    const selfMass = ACTOR_MASS[moverKind];
    for (const kind of Object.values(ActorKind)) {
      if (bodyRuleFor(moverKind, kind, flags) !== BodyRule.SOFT) continue;
      const share = ACTOR_MASS[kind] / (selfMass + ACTOR_MASS[kind]);
      const list = this.bodies[kind].boxes;
      for (let i = 0; i < list.length; i++) {
        const body = list[i];
        if (body.owner === self) continue;
        if (!Physics.intersects(selfBox, body)) continue;
        const mtv = Physics.minimumTranslation(selfBox, body);
        px += mtv.x * share * SEPARATION.strength;
        py += mtv.y * share * SEPARATION.strength;
      }
    }
    const length = Math.hypot(px, py);
    if (length > SEPARATION.maxPushPerFrame) {
      const k = SEPARATION.maxPushPerFrame / length;
      px *= k;
      py *= k;
    }
    out.x = px;
    out.y = py;
    return out;
  }

  /**
   * Every dynamic obstacle in the world this frame. Valid until the next `refresh()` —
   * don't retain it.
   */
  get dynamicColliders(): readonly AABB[] {
    return this.merged;
  }

  /** `dynamicColliders` plus the actor blockers: every dynamic obstacle to a non-player actor. Same lifetime. */
  get actorColliders(): readonly AABB[] {
    return this.actorMerged;
  }

  /** The actor blockers alone (see `registerActorBlockerProvider`). Same lifetime. */
  get actorBlockers(): readonly AABB[] {
    return this.actorBlockerList;
  }

  /**
   * Solid tile colliders overlapping a world-pixel rect. Thin pass-through to MapSystem's
   * broadphase; `out` is the caller's reused buffer.
   */
  tileCollidersInRect(x: number, y: number, width: number, height: number, out: AABB[]): AABB[] {
    if (!this.activeChunk) {
      out.length = 0;
      return out;
    }
    return this.mapSystem.getCollidersInRect(this.activeChunk, x, y, width, height, out);
  }

  /**
   * Resolves a movement against static tiles and dynamic colliders, returning the offset the
   * mover should apply — the movement actually allowed, plus any push needed to free a body
   * that started the frame inside world geometry.
   *
   * The tile broadphase runs once, over the whole swept box padded by a tile; that only
   * gathers *candidates*. The narrowphase (`Physics.resolveCollision`) tests the destination
   * box alone, so a step longer than a thin collider could land clean on its far side.
   * Steps over `MAX_RESOLVE_STEP` are therefore sliced and resolved one slice at a time,
   * each from where the last one ended, so no slice can cross a collider without its
   * destination overlapping it. A fully-blocked slice ends the walk early — every later
   * slice would start from the same place and fail the same way.
   *
   * Before moving, the body is pushed out of any tile or dynamic collider it already
   * overlaps (`depenetrate`). Physics only *blocks* on overlap, so without this a body one
   * pixel inside a wall — from a corner nudge, a sub-tile collider reaching into an open
   * tile, a crate placed on top of it — would be stuck for good.
   *
   * `extra` is for obstacles that apply to this mover only — the other actors' bodies this
   * mover treats as `HARD`, which is what `bodiesFor` returns. An `extra`
   * box the mover *already* overlaps is skipped for the whole step, and depenetration never
   * considers `extra` at all: two bodies can end up inside each other (a spawn beside the
   * player, a roll that started overlapping), and either blocking on or pushing out of the
   * other would shove both around. Skipping it lets them walk apart under their own
   * movement, while two bodies that start apart can never walk into each other.
   *
   * `actor` is set for every mover but the player: the actor blockers then count as world
   * geometry, blocked on and pushed out of like a crate.
   */
  resolve(
    box: AABB,
    velocity: { x: number; y: number },
    buf: AABB[],
    extra?: readonly AABB[],
    actor = false,
  ): Translation {
    const tiles = this.tileCollidersInRect(
      Math.min(box.x, box.x + velocity.x) - TILE_SIZE,
      Math.min(box.y, box.y + velocity.y) - TILE_SIZE,
      box.width + Math.abs(velocity.x) + TILE_SIZE * 2,
      box.height + Math.abs(velocity.y) + TILE_SIZE * 2,
      buf,
    );

    // World geometry only — the `extra` bodies are deliberately not in this list.
    const world = actor ? this.actorMerged : this.merged;
    const push = this.depenetrateAgainst(box, tiles, world);
    const cur: AABB = { x: box.x + push.x, y: box.y + push.y, width: box.width, height: box.height };

    let dynamic: readonly AABB[] = world;
    if (extra && extra.length > 0) {
      const bodies = this.extraBuf;
      bodies.length = 0;
      for (let i = 0; i < world.length; i++) bodies.push(world[i]);
      for (let i = 0; i < extra.length; i++) {
        if (!Physics.intersects(cur, extra[i])) bodies.push(extra[i]);
      }
      dynamic = bodies;
    }

    const longest = Math.max(Math.abs(velocity.x), Math.abs(velocity.y));
    const slices = Math.max(1, Math.ceil(longest / MAX_RESOLVE_STEP));
    const slice = { x: velocity.x / slices, y: velocity.y / slices };
    let movedX = 0;
    let movedY = 0;
    for (let i = 0; i < slices; i++) {
      const step = Physics.resolveCollision(cur, slice, tiles, dynamic as AABB[]);
      if (step.x === 0 && step.y === 0) break;
      cur.x += step.x;
      cur.y += step.y;
      movedX += step.x;
      movedY += step.y;
    }
    return { x: push.x + movedX, y: push.y + movedY };
  }

  /**
   * The shift that frees `box` from every solid tile and dynamic collider it currently
   * overlaps, along the minimum-translation axis of each and capped at `DEPENETRATE_MAX`
   * per axis. Zero when the box is already clear, which is the overwhelmingly common case.
   *
   * `resolve` applies this to every mover each frame, so callers rarely need it directly;
   * it is exposed for anything that positions a body outside `resolve` — a spawn that has
   * to land *near* a wall rather than reject the spot, a body a door closed on.
   */
  depenetrate(box: AABB, buf: AABB[] = this.queryBuf): Translation {
    const tiles = this.tileCollidersInRect(
      box.x - TILE_SIZE, box.y - TILE_SIZE,
      box.width + TILE_SIZE * 2, box.height + TILE_SIZE * 2,
      buf,
    );
    return this.depenetrateAgainst(box, tiles, this.merged);
  }

  /** Shared body of `depenetrate` and `resolve`, for a tile list the caller already queried. */
  private depenetrateAgainst(box: AABB, tiles: readonly AABB[], dynamic: readonly AABB[]): Translation {
    // Fast path: nothing overlaps, no push. Avoids the merge below on every ordinary frame.
    let overlapping = false;
    for (const c of tiles) {
      if (Physics.intersects(box, c)) { overlapping = true; break; }
    }
    if (!overlapping) {
      for (const c of dynamic) {
        if (Physics.intersects(box, c)) { overlapping = true; break; }
      }
    }
    if (!overlapping) return { x: 0, y: 0 };

    const all = this.depenetrateBuf;
    all.length = 0;
    for (let i = 0; i < tiles.length; i++) all.push(tiles[i]);
    for (let i = 0; i < dynamic.length; i++) all.push(dynamic[i]);
    return Physics.depenetrate(box, all, DEPENETRATE_MAX);
  }

  /**
   * True if `box` overlaps no solid tile.
   *
   * Needed because a whole-tile "is this tile open" test is not enough for placement:
   * tilesets declare *sub-tile* colliders, so a neighbouring solid tile's box can reach a
   * pixel or two into an open one. Landing even 1px inside a collider is wrong even though
   * `resolve` now pushes a body free: the push is along whichever axis is shallower, so a
   * spawn inside a wall pops out on an unchosen side — into the room, or into the hallway.
   *
   * `includeDynamic` also tests crates, closed doors and placed objects — wanted for placing a
   * body, since landing inside a crate wedges it exactly as a wall does. Only as current as
   * the last `refresh()`, so a caller placing right after a map transition refreshes first.
   * Always false with no active chunk: there is no geometry to be clear of yet, and "clear"
   * would let anything land in a wall.
   */
  isBoxClear(box: AABB, includeDynamic = false): boolean {
    if (!this.activeChunk) return false;
    const nearby = this.tileCollidersInRect(
      box.x - TILE_SIZE, box.y - TILE_SIZE,
      box.width + TILE_SIZE * 2, box.height + TILE_SIZE * 2,
      this.queryBuf,
    );
    for (const c of nearby) {
      if (Physics.intersects(box, c)) return false;
    }
    if (includeDynamic) {
      for (const c of this.merged) {
        if (Physics.intersects(box, c)) return false;
      }
    }
    return true;
  }

  /**
   * Whether a world point sits on a liquid surface (water). Used by anything that flies
   * over water and must not survive landing in it — a grenade sinks instead of exploding.
   */
  isLiquidAt(x: number, y: number): boolean {
    if (!this.activeChunk) return false;
    // Sub-tile accurate: the ragged shore tiles are half dry, and only the water's own
    // collider footprint counts — see isLiquidAtPixel.
    return this.mapSystem.isLiquidAtPixel(this.activeChunk, x, y);
  }

  /**
   * Whether a straight segment crosses no collider, tested against the *exact* collider boxes
   * — sub-tile ones included — rather than the tile grid. Static tiles and every dynamic
   * obstacle (closed doors, crates, barricades) both block.
   *
   * Use this for short-range reach checks between two bodies, where `hasLineOfSight`'s
   * whole-tile granularity is wrong: an entity standing in the open half of a tile with a thin
   * wall along its other edge sits in a cell the grid calls solid, so a grid ray from it would
   * be blocked by a wall that isn't between the two at all. Both endpoints are entity centres,
   * which are never inside a collider, so the segment only meets geometry genuinely between them.
   */
  isSegmentClear(fromX: number, fromY: number, toX: number, toY: number): boolean {
    const minX = Math.min(fromX, toX);
    const minY = Math.min(fromY, toY);
    const tiles = this.tileCollidersInRect(
      minX, minY, Math.abs(toX - fromX), Math.abs(toY - fromY), this.queryBuf,
    );
    for (const c of tiles) {
      if (Physics.segmentIntersects(fromX, fromY, toX, toY, c)) return false;
    }
    for (const c of this.dynamicNearSegment(fromX, fromY, toX, toY, 0)) {
      if (Physics.segmentIntersects(fromX, fromY, toX, toY, c)) return false;
    }
    return true;
  }

  /**
   * The dynamic colliders a segment could possibly meet: those whose box overlaps the segment's
   * bounding box, padded by `pad` on every side. One pass over `merged` into a reused buffer.
   *
   * Both segment tests below used to run their inner loop over *every* dynamic collider on the
   * map — `hasLineOfSight` at each of ~20 samples × 5 offsets — which for one holding bloater
   * came to some eleven thousand box tests a frame. Nearly all of those colliders are nowhere
   * near the line; this rejects them once. The bounds are closed (a collider ending exactly on
   * the box's edge is kept), so a caller's verdict is identical to testing the full list.
   */
  private dynamicNearSegment(x0: number, y0: number, x1: number, y1: number, pad: number): readonly AABB[] {
    const out = this.segmentBuf;
    out.length = 0;
    const minX = Math.min(x0, x1) - pad;
    const maxX = Math.max(x0, x1) + pad;
    const minY = Math.min(y0, y1) - pad;
    const maxY = Math.max(y0, y1) + pad;
    const all = this.merged;
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c.x > maxX || c.x + c.width < minX || c.y > maxY || c.y + c.height < minY) continue;
      out.push(c);
    }
    return out;
  }

  /**
   * Whether a straight line from (fromX,fromY) to (toX,toY) is unobstructed.
   *
   * Marches in `LOS_STEP` increments. With a non-zero `halfExtent` it tests the four corners
   * of the swept box plus its centre at each step — a centre-only test can miss a sub-tile
   * collider the box is already overlapping.
   *
   * Returns false if the line leaves the map, so an off-map target is never "visible".
   */
  hasLineOfSight(
    fromX: number, fromY: number,
    toX: number, toY: number,
    opts: LineOfSightOptions = {},
  ): boolean {
    const chunk = this.activeChunk;
    if (!chunk) return false;

    const { halfExtent = 0, includeDynamic = false, ignoreLiquid = false } = opts;
    const solidGrid = ignoreLiquid
      ? this.mapSystem.getProjectileSolidGrid(chunk)
      : this.mapSystem.getSolidGrid(chunk);
    const gridWidth = chunk.width;

    const dx = toX - fromX;
    const dy = toY - fromY;
    const totalDist = Math.sqrt(dx * dx + dy * dy);
    if (totalDist === 0) return true;
    const dirX = dx / totalDist;
    const dirY = dy / totalDist;

    const offsets: ReadonlyArray<readonly [number, number]> = halfExtent > 0
      ? [
          [0, 0],
          [-halfExtent, -halfExtent], [halfExtent, -halfExtent],
          [-halfExtent, halfExtent], [halfExtent, halfExtent],
        ]
      : [[0, 0]];

    // The march below overshoots the far end by up to one LOS_STEP, and every sample is offset
    // by up to halfExtent, so the pre-filter box is padded by both.
    const dynamic = includeDynamic
      ? this.dynamicNearSegment(fromX, fromY, toX, toY, halfExtent + LOS_STEP)
      : null;

    let d = 0;
    while (d < totalDist) {
      d += LOS_STEP;
      const cx = fromX + dirX * d;
      const cy = fromY + dirY * d;
      for (const [ox, oy] of offsets) {
        const rx = cx + ox;
        const ry = cy + oy;
        const col = Math.floor(rx / TILE_SIZE);
        const row = Math.floor(ry / TILE_SIZE);
        if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) return false;
        if (solidGrid[row * gridWidth + col] === 1) return false;
        if (dynamic) {
          for (const c of dynamic) {
            if (rx >= c.x && rx < c.x + c.width && ry >= c.y && ry < c.y + c.height) return false;
          }
        }
      }
    }
    return true;
  }
}
