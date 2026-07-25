/**
 * Recolors the 16x16-enemy sprite sheets from human skin tones to zombie green.
 * Reads PNGs from src/assets/sprites/16x16-enemy/, applies palette swap,
 * writes results to src/assets/sprites/16x16-enemy-2/.
 */

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const SRC_DIR = path.join(__dirname, '../src/assets/sprites/16x16-enemy');
const DEST_DIR = path.join(__dirname, '../src/assets/sprites/16x16-enemy-2');

fs.mkdirSync(DEST_DIR, { recursive: true });

// Color mapping: [sourceR, sourceG, sourceB] -> [destR, destG, destB]
// Analyzed from the template sprite - it uses these main colors:
// - Dark outline/hair: very dark browns/blacks
// - Skin highlight: light peach/tan
// - Skin midtone: medium peach
// - Skin shadow: darker peach/brown
// - White (eyes, shirt details)

// We'll use a hue-shift approach: detect skin-tone pixels (high R, medium G, low B)
// and shift them to green zombie tones, while darkening outlines further.

function recolorPixel(r, g, b, a) {
  if (a === 0) return [r, g, b, a];

  // Normalize to 0-1
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lum = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (lum > 0.5 ? (2 - max - min) : (max + min));

  // Calculate hue
  let hue = 0;
  if (max !== min) {
    const d = max - min;
    if (max === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) hue = ((bn - rn) / d + 2) / 6;
    else hue = ((rn - gn) / d + 4) / 6;
  }

  // Very dark pixels (outlines) - make them darker/more blue-green
  if (lum < 0.15) {
    return [
      Math.round(r * 0.5),
      Math.round(g * 0.6),
      Math.round(b * 0.5),
      a
    ];
  }

  // Near-black with slight color (dark outlines, ~brown-black)
  if (lum < 0.25 && sat < 0.5) {
    return [
      Math.round(r * 0.4),
      Math.round(Math.min(255, g * 0.7)),
      Math.round(b * 0.5),
      a
    ];
  }

  // White/near-white pixels (eyes, shirt highlights) - make slightly gray/yellow
  if (lum > 0.85 && sat < 0.2) {
    return [
      Math.round(r * 0.85),
      Math.round(g * 0.9),
      Math.round(b * 0.7),
      a
    ];
  }

  // Skin tones: hue roughly 0-60° (0.0-0.17 in normalized), warm pinks/peach/tan
  // Also catch slightly orange/yellow tones
  const isSkinTone = (hue < 0.12 || hue > 0.92) && sat > 0.15 && lum > 0.2;
  const isWarmTone = hue >= 0.12 && hue < 0.2 && sat > 0.1 && lum > 0.2;

  if (isSkinTone || isWarmTone) {
    // Map to zombie green palette based on luminance
    if (lum > 0.7) {
      // Light skin -> light sickly green
      return [Math.round(140 + (lum - 0.7) * 100), Math.round(180 + (lum - 0.7) * 80), Math.round(100 + (lum - 0.7) * 50), a];
    } else if (lum > 0.45) {
      // Mid skin -> medium zombie green
      const t = (lum - 0.45) / 0.25;
      return [Math.round(80 + t * 60), Math.round(120 + t * 60), Math.round(60 + t * 40), a];
    } else {
      // Dark skin/shadow -> dark rotting green
      const t = (lum - 0.2) / 0.25;
      return [Math.round(40 + t * 40), Math.round(70 + t * 50), Math.round(30 + t * 30), a];
    }
  }

  // Brown tones (hair, shoes) - make darker, more gray-green
  if (hue >= 0.02 && hue < 0.15 && sat > 0.2 && lum >= 0.15 && lum <= 0.5) {
    return [
      Math.round(r * 0.4),
      Math.round(g * 0.6),
      Math.round(b * 0.4),
      a
    ];
  }

  // Gray/neutral tones - shift slightly green
  if (sat < 0.15 && lum > 0.25 && lum < 0.85) {
    return [
      Math.round(r * 0.7),
      Math.round(Math.min(255, g * 0.9)),
      Math.round(b * 0.65),
      a
    ];
  }

  // Default: slightly desaturate and green-shift
  return [
    Math.round(r * 0.7),
    Math.round(Math.min(255, g * 0.85)),
    Math.round(b * 0.6),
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

// Process all PNG files
const pngFiles = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.png'));
console.log(`Recoloring ${pngFiles.length} sprite sheets to zombie palette...`);
pngFiles.forEach(processImage);

// Copy and update JSON files
const jsonFiles = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.json'));
jsonFiles.forEach(filename => {
  const srcPath = path.join(SRC_DIR, filename);
  const destPath = path.join(DEST_DIR, filename);
  fs.copyFileSync(srcPath, destPath);
  console.log(`  ✓ ${filename} (copied)`);
});

console.log(`\nDone! Zombie sprites written to: ${DEST_DIR}`);
