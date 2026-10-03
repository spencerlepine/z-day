/**
 * BootOverlay — the loading overlay shown while `bootGame` initializes the engine.
 *
 * The bar it draws is *determinate*, driven by two independent signals that are combined
 * because neither is sufficient alone:
 *
 *  1. **Phases.** `BOOT_PHASES` below assigns each awaited stage of `bootGame` a weight, so
 *     completing a stage advances the bar by a known amount. This is monotonic and always
 *     reaches 100%, but it is a staircase — it sits still for the seconds spent inside one
 *     long stage (loading every sprite sheet, say).
 *  2. **Bytes.** A `PerformanceObserver` on `resource` entries sums what the network layer
 *     actually delivered. This moves continuously *within* a stage, and deliberately knows
 *     nothing about the loaders: it sees PixiJS `Assets.load`, bare `fetch`, `Image`, and
 *     the font alike, so a new asset source is counted without touching this file.
 *
 * The bar takes whichever of the two is further along (`Math.max`), which keeps it monotonic
 * while letting bytes fill in the staircase's flat treads.
 *
 * The byte *total* is not known up front — deriving it would mean a build-time size manifest
 * to keep in sync. Instead the previous boot's total is cached in `localStorage` and used as
 * the estimate, so the readout self-calibrates after one run. Before that (and on a
 * fully-cached boot, where the browser reports few transferred bytes) the phase weights carry
 * the bar on their own.
 */
import { debugRuntime } from '../../constants';
import { UILayer } from '../Layers';

/** Cached byte total from the previous boot, used as this boot's denominator. */
const BYTE_TOTAL_STORAGE_KEY = 'zday-boot-byte-total';

/**
 * The awaited stages of `bootGame`, in order, with the share of the bar each is worth.
 * Weights are relative (they're normalized), and reflect measured cost rather than step
 * count — the sprite sheets and the per-entity animation sets dominate a cold boot.
 *
 * Adding a stage to `bootGame` means adding it here; a stage that never runs `begin()`
 * simply never contributes, so the bar under-reports rather than breaking.
 */
export enum BootPhase {
  RENDERER = 'renderer',
  ASSETS = 'assets',
  MAP = 'map',
  ENTITIES = 'entities',
  EFFECTS = 'effects',
  WIRING = 'wiring',
}

interface PhaseDef {
  /** Shown under the sprite while the phase runs. Sentence case, no trailing ellipsis. */
  label: string;
  weight: number;
}

const BOOT_PHASES: Record<BootPhase, PhaseDef> = {
  [BootPhase.RENDERER]: { label: 'Starting renderer', weight: 1 },
  [BootPhase.ASSETS]: { label: 'Loading sprites', weight: 6 },
  [BootPhase.MAP]: { label: 'Building the world', weight: 2 },
  [BootPhase.ENTITIES]: { label: 'Waking the dead', weight: 4 },
  [BootPhase.EFFECTS]: { label: 'Loading effects', weight: 1 },
  [BootPhase.WIRING]: { label: 'Arming systems', weight: 1 },
};

const TOTAL_WEIGHT = Object.values(BOOT_PHASES).reduce((sum, p) => sum + p.weight, 0);

const BYTES_PER_MB = 1024 * 1024;

function formatMb(bytes: number): string {
  return (bytes / BYTES_PER_MB).toFixed(1);
}

export class BootOverlay {
  readonly element: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private readonly bytes: HTMLDivElement;

  private observer: PerformanceObserver | null = null;
  private loadedBytes = 0;
  private readonly estimatedTotalBytes: number;

  /** Weight of every phase already finished — the floor the bar can never drop below. */
  private completedWeight = 0;
  /** Highest fraction shown so far, so the bar is monotonic across both signals. */
  private shownFraction = 0;
  private currentPhase: BootPhase | null = null;
  private phaseStartedAt = 0;

