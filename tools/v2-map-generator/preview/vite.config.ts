import { defineConfig } from 'vite';

// Served from the game root so the preview can fetch the game's assets under /src/assets and /content/art-v2.
export default defineConfig({
  root: '../..',
  optimizeDeps: { noDiscovery: true }, // no npm deps; skip scanning the game's sources
  server: { open: '/tools/v2-map-generator/preview/' },
});
