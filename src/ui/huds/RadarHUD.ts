/**
 * RadarHUD — the circular tactical scope at top-right, showing nearby entities as blips.
 *
 * It draws **no world tiles**: only chrome (disc, border ring, range rings, spokes) plus one blip
 * per nearby entity, red for hostile and green for friendly. North is up and the scope does
 * **not** rotate with the player's facing, so a blip's position is read the same way every time.
 *
 * Two decisions carry the whole feel, and both are easy to "fix" into something worse:
 *
 * **Blips are latched, not live.** The set is re-sampled once per `RADAR_SWEEP_INTERVAL` and
 * sits frozen at those positions in between. That staleness *is* the feature — a player looking
 * at a red blip cannot tell whether it is closing or retreating until the next sweep, which is
 * exactly what a mechanical radar costs you. Sampling every frame would turn it into a live
 * tracker and give away far more than intended.
 *
 * **The sample clock is accumulated `dt`, never `Date.now()`.** `update(dt)` is called only
 * from the live-gameplay branch of the game loop, so pausing, the inventory, a chest, a room
 * transition and hit-stop all freeze the sweep for free — no pause flag ever reaches this file.
 * A wall-clock deadline could not do that: it would keep ticking behind a menu and the player
 * would come back to a scope that had silently re-sampled. (Same reasoning as buff timers.)
 *
 * The rotating sweep wedge is **commented out, not deleted** (see `.radar-sweep` below): the
 * spinner read as busy chrome over a scope this small. It is left in place because it is the one
 * piece that would have to agree with the sample clock if it came back — a CSS animation is not
 * dt-driven, so it would keep spinning while the world is frozen and drift out of phase with the
 * samples it is supposed to be causing, which is why `setVisible` had to pause it. Bringing it
 * back means restoring that pause too, not just the element.
 *
 * Note on the design language: **the chamfered-corner rule does not apply here.** A radar scope
 * is a circle — `border-radius: 50%` is the correct shape, not a lapse.
 */
import { TILE_SIZE } from '../../constants';
import { player } from '../../entities/actors/Player';
// Type-only: all three systems are injected after construction, so there is no reason to pull
// them into this module's runtime graph — the same shape SlotBarHUD uses.
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import type { RodentSystem } from '../../systems/actors/RodentSystem';
import { ItemId } from '../../entities/items/ItemId';
import { gameStore } from '../../state/gameStore';
import { injectSharedUIStyles } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/** How far outward the scope scans, in tiles. World reach is this × `TILE_SIZE`. */
const RADAR_RANGE_TILES = 12;

/** On-screen diameter of the scope, in CSS pixels. */
const RADAR_DIAMETER_PX = 120;

/**
 * Seconds per blip re-sample — and, if the sweep wedge is ever restored, per revolution too. One
 * value rather than two, so the wedge passing over a blip is the same event as that blip being
 * refreshed; split them and the art starts lying about the data.
 */
const RADAR_SWEEP_INTERVAL = 2;

/** Concentric range rings inside the border ring. */
const RADAR_RING_COUNT = 4;

/** Spokes radiating from the centre. */
const RADAR_SPOKE_COUNT = 12;

/** Gap from the screen edge, matching `StatHUD`'s so the two cards sit on one margin. */
const EDGE_INSET_PX = 6;

/**
 * Blip diameter. **Every contact is the same size**, boss included — a scope reports that
 * something is there, not how big it is, and one size is what keeps the dots reading as dots.
 */
const BLIP_SIZE_PX = 6;

/** Thickness of the solid outer ring. */
const BORDER_PX = 3;

/** What a blip represents. An enum rather than string literals — see CLAUDE.md. */
enum BlipKind {
  HOSTILE = 'hostile',
  FRIENDLY = 'friendly',
}

/** One latched contact: where it was when the sweep last passed, and what it was. */
interface Blip {
  /** Percent across the disc, 0..100, already mapped from world offset. */
  leftPct: number;
  topPct: number;
  kind: BlipKind;
}

