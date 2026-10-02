/**
 * StatHUD — the HP / food / stamina stat card, rendered as a DOM overlay.
 *
 * **Nothing in this file knows whose card it is.** The caller supplies a `StatHUDStats` snapshot
 * through a provider, so a card for some other entity would be a second `new StatHUD({...})` and
 * no structural change. Only the player has one today — a boss shows its health on its own
 * enlarged floating bar instead (`BossDef.healthBarScale`).
 *
 * **DOM, not PixiJS** — per CLAUDE.md only the world is Pixi. Modelled on `SlotBarHUD`: pinned
 * flush inside `SafeArea`, `image-rendering: pixelated`, `setVisible()`, and a
 * per-frame `update()` driven from the game loop.
 *
 * **Pure CSS, no frame art, and almost none of it here.** Each meter is a shared
 * `StatMeter` row — an icon with an outlined, segmented bar coming out of it — and the status row
 * beneath is the shared `.ui-status-row` (buffs, then afflictions). The inventory's player tab
 * draws both from the same components, so the two screens can't drift. What this file owns is the
 * card's layout, its scale (`--meter-u`, from `widthU`), and the per-frame behaviour: fills,
 * flashes, and keeping the status cells in sync. There is no panel behind the card: the bars carry
 * their own border, so they read against any terrain without a backdrop hiding the world.
 *
 * **Two different flashes, and the difference is the point.** A fill flash means damage; an
 * outline flash means a heal. Both are triggered off a *change in the supplied value*, the way
 * `PlayerSystem` already detects it (strict `<` for damage), so any source of chip damage or
 * healing gets the feedback without having to ask for it. The heal outline is opt-in
 * (`healFlash`) because a card that regenerates on a timer would never stop showing it — see
 * StatHUDOptions.
 */
import { HIT_FLASH_DURATION } from '../../components/HitFlash';
import type { BuffRecord } from '../../entities/traits/Buffs';
import type { DebuffRecord } from '../../entities/traits/Debuffs';
import {
  buffCellHtml,
  debuffCellHtml,
  sortDebuffsForDisplay,
  syncBuffCell,
  syncDebuffCell,
} from '../components/BuffIcons';
import { meterFillWidth, StatMeterKind, statMeterHtml } from '../components/StatMeter';
import { injectSharedUIStyles, uiPx } from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/**
 * The width every `*_PX` size below (and the meters' own sizes in SharedStyles.ts) is quoted at.
 * `widthU / QUOTED_WIDTH_U` UI units is the card's scale, `--meter-u`.
 */
const QUOTED_WIDTH_U = 180;

/**
 * Default width of the card, in UI units: 420px at 1080p (scale 1.75) — ~22% of a 16:9 screen's
 * width and, with its rows, ~12% of its height, the proportions of `ref-game-ui-3.jpeg`'s card.
 * 4/3 of the quoted width, so the 16px meter icons are a whole multiple of their art at every
 * scale divisible by 0.75 (2× at 1.5, 3× at 2.25, 4× at 3).
 */
const DEFAULT_WIDTH_U = 240;

/**
 * Between meter rows. Zero, because the 16px icons already set a generous pitch for 9px bars; any
 * more and the card grows taller than the old frame art it replaced.
 */
const ROW_GAP_PX = 0;

/**
 * The status row's height, which *is* the cell size (see the `.ui-buff` override in the CSS). A
 * full row — four buffs, then every affliction type at once — is nine cells, which this keeps
 * inside the default card width.
 */
const STATUS_ROW_PX = 16;
/** Space above the status row, so the meters read as one group and the cells as another. */
const STATUS_ROW_GAP_PX = 3;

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
   * **Optional, and absent means the row isn't drawn at all** — a card for anything that doesn't
   * get hungry simply supplies nothing, and the stamina row closes up under the HP bar.
   */
  hungerFraction?: number;
  /**
   * The owner's active timed power-ups, in the order they should read left to right — hand in
   * `entity.buffs.active`, which is already sorted least-remaining-first (see BuffSet).
   *
   * Empty or omitted leaves the row blank; its space is reserved either way, so an icon
   * appearing never shifts anything laid out beneath the card. Capped at `MAX_ACTIVE_BUFFS` by
   * the buff set itself.
   *
   * **The icons render at roughly 14px** inside a 16px cell. Keep the art simple — a flat
   * silhouette, no fine detail, since anything smaller than a couple of pixels disappears.
   */
  boosts?: readonly BuffRecord[];
  /**
   * The owner's active damage-over-time afflictions — hand in `entity.debuffs.active`. Drawn in the
   * status row after the buffs, in a fixed per-type order (see `sortDebuffsForDisplay`), with no
   * timer and a flash as each one ends.
   */
  debuffs?: readonly DebuffRecord[];
}

