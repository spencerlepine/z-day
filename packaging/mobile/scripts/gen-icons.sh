#!/usr/bin/env bash
# gen-icons.sh — Overwrites the native app icons and splash screens with Z-Day branding.
#
# Usage: npm run icons   (macOS only — uses the built-in `sips`)
#
# Every target PNG already exists in the committed native projects with the size the
# platform expects, so this script reads each file's size and redraws it in place from
# one source image. No image dependencies, no size tables to maintain.
set -euo pipefail
cd "$(dirname "$0")/.."

SRC="../../src/assets/apple-touch-icon.png"   # same source as the desktop icons
BG="1A1A1A"                                   # matches manifest.json background_color

size() { sips -g "$1" "$2" | awk '/pixel/ {print $2}'; }

# Full-bleed icons: iOS app icon, Android legacy + round launcher icons.
for f in ios/App/App/Assets.xcassets/AppIcon.appiconset/*.png \
         android/app/src/main/res/mipmap-*/ic_launcher.png \
         android/app/src/main/res/mipmap-*/ic_launcher_round.png; do
  w=$(size pixelWidth "$f")
  sips -z "$w" "$w" "$SRC" --out "$f" >/dev/null
done

# Android adaptive foreground: the launcher masks to the inner 66/108 of the layer,
# so draw the icon at that size on the background color.
for f in android/app/src/main/res/mipmap-*/ic_launcher_foreground.png; do
  w=$(size pixelWidth "$f")
  inner=$(( w * 66 / 108 ))
  sips -z "$inner" "$inner" "$SRC" --out "$f" >/dev/null
  sips -p "$w" "$w" --padColor "$BG" "$f" >/dev/null 2>&1
done

# Splash screens: icon centered on the background color, ~1/4 of the short edge.
for f in ios/App/App/Assets.xcassets/Splash.imageset/*.png \
         android/app/src/main/res/drawable*/splash.png; do
  w=$(size pixelWidth "$f"); h=$(size pixelHeight "$f")
  short=$(( w < h ? w : h )); icon=$(( short / 4 ))
  sips -z "$icon" "$icon" "$SRC" --out "$f" >/dev/null
  sips -p "$h" "$w" --padColor "$BG" "$f" >/dev/null 2>&1
done

echo "[gen-icons] icons and splash screens updated from $SRC"