export class RadarHUD {
  private container: HTMLDivElement;
  private blipLayer: HTMLDivElement;
  /**
   * Blip elements, reused across samples rather than cleared and rebuilt every second — the
   * same per-cell diffing `StatHUD` does. Surplus elements are hidden, not removed, so a wave
   * arriving doesn't churn the DOM.
   */
  private blipEls: HTMLDivElement[] = [];
  private sampleTimer = 0;
  /**
   * The two halves of "is the scope on screen", kept apart deliberately — see `applyVisibility`.
   * `wantVisible` is the game loop's intent; `unlocked` is whether the radar collectible has been
   * found. Both start false, and the locked default is what a save from before the collectible
   * existed correctly resolves to.
   */
  private wantVisible = false;
  private unlocked = false;
  private enemySystem: EnemySystem | null = null;
  private dogSystem: DogSystem | null = null;
  private rodentSystem: RodentSystem | null = null;
  /** Reused across samples so a per-second scan allocates nothing. */
  private blips: Blip[] = [];

  constructor() {
    injectSharedUIStyles();

    this.container = document.createElement('div');
    this.container.id = 'hud-radar';
    this.container.innerHTML = `
      <style>
        #hud-radar {
          position: fixed;
          top: ${EDGE_INSET_PX}px;
          right: ${EDGE_INSET_PX}px;
          width: ${RADAR_DIAMETER_PX}px;
          height: ${RADAR_DIAMETER_PX}px;
          box-sizing: border-box;
          /* A scope is a circle: the pixel-chamfer rule doesn't apply. */
          border-radius: 50%;
          border: ${BORDER_PX}px solid var(--ui-radar-ring);
          background: var(--ui-radar-disc);
          overflow: hidden;
          z-index: ${UILayer.HUD};
          pointer-events: none;
        }
        /*
         * Rings and spokes are one pseudo-element each so the chrome costs two nodes total and
         * never has to be rebuilt — only blips are dynamic. Both are generated in TS below,
         * since the ring radii and spoke angles are derived from the count consts.
         */
        #hud-radar .radar-rings,
        #hud-radar .radar-spokes,
        #hud-radar .radar-blips {
          position: absolute;
          inset: 0;
          border-radius: 50%;
        }
        /*
         * The sweep wedge, disabled — a spinner reads as busy chrome at this diameter. Kept as a
         * comment rather than deleted so restoring it is one uncomment here plus the element, the
         * generator and the setVisible pause; see the file docblock for why all four move together.
         *
         *   #hud-radar .radar-sweep {
         *     position: absolute;
         *     inset: 0;
         *     border-radius: 50%;
         *     animation: radar-sweep ${RADAR_SWEEP_INTERVAL}s linear infinite;
         *   }
         *   #hud-radar.radar-frozen .radar-sweep { animation-play-state: paused; }
         *   @keyframes radar-sweep {
         *     from { transform: rotate(0deg); }
         *     to   { transform: rotate(360deg); }
         *   }
         *   @media (prefers-reduced-motion: reduce) {
         *     #hud-radar .radar-sweep { animation: none; }
         *   }
         */
        /*
         * A flat solid dot — no glow, no gradient, no outline. Every contact is the same size
         * and reads only by colour, which keeps a cluster of blips legible rather than smearing
         * into one bloom.
         *
         * Positioned by its centre, hence the -50% translate: the sample maps a world offset to
         * a point, and the dot must be centred on that point rather than hung off it.
         */
        #hud-radar .radar-blip {
          position: absolute;
          width: ${BLIP_SIZE_PX}px;
          height: ${BLIP_SIZE_PX}px;
          border-radius: 50%;
          transform: translate(-50%, -50%);
        }
      </style>
    `;

    const rings = document.createElement('div');
    rings.className = 'radar-rings';
    rings.style.background = this.ringsBackground();
    this.container.appendChild(rings);

    const spokes = document.createElement('div');
    spokes.className = 'radar-spokes';
    spokes.style.background = this.spokesBackground();
    this.container.appendChild(spokes);

    // The sweep wedge, disabled — see the `.radar-sweep` block in the stylesheet above.
    // const sweep = document.createElement('div');
    // sweep.className = 'radar-sweep';
    // sweep.style.background = this.sweepBackground();
    // this.container.appendChild(sweep);

    this.blipLayer = document.createElement('div');
    this.blipLayer.className = 'radar-blips';
    this.container.appendChild(this.blipLayer);

    (document.getElementById('game-container') || document.body).appendChild(this.container);

    // Hidden until `index.ts` finishes booting and turns the gameplay HUD on. Built mid-boot
    // with a visible default it would paint over the loading overlay — see SlotBarHUD.
    this.setVisible(false);
  }

