/**
 * build-desktop.mjs — Packages the game's dist/ into a native desktop app.
 *
 * Usage: node scripts/build-desktop.mjs <mac|mac-intel|win>
 *
 * Driven by a script rather than nwbuild CLI flags because the macOS target requires
 * an `app` metadata object (Info.plist fields such as LSApplicationCategoryType) that
 * nw-builder validates as required and cannot be expressed as scalar CLI flags.
 *
 * Build output and the NW.js binary cache stay inside packaging/desktop/, so removing this folder
 * removes every desktop artifact.
 *
 * Expects `npm run prepare:dist` to have produced dist/ with its NW.js manifest.
 */
import nwbuild from 'nw-builder';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  DESKTOP_DIR,
  DIST_DIR,
  NW_VERSION,
  TARGETS,
  APP_METADATA,
} from './config.mjs';

const name = process.argv[2];
const target = TARGETS[name];
if (!target) {
  console.error(`Unknown target "${name}". Expected one of: ${Object.keys(TARGETS).join(', ')}`);
  process.exit(1);
}

if (!existsSync(join(DIST_DIR, 'package.json'))) {
  console.error('dist/ is not prepared. Run `npm run prepare:dist` first.');
  process.exit(1);
}

if (!existsSync(target.icon)) {
  console.error(`Bundle icon missing: ${target.icon}`);
  process.exit(1);
}

const outDir = join(DESKTOP_DIR, target.outDir);

await nwbuild({
  mode: 'build',
  srcDir: DIST_DIR,
  cacheDir: join(DESKTOP_DIR, 'cache'),
  outDir,
  version: NW_VERSION,
  flavor: 'normal',
  platform: target.platform,
  arch: target.arch,
  glob: false,
  logLevel: 'info',
  app: { ...APP_METADATA, icon: target.icon },
});

// nw-builder logs "Appliction is available" and resolves even when packaging threw
// partway through, so a successful await is not proof of a usable bundle. Assert the
// expected entry point exists before reporting success.
const artifact =
  target.platform === 'osx'
    ? join(outDir, 'Z-Day.app', 'Contents', 'Resources', 'app.nw', 'index.html')
    : join(outDir, 'Z-Day.exe');

if (!existsSync(artifact)) {
  console.error(`[build-desktop] build reported success but ${artifact} is missing.`);
  console.error('Scroll up for the underlying nw-builder error.');
  process.exit(1);
}

console.log(`[build-desktop] ${name} build complete → packaging/desktop/${target.outDir}/`);
