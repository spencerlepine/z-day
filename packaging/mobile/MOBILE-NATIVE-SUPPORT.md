# Mobile Native Support (iOS + Android)

Plan for shipping Z-Day as native iOS and Android apps with **Capacitor**, plus the
touch notes the game code needs and a reminder to finish PWA offline support.

This document is standalone. An agent picking it up should not need any other context.

---

## Context (read first)

**The game**

- 2D top-down survival RPG with 16×16 pixel art.
- TypeScript + **PixiJS 8**, built with **Vite 6**.
- Other runtime libraries:
  - Howler (audio)
  - zustand (state)
  - idb-keyval (IndexedDB saves)

**Build output**

- `npm run build` (repo root) runs `tsc`, then vitest, then `vite build`, and writes `dist/`.
- `vite.config.ts` sets `base: './'` and `publicDir: 'src/assets'`.
- Every file in `src/assets/` is copied into `dist/` unchanged. That is about **232 MB across ~2,264 files**:
  - sprites: 169 MB
  - sfx: 39 MB
  - maps-v2: 15 MB
  - maps: 7.5 MB

**Asset loading**

- Runtime asset paths are root-relative (`/sprites/...`, `/sfx/...`).
- They are rebased in one place: `resolveAssetPath()` in `src/utils/assetPath.ts`, applied at the fetch, `Assets.load` and `new Howl` choke points.
- That is why the same `dist/` already runs under `file://` in NW.js. It should run unchanged in a Capacitor WebView too.

**Saves**

- Saves live in IndexedDB through `src/state/indexedDBStorage.ts` (idb-keyval) and are slot-partitioned by `src/state/saveSlotStorage.ts`.
- `src/state/playerId.ts` also uses idb-keyval.
- `src/ui/overlays/BootOverlay.ts` caches a byte total in `localStorage`. It's a non-critical hint.
- `src/index.ts` already calls `navigator.storage.persist()` (`requestPersistentStorage`).

**Input**

- `src/components/Input.ts` is controller-style. Every loop consumes one `ControllerFrame` (`src/contract/ControllerFrame.ts`).
- Keyboard (`KeyboardFrameSource`), gamepad (`src/components/GamepadInput.ts`) and the AI bridge are all just *frame producers*.
- No touch input exists on `main` yet.

**Existing wrappers (the pattern to copy)**

- `packaging/desktop/` is a **self-contained** desktop wrapper. It has its own `package.json` and its own `node_modules`, and keeps all output inside `packaging/desktop/`.
- It builds the game with `npm --prefix .. run build`, then packages `<root>/dist`.
- The root project has no NW.js dependencies. Deleting the folder removes desktop support.
- `packaging/web/` deploys `dist/` to S3 + CloudFront. `BucketDeployment` invalidates `/*` on each deploy.

**Scope of this doc**

- In scope: initial Capacitor setup and build steps.
- Out of scope:
  - store publishing, signing for release, licensing
  - UI responsiveness (already solved)
  - performance (handled separately)
- Assume `dist/` is buildable and the touch code exists.

---

## Touch Support Notes

High level only. Draft code exists, and the owner knows the details.

**Input model**

- Touch should be **another `ControllerFrame` producer**, not a new input path.
  - A `TouchFrameSource` turns the on-screen stick and buttons into d-pad and `Button` state.
  - It is merged with the keyboard and gamepad frames before `Input.setFrame()`.
  - `justPressed` edge detection then works for free, and systems keep asking for `Action`s.
  - Raw key codes stay confined to `Input.ts`, as its header comment requires.
- Map the full controller layout: A, B, X, Y, L, R, ZL (hold), PLUS (pause), MINUS (map), and the d-pad.
- ZL is *hold to lock facing*, so the touch button needs press-and-hold semantics, not tap.
- Use **Pointer Events** with `setPointerCapture`. Track multiple simultaneous pointers by `pointerId` (stick + button at once).

**Showing and hiding the overlay**

- Show touch controls on the first `pointerdown` with `pointerType === 'touch'`.
- Hide them again when keyboard or gamepad input arrives. This matters for iPads with keyboards and phones with controllers.
- `matchMedia('(pointer: coarse)')` works as an initial hint only.

**Stopping browser gestures**

Browser gestures must not steal input. Apply these to `#game-container`, `#game-canvas` and the touch overlay:

- `touch-action: none`
- `-webkit-touch-callout: none`
- `overscroll-behavior: none`
- prevent `contextmenu`

`user-select: none` is already set in `src/style.css`. Note that iOS ignores `user-scalable=no` for double-tap zoom, so `touch-action` is what actually prevents it.

**Safe areas**

