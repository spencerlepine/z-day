# Z-Day

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Start dev server (hot reload)
npm run build        # Production build → dist/ (auto-runs gen:map)
npm run preview      # Preview production build locally
npm run deploy       # Deploy the CDK stack
```

## Controls

Four interaction buttons:
- **D** (KeyD/Space): attack
- **W** (KeyW): consume/use
- **A** (KeyA): inventory
- **X** (KeyX/Escape): back/close (also pickup in gameplay)

Four directional keys (D-Pad):
- **Up/Down/Left/Right** (WASD + Arrow keys)

Two shoulder buttons (like Nintendo Switch):
- **LZ** (KeyQ): scroll slot left
- **RZ** (KeyE): scroll slot right

Additional:
- **P**: Open Pause Menu

## Sounds Effects

https://tabletopaudio.com

## Fonts

https://forum.affinity.serif.com/index.php?/topic/55752-curated-list-of-free-for-commercial-use-fonts/

## Pixel Art

https://craftpix.net/product/tds-modern-pixel-game-kit/?srsltid=AfmBOorUx06O7YcvJRJQDew3QZ5dKjUXAAdI3nCZNwcrtvpUtQYYuWWz (Inspo)

https://www.pixellab.ai (Character Creation)

## Map Generation

```bash
node scripts/generate-maps.mjs

node scripts/gen-minimap.mjs
```
