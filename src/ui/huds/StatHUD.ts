/**
 * StatHUD — the portrait + HP/STAM stat card, rendered as a DOM overlay.
 *
 * **One chassis, two variants.** The player's card sits top-left and reads the store; a boss
 * card would sit elsewhere, read an enemy, and light up the boost row. Nothing in this file
 * knows which it is: the caller supplies a portrait path and a `StatHUDStats` snapshot through
 * two providers, so the enemy variant is a second `new StatHUD({...})` and no structural
 * change. See "Adding a boss card" at the bottom of this docblock.
 *
 * **DOM, not PixiJS** — per CLAUDE.md only the world is Pixi. Modelled on `SlotBarHUD`: fixed
 * position, appended to `#game-container`, `image-rendering: pixelated`, `setVisible()`, and a
 * per-frame `update()` driven from the game loop.
 *
 * **The art is one frame plus holes.** `stat-hud-frame.png` carries the borders, panel fills
 * and the `HP` / `STAM` labels, with the portrait square and both bar interiors punched
 * transparent. The live content is laid out *behind* the frame at the percentages the holes
 * were measured at (`PORTRAIT_RECT`, `HP_RECT`, `STAM_RECT`), so it shows through them. The
 * boost row is the exception — the frame's third row is solid, so boosts draw *above* it. **So is
 * the hunger bar**: there is no third hole, so the newest meter is painted onto the panel between
 * the stamina bar and the boost row. See HUNGER_PX.
 * Because every rect is a percentage of the frame's own aspect ratio, changing `widthPx` scales
 * the whole card and nothing needs re-measuring.
 *
 * **Two different flashes, and the difference is the point.** A fill flash means damage; an
 * outline flash means a heal. Both are triggered off a *change in the supplied value*, the way
 * `PlayerSystem` already detects it (strict `<` for damage), so any source of chip damage or
 * healing gets the feedback without having to ask for it. The heal outline is opt-in
 * (`healFlash`) because a card that regenerates on a timer would never stop showing it — see
 * StatHUDOptions.
 *
 * **Adding a boss card** (bosses do not exist yet — this is the seam, not an implementation):
 * construct a second instance with `anchor: StatHUDAnchor.TOP_CENTER`, a `portraitProvider`
 * returning the boss's portrait sprite, and a `statsProvider` reading that enemy's health and
 * whatever it uses for stamina. Call `show()` when the boss becomes active and `hide()` on its
 * death or on leaving the room, then `update()` each frame while it's up.
 */
import { HIT_FLASH_DURATION } from '../../components/HitFlash';
import type { BuffRecord } from '../../entities/traits/Buffs';
import { resolveAssetPath } from '../../utils/assetPath';
import type { DebuffRecord } from '../../entities/traits/Debuffs';
import { buffCellHtml, debuffCellHtml, syncBuffCell, syncDebuffCell } from '../components/BuffIcons';
import { injectSharedUIStyles } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/** The split frame art. Its own aspect ratio drives the card's, so the holes stay aligned. */
const FRAME_SRC = '/sprites/hud/stat-hud-frame.png';
/**
 * The PNG is cropped tight to its own alpha bounding box, so these are the *visible* art's
 * dimensions. That is load-bearing for layout: the card's box is exactly its artwork, so
 * `top`/`left` place the art itself and two stacked cards sit a real gap apart rather than a gap
 * plus two invisible margins. Keep any re-export cropped — padding here reappears as dead space.
 */
const FRAME_W = 2764;
const FRAME_H = 878;

/**
 * Default on-screen width of the card, in CSS px. Everything inside is a percentage of the
 * frame, so this one number scales the whole card — including the label's font size.
 */
const DEFAULT_WIDTH_PX = 180;

/** Gap between the card and the screen edge, in CSS px. Kept in sync with the CSS below. */
const EDGE_INSET_PX = 6;

/** Milliseconds the boss card takes to slide in or out. Must match the CSS transition. */
const SLIDE_MS = 260;

