import { cpSync } from 'fs';
import { resolve } from 'path';
import type { Plugin } from 'vite';
import { defineConfig, configDefaults } from 'vitest/config';
import { PUBLIC_DIR, SPRITES_DIR, SPRITES_URL } from './content/servedPaths';

// Serves the sprite art in content/art-v1 at /sprites/, beside the publicDir. Vite takes one
// publicDir, so this second tree is mounted by hand: in dev a `/sprites/x` request is rewritten to
// the file's own path (which Vite already serves raw), and the build copies the tree to dist/sprites.
function serveSprites(): Plugin {
  let root = '.';
  let outDir = 'dist';
  return {
    name: 'serve-sprites',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith(SPRITES_URL))
          req.url = `/${SPRITES_DIR}/${req.url.slice(SPRITES_URL.length)}`;
        next();
      });
    },
    writeBundle() {
      cpSync(resolve(root, SPRITES_DIR), resolve(outDir, SPRITES_URL.slice(1)), { recursive: true });
    },
  };
}

export default defineConfig(() => ({
  root: '.',
  // Relative base so the built app loads over file:// in the NW.js desktop build.
  base: './',
  publicDir: PUBLIC_DIR,
  plugins: [serveSprites()],
  test: {
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
}));
