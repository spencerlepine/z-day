/**
 * StatHud — the portrait + HP/STAM stat card, rendered as a DOM overlay.
 *
 * **One chassis, two variants.** The player's card sits top-left and reads the store; a boss
 * card would sit elsewhere, read an enemy, and light up the boost row. Nothing in this file
 * knows which it is: the caller supplies a portrait path and a `StatHudStats` snapshot through
 * two providers, so the enemy variant is a second `new StatHud({...})` and no structural
 * change. See "Adding a boss card" at the bottom of this docblock.
 *
 * **DOM, not PixiJS** — per CLAUDE.md only the world is Pixi. Modelled on `HudSlotBar`: fixed
 * position, appended to `#game-container`, `image-rendering: pixelated`, `setVisible()`, and a
 * per-frame `update()` driven from the game loop.
 *
 * **The art is one frame plus holes.** `stat-hud-frame.png` carries the borders, panel fills
 * and the `HP` / `STAM` labels, with the portrait square and both bar interiors punched
 * transparent. The live content is laid out *behind* the frame at the percentages the holes
 * were measured at (`PORTRAIT_RECT`, `HP_RECT`, `STAM_RECT`), so it shows through them. The
 * boost row is the exception — the frame's third row is solid, so boosts draw *above* it.
 * Because every rect is a percentage of the frame's own aspect ratio, changing `widthPx` scales
 * the whole card and nothing needs re-measuring.
 *
 * **Two different flashes, and the difference is the point.** A fill flash means damage; an
 * outline flash means a heal. Both are triggered off a *change in the supplied value*, the way
 * `PlayerSystem` already detects it (strict `<` for damage), so any source of chip damage or
 * healing gets the feedback without having to ask for it.
 *
 * **Adding a boss card** (bosses do not exist yet — this is the seam, not an implementation):
 * construct a second instance with `anchor: StatHudAnchor.TOP_CENTER`, a `portraitProvider`
 * returning the boss's portrait sprite, and a `statsProvider` reading that enemy's health and
 * whatever it uses for stamina. Call `show()` when the boss becomes active and `hide()` on its
 * death or on leaving the room, then `update()` each frame while it's up.
 */
import { HIT_FLASH_DURATION } from '../components/HitFlash';
import { resolveAssetPath } from '../utils/assetPath';
import { injectSharedUIStyles } from './ui-styles';

/** The split frame art. Its own aspect ratio drives the card's, so the holes stay aligned. */
const FRAME_SRC = '/sprites/ui/stat-hud-frame.png';
const FRAME_W = 1320;
const FRAME_H = 442;

/**
 * Default on-screen width of the card, in CSS px. Everything inside is a percentage of the
 * frame, so this one number scales the whole card — including the label's font size.
 */
const DEFAULT_WIDTH_PX = 180;

/**
 * Hole geometry, as percentages of the frame. Measured off the template's own bar borders and
 * portrait border box when the frame was split — these are the numbers that were punched
 * transparent, so they are the contract between the PNG and this file. Re-measure both together.
 *
 * The two bars are widened by `BAR_BLEED` past their holes on each side. At a scaled-down
 * `widthPx` the hole's edge lands on a whole device pixel while the bar div's does not, and the
 * rounding left a hairline of transparent frame showing the world through. Overshooting tucks the
 * bar's edges under the frame's opaque black border, which costs nothing visually and cannot gap.
 */
const BAR_BLEED = 4 / FRAME_W * 100;
const PORTRAIT_RECT = { left: 4.697, top: 14.932, width: 22.273, height: 72.624 };
const HP_RECT = { left: 42.045 - BAR_BLEED, top: 16.29, width: 52.424 + BAR_BLEED * 2, height: 12.896 };
const STAM_RECT = { left: 49.697 - BAR_BLEED, top: 44.118, width: 44.773 + BAR_BLEED * 2, height: 11.086 };

/**
 * The third row. Unlike the rects above this is *not* a hole — the frame's third row is solid
 * panel, so boosts and the label draw on top of it. Taken from the boss mockup's icon row.
 */
const BOOST_RECT = { left: 32.7, top: 62.5, width: 44.0, height: 24.5 };
const LABEL_RECT = { left: 55.0, top: 87.0, width: 33.0 };

