/**
 * build-mobile.mjs — Packages the game's dist/ into a native mobile build.
 *
 * Usage: node scripts/build-mobile.mjs <android|ios>
 *
 *   android → build/android/Z-Day-debug.apk   (installable on any device via sideload / adb)
 *   ios     → build/ios/Z-Day.app             (iOS Simulator build; devices need signing in Xcode)
 *
 * Steps: check dist/ → `cap sync` (copies dist/ into the native project) → native build →
 * copy the artifact into build/. All output stays inside packaging/mobile/.
 *
 * Expects `npm run build:game` to have built <root>/dist first.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MOBILE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = join(MOBILE_DIR, '..', '..', 'dist');
const BUILD_DIR = join(MOBILE_DIR, 'build');

function fail(message) {
  console.error(`[build-mobile] ${message}`);
  process.exit(1);
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: MOBILE_DIR, ...options });
  if (result.status !== 0) fail(`\`${cmd} ${args.join(' ')}\` failed (exit ${result.status ?? result.signal}).`);
}

function buildAndroid() {
  // Gradle needs an Android SDK and a JDK. Fall back to Android Studio's default
  // install locations so a stock Android Studio setup works with no env vars.
  const env = { ...process.env };
  const sdk = join(homedir(), 'Library', 'Android', 'sdk');
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && existsSync(sdk)) env.ANDROID_HOME = sdk;
  const jbr = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
  if (!env.JAVA_HOME && existsSync(jbr)) env.JAVA_HOME = jbr;

  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && !existsSync(join(MOBILE_DIR, 'android', 'local.properties'))) {
    fail('Android SDK not found. Install Android Studio and open it once (it installs the SDK), or set ANDROID_HOME.');
  }

  run('npx', ['cap', 'sync', 'android']);
  run('./gradlew', ['assembleDebug'], { cwd: join(MOBILE_DIR, 'android'), env });

  const apk = join(MOBILE_DIR, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (!existsSync(apk)) fail(`Gradle reported success but ${apk} is missing.`);
  const out = join(BUILD_DIR, 'android');
  mkdirSync(out, { recursive: true });
  cpSync(apk, join(out, 'Z-Day-debug.apk'));
  return 'build/android/Z-Day-debug.apk';
}

function buildIos() {
  // With only the Command Line Tools installed, `xcodebuild` exists but cannot build.
  if (spawnSync('xcodebuild', ['-version'], { stdio: 'ignore' }).status !== 0) {
    fail('Xcode not found. Install Xcode from the App Store, then run `sudo xcode-select -s /Applications/Xcode.app`.');
  }

  run('npx', ['cap', 'sync', 'ios']);
  const derived = join(BUILD_DIR, 'ios-derived');
  run('xcodebuild', [
    '-project', 'ios/App/App.xcodeproj',
    '-scheme', 'App',
    '-configuration', 'Debug',
    '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', derived,
    'CODE_SIGNING_ALLOWED=NO',
    'build',
  ]);

  const app = join(derived, 'Build', 'Products', 'Debug-iphonesimulator', 'App.app');
  if (!existsSync(app)) fail(`xcodebuild reported success but ${app} is missing.`);
  const out = join(BUILD_DIR, 'ios', 'Z-Day.app');
  rmSync(out, { recursive: true, force: true });
  cpSync(app, out, { recursive: true });
  return 'build/ios/Z-Day.app';
}

const TARGETS = { android: buildAndroid, ios: buildIos };
const name = process.argv[2];
if (!TARGETS[name]) fail(`Unknown target "${name}". Expected one of: ${Object.keys(TARGETS).join(', ')}`);

if (!existsSync(join(DIST_DIR, 'index.html'))) {
  fail('dist/ is not built. Run `npm run build:game` first.');
}

const artifact = TARGETS[name]();
console.log(`[build-mobile] ${name} build complete → packaging/mobile/${artifact}`);