export interface StatHUDOptions {
  statsProvider: () => StatHUDStats;
  anchor?: StatHUDAnchor;
  /** Width in UI units; every size on the card scales with it. */
  widthU?: number;
  /** Start hidden rather than visible. Defaults to visible. */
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
}

/** `calc()` for a size quoted in px at the default width. */
function u(px: number): string {
  return `calc(var(--meter-u) * ${px})`;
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
  // Shared sheet first: the meters and status cells are its components, and the CSS below
  // references its `var(--ui-*)` tokens.
  injectSharedUIStyles();

  const style = document.createElement('style');
  style.id = 'stat-hud-style';
  style.textContent = `
    /* Flush with the safe area's edges — the gap to the screen edge is SafeArea's. */
    .stat-hud {
      position: absolute;
      top: 0;
      width: var(--stat-hud-width);
      display: flex;
      flex-direction: column;
      gap: ${u(ROW_GAP_PX)};
      z-index: ${UILayer.HUD};
      pointer-events: none;
      image-rendering: pixelated;
    }
    .stat-hud--top-left { left: 0; }
    .stat-hud--top-right { right: 0; }
    .stat-hud--top-center { left: 50%; transform: translateX(-50%); }

    /*
     * The status row's cells stretch to the row's height rather than taking --buff-size, so they
     * scale with the card's widthU like everything else on it. The row exists even when empty, so
     * nothing below the card shifts when an icon appears.
     */
    .stat-hud .ui-status-row {
      height: ${u(STATUS_ROW_PX)};
      margin-top: ${u(STATUS_ROW_GAP_PX)};
      --status-cell-gap: ${u(2)};
      --status-group-gap: ${u(5)};
    }
    .stat-hud .ui-status-row .ui-buff {
      width: auto;
      height: 100%;
      aspect-ratio: 1;
    }
  `;
  document.head.appendChild(style);
}

/** Builds one shared meter row and hands back the two elements `update` writes to. */
function buildMeter(kind: StatMeterKind) {
  const holder = document.createElement('div');
  holder.innerHTML = statMeterHtml(kind);
  const row = holder.firstElementChild as HTMLDivElement;
  return {
    row,
    bar: row.querySelector('.ui-stat-meter__bar') as HTMLDivElement,
    fill: row.querySelector('.ui-stat-meter__fill') as HTMLDivElement,
  };
}

export class StatHUD {
  private container: HTMLDivElement;
  private hpBar: HTMLDivElement;
  private hpFill: HTMLDivElement;
  private stamBar: HTMLDivElement;
  private stamFill: HTMLDivElement;
  private hungerRow: HTMLDivElement;
  private hungerFill: HTMLDivElement;
  private boostRow: HTMLDivElement;
  private debuffRow: HTMLDivElement;

  private statsProvider: () => StatHUDStats;
  /** See StatHUDOptions.healFlash — off unless the card's healing is an event, not a trickle. */
  private healFlashEnabled: boolean;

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