/**
 * Fill flash on damage. Reuses the sprite hit-flash duration so the bar and the player's own
 * red flash blink together rather than at two different lengths — three frames at 60fps.
 */
const DAMAGE_FLASH_DURATION = HIT_FLASH_DURATION;

/**
 * Outline flash on a heal. Longer than the damage flash because a heal has no accompanying
 * sprite flash to reinforce it, and a 3-frame outline on a thin bar reads as a glitch.
 */
const HEAL_FLASH_DURATION = 0.2;

/** Where the card pins itself. */
export enum StatHudAnchor {
  TOP_LEFT = 'top-left',
  TOP_CENTER = 'top-center',
  TOP_RIGHT = 'top-right',
}

/**
 * One timed buff shown in the boost row.
 *
 * No buff system exists yet — this is the rendering seam only. Once one does, it feeds the row
 * by returning a list of these from `statsProvider`; nothing here needs to change.
 *
 * **The icons render at roughly 15px.** Keep the art simple pixel work — a flat silhouette and
 * a 2px border, no fine detail, since anything smaller than a couple of pixels disappears.
 */
export interface StatHudBoost {
  /** Root-relative sprite path, e.g. `/sprites/ui/boosts/speed.png`. */
  iconPath: string;
  /** Seconds left. Drives the countdown ring. */
  remaining: number;
  /** Seconds the boost lasts in total. A full ring at `remaining === duration`. */
  duration: number;
}

/** The per-frame snapshot the card renders. The HUD reads nothing player-specific itself. */
export interface StatHudStats {
  health: number;
  maxHealth: number;
  /** 0..1, where 1 is a full bar. For the player this is the roll cooldown. */
  staminaFraction: number;
  /**
   * Optional small caption in the bottom-right of the third row — the boss mockup's
   * "ENEMY DATA CARD". Omit it for the player, which the player mockup leaves blank.
   */
  label?: string;
  /** Empty or omitted leaves the boost row blank; its space is reserved either way. */
  boosts?: StatHudBoost[];
}

export interface StatHudOptions {
  /** Re-resolved every frame, so the player's portrait tracks a change of armor. */
  portraitProvider: () => string;
  statsProvider: () => StatHudStats;
  anchor?: StatHudAnchor;
  /** On-screen width in CSS px; the height follows the frame's aspect ratio. */
  widthPx?: number;
  /** Start hidden (the boss variant) rather than visible. Defaults to visible. */
  initiallyVisible?: boolean;
}

/**
 * Guard so the stylesheet is added once however many cards exist. Everything that differs
 * between instances (anchor, width) is set on the root element instead, so two cards share
 * one sheet.
 */
let stylesInjected = false;

