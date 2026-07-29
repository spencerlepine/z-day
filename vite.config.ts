import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  // Relative base so the built app loads over file:// in the NW.js desktop build.
  base: './',
  publicDir: 'src/assets',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
