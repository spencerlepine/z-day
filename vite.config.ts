import { defineConfig, createLogger } from 'vite';

// Suppress the "Assets in public directory cannot be imported from JavaScript"
// warning: SpriteAtlas intentionally globs sprite JSON under src/assets/sprites
// (served as public assets, not JS modules) at runtime via fetch, not import.
const logger = createLogger();
const originalWarn = logger.warn;
logger.warn = (msg, options) => {
  if (msg.includes('Assets in public directory cannot be imported from JavaScript')) return;
  if (msg.includes('Files in the public directory are served at the root path')) return;
  originalWarn(msg, options);
};

export default defineConfig(({ mode }) => ({
  root: '.',
  // Relative base so the built app loads over file:// in the NW.js desktop build.
  base: './',
  publicDir: 'src/assets',
  customLogger: logger,
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
  // `npm run bootstrap:ai-training-build`: a production build that keeps the agent bridge, so the recorder can
  // drive `?record=1` on a fast build (see src/RunMode.ts). A normal build never has it.
  define: mode === 'record' ? { 'import.meta.env.VITE_AGENT_BRIDGE': JSON.stringify('1') } : {},
}));