- Add `viewport-fit=cover` to the viewport meta in `index.html`.
- Pad the touch overlay with `env(safe-area-inset-*)` so controls clear the notch, Dynamic Island and gesture bar.

**Key-hint UI**

- `gameKeyHint` and the menu hints show keyboard keys.
- When touch is the active source they should show touch glyphs, or hide.

**Audio unlock**

- `src/index.ts` already unlocks audio on `pointerdown`, which covers touch.
- Verify on a real iPhone that Howler's Web Audio plays with the ringer switch both on and off.

**Lifecycle (important on mobile)**

- Phones suspend backgrounded apps and kill them without warning.
- On `visibilitychange` → hidden (web) or Capacitor's `App` `pause` event (native):
  - pause the game
  - suspend audio
  - **flush the current save to IndexedDB**
- `src/index.ts` has no `visibilitychange`, `pagehide` or `beforeunload` handling today.

**Android back button**

- With no listener, Capacitor's default goes back in WebView history, and on a single-page app that **exits the app**.
- Register an `App.addListener('backButton', …)` that acts as controller **B** (back / close menu / open pause).
  - Registering it disables the default behavior.
  - Only call `App.exitApp()` from an explicit Quit.
- See "Native bridge in game code" below for where this code lives.

**Orientation**

- Landscape-only. Lock it natively (see setup step 6). On the web, show a "rotate your device" prompt in portrait.

**Debug and testing**

- The `?mode=llm` agent API and `tools/browser-play-tester` drive the game via frames.
- Touch can be smoke-tested there by emulating a touch device in headless Chromium.
- Final sign-off must happen on physical devices.

---

## Capacitor Project Setup

### Target layout (mirrors `packaging/desktop/`)

```
capacitor/
├── README.md               # commands + troubleshooting, same style as packaging/desktop/README.md
├── package.json            # own deps; root package.json is untouched (except the bridge exception below)
├── capacitor.config.ts     # appId, appName, webDir: '../dist'
├── assets/                 # source art for icon/splash generation (@capacitor/assets)
│   ├── icon-only.png       # ≥1024×1024
│   ├── icon-foreground.png # ≥1024×1024 (Android adaptive)
│   ├── icon-background.png # ≥1024×1024 (Android adaptive)
│   ├── splash.png          # ≥2732×2732
│   └── splash-dark.png     # ≥2732×2732
├── scripts/
│   └── check-dist.mjs      # fails fast if ../dist/index.html is missing (like gen-nw-manifest.mjs does)
├── ios/                    # generated by `npx cap add ios`. COMMIT IT (native settings live here)
└── android/                # generated by `npx cap add android`. COMMIT IT
```

**Rules for this folder**

- Like `packaging/desktop/`, all Capacitor tooling and native projects live inside `capacitor/`. Deleting the folder drops mobile support.
- **Commit `ios/` and `android/`.** Capacitor treats them as source: Info.plist, AndroidManifest, orientation and so on are edited there. They are not regenerated build output.
- **Do not commit the copied web bundle.** `cap sync` copies all of `dist/` (~232 MB) into:
  - `ios/App/App/public/`
  - `android/app/src/main/assets/public/`

  Capacitor's generated `.gitignore` files should already exclude both. **Verify this after `cap add`.**

**Add to the root `.gitignore`, alongside the NW.js block:**

```
# Capacitor mobile wrapper: dependencies, copied web bundle and native build output (see capacitor/)
capacitor/node_modules/
capacitor/ios/App/App/public/
capacitor/android/app/src/main/assets/public/
capacitor/android/app/build/
capacitor/android/.gradle/
capacitor/ios/App/build/
capacitor/ios/DerivedData/
```

### Requirements (Capacitor 8, current stable)

- **Node 22+**. Capacitor 8's requirement, newer than what Vite needs.
- **iOS**:
  - macOS with **Xcode 26+** and the command line tools (`xcode-select --install`)
  - Swift Package Manager is the default in Capacitor 8, so CocoaPods is not needed
- **Android**:
  - **Android Studio 2025.2.1+**, which bundles the JDK
  - Android SDK Platform API 24+ installed; API 36 is the current latest
- Physical devices are strongly recommended. Simulators and emulators don't represent real GPU or WebView behavior.

### Step-by-step setup

**1. Create the wrapper package**

```bash
mkdir capacitor && cd capacitor
npm init -y            # then set "private": true, "type": "module", name "z-day-mobile"
npm i @capacitor/core @capacitor/ios @capacitor/android \
      @capacitor/app @capacitor/status-bar @capacitor/splash-screen @capacitor/screen-orientation
npm i -D @capacitor/cli @capacitor/assets
```

