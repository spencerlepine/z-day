/**
 * RadarSampler — the radar's contact sampling, behind the minimap HUD's radar mode. It draws
 * nothing; it only decides *which* entities are contacts and *when* that set is refreshed. It
 * sits in `components/` rather than inside the minimap so the rules stay testable on their own.
 *
 * The rules that give a radar its feel live here, so no surface can quietly break one:
 *
 * - **Contacts are latched, not live.** The set is re-sampled once per `intervalSeconds` and
 *   sits frozen in between. A player looking at a red blip cannot tell whether it is closing or
 *   retreating until the next sweep — that staleness is what a mechanical radar costs you.
 * - **The clock is accumulated `dt`, never `Date.now()`.** Owners call `update(dt)` only from
 *   the live-gameplay branch of the game loop, so pausing, menus, transitions and hit-stop all
 *   freeze the sweep with no pause flag reaching this file.
 * - **Range tests compare squared distances**, so nothing takes a square root per entity.
 * - **A boss is an ordinary hostile contact.** It is a member of `getEnemies()` like any other.
 *
 * Each contact records its **world position** as well as its offset from the player at the
 * instant of the sweep. A map whose terrain scrolls under the player (the minimap) must
 * re-project the world position every frame, or a latched blip would drift along with the
 * player between sweeps.
 *
 * Only the enemy system is sampled, which is the whole of why the radar shows hostiles only.
 */
import { TILE_SIZE } from '../../constants';
// Type-only: the source is injected after construction, the same shape SlotBarHUD uses.
import type { EnemySystem } from '../../systems/actors/EnemySystem';

/** What a contact represents. An enum rather than string literals — see CLAUDE.md. */
export enum ContactKind {
  HOSTILE = 'hostile',
}

/** One latched contact: where it was when the sweep last passed, and what it was. */
export interface RadarContact {
  /** World position (map-local pixels) of the entity's centre at sample time. */
  worldX: number;
  worldY: number;
  /** Offset from the player's centre at sample time, in pixels. */
  dx: number;
  dy: number;
  kind: ContactKind;
}

/** The sweep's origin — in the game, the `player` façade. Anything with a centre will do. */
export interface RadarOrigin {
  readonly centerX: number;
  readonly centerY: number;
}

/** The narrow slice of the system the sampler reads, so a test can hand it plain objects. */
type EnemySource = Pick<EnemySystem, 'getEnemies'>;

export class RadarSampler {
  /** The latched set, rebuilt in place on each sweep. Read it, don't keep a reference to it. */
  readonly contacts: RadarContact[] = [];
  private sampleTimer = 0;
  private readonly rangeSq: number;
  private enemySystem: EnemySource | null = null;

  constructor(
    private readonly origin: RadarOrigin,
    /** How far outward the sweep reaches, in tiles. */
    rangeTiles: number,
    /** Seconds between re-samples. */
    private readonly intervalSeconds: number,
  ) {
    const rangePx = rangeTiles * TILE_SIZE;
    this.rangeSq = rangePx * rangePx;
  }

  setEnemySystem(sys: EnemySource) { this.enemySystem = sys; }

  /**
   * Advances the clock and re-samples when it rolls over. Returns whether it did, so the owner
   * redraws only on a sweep — between rollovers the contacts already on screen are the answer.
   */
  update(dt: number): boolean {
    this.sampleTimer += dt;
    if (this.sampleTimer < this.intervalSeconds) return false;
    // Subtract rather than zero, so a long frame doesn't quietly shorten the next interval.
    this.sampleTimer -= this.intervalSeconds;
    this.sample();
    return true;
  }

  /**
   * Drops the latched set without touching the clock — for a map change, after which every
   * latched world position belongs to a map that is no longer loaded. The next sweep comes on
   * its usual schedule, so walking through a door cannot be used to force an early re-sample.
   */
  clear() {
    this.contacts.length = 0;
  }

  /** Rebuilds the latched set from this instant's world state. */
  private sample() {
    // Hoisted: `player` is a façade over the store, so each read is a store read.
    const originX = this.origin.centerX;
    const originY = this.origin.centerY;

    this.contacts.length = 0;
    for (const enemy of this.enemySystem?.getEnemies() ?? []) {
      this.add(enemy.centerX, enemy.centerY, originX, originY, ContactKind.HOSTILE);
    }
  }

  /** Adds one contact, or nothing if it is outside the sweep's reach. */
  private add(worldX: number, worldY: number, originX: number, originY: number, kind: ContactKind) {
    const dx = worldX - originX;
    const dy = worldY - originY;
    if (dx * dx + dy * dy > this.rangeSq) return;
    this.contacts.push({ worldX, worldY, dx, dy, kind });
  }
}
