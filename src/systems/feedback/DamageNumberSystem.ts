import { Container, Text } from 'pixi.js';
import { createWorldText, WorldTextSize, worldTextStyle } from '../../ui/styles/GameText';
import { UI_THEME } from '../../ui/styles/SharedStyles';
import { cosmeticRandom } from '../../Rng';

/**
 * One style per flavour, built once. These used to be allocated per spawn, which meant a
 * fresh TextStyle for every hit landed in a fight.
 *
 * The palette's own colours — amber for a crit, the stat card's damage-flash red for a hit taken,
 * ivory for a hit dealt — over the shared world-text stroke. A crit is told apart by size and colour,
 * never bold: DotGothic16 has no bold face, so the canvas would smear a synthetic one.
 */
const CRIT_STYLE = worldTextStyle({ size: WorldTextSize.LARGE, fill: UI_THEME.buttonTextHover });
const PLAYER_STYLE = worldTextStyle({ fill: UI_THEME.statBarHpFlashLit });
const ENEMY_STYLE = worldTextStyle({ fill: UI_THEME.text });

interface DamageNumber {
  text: Text;
  x: number;
  y: number;
  vy: number;
  lifetime: number;
  maxLifetime: number;
}

export class DamageNumberSystem {
  private numbers: DamageNumber[] = [];
  private worldContainer: Container;
  private enemyEnabled = true;
  private playerEnabled = true;

  constructor(worldContainer: Container) {
    this.worldContainer = worldContainer;
  }

  setEnemyEnabled(enabled: boolean) { this.enemyEnabled = enabled; }
  setPlayerEnabled(enabled: boolean) { this.playerEnabled = enabled; }

  spawnOnEnemy(x: number, y: number, damage: number, isCrit: boolean) {
    if (!this.enemyEnabled) return;
    this.spawn(x, y, damage, isCrit);
  }

  spawnOnPlayer(x: number, y: number, damage: number) {
    if (!this.playerEnabled) return;
    this.spawn(x, y, damage, false, true);
  }

  private spawn(x: number, y: number, damage: number, isCrit: boolean, isPlayer = false) {
    const style = isCrit ? CRIT_STYLE : isPlayer ? PLAYER_STYLE : ENEMY_STYLE;
    // createWorldText, not `new Text`, so the glyphs are rasterized for the current camera
    // zoom — these numbers live in the zoomed world container and were the one world-space
    // pop-up still being drawn at resolution 1 and upscaled into a blur.
    const text = createWorldText(`${damage}`, style);
    text.anchor.set(0.5, 1);
    text.x = x + (cosmeticRandom() - 0.5) * 6;
    text.y = y - 4;
    this.worldContainer.addChild(text);
    this.numbers.push({
      text,
      x: text.x,
      y: text.y,
      vy: -30,
      lifetime: 0,
      maxLifetime: isCrit ? 0.8 : 0.6,
    });
  }

  update(dt: number) {
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.lifetime += dt;
      n.y += n.vy * dt;
      n.text.y = n.y;
      n.text.alpha = 1 - (n.lifetime / n.maxLifetime);
      if (n.lifetime >= n.maxLifetime) {
        n.text.parent?.removeChild(n.text);
        n.text.destroy();
        this.numbers.splice(i, 1);
      }
    }
  }

  clearAll() {
    for (const n of this.numbers) {
      n.text.parent?.removeChild(n.text);
      n.text.destroy();
    }
    this.numbers = [];
  }
}