  setEnemySystem(sys: EnemySystem) { this.enemySystem = sys; }

  setDogSystem(sys: DogSystem) { this.dogSystem = sys; }

  setRodentSystem(sys: RodentSystem) { this.rodentSystem = sys; }

  /**
   * Advances the sample clock and re-scans when it rolls over. Between rollovers this does
   * nothing at all — the blips already on screen are the answer.
   */
  update(dt: number) {
    // The unlock gate, ahead of any work: a locked radar costs nothing per frame, and its sample
    // clock does not run — so finding the collectible mid-run starts a fresh sweep rather than
    // painting a scope full of blips latched from wherever things were at boot.
    //
    // Diffed rather than applied every frame, because the only reason to touch `display` here is
    // the instant the collectible is found; re-writing the same value 60 times a second would be
    // a DOM write for nothing.
    const unlocked = gameStore.getState().hasCollected(ItemId.RADAR);
    if (unlocked !== this.unlocked) {
      this.unlocked = unlocked;
      this.applyVisibility();
    }
    if (!unlocked) return;

    this.sampleTimer += dt;
    if (this.sampleTimer < RADAR_SWEEP_INTERVAL) return;
    // Subtract rather than zero, so a long frame doesn't quietly shorten the next interval and
    // let the samples drift ahead of the wedge.
    this.sampleTimer -= RADAR_SWEEP_INTERVAL;
    this.sample();
    this.renderBlips();
  }

  /**
   * Rebuilds the latched blip list from this instant's world state.
   *
   * Distances are compared squared, so nothing here takes a square root per entity — the disc
   * position only needs the signed offsets, which we already have.
   */
  private sample() {
    // Hoisted: `player` is a façade over the store, so each read is a store read.
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const rangePx = RADAR_RANGE_TILES * TILE_SIZE;
    const rangeSq = rangePx * rangePx;

    this.blips.length = 0;

    // A boss is an ordinary member of `getEnemies()` and gets an ordinary hostile dot — see
    // BLIP_SIZE_PX for why it isn't singled out.
    for (const enemy of this.enemySystem?.getEnemies() ?? []) {
      this.addBlip(enemy.centerX - playerCX, enemy.centerY - playerCY, rangePx, rangeSq, BlipKind.HOSTILE);
    }
    for (const dog of this.dogSystem?.getDogs() ?? []) {
      this.addBlip(dog.centerX - playerCX, dog.centerY - playerCY, rangePx, rangeSq, BlipKind.FRIENDLY);
    }
    for (const rodent of this.rodentSystem?.getRodents() ?? []) {
      this.addBlip(rodent.centerX - playerCX, rodent.centerY - playerCY, rangePx, rangeSq, BlipKind.FRIENDLY);
    }
  }

  /** Adds one contact, or nothing if it is outside the scope's reach. */
  private addBlip(dx: number, dy: number, rangePx: number, rangeSq: number, kind: BlipKind) {
    if (dx * dx + dy * dy > rangeSq) return;
    this.blips.push({
      leftPct: 50 + (dx / rangePx) * 50,
      topPct: 50 + (dy / rangePx) * 50,
      kind,
    });
  }

