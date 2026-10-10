/**
 * gemini-image.mjs — Generate one image via Gemini using your real Chrome profile.
 *
 * Prerequisites:
 *   Close Chrome completely before running (Chrome locks the profile directory).
 *
 * Usage:
 *   node gemini-image.mjs "<prompt>" [output-name] [--headed] [--keep-bg]
 *
 *   Runs headless by default. Use --headed for first-time Google sign-in.
 *   If a debug-port Chrome is already running, it is reused as-is.
 *   Use --keep-bg to skip neon green removal and cropping (for full scenes).
 *
 * Examples:
 *   node gemini-image.mjs "16x16 pixel art wire cutters on a neon green background"
 *   node gemini-image.mjs "16x16 pixel art wire cutters on a neon green background" wire-cutters
 *
 * The script:
 *   1. Launches Chrome using a dedicated puppet profile (picks up Google login)
 *   2. Opens https://gemini.google.com/app
 *   3. Pastes the prompt
 *   4. Clicks send
 *   5. Waits for the image to generate
 *   6. Downloads it
 *   7. Strips the neon green background, crops to the subject with 20px
 *      transparent padding, and saves it to output/<name>.png
 */

import puppeteer from 'puppeteer';
import sharp from 'sharp';
import { mkdirSync, readdirSync, renameSync, unlinkSync } from 'fs';
import { join, resolve } from 'path';
import { setTimeout as sleep } from 'timers/promises';
import { spawn, execSync } from 'child_process';

const TOOL_DIR = resolve(import.meta.dirname);
const OUTPUT_DIR = join(TOOL_DIR, 'output');
const DOWNLOADS_DIR = join(process.env.HOME, 'Downloads');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PUPPET_PROFILE = join(process.env.HOME, '.chrome-puppeteer-profile');

const CROP_PADDING = 20;

const HEADED = process.argv.includes('--headed');
const KEEP_BG = process.argv.includes('--keep-bg');
const positionalArgs = process.argv.slice(2).filter(a => a !== '--headed' && a !== '--keep-bg');

const promptArg = positionalArgs[0];
if (!promptArg?.trim()) {
  console.error('Usage: node gemini-image.mjs "<prompt>" [output-name] [--headed] [--keep-bg]');
  process.exit(1);
}

const prompt = promptArg.trim().replace(/\n+/g, ' ');
const outputName = positionalArgs[1] || 'output';
mkdirSync(OUTPUT_DIR, { recursive: true });

console.log(`Output name: ${outputName}.png`);
console.log(`Prompt (first 80 chars): ${prompt.slice(0, 80)}...`);
console.log('');

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

function getExistingImages() {
  return new Set(
    readdirSync(DOWNLOADS_DIR).filter(f => IMAGE_EXTS.some(ext => f.endsWith(ext)))
  );
}

async function waitForNewImage(beforeSet, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const current = readdirSync(DOWNLOADS_DIR).filter(f => IMAGE_EXTS.some(ext => f.endsWith(ext)));
    const newFiles = current.filter(f => !beforeSet.has(f));
    if (newFiles.length > 0) {
      // Wait a bit for file to finish writing
      await sleep(1000);
      return join(DOWNLOADS_DIR, newFiles[0]);
    }
    await sleep(500);
  }
  return null;
}

async function waitForDebugEndpoint(port, timeoutMs = 60000) {
  const { get } = await import('http');
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const data = await new Promise((resolve, reject) => {
        get(`http://127.0.0.1:${port}/json/version`, res => {
          let body = '';
          res.on('data', c => body += c);
          res.on('end', () => resolve(JSON.parse(body)));
        }).on('error', reject);
      });
      return data.webSocketDebuggerUrl;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error(`Chrome debug endpoint not available after ${timeoutMs}ms`);
}

