/**
 * config.mjs — Shared paths and app metadata for the NW.js desktop build.
 *
 * Single place to edit window size, bundle identifiers, and the pinned NW.js version.
 * Everything here is scoped to the desktop wrapper; the Vite project is unaware of it.
 */
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/** packaging/desktop/ — this wrapper's own directory. */
export const DESKTOP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Project root — the Vite game. */
export const PROJECT_ROOT = join(DESKTOP_DIR, '..', '..');

/** Vite's build output, which is what NW.js packages. */
export const DIST_DIR = join(PROJECT_ROOT, 'dist');

/** Pinned so desktop builds are reproducible and match the installed `nw` dep. */
export const NW_VERSION = '0.114.0';

export const APP_VERSION = '0.1.0';

/** NW.js window config, written verbatim into dist/package.json. */
export const WINDOW = {
  title: 'Z-Day',
  width: 1280,
  height: 720,
  toolbar: false,
  frame: true,
  resizable: true,
  position: 'center',
  // No `icon` here on purpose: nw-builder treats manifest window.icon as the bundle
  // icon source and expects a .icns/.ico, so pointing it at a PNG breaks packaging.
  // Bundle icons are wired per-platform via TARGETS in build-desktop.mjs instead.
};

/** Bundle icons — platform-specific formats. */
export const ICNS = join(DESKTOP_DIR, 'build-assets', 'icon.icns');
export const ICO = join(DESKTOP_DIR, 'build-assets', 'icon.ico');

export const TARGETS = {
  mac: { platform: 'osx', arch: 'arm64', outDir: 'build/mac', icon: ICNS },
  'mac-intel': { platform: 'osx', arch: 'x64', outDir: 'build/mac-intel', icon: ICNS },
  win: { platform: 'win', arch: 'x64', outDir: 'build/win', icon: ICO },
};

/** Info.plist (macOS) and resource (Windows) metadata. */
export const APP_METADATA = {
  name: 'Z-Day',
  CFBundleName: 'Z-Day',
  CFBundleDisplayName: 'Z-Day',
  CFBundleIdentifier: 'com.zday.game',
  CFBundleVersion: APP_VERSION,
  CFBundleShortVersionString: APP_VERSION,
  CFBundleSpokenName: 'Z Day',
  LSApplicationCategoryType: 'public.app-category.games',
  NSHumanReadableCopyright: '',
  name_version: APP_VERSION,
  company: 'Z-Day',
  fileDescription: 'Z-Day — zombie survival RPG',
  productName: 'Z-Day',
  legalCopyright: '',
};
