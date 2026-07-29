/**
 * process-loading-sprite.mjs
 * Removes green-screen background, crops tightly, and outputs a 1x3 spritesheet
 * with equal-height frames for the loading screen animation.
 *
 * Usage: node process-loading-sprite.mjs <input.png> [output.png]
 */

import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'fs';

const inputPath = process.argv[2] || '/Users/spenlep/Downloads/Gemini_Generated_Image_qxy8l9qxy8l9qxy8.png';
const outputPath = process.argv[3] || '/Users/spenlep/workplace/z-day/src/assets/sprites/ui/loading-chase.png';
const jsonPath = outputPath.replace('.png', '.json');

const GREEN_THRESHOLD = 80; // how much greener than red+blue to be considered "green screen"

async function removeGreenScreen(inputBuf) {
  const { data, info } = await sharp(inputBuf)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const buf = Buffer.from(data);

  for (let i = 0; i < buf.length; i += channels) {
    const r = buf[i];
    const g = buf[i + 1];
    const b = buf[i + 2];
    const greenExcess = g - Math.max(r, b);
    if (greenExcess > GREEN_THRESHOLD) {
      // Full green screen pixel
      buf[i + 3] = 0;
    } else if (greenExcess > 20) {
      // Edge pixel: spill suppression — reduce green to max(r,b) and fade alpha
      buf[i + 1] = Math.max(r, b); // clamp green
      buf[i + 3] = Math.round(buf[i + 3] * (1 - (greenExcess - 20) / (GREEN_THRESHOLD - 20)));
    }
  }

  return { data: buf, width, height };
}

function findContentBounds(data, width, height, channels = 4, padding = 2) {
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * channels + 3];
      if (alpha > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    left: Math.max(0, minX - padding),
    top: Math.max(0, minY - padding),
    right: Math.min(width - 1, maxX + padding),
    bottom: Math.min(height - 1, maxY + padding),
  };
}

// Find content bounds within a horizontal band (one frame row)
function findRowBounds(data, width, rowTop, rowBottom, channels = 4, padding = 2) {
  let minX = width, maxX = 0, minY = rowBottom, maxY = rowTop;
  for (let y = rowTop; y < rowBottom; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * channels + 3];
      if (alpha > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (minX > maxX || minY > maxY) return null;
  return {
    left: Math.max(0, minX - padding),
    top: Math.max(0, minY - padding),
    right: Math.min(width - 1, maxX + padding),
    bottom: Math.min(rowBottom - 1, maxY + padding),
  };
}

async function main() {
  console.log('Reading:', inputPath);
  const inputBuf = readFileSync(inputPath);

  // Step 1: remove green screen
  console.log('Removing green screen...');
  const { data, width, height } = await removeGreenScreen(inputBuf);

  // Step 2: find overall content bounds to know vertical extent
  const overall = findContentBounds(data, width, height);
  console.log('Overall content bounds:', overall);

  // Step 3: divide into 3 equal rows (the sheet is 1 col x 3 rows)
  const rowHeight = Math.floor(height / 3);
  const rows = [
    { top: 0,              bottom: rowHeight },
    { top: rowHeight,      bottom: rowHeight * 2 },
    { top: rowHeight * 2,  bottom: height },
  ];

  // Find tight bounds per row
  const rowBounds = rows.map((r, i) => {
    const b = findRowBounds(data, width, r.top, r.bottom);
    console.log(`Frame ${i} row bounds:`, b);
    return b;
  });

  // Overall content X: widest frame
  const contentLeft  = Math.min(...rowBounds.filter(Boolean).map(b => b.left));
  const contentRight = Math.max(...rowBounds.filter(Boolean).map(b => b.right));

  // Per-frame content height
  const frameHeights = rowBounds.map(b => b ? (b.bottom - b.top + 1) : 0);
  const frameHeight  = Math.max(...frameHeights);
  const frameWidth   = contentRight - contentLeft + 1;

  console.log(`Frame size: ${frameWidth} x ${frameHeight}`);

  // Step 4: build output spritesheet — 3 frames stacked vertically, all same size
  const sheetHeight = frameHeight * 3;
  const outBuf = Buffer.alloc(frameWidth * sheetHeight * 4, 0);

  for (let fi = 0; fi < 3; fi++) {
    const b = rowBounds[fi];
    if (!b) continue;
    const srcRow = rows[fi];
    // Center vertically within the frame slot if shorter
    const yOffset = Math.floor((frameHeight - (b.bottom - b.top + 1)) / 2);

    for (let y = b.top; y <= b.bottom; y++) {
      for (let x = b.left; x <= b.right; x++) {
        const si = (y * width + x) * 4;
        const dx = x - contentLeft;
        const dy = (y - b.top) + yOffset;
        const di = ((fi * frameHeight + dy) * frameWidth + dx) * 4;
        outBuf[di]     = data[si];
        outBuf[di + 1] = data[si + 1];
        outBuf[di + 2] = data[si + 2];
        outBuf[di + 3] = data[si + 3];
      }
    }
  }

  // Write PNG
  const outPng = await sharp(outBuf, { raw: { width: frameWidth, height: sheetHeight, channels: 4 } })
    .png()
    .toBuffer();

  writeFileSync(outputPath, outPng);
  console.log('Written:', outputPath);

  // Write JSON
  const json = {
    image: '/sprites/ui/loading-chase.png',
    size: { w: frameWidth, h: frameHeight },
    frames: {
      'loading-chase-0': { x: 0, y: 0,              w: frameWidth, h: frameHeight },
      'loading-chase-1': { x: 0, y: frameHeight,     w: frameWidth, h: frameHeight },
      'loading-chase-2': { x: 0, y: frameHeight * 2, w: frameWidth, h: frameHeight },
    },
  };
  writeFileSync(jsonPath, JSON.stringify(json, null, 2));
  console.log('Written:', jsonPath);
  console.log('Frame dimensions:', frameWidth, 'x', frameHeight);
}

main().catch(console.error);