/**
 * On-screen height a card occupies at a given width — the frame's aspect ratio applied, and since
 * the PNG is cropped tight, this is its visible height. Use it to stack one card under another
 * (`topOffsetPx: statHudHeightPx() + gap`) rather than hand-measuring an offset that silently
 * drifts when the art or `widthPx` changes.
 */
export function statHudHeightPx(widthPx: number = DEFAULT_WIDTH_PX): number {
  return widthPx * FRAME_H / FRAME_W;
}

/**
 * Hole geometry, **in the frame PNG's own pixels**, converted to percentages by `pct` below.
 *
 * These are the transparent holes measured off `stat-hud-frame.png` itself (the portrait square
 * and both bar interiors), so they are the contract between the PNG and this file — re-measure
 * them together whenever the art is re-exported at a different size or the holes move. Source
 * pixels rather than hand-computed percentages precisely so that re-measuring is reading a
 * bounding box off the image instead of doing arithmetic.
 *
 * Each rect is grown by `BLEED_PX` on every side. At a scaled-down `widthPx` the hole's edge
 * lands on a whole device pixel while the content div's does not, and the rounding left a
 * hairline of frame showing through — the 1px light seam down the portrait and the bars.
 * Overshooting tucks those edges under the frame's own opaque border, which costs nothing
 * visually and cannot gap.
 */
const BLEED_PX = 6;
const PORTRAIT_PX = { x: 98, y: 107, w: 629, h: 686 };
const HP_PX = { x: 1158, y: 119, w: 1484, h: 120 };
/**
 * The stamina bar shares the HP bar's x-extent — the art draws the two flush — and carries only
 * its own (roughly half-height) y-extent, so the two can't drift apart when the frame is
 * re-exported.
 */
const STAM_PX = { x: HP_PX.x, y: 376, w: HP_PX.w, h: 63 };

/**
 * The hunger bar — and, unlike the two above, **not a punched hole.**
 *
 * `stat-hud-frame.png` has exactly two holes and two painted labels, so the third meter has to draw
 * *on top of* the solid panel the way `BOOST_PX` and `DEBUFF_PX` do — which takes a `z-index` above
 * the frame's, not merely a later append (see the CSS). It repeats the stamina bar's x-extent and
 * height exactly so the two read as one column, and sits in the band between the stamina bar's
 * bottom edge (y 439) and the boost row's top (y 546) — the one strip of panel with nothing on it.
 *
 * TODO-HUMAN-ADD-ART: a third transparent hole in the frame art, with a `HUNGER` label beside the
 * `HP` / `STAM` ones, would make this bar match the other two — recessed into the panel with its
 * edges under the frame's border, rather than pasted on it. That is purely an art change plus
 * re-measuring this rect and dropping the `z-index` override; nothing else here moves. The frame PNG
 * was deliberately left untouched. `y` is the knob until then.
 */
const HUNGER_PX = { x: HP_PX.x, y: 462, w: HP_PX.w, h: 63 };

/**
 * The third row. Unlike the rects above this is *not* a hole — the frame's third row is solid
 * panel, so boosts and the label draw on top of it. Bounded by the L-step in the frame's lower
 * right (the panel narrows at ~x 2242), so a full row of boosts stays on the panel.
 *
 * **`x` is the frame's own `HP` / `STAM` label column (glyphs run x 855..1051), not the bar
 * column.** The two bars are indented past the labels to leave room for them; the third row has
 * no label of its own, so starting the boosts at the bar's x left a conspicuous notch of empty
 * panel to their left. Aligning them with the lettering above makes the card read as three rows
 * with one left edge.
 *
 * `h` sizes the icons — the row's height *is* the cell diameter (see the `.ui-buff` override in
 * the CSS below), so this is the knob for "the boosts are too big / too small". Note the ring
 * around each icon is a fixed 2px, so the *icon* shrinks slightly faster than this number does.
 * `y` sits the row a few pixels below the stamina bar rather than centred in the band — the third
 * row is visually the card's floor, and the boosts read as resting on it. One caveat if it moves
 * further down: a full set of four spans x 855..~1940, which runs under `LABEL_PX`'s column, so
 * the boss card's optional caption and a fourth boost would meet. Nothing sets that caption today.
 */
const BOOST_PX = { x: 855, y: 546, w: 1380, h: 250 };

