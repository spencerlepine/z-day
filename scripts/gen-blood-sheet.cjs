/**
 * Generates the blood hit sprite sheet used by BloodSystem.
 * Produces a 5-frame 16x16 horizontal strip (blood-sheet.png) plus a
 * matching atlas (blood.json) in the same format as explosion.json.
 *
 * The animation is a quick splatter: a small dark-red burst that expands
 * outward into scattered droplets, then thins and fades. Deterministic
 * (seeded PRNG) so re-running produces identical output.
 */

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const FRAME = 16;
const FRAMES = 5;
const OUT_DIR = path.join(__dirname, '../src/assets/sprites/effects');

// Deterministic PRNG (mulberry32) so the sheet is reproducible.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Blood palette (dark → bright red), picked per droplet for variation.
const PALETTE = [
  [90, 0, 0],
  [130, 8, 8],
  [170, 20, 20],
  [200, 30, 24],
];

const png = new PNG({ width: FRAME * FRAMES, height: FRAME });
// Start fully transparent.
png.data.fill(0);

function setPixel(frame, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= FRAME || y >= FRAME) return;
  const gx = frame * FRAME + x;
  const idx = (png.width * y + gx) << 2;
  // Alpha-blend over whatever is already there (keeps overlapping droplets solid).
  const existing = png.data[idx + 3];
  if (a >= existing) {
    png.data[idx] = r;
    png.data[idx + 1] = g;
    png.data[idx + 2] = b;
    png.data[idx + 3] = a;
  }
}

// A blob is a small filled disc of blood at (cx, cy) with a given radius.
function stampBlob(frame, cx, cy, radius, color, alpha) {
  const r2 = radius * radius;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) {
        // Slightly darken toward the edge for a rounded look.
        const edge = 1 - (Math.sqrt(d2) / (radius + 0.001)) * 0.35;
        setPixel(
          frame,
          x,
          y,
          Math.round(color[0] * edge),
          Math.round(color[1] * edge),
          Math.round(color[2] * edge),
          alpha,
        );
      }
    }
  }
}

const rand = mulberry32(1337);
const CX = FRAME / 2 - 0.5;
const CY = FRAME / 2 - 0.5;

// Pre-generate a fixed set of droplets, each with a direction, distance, and size.
// Frames animate them: burst out from center, then shrink and fade.
const DROPLETS = 10;
const droplets = [];
for (let i = 0; i < DROPLETS; i++) {
  const angle = rand() * Math.PI * 2;
  const maxDist = 3 + rand() * 4; // final scatter distance
  const size = 1.2 + rand() * 1.6;
  const color = PALETTE[Math.floor(rand() * PALETTE.length)];
  droplets.push({ angle, maxDist, size, color });
}

// Per-frame timeline for the whole splatter.
// t: how far droplets have travelled outward (0..1)
// core: central impact blob radius
// alpha: overall opacity
const TIMELINE = [
  { t: 0.0, core: 3.5, sizeMul: 0.4, alpha: 255 },
  { t: 0.45, core: 2.6, sizeMul: 1.0, alpha: 255 },
  { t: 0.8, core: 1.6, sizeMul: 1.0, alpha: 225 },
  { t: 1.0, core: 0.9, sizeMul: 0.85, alpha: 160 },
  { t: 1.0, core: 0.0, sizeMul: 0.6, alpha: 90 },
];

for (let f = 0; f < FRAMES; f++) {
  const tl = TIMELINE[f];

  // Central impact splat.
  if (tl.core > 0) {
    stampBlob(f, CX, CY, tl.core, PALETTE[1], tl.alpha);
  }

  // Scattered droplets flying outward.
  for (const d of droplets) {
    const dist = d.maxDist * tl.t;
    const dx = Math.cos(d.angle) * dist;
    const dy = Math.sin(d.angle) * dist;
    const radius = Math.max(0.5, d.size * tl.sizeMul);
    stampBlob(f, CX + dx, CY + dy, radius, d.color, tl.alpha);
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'blood-sheet.png'), PNG.sync.write(png));

// Build the atlas JSON (matches explosion.json / fire.json format).
const frames = {};
for (let f = 0; f < FRAMES; f++) {
  frames[`blood_0_${f}`] = {
    frame: { x: f * FRAME, y: 0, w: FRAME, h: FRAME },
  };
}
const atlas = {
  frames,
  meta: {
    image: 'blood-sheet.png',
    size: { w: FRAME * FRAMES, h: FRAME },
  },
};
fs.writeFileSync(path.join(OUT_DIR, 'blood.json'), JSON.stringify(atlas, null, 2));

console.log(`Done! Wrote blood-sheet.png (${FRAME * FRAMES}x${FRAME}) and blood.json to ${OUT_DIR}`);
