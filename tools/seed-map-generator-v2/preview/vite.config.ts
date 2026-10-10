import { defineConfig } from 'vite';

// Served from the game root so the preview can fetch the game's assets under /src/assets.
export default defineConfig({
  root: '../..',
  optimizeDeps: { noDiscovery: true }, // no npm deps; skip scanning the game's sources
  server: { open: '/tools/seed-map-generator-v2/preview/' },
});