function injectStatHudStyles() {
  if (stylesInjected) return;
  stylesInjected = true;
  // Shared tokens first: the CSS below references `var(--ui-*)`, which only exists once the
  // shared sheet has emitted them.
  injectSharedUIStyles();

  const style = document.createElement('style');
  style.id = 'stat-hud-style';
  style.textContent = `
    .stat-hud {
      position: fixed;
      top: 12px;
      width: var(--stat-hud-width);
      aspect-ratio: ${FRAME_W} / ${FRAME_H};
      z-index: 100;
      pointer-events: none;
      image-rendering: pixelated;
    }
    .stat-hud--top-left { left: 12px; }
    .stat-hud--top-right { right: 12px; }
    .stat-hud--top-center { left: 50%; transform: translateX(-50%); }

    /*
     * The frame sits ABOVE the portrait and bars so its borders overlap their edges, which is
     * what makes them read as recessed into the panel rather than pasted on top of it.
     */
    .stat-hud__frame {
      position: absolute;
      inset: 0;
      background-image: url(${resolveAssetPath(FRAME_SRC)});
      background-size: 100% 100%;
      background-repeat: no-repeat;
      image-rendering: pixelated;
      z-index: 1;
    }

    /* ═══ Portrait ═══ */
    .stat-hud__portrait {
      position: absolute;
      overflow: hidden;
      /* Backs the punched hole, so a portrait with transparent margins reads as a lit screen
         instead of showing the game world through the card. */
      background: var(--ui-bg-deep);
      z-index: 0;
    }
    .stat-hud__portrait img {
      width: 100%;
      height: 100%;
      /* cover, not contain: the portraits are square and the hole is slightly taller, so
         containing one would leave dead bars down its sides. */
      object-fit: cover;
      image-rendering: pixelated;
      display: block;
    }

    /* ═══ Bars ═══
     * Deliberately NOT .ui-meter: that component draws its own border and inset shadow, which
     * the frame art already provides — stacking the two would double the bar's chrome. What is
     * shared is the palette, below.
     */
    .stat-hud__bar {
      position: absolute;
      z-index: 0;
      background: var(--ui-bg-black);
      overflow: hidden;
    }
    /*
     * No width transition: health must read instantly, and the stamina refill is already smooth
     * because its fraction is recomputed every frame — animating on top of that would lag it.
     */
    .stat-hud__bar-fill {
      width: 0%;
      height: 100%;
    }
    /*
     * The lit fill: a dark top edge, a bright strip across the upper half, the base below it, and
     * a dark bottom edge — the light reads as coming from above, which is what makes a flat bar
     * look like a physical one.
     *
     * Hard stops (each color repeated at both ends of its band) so these are four flat bands, not
     * a blend: a gradient that actually interpolates reads as glossy modern UI rather than pixel
     * art. Both the band boundaries and the colors are measured off the frame art's own painted
     * bars, so the fill is lit the same way its borders are.
     */
    .stat-hud__bar--hp .stat-hud__bar-fill {
      background: linear-gradient(
        to bottom,
        var(--ui-stat-bar-hp-shade) 0%, var(--ui-stat-bar-hp-shade) 17%,
        var(--ui-stat-bar-hp-lit) 17%, var(--ui-stat-bar-hp-lit) 50%,
        var(--ui-stat-bar-hp) 50%, var(--ui-stat-bar-hp) 93%,
        var(--ui-stat-bar-hp-shade) 93%, var(--ui-stat-bar-hp-shade) 100%
      );
    }
    .stat-hud__bar--stam .stat-hud__bar-fill {
      background: linear-gradient(
        to bottom,
        var(--ui-stat-bar-stam-shade) 0%, var(--ui-stat-bar-stam-shade) 17%,
        var(--ui-stat-bar-stam-lit) 17%, var(--ui-stat-bar-stam-lit) 50%,
        var(--ui-stat-bar-stam) 50%, var(--ui-stat-bar-stam) 93%,
        var(--ui-stat-bar-stam-shade) 93%, var(--ui-stat-bar-stam-shade) 100%
      );
    }

    /*
     * Damage: the FILL lifts to a pale version of the same three bands — not to white, which
     * against this frame is the highest contrast on screen and reads as a glitch. Same band
     * boundaries as above, so only the palette changes and the bar keeps its lit shape.
     */
    .stat-hud__bar--damage-flash .stat-hud__bar-fill {
      background: linear-gradient(
        to bottom,
        var(--ui-stat-bar-hp-flash-shade) 0%, var(--ui-stat-bar-hp-flash-shade) 17%,
        var(--ui-stat-bar-hp-flash-lit) 17%, var(--ui-stat-bar-hp-flash-lit) 50%,
        var(--ui-stat-bar-hp-flash) 50%, var(--ui-stat-bar-hp-flash) 93%,
        var(--ui-stat-bar-hp-flash-shade) 93%, var(--ui-stat-bar-hp-flash-shade) 100%
      );
    }
    /*
     * Heal: an OUTLINE around the whole bar, drawn as a pseudo-element rather than a border or
     * an inset box-shadow. Both of those paint with the bar's own background, i.e. UNDERNEATH
     * the fill — so at high health the fill covered the outline and the heal showed nothing.
     * An ::after pseudo-element paints after the fill, so it is always on top. A real outline
     * property is no good either: the frame art overlaps the bar's edges and would hide it.
     */
    .stat-hud__bar::after {
      content: '';
      position: absolute;
      inset: 0;
      box-sizing: border-box;
      border: 2px solid var(--ui-text);
      opacity: 0;
      pointer-events: none;
    }
    .stat-hud__bar--heal-flash::after { opacity: 1; }

    /* ═══ Boost row ═══
     * Above the frame: the third row is solid panel art, not a punched hole.
     */
    .stat-hud__boosts {
      position: absolute;
      display: flex;
      align-items: center;
      gap: 6%;
      z-index: 2;
    }
    .stat-hud__boost {
      position: relative;
      height: 100%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: var(--ui-panel-dark);
      /* The countdown ring. --sweep is the *elapsed* angle, so the lit arc shrinks as the
         boost runs out. */
      background-image: conic-gradient(
        var(--ui-panel-dark) 0deg var(--sweep, 0deg),
        var(--ui-text-accent) var(--sweep, 0deg) 360deg
      );
      padding: 8%;
      box-sizing: border-box;
    }
    .stat-hud__boost img {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: contain;
      background: var(--ui-bg-deep);
      image-rendering: pixelated;
      display: block;
    }

    /* ═══ Label ═══ */
    .stat-hud__label {
      position: absolute;
      z-index: 2;
      font-family: var(--font-game);
      /* Scales with the card so the caption stays proportional at any widthPx. */
      font-size: 4.5cqw;
      color: var(--ui-text-dim);
      text-align: right;
      letter-spacing: 0.05em;
      white-space: nowrap;
    }
  `;
  document.head.appendChild(style);
}