  constructor(options: StatHUDOptions) {
    injectStatHudStyles();

    this.statsProvider = options.statsProvider;
    this.healFlashEnabled = options.healFlash ?? false;

    const widthU = options.widthU ?? DEFAULT_WIDTH_U;
    const anchor = options.anchor ?? StatHUDAnchor.TOP_LEFT;
    this.container = document.createElement('div');
    this.container.className = `stat-hud stat-hud--${anchor}`;
    this.container.style.setProperty('--stat-hud-width', uiPx(widthU));
    // Scales the shared meters' own sizes along with this file's.
    this.container.style.setProperty('--meter-u', uiPx(widthU / QUOTED_WIDTH_U));

    const hp = buildMeter(StatMeterKind.HEALTH);
    const hunger = buildMeter(StatMeterKind.HUNGER);
    const stam = buildMeter(StatMeterKind.STAMINA);
    this.hpBar = hp.bar;
    this.hpFill = hp.fill;
    this.hungerRow = hunger.row;
    this.hungerFill = hunger.fill;
    this.stamBar = stam.bar;
    this.stamFill = stam.fill;

    // The same two groups `statusRowHtml` renders, built once and kept in sync per frame. Two
    // groups rather than one list, so each keeps its own rebuild-on-count-change guard. Hung from
    // the bars' left edge rather than the icons', so the cells line up under the meters.
    const statusRow = document.createElement('div');
    statusRow.className = 'ui-status-row ui-status-row--meter-aligned';
    this.boostRow = document.createElement('div');
    this.boostRow.className = 'ui-status-row__group';
    this.debuffRow = document.createElement('div');
    this.debuffRow.className = 'ui-status-row__group';
    statusRow.append(this.boostRow, this.debuffRow);

    this.container.append(hp.row, hunger.row, stam.row, statusRow);
    safeAreaRoot().appendChild(this.container);

    this.setVisible(options.initiallyVisible ?? true);
  }

  /**
   * Pulls a fresh snapshot and redraws. Call once per frame while the card is up.
   *
   * `dt` ticks the two flash timers, so they are frame-rate independent the way the sprite
   * flash is. Bar widths are written unconditionally — they are a few style assignments, and a
   * render-key guard like `SlotBarHUD`'s would fight the smooth stamina refill.
   */
  update(dt: number) {
    const stats = this.statsProvider();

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
    this.hpBar.classList.toggle('ui-stat-meter__bar--damage-flash', this.damageFlashTimer > 0);
    this.hpBar.classList.toggle('ui-stat-meter__bar--heal-flash', this.healFlashTimer > 0);

    this.hpFill.style.width = meterFillWidth(stats.maxHealth > 0 ? stats.health / stats.maxHealth : 0);
    this.stamFill.style.width = meterFillWidth(stats.staminaFraction);
    // No timer: the breather's length is the owner's business, and the class is simply on for as
    // long as it lasts. The blink itself is CSS, so it costs nothing per frame.
    this.stamBar.classList.toggle('ui-stat-meter__bar--exhaust-flash', !!stats.staminaExhausted);
    // The whole row, icon included, is hidden when the caller supplies no fraction.
    this.hungerRow.style.display = stats.hungerFraction === undefined ? 'none' : '';
    if (stats.hungerFraction !== undefined) {
      this.hungerFill.style.width = meterFillWidth(stats.hungerFraction);
    }

    this.renderBoosts(stats.boosts ?? []);
    this.renderDebuffs(stats.debuffs ?? []);
  }

  /**
   * Draws the buff cells. The group's children are rebuilt only when the boost *count* changes; on
   * every other frame `syncBuffCell` just re-points each icon and re-drains its fill, since the
   * fill moves continuously and rebuilding the DOM each frame would restart the icons' image
   * loads. The markup and the timer maths are shared with the inventory — BuffIcons.ts.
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
   * Draws the affliction cells. Same rebuild-on-count-change discipline as the boost group; per
   * frame `syncDebuffCell` only toggles the flash, since there is no timer to drain.
   */
  private renderDebuffs(records: readonly DebuffRecord[]) {
    const debuffs = sortDebuffsForDisplay(records);
    if (debuffs.length !== this.debuffCount) {
      this.debuffCount = debuffs.length;
      this.debuffRow.innerHTML = debuffs.map(() => debuffCellHtml()).join('');
    }

    for (let i = 0; i < debuffs.length; i++) {
      syncDebuffCell(this.debuffRow.children[i] as HTMLElement, debuffs[i]);
    }
  }

  /** Mirrors `SlotBarHUD.setVisible` so the game loop can drive both the same way. */
  setVisible(visible: boolean) {
    this.container.style.display = visible ? 'flex' : 'none';
  }
}
