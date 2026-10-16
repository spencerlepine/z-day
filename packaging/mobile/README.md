# Z-Day — Capacitor Mobile Wrapper

Packages the built game as native iOS and Android apps with [Capacitor](https://capacitorjs.com) 8.

This folder is **self-contained**: it has its own `package.json`, its own
`node_modules`, and writes all output inside `packaging/mobile/`. The Vite project at the repo
root has no knowledge of it and no Capacitor dependencies. To drop mobile support, delete this
folder.

Background, touch-input notes and open TODOs: [MOBILE-NATIVE-SUPPORT.md](MOBILE-NATIVE-SUPPORT.md).

## Setup

```bash
cd packaging/mobile
npm install          # installs Capacitor here, not at the project root
```

Platform tools (only for the platform you build):

- **Android**: [Android Studio](https://developer.android.com/studio). Open it once so it
  installs the Android SDK. Its bundled JDK and SDK are found automatically.
- **iOS**: Xcode 26+ from the App Store, then `sudo xcode-select -s /Applications/Xcode.app`.
- Node 22+.

## Commands

Run all of these from **inside `packaging/mobile/`**:

```bash
npm run build:android   # → packaging/mobile/build/android/Z-Day-debug.apk
npm run build:ios       # → packaging/mobile/build/ios/Z-Day.app   (iOS Simulator)
```

Each build:

1. `npm --prefix ../.. run release` — builds the game into `<root>/dist/`
2. `npx cap sync <platform>` — copies `dist/` into the native project
3. runs the native build (Gradle / `xcodebuild`) and copies the result into `build/`

Other commands:

```bash
npm run sync            # build the game and copy it into both native projects
npm run open:android    # open the project in Android Studio (run, debug, release builds)
npm run open:ios        # open the project in Xcode (run on device, archive for TestFlight)
npm run icons           # redraw app icons + splash screens from src/assets/apple-touch-icon.png
```

## Installing the builds

**Android** — the APK is debug-signed and installs on any device with sideloading enabled:

```bash
adb install -r build/android/Z-Day-debug.apk
```

or copy the file to the phone and open it.

**iOS** — Apple requires every on-device build to be signed with your Apple ID, so
`build:ios` produces a Simulator build only:

```bash
xcrun simctl install booted build/ios/Z-Day.app
```

For a real iPhone/iPad: `npm run sync && npm run open:ios`, pick your team under
**App target → Signing & Capabilities**, plug in the device and press Run. Use
**Product → Archive** for TestFlight / App Store.

## Debugging

- Android: `chrome://inspect` in desktop Chrome while the app runs.
- iOS: Safari → Develop menu → your device or simulator.

Both are enabled automatically for debug builds.

## Layout

```
packaging/mobile/
├── package.json            # Capacitor deps, build scripts
├── capacitor.config.json   # appId, appName, webDir: ../../dist
├── scripts/
│   ├── build-mobile.mjs    # sync + native build + copy artifact, per platform
│   └── gen-icons.sh        # redraws icons/splash in the native projects (macOS sips)
├── android/                # native Android project — committed, edit settings here
├── ios/                    # native Xcode project — committed, edit settings here
└── build/                  # generated, git-ignored
```

`android/` and `ios/` are **source**, not build output: native settings live there and
are committed. The copied web bundle (`ios/App/App/public/`,
`android/app/src/main/assets/public/`, ~230 MB) is git-ignored by their own `.gitignore`.

Native settings already applied:

- Landscape only — `UISupportedInterfaceOrientations` in `ios/App/App/Info.plist`;
  `android:screenOrientation="sensorLandscape"` in `android/app/src/main/AndroidManifest.xml`.
- Fullscreen — `UIStatusBarHidden` in `Info.plist`; `android:windowFullscreen` in
  `android/app/src/main/res/values/styles.xml`.
- Version `0.1.0` — `MARKETING_VERSION` in `ios/App/App.xcodeproj/project.pbxproj`;
  `versionName` in `android/app/build.gradle`. Keep in step with
  `APP_VERSION` in `packaging/desktop/scripts/config.mjs`.

## Save data — do not change `appId`

Saves live in the WebView's IndexedDB, which is tied to the app's origin
(`capacitor://localhost` on iOS, `https://localhost` on Android). **Never change
`appId`, `server.hostname`, `server.iosScheme` or `server.androidScheme` in
`capacitor.config.json` after release** — every player's save would be orphaned.

## Native bridge — the one caveat

The game itself talks to Capacitor in exactly one file, `src/platform/nativeBridge.ts`,
which does nothing outside the native app:

- **Android back button** acts like Escape: back / close in menus, pause in live play.
  It never exits the app.
- **App sent to the background** opens the pause menu (if in live play) and suspends audio
  until the app returns. Saves already write to IndexedDB on every change, so there is
  nothing to flush.

That needs `@capacitor/core` and `@capacitor/app` in the **root** `package.json` too.
Native plugins must also be installed **here**, or `cap sync` won't add them to the native
projects — so any plugin the game uses goes in both `package.json` files, on the same
Capacitor major. To drop mobile support entirely, also delete that file, its `nativeFrames` uses
in `src/index.ts`, and the two root dependencies.

## Not done yet

- **Release signing** (Play Store AAB, App Store archive) — do it from Android Studio /
  Xcode via `open:android` / `open:ios`.
- **Bundle size** — the ~230 MB web bundle exceeds Google Play's ~200 MB limit for new
  apps; see "Size note" in MOBILE-NATIVE-SUPPORT.md.