// Neon green background removal.
// Targets pure #00FF00-style neon green: high G, low R, low B.
// Tolerance handles minor AI compression artifacts without touching dark military greens.
async function removeNeonGreen(inputPath, outputPath) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info; // channels === 4 (RGBA)
  const pixels = new Uint8Array(data);

  // Two-pass removal:
  // 1. Pure background: G very high, B very low (catches the solid neon green fill)
  // 2. Anti-aliased fringe: G dominates both R and B by a large margin
  //    (blended edge pixels between neon green and the dark sprite outline)
  // Military olive greens have G only slightly above R, so they survive pass 2.
  for (let i = 0; i < pixels.length; i += channels) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const isBackground = r < 200 && g > 180 && b < 80 && (g - r) > 40 && (g - b) > 40;
    const isFringe = g > 120 && (g - r) > 30 && (g - b) > 30;
    if (isBackground || isFringe) {
      pixels[i + 3] = 0;
    }
  }

  // Crop to the opaque content bounds, then re-add transparent padding.
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * channels + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let image = sharp(Buffer.from(pixels), { raw: { width, height, channels } });
  if (maxX >= 0) {
    image = image
      .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
      .extend({
        top: CROP_PADDING,
        bottom: CROP_PADDING,
        left: CROP_PADDING,
        right: CROP_PADDING,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
  }
  await image.png().toFile(outputPath);
}

async function main() {
  const DEBUG_PORT = 9222;

  // Kill whatever is listening on the debug port so every run starts fresh
  try {
    const pids = execSync(`lsof -ti tcp:${DEBUG_PORT}`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    for (const pid of pids) {
      try { process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
    if (pids.length) {
      console.log(`Killed existing process(es) on port ${DEBUG_PORT}: ${pids.join(', ')}`);
      await sleep(1500);
    }
  } catch {
    // lsof exits non-zero when nothing is listening
  }

  {
    // Remove stale locks from puppet profile
    for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
      try { unlinkSync(join(PUPPET_PROFILE, f)); } catch {}
    }

    console.log('Launching Chrome with puppet profile...');
    const chromeProc = spawn(CHROME_PATH, [
      `--remote-debugging-port=${DEBUG_PORT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
      `--user-data-dir=${PUPPET_PROFILE}`,
      ...(HEADED ? [] : ['--headless=new']),
    ], {
      detached: true,
      stdio: 'ignore',
    });
    chromeProc.unref();
  }

  // Wait for the debug endpoint to become available
  console.log('Waiting for Chrome to be ready...');
  const wsUrl = await waitForDebugEndpoint(DEBUG_PORT);
  console.log('Connected!\n');

  const browser = await puppeteer.connect({
    browserWSEndpoint: wsUrl,
    defaultViewport: null,
  });

  console.log('Connected. Opening Gemini...');
  const page = await browser.newPage();
  await page.goto('https://gemini.google.com/app', { waitUntil: 'networkidle2', timeout: 30000 });

  // Check if we need to sign in
  const url = page.url();
  if (url.includes('accounts.google.com') || url.includes('/signin')) {
    if (!HEADED) {
      console.error('Not signed in. Close the headless Chrome and re-run with --headed to sign in once.');
      await page.close();
      browser.disconnect();
      process.exit(1);
    }
    console.log('\n========================================');
    console.log('  NOT SIGNED IN — one-time setup needed');
    console.log('  Sign in to Google in the browser window.');
    console.log('  The script will continue automatically');
    console.log('  once you reach the Gemini chat page.');
    console.log('========================================\n');

    // Wait up to 5 minutes for user to sign in and reach Gemini
    await page.waitForFunction(
      () => window.location.href.includes('gemini.google.com/app'),
      { timeout: 300000 }
    );
    console.log('Sign-in complete! Continuing...');
    await sleep(2000);
  }

  console.log('Page loaded. Waiting for input area...');

  // Wait for the contenteditable rich textarea
  await page.waitForSelector('.ql-editor[contenteditable="true"]', { timeout: 15000 });
  await sleep(1000);

  // Click on the editor to focus it
  const editor = await page.$('.ql-editor[contenteditable="true"]');
  await editor.click();
  await sleep(500);

  // Paste the prompt directly into the editor (avoids slow character-by-character typing)
  console.log('Pasting prompt...');
  await page.evaluate((text) => {
    const editor = document.querySelector('.ql-editor[contenteditable="true"]');
    editor.focus();
    document.execCommand('insertText', false, text);
  }, prompt);
  await sleep(500);

  // Click send button
  console.log('Clicking send...');
  const sendButton = await page.$('[data-test-id="send-button-container"] button');
  if (!sendButton) {
    console.error('Could not find send button');
    await page.close();
    browser.disconnect();
    process.exit(1);
  }
  await sendButton.click();

  // Wait for image generation
  console.log('Waiting for image to generate (up to 60s)...');
  await sleep(5000);

  // Wait for the more-menu button to appear (indicates image is ready)
  try {
    await page.waitForSelector('[data-test-id="more-menu-button"] button', { timeout: 60000 });
  } catch {
    console.error('Timed out waiting for image generation. The image may not have been generated.');
    console.log('Taking a screenshot for debugging...');
    await page.screenshot({ path: join(OUTPUT_DIR, 'gemini-debug.png') });
    await page.close();
    browser.disconnect();
    process.exit(1);
  }

  console.log('Image generated! Downloading via more menu...');
  await sleep(1000);

  // Snapshot current images before download
  const beforePngs = getExistingImages();

  // Click the "more options" menu button on the image
  const moreBtn = await page.$('[data-test-id="more-menu-button"] button');
  if (!moreBtn) {
    console.error('Could not find more-menu button');
    await page.close();
    browser.disconnect();
    process.exit(1);
  }
  await moreBtn.click();
  await sleep(1000);

  // Click "Download image" from the dropdown menu
  const menuItems = await page.$$('span');
  let downloadClicked = false;
  for (const item of menuItems) {
    const text = await page.evaluate(el => el.textContent.trim(), item);
    if (text === 'Download image') {
      await item.click();
      downloadClicked = true;
      break;
    }
  }
  if (!downloadClicked) {
    console.error('Could not find "Download image" menu item');
    await page.close();
    browser.disconnect();
    process.exit(1);
  }

  // Wait for the new PNG to appear in Downloads
  console.log('Waiting for download...');
  const newFile = await waitForNewImage(beforePngs, 15000);

  if (!newFile) {
    console.error('Download did not complete within timeout.');
    await page.close();
    browser.disconnect();
    process.exit(1);
  }

  // Move to output folder, then strip neon green background
  const tmpPath = join(OUTPUT_DIR, `${outputName}.tmp.png`);
  renameSync(newFile, tmpPath);

  if (KEEP_BG) {
    await sharp(tmpPath).png().toFile(join(OUTPUT_DIR, `${outputName}.png`));
  } else {
    console.log('Removing neon green background...');
    await removeNeonGreen(tmpPath, join(OUTPUT_DIR, `${outputName}.png`));
  }
  unlinkSync(tmpPath);

  const destPath = join(OUTPUT_DIR, `${outputName}.png`);
  console.log(`\nDone! Image saved to: ${destPath}`);

  await page.close();
  browser.disconnect();
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
