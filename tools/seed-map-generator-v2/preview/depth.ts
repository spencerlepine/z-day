// Depth overlay (lib/depth/, phase 1): the world's topology over the overworld, no art.
//   fill      a tint per level (warm raised, cool sunk); water floors blue, void floors black
//   lines     thin dark: a ledge (1-level edge); thick magenta: a cliff (2+ levels at once)
//   stairs    yellow: a south stair's face rows, a side stair's column
//   markers   ▲ peak (with its level), ● valley floor (land / water / void), with its depth

export interface DepthStair {
  x: number;
  y: number;
  dir: 's' | 'e' | 'w';
  width: number;
  rows: number;
  from: number;
  to: number;
}
export interface DepthRegion {
  level: number;
  floor: number;
  x: number;
  y: number;
  area: number;
  peak: boolean;
  bottom: boolean;
}
export interface DepthData {
  x: number;
  y: number;
  width: number;
  height: number;
  level: number[];
  floor: number[];
  regions: DepthRegion[];
  stairs: DepthStair[];
  stats: Record<string, unknown>;
}

const LEVEL_TINT: Record<number, [number, number, number, number]> = {
  [-2]: [30, 50, 140, 0.55],
  [-1]: [70, 110, 190, 0.45],
  0: [0, 0, 0, 0],
  1: [240, 200, 90, 0.35],
  2: [240, 130, 50, 0.45],
  3: [250, 250, 250, 0.55],
};
const FLOOR_TINT: [number, number, number, number][] = [[0, 0, 0, 0], [40, 140, 255, 0.75], [0, 0, 0, 0.92]];
const FLOOR_NAME = ['land', 'water', 'void'];
const LEDGE_COLOR = 'rgba(20,16,10,.9)';
const CLIFF_COLOR = '#ff2bd6';
const STAIR_COLOR = '#ffe600';
const T = 16;

function createDepthOverlay(depth: DepthData) {
  const { width: w, height: h, level, floor } = depth;

  // One pixel a tile, drawn scaled up.
  const fill = new OffscreenCanvas(w, h);
  const img = new ImageData(w, h);
  for (let i = 0; i < level.length; i++) {
    const [r, g, b, a] = floor[i] ? FLOOR_TINT[floor[i]] : (LEVEL_TINT[level[i]] ?? [255, 0, 0, 1]);
    img.data.set([r, g, b, a * 255], i * 4);
  }
  fill.getContext('2d')!.putImageData(img, 0, 0);

  // Edges along tile borders, in grid tiles: a ledge where side-by-side tiles differ by one level, a
  // cliff where by more.
  const ledges = new Path2D();
  const cliffs = new Path2D();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = level[y * w + x];
      if (x + 1 < w && level[y * w + x + 1] !== v) {
        const p = Math.abs(level[y * w + x + 1] - v) > 1 ? cliffs : ledges;
        p.moveTo(x + 1, y);
        p.lineTo(x + 1, y + 1);
      }
      if (y + 1 < h && level[(y + 1) * w + x] !== v) {
        const p = Math.abs(level[(y + 1) * w + x] - v) > 1 ? cliffs : ledges;
        p.moveTo(x, y + 1);
        p.lineTo(x + 1, y + 1);
      }
    }
  }

  // Draws over the overworld; `s` is screen px per world px.
  function draw(ctx: CanvasRenderingContext2D, cam: { x: number; y: number }, s: number, dpr: number) {
    const k = T * s; // screen px per tile
    const ox = (depth.x * T - cam.x) * s;
    const oy = (depth.y * T - cam.y) * s;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fill, ox, oy, w * k, h * k);
    ctx.setTransform(k, 0, 0, k, ox, oy);
    ctx.lineCap = 'square';
    ctx.strokeStyle = LEDGE_COLOR;
    ctx.lineWidth = Math.max(1 * dpr, k * 0.12) / k;
    ctx.stroke(ledges);
    ctx.strokeStyle = CLIFF_COLOR;
    ctx.lineWidth = Math.max(2.5 * dpr, k * 0.3) / k;
    ctx.stroke(cliffs);

    // Stairs: a bar over the rim tiles and the tiles below them, a tick on the low side.
    ctx.fillStyle = STAIR_COLOR;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(1 * dpr, k * 0.08) / k;
    const pad = Math.max(0, 2.5 * dpr / k - 0.5); // stays visible zoomed out
    for (const st of depth.stairs) {
      // A south stair fills its face rows; a side stair its column on the upper ground's edge.
      const [sw, sh] = st.dir === 's' ? [st.width, st.rows] : [1, st.width];
      ctx.fillRect(st.x - pad, st.y - pad, sw + 2 * pad, sh + 2 * pad);
      ctx.strokeRect(st.x - pad, st.y - pad, sw + 2 * pad, sh + 2 * pad);
    }
    ctx.restore();

    // Markers, in screen px.
    const r = Math.max(4 * dpr, Math.min(10 * dpr, k * 1.5));
    ctx.font = `bold ${Math.round(r * 1.3)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const reg of depth.regions) {
      if (!reg.peak && !reg.bottom) continue;
      const cx = ox + (reg.x + 0.5) * k;
      const cy = oy + (reg.y + 0.5) * k;
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = '#000';
      ctx.beginPath();
      if (reg.peak) {
        ctx.fillStyle = '#fff';
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy + r * 0.8);
        ctx.lineTo(cx - r, cy + r * 0.8);
        ctx.closePath();
      } else {
        ctx.fillStyle = ['#8a5a2b', '#2a8cff', '#000'][reg.floor];
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      const label = reg.peak ? `+${reg.level}` : `${reg.level}`;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeText(label, cx + r * 2.2, cy);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, cx + r * 2.2, cy);
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  // HUD lines for world tile (tx, ty): its level, then the world's depth stats.
  function hud(tx: number, ty: number): string[] {
    const x = tx - depth.x;
    const y = ty - depth.y;
    const stats = `depth ${JSON.stringify(depth.stats)}`;
    if (x < 0 || y < 0 || x >= w || y >= h) return [stats];
    const i = y * w + x;
    return [`depth level ${level[i] > 0 ? '+' : ''}${level[i]}${level[i] < 0 ? ` (${FLOOR_NAME[floor[i]]} floor)` : ''}`, stats];
  }

  return { draw, hud };
}

// The overlay, shown while the bar's `depth` box is ticked (or toggled with `h`).
function mountDepth(depth: DepthData, redraw: () => void) {
  const box = document.getElementById('depth') as HTMLInputElement;
  const overlay = createDepthOverlay(depth);
  box.onchange = () => {
    redraw();
    box.blur();
  };
  addEventListener('keydown', (e) => {
    if (e.key !== 'h' || (e.target as HTMLElement).tagName === 'SELECT') return;
    box.checked = !box.checked;
    redraw();
  });
  return {
    draw: (...args: Parameters<typeof overlay.draw>) => box.checked && overlay.draw(...args),
    hud: (tx: number, ty: number) => (box.checked ? overlay.hud(tx, ty) : []),
  };
}

export { mountDepth };
