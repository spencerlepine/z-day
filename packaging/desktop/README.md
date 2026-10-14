# Z-Day — NW.js Desktop Wrapper

Packages the built game as a native desktop app for macOS and Windows.

This folder is **self-contained**: it has its own `package.json`, its own
`node_modules`, and writes all output inside `packaging/desktop/`. The Vite project at the repo root
has no knowledge of it and no NW.js dependencies. To drop desktop support, delete this
folder (see [Removing desktop support](#removing-desktop-support) for the one caveat).

## Setup

```bash
cd packaging/desktop
npm install          # installs nw + nw-builder here, not at the project root
```

## Commands

Run all of these from **inside `packaging/desktop/`**:

```bash
npm start            # build the game, then launch it in the desktop shell
npm run build:mac    # → packaging/desktop/build/mac/Z-Day.app          (Apple Silicon)
npm run build:mac-intel  # → packaging/desktop/build/mac-intel/Z-Day.app (Intel)
npm run build:win    # → packaging/desktop/build/win/                   (Z-Day.exe + runtime files)
```

Each target first runs `prepare:dist`, which:

1. `npm --prefix .. run build` — builds the game into `<root>/dist/`
2. `node scripts/gen-nw-manifest.mjs` — writes the NW.js app manifest to
   `<root>/dist/package.json`

The first build downloads a ~150 MB NW.js runtime into `packaging/desktop/cache/` (git-ignored, reused
by later builds).

## Manual testing

Double-click `packaging/desktop/build/mac/Z-Day.app`, or run the binary directly to see console output:

```bash
build/mac/Z-Day.app/Contents/MacOS/Z-Day --enable-logging=stderr
```

The bundle is **unsigned**, so on first launch macOS will refuse to open it. Right-click →
**Open**, or clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine build/mac/Z-Day.app
```

`SetApplicationIsDaemon: ... paramErr` in the log is a benign NW.js-on-macOS warning.

The Windows target cross-builds from macOS, but the `.exe` can only be verified on
Windows. Copy the **whole** `build/win/` directory over — `Z-Day.exe` needs its sibling
runtime files.

## Layout

```
packaging/desktop/
├── package.json              # nw + nw-builder deps, build scripts
├── build-assets/
│   ├── icon.icns             # macOS bundle icon
│   └── icon.ico              # Windows bundle icon
├── scripts/
│   ├── config.mjs            # paths, window size, bundle metadata, NW.js version
│   ├── gen-nw-manifest.mjs   # writes dist/package.json for NW.js
│   └── build-desktop.mjs     # drives nw-builder per platform
├── build/                    # generated, git-ignored
└── cache/                    # downloaded NW.js runtimes, git-ignored
```

Edit `scripts/config.mjs` to change the window size, title, bundle identifier, or the
pinned NW.js version.

## How it works

NW.js loads the app over the `file://` protocol, which breaks root-relative asset paths —
a leading `/` resolves to the filesystem root, not the app directory. Two things address
this, and **both live in the game project**, because they're also harmless on the web:

- `vite.config.ts` sets `base: './'` so emitted HTML/CSS/JS references are relative.
- `src/utils/assetPath.ts` exports `resolveAssetPath()`, which rebases runtime paths
  (`/sprites/...`, `/sfx/...`) onto `document.baseURI`. It's applied at the asset loader
  call sites — `fetch`, `Assets.load`, `new Howl`, `img.src` — rather than at the ~100
  path literals. **Use it for any new asset load**, or that asset will 404 on desktop
  while working fine in the browser.

Regenerating the bundle icons from the app icon, if it ever changes:

```bash
mkdir -p /tmp/zday.iconset
for s in 16 32 64 128 256 512; do
  sips -z $s $s ../../src/assets/apple-touch-icon.png --out /tmp/zday.iconset/icon_${s}x${s}.png
  d=$((s*2))
  sips -z $d $d ../../src/assets/apple-touch-icon.png --out /tmp/zday.iconset/icon_${s}x${s}@2x.png
done
iconutil -c icns /tmp/zday.iconset -o build-assets/icon.icns
sips -s format ico -z 256 256 ../../src/assets/apple-touch-icon.png --out build-assets/icon.ico
```

## Removing desktop support

Delete this folder. The only trace left
in the game project is `base: './'` in `vite.config.ts` and
`src/utils/assetPath.ts` with its call sites — all valid for web builds, so they can stay.
