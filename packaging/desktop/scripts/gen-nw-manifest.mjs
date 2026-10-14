/**
 * gen-nw-manifest.mjs — Writes the NW.js application manifest into the game's dist/.
 *
 * NW.js requires a package.json sitting next to the entry HTML in the directory it
 * packages. Neither existing manifest can serve that role: the project root one
 * declares the Vite/TypeScript dependency tree, and packaging/desktop/package.json describes the
 * build tooling. This emits a minimal third manifest describing only the desktop
 * window, so dist/ stays self-contained and safe to hand to nw-builder.
 *
 * Writes to <root>/dist/package.json — a Vite build artifact, already git-ignored.
 */
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { WINDOW, APP_VERSION, DIST_DIR } from './config.mjs';

if (!existsSync(DIST_DIR)) {
  console.error(`[gen-nw-manifest] dist/ not found at ${DIST_DIR}`);
  console.error('Run `npm run build:game` (or `npm run prepare:dist`) first.');
  process.exit(1);
}

const manifest = {
  name: 'z-day',
  version: APP_VERSION,
  main: 'index.html',
  window: WINDOW,
};

const out = join(DIST_DIR, 'package.json');
writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`[gen-nw-manifest] wrote ${out}`);