/** Applies a percentage rect from the tables above to an absolutely-positioned child. */
function placeRect(el: HTMLElement, rect: { left: number; top: number; width: number; height?: number }) {
  el.style.left = `${rect.left}%`;
  el.style.top = `${rect.top}%`;
  el.style.width = `${rect.width}%`;
  if (rect.height !== undefined) el.style.height = `${rect.height}%`;
}

export class StatHud {
  private container: HTMLDivElement;
  private portraitImg: HTMLImageElement;
  private hpBar: HTMLDivElement;
  private hpFill: HTMLDivElement;
  private stamBar: HTMLDivElement;
  private stamFill: HTMLDivElement;
  private boostRow: HTMLDivElement;
  private labelEl: HTMLDivElement;

  private portraitProvider: () => string;
  private statsProvider: () => StatHudStats;

  private lastPortrait = '';
  private lastLabel = '';
  /**
   * `null` until the first `update()`. Without it the card would flash on its very first frame,
   * when health goes from "unknown" to its real value.
   */
  private lastHealth: number | null = null;
  private damageFlashTimer = 0;
  private healFlashTimer = 0;
  /** Boost count the row's DOM was last built for, so it only rebuilds when the shape changes. */
  private boostCount = -1;

  constructor(options: StatHudOptions) {
    injectStatHudStyles();

    this.portraitProvider = options.portraitProvider;
    this.statsProvider = options.statsProvider;

    const anchor = options.anchor ?? StatHudAnchor.TOP_LEFT;
    this.container = document.createElement('div');
    this.container.className = `stat-hud stat-hud--${anchor}`;
    this.container.style.setProperty('--stat-hud-width', `${options.widthPx ?? DEFAULT_WIDTH_PX}px`);
    // Lets the label's font-size track the card width via `cqw`.
    this.container.style.containerType = 'inline-size';

    const portraitCell = document.createElement('div');
    portraitCell.className = 'stat-hud__portrait';
    placeRect(portraitCell, PORTRAIT_RECT);
    this.portraitImg = document.createElement('img');
    portraitCell.appendChild(this.portraitImg);

    this.hpBar = document.createElement('div');
    this.hpBar.className = 'stat-hud__bar stat-hud__bar--hp';
    placeRect(this.hpBar, HP_RECT);
    this.hpFill = document.createElement('div');
    this.hpFill.className = 'stat-hud__bar-fill';
    this.hpBar.appendChild(this.hpFill);

    this.stamBar = document.createElement('div');
    this.stamBar.className = 'stat-hud__bar stat-hud__bar--stam';
    placeRect(this.stamBar, STAM_RECT);
    this.stamFill = document.createElement('div');
    this.stamFill.className = 'stat-hud__bar-fill';
    this.stamBar.appendChild(this.stamFill);

    const frame = document.createElement('div');
    frame.className = 'stat-hud__frame';

    // The row exists even with no boosts, so the frame never shifts when one appears.
    this.boostRow = document.createElement('div');
    this.boostRow.className = 'stat-hud__boosts';
    placeRect(this.boostRow, BOOST_RECT);

    this.labelEl = document.createElement('div');
    this.labelEl.className = 'stat-hud__label';
    placeRect(this.labelEl, LABEL_RECT);

    this.container.append(portraitCell, this.hpBar, this.stamBar, frame, this.boostRow, this.labelEl);
    (document.getElementById('game-container') || document.body).appendChild(this.container);

    this.setVisible(options.initiallyVisible ?? true);
  }

