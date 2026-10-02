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
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';
import { AABB, Physics } from './Physics';

/** Returns a source's current solid boxes. Called once per frame by `refresh`. */
export type ColliderProvider = () => readonly AABB[];

/** Pixels advanced per line-of-sight sample. Smaller is more accurate but costlier. */
const LOS_STEP = 4;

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

  /** Reused merge target — see the frame contract in the class docblock. */
  private merged: AABB[] = [];

  /** Reused scratch buffer for this class's own broadphase queries. */
  private queryBuf: AABB[] = [];

  /** Reused merge of `merged` + a mover's `extra` bodies inside `resolve`. */
  private extraBuf: AABB[] = [];

  private activeChunk: MapChunk | null = null;

  constructor(mapSystem: MapSystem) {
    this.mapSystem = mapSystem;
  }

  /**
   * Registers a source of dynamic colliders. Called once per source at wiring time; the
   * `name` is for debugging only. A new kind of world obstacle becomes one registration
   * here rather than an edit at every collision call site.
   */
  registerColliderProvider(name: string, get: ColliderProvider): void {
    this.providers.push({ name, get });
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
  }

  /**
   * Every dynamic obstacle in the world this frame. Valid until the next `refresh()` —
   * don't retain it.
   */
  get dynamicColliders(): readonly AABB[] {
    return this.merged;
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
   * Resolves a movement against static tiles and dynamic colliders, returning the movement
   * actually allowed. The tile query is a swept box padded by a tile, so a fast step can't
   * tunnel through a wall.
   *
   * `extra` is for obstacles that apply to this mover only — other actors' bodies (the
   * player's roll treats every enemy as solid, a walk only the dogs and a boss). An `extra`
   * box the mover *already* overlaps is skipped: two bodies can end up inside each other
   * (a spawn beside the player, a roll that started overlapping), and since Physics blocks
   * on overlap rather than pushing free, testing it would wedge both. Skipping it lets them
   * walk apart, while two bodies that start apart can never walk into each other.
   */
  resolve(
    box: AABB,
    velocity: { x: number; y: number },
    buf: AABB[],
    extra?: readonly AABB[],
  ): { x: number; y: number } {
    const tiles = this.tileCollidersInRect(
      Math.min(box.x, box.x + velocity.x) - TILE_SIZE,
      Math.min(box.y, box.y + velocity.y) - TILE_SIZE,
      box.width + Math.abs(velocity.x) + TILE_SIZE * 2,
      box.height + Math.abs(velocity.y) + TILE_SIZE * 2,
      buf,
    );
    let dynamic: readonly AABB[] = this.merged;
    if (extra && extra.length > 0) {
      const bodies = this.extraBuf;
      bodies.length = 0;
      for (let i = 0; i < this.merged.length; i++) bodies.push(this.merged[i]);
      for (let i = 0; i < extra.length; i++) {
        if (!Physics.intersects(box, extra[i])) bodies.push(extra[i]);
      }
      dynamic = bodies;
    }
    return Physics.resolveCollision(box, velocity, tiles, dynamic as AABB[]);
  }

  /**
   * True if `box` overlaps no solid tile.
   *
   * Needed because a whole-tile "is this tile open" test is not enough for placement:
   * tilesets declare *sub-tile* colliders, so a neighbouring solid tile's box can reach a
   * pixel or two into an open one. Landing even 1px inside a collider wedges an entity
   * permanently, since Physics resolves against the overlap rather than pushing free of it.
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
    for (const c of this.merged) {
      if (Physics.segmentIntersects(fromX, fromY, toX, toY, c)) return false;
    }
    return true;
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

    const dynamic = includeDynamic ? this.merged : null;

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
