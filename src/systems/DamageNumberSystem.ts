import { Container, Text, TextStyle } from 'pixi.js';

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
    const style = new TextStyle({
      fontFamily: 'monospace',
      fontSize: isCrit ? 10 : 8,
      fontWeight: isCrit ? 'bold' : 'normal',
      fill: isCrit ? '#ffcc00' : isPlayer ? '#ff4444' : '#ffffff',
      stroke: { color: '#000000', width: 2 },
    });
    const text = new Text({ text: `${damage}`, style });
    text.anchor.set(0.5, 1);
    text.x = x + (Math.random() - 0.5) * 6;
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