  /**
   * Pulls a fresh snapshot and redraws. Call once per frame while the card is up.
   *
   * `dt` ticks the two flash timers, so they are frame-rate independent the way the sprite
   * flash is. Bar widths are written unconditionally — they are two style assignments, and a
   * render-key guard like `HudSlotBar`'s would fight the smooth stamina refill.
   */
  update(dt: number) {
    const stats = this.statsProvider();

    const portrait = this.portraitProvider();
    if (portrait !== this.lastPortrait) {
      this.lastPortrait = portrait;
      // Rebased for the file:// desktop build — see resolveAssetPath.
      this.portraitImg.src = resolveAssetPath(portrait);
    }

    // Triggered off a change in the value rather than off a damage/heal call, so every source
    // — enemies, explosions, burning ground, bandages, food — gets the feedback for free.
    if (this.lastHealth !== null && stats.health !== this.lastHealth) {
      if (stats.health < this.lastHealth) {
        this.damageFlashTimer = DAMAGE_FLASH_DURATION;
      } else {
        this.healFlashTimer = HEAL_FLASH_DURATION;
      }
    }
    this.lastHealth = stats.health;

    if (this.damageFlashTimer > 0) this.damageFlashTimer -= dt;
    if (this.healFlashTimer > 0) this.healFlashTimer -= dt;
    this.hpBar.classList.toggle('stat-hud__bar--damage-flash', this.damageFlashTimer > 0);
    this.hpBar.classList.toggle('stat-hud__bar--heal-flash', this.healFlashTimer > 0);

    const healthPct = stats.maxHealth > 0
      ? Math.max(0, Math.min(100, (stats.health / stats.maxHealth) * 100))
      : 0;
    this.hpFill.style.width = `${healthPct}%`;
    this.stamFill.style.width = `${Math.max(0, Math.min(1, stats.staminaFraction)) * 100}%`;

    this.renderBoosts(stats.boosts ?? []);

    const label = stats.label ?? '';
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.labelEl.textContent = label;
    }
  }

  /**
   * Draws the countdown rings. The row's children are rebuilt only when the boost *count*
   * changes; on every other frame this just re-points each icon and re-sweeps its ring, since
   * the ring animates continuously and rebuilding the DOM each frame would restart the images.
   */
  private renderBoosts(boosts: StatHudBoost[]) {
    if (boosts.length !== this.boostCount) {
      this.boostCount = boosts.length;
      this.boostRow.innerHTML = boosts
        .map(() => '<div class="stat-hud__boost"><img alt=""></div>')
        .join('');
    }

    for (let i = 0; i < boosts.length; i++) {
      const boost = boosts[i];
      const cell = this.boostRow.children[i] as HTMLElement;
      const img = cell.firstElementChild as HTMLImageElement;
      const src = resolveAssetPath(boost.iconPath);
      if (img.getAttribute('src') !== src) img.src = src;
      const elapsed = boost.duration > 0
        ? Math.max(0, Math.min(1, 1 - boost.remaining / boost.duration))
        : 1;
      cell.style.setProperty('--sweep', `${elapsed * 360}deg`);
    }
  }

  /** Mirrors `HudSlotBar.setVisible` so the game loop can drive both the same way. */
  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'block' : 'none';
  }

  /**
   * The boss seam: `show()` on the boss becoming active, `hide()` on its death or on leaving
   * the room. Boss detection and spawning are deliberately not implemented — bosses do not
   * exist in the game yet.
   */
  show() {
    this.setVisible(true);
  }

  hide() {
    this.setVisible(false);
  }
}
