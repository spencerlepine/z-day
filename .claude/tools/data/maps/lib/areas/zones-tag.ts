// Layer 9b — the zone tag layer: a per-tile enum from the masks the area already has, for other systems
// (spawn tables prefer alleys and the fringe, ambience shifts in the core, loot counts per zone, the minimap
// tints a found secret). Assigned in priority order; written on the area map as `zones: { legend, rle }`
// ([value, run, …] row-major).
import type { Canvas } from './canvas.ts';
import type { Envelope } from './envelope.ts';
import type { Rect } from '../types.ts';

const LEGEND = ['wild', 'core', 'fringe', 'street', 'alley', 'yard', 'secret', 'vista'];

function tagZones(c: Canvas, env: Envelope, signal: Float32Array, vista: Uint8Array, yards: Rect[], pocket: Rect | null): { legend: string[]; rle: number[] } {
  const { width: W, height: H } = c.area;
  const yard = new Uint8Array(W * H);
  for (const r of yards) for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) yard[y * W + x] = 1;
  const nearBuilt = (x: number, y: number) => {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H && c.solid[(y + dy) * W + x + dx]) return true;
    return false;
  };
  const rle: number[] = [];
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    const inEnv = env.E[i] < 1;
    let z = 0;
    if (pocket && x >= pocket.x && y >= pocket.y && x < pocket.x + pocket.width && y < pocket.y + pocket.height) z = 6;
    else if (vista[i]) z = 7;
    else if (c.way[i] || c.lane[i]) z = 3;
    else if (yard[i] && !c.solid[i]) z = 5;
    else if (inEnv && !c.solid[i] && signal[i] < 0.3 && nearBuilt(x, y)) z = 4;
    else if (inEnv) z = env.uLocal(i) >= 0.6 * env.u ? 1 : 2;
    if (rle.length && rle[rle.length - 2] === z) rle[rle.length - 1]++;
    else rle.push(z, 1);
  }
  return { legend: LEGEND, rle };
}

export { tagZones };