  constructor(parent: HTMLElement) {
    this.estimatedTotalBytes = this.readCachedByteTotal();

    this.element = document.createElement('div');
    this.element.id = 'loading-screen';
    // Same fade-in every menu screen gets (.ui-screen in ui-styles.ts) — the animation runs on
    // insertion, so no extra code here. It earns its keep on a *fast* boot: when every asset is
    // already cached the overlay used to appear at full opacity for a couple of frames and read
    // as a flash, and now it never gets far off transparent. Pairs with the fade-out in index.ts.
    this.element.classList.add('ui-screen');
    // Above the HUD, which is built during boot and would otherwise paint through this
    // overlay — a fade to black covers the whole frame. See UILayer.
    this.element.style.zIndex = String(UILayer.SCENE_FADE);
    this.element.innerHTML = `
      <div class="loading-sprite"></div>
      <div class="loading-meter">
        <div class="loading-bar"><div class="loading-fill loading-fill--determinate"></div></div>
        <div class="loading-status">
          <div class="loading-label"></div>
          <div class="loading-bytes"></div>
        </div>
      </div>`;
    this.fill = this.element.querySelector('.loading-fill') as HTMLDivElement;
    this.label = this.element.querySelector('.loading-label') as HTMLDivElement;
    this.bytes = this.element.querySelector('.loading-bytes') as HTMLDivElement;
    parent.appendChild(this.element);

    this.startByteTracking();
  }

  /**
   * Marks the previous phase finished and names the new one. Called immediately *before*
   * the work it describes, so the label reads as what's happening now.
   */
  begin(phase: BootPhase) {
    this.finishCurrentPhase();
    this.currentPhase = phase;
    this.phaseStartedAt = performance.now();
    this.label.textContent = `${BOOT_PHASES[phase].label}…`;
    this.render();
  }

  /** Completes the bar and stops byte tracking. The caller still owns the fade-out. */
  complete() {
    this.finishCurrentPhase();
    this.observer?.disconnect();
    this.observer = null;
    this.label.textContent = 'Ready';
    this.shownFraction = 1;
    this.render();
    this.cacheByteTotal();
  }

  private finishCurrentPhase() {
    if (this.currentPhase === null) return;
    const def = BOOT_PHASES[this.currentPhase];
    this.completedWeight += def.weight;
    debugRuntime.log(`[Boot] ${def.label} took ${Math.round(performance.now() - this.phaseStartedAt)}ms`);
    this.currentPhase = null;
  }

  /**
   * Counts every resource the browser fetches during boot, whatever loaded it. A cache hit
   * reports zero transferred bytes, so `decodedBodySize` is the fallback — a warm boot should
   * still read as progress rather than as a stalled counter.
   */
  private startByteTracking() {
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      this.observer = new PerformanceObserver(entries => {
        for (const entry of entries.getEntriesByType('resource') as PerformanceResourceTiming[]) {
          this.loadedBytes += entry.encodedBodySize || entry.transferSize || entry.decodedBodySize || 0;
        }
        this.render();
      });
      // `buffered: false` — only assets fetched from this point on, so the page's own
      // scripts and the title screen's art don't pre-inflate the boot count.
      this.observer.observe({ type: 'resource', buffered: false });
    } catch {
      /* Byte readout is a nicety; the phase weights still drive the bar without it. */
    }
  }

  private render() {
    const phaseFraction = this.completedWeight / TOTAL_WEIGHT;
    const byteFraction = this.estimatedTotalBytes > 0 ? this.loadedBytes / this.estimatedTotalBytes : 0;
    this.shownFraction = Math.min(1, Math.max(this.shownFraction, phaseFraction, byteFraction));
    this.fill.style.width = `${(this.shownFraction * 100).toFixed(1)}%`;

    const loaded = formatMb(this.loadedBytes);
    this.bytes.textContent = this.estimatedTotalBytes > 0
      ? `${loaded} / ${formatMb(this.estimatedTotalBytes)} MB`
      : `${loaded} MB`;
  }

  private readCachedByteTotal(): number {
    try {
      const cached = Number(localStorage.getItem(BYTE_TOTAL_STORAGE_KEY));
      return Number.isFinite(cached) && cached > 0 ? cached : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Stores this boot's total as the next boot's estimate. A warm boot transfers far less
   * than a cold one, so the smaller figure is discarded — otherwise the second boot would
   * ratchet the estimate down and the boot after a cache clear would peg the bar at 100%
   * with most of the loading still to go.
   */
  private cacheByteTotal() {
    if (this.loadedBytes <= this.estimatedTotalBytes) return;
    try {
      localStorage.setItem(BYTE_TOTAL_STORAGE_KEY, String(this.loadedBytes));
    } catch {
      /* Private-mode storage failure just means no estimate next boot. */
    }
  }
}
