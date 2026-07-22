import puppeteer from 'puppeteer';
import { writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const URL = process.argv[2] || 'http://localhost:5173';
const WAIT_MS = parseInt(process.argv[3] || '3000', 10);

async function run() {
  const browser = await puppeteer.launch({ headless: false });
  const page = await browser.newPage();

  const consoleLogs = [];
  const errors = [];

  page.on('console', (msg) => {
    const text = `[${msg.type().toUpperCase()}] ${msg.text()}`;
    consoleLogs.push(text);
  });

  page.on('pageerror', (err) => {
    errors.push(`[PAGE_ERROR] ${err.message}`);
  });

  console.log(`Navigating to ${URL}...`);
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 10000 });

  await new Promise((r) => setTimeout(r, WAIT_MS));

  const screenshotPath = join(__dirname, 'test-screenshot.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(`Screenshot saved: ${screenshotPath}`);

  const logPath = join(__dirname, 'test-console.log');
  const logOutput = [...consoleLogs, ...errors].join('\n');
  writeFileSync(logPath, logOutput);
  console.log(`\n--- Console Output (${consoleLogs.length} messages) ---`);
  console.log(logOutput || '(no console output captured)');

  if (errors.length) {
    console.log(`\n--- Errors (${errors.length}) ---`);
    errors.forEach((e) => console.log(e));
  }

  console.log('\nBrowser open for 20s — play-test the game...');
  await new Promise((r) => setTimeout(r, 20000));

  await browser.close();
}

run().catch((err) => {
  console.error('Test failed:', err.message);
  process.exit(1);
});