**2. Write `capacitor/capacitor.config.ts`**

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	appId: 'com.zday.game',        // matches CFBundleIdentifier in packaging/desktop/scripts/config.mjs. NEVER change after release
	appName: 'Z-Day',
	webDir: '../dist',             // the root Vite build. Resolved relative to this file
	backgroundColor: '#1a1a1a',    // matches manifest.json background_color; avoids a white flash
	server: {
		// Leave hostname/iosScheme/androidScheme at their defaults (see "Save data" below).
		// Live reload only: CAP_SERVER_URL=http://<lan-ip>:5173 npx cap run android
		...(process.env.CAP_SERVER_URL
			? { url: process.env.CAP_SERVER_URL, cleartext: true }
			: {}),
	},
	ios: { contentInset: 'never' },
	plugins: {
		SplashScreen: { launchAutoHide: false }, // hide from game code once BootOverlay is visible
	},
};

export default config;
```

If the CLI rejects `webDir: '../dist'` on first sync, replace it with a `scripts/copy-dist.mjs` that copies `../dist` to `./www` and set `webDir: 'www'`. Add `capacitor/www/` to `.gitignore` in that case.

**3. Add platforms (once)**

```bash
npm run build:game          # needs dist/ to exist before `cap add`
npx cap add ios
npx cap add android
```

**4. Generate icons and splash**

Put the source PNGs in `capacitor/assets/`. Reuse the existing branding from `src/assets/sprites/branding/` and upscale it with nearest-neighbor to keep the pixel art crisp. Then run:

```bash
npx capacitor-assets generate --ios --android
```

**5. Add `package.json` scripts, mirroring `packaging/desktop/package.json`**

```json
"scripts": {
  "build:game": "npm --prefix .. run build",
  "check:dist": "node scripts/check-dist.mjs",
  "prepare:dist": "npm run build:game && npm run check:dist",
  "sync": "npm run prepare:dist && npx cap sync",
  "open:ios": "npx cap open ios",
  "open:android": "npx cap open android",
  "run:ios": "npm run sync && npx cap run ios",
  "run:android": "npm run sync && npx cap run android",
  "build:android:debug": "npm run sync && cd android && ./gradlew assembleDebug",
  "build:android:release": "npm run sync && cd android && ./gradlew bundleRelease",
  "assets": "npx capacitor-assets generate --ios --android"
}
```

- `cap sync` copies `dist/` into both native projects and updates native plugin dependencies.
- Run it after **every** game build. A stale copy is the most common "my change isn't showing up" cause.
- `cap copy` is the faster web-only variant when no plugins changed.
- `dist/package.json` (written by the NW.js manifest step) is harmless here. Still, always rebuild `dist/` fresh through `prepare:dist`.

**6. One-time native settings, edited in the committed native projects**

- **Landscape lock**
  - iOS: in Xcode → App target → General → Deployment Info, tick only Landscape Left and Right.
  - Android: add `android:screenOrientation="sensorLandscape"` on the main `<activity>` in `android/app/src/main/AndroidManifest.xml`.
  - Alternatively, lock at runtime with `@capacitor/screen-orientation`.
- **Fullscreen / status bar**
  - Hide the status bar via `@capacitor/status-bar` (`StatusBar.hide()`) at boot.
  - iOS: also set `UIStatusBarHidden` = YES and `UIViewControllerBasedStatusBarAppearance` = NO in `Info.plist`.
  - Android: use an immersive / fullscreen activity theme so the system bars don't overlap the canvas.
- **Keep screen awake** during play. This needs a community plugin (e.g. `@capacitor-community/keep-awake`). Optional.
- **Version numbers**
  - iOS: `CFBundleShortVersionString` / `CFBundleVersion`.
  - Android: `versionName` / `versionCode` in `android/app/build.gradle`.
  - Keep them in step with `APP_VERSION` (currently `0.1.0` in `packaging/desktop/scripts/config.mjs`). Consider one shared version source later.

**7. Native bridge in game code (the one deliberate coupling)**

The Android back button, `pause`/`resume` save flushing, the status bar and the splash hide all need Capacitor plugin calls from game code.

- Keep them in **one** module, e.g. `src/platform/nativeBridge.ts`, that no-ops unless `Capacitor.isNativePlatform()` is true.
- That keeps the web and NW.js builds unaffected.
- It requires adding `@capacitor/core` and `@capacitor/app` (plus `status-bar` / `splash-screen` if used from game code) to the **root** `package.json` as runtime dependencies. They are small and inert on the web.
- Document this exception in `capacitor/README.md`, the same way `packaging/desktop/README.md` documents its one caveat.
- Plugin versions in root and in `capacitor/` **must match**. Pin both to the same Capacitor major.

### Daily build and run loop

```bash
cd capacitor
npm run run:android       # build game → sync → install on a connected device/emulator
npm run run:ios           # same for iOS (macOS only); pick the device when prompted
npm run open:ios          # or open Xcode / Android Studio to run, debug and archive from the IDE
```

**Debugging the WebView**

- Android: `chrome://inspect` in desktop Chrome.
- iOS: Safari → Develop menu → device.
- Both are enabled automatically for debug builds.

