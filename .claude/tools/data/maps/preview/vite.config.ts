import { execFileSync } from 'child_process';
import { defineConfig } from 'vite';

// The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();

// Served from the game root so the preview can fetch the game's assets under /src/assets and /content/art.
export default defineConfig({
  root: ROOT,
  appType: 'mpa', // a missing file is a 404, not the game's index.html (Vite's SPA fallback)
  optimizeDeps: { noDiscovery: true }, // no npm deps; skip scanning the game's sources
  // Own port, never the game's 5173: a game dev server on the same port, or the game's PWA service
  // worker cached for that origin, would answer instead of the preview.
  server: { port: 5180, strictPort: true, open: '/.claude/tools/data/maps/preview/' },
});
