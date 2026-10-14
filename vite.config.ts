import { cpSync } from 'fs';
import { resolve } from 'path';
import type { Plugin } from 'vite';
import { defineConfig, configDefaults } from 'vitest/config';
import { PUBLIC_DIR, SPRITE_MOUNTS } from './content/servedPaths';

// Serves the art (content/art-v2 at /art/) beside the publicDir. Vite takes one publicDir, so the
// art is mounted by hand: in dev an `/art/x` request is rewritten to the file's own path (which Vite
// already serves raw), and the build copies the tree to dist under its URL prefix.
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
        const mount = SPRITE_MOUNTS.find((m) => req.url?.startsWith(m.url));
        if (mount && req.url) req.url = `/${mount.dir}/${req.url.slice(mount.url.length)}`;
        next();
      });
    },
    writeBundle() {
      for (const { url, dir } of SPRITE_MOUNTS)
        // The art folders' TODO.txt notes are for the team, not the game.
        cpSync(resolve(root, dir), resolve(outDir, url.slice(1)), {
          recursive: true,
          filter: (src) => !src.endsWith('TODO.txt'),
        });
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
