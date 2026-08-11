# Z-Day

2d top-down RPG survival game, 8-bit 16x16 pixel art

## Local Development

```bash
npm install          # Install dependencies
npm run dev          # Start dev server (hot reload)
npm run build        # Production build → dist/
npm run preview      # Preview production build locally
npm run deploy       # Deploy the CDK stack
```

## Resources

### Sounds Effects

https://tabletopaudio.com

### Fonts

https://forum.affinity.serif.com/index.php?/topic/55752-curated-list-of-free-for-commercial-use-fonts/

https://yukipixels.itch.io/boldpixels

https://www.dafont.com/es/press-start.font

### UIs

https://layerlab.itch.io/gui-pro-minimal-game-light

## Color Palletes

https://lospec.com/palette-list/ink

### Pixel Art

https://craftpix.net/product/tds-modern-pixel-game-kit/?srsltid=AfmBOorUx06O7YcvJRJQDew3QZ5dKjUXAAdI3nCZNwcrtvpUtQYYuWWz (Inspo)

https://www.youtube.com/watch?v=2JCG4fCmeHk

https://www.youtube.com/watch?v=LfTiws-0Vss&pp=ugUEEgJlbg%3D%3D

## Tilesheets

https://www.purezc.net/index.php?page=tiles&title=lttp&tags=Structure&sort=rating#

## Size Recommendation

`vite build` warns that the main chunk exceeds 500 kB. **Safe to ignore.** The chunk is
~611 kB (~175 kB gzipped), mostly PixiJS, which is needed on frame one — code-splitting it
would only delay first render. The 500 kB default is tuned for content sites, not games.

The real payload is assets: `dist/` is ~182 MB of sprites, maps, and `.wav` files. JS is
<1% of it.

**When to act:**
- Main chunk > ~1.5 MB → `import()` genuinely lazy features (level editor, debug overlay).
- Load times feel slow → convert `.wav` → `.ogg`/`.mp3` (typically 8–10× smaller). This is
  the highest-leverage fix by far.

**To silence the warning** (cosmetic only, no effect on output):
```js
// vite.config.ts
build: { chunkSizeWarningLimit: 1000 }
```

Avoid `manualChunks` on PixiJS — splitting it can reorder module init and break its
extension registration.