/**
 * The affliction row (burning, poisoned), hung off the **top-right corner of the HP bar** and drawn
 * over everything, frame included.
 *
 * Deliberately overlapping the bar rather than tucked into a spare corner of the panel: an
 * affliction is damage happening *now*, so it belongs on the health readout it is draining. Its
 * right edge is derived from the HP hole's right edge, so it stays pinned to the bar's end if the
 * art is re-exported; cells fill from *that* edge and stack leftward, so a second affliction appears
 * beside the first rather than shifting it.
 *
 * `w` is sized for six badges — well past what the game will realistically inflict, and the set is
 * self-bounding at one record per `DebuffType` anyway (see Debuffs.ts). Like `BOOST_PX` this is not a
 * hole, so it takes no bleed.
 */
const DEBUFF_PX = { x: HP_PX.x + HP_PX.w - 1560, y: 66, w: 1560, h: 216 };
const LABEL_PX = { x: 1522, y: 752, w: 700 };

/**
 * Source pixels → percentages of the frame, with the anti-hairline bleed applied.
 *
 * `bleed` is overridable because the bleed only makes sense for a rect that fills a *punched
 * hole* — it tucks the content's edges under the frame's own border. The boost row draws on solid
 * panel, so growing it by 12px on each axis just made its numbers lie: an `h` of 290 was really
 * 302, and a 10% edit to it moved the icons by well under a device pixel.
 */
function pct(rect: { x: number; y: number; w: number; h?: number }, bleed = BLEED_PX) {
  return {
    left: (rect.x - bleed) / FRAME_W * 100,
    top: (rect.y - bleed) / FRAME_H * 100,
    width: (rect.w + bleed * 2) / FRAME_W * 100,
    height: rect.h === undefined ? undefined : (rect.h + bleed * 2) / FRAME_H * 100,
  };
}

const PORTRAIT_RECT = pct(PORTRAIT_PX);
const HP_RECT = pct(HP_PX);
const STAM_RECT = pct(STAM_PX);
/*
 * Takes the DEFAULT bleed, unlike the other two panel-drawn rects (BOOST_RECT, DEBUFF_RECT).
 *
 * Not for the anti-hairline reason — there is no hole for a seam to show through — but so the bar
 * ends up **exactly as wide as the stamina bar above it**, which also carries it. The two share an
 * x-extent in frame pixels, so they would otherwise render 12 frame-px apart in width and read as
 * misaligned. Here the bleed is simply "the same 6px the bar above grew by".
 */
const HUNGER_RECT = pct(HUNGER_PX);
const BOOST_RECT = pct(BOOST_PX, 0);
const DEBUFF_RECT = pct(DEBUFF_PX, 0);
const LABEL_RECT = pct(LABEL_PX);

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
export enum StatHUDAnchor {
  TOP_LEFT = 'top-left',
  TOP_CENTER = 'top-center',
  TOP_RIGHT = 'top-right',
}

/** The per-frame snapshot the card renders. The HUD reads nothing player-specific itself. */
export interface StatHUDStats {
  health: number;
  maxHealth: number;
  /** 0..1, where 1 is a full bar. For the player this is the stamina pool the dash and sprint share. */
  staminaFraction: number;
  /**
   * The owner is mid-breather — run the pool dry and this is what says so. **This is where the
   * exhaustion tell lives**, rather than on the sprite: a gray pulse on the character reads as a
   * status effect (petrified, dying) instead of "winded", and it fought the damage tint for the
   * sprite's one filter slot. Confined to the bar, the warning is unambiguous and points at the
   * resource that ran out. Omit it for a card whose owner has no pool.
   */
  staminaExhausted?: boolean;
  /**
   * 0..1 of the hunger meter — the third player meter, drained by simply playing and refilled only
   * by eating (`gameStore.hunger`).
   *
   * **Optional, and absent means the bar isn't drawn at all**, which is what keeps the boss card — the
   * other user of this component — unaffected: an enemy has nothing that gets hungry, so it supplies
   * nothing and its card looks exactly as it did.
   */
  hungerFraction?: number;
  /**
   * Optional small caption in the bottom-right of the third row — the boss mockup's
   * "ENEMY DATA CARD". Omit it for the player, which the player mockup leaves blank.
   */
  label?: string;
  /**
   * The owner's active timed power-ups, in the order they should read left to right — hand in
   * `entity.buffs.active`, which is already sorted least-remaining-first (see BuffSet).
   *
   * Empty or omitted leaves the row blank; its space is reserved either way, so an icon
   * appearing never shifts the card. Capped at `MAX_ACTIVE_BUFFS` by the buff set itself, which
   * is what keeps a full row inside the frame art's third panel.
   *
   * **The icons render at roughly 15px.** Keep the art simple pixel work — a flat silhouette and
   * a 2px border, no fine detail, since anything smaller than a couple of pixels disappears.
   */
  boosts?: readonly BuffRecord[];
  /**
   * The owner's active damage-over-time afflictions — hand in `entity.debuffs.active`. Drawn over
   * the HP bar's top-right corner, with no countdown ring and a flash as each one ends.
   */
  debuffs?: readonly DebuffRecord[];
}

