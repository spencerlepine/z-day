/**
 * Recolors the 16x16-enemy sprite sheets to a blue zombie palette.
 * Reads PNGs from src/assets/sprites/16x16-enemy/, applies palette swap,
 * writes results to src/assets/sprites/16x16-enemy-blue/.
 */

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const SRC_DIR = path.join(__dirname, '../src/assets/sprites/16x16-enemy');
const DEST_DIR = path.join(__dirname, '../src/assets/sprites/16x16-enemy-blue');

fs.mkdirSync(DEST_DIR, { recursive: true });

function recolorPixel(r, g, b, a) {
  if (a === 0) return [r, g, b, a];

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lum = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (lum > 0.5 ? (2 - max - min) : (max + min));

  let hue = 0;
  if (max !== min) {
    const d = max - min;
    if (max === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) hue = ((bn - rn) / d + 2) / 6;
    else hue = ((rn - gn) / d + 4) / 6;
  }

  // Very dark pixels (outlines) - make them darker/more blue-purple
  if (lum < 0.15) {
    return [
      Math.round(r * 0.4),
      Math.round(g * 0.4),
      Math.round(b * 0.7),
      a
    ];
  }

  // Near-black with slight color (dark outlines)
  if (lum < 0.25 && sat < 0.5) {
    return [
      Math.round(r * 0.4),
      Math.round(g * 0.45),
      Math.round(Math.min(255, b * 0.8)),
      a
    ];
  }

  // White/near-white pixels (eyes, shirt highlights) - make slightly icy blue
  if (lum > 0.85 && sat < 0.2) {
    return [
      Math.round(r * 0.75),
      Math.round(g * 0.82),
      Math.round(Math.min(255, b * 1.0)),
      a
    ];
  }

  // Skin tones and warm tones -> blue zombie
  const isSkinTone = (hue < 0.12 || hue > 0.92) && sat > 0.15 && lum > 0.2;
  const isWarmTone = hue >= 0.12 && hue < 0.2 && sat > 0.1 && lum > 0.2;

  if (isSkinTone || isWarmTone) {
    if (lum > 0.7) {
      // Light skin -> pale icy blue
      return [Math.round(100 + (lum - 0.7) * 80), Math.round(130 + (lum - 0.7) * 80), Math.round(190 + (lum - 0.7) * 60), a];
    } else if (lum > 0.45) {
      // Mid skin -> medium cold blue
      const t = (lum - 0.45) / 0.25;
      return [Math.round(50 + t * 50), Math.round(80 + t * 50), Math.round(140 + t * 50), a];
    } else {
      // Dark skin/shadow -> deep navy blue
      const t = (lum - 0.2) / 0.25;
      return [Math.round(25 + t * 25), Math.round(40 + t * 40), Math.round(80 + t * 60), a];
    }
  }

  // Brown tones (hair, shoes) - make darker, more blue-gray
  if (hue >= 0.02 && hue < 0.15 && sat > 0.2 && lum >= 0.15 && lum <= 0.5) {
    return [
      Math.round(r * 0.35),
      Math.round(g * 0.4),
      Math.round(Math.min(255, b * 0.7)),
      a
    ];
  }

  // Gray/neutral tones - shift slightly blue
  if (sat < 0.15 && lum > 0.25 && lum < 0.85) {
    return [
      Math.round(r * 0.6),
      Math.round(g * 0.7),
      Math.round(Math.min(255, b * 0.95)),
      a
    ];
  }

  // Default: desaturate and blue-shift
  return [
    Math.round(r * 0.55),
    Math.round(g * 0.65),
    Math.round(Math.min(255, b * 0.9)),
    a
  ];
}

function processImage(filename) {
  const srcPath = path.join(SRC_DIR, filename);
  const destPath = path.join(DEST_DIR, filename);

  const data = fs.readFileSync(srcPath);
  const png = PNG.sync.read(data);

  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const idx = (png.width * y + x) << 2;
      const [nr, ng, nb, na] = recolorPixel(
        png.data[idx],
        png.data[idx + 1],
        png.data[idx + 2],
        png.data[idx + 3]
      );
      png.data[idx] = nr;
      png.data[idx + 1] = ng;
      png.data[idx + 2] = nb;
      png.data[idx + 3] = na;
    }
  }

  const buffer = PNG.sync.write(png);
  fs.writeFileSync(destPath, buffer);
  console.log(`  ✓ ${filename}`);
}

const pngFiles = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.png'));
console.log(`Recoloring ${pngFiles.length} sprite sheets to blue zombie palette...`);
pngFiles.forEach(processImage);

const jsonFiles = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.json'));
jsonFiles.forEach(filename => {
  const srcPath = path.join(SRC_DIR, filename);
  const destPath = path.join(DEST_DIR, filename);
  fs.copyFileSync(srcPath, destPath);
  console.log(`  ✓ ${filename} (copied)`);
});

console.log(`\nDone! Blue zombie sprites written to: ${DEST_DIR}`);