  /** Reconciles the blip elements against the latched list, reusing every element it can. */
  private renderBlips() {
    for (let i = 0; i < this.blips.length; i++) {
      const blip = this.blips[i];
      let el = this.blipEls[i];
      if (!el) {
        el = document.createElement('div');
        el.className = 'radar-blip';
        this.blipLayer.appendChild(el);
        this.blipEls.push(el);
      }
      // Position and colour are the only per-blip properties; the size and the round shape are
      // fixed in the stylesheet, since every contact is drawn identically.
      el.style.display = 'block';
      el.style.left = `${blip.leftPct}%`;
      el.style.top = `${blip.topPct}%`;
      el.style.background = blip.kind === BlipKind.HOSTILE
        ? 'var(--ui-radar-blip-hostile)'
        : 'var(--ui-radar-blip-friendly)';
    }
    // Surplus elements are parked rather than destroyed, so the count rising and falling with a
    // wave doesn't churn the DOM every second.
    for (let i = this.blips.length; i < this.blipEls.length; i++) {
      this.blipEls[i].style.display = 'none';
    }
  }

  /** The concentric range rings, as one stack of hairline `radial-gradient` bands. */
  private ringsBackground(): string {
    const layers: string[] = [];
    for (let i = 1; i <= RADAR_RING_COUNT; i++) {
      // Rings are evenly spaced out to the disc's edge; the outermost is the border itself, so
      // the loop stops one step short of 50%.
      const pct = (i / (RADAR_RING_COUNT + 1)) * 50;
      layers.push(
        `radial-gradient(circle, transparent ${pct}%, var(--ui-radar-line) ${pct}%, var(--ui-radar-line) calc(${pct}% + 1px), transparent calc(${pct}% + 1px))`,
      );
    }
    return layers.join(', ');
  }

  /**
   * The spokes, as one `conic-gradient` with a hairline wedge at each angle.
   *
   * A single gradient rather than one element per spoke: twelve absolutely-positioned rotated
   * divs would be twelve nodes for something that never changes.
   */
  private spokesBackground(): string {
    const step = 360 / RADAR_SPOKE_COUNT;
    // Half a degree either side of each angle, which reads as a ~1px line at this diameter.
    const half = 0.5;
    const stops: string[] = [];
    for (let i = 0; i < RADAR_SPOKE_COUNT; i++) {
      const angle = i * step;
      stops.push(`transparent ${angle - half}deg`);
      stops.push(`var(--ui-radar-line) ${angle - half}deg`);
      stops.push(`var(--ui-radar-line) ${angle + half}deg`);
      stops.push(`transparent ${angle + half}deg`);
    }
    return `conic-gradient(${stops.join(', ')})`;
  }

  /*
   * The sweep wedge's fill — bright at its leading edge, fading out behind it. Commented out
   * with the rest of the sweep; an unread private method is a build error under
   * `noUnusedLocals`, which is why this can't just be left sitting here.
   *
   *   private sweepBackground(): string {
   *     const arcDeg = 60;
   *     return `conic-gradient(from -${arcDeg}deg, transparent 0deg,`
   *       + ` var(--ui-radar-sweep) ${arcDeg}deg, transparent ${arcDeg}deg)`;
   *   }
   */

  /**
   * Shows or hides the scope *as far as the game loop is concerned* — booting gameplay, opening a
   * menu, dying. The unlock is a second, independent condition, so the caller's intent is stored
   * rather than applied directly: the two must be able to disagree, and neither may overwrite the
   * other. Callers know nothing about the radar collectible.
   */
  setVisible(visible: boolean) {
    this.wantVisible = visible;
    // Re-read here as well as in `update`, so the frame the HUD comes up already reflects the
    // unlock instead of waiting for the first gameplay tick to reveal the scope.
    this.unlocked = gameStore.getState().hasCollected(ItemId.RADAR);
    this.applyVisibility();
  }

  /**
   * The one place `display` is written. There is nothing animated left to stop, so this is a plain
   * toggle — the `radar-frozen` class the sweep needed is commented out with it, and has to come
   * back at the same time. See the file docblock.
   */
  private applyVisibility() {
    const shown = this.wantVisible && this.unlocked;
    this.container.style.display = shown ? 'block' : 'none';
    // this.container.classList.toggle('radar-frozen', !shown);
  }
}