export interface StatHUDOptions {
  /** Re-resolved every frame, so the player's portrait tracks a change of armor. */
  portraitProvider: () => string;
  statsProvider: () => StatHUDStats;
  anchor?: StatHUDAnchor;
  /** On-screen width in CSS px; the height follows the frame's aspect ratio. */
  widthPx?: number;
  /**
   * Extra pixels added to the default 12px top offset, so a second card can stack directly
   * beneath another at the same anchor rather than overlapping it.
   */
  topOffsetPx?: number;
  /** Start hidden (the boss variant) rather than visible. Defaults to visible. */
  initiallyVisible?: boolean;
  /**
   * Outline the bar when the supplied health goes *up*. **Off by default, and on only for the
   * player.** The damage flash stays unconditional either way.
   *
   * A card whose health regenerates on a timer — the boss's `autoHealPerSecond` — sees a heal
   * on very nearly every frame, so the outline never gets a chance to expire and reads as a
   * permanent white border rather than as feedback. Opt-in keeps it meaning "something healed
   * you just now", which is only true where healing is an event.
   */
  healFlash?: boolean;
  /**
   * Slide the card in from (and out past) the left screen edge instead of appearing instantly.
   *
   * **On only for the boss card.** The boss card's appearance *is* an event — a fight starting
   * — so the movement carries meaning. The player card is permanent furniture: it is up before
   * the player can act and never leaves, so an entrance animation would be a one-off flourish
   * on something that is simply part of the frame.
   *
   * Only meaningful for a left-anchored card; a right- or center-anchored one would slide from
   * the wrong edge, which is why this is opt-in rather than derived from the anchor.
   */
  slide?: boolean;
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
      top: ${EDGE_INSET_PX}px;
      width: var(--stat-hud-width);
      aspect-ratio: ${FRAME_W} / ${FRAME_H};
      z-index: ${UILayer.HUD};
      pointer-events: none;
      image-rendering: pixelated;
    }
    .stat-hud--top-left { left: ${EDGE_INSET_PX}px; }

    /*
     * ═══ Slide in / out (boss card only — see StatHUDOptions.slide) ═══
     *
     * Transform and opacity only, so the whole thing is composited and none of it costs a
     * layout pass on a frame that is already simulating a boss fight.
     *
     * The offset clears the card's own width *plus* its inset from the edge, so it is fully
     * off-screen rather than resting a pixel inside it. Left-anchored cards set no transform of
     * their own, so nothing here has to be composed with one (unlike --top-center).
     */
    .stat-hud--slide {
      transition: transform ${SLIDE_MS}ms ease-out, opacity ${SLIDE_MS}ms ease-out;
    }
    .stat-hud--offscreen {
      transform: translateX(calc(-100% - ${EDGE_INSET_PX}px));
      opacity: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .stat-hud--slide { transition: none; }
    }

    /*
     * Temporarily blanked while a full-screen surface is up — see setSuppressed(). Deliberately
     * a display toggle and NOT the slide state: the card keeps its slid-in transform underneath,
     * so uncovering it puts it straight back where it was instead of re-playing the arrival.
     */
    .stat-hud--suppressed { display: none !important; }
    .stat-hud--top-right { right: ${EDGE_INSET_PX}px; }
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
     * Above the frame, unlike the other two bars — and this is the load-bearing line, not the
     * append order: .stat-hud__bar sets z-index 0 and .stat-hud__frame sets 1, so a stacking
     * context puts the frame over ANY bar however late it is appended: the HP and STAM bars are
     * meant to be covered, since they show through punched holes. The hunger bar has no hole to show
     * through (see HUNGER_PX), so it has to win. Level 2, the same as the boost row it shares the
     * solid panel with.
     */
    .stat-hud__bar--hunger { z-index: 2; }
    /* Palette only — the band boundaries are the HP bar's, so all three bars are lit alike. */
    .stat-hud__bar--hunger .stat-hud__bar-fill {
      background: linear-gradient(
        to bottom,
        var(--ui-stat-bar-hunger-shade) 0%, var(--ui-stat-bar-hunger-shade) 17%,
        var(--ui-stat-bar-hunger-lit) 17%, var(--ui-stat-bar-hunger-lit) 50%,
        var(--ui-stat-bar-hunger) 50%, var(--ui-stat-bar-hunger) 93%,
        var(--ui-stat-bar-hunger-shade) 93%, var(--ui-stat-bar-hunger-shade) 100%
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
    /*
     * Exhaustion: the same ::after outline, blinking — so the "your stamina is gone" warning is a
     * second use of the heal outline's machinery rather than a third flash mechanism. It's a blink
     * and not a fill change because an empty bar has almost no fill left to recolor.
     *
     * Ivory rather than red: red is reserved for damage, and this is a spent resource, not a
     * wound. Two blinks a second — under the photosensitivity guideline, and slow enough to read
     * as pulsing rather than flickering.
     */
    .stat-hud__bar--exhaust-flash::after {
      animation: stat-hud-exhaust 500ms steps(1, end) infinite;
    }
    @keyframes stat-hud-exhaust {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    /* Same accommodation the debuff badges make: a steady outline still carries the warning. */
    @media (prefers-reduced-motion: reduce) {
      .stat-hud__bar--exhaust-flash::after { animation: none; opacity: 0.7; }
    }

    /* ═══ Boost row ═══
     * Above the frame: the third row is solid panel art, not a punched hole.
     *
     * The cells themselves are the shared .ui-buff component (see ui-styles.ts) — this file
     * only positions the row and overrides the cell's fixed --buff-size with a height that
     * tracks the row, so the icons scale with the card's widthPx like everything else on it.
     */
    .stat-hud__boosts {
      position: absolute;
      display: flex;
      align-items: center;
      /*
       * Tight, and a percentage of the row so it scales with the card. Four cells at the row's
       * full height plus three of these gaps has to fit inside BOOST_RECT's width — the cells are
       * flex: none, so a gap that doesn't fit overflows the panel rather than shrinking them.
       */
      gap: 2%;
      z-index: 2;
    }
    /*
     * Above the frame *and* above the boost row: the affliction badges overlap the HP bar's end, so
     * they have to win against the frame's border art that the bar is drawn under.
     */
    .stat-hud__debuffs {
      position: absolute;
      display: flex;
      align-items: center;
      /* Right-anchored, so the row grows leftward from the bar's end. */
      justify-content: flex-end;
      /* Tighter than the boost row's: these are a cluster of warnings, and reading as one group is
         the point. A percentage, so it scales with the card. */
      gap: 1.2%;
      z-index: 3;
      pointer-events: none;
    }
    .stat-hud__debuffs .ui-buff,
    .stat-hud__boosts .ui-buff {
      width: auto;
      height: 100%;
      aspect-ratio: 1;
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

export class StatHUD {
  private container: HTMLDivElement;
  private portraitImg: HTMLImageElement;
  private hpBar: HTMLDivElement;
  private hpFill: HTMLDivElement;
  private stamBar: HTMLDivElement;
  private stamFill: HTMLDivElement;
  private hungerBar: HTMLDivElement;
  private hungerFill: HTMLDivElement;
  private boostRow: HTMLDivElement;
  private debuffRow: HTMLDivElement;
  private labelEl: HTMLDivElement;

  private portraitProvider: () => string;
  private statsProvider: () => StatHUDStats;
  /** See StatHUDOptions.healFlash — off unless the card's healing is an event, not a trickle. */
  private healFlashEnabled: boolean;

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
  /** Same guard for the affliction row. */
  private debuffCount = -1;

  /** See StatHUDOptions.slide. */
  private slideEnabled: boolean;
  /**
   * What the card has been *told* to be, which is not what it currently looks like: during a
   * slide-out it is still on screen. Every setVisible compares against this, so a repeat call
   * can't restart the animation.
   */
  private visible = false;
  /** Pending "take it out of the layout" after a slide-out; cancelled by a slide back in. */
  private slideTimer = 0;

  constructor(options: StatHUDOptions) {
    injectStatHudStyles();

    this.portraitProvider = options.portraitProvider;
    this.statsProvider = options.statsProvider;
    this.healFlashEnabled = options.healFlash ?? false;
    this.slideEnabled = options.slide ?? false;

    const anchor = options.anchor ?? StatHUDAnchor.TOP_LEFT;
    this.container = document.createElement('div');
    this.container.className = `stat-hud stat-hud--${anchor}`;
    if (this.slideEnabled) this.container.classList.add('stat-hud--slide');
    this.container.style.setProperty('--stat-hud-width', `${options.widthPx ?? DEFAULT_WIDTH_PX}px`);
    if (options.topOffsetPx) {
      this.container.style.top = `${EDGE_INSET_PX + options.topOffsetPx}px`;
    }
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

    this.hungerBar = document.createElement('div');
    this.hungerBar.className = 'stat-hud__bar stat-hud__bar--hunger';
    placeRect(this.hungerBar, HUNGER_RECT);
    this.hungerFill = document.createElement('div');
    this.hungerFill.className = 'stat-hud__bar-fill';
    this.hungerBar.appendChild(this.hungerFill);

    const frame = document.createElement('div');
    frame.className = 'stat-hud__frame';

    // The row exists even with no boosts, so the frame never shifts when one appears.
    this.boostRow = document.createElement('div');
    this.boostRow.className = 'stat-hud__boosts';
    placeRect(this.boostRow, BOOST_RECT);

    // Its own row rather than part of the boost row: they mean opposite things and sit in
    // different places, and one flashes.
    this.debuffRow = document.createElement('div');
    this.debuffRow.className = 'stat-hud__debuffs';
    placeRect(this.debuffRow, DEBUFF_RECT);

    this.labelEl = document.createElement('div');
    this.labelEl.className = 'stat-hud__label';
    placeRect(this.labelEl, LABEL_RECT);

    // The hunger bar is appended AFTER the frame — it draws over solid panel art rather than
    // through a hole, so it has to win against it. Everything before the frame shows through.
    this.container.append(
      portraitCell, this.hpBar, this.stamBar, frame,
      this.hungerBar, this.boostRow, this.debuffRow, this.labelEl,
    );
    (document.getElementById('game-container') || document.body).appendChild(this.container);

    // Applied directly rather than through setVisible, which is a no-op for the state the card
    // is already in. A slide card also has to start *parked* off-screen, so its first show is a
    // transition from somewhere rather than an animation of its own construction.
    this.visible = options.initiallyVisible ?? true;
    this.container.style.display = this.visible ? 'block' : 'none';
    if (this.slideEnabled && !this.visible) this.container.classList.add('stat-hud--offscreen');
  }

  /**
   * Pulls a fresh snapshot and redraws. Call once per frame while the card is up.
   *
   * `dt` ticks the two flash timers, so they are frame-rate independent the way the sprite
   * flash is. Bar widths are written unconditionally — they are two style assignments, and a
   * render-key guard like `SlotBarHUD`'s would fight the smooth stamina refill.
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
      } else if (this.healFlashEnabled) {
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
    // No timer: the breather's length is the owner's business, and the class is simply on for as
    // long as it lasts. The blink itself is CSS, so it costs nothing per frame.
    this.stamBar.classList.toggle('stat-hud__bar--exhaust-flash', !!stats.staminaExhausted);
    // Hidden outright when the caller supplies no fraction, so the boss card is untouched.
    this.hungerBar.style.display = stats.hungerFraction === undefined ? 'none' : '';
    if (stats.hungerFraction !== undefined) {
      this.hungerFill.style.width = `${Math.max(0, Math.min(1, stats.hungerFraction)) * 100}%`;
    }

    this.renderBoosts(stats.boosts ?? []);
    this.renderDebuffs(stats.debuffs ?? []);

    const label = stats.label ?? '';
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.labelEl.textContent = label;
    }
  }

  /**
   * Draws the countdown rings. The row's children are rebuilt only when the boost *count*
   * changes; on every other frame `syncBuffCell` just re-points each icon and re-sweeps its ring,
   * since the ring animates continuously and rebuilding the DOM each frame would restart the
   * icons' image loads. The markup and the sweep maths are shared with the inventory — BuffIcons.ts.
   */
  private renderBoosts(boosts: readonly BuffRecord[]) {
    if (boosts.length !== this.boostCount) {
      this.boostCount = boosts.length;
      this.boostRow.innerHTML = boosts.map(() => buffCellHtml()).join('');
    }

    for (let i = 0; i < boosts.length; i++) {
      syncBuffCell(this.boostRow.children[i] as HTMLElement, boosts[i]);
    }
  }

  /**
   * Draws the affliction badges. Same rebuild-on-count-change discipline as the boost row; per
   * frame `syncDebuffCell` only toggles the flash, since there is no ring to sweep.
   */
  private renderDebuffs(debuffs: readonly DebuffRecord[]) {
    if (debuffs.length !== this.debuffCount) {
      this.debuffCount = debuffs.length;
      this.debuffRow.innerHTML = debuffs.map(() => debuffCellHtml()).join('');
    }

    for (let i = 0; i < debuffs.length; i++) {
      syncDebuffCell(this.debuffRow.children[i] as HTMLElement, debuffs[i]);
    }
  }

  /**
   * Mirrors `SlotBarHUD.setVisible` so the game loop can drive both the same way.
   *
   * **Idempotent, and that is load-bearing for the slide**: `index.ts` calls this every frame
   * with the current answer, so re-asserting the state the card is already in must not restart
   * the animation.
   */
  setVisible(visible: boolean) {
    if (visible === this.visible) return;
    this.visible = visible;

    if (!this.slideEnabled) {
      this.container.style.display = visible ? 'block' : 'none';
      return;
    }

    window.clearTimeout(this.slideTimer);

    if (visible) {
      // Laid out off-screen first, then released on the next frame. A transition needs a
      // rendered starting point, and an element going from `display: none` has none — set both
      // in one go and the browser folds them into a single recalculation, so the card would
      // simply appear at its resting place.
      this.container.classList.add('stat-hud--offscreen');
      this.container.style.display = 'block';
      // Re-checked inside the frame: a hide arriving before it runs must win, or the card
      // would slide in after the boss it belongs to is already gone.
      requestAnimationFrame(() => {
        if (this.visible) this.container.classList.remove('stat-hud--offscreen');
      });
    } else {
      // Kept in the layout for the duration of the slide, then taken out of it — hiding
      // immediately would cut the animation off on its first frame.
      this.container.classList.add('stat-hud--offscreen');
      this.slideTimer = window.setTimeout(() => {
        this.container.style.display = 'none';
      }, SLIDE_MS);
    }
  }

  /**
   * Hides the card without touching its visibility state, for a surface that covers the screen
   * (the inventory) rather than an event that ends the fight.
   *
   * The distinction is the whole point: `setVisible(false)` means "this card's subject is gone",
   * and coming back from it is an arrival worth animating. Opening the inventory is neither — so
   * it toggles a `display` class over the top and leaves the slide state alone, and closing it
   * reveals the card already in place. Otherwise every inventory close re-plays the slide-in.
   */
  setSuppressed(suppressed: boolean) {
    this.container.classList.toggle('stat-hud--suppressed', suppressed);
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
