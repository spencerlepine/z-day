/**
 * LocationCard — the area name and danger level shown as the screen fades back in after a map
 * change. `TransitionSystem` owns the timing; this owns the look, so a system never carries CSS.
 *
 * The name rides the bunker title plate; under it, a strip reads "Danger level", the tier in its
 * difficulty colour, and one pip per tier lit up to this one — so the tier also reads by count.
 */
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { DIFFICULTY_COLORS } from './MapData';
import { UILayer } from '../Layers';
import { uiPx } from '../styles/SharedStyles';
import { artPx, bunkerBevelCss, injectBunkerStyles, plateCss, UI_BUNKER_CLASS } from '../styles/BunkerStyles';

/** Player-facing name for each difficulty tier, in ascending order — the pips follow it. */
const DANGER_LABELS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: 'Safe Zone',
  [Difficulty.MODERATE]: 'Moderate',
  [Difficulty.DANGEROUS]: 'Dangerous',
  [Difficulty.HOSTILE]: 'Hostile',
  [Difficulty.NIGHTMARE]: 'Nightmare',
  [Difficulty.HELL]: 'Hell',
};
const TIERS = Object.keys(DANGER_LABELS) as Difficulty[];

/** From this tier up, the plate's rim turns danger-red. */
const HOSTILE_TIER = TIERS.indexOf(Difficulty.HOSTILE);

export class LocationCard {
  private el: HTMLDivElement;

  /** `fadeMs` is the card's own fade in/out. */
  constructor(fadeMs: number) {
    injectBunkerStyles();
    injectStyles(fadeMs);
    this.el = document.createElement('div');
    this.el.className = `ui-location-card ${UI_BUNKER_CLASS}`;
    (document.getElementById('game-container') || document.body).appendChild(this.el);
  }

  show(name: string, difficulty?: Difficulty) {
    const tier = difficulty ? TIERS.indexOf(difficulty) : -1;
    const color = difficulty ? DIFFICULTY_COLORS[difficulty] : 'var(--ui-text-dim)';
    const pips = TIERS.map((_, i) => `<i class="ui-location-card__pip${i <= tier ? ' ui-location-card__pip--lit' : ''}"></i>`).join('');
    this.el.classList.toggle('ui-location-card--hostile', tier >= HOSTILE_TIER);
    this.el.style.setProperty('--danger', color);
    this.el.innerHTML =
      `<div class="ui-location-card__name">${name}</div>`
      + '<div class="ui-location-card__danger">'
      + '<span class="ui-location-card__caption">Danger level</span>'
      + `<span class="ui-location-card__tier">${difficulty ? DANGER_LABELS[difficulty] : 'Unknown'}</span>`
      + `<span class="ui-location-card__pips">${pips}</span>`
      + '</div>';
    this.el.style.opacity = '1';
  }

  hide() {
    this.el.style.opacity = '0';
  }
}

let stylesInjected = false;

function injectStyles(fadeMs: number) {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    .ui-location-card {
      position: fixed;
      inset: 0;
      z-index: ${UILayer.SCENE_FADE_LABEL};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      gap: var(--ui-space-xs);
      padding-top: 25%;
      font-family: var(--font-game);
      pointer-events: none;
      opacity: 0;
      transition: opacity ${fadeMs}ms ease;
    }
${plateCss('.ui-location-card__name')}
    .ui-location-card__name {
      font-size: var(--ui-font-title);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--ui-text-accent-light);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
    }
    .ui-location-card--hostile .ui-location-card__name {
      --plate-rim-lit: var(--ui-red-bright);
      --plate-rim-shade: var(--ui-red-dark);
      --plate-pip: var(--ui-danger-border);
    }
    .ui-location-card__danger {
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-border);
      --bv-frame: var(--ui-inner-line);
      --bv-frame-shade: var(--ui-inset-shade);
      --bv-recess: var(--ui-button-recess);
      --bv-face: var(--ui-panel-dark);
      --bv-face-shade: var(--ui-panel-dark-shade);
      display: flex;
      align-items: center;
      gap: var(--ui-space-sm);
      padding: calc(${artPx(3)} + ${uiPx(2)}) calc(${artPx(3)} + var(--ui-space-sm));
      font-size: var(--ui-font-caption);
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
${bunkerBevelCss('.ui-location-card__danger', { chamfer: 1, frame: 1 })}
    .ui-location-card__caption { color: var(--ui-text-muted); }
    .ui-location-card__tier { color: var(--danger); }
    .ui-location-card__pips {
      display: flex;
      gap: ${artPx(1)};
    }
    .ui-location-card__pip {
      width: ${artPx(3)};
      height: ${artPx(3)};
      background: var(--ui-inner-line);
    }
    .ui-location-card__pip--lit { background: var(--danger); }
  `;
  document.head.appendChild(style);
}