**Live reload (optional)**

1. Run `npm run dev -- --host` at the repo root.
2. Run `CAP_SERVER_URL=http://<your-lan-ip>:5173 npx cap run android` (or `ios`).

Never ship a build with `server.url` set.

### Save data inside Capacitor (how IndexedDB behaves)

- The existing idb-keyval / zustand persistence works unchanged. Both WebViews (WKWebView on iOS, Chromium WebView on Android) support IndexedDB.
- **Origin is fixed:**
  - iOS: `capacitor://localhost`
  - Android: `https://localhost`
- IndexedDB is per-origin, so:
  - **Never change `appId`, `server.hostname`, `server.iosScheme` or `server.androidScheme` after release.** Doing so orphans every player's save.
  - Saves are separate from the website and from NW.js. There is no cross-platform save sync.
- Saves survive app updates. They are deleted on uninstall.
- **iOS may reclaim WebView storage (IndexedDB, localStorage) when the device is low on space.** Capacitor's own storage guide warns about this. On Android, `navigator.storage.persist()` (already called in `src/index.ts`) marks storage persistent.
- Optional hardening, recommended before release: on each save, and on `pause`, also write the save JSON to a file with `@capacitor/filesystem` (`Directory.Data`). On boot, if IndexedDB is empty and the backup file exists, restore from it.
  - Don't use `@capacitor/preferences` for this. It is meant for small values, and saves can exceed 5 MB.

### Size note for later (not blocking setup)

- The web bundle is ~232 MB. That's fine for local debug builds and sideloaded APKs.
- New Google Play apps over ~200 MB need **Play Asset Delivery** (move most of `public/` into an install-time asset pack) or a smaller bundle. Decide this before the first Play upload.
- Easy wins to check first:
  - Whether both `src/assets/maps/` and `src/assets/maps-v2/` are still needed at runtime.
  - Whether `sprites/tiles/objects/static/ledges.keys.json` (16.5 MB) has to ship raw.

---

## PWA Changes

> **TODO, so it isn't forgotten: enable offline mode for the web build.**
> `index.html` links `./manifest.json` (served from `src/assets/manifest.json`, `"display": "fullscreen"`), but **no service worker exists**, so the website has no offline support.

**How to add it**

- Add `vite-plugin-pwa` as a dev dependency at the root, and register `VitePWA(...)` in `vite.config.ts`.
- `manifest: false`: keep the existing hand-written `src/assets/manifest.json` and its `<link>`.
  - Add 192×192 and 512×512 icons to it, which Android needs to treat the site as installable.
  - Its `start_url` and icon `src` are root-absolute (`/`). That's correct for the CloudFront site.
- `registerType: 'autoUpdate'`.
- `workbox.globPatterns: ['**/*.{js,css,html,json,png,jpeg,gif,ogg,ttf,txt}']`. Custom patterns *replace* the default, so keep js/css/html in the list.
- `workbox.maximumFileSizeToCacheInBytes: 20 * 1024 * 1024`. Workbox's 2 MB default **silently skips** 10 current files, including `ledges.keys.json` (16.5 MB), `maps-v2/world-minimap.json` (6.9 MB) and several building sheets.

**What precaching does**

- After the first visit, the service worker downloads **every** precached file (~232 MB) in the background, not just what the player loaded.
- Later visits work fully offline.
- Updates only re-download files whose content hash changed.
- If the tab is closed mid-download, install retries on the next visit.
- Show a small "downloading for offline play" indicator if this matters.

**Register the service worker only on the real website**

- Guard with `location.protocol === 'https:' && location.hostname !== 'localhost'`.
- NW.js loads over `file://`, where service workers don't run anyway.
- Capacitor Android serves `https://localhost`, where a service worker *would* register and pointlessly duplicate 232 MB inside the app.
- Use `injectRegister: false` and call `registerSW()` from `virtual:pwa-register` behind that guard.

**Storage durability**

- The existing `navigator.storage.persist()` call helps keep both the save and the cache from eviction.
- Since iOS/Safari 17, WebKit allows an origin up to ~60% of disk. Eviction is LRU and heuristic, and home-screen use counts in the site's favor.

**CloudFront (`packaging/web/`)**

- Deploys already invalidate `/*`, so a new `sw.js` reaches users after each release.
- Optionally serve `sw.js` with `Cache-Control: no-cache`.
